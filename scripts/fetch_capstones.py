from fetch_official import *
import sys,zipfile
sys.stdout.reconfigure(encoding='utf8')
manifest_path=ROOT/'web/content/examples.json';m=json.loads(manifest_path.read_text(encoding='utf8'));commit=m['commit']
tree=json.loads((ROOT/'资料/subsystems-tree.json').read_text(encoding='utf8'))
groups=['adc_to_uart','pushbutton_change_pwm','fir_low_pass_filter','task_scheduler']
paths=[x['path'] for x in tree['tree'] if x['type']=='blob' and x['path'].split('/')[0] in groups and not any('/'+p+'/' in x['path'] for p in ['iar','keil','gcc'])]
def get(p):
 d=ROOT/'实验工程/subsystems'/p;d.parent.mkdir(parents=True,exist_ok=True)
 if not d.exists():d.write_bytes(fetch(f'https://raw.githubusercontent.com/TexasInstruments/mspm0-sdk/{commit}/examples/nortos/LP_MSPM0G3507/msp_subsystems/'+p))
with concurrent.futures.ThreadPoolExecutor(8) as ex:list(ex.map(get,paths))
new=['subsystems/'+g for g in groups if 'subsystems/'+g not in m['examples']];m['examples']+=new;m['files']=len([p for p in (ROOT/'实验工程').rglob('*') if p.is_file() and p.suffix!='.zip'])
manifest_path.write_text(json.dumps(m,ensure_ascii=False,indent=2),encoding='utf8')
with zipfile.ZipFile(ROOT/'实验工程/官方示例合集.zip','w',zipfile.ZIP_DEFLATED) as z:
 for f in (ROOT/'实验工程').rglob('*'):
  if f.is_file() and f.suffix!='.zip':z.write(f,f.relative_to(ROOT/'实验工程'))
for g in groups:
 s=(ROOT/'实验工程/subsystems'/g/'README.md').read_text(encoding='utf8');print(g,'\n',s[:1800],s[s.find('## Example Usage'):][:1800])
print('官方示例组',len(m['examples']),'文件',m['files'])
