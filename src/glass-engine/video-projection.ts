export const videoProjectionFragment = /* glsl */ `
uniform sampler2D uVideoMap;
uniform float uVideoAspect, uVideoRotation, uVideoMode;
uniform vec2 uVideoOffset;
uniform vec4 uVideoTuning, uVideoColor, uVideoState;
varying vec3 vVideoForward;

vec4 projectVideo(
  vec3 shellPoint, vec3 mediaRay, vec3 cameraLocal, float radius, float cavityRadius
) {
  vec3 viewAxis = normalize(cameraLocal);
  vec3 axis = normalize(mix(viewAxis, vec3(0.0, 0.0, 1.0), clamp(uVideoState.z, 0.0, 1.0)));
  vec3 cameraUp = vec3(0.0, 1.0, 0.0) - axis * axis.y;
  vec3 up = normalize(cameraUp);
  vec3 right = normalize(cross(up, axis));

  // The source is sampled on a smaller inner sphere. This gives a 2D clip
  // genuine spherical parallax without claiming depth that the clip lacks.
  float immersiveRadius = cavityRadius * (0.99 - 0.18 * uVideoTuning.y);
  float depthRadius = radius * (0.62 + 0.18 * uVideoTuning.y);
  float innerRadius = mix(immersiveRadius, depthRadius, uVideoMode);
  float line = dot(shellPoint, mediaRay);
  float discriminant = line * line - dot(shellPoint, shellPoint) + innerRadius * innerRadius;
  vec3 hit;
  if (discriminant > 0.0) {
    float hitDistance = -line + sqrt(discriminant);
    hit = shellPoint + mediaRay * hitDistance;
  } else {
    // Continue the image over grazing rays using the closest point on the
    // inner sphere. This removes the projected circular screen boundary.
    vec3 tangentPoint = shellPoint - mediaRay * line;
    hit = normalize(tangentPoint) * innerRadius;
  }
  vec3 normal = normalize(hit);

  float cosine = clamp(-dot(normal, axis), -1.0, 1.0);
  float angle = acos(cosine);
  float radial = angle / 3.14159265;
  vec2 direction = normalize(vec2(dot(normal, right), dot(normal, up)) + vec2(0.00001));
  float edge = smoothstep(0.36, 0.98, radial);
  float edgeExponent = mix(1.0, 0.70, edge * clamp(uVideoTuning.z / 1.2, 0.0, 1.0));
  float curvedRadius = pow(max(radial, 0.0001), edgeExponent);
  vec2 projected = direction * curvedRadius * mix(1.0, uVideoTuning.z, edge * edge * 0.30);

  float turn = uVideoRotation + atan(vVideoForward.x, vVideoForward.z) * uVideoState.z;
  mat2 rotation = mat2(cos(turn), -sin(turn), sin(turn), cos(turn));
  projected = rotation * projected;
  float zoom = max(0.1, uVideoTuning.x * uVideoState.w);
  vec2 aspect = uVideoAspect >= 1.0 ? vec2(uVideoAspect, 1.0) : vec2(1.0, 1.0 / uVideoAspect);
  projected = projected * aspect * zoom;

  // Refraction shifts grow toward the silhouette while preserving the center.
  vec3 rayInLocal = normalize(shellPoint - cameraLocal);
  float bend = length(cross(rayInLocal, mediaRay));
  projected += direction * bend * uVideoTuning.w * uVideoState.y * edge * 0.42;
  projected += uVideoOffset;

  vec2 uv = 0.5 + projected;
  vec3 picture = sRGBTransferEOTF(texture2D(uVideoMap, uv)).rgb;
  picture = (picture - 0.5) * uVideoColor.y + 0.5;
  float luminance = dot(picture, vec3(0.2126, 0.7152, 0.0722));
  picture = mix(vec3(luminance), picture, uVideoColor.z) * uVideoColor.x;
  return vec4(max(picture, vec3(0.0)), uVideoColor.w);
}

`;
