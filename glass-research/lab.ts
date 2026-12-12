import './lab.css';
import { frame, measure, exportData, type Result, type Mode } from './benchmark';
import type { Stage, Input } from './stage';

const get=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;
const view=get('viewer'), status=get('status'), tray=get('tray'), labels=get('labels');
const alternative=get<HTMLSelectElement>('alternative'), zoom=get<HTMLInputElement>('zoom');
const save=get<HTMLButtonElement>('save'),run=get<HTMLButtonElement>('run'),pause=get('pause');
const buttons=Array.from(document.querySelectorAll<HTMLButtonElement>('[data-mode]'));
type View=Mode|'compare';
type Slot={frame:HTMLIFrameElement,api:Stage,mode:Mode};
let slots:Slot[]=[], selected:View='A', busy=false, testing=false, frozen=false;
let split=innerWidth<700, last=0, cancelled='', first=0;
const input:Input={x:-1,y:-1,scroll:0,time:1000};
const params=new URLSearchParams(location.search);
const grid=params.get('grid')||'uv';
function close(){
  for(const s of slots){s.api.dispose();s.frame.remove();}
  slots=[];
}
async function load(mode:Mode):Promise<Slot>{
  const el=document.createElement('iframe');
  el.dataset.variant=mode;
  el.title=({A:'Original',B:'Procedural',C:'Analytical'})[mode];
  el.tabIndex=-1;
  el.src='./stage.html?'+new URLSearchParams({mode,grid});
  el.style.visibility='hidden';
  view.append(el);
  const begin=performance.now();
  try{
    while(!el.contentWindow?.glassStage){
      if(el.contentWindow?.glassError) throw Error(el.contentWindow.glassError);
      if(performance.now()-begin>45000) throw Error('Stage timed out. Reload to try again.');
      await frame();
    }
    return {frame:el,api:el.contentWindow.glassStage,mode};
  }catch(e){el.remove();throw e;}
}
function layout(){
  const compare=selected==='compare';
  view.className=compare?(split?'split':'pair'):'';
  get('options').hidden=!compare;
  get('divider').hidden=!compare||!split;
  labels.hidden=!compare||split;
  labels.lastElementChild!.textContent=alternative.selectedOptions[0].textContent;
  get('layout').textContent=split?'Side by side':'Split view';
  buttons.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===selected)));
}
function lock(on:boolean){
  busy=on;
  for(const b of document.querySelectorAll<HTMLButtonElement>('button,select,input')){
    if(b!==save && b!==run) b.disabled=on;
  }
  run.disabled=on&&!testing;
}
async function select(mode:View){
  if(busy) return;
  lock(true);
  status.textContent='Preparing the studio…';
  const state=slots[0]?.api.motion();
  const old=slots;
  const next:Slot[]=[];
  try{
    const modes:Mode[]=mode==='compare'?['A',alternative.value as Mode]:[mode];
    for(const key of modes) next.push(old.find(s=>s.mode===key)??await load(key));
    for(const s of old) if(!next.includes(s)){s.api.dispose();s.frame.remove();}
    slots=next;
    selected=mode;
    layout();
    for(const s of slots){
      if(state) s.api.motion(state);
      s.api.draw(input);
      s.frame.style.visibility='visible';
    }
    status.textContent='';
  }catch(e){
    for(const s of next) if(!old.includes(s)){s.api.dispose();s.frame.remove();}
    slots=old.filter(s=>s.frame.isConnected);
    status.textContent=String(e);
  }finally{lock(false);last=0;}
}
function tick(t:number){
  requestAnimationFrame(tick);
  if(busy||frozen||document.hidden||!slots.length) return;
  const elapsed=t-last,interval=1000/60;
  if(elapsed<interval-.5) return;
  input.time+=last?t-inputTime:interval;
  inputTime=t;
  last=elapsed>interval*2?t:last+interval;
  input.scroll=Math.min(.26,scrollY/innerHeight);
  try{for(const s of slots)s.api.draw(input);}
  catch(e){status.textContent=String(e);frozen=true;}
}
function point(e:PointerEvent){
  if(busy||frozen||get('dock').contains(e.target as Node)||get('divider').contains(e.target as Node))return;
  const pair=view.className==='pair';
  input.x=pair?(2*e.clientX/innerWidth)%1:e.clientX/innerWidth;
  input.y=pair?2*e.clientY/innerHeight-.5:e.clientY/innerHeight;
  if(input.y<0||input.y>1)input.x=-1;
}
const leave=()=>{input.x=input.y=-1;};
window.addEventListener('pointermove',point);
window.addEventListener('pointerdown',point);
window.addEventListener('pointerup',e=>{if(e.pointerType!=='mouse')leave();});
window.addEventListener('pointercancel',leave);
document.addEventListener('pointerleave',leave);
buttons.forEach(b=>b.onclick=()=>void select(b.dataset.mode as View));
alternative.onchange=()=>void select('compare');
get('layout').onclick=()=>{split=!split;layout();};
get('divider').querySelector('input')!.oninput=e=>document.body.style.setProperty('--cut',(e.target as HTMLInputElement).value+'%');
get('tools').onclick=()=>{
  tray.hidden=!tray.hidden;
  get('tools').setAttribute('aria-expanded',String(!tray.hidden));
};
pause.onclick=()=>{frozen=!frozen;last=0;pause.textContent=frozen?'Resume':'Freeze';};
zoom.oninput=()=>{
  input.z=+zoom.value;
  if(frozen)slots.forEach(s=>s.api.draw(input));
};
get('home').onclick=()=>{
  leave();window.scrollTo(0,0);input.scroll=0;zoom.value='1';input.z=1;
  if(frozen)pause.click();
};
document.addEventListener('visibilitychange',()=>{
  if(document.hidden&&testing)cancelled='Tab hidden';
  last=0;
});
window.addEventListener('resize',()=>{if(testing)cancelled='Viewport changed';});
const results:Result[]=[];
function display(){
  save.disabled=!results.length;
  get('results').innerHTML=results.length?`<table><thead><tr><th>Mode</th><th>FPS</th><th>1% low</th><th>P95 ms</th><th>CPU ms</th></tr></thead><tbody>${results.map(r=>`<tr><td>${r.mode}</td><td>${r.fps}</td><td>${r.low1}</td><td>${r.p95}</td><td>${r.cpuMs}</td></tr>`).join('')}</tbody></table>`:'';
}
save.onclick=()=>exportData(results);
run.onclick=async()=>{
  if(testing){cancelled='Stopped';return;}
  if(busy)return;
  testing=true;cancelled='';lock(true);run.textContent='Stop';
  results.length=0;display();
  const seconds=Number(get<HTMLSelectElement>('duration').value);
  const restore=selected;
  const state=slots[0]?.api.motion();
  const check=()=>{if(cancelled)throw Error(cancelled);};
  const notice=(message:string)=>{get('help').textContent=message;};
  document.body.style.overflow='hidden';
  try{
    close();
    for(const mode of ['A','B','C'] as const){
      check();selected=mode;layout();notice(mode+' / Loading');
      const begin=performance.now();
      const slot=await load(mode);
      slots=[slot];check();
      slot.api.draw({x:-1,y:-1,time:1000,scroll:0});
      slot.frame.style.visibility='visible';
      await frame();
      first=Math.round(performance.now()-begin);
      const data=await measure(mode,slot.api,seconds,check,notice);
      results.push({...data,firstFrameMs:first});
      display();close();
    }
    notice('Complete · Export JSON to share all three runs.');
  }catch(e){notice(String(e)+' · Repeat the sequence for a full comparison.');}
  finally{
    close();document.body.style.overflow='';
    testing=false;run.textContent='Run A → B → C';lock(false);
    await select(restore);
    if(state)for(const s of slots){s.api.motion(state);s.api.draw(input);}
  }
};
let inputTime=0;
const initial=params.get('mode') as View;
if(params.get('alt')==='C')alternative.value='C';
void select(buttons.some(b=>b.dataset.mode===initial)?initial:'A');
requestAnimationFrame(tick);
