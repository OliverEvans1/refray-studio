import * as T from 'three';
import { featuredPlant, grassGeometry, plantGeometry, random, species } from './botany';
import type { Species } from './botany';

const colors = { sky: '#e8ede0', haze: '#d9e3cb', sand: '#9e9067', moss: '#60753e', shade: '#414f2c' };
const stations = [
  { x: 0.08, y: 1.48, z: 5.2, aimX: -0.13, aimY: 1.15 },
  { x: -0.19, y: 1.08, z: -4.7, aimX: 0.82, aimY: 1.14 },
  { x: 0.26, y: 1.19, z: -15.1, aimX: -0.27, aimY: 1.03 },
  { x: -0.28, y: 1.04, z: -25.7, aimX: 0.79, aimY: 0.92 },
  { x: 0.13, y: 1.52, z: -36.1, aimX: 0.19, aimY: 1.03 },
] as const;
const exhibits: { kind: Species; x: number; z: number; size: number; color: string }[] = [
  { kind: 'poppy', x: 0.86, z: -6.31, size: 1.38, color: '#ffc79c' },
  { kind: 'foxglove', x: -0.87, z: -17.05, size: 1.03, color: '#ffcbeb' },
  { kind: 'daisy', x: 0.77, z: -27.13, size: 1.23, color: '#fff3bb' },
];

function trail(z: number) {
  return Math.sin(z * 0.27) * 0.19 + Math.sin(z * 0.58) * 0.11;
}

function groundY(x: number, z: number) {
  const edge = Math.abs(x - trail(z));
  return Math.sin(z * 0.55) * 0.07 + Math.sin(z * 0.25 + x * 1.9) * 0.045
    + Math.min(edge * edge * 0.022, 1.25) + Math.sin(x * 0.32 - z * 0.12) * Math.min(edge * 0.07, 0.75);
}

function soilTexture() {
  const source = document.createElement('canvas');
  source.width = source.height = 256;
  const ctx = source.getContext('2d')!;
  const rng = random(977);
  ctx.fillStyle = '#b2ad8d';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 14500; i++) {
    const light = 25 + rng() * 61;
    ctx.fillStyle = `hsla(${29 + rng() * 40},${8 + rng() * 20}%,${light}%,${0.14 + rng() * 0.38})`;
    const x = rng() * 256, y = rng() * 256;
    ctx.beginPath();
    ctx.ellipse(x, y, 0.25 + rng() * 3, 0.18 + rng() * 1.4, rng() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  const map = new T.CanvasTexture(source);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.anisotropy = 4;
  map.colorSpace = T.SRGBColorSpace;
  return map;
}

function makeTerrain() {
  const g = new T.PlaneGeometry(72, 131, 135, 205);
  g.rotateX(-Math.PI / 2);
  g.translate(0, 0, -49);
  const position = g.attributes.position;
  const uv = g.attributes.uv;
  const pigment = new Float32Array(position.count * 3);
  const moss = new T.Color(colors.moss);
  const sand = new T.Color(colors.sand);
  const shade = new T.Color(colors.shade);
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), z = position.getZ(i);
    position.setY(i, groundY(x, z));
    uv.setXY(i, x * 0.64, z * 0.64);
    const edge = Math.abs(x - trail(z)) + Math.sin(z * 2.43 + x * 3.3) * 0.095 + Math.sin(z * 7.3) * 0.035;
    const clouds = 0.45 + 0.23 * Math.sin(x * 3.1 + z * 0.48) + 0.19 * Math.cos(z * 1.91 + x * 7.3);
    const color = moss.clone().lerp(shade, clouds * 0.57)
      .lerp(sand, 1 - T.MathUtils.smoothstep(edge, 0.24, 0.73))
      .multiplyScalar(0.82 + Math.sin(z * 2.1 + x * 9.7) * 0.09 + Math.sin(z * 3.7 - x * 12.1) * 0.06);
    color.toArray(pigment, i * 3);
  }
  g.setAttribute('color', new T.BufferAttribute(pigment, 3));
  g.computeVertexNormals();
  return new T.Mesh(g, new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.97, map: soilTexture() }));
}

function sky() {
  return new T.Mesh(new T.SphereGeometry(160, 28, 16), new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false,
    uniforms: {
      topColor: { value: new T.Color('#b7cfca') },
      horizon: { value: new T.Color('#fff5d8') },
    },
    vertexShader: `
      varying vec3 direction;
      void main() {
        direction = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      varying vec3 direction;
      uniform vec3 topColor;
      uniform vec3 horizon;
      void main() {
        vec3 ray = normalize(direction);
        float sky = smoothstep(-0.15, 0.63, ray.y);
        float sun = pow(max(0.0, dot(ray, normalize(vec3(-0.43, 0.21, -0.82)))), 15.0);
        vec3 c = mix(horizon, topColor, sky) + vec3(0.22, 0.18, 0.095) * sun;
        gl_FragColor = vec4(c, 1.);
        #include <colorspace_fragment>
      }`,
  }));
}

function distantHills(scene: T.Scene) {
  const rng = random(401);
  for (let i = 0; i < 36; i++) {
    const a = i * 0.374;
    const ring = 36 + rng() * 42;
    const mesh = new T.Mesh(new T.SphereGeometry(1, 21, 12), new T.MeshBasicMaterial({
      color: new T.Color().setHSL(0.20 + rng() * 0.08, 0.15 + rng() * 0.14, 0.37 + rng() * 0.12),
    }));
    mesh.position.set(Math.sin(a) * ring, -2.8 - rng() * 0.6, -32 + Math.cos(a) * ring);
    mesh.scale.set(9 + rng() * 18, 3.5 + rng() * 4.7, 11 + rng() * 15);
    scene.add(mesh);
  }
}

function windMaterial(color: string, wind: { value: number }, strength: number) {
  const material = new T.MeshStandardMaterial({ color, vertexColors: true, side: T.DoubleSide, roughness: 0.86 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.windTime = wind;
    shader.vertexShader = 'uniform float windTime;\n' + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      #ifdef USE_INSTANCING
        vec2 root = instanceMatrix[3].xz;
        float breeze = sin(root.x * 0.61 + root.y * 0.72 + windTime * 1.38);
        float gust = sin(root.y * 0.21 - windTime * 0.82);
        transformed.x += (breeze + gust * 0.45) * position.y * position.y * ${strength.toFixed(3)};
        transformed.z += breeze * position.y * 0.024;
      #endif
    `);
  };
  material.customProgramCacheKey = () => `meadow-wind-${strength}`;
  return material;
}

function plantMeadow(scene: T.Scene, wind: { value: number }, low: boolean) {
  const rng = random(17011);
  const pose = new T.Object3D();
  const grass = new T.InstancedMesh(grassGeometry(441), windMaterial('#ffffff', wind, 0.23), low ? 5400 : 9200);
  for (let i = 0; i < grass.count; i++) {
    const z = 8 - rng() * 79;
    const along = rng();
    const x = trail(z) + (rng() < 0.51 ? -1 : 1) * (0.52 + along ** 2.4 * 19);
    const size = 0.38 + rng() * 1.10;
    pose.position.set(x, groundY(x, z), z);
    pose.rotation.set(0, rng() * Math.PI * 2, (rng() - 0.5) * 0.30);
    pose.scale.set(size, size, size);
    pose.updateMatrix();
    grass.setMatrixAt(i, pose.matrix);
    grass.setColorAt(i, new T.Color().setScalar(0.76 + rng() * 0.31));
  }
  scene.add(grass);

  const foliage = windMaterial('#f1f0dc', wind, 0.14);
  const petals = windMaterial('#fff9ec', wind, 0.14);
  for (const [index, kind] of species.entries()) {
    const count = low ? 105 : 193;
    const variant = plantGeometry(kind, index + 12, false);
    const stems = new T.InstancedMesh(variant.green, foliage, count);
    const blooms = new T.InstancedMesh(variant.flowers, petals, count);
    for (let i = 0; i < count; i++) {
      const z = 6 - rng() * 61;
      const side = rng() < 0.5 ? -1 : 1;
      const x = trail(z) + side * (0.67 + rng() ** 2.1 * (index === 1 ? 12 : 9));
      const size = (0.36 + rng() * 0.59) * (kind === 'foxglove' ? 0.79 : 1);
      const nearExhibit = exhibits.some((e) => Math.hypot(e.x - x, e.z - z) < 0.68);
      pose.position.set(x, groundY(x, z), z);
      pose.rotation.set((rng() - 0.5) * 0.20, rng() * Math.PI * 2, (rng() - 0.5) * 0.34);
      pose.scale.setScalar(nearExhibit ? size * 0.32 : size);
      pose.updateMatrix();
      stems.setMatrixAt(i, pose.matrix);
      blooms.setMatrixAt(i, pose.matrix);
      blooms.setColorAt(i, new T.Color('#ffffff').lerp(new T.Color('#bba48c'), rng() * 0.31));
    }
    scene.add(stems, blooms);
  }
}

function blendPath(value: number, key: keyof typeof stations[number]) {
  const left = Math.min(stations.length - 2, Math.floor(value));
  const t = value - left;
  const a = stations[Math.max(0, left - 1)][key];
  const b = stations[left][key];
  const c = stations[left + 1][key];
  const d = stations[Math.min(stations.length - 1, left + 2)][key];
  return T.MathUtils.lerp(b, c, t) + 0.5 * t * (1 - t) * ((c - a - 2 * (c - b)) * (1 - t) + (2 * (c - b) - d + b) * t);
}

export function createMeadow(canvas: HTMLCanvasElement, reduced: boolean) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  const scene = new T.Scene();
  scene.background = new T.Color(colors.sky);
  const haze = new T.FogExp2(colors.haze, 0.040);
  scene.fog = haze;
  const backdrop = sky();
  scene.add(backdrop, makeTerrain());
  distantHills(scene);

  const camera = new T.PerspectiveCamera(54, 1, 0.045, 160);
  const north = new T.HemisphereLight('#fff8e9', '#abab70', 1.44);
  const sun = new T.DirectionalLight('#fff0c8', 2.15);
  sun.position.set(-5.3, 6, 1.8);
  const fill = new T.DirectionalLight('#d3e6ee', 0.42);
  fill.position.set(1, 3, -5);
  scene.add(north, sun, fill);

  const wind = { value: 0 };
  const narrow = matchMedia('(max-width: 700px)');
  const pointer = new T.Vector2();
  plantMeadow(scene, wind, narrow.matches);
  const features = exhibits.map((data, i) => {
    const material = new T.MeshStandardMaterial({
      vertexColors: true, side: T.DoubleSide, roughness: 0.68, emissive: data.color, emissiveIntensity: 0,
    });
    const foliage = new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide, roughness: 0.88 });
    const feature = featuredPlant(data.kind, i + 41, foliage, material);
    feature.plant.position.set(data.x, groundY(data.x, data.z), data.z);
    feature.plant.rotation.y = data.kind === 'foxglove' ? -1.05 : data.kind === 'daisy' ? -0.27 : 0.24;
    feature.plant.scale.setScalar(data.size);
    scene.add(feature.plant);
    return { ...feature, material };
  });

  function resize() {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, narrow.matches ? 1.35 : 1.5));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.fov = narrow.matches ? 61 : 48;
    camera.updateProjectionMatrix();
  }
  resize();
  window.addEventListener('resize', resize, { passive: true });
  window.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'mouse') pointer.set(event.clientX / innerWidth - 0.5, event.clientY / innerHeight - 0.5);
  }, { passive: true });

  return {
    render(progress: number, now: number) {
      const t = reduced ? 0 : now * 0.001;
      wind.value = t;
      const z = blendPath(progress, 'z');
      const x = blendPath(progress, 'x');
      const y = blendPath(progress, 'y');
      const px = reduced ? 0 : pointer.x;
      const py = reduced ? 0 : pointer.y;
      const stage = Math.round(progress);
      const exhibit = exhibits[stage - 1];
      const focus = exhibit ? 1 - T.MathUtils.smoothstep(Math.abs(progress - stage), 0.02, 0.43) : 0;
      const aimX = blendPath(progress, 'aimX');
      const aimY = blendPath(progress, 'aimY');
      const mobileAim = exhibit && narrow.matches
        ? T.MathUtils.lerp(aimX, x + (exhibit.x + 0.11 - x) * 3.4 / (stations[stage].z - exhibit.z), focus)
        : aimX;
      camera.position.set(x + px * 0.055, y + Math.sin(t * 0.7) * 0.012, z);
      camera.lookAt(mobileAim + px * 0.14, aimY - py * 0.075 - (narrow.matches ? focus * 0.55 : 0), z - 3.4);
      backdrop.position.copy(camera.position);
      haze.density = 0.040 + focus * 0.017;
      for (const [i, feature] of features.entries()) {
        const strength = i === stage - 1 ? focus : 0;
        feature.material.emissiveIntensity = strength * 0.14;
        feature.plant.rotation.z = Math.sin(t * 1.95 + i) * (0.016 - strength * 0.007);
        feature.plant.scale.setScalar(exhibits[i].size * (1 + strength * 0.04));
      }
      renderer.render(scene, camera);
    },
  };
}
