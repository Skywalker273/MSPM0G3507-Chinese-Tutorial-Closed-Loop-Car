"""Check generated SVG text against its measured box; no browser is involved."""
from pathlib import Path
import json
import xml.etree.ElementTree as ET
from build_teaching import _diagram_font

ROOT=Path(__file__).resolve().parents[1]
NS={'s':'http://www.w3.org/2000/svg'}
issues=[]
checked=0
diagrams=0
for path in sorted((ROOT/'web/assets').glob('*wiring-*.svg')):
    svg=ET.fromstring(path.read_text(encoding='utf8'))
    texts=svg.findall('s:text',NS)+svg.findall('.//s:g/s:text',NS)
    bounded=[t for t in texts if t.get('data-fit-box')]
    if not bounded: continue
    boxes={r.get('id'):r for r in svg.findall('.//s:rect',NS) if r.get('id')}
    diagrams+=1
    for text in bounded:
        box=boxes[text.get('data-fit-box')]
        left=float(box.get('x',0));top=float(box.get('y',0))
        right=left+float(box.get('width'));bottom=top+float(box.get('height'))
        size=int(text.get('font-size'));font=_diagram_font(size,text.get('font-weight')=='700')
        if font is None: raise RuntimeError('需要Microsoft YaHei字体和Pillow才能进行实际字宽核验。')
        for span in text.findall('s:tspan',NS):
            value=span.text or '';x=float(span.get('x'));y=float(span.get('y'))
            l,t,r,b=font.getbbox(value,anchor='ls')
            bounds=[x+l,y+t,x+r,y+b]
            checked+=1
            if bounds[0]<left-.5 or bounds[1]<top-.5 or bounds[2]>right+.5 or bounds[3]>bottom+.5:
                issues.append(dict(file=path.name,text=value,bounds=bounds,box=[left,top,right,bottom]))
result=dict(diagrams=diagrams,textLines=checked,outOfBounds=len(issues),issues=issues,method='Pillow Microsoft YaHei真实字形边界，与SVG中各自的圆角框比较；不使用裁切或省略号掩盖越界。')
(ROOT/'验证/布局文字边界核验.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf8')
print(json.dumps({k:v for k,v in result.items() if k!='issues'},ensure_ascii=False))
if issues: raise SystemExit(1)
