"""Compare synchronized renders, not browser screenshots taken at unrelated times."""
import json
from pathlib import Path
import cv2 as cv
import numpy as np
import imageio_ffmpeg as ff
import subprocess

root=Path('output/migration')
report={}
def deviation(a,b):
    if isinstance(a,list):
        assert len(a)==len(b)
        return max((deviation(x,y) for x,y in zip(a,b)),default=0)
    if isinstance(a,float):return abs(a-b)
    return 0 if a==b else float('inf')
for screen in ['desktop','mobile']:
    a,b=[root/v/screen for v in ['original','b']]
    left,right=[json.loads((f/'states.json').read_text()) for f in [a,b]]
    assert len(left)==len(right)==526
    largest=0
    for l,r in zip(left,right):
        for key in ['camera','quaternion','fov','light','lightRotation','objects','progress','rotation','surface','surfacePressure','focus','fusing','scrollY','shadowOpacity']:
            error=deviation(l[key],r[key])
            largest=max(error,largest)
            assert error < 1e-7,(screen,l['i'],key,error)
    print(screen,'largest state delta',largest,flush=True)
    rows=[]
    for f in sorted(a.glob('*.png')):
        original=cv.imread(str(f))
        candidate=cv.imread(str(b/f.name))
        diff=cv.absdiff(original,candidate)
        rows.append(dict(file=f.name,mae=round(float(diff.mean()),4),pctOver20=round(float((diff.max(2)>20).mean()*100),4)))
    report[screen]=rows
    print(screen,len(rows),np.mean([r['mae'] for r in rows]),sorted(rows,key=lambda x:-x['mae'])[:6])
    subprocess.run([ff.get_ffmpeg_exe(),'-loglevel','error','-y','-i',str(a/'transitions.mp4'),'-i',str(b/'transitions.mp4'),'-filter_complex','hstack=inputs=2','-crf','15','-preset','veryfast','-pix_fmt','yuv420p','-movflags','+faststart',str(root/f'{screen}.mp4')],check=True)
(root/'diff.json').write_text(json.dumps(report,indent=2))
