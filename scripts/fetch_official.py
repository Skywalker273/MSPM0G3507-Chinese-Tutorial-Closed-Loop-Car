from pathlib import Path
import urllib.request,json,hashlib,concurrent.futures,re,time
ROOT=Path(__file__).resolve().parents[1]
DOCS=[('datasheet','MSPM0G3507 数据手册','https://www.ti.com/lit/ds/symlink/mspm0g3507.pdf','datasheet.pdf'),('trm','MSPM0 G-Series 技术参考手册','https://www.ti.com/lit/pdf/SLAU846','reference.pdf'),('board','LP-MSPM0G3507 开发板手册','https://www.ti.com/lit/ug/slau873d/slau873d.pdf','launchpad.pdf'),('hardware','G-Series 硬件开发指南','https://www.ti.com/lit/pdf/slaae76','hardware.pdf'),('bsl','MSPM0 Bootloader 用户指南','https://www.ti.com/lit/ug/slau887/slau887.pdf','bootloader.pdf'),('errata','MSPM0G350x 芯片勘误','https://www.ti.com/lit/pdf/SLAZ742','errata.pdf')]
def fetch(url):
    for attempt in range(3):
        try:
            req=urllib.request.Request(url,headers={'User-Agent':'MSPM0-Local-Learning/1.0'})
            with urllib.request.urlopen(req,timeout=90) as r:return r.read()
        except Exception:
            if attempt==2:raise
            time.sleep(1+attempt)
def doc(item):
    key,title,url,name=item;p=ROOT/'资料'/name
    if not p.exists():p.write_bytes(fetch(url))
    raw=p.read_bytes();assert raw[:4]==b'%PDF',(key,'not pdf')
    return {'id':key,'title':title,'url':url,'local':'/docs/'+name,'sha256':hashlib.sha256(raw).hexdigest(),'bytes':len(raw),'retrieved':'2026-10-25'}
if __name__=='__main__':
    docs=list(concurrent.futures.ThreadPoolExecutor(6).map(doc,DOCS))
    (ROOT/'web/content/sources.json').write_text(json.dumps(docs,ensure_ascii=False,indent=2),encoding='utf8')
    print('官方 PDF：',[(d['id'],d['bytes']) for d in docs],flush=True)
    meta=ROOT/'资料/sdk-tree.json'
    if not meta.exists():meta.write_bytes(fetch('https://api.github.com/repos/TexasInstruments/mspm0-sdk/git/trees/main?recursive=1'))
    tree=json.loads(meta.read_text(encoding='utf8'));print('SDK commit:',tree['sha'],'tree items:',len(tree['tree']),'truncated:',tree.get('truncated'),flush=True)
    sample=[x['path'] for x in tree['tree'] if '/LP_MSPM0G3507/driverlib/gpio_toggle_output/' in x['path'] and x['type']=='blob'];print('\n'.join(sample),flush=True)
    (ROOT/'runtime/NODE-LICENSE.txt').write_bytes(fetch('https://raw.githubusercontent.com/nodejs/node/v24.18.0/LICENSE'))
