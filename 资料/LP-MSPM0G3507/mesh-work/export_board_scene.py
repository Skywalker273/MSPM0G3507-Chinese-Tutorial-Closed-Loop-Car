"""Extract real TI Altium source geometry, not a hand-positioned concept board.

All writes stay in this script's mesh-work directory. Geometry remains in mm.
Missing referenced STEP payloads are explicitly flagged as source envelopes.
"""
from pathlib import Path
import collections, hashlib, json, math, re
import openpyxl

OUT=Path(__file__).resolve().parent
BASE=OUT.parent
SOURCE=next((BASE/'design').rglob('*ASCII.PcbDoc'))
MIL=.0254
raw=SOURCE.read_text(encoding='latin1')
records=[]
for line in raw.splitlines():
    if 'RECORD=' not in line:continue
    record={}
    for item in line.split('|'):
        if '=' in item:
            k,v=item.split('=',1);record[k]=v
    records.append(record)
by=collections.defaultdict(list)
for r in records:by[r.get('RECORD')].append(r)

def val(v,default=0):
    if v is None:return default
    return float(str(v).replace('mil','').strip() or default)
def mm(v):return val(v)*MIL
def rnd(v):return round(v,6)
def color(v):
    n=int(v or 0)
    return '#%02x%02x%02x'%(n&255,(n>>8)&255,(n>>16)&255)

# Nominal dimensions and origin are from the official centerline fabrication data.
board=by['Board'][0]
ox,oy=val(board['ORIGINX']),val(board['ORIGINY'])
width,height=58.42,106.553
cx,cy=ox+width/MIL/2,oy+height/MIL/2
def point(x,y,internal=False):
    factor=1/10000 if internal else 1
    return [rnd((val(x)*factor-cx)*MIL),rnd((val(y)*factor-cy)*MIL)]
def point_from(r,x='X',y='Y'):return point(r.get(x),r.get(y))

def contour(r,prefix='V',count=None,internal=False):
    if count is None:
        count=int(r.get('MAINCONTOURVERTEXCOUNT',0))
        if not count:count=len([k for k in r if re.fullmatch(prefix+'X'+r'\d+',k)])
    result=[]
    for i in range(count):
        xkey=prefix+'X'+str(i);ykey=prefix+'Y'+str(i)
        if xkey not in r or ykey not in r:continue
        p=point(r[xkey],r[ykey],internal)
        if not result or p!=result[-1]:result.append(p)
        # Altium curved polygon vertices store start point + arc center/angles.
        if prefix=='V' and r.get('KIND'+str(i))=='1':
            center=point(r.get('CX'+str(i)),r.get('CY'+str(i)))
            radius=mm(r.get('R'+str(i)))
            start=val(r.get('SA'+str(i)));end=val(r.get('EA'+str(i)))
            sweep=(end-start)%360
            if not sweep and end!=start:sweep=360
            segments=max(2,math.ceil(abs(sweep)/8),math.ceil(abs(math.radians(sweep)*radius)/.12))
            for n in range(1,segments+1):
                a=math.radians(start+sweep*n/segments)
                q=[rnd(center[0]+radius*math.cos(a)),rnd(center[1]+radius*math.sin(a))]
                if q!=result[-1]:result.append(q)
    if len(result)>1 and result[0]==result[-1]:result.pop()
    return result

def region_geometry(r):
    internal='MVX0' in r
    exterior=contour(r,'MV' if internal else 'V',internal=internal)
    holes=[]
    for i in range(int(r.get('HOLECOUNT',0))):
        hole=contour(r,'H'+str(i)+'V',int(r.get('HOLE'+str(i)+'VERTEXCOUNT',0)),True)
        if len(hole)>=3:holes.append(hole)
    return exterior,holes

components={r['ID']:r for r in by['Component']}
designators={r['COMPONENT']:r['TEXT'] for r in by['Text'] if r.get('DESIGNATOR','').upper()=='TRUE' and r.get('COMPONENT') is not None}
bomfile=next((BASE/'design').rglob('*BOM*.xlsx'))
bomrows=list(openpyxl.load_workbook(bomfile,data_only=True).active.values)
bom={}
for row in bomrows[1:]:
    if not row[2]:continue
    for ref in str(row[2]).split(','):
        bom[ref.strip()]={'fitted':str(row[0]).lower()=='fitted','description':row[1],'partNumber':row[3],'manufacturer':row[5],'package':row[6],'value':row[7]}

result={
    'schema':1,'units':'mm','boardName':'TI LP-MSPM0G3507','designRevision':'MCU098A / SLAR172A',
    'coordinateSystem':{'points':'CAD XY, centered on nominal PCB rectangle','three':'[x, height, -y]','topSurfaceHeightMm':0,'bottomSurfaceHeightMm':-1.6,'note':'All exported contours are already in board-global coordinates. Do not apply component placement again.'},
    'board':{'nominalWidthMm':width,'nominalHeightMm':height,'nominalThicknessMm':1.6,'sourceOriginMil':[ox,oy],'sourceCenterMil':[cx,cy],'sourceBoardExpandedOutline':contour(board),'outline':None,'outlineStatus':'awaiting ODB centerline export; expanded Altium Board polygon retained separately','substrate':'FR-4 High Tg','solderMask':'matte red','holes':[]},
    'components':[],'componentBodies':[],'pads':[],'vias':[],'tracks':[],'arcs':[],'fills':[],'regions':[],'silkscreenText':[],
    'missingSTEP':[],'excludedBodies':[]
}

outline_file=BASE/'board-outline-source.json'
if outline_file.is_file():
    outline_source=json.loads(outline_file.read_text(encoding='utf8'))
    edges=[]
    for source_edge in outline_source['edges']:
        coords=source_edge['coordsMm']
        a,b=coords[:2],coords[2:4]
        if math.dist(a,b)<.0001:continue
        edges.append({'a':a,'b':b,'kind':source_edge['kind'],'center':coords[4:6] if source_edge['kind']=='A' else None,'clockwise':source_edge.get('clockwise',False)})
    current=min([e['a'] for e in edges]+[e['b'] for e in edges],key=lambda p:(p[1],p[0]))
    first=current[:];outline=[];ordered_edges=[]
    while edges:
        matches=[]
        for index,e in enumerate(edges):
            if math.dist(e['a'],current)<.001:matches.append((index,False))
            if math.dist(e['b'],current)<.001:matches.append((index,True))
        if not matches:raise ValueError('Open board outline near '+str(current))
        index,reverse=matches[0];e=edges.pop(index)
        start,end=(e['b'],e['a']) if reverse else (e['a'],e['b'])
        clockwise=not e['clockwise'] if reverse else e['clockwise']
        samples=[start]
        if e['kind']=='A':
            center=e['center'];radius=math.dist(start,center)
            sa=math.atan2(start[1]-center[1],start[0]-center[0]);ea=math.atan2(end[1]-center[1],end[0]-center[0])
            sweep=-((sa-ea)%(2*math.pi)) if clockwise else (ea-sa)%(2*math.pi)
            n=max(2,math.ceil(abs(sweep)*radius/.12),math.ceil(abs(math.degrees(sweep))/6))
            samples.extend([[center[0]+radius*math.cos(sa+sweep*i/n),center[1]+radius*math.sin(sa+sweep*i/n)] for i in range(1,n)])
        for p in samples:
            q=[rnd(p[0]-width/2),rnd(p[1]-height/2)]
            if not outline or math.dist(q,outline[-1])>.00001:outline.append(q)
        ordered_edges.append({'kind':e['kind'],'start':[rnd(x) for x in start],'end':[rnd(x) for x in end],'center':e['center'],'clockwise':clockwise})
        current=end
    if math.dist(current,first)>.001:raise ValueError('Board outline not closed')
    result['board']['outline']=outline
    result['board']['outlineStatus']='Official ODB m1_board_outline r10 centerline, stitched closed within0.001mm; curved segments sampled with max0.12mm chord length'
    result['board']['outlineEdges']=ordered_edges
for cid,c in components.items():
    ref=designators.get(cid,c.get('SOURCEDESIGNATOR',''))
    result['components'].append({'id':int(cid),'ref':ref,'sourceRef':c.get('SOURCEDESIGNATOR'),'side':c.get('LAYER'),'xy':point_from(c),'rotation':val(c.get('ROTATION')),'heightMm':mm(c.get('HEIGHT')),'footprint':c.get('PATTERN'),'fitted':bool(bom.get(ref,{}).get('fitted')),'bom':bom.get(ref),'description':c.get('SOURCEDESCRIPTION')})

for r in by['ComponentBody']:
    cid=r.get('COMPONENT');c=components.get(cid,{})
    ref=designators.get(cid,c.get('SOURCEDESIGNATOR',''))
    isstep=r.get('MODEL.MODELTYPE')=='1'
    if not bom.get(ref,{}).get('fitted'):
        result['excludedBodies'].append({'componentId':cid,'ref':ref,'sourceIndex':r.get('INDEXFORSAVE'),'reason':'not in fitted official variant BOM'})
        continue
    exterior,holes=region_geometry(r)
    if len(exterior)<3:continue
    lower=mm(r.get('MODEL.EXTRUDED.MINZ',r.get('STANDOFFHEIGHT')))
    upper=mm(r.get('MODEL.EXTRUDED.MAXZ',r.get('OVERALLHEIGHT')))
    if upper<lower:lower,upper=upper,lower
    side=c.get('LAYER','TOP')
    if side=='BOTTOM':lower,upper=-1.6-upper,-1.6-lower
    body={'componentId':int(cid),'ref':ref,'sourceIndex':int(r.get('INDEXFORSAVE',0)),'side':side,'contour':exterior,'holes':holes,'minZMm':rnd(lower),'maxZMm':rnd(upper),'color':color(r.get('BODYCOLOR3D')),'opacity':val(r.get('BODYOPACITY3D'),1),'modelType':'referencedSTEPEnvelope' if isstep else 'sourceExtrudedPolygon','isStepEnvelope':isstep,'sourceModelName':r.get('MODEL.NAME'),'sourceModelId':r.get('MODELID'),'projection':int(r.get('BODYPROJECTION',0))}
    if isstep:
        body['sourceTransform']={k:r.get(k) for k in ['MODEL.2D.X','MODEL.2D.Y','MODEL.2D.ROTATION','MODEL.3D.ROTX','MODEL.3D.ROTY','MODEL.3D.ROTZ','MODEL.3D.DZ']}
        result['missingSTEP'].append({'ref':ref,'name':r.get('MODEL.NAME'),'id':r.get('MODELID'),'reason':'STEP named as embedded in ASCII metadata, but no STEP payload/ModelData or separate STEP file exists in the official downloadable ZIP'})
    result['componentBodies'].append(body)

visible_layers={'TOP','BOTTOM','TOPOVERLAY','BOTTOMOVERLAY'}
def on_board(points,margin=1):
    return any(-width/2-margin<=p[0]<=width/2+margin and -height/2-margin<=p[1]<=height/2+margin for p in points)

for r in by['Pad']:
    if r.get('LAYER') not in {'TOP','BOTTOM','MULTILAYER'}:continue
    xy=point_from(r)
    if not on_board([xy]):continue
    c=components.get(r.get('COMPONENT'),{})
    d={'id':int(r.get('INDEXFORSAVE',0)),'componentId':r.get('COMPONENT'),'ref':designators.get(r.get('COMPONENT'),c.get('SOURCEDESIGNATOR')),'pin':r.get('NAME'),'layer':r.get('LAYER'),'xy':xy,'sizeMm':[rnd(mm(r.get('XSIZE'))),rnd(mm(r.get('YSIZE')))],'shape':r.get('SHAPE'),'topShape':r.get('TOPLAYERSHAPE',r.get('SHAPE')),'bottomShape':r.get('BOTTOMLAYERSHAPE',r.get('SHAPE')),'roundRectCornerPercent':val(r.get('TOPLAYERCRPCT',r.get('CRPCT',0))),'rotation':val(r.get('ROTATION')),'holeDiameterMm':rnd(mm(r.get('HOLESIZE'))),'holeWidthMm':rnd(mm(r.get('HOLEWIDTH'))),'holeType':int(r.get('HOLETYPE',0)),'holeRotation':val(r.get('HOLEROTATION')),'plated':r.get('PLATED')=='TRUE','net':r.get('NET')}
    result['pads'].append(d)
    if d['holeDiameterMm']>0:result['board']['holes'].append({'source':'pad','xy':xy,'diameterMm':d['holeDiameterMm'],'widthMm':d['holeWidthMm'],'type':d['holeType'],'rotation':d['holeRotation'],'plated':d['plated'],'ref':d['ref'],'pin':d['pin']})

for r in by['Via']:
    xy=point_from(r)
    if not on_board([xy]):continue
    d={'xy':xy,'diameterMm':rnd(mm(r.get('DIAMETER'))),'holeDiameterMm':rnd(mm(r.get('HOLESIZE'))),'net':r.get('NET'),'from':r.get('STARTLAYER'),'to':r.get('ENDLAYER')}
    result['vias'].append(d)
    result['board']['holes'].append({'source':'via','xy':xy,'diameterMm':d['holeDiameterMm'],'plated':True})

for r in by['Track']:
    if r.get('LAYER') not in visible_layers:continue
    a,b=point_from(r,'X1','Y1'),point_from(r,'X2','Y2')
    if not on_board([a,b],.2):continue
    # compact tuple: [layer,x1,y1,x2,y2,width_mm,componentId,net]
    result['tracks'].append([r['LAYER'],*a,*b,rnd(mm(r.get('WIDTH'))),r.get('COMPONENT'),r.get('NET')])

for r in by['Arc']:
    if r.get('LAYER') not in visible_layers:continue
    xy=point_from(r,'LOCATION.X','LOCATION.Y')
    if not on_board([xy],2):continue
    result['arcs'].append({'layer':r['LAYER'],'xy':xy,'radiusMm':rnd(mm(r.get('RADIUS'))),'startAngle':val(r.get('STARTANGLE')),'endAngle':val(r.get('ENDANGLE')),'widthMm':rnd(mm(r.get('WIDTH'))),'componentId':r.get('COMPONENT')})

for r in by['Fill']:
    if r.get('LAYER') not in visible_layers:continue
    a,b=point_from(r,'X1','Y1'),point_from(r,'X2','Y2')
    if on_board([a,b],.2):result['fills'].append({'layer':r['LAYER'],'a':a,'b':b,'rotation':val(r.get('ROTATION'))})

for r in by['Region']:
    if r.get('LAYER') not in visible_layers:continue
    exterior,holes=region_geometry(r)
    if len(exterior)<3 or not on_board(exterior,.2):continue
    result['regions'].append({'layer':r['LAYER'],'kind':int(r.get('KIND',0)),'contour':exterior,'holes':holes,'componentId':r.get('COMPONENT')})

for r in by['Text']:
    if r.get('LAYER') not in {'TOPOVERLAY','BOTTOMOVERLAY'}:continue
    xy=point_from(r)
    if not on_board([xy],.2):continue
    cid=r.get('COMPONENT');c=components.get(cid,{})
    if r.get('DESIGNATOR','').upper()=='TRUE' and c.get('NAMEON')=='FALSE':continue
    if r.get('COMMENT','').upper()=='TRUE' and c.get('COMMENTON')=='FALSE':continue
    result['silkscreenText'].append({'layer':r['LAYER'],'xy':xy,'text':r.get('TEXT'),'heightMm':rnd(mm(r.get('HEIGHT'))),'strokeWidthMm':rnd(mm(r.get('WIDTH'))),'rotation':val(r.get('ROTATION')),'mirror':r.get('MIRROR')=='TRUE','font':r.get('FONTNAME',r.get('FONT')),'componentId':cid,'bounds':[point_from(r,'X1','Y1'),point_from(r,'X2','Y2')]})

for c in result['components']:
    bodies=[b for b in result['componentBodies'] if b['componentId']==c['id']]
    points=[p for b in bodies for p in b['contour']]
    if points:
        c['bboxMm']=[min(p[0] for p in points),min(p[1] for p in points),min(b['minZMm'] for b in bodies),max(p[0] for p in points),max(p[1] for p in points),max(b['maxZMm'] for b in bodies)]
        c['bodyCenterMm']=[rnd((c['bboxMm'][i]+c['bboxMm'][i+3])/2) for i in range(3)]
        c['bodyCount']=len(bodies)
        c['hasMissingStep']=any(b['isStepEnvelope'] for b in bodies)

# The very small contour-sampling sagitta is a display tessellation tolerance.
provenance={
 'sourceURL':'https://www.ti.com/lit/zip/SLAR172','resolvedZIP':'https://www.ti.com/lit/df/slar172a/slar172a.zip',
 'zipSHA256':hashlib.sha256((BASE/'slar172a.zip').read_bytes()).hexdigest(),'pcbSHA256':hashlib.sha256(SOURCE.read_bytes()).hexdigest(),'pcbSource':str(SOURCE),'bomSource':str(bomfile),
 'sourceRecordCounts':dict(collections.Counter(r.get('RECORD') for r in records)),
 'exportCounts':{k:len(result[k]) for k in ['components','componentBodies','pads','vias','tracks','arcs','fills','regions','silkscreenText','missingSTEP','excludedBodies']},
 'unitConversion':'1 mil = 0.0254 mm; raw MVX/HVX region coordinates = 0.0001 mil; transform Three=[CAD_x,height,-CAD_y]',
 'assemblyFilter':'Actual DESIGNATOR Text joined via COMPONENT id, then matched to Fitted rows of official Variant 1 BOM. SOURCEDESIGNATOR is not reliable for MSP1/XDS1.',
 'missingSTEP':{'referenceBodies':len(result['missingSTEP']),'uniqueModels':len({x['id'] for x in result['missingSTEP']}),'actualPayloadFound':False,'scope':'Full native STEP mechanical detail unavailable; only the manufacturer-authored projected contours and height envelopes are exportable.'},
 'renderingLimits':['Not a scan or complete physical 1:1 mechanical model. Source-authored footprints/body envelopes must not be presented as detailed STEP surfaces.','Red mask material and lighting are presentation choices based on fab notes; no random component geometry was added.','Copper regions and via/pad holes are provided; solder fillets and manufacturing variation are not modelled.','Silkscreen font rendering can differ; geometry follows source positions and strings.','Board nominal size is 58.42x106.553 mm and nominal thickness1.6mm; expanded Board polygon is kept separate from nominal outline.']
}
OUT.mkdir(parents=True,exist_ok=True)
(OUT/'board-scene.json').write_text(json.dumps(result,ensure_ascii=False,separators=(',',':')),encoding='utf8')
(OUT/'source-provenance.json').write_text(json.dumps(provenance,ensure_ascii=False,indent=2),encoding='utf8')
(OUT/'schema-example.json').write_text(json.dumps({
    'schema':result['schema'],'units':result['units'],'coordinateSystem':result['coordinateSystem'],
    'board':{k:v for k,v in result['board'].items() if k not in ['outline','sourceBoardExpandedOutline','holes','outlineEdges']},
    'outlineFirstPoints':result['board']['outline'][:5] if result['board']['outline'] else None,
    'componentExample':next(c for c in result['components'] if c['ref']=='MSP1'),
    'bodyExample':next(b for b in result['componentBodies'] if b['ref']=='MSP1'),
    'padExample':result['pads'][0],'trackExample':result['tracks'][0],
    'silkExample':result['silkscreenText'][0],
    'trackTuple':['layer','x1','y1','x2','y2','widthMm','componentId','net']
},ensure_ascii=False,indent=2),encoding='utf8')
print(json.dumps(provenance['exportCounts'],ensure_ascii=False))
