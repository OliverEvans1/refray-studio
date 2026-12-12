import '../src/styles/refray-hero.css';
import '../src/styles/refray-sections.css';
import { RefrayScene } from '../src/refray/scene';
import { mountStudioSections } from '../src/refray/sections';
import { ScrollTimeline } from '../src/refray/scroll-timeline';

mountStudioSections();
const canvas = document.querySelector<HTMLCanvasElement>('#sphere-canvas')!;
const scene = new RefrayScene(canvas, document.querySelector('.story-stage')!);
const chapters = Array.from(document.querySelectorAll<HTMLElement>('#refray-page > .chapter'));
const timeline = new ScrollTimeline();
const renderer = scene.renderer;
let passes = 0;
const targets = new Set<string>();
const render = renderer.render.bind(renderer);
const target = renderer.setRenderTarget.bind(renderer);
renderer.info.autoReset = false;
let glyphSize:number[]|null=null;
renderer.render = (...args) => {
  passes++;
  if(passes>1&&!glyphSize){
    const obj=args[0].children[0] as {material?:{uniforms?:{uGlyphs?:{value?:{image:HTMLCanvasElement}}}}};
    const image=obj?.material?.uniforms?.uGlyphs?.value?.image;
    if(image)glyphSize=[image.width,image.height];
  }
  render(...args);
};
renderer.setRenderTarget = (rt, ...rest) => {
  if (rt) {
    passes++;
    targets.add(Math.floor(rt.width)+'×'+Math.floor(rt.height)+' MSAA '+rt.samples);
  }
  target(rt,...rest);
};
let fault = '';
renderer.debug.onShaderError = (gl,program,vs,fs) => {
  fault = [gl.getProgramInfoLog(program),gl.getShaderInfoLog(vs),gl.getShaderInfoLog(fs)].join(' ');
  console.error(fault);
};
canvas.addEventListener('webglcontextlost', () => { fault = 'WebGL context lost'; });
function resize(){
  scene.resize();
  timeline.measure(chapters);
}
function resources() {
  const entries = [...performance.getEntriesByType('navigation'),...performance.getEntriesByType('resource')] as PerformanceResourceTiming[];
  return {encodedBytes: entries.reduce((sum,e)=>sum+e.encodedBodySize,0),
    transferBytes: entries.reduce((sum,e)=>sum+e.transferSize,0),
    resources: entries.map(e=>[new URL(e.name).pathname,e.encodedBodySize])};
}
function device(){
  const gl=renderer.getContext();
  const ext=gl.getExtension('WEBGL_debug_renderer_info');
  return {
    gpu:ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
    viewport:[innerWidth,innerHeight], dpr:renderer.getPixelRatio(), resolution:[canvas.width,canvas.height],
    reducedMotion:matchMedia('(prefers-reduced-motion: reduce)').matches,
    finePointer:matchMedia('(pointer:fine) and (hover:hover)').matches,
    environment:scene.getPerformanceSnapshot().environmentMap,
    glyphTexture:glyphSize,
  };
}
export type Input = {x:number,y:number,progress:number,time:number,snap?:boolean,raw?:boolean};
const camera=scene.camera;
function scrollFor(p:number){
  // Invert the actual scroll timeline, including the rest ranges at native anchors.
  const index=Math.min(6, Math.floor(p));
  const top=(i:number)=>i===7 ? document.documentElement.scrollHeight-innerHeight : chapters[i].offsetTop;
  if(Number.isInteger(p)) return top(p);
  let lo=top(index),hi=top(index+1);
  for(let n=0;n<16;n++){
    const mid=(lo+hi)/2;
    if(timeline.progress(mid)<p) lo=mid; else hi=mid;
  }
  return Math.round(hi);
}
const api = {
  inspect:()=>({...scene.inspect(),camera:camera.position.toArray(),quaternion:camera.quaternion.toArray(),
    fov:camera.fov,light:scene.scene.environmentIntensity,lightRotation:scene.scene.environmentRotation.toArray(),
    objects:scene.scene.children.map(o=>[o.visible,o.position.toArray(),o.scale.toArray()])}),
  resources,device,resize,
  draw(input: Input){
    if(fault) throw Error(fault);
    const y = input.raw ? Math.round(input.progress) : scrollFor(input.progress);
    if(scrollY !== y) window.scrollTo({top:y,behavior:'instant'});
    scene.setScrollProgress(input.raw ? timeline.progress(y) : input.progress, input.snap);
    if(input.x < 0) scene.pointerLeave();
    else scene.pointerMove(input.x * innerWidth, input.y * innerHeight);
    renderer.info.reset();
    passes=0;
    const start=performance.now();
    scene.render(input.time);
    const cpu=performance.now()-start;
    const {calls,triangles}=renderer.info.render;
    return {cpu,calls,triangles,passes};
  },
  buffers:()=>Array.from(targets),
  dispose(){scene.dispose();renderer.forceContextLoss();},
};
export type Stage = typeof api;
declare global { interface Window { glassStage?:Stage; glassError?:string } }
try {
  await scene.load();
  document.querySelector<HTMLElement>('#refray-page')!.dataset.cinematic='ready';
  document.querySelector('#scene-status')!.classList.add('is-hidden');
  // A hidden iframe can resolve fonts.ready before the title face is requested.
  // HeroLens checks the computed font before enabling its refraction pass.
  const title = document.querySelector<HTMLElement>('#hero .hero-title')!;
  const style = getComputedStyle(title);
  const face = await document.fonts.load(
    `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`, title.textContent || 'SEE FURTHER',
  );
  if (!face.length) throw Error('Hero typeface unavailable');
  await document.fonts.ready;
  resize();
  window.addEventListener('resize',resize);
  targets.clear();
  window.glassStage = api;
} catch(e) {window.glassError=String(e); console.error(e);}
