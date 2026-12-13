from pathlib import Path
import json,math,collections
OUT=Path(__file__).resolve().parent
d=json.loads((OUT/'board-scene.json').read_text(encoding='utf8'))
def area(points):
    return sum(a[0]*b[1]-b[0]*a[1] for a,b in zip(points,points[1:]+points[:1]))/2
def walk(x):
    if isinstance(x,dict):
        for v in x.values():yield from walk(v)
    elif isinstance(x,list):
        for v in x:yield from walk(v)
    elif isinstance(x,float):yield x
assert all(math.isfinite(v) for v in walk(d))
outline=d['board']['outline'];bounds=[min(p[0] for p in outline),min(p[1] for p in outline),max(p[0] for p in outline),max(p[1] for p in outline)]
assert abs(bounds[2]-bounds[0]-58.42)<1e-4
assert abs(bounds[3]-bounds[1]-106.553)<1e-4
assert len(outline)>58 and abs(area(outline))>6000
assert d['board']['nominalThicknessMm']==1.6
assert len({(c['id'],c['ref']) for c in d['components']})==260
assert len([c for c in d['components'] if c['ref']=='MSP1'])==1
assert next(c for c in d['components'] if c['ref']=='MSP1')['footprint']=='PM0064A-MFG'
assert next(c for c in d['components'] if c['ref']=='XDS1')['footprint']=='PDT0128A'
bad=[{'ref':b['ref'],'index':b['sourceIndex'],'area':area(b['contour'])} for b in d['componentBodies'] if abs(area(b['contour']))<1e-10 or b['maxZMm']<=b['minZMm']]
fitted={c['id'] for c in d['components'] if c['fitted']}
assert all(b['componentId'] in fitted for b in d['componentBodies'])
holes=d['board']['holes'];hole_keys=[tuple(round(x,3) for x in h['xy'])+(round(h['diameterMm'],3),) for h in holes]
assert len(hole_keys)==len(set(hole_keys))
summary={'boardDimensionsMm':[round(bounds[2]-bounds[0],6),round(bounds[3]-bounds[1],6),1.6],'outlineVertices':len(outline),'outlineAreaMm2':round(abs(area(outline)),6),'allComponents':len(d['components']),'fittedComponents':len(fitted),'bodyCount':len(d['componentBodies']),'nativeExtrusions':sum(not b['isStepEnvelope'] for b in d['componentBodies']),'missingStepEnvelopeCount':len(d['missingSTEP']),'drillHoles':len(holes),'duplicateDrillHoles':0,'degenerateBodies':bad,'finiteNumbers':True,'targetMcuRef':'MSP1','debugMcuRef':'XDS1','limitations':'This verifies source extraction, not full physical mechanical 1:1 detail. Referenced STEP payloads are absent in the official ZIP.'}
(OUT/'geometry-validation.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2),encoding='utf8')
print(json.dumps(summary,ensure_ascii=False))
