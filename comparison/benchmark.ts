import type { Stage, Input } from './stage';

export type Mode='A'|'B';
export const frame=()=>new Promise<number>(resolve=>requestAnimationFrame(resolve));
const mean=(a:number[])=>a.reduce((s,n)=>s+n,0)/a.length;
const pct=(sorted:number[],q:number)=>sorted[Math.ceil(q*sorted.length)-1];
const round=(n:number)=>Math.round(n*100)/100;

function trajectory(t:number):Input {
  const phase=2*Math.PI*t/15000;
  const leg = Math.abs(t/15000%2-1);
  const position=t<=0?0:8*(1-leg);
  const progress=Math.min(7,Math.floor(position)+Math.max(0,position%1-.32)/.68);
  return {time:t+4000,x:.54+.17*Math.sin(2*phase),y:.5+.14*Math.cos(3*phase),progress};
}

// Poll results several frames later; do not fence or stall the foreground render.
function timer(canvas: HTMLCanvasElement) {
  const gl=canvas.getContext('webgl2')!;
  const ext=gl.getExtension('EXT_disjoint_timer_query_webgl2');
  const pending:WebGLQuery[]=[];
  const samples:number[]=[];
  let invalid=false;
  return {
    start(){
      if(!ext||invalid)return false;
      if(gl.getParameter(ext.GPU_DISJOINT_EXT)){invalid=true;return false;}
      while(pending.length && gl.getQueryParameter(pending[0],gl.QUERY_RESULT_AVAILABLE)){
        const q=pending.shift()!;
        samples.push(gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6);
        gl.deleteQuery(q);
      }
      if(pending.length>8)return false;
      const q=gl.createQuery();
      if(!q)return false;
      pending.push(q);
      gl.beginQuery(ext.TIME_ELAPSED_EXT,q);
      return true;
    },
    end(){gl.endQuery(ext!.TIME_ELAPSED_EXT);},
    result(){
      pending.forEach(q=>gl.deleteQuery(q));
      if(!samples.length||invalid||gl.getParameter(ext!.GPU_DISJOINT_EXT))return null;
      samples.sort((a,b)=>a-b);
      return {count:samples.length,median:round(pct(samples,.5)),p95:round(pct(samples,.95)),mean:round(mean(samples))};
    },
  };
}

export async function measure(mode:Mode,stage:Stage,canvas:HTMLCanvasElement,seconds:number,check:()=>void,notice:(s:string)=>void) {
  const gpu=timer(canvas);
  const info=stage.device();
  const duration=seconds*1000;
  let last=0,start=0;
  const intervals:number[]=[],cpu:number[]=[],calls:number[]=[],tris:number[]=[],passes:number[]=[];
  const sections=Array.from({length:8},()=>({frames:0,ms:0,cpu:0,calls:0,tris:0,passes:0}));
  const bins:{startSeconds:number,frames:number,elapsedMs:number}[]=[];
  const warm=await frame();
  let label='';
  for(;;){
    check();
    const t=await frame();
    check();

    const age=t-warm;
    const next=mode+' / '+(age<3000?'Warming up':Math.ceil((duration-(t-(start||t)))/1000)+' s remaining');
    if(next!==label){label=next;notice(next);}
    if(age<3000){stage.draw(trajectory(age-3000));last=t;continue;}
    if(!start) {start=last=t;stage.draw(trajectory(0));continue;}
    const dt=t-last;
    last=t;
    const timed=intervals.length%5===0 && gpu.start();
    const sample=stage.draw(trajectory(Math.min(duration,t-start)));
    if(timed)gpu.end();
    const section=sections[Math.round(trajectory(t-start).progress)];
    section.frames++;section.ms+=dt;section.cpu+=sample.cpu;section.calls+=sample.calls;
    section.tris+=sample.triangles;section.passes+=sample.passes;
    intervals.push(dt);cpu.push(sample.cpu);calls.push(sample.calls);tris.push(sample.triangles);passes.push(sample.passes);
    const i=Math.floor((t-start-dt)/5000);
    const bin=bins[i]??={startSeconds:i*5,frames:0,elapsedMs:0};
    bin.frames++;bin.elapsedMs+=dt;
    if(t-start>=duration) break;
  }
  const sorted=intervals.slice().sort((a,b)=>a-b);
  const low=sorted.slice(-Math.ceil(sorted.length*.01));
  const trace=bins.filter(Boolean).map(b=>({...b,fps:round(1000*b.frames/b.elapsedMs)}));
  return {mode,...info,...stage.resources(), targets:stage.buffers(),gpuMs:gpu.result(),
    requestedSeconds:seconds,elapsedMs:last-start,frames:sorted.length,
    fps:round(1000/mean(sorted)),low1:round(1000/mean(low)),
    p95:round(pct(sorted,.95)),p99:round(pct(sorted,.99)),maxFrameMs:round(sorted.at(-1)!),
    cpuMs:round(mean(cpu)),drawCalls:round(mean(calls)),triangles:round(mean(tris)),passes:round(mean(passes)),
    sections,stability:trace,intervalsMs:intervals.map(round)};
}
export type Result=Awaited<ReturnType<typeof measure>> & {firstFrameMs:number};
export function exportData(results:Result[]){
  const data={date:new Date().toISOString(),userAgent:navigator.userAgent,results,
    method:'Single active renderer. 3s warmup. Same 15s forward / 15s reverse input, uncapped RAF. Section totals grouped by nearest input anchor. CPU measures JS scene.render submission. FPS from rendered RAF intervals. 1% low = reciprocal of mean slowest 1%. First frame = iframe creation to RAF after first draw, includes cache effects. Passes = scene renders plus auxiliary target binds. Resource Timing totals for stage only, transfer includes headers and cache hits may be zero.'};
  const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
  const link=document.createElement('a');
  link.href=url;link.download='refray-glass-'+Date.now()+'.json';link.click();
  setTimeout(()=>URL.revokeObjectURL(url),5000);
}
