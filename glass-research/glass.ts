import {
  BufferGeometry, Euler, Group, IcosahedronGeometry, Matrix3, Matrix4, Mesh, PlaneGeometry,
  ShaderMaterial, SphereGeometry, Vector4, type MeshPhysicalMaterial, type Scene,
} from 'three';
import { liquidVertex, liquidNormal, prismFunctions } from '../src/refray/liquid-glass';
import { analyticVertex, analyticHit } from './intersection';

const query = new URLSearchParams(location.search);
const variant = query.get('mode');
const analytical = variant === 'C';

// An indexed UV grid keeps the vertex shader cheap. The optional equal-area
// latitude grid trades polar density for equatorial resolution.
function grid(): BufferGeometry {
  if (query.get('grid') === 'ico') return new IcosahedronGeometry(1, 23);
  const sphere = new SphereGeometry(1, 96, 64);
  if (query.get('grid') !== 'custom') return sphere;
  const { position, normal } = sphere.attributes;
  for (let i = 0; i < position.count; i++) {
    const y = 1 - 2 * Math.floor(i / 97) / 64;
    const r = Math.sqrt(1 - y * y);
    const phi = 2 * Math.PI * (i % 97) / 96;
    position.setXYZ(i, -r * Math.cos(phi), y, r * Math.sin(phi));
    normal.setXYZ(i, position.getX(i), y, position.getZ(i));
  }
  return new BufferGeometry().copy(sphere);
}

export async function labModel(load: () => Promise<{scene: Group}>) {
  if (variant === 'A') return load();
  const scene = new Group();
  const mesh = new Mesh(analytical ? new PlaneGeometry(2, 2) : grid());
  mesh.frustumCulled = false;
  scene.add(mesh);
  return { scene };
}

const meshVertex = liquidVertex + `
varying vec3 vNormal, vPosition;
void main(){
  ${liquidNormal}
  vNormal = normalize(normalMatrix * objectNormal);
  vPosition = (modelViewMatrix * vec4(position + radial * deformation.w, 1.)).xyz;
  gl_Position = projectionMatrix * vec4(vPosition,1.);
}`;

// Single PMREM lookup shared by the glass and clear coat. The Hero has no
// opaque objects behind the shell in the transmission buffer. Its text and
// studio floor are composited separately by the original passes.
const optics = `
#include <common>
#include <cube_uv_reflection_fragment>
uniform sampler2D studioMap;
uniform mat3 studioRotation;
uniform float gain, dispersion, worldRadius;
${prismFunctions}

float film(float f0,float nv,float rough) {
  vec4 r = vec4(-1.,-.0275,-.572,.022)*rough + vec4(1.,.0425,1.04,-.04);
  float a = min(r.x*r.x, exp2(-9.28*nv))*r.x + r.y;
  return f0 * (-1.04*a+r.z) + 1.04*a+r.w;
}
vec3 glassLight(vec3 N,vec3 V,vec3 radial){
  float nv = clamp(dot(N,V),0.,1.);
  vec3 d = max(abs(dFdx(N)),abs(dFdy(N)));
  float rough = min(1.,.0525 + max(d.x,max(d.y,d.z)));
  vec3 ray = normalize(mix(reflect(-V,N),N,rough*rough));
  vec3 light = textureCubeUV(studioMap,studioRotation * ray,rough).rgb * gain;
  float f = film(.03496596,nv,rough);
  float coat = film(.04,nv,rough);
  float fc = .04+.96*exp2((-5.55473*nv-6.98316)*nv);
  // Two interfaces. The signed chord to the rear interface determines
  // attenuation and the small angular tint of the dark studio background.
  vec3 entry = refract(-V,N,1./1.46);
  float chord = max(.001,-2.*dot(radial,entry));
  vec3 rear = normalize(radial + chord*entry);
  vec3 outgoing = refract(entry,-rear,1.46);
  float lengthInGlass = .9*worldRadius*${analytical ? 'clamp(.5*chord,.73,1.)' : '1.'};
  vec3 attenuation = exp(vec3(-4.96,-4.70,-4.11)*(lengthInGlass/1.8));
  vec3 backdrop = vec3(.005,.007,.011) * (1. + outgoing.y*.05 + dispersion*vec3(-1.,0.,1.)*outgoing.x);
  return ((1.-f)*attenuation*backdrop + light*f)*(1.-.28*fc)+.28*light*coat;
}
void main() {
  ${analytical ? analyticHit : 'vec3 N=normalize(vNormal), V=normalize(-vPosition), radial=N;'}
  gl_FragColor=vec4(glassLight(N,V,radial),1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  vec3 c = refrayGlass(gl_FragColor.rgb,N,V,uSurface.x,uSurface.w);
  float edge = 1.-clamp(dot(N,V),0.,1.);
  gl_FragColor = vec4(c,max(.22+.26*edge*edge,max(c.r,max(c.g,c.b))));
}`;

export function labMaterial(base: MeshPhysicalMaterial, scene: Scene, surface: Vector4, cursor: Vector4) {
  if (variant === 'A') return base;
  const map = scene.environment!;
  const {width,height} = map.image;
  const uniforms = {
    studioMap: {value: map}, studioRotation: {value: new Matrix3()},
    gain: {value: 1}, worldRadius: {value: 1}, dispersion: {value: 0},
    uOpticalCursor: {value: cursor}, uSurface: {value: surface},
  };
  const shader = new ShaderMaterial({
    uniforms,
    defines: { ENVMAP_TYPE_CUBE_UV: 1, CUBEUV_MAX_MIP: Math.log2(height/4).toFixed(1),
      CUBEUV_TEXEL_WIDTH: 1/width, CUBEUV_TEXEL_HEIGHT: 1/height },
    vertexShader: analytical ? analyticVertex : meshVertex,
    fragmentShader: (analytical
      ? 'varying vec3 vRay; uniform mat4 modelMatrix; uniform mat3 normalMatrix;\n' + liquidVertex
      : 'varying vec3 vNormal,vPosition; uniform vec4 uSurface;\n') + optics,
  });
  const euler = new Euler(), rotation = new Matrix4(), view = new Matrix3();
  shader.onBeforeRender = (_, __, camera, ___, object) => {
    const {x,y,z} = scene.environmentRotation;
    rotation.makeRotationFromEuler(euler.set(-x,-y,-z));
    uniforms.studioRotation.value.setFromMatrix4(rotation).multiply(view.setFromMatrix4(camera.matrixWorld));
    uniforms.worldRadius.value = object.matrixWorld.getMaxScaleOnAxis();
    uniforms.gain.value = scene.environmentIntensity;
    uniforms.dispersion.value = base.dispersion;
  };
  return shader;
}
