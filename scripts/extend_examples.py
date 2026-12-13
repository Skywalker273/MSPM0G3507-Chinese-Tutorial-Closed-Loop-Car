from fetch_official import *
import sys,zipfile
sys.stdout.reconfigure(encoding='utf8')
m=json.loads((ROOT/'web/content/examples.json').read_text());commit=m['commit']
tree=json.loads((ROOT/'资料/driverlib-tree.json').read_text())
more=['i2c_target_rw_multibyte_fifo_poll','spi_peripheral_echo_interrupts']
jobs=[(x['path'],'examples/nortos/LP_MSPM0G3507/driverlib/'+x['path']) for x in tree['tree'] if x['type']=='blob' and x['path'].split('/')[0] in more and ('/' not in x['path'].split('/',1)[1] or '/ticlang/' in x['path'])]
rtree=json.loads((ROOT/'资料/rtos-tree.json').read_text())
rtgroups=['kernel/blink_led','drivers/empty_freertos','drivers/uart_echo','drivers/gpio_interrupt','drivers/adc_singlechannel']
for x in rtree['tree']:
    p=x['path'];short=p.removeprefix('LP_MSPM0G3507/')
    if x['type']=='blob' and any(short.startswith(g+'/') for g in rtgroups) and '/iar/' not in p:
        jobs.append(('rtos/'+short,'examples/rtos/'+p))
def get(j):
    dest=ROOT/'实验工程'/j[0];dest.parent.mkdir(parents=True,exist_ok=True)
    if not dest.exists():dest.write_bytes(fetch(f'https://raw.githubusercontent.com/TexasInstruments/mspm0-sdk/{commit}/'+j[1]))
with concurrent.futures.ThreadPoolExecutor(10) as ex:list(ex.map(get,jobs))
m['examples']+=more+['rtos/'+g for g in rtgroups];m['files']+=len(jobs)
(ROOT/'web/content/examples.json').write_text(json.dumps(m,ensure_ascii=False,indent=2),encoding='utf8')
with zipfile.ZipFile(ROOT/'实验工程/官方示例合集.zip','w',zipfile.ZIP_DEFLATED) as z:
    for f in (ROOT/'实验工程').rglob('*'):
        if f.is_file() and f.suffix!='.zip':z.write(f,f.relative_to(ROOT/'实验工程'))
print('总示例',len(m['examples']),'总文件',m['files'])
