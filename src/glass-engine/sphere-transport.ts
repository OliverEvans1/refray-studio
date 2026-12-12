export const sphereTransportFragment = /* glsl */ `
uniform sampler2D uReflectionMap;
uniform sampler2D uTransmissionMap;
uniform mat3 uReflectionRotation;
uniform bool uHollow;

const float RAY_EPSILON = 0.00005;
const float MIN_THROUGHPUT = 0.004;
const int GLASS_PATH_STEPS = 8;

struct SphereLight {
  vec3 transmitted;
  vec3 reflected;
  vec3 mediaPoint;
  vec3 mediaOrigin;
  vec3 mediaDirection;
  float mediaWeight;
};

vec2 environmentUV(vec3 direction) {
  return vec2(atan(direction.z, direction.x) * 0.15915494 + 0.5,
              asin(clamp(direction.y, -1.0, 1.0)) * 0.31830989 + 0.5);
}

vec3 reflectedRadiance(vec3 direction) {
  vec2 uv = environmentUV(normalize(uReflectionRotation * direction));
  // The HDR map already contains the soft emitter rolloff. Mips approximate
  // roughness for the analytic shell, while the mesh lenses use GGX PMREM.
  return texture2DLodEXT(uReflectionMap, uv, uRoughness * 8.0).rgb * uIntensity;
}

vec3 transmittedRadiance(vec3 direction) {
  return texture2DLodEXT(uTransmissionMap, environmentUV(direction), uRoughness * 4.0).rgb;
}

float dielectricFresnel(float cosIncident, float incidentIOR, float exitIOR) {
  if (abs(incidentIOR - exitIOR) < 0.00001) return 0.0;
  float eta = incidentIOR / exitIOR;
  float sinOutSquared = eta * eta * max(0.0, 1.0 - cosIncident * cosIncident);
  if (sinOutSquared >= 1.0) return 1.0;
  float cosOut = sqrt(1.0 - sinOutSquared);
  float s = (incidentIOR * cosIncident - exitIOR * cosOut) /
            (incidentIOR * cosIncident + exitIOR * cosOut);
  float p = (exitIOR * cosIncident - incidentIOR * cosOut) /
            (exitIOR * cosIncident + incidentIOR * cosOut);
  return 0.5 * (s * s + p * p);
}

float farSphereHit(vec3 origin, vec3 direction, float radius) {
  float along = dot(origin, direction);
  return -along + sqrt(max(0.0, along * along - dot(origin, origin) + radius * radius));
}

float nearSphereHit(vec3 origin, vec3 direction, float radius) {
  float along = dot(origin, direction);
  float discriminant = along * along - dot(origin, origin) + radius * radius;
  return discriminant > 0.0 ? -along - sqrt(discriminant) : -1.0;
}

float glassTransmittance(float distance) {
  return exp(-uAbsorption * distance);
}

vec3 reflectedCavityExit(vec3 origin, vec3 direction, float radius) {
  float distance = farSphereHit(origin, direction, radius);
  vec3 normal = -normalize(origin + direction * distance);
  float fresnel = dielectricFresnel(clamp(dot(-direction, normal), 0.0, 1.0), uIOR, 1.0);
  if (fresnel >= 1.0) return vec3(0.0);
  vec3 outgoing = refract(direction, normal, uIOR);
  return reflectedRadiance(outgoing) * (1.0 - fresnel) * glassTransmittance(distance);
}

SphereLight traceSphere(vec3 entry, vec3 glassRay, float radius, float cavityRadius) {
  SphereLight result = SphereLight(vec3(0.0), vec3(0.0), entry, entry, glassRay, 0.0);
  vec3 origin = entry;
  vec3 direction = glassRay;
  float throughput = 1.0;
  bool inCavity = false;
  bool bounced = false;
  if (!uHollow) {
    float depth = 0.38 * farSphereHit(entry, glassRay, radius);
    result.mediaPoint = entry + glassRay * depth;
    result.mediaOrigin = entry;
    result.mediaDirection = glassRay;
    result.mediaWeight = glassTransmittance(depth);
  }

  for (int stepIndex = 0; stepIndex < GLASS_PATH_STEPS; ++stepIndex) {
    if (throughput < MIN_THROUGHPUT) break;
    float distance = farSphereHit(origin, direction, inCavity ? cavityRadius : radius);
    bool entersCavity = false;
    if (uHollow && !inCavity) {
      float nearCavity = nearSphereHit(origin, direction, cavityRadius);
      if (nearCavity > RAY_EPSILON * radius && nearCavity < distance) {
        distance = nearCavity;
        entersCavity = true;
      }
    }

    if (!inCavity) throughput *= glassTransmittance(distance);
    origin += direction * distance;
    vec3 normal = normalize(origin) * (entersCavity ? 1.0 : -1.0);
    float incidentIOR = inCavity ? 1.0 : uIOR;
    float exitIOR = inCavity ? uIOR : 1.0;
    float fresnel = dielectricFresnel(clamp(dot(-direction, normal), 0.0, 1.0), incidentIOR, exitIOR);
    vec3 reflected = reflect(direction, normal);
    if (fresnel >= 1.0) {
      direction = reflected;
      bounced = true;
      continue;
    }

    vec3 refracted = refract(direction, normal, incidentIOR / exitIOR);
    float transmittedWeight = throughput * (1.0 - fresnel);
    if (!inCavity && !entersCavity) {
      if (bounced) result.reflected += reflectedRadiance(refracted) * transmittedWeight;
      else result.transmitted += transmittedRadiance(refracted) * transmittedWeight;
      throughput *= fresnel;
      direction = reflected;
      bounced = true;
    } else {
      if (entersCavity) {
        if (throughput * fresnel > MIN_THROUGHPUT) {
          result.reflected += reflectedCavityExit(origin, reflected, radius) * throughput * fresnel;
        }
        if (!bounced) {
          float depth = min(0.53 * radius, 0.45 * farSphereHit(origin, refracted, cavityRadius));
          result.mediaPoint = origin + refracted * depth;
          result.mediaOrigin = origin;
          result.mediaDirection = refracted;
          result.mediaWeight = transmittedWeight;
        }
      }
      inCavity = entersCavity;
      throughput = transmittedWeight;
      direction = refracted;
    }
  }
  return result;
}

SphereLight tracePolishedSphere(vec3 entry, vec3 glassRay, float radius, float cavityRadius) {
  SphereLight center = traceSphere(entry, glassRay, radius, cavityRadius);
  float criticalRatio = length(cross(entry, glassRay)) * uIOR / cavityRadius;
  float spread = uRoughness * 0.31;
  if (!uHollow || spread < 0.0005 || abs(criticalRatio - 1.0) > 3.2 * spread) return center;

  // Integrate a small angular footprint only where the cavity changes from
  // transmissive to internally reflective. A single ideal ray cuts a hard ring.
  vec3 radial = entry - glassRay * dot(entry, glassRay);
  vec3 offset = normalize(radial) * spread;
  SphereLight low = traceSphere(entry, normalize(glassRay - offset), radius, cavityRadius);
  SphereLight high = traceSphere(entry, normalize(glassRay + offset), radius, cavityRadius);
  float footprint = (1.0 - smoothstep(1.7, 3.2, abs(criticalRatio - 1.0) / spread)) * 0.5;
  center.transmitted = mix(center.transmitted, (low.transmitted + high.transmitted) * 0.5, footprint);
  center.reflected = mix(center.reflected, (low.reflected + high.reflected) * 0.5, footprint);
  vec3 weightedPoint = mix(center.mediaPoint * center.mediaWeight,
    (low.mediaPoint * low.mediaWeight + high.mediaPoint * high.mediaWeight) * 0.5, footprint);
  center.mediaWeight = mix(center.mediaWeight, (low.mediaWeight + high.mediaWeight) * 0.5, footprint);
  if (center.mediaWeight > RAY_EPSILON) center.mediaPoint = weightedPoint / center.mediaWeight;
  return center;
}
`;
