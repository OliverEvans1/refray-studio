"""Deterministic A/B renders. Run from repository root with original or b."""
from pathlib import Path
import json, sys, math
from playwright.sync_api import sync_playwright
import imageio_ffmpeg as ff, subprocess

variant=sys.argv[1]
base=sys.argv[2] if len(sys.argv)>2 else 'http://127.0.0.1:4174/procedural/compare/'
root=Path('output/migration')
with sync_playwright() as pw:
    browser=pw.chromium.launch(args=['--enable-gpu','--ignore-gpu-blocklist','--use-angle=d3d11'])
    for screen,w,h in [('desktop',1440,900),('mobile',390,844)]:
        out=root/variant/screen
        out.mkdir(parents=True,exist_ok=True)
        page=browser.new_page(viewport=dict(width=w,height=h),is_mobile=w<700,has_touch=w<700)
        errors=[]
        page.on('pageerror',lambda e: errors.append(str(e)))
        page.on('console',lambda msg:errors.append(msg.text) if msg.type=='error' else None)
        page.goto(base+variant+'/')
        page.wait_for_function('!!window.glassStage || !!window.glassError',timeout=20000)
        page.evaluate("document.fonts.ready")
        page.add_style_tag(content='*{transition-duration:0s!important;animation-play-state:paused!important}')
        log=[]
        frames=list(range(141))+list(range(139,-1,-1))
        for i,k in enumerate(frames):
            state=page.evaluate("""async ([p,i])=>{
              const s=window.glassStage;
              const x=.56+.16*Math.sin(i*.15),y=.5+.16*Math.cos(i*.12);
              const counters=s.draw({progress:p,time:1000+100*i,x,y,snap:true});
              await new Promise(resolve=>requestAnimationFrame(resolve));
              return {p,i,counters,...s.inspect(),scrollY};
            }""",[k/20,i])
            log.append(state)
            page.screenshot(path=out/f'{i:03}.png')
            if i%40==0:print(screen,i,state['progress'],state['triangles'],errors[:1],flush=True)
            assert not errors,errors[:2]
        for j in range(7):
            sequence=[j+.17,j+.73,j+.24,j+.82,j+.41]+[j+.41]*30
            for p in sequence:
                i=len(log)
                state=page.evaluate("""([p,i])=>{
                  const s=window.glassStage;
                  s.draw({progress:p,time:29000+33.333*(i-281),x:.64,y:.41});
                  return {p,i,...s.inspect(),scrollY};
                }""",[p,i])
                log.append(state)
                if i%35==0 or i%35==5:page.screenshot(path=out/f'seek-{i}.png')
            assert abs(log[-1]['progress']-j-.41)<.002
        assert not errors,errors
        (out/'states.json').write_text(json.dumps(log))
        page.close()
        subprocess.run([ff.get_ffmpeg_exe(),'-loglevel','error','-y','-framerate','10','-i',str(out/'%03d.png'),'-c:v','libx264','-preset','veryfast','-crf','15','-pix_fmt','yuv420p','-movflags','+faststart',str(out/'transitions.mp4')],check=True)
    browser.close()
