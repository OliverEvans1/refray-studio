// Proxy bounds are the projected tangent rays of a conservative enclosing
// sphere. Rays are expressed in view space, with the eye at the origin.
export const analyticVertex = `
varying vec3 vRay;
void main() {
  vec3 center = modelViewMatrix[3].xyz;
  float r = length(modelViewMatrix[0].xyz)*1.065;
  float den = center.z*center.z - r*r;
  vec2 slope = (-center.z*center.xy + position.xy*r*sqrt(den+center.xy*center.xy))/den;
  vRay = vec3(slope,-1.);
  gl_Position = projectionMatrix*vec4(vRay,1.);
}`;

// A tangent sphere matches both offset and slope at the seed direction.
// One closed-form correction removes most grazing-angle silhouette error.
// No depth march, iterative distance field, or back-face target.
export const analyticHit = `
  mat3 basis = normalMatrix * worldRadius;
  vec3 origin = -(viewMatrix * modelMatrix[3]).xyz / worldRadius;
  vec3 ray = normalize(vRay);
  vec3 nearPoint = origin - ray*dot(ray,origin);
  float h2 = dot(nearPoint,nearPoint);
  if(h2 > 1.135) discard;
  vec3 seed = normalize(nearPoint-ray*sqrt(max(0.,1.-h2))) * basis;
  vec4 offset = glassOffset(seed);
  vec3 center = basis * (offset.xyz - seed*dot(seed,offset.xyz));
  vec3 relative = nearPoint-center;
  float radius = 1.+offset.w;
  float b = dot(relative,ray);
  float disc = b*b-dot(relative,relative)+radius*radius+dot(center,center);
  vec3 estimate = normalize(nearPoint-ray*(b+sqrt(max(0.,disc)))) * basis;
  offset = glassOffset(estimate);
  center = basis * (offset.xyz-estimate*dot(estimate,offset.xyz));
  relative = nearPoint-center;
  radius = 1.+offset.w;
  b = dot(relative,ray);
  disc = b*b-dot(relative,relative)+radius*radius+dot(center,center);
  if(disc < 0.) discard;
  vec3 radial = normalize(nearPoint-ray*(b+sqrt(disc)));
  vec3 local = radial * basis;
  vec4 delta = glassOffset(local);
  vec3 N = normalize(radial-basis*(delta.xyz-local*dot(local,delta.xyz))/(1.+delta.w));
  vec3 V = -ray;
`;
