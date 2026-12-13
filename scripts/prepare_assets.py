from fetch_official import *
import pymupdf,sys,zipfile
sys.stdout.reconfigure(encoding='utf8')
EXAMPLES=['gpio_toggle_output','gpio_software_poll','gpio_input_capture','systick_periodic_timer','timx_timer_mode_periodic_sleep','timx_timer_mode_pwm_edge_sleep','timx_timer_mode_capture_duty_and_period','timg_qei_mode','adc12_single_conversion','adc12_single_conversion_vref_internal','adc12_triggered_by_timer_event','dac12_fixed_voltage_vref_internal','uart_echo_interrupts_standby','uart_rw_multibyte_fifo_poll','uart_rx_multibyte_fifo_dma_interrupts','i2c_controller_rw_multibyte_fifo_poll','i2c_controller_rw_repeated_start_fifo_interrupts','spi_controller_internal_loopback_poll','spi_controller_echo_interrupts','mcan_loopback','mcan_single_message_tx','dma_block_transfer','sysctl_mclk_syspll','sysctl_power_policy_sleep_to_stop','wwdt_window_mode_periodic_reset','flashctl_multiple_size_write','comp_lp_dac_vref_internal','opa_general_purpose_rri']
tree=json.loads((ROOT/'资料/driverlib-tree.json').read_text())
commit=json.loads(fetch('https://api.github.com/repos/TexasInstruments/mspm0-sdk/commits/main'))['sha']
base='examples/nortos/LP_MSPM0G3507/driverlib/'
paths=[x['path'] for x in tree['tree'] if x['type']=='blob' and x['path'].split('/')[0] in EXAMPLES and ('/' not in x['path'].split('/',1)[1] or '/ticlang/' in x['path'])]
def getone(p):
    dest=ROOT/'实验工程'/p;dest.parent.mkdir(parents=True,exist_ok=True)
    if not dest.exists():dest.write_bytes(fetch(f'https://raw.githubusercontent.com/TexasInstruments/mspm0-sdk/{commit}/{base}{p}'))
    return p
with concurrent.futures.ThreadPoolExecutor(10) as ex:list(ex.map(getone,paths))
manifest={'repository':'https://github.com/TexasInstruments/mspm0-sdk','commit':commit,'base':base,'examples':EXAMPLES,'files':len(paths),'note':'官方源码快照；编译需要完整 MSPM0 SDK 和 TI Arm Clang。课程主线使用已安装 SDK 的相应示例。'}
(ROOT/'web/content/examples.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2),encoding='utf8')
with zipfile.ZipFile(ROOT/'实验工程/官方示例合集.zip','w',zipfile.ZIP_DEFLATED) as z:
    for p in paths:z.write(ROOT/'实验工程'/p,p)
print('官方示例',len(EXAMPLES),'文件',len(paths),'commit',commit,flush=True)
# 官方页面图：保留出处，图片均由原 PDF 渲染或从官方 CCS 快速入门页面获取。
pages={'datasheet':[6,10,11,12,13,24,25,75],'launchpad':[0,4,5,8,9,10,11,12,13,14,15,16],'hardware':[2,31],'bootloader':[5,6],'errata':[20]}
for name,indices in pages.items():
    d=pymupdf.open(ROOT/'资料'/f'{name}.pdf')
    for n in indices:
        if n<len(d):d[n].get_pixmap(matrix=pymupdf.Matrix(1.5,1.5)).save(ROOT/'web/assets'/f'{name}-p{n+1}.png')
# 实物图所在官方页，可放大查看所有原始标注。
d=pymupdf.open(ROOT/'资料/launchpad.pdf')
d[4].get_pixmap(matrix=pymupdf.Matrix(2,2),clip=pymupdf.Rect(25,70,590,675)).save(ROOT/'web/assets/board-official.png')
url='https://software-dl.ti.com/msp430/esd/MSPM0-SDK/2_11_00_07/docs/english/quickstart_guides/doc_guide/doc_guide-srcs/quickstart_guide_ccs_theia.html'
html=fetch(url).decode('utf8');(ROOT/'资料/ccs-quickstart-original.html').write_text(html,encoding='utf8')
from urllib.parse import urljoin
imgs=re.findall(r'<img[^>]+src="([^"]+)"',html)
image_meta=[]
for i,src in enumerate(imgs):
    u=urljoin(url,src);data=fetch(u);ext=Path(src).suffix or '.png';name=f'ccs-{i+1}{ext}'
    (ROOT/'web/assets'/name).write_bytes(data);image_meta.append({'file':'/assets/'+name,'url':u})
(ROOT/'web/content/official-images.json').write_text(json.dumps(image_meta,ensure_ascii=False,indent=2),encoding='utf8')
print('CCS 官方截图',len(imgs),flush=True)
