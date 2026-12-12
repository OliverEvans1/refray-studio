"""Run against the combined Pages preview. Requires Playwright Chromium, Pillow, numpy."""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright

base = sys.argv[1].rstrip('/') if len(sys.argv)>1 else 'http://127.0.0.1:4174/glass-research'
out = Path('output/glass')
out.mkdir(exist_ok=True, parents=True)
poses = {
    'rest': (-1,-1), 'left': (.45,.49), 'right': (.73,.49),
    'up': (.59,.24), 'down': (.59,.74), 'pressure': (.59,.49),
    'release': (.59,.49), 'far': (-1,-1), 'near': (-1,-1),
    'transition': (-1,-1), 'mobile': (.53,.50), 'mobile-scroll': (.5,.38),
}
draw = """async ([state,name,x,y])=>{
  const stage=window.glassStage;
  stage.motion(state);
  const z = name==='near'?1.12:name==='far'?.82:1;
  const scroll = name.includes('scroll')||name==='transition'?.254:0;
  let time=1000;
  const step = (x,y)=>stage.draw({x,y,z,scroll,time:time+=100});
  for(let i=0;i<32;i++)step(x,y);
  if(name==='release')for(let i=0;i<58;i++)step(-1,-1);
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  const s=stage.inspect();
  return [s.spherePosition,s.rotation,s.surfacePressure,s.progress,s.section06.cameraPosition,s.triangles];
}"""
metrics = {}
with sync_playwright() as pw:
    browser = pw.chromium.launch(args=['--enable-gpu','--ignore-gpu-blocklist','--use-angle=d3d11'])
    for mobile in [False, True]:
        w,h = (390,844) if mobile else (1440,900)
        page = browser.new_page(viewport=dict(width=w,height=h),is_mobile=mobile,has_touch=mobile)
        page.on('pageerror',lambda e: print(e,flush=True))
        for mode in (['A','B','C'] if mobile else ['A','B','C','B-ico','B-custom']):
            grid = mode.split('-')[-1]
            page.goto(f'{base}/stage.html?mode={mode[0]}&grid={grid}')
            page.wait_for_function('!!window.glassStage')
            initial=page.evaluate('window.glassStage.motion()')
            assert page.evaluate("performance.getEntriesByType('resource').some(e=>e.name.endsWith('.glb'))")== (mode=='A')
            for name,(x,y) in poses.items():
                if name.startswith('mobile')!=mobile or ('-' in mode and name!='rest'):continue
                state=page.evaluate(draw,[initial,name,x,y])
                path=out/f'{name}-{mode}.png'
                page.screenshot(path=path)
                ref=np.asarray(Image.open(out/f'{name}-A.png').convert('RGB'),dtype=float)
                pixels=np.asarray(Image.open(path).convert('RGB'),dtype=float)
                diff=np.abs(pixels-ref)
                row=metrics.setdefault(name,{})
                if mode!='A':assert row['A']['pose'][:-1]==state[:-1],(mode,name,state)
                row[mode]=dict(pose=state,mae=round(float(diff.mean()),3),
                               p99=round(float(np.percentile(diff,99)),2),
                               changed20=round(100*float((diff.max(axis=2)>20).mean()),3))
            print(w,mode,flush=True)
        page.close()
    browser.close()
(out/'visual.json').write_text(json.dumps(metrics,indent=2))
html="""<!doctype html><meta charset=utf-8><title>REFRAY · Glass Research Lab</title>
<style>body{background:#08090d;color:#eef;font:15px system-ui;margin:2%}h1{font-size:22px}
header,section{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}
header{position:sticky;top:0;background:#11141c;padding:12px 0;text-align:center}
img{width:100%}h2{font-size:14px;color:#c3d6f1;margin-top:28px}small{color:#abc}</style>
<h1>REFRAY / Glass Research Lab</h1><p>Одинаковые время, камера и ввод. Нажмите на кадр для просмотра в полном разрешении.</p>
<header><b>A · Original</b><b>B · Procedural</b><b>C · Analytical</b></header>"""
for name,row in metrics.items():
    html+=f'<h2>{name.upper()}</h2><section>'
    for mode in 'ABC':
        path=f'{name}-{mode}.png'
        html+=f'<a href="{path}"><img alt="{name} {mode}" src="{path}"></a>'
    html+='</section>'
(out/'index.html').write_text(html,encoding='utf-8')

