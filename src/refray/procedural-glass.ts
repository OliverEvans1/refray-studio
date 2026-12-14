import { Euler, Matrix3, Matrix4, ShaderMaterial, type Scene, type Vector4 } from 'three';
import { liquidVertex, liquidNormal, prismFunctions } from './liquid-glass.ts';
import { interiorUniforms, interiorComposite, screenSurface, type GlassInterior } from './glass-interior.ts';

const screenVertex = `
uniform vec4 uScreen;
uniform vec2 uViewport;
varying vec3 vCenter;
varying vec2 vRayScale;
void main() {
  vCenter = modelViewMatrix[3].xyz;
  vRayScale = 1. / vec2(projectionMatrix[0][0], projectionMatrix[1][1]);
  vec2 uvScreen = uScreen.xy + position.xy * (uScreen.zw + 1. / uViewport);
  gl_Position = vec4(uvScreen * 2. - 1., 0., 1.);
}`;

const meshVertex = liquidVertex + `
varying vec3 vNormal, vPosition;
void main(){
  ${liquidNormal}
  vNormal = normalize(normalMatrix * objectNormal);
  vPosition = (modelViewMatrix * vec4(position + radial * deformation.w, 1.)).xyz;
  gl_Position = projectionMatrix * vec4(vPosition,1.);
}`;


const dropVertex = `
uniform vec4 uWave;
varying vec3 vNormal, vPosition;
void main(){
  vec3 axis = normalize(vec3(uWave.xy, 0.62));
  float d = dot(normal, axis);
  float phase = d * 6.0 - uWave.z;
  float offset = uWave.w * sin(phase);
  vec3 n = normal - (axis - normal*d)*(6.0*uWave.w*cos(phase));
  vNormal = normalize(normalMatrix * n);
  vPosition = (modelViewMatrix * vec4(position + normal*offset,1.)).xyz;
  gl_Position = projectionMatrix * vec4(vPosition,1.);
}`;

// The original transmission pass sees a constant dark studio. The floor,
// typography and projected video have their own compositing paths.
// Share a single PMREM reflection between the glass and clear coat.
const optics = `
#include <common>
#include <cube_uv_reflection_fragment>
uniform sampler2D studioMap;
uniform mat3 studioRotation;
uniform float gain, dispersion, worldRadius;
uniform vec4 uSurface;
#ifdef SMALL_DROP
  uniform vec4 uWave;
#endif
#if !defined(FUSION) && !defined(REEL_SCREEN)
  varying vec3 vNormal, vPosition;
#endif
${prismFunctions}
${interiorUniforms}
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
  // Approximate the exit direction from the local normal. Keep the
  // original fixed optical path for attenuation, even on a deformed shell.
  vec3 entry = refract(-V,N,1./1.46);
  float chord = max(.001,-2.*dot(radial,entry));
  vec3 rear = normalize(radial + chord*entry);
  vec3 outgoing = refract(entry,-rear,1.46);
  float lengthInGlass = .9*worldRadius;
  vec3 attenuation = exp(vec3(-4.96,-4.70,-4.11)*(lengthInGlass/1.8));
  vec3 backdrop = vec3(.005,.007,.011) * (1. + outgoing.y*.05 + dispersion*vec3(-1.,0.,1.)*outgoing.x);
  #ifdef SMALL_DROP
    attenuation = vec3(.03434,.05286,.0865)*exp(vec3(-5.4,-5.22,-4.7)*worldRadius);
  #endif
  return ((1.-f)*attenuation*backdrop + light*f)*(1.-.28*fc)+.28*light*coat;
}

void main() {
  #ifdef FUSION
    vec3 rayVS=vec3(vClip*uRayScale,-1.);
    // MSAA only sees the full-screen quad, not the silhouette inside its shader.
    // Sample coverage only along that silhouette, keeping interior rays single-pass.
    vec3 dx=dFdx(rayVS), dy=dFdy(rayVS);
    vec4 hit=traceSurface(normalize(rayVS));
    float footprint=max(length(dx),length(dy))*length(hit.xyz);
    if(hit.w<=0. && -hit.w>footprint) discard;
    float silhouette=1.;
    if(hit.w<=0. || abs(dot(unionNormal(hit.xyz),normalize(-hit.xyz)))<.25) {
      vec3 sum=vec3(0.); float count=0.;
      for(int s=0;s<4;s++) {
        vec2 offset=vec2(s==0||s==2?-.25:.25,s<2?-.25:.25);
        vec4 tap=traceSurface(normalize(rayVS+dx*offset.x+dy*offset.y));
        if(tap.w>0.) { sum+=tap.xyz; count+=1.; }
      }
      if(count==0.) discard;
      hit.xyz=sum/count;
      silhouette=count*.25;
    }
    vec3 pointVS=hit.xyz;
    vec3 N=unionNormal(pointVS), V=normalize(-pointVS);
  #elif defined(REEL_SCREEN)
    ${screenSurface}
  #else
    vec3 N=normalize(vNormal), V=normalize(-vPosition);
  #endif
  gl_FragColor=vec4(glassLight(N,V,N),1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #ifdef SMALL_DROP
    gl_FragColor.rgb=refrayGlass(gl_FragColor.rgb,N,V,uWave.z*.18,.23);
  #else
    vec3 c=refrayGlass(gl_FragColor.rgb,N,V,uSurface.x,uSurface.w);
    float edge=1.-clamp(dot(N,V),0.,1.);
    gl_FragColor=vec4(c,max(.22+.26*edge*edge,max(c.r,max(c.g,c.b))));
    #ifdef FUSION
      gl_FragColor *= silhouette;
    #else
      ${interiorComposite}
    #endif
  #endif
}`;

type Shape = {kind:'body' | 'screen'} | {kind:'drop'; wave:Vector4}
  | {kind:'fusion'; field:string; vertex:string; uniforms:ShaderMaterial['uniforms']};

export class GlassStudio {
  readonly dispersion = {value:.0015};
  readonly #rotation = new Matrix4();
  readonly #euler = new Euler();
  readonly #view = new Matrix3();

  readonly scene: Scene;
  readonly surface: Vector4;
  readonly cursor: Vector4;
  readonly interior: GlassInterior;

  constructor(scene: Scene, surface: Vector4, cursor: Vector4, interior: GlassInterior) {
    this.scene = scene;
    this.surface = surface;
    this.cursor = cursor;
    this.interior = interior;
  }

  material(shape:Shape) {
    const map = this.scene.environment!;
    const {width,height} = map.image;
    const uniforms = {
      studioMap:{value:map},studioRotation:{value:new Matrix3()},gain:{value:1},
      worldRadius:{value:1},dispersion:shape.kind==='drop'?{value:.001}:this.dispersion,
      uSurface:{value:this.surface},uOpticalCursor:{value:this.cursor},
      ...(shape.kind==='fusion'?shape.uniforms:shape.kind==='drop'?{uWave:{value:shape.wave}}:this.interior.uniforms),
    };
    const shader = new ShaderMaterial({
      uniforms,
      // Coverage must blend with the scene instead of overwriting edge pixels.
      transparent: shape.kind === 'fusion',
      premultipliedAlpha: shape.kind === 'fusion',
      defines: { ENVMAP_TYPE_CUBE_UV: 1, CUBEUV_MAX_MIP: Math.log2(height/4).toFixed(1),
        CUBEUV_TEXEL_WIDTH: 1/width, CUBEUV_TEXEL_HEIGHT: 1/height,
        ...(shape.kind==='fusion'?{FUSION:1}:shape.kind==='drop'?{SMALL_DROP:1}:shape.kind==='screen'?{REEL_SCREEN:1}:{}) },
      vertexShader: shape.kind==='fusion'?shape.vertex:shape.kind==='drop'?dropVertex:shape.kind==='screen'?screenVertex:meshVertex,
      fragmentShader: (shape.kind==='fusion'?shape.field:'')+optics,
    });
    shader.onBeforeRender = (_, __, camera, ___, object) => {
      const {x,y,z} = this.scene.environmentRotation;
      this.#rotation.makeRotationFromEuler(this.#euler.set(-x,-y,-z));
      uniforms.studioRotation.value.setFromMatrix4(this.#rotation).multiply(this.#view.setFromMatrix4(camera.matrixWorld));
      uniforms.worldRadius.value = object.matrixWorld.getMaxScaleOnAxis();
      uniforms.gain.value = this.scene.environmentIntensity;
    };
    return shader;
  }
}
