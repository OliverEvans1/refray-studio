// Fold caustic in floor coordinates. Derivatives set the minimum crest
// width at grazing angles. The coarse reflection lobe spreads towards the eye.
export const floorLight = `
  uniform vec4 uFloorShot;

  float bell(float v, float width) {
    return exp(-v * v / (width * width));
  }
  vec3 foldLight(float d, float energy, float warm, float width, float focus) {
    float aa = max(fwidth(d) * 0.60, 0.0001);
    float blur = sqrt(aa * aa + width * width);
    vec3 axis = (d + vec3(-.69, .0, .74) * width) / blur;
    vec3 spectrum = exp(-axis * axis) * (width / blur);
    vec3 light = mix(vec3(.24,.50,1.), vec3(1.,.51,.22), warm);
    float aura = 0.20 * bell(d, blur * 4.5) + 0.040 * bell(d, blur * 17.);
    return energy * (spectrum * (light + 0.18 + focus * .53) + light * aura);
  }

  vec4 floorRadiance(vec2 pos) {
    float wide = uFloorShot.x;
    float phase = uFloorShot.y;
    float reveal = uFloorShot.z;
    float aspect = uFloorShot.w;
    float arc = sin(3.141593 * wide);
    vec2 q = (pos - uSphere.xz) / uRadius;
    // The long ribbon is projected in studio space. Keep the short cross
    // reflection, occlusion and glints in the moving sphere's contact frame.
    vec2 studio = (pos - uFloorOrigin.xz) / uRadius;
    float spread = mix(.21, 1., wide);
    float z = studio.y / spread;
    float drift = mix(0.13 * sin(phase + z * .68) + uShellAxis.x * .27, .06, wide);
    float x = studio.x / (spread * aspect);
    float crest = 0.72 - 0.46 * z - 0.76 * bell(z - 3.65, 1.45)
      + 1.16 * bell(z - 7.6, 2.45) + 3.1 * bell(z + 0.7, 2.)
      - 0.53 * log(1. + exp(clamp(2. * (z - 7.57), -20., 20.))) - 6.5 * arc * bell(z - 3.5, 3.3)
      + mix(3.6, .45, smoothstep(.52,.79,aspect)) * arc * bell(z - 7.52, 2.12) + drift;
    float dx = x - crest;
    float trail = smoothstep(.02, .21, wide);
    float width = .034 + 0.016 * bell(z - 6.7, 1.6);
    float hot = (1. - .62 * arc) * bell(z - 3.75 - drift, .6) + bell(z - 7.2 + drift, .74);
    float cool = bell(z - 8.7, .33);
    float warmth = .86 - .78 * cool - .67 * bell(z - 2.6, .48) - .7 * arc * bell(z - 5.7, 1.3);
    float windowZ = smoothstep(-1.5, 1.3, z) * (1. - smoothstep(8.9, 11.46, z));
    float brightness = (.42 + .28 * arc + hot * 3.5 + cool * 2.0) * windowZ;
    vec3 light = foldLight(dx, brightness * trail, warmth, width, hot);

    // Reflected strip from the second softbox grazes the contact point.
    x = q.x / (spread * aspect);
    float back = z - .48 + x * .26 + .073 * x*x + .09 * sin(x + phase);
    float crossFocus = bell(x + 2.15, .55) + bell(x - .53, .75);
    light += foldLight(back, (.1 + crossFocus * 1.6) * bell(x, 6.1)
      * (1. - .70 * wide), .48 + .43 * cos(x + 2.), .046, crossFocus);

    vec2 ray = normalize(cameraPosition.xz - uSphere.xz);
    vec2 lateral = vec2(-ray.y, ray.x);
    float across = dot(q, lateral);
    float depth = dot(q, ray);
    // Continuous specular falloff. Quantising world coordinates into
    // texels makes the near part of the floor break into squares.
    float softness = .08 + .065 * abs(depth);
    vec3 reflected = vec3(.39,.55,1.) * bell(across - .57, softness)
      + vec3(1.,.64,.35) * bell(across + .57, softness);
    light += reflected * (.38 + .29 * arc) * bell(depth - .52, 1.85 + .8 * arc);
    float echo = .27 * arc * bell(depth - .76, 2.1);
    light += echo * (vec3(.69,.76,1.) * bell(across - .57, .091)
      + vec3(1.,.86,.75) * bell(across + .57, .081));
    float flare = bell(z - 8.75, .54);
    light += trail * vec3(.38, .62, 1.) * (flare * bell(dx, .33) * .95
        + .18 * bell(dx - (z - 8.75) * .94, .46) * bell(z - 8.8, 1.05));
    light += vec3(.008,.013,.024) * bell(across, 2.9) * bell(depth - 1., 4.5);
    // Warm spill from the focused fold extends into the foreground.
    light += trail * vec3(.99,.53,.27) * (.17 * bell(dx, .54) + .045 * bell(dx, 1.45))
      * (bell(z - 7.52, 1.08) + .86 * bell(z - 3.82, 1.14));
    float portrait = 1. - smoothstep(.46, .71, aspect);
    light *= 1. - portrait * wide * smoothstep(7., 8.95, z) * .98;
    light *= 1. - .93 * gaussian(q / vec2(.52, .31));
    float intensity = max(light.r, max(light.g,light.b));
    return vec4(light, smoothstep(0., .012, intensity)) * reveal;
  }
`;
