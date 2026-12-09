"""Deterministic synthetic workload for performance comparison, not accuracy."""
import hashlib
import importlib.util
import json
import statistics
import time
from pathlib import Path
from unittest.mock import patch
from PIL import ImageDraw

spec=importlib.util.spec_from_file_location('fixture',Path(__file__).with_name('test-strict-status-evidence.py'))
f=importlib.util.module_from_spec(spec);spec.loader.exec_module(f)
s=f.s

def workload():
    cases=[]
    for col in (1,3,5):
        for kinds in ((),('gray',),('red',),('gold','red'),('partial_red',),
                      ('mixed_gold_red',),('red','gray','red'),('gold','gold','red','red')):
            cases.append((f.roster(kinds,badge='none',col=col),col,1800))
        im=f.roster(('red',),badge='none',col=col)
        f.heart(im,s.r.CENTERS[col-1]+44,900,'gray')
        cases.append((im,col,1800))
        im=f.roster((),badge='none',col=col)
        x=s.r.CENTERS[col-1]
        ImageDraw.Draw(im).rectangle((x-7,894,x+7,906),fill=f.COLORS['red'])
        cases.append((im,col,1800))
    return cases

def main():
    cases=workload();templates=[f.heart_ref()]
    def run():
        return [s.hearts(im,col,y,templates,cell_visible=True) for im,col,y in cases]
    with patch.object(s,'slot',wraps=s.slot) as counted:
        baseline=run();slot_calls=counted.call_count
    times=[]
    for _ in range(5):
        start=time.perf_counter();value=run();times.append(time.perf_counter()-start)
        if value!=baseline:raise AssertionError('Non-deterministic output')
    print(json.dumps({'cases':len(cases),'resultSha256':hashlib.sha256(json.dumps(baseline,sort_keys=True).encode()).hexdigest(),
        'slotCalls':slot_calls,'medianSeconds':round(statistics.median(times),4),'runs':len(times)}))

if __name__=='__main__':main()
