from pathlib import Path
import json,re,html,sys
import pymupdf
ROOT=Path(__file__).resolve().parents[1]
sys.stdout.reconfigure(encoding='utf8')
def out(name,data):(ROOT/'web/content'/name).write_text(json.dumps(data,ensure_ascii=False,indent=2),encoding='utf8')
doc=pymupdf.open(ROOT/'资料/datasheet.pdf');pins=[]
for page in range(10,14):
    t=doc[page].find_tables().tables[-1]
    for row in t.rows[2:]:
        cells=[(' '.join(doc[page].get_text(clip=pymupdf.Rect(c)).split()) if c else '') for c in row.cells]
        name=cells[1]
        if cells[0]=='N/A':name=cells[2]
        if not re.fullmatch(r'P[AB]\d+|VDD|VSS|VCORE|NRST',name):continue
        pins.append({'name':name,'number':int(cells[4]),'pincm':cells[0],'analog':cells[2] if cells[0]!='N/A' else '', 'digital':cells[3],'page':page+1})
assert len(pins)==64 and {p['number'] for p in pins}==set(range(1,65))
special={
'PA18':('启动复用','默认 BSL 触发脚。GPIO 触发启用且启动检查执行时，启动阶段的有效高电平可能进入 BSL。外接电路必须兼顾上电/复位电平；引脚与极性可通过 NONMAIN 配置修改。不能概括为永远不能接东西。','bootloader',6),
'PA0':('开漏输出','5V 容忍开漏 IO；输出高需要外部上拉。作为 UART TX 时也需要上拉。板载 J19 选择上拉电压，J4 接红色 LED1；先保持本课程 3.3V 上拉。','datasheet',76),
'PA1':('开漏输出','5V 容忍开漏 IO；输出高需要外部上拉。板载 J20 选择上拉电压。不要以为该脚能像推挽输出一样主动拉高。','datasheet',76),
'PA2':('时钟复用','ROSC 用于频率校正回路 FCL 的外部参考电阻。未使用 FCL 时可以作数字 IO；使用前核对时钟方案和板上参考电阻连接。','datasheet',76),
'PA3':('晶振复用','LFXIN 复用。板载低频晶体电路会占用相关脚；启用 LFXT 时按官方晶体连接使用，不能同时接入相冲突的普通信号。','board',15),
'PA4':('晶振复用','LFXOUT / LFCLK_IN 复用。使用低频晶体或外部时钟时先核对信号方向和板上电路。','board',15),
'PA5':('晶振复用','HFXIN 复用。官方 MCAN 示例可能使用板载高频晶体；先查 SysConfig 时钟源与晶体电路。','board',15),
'PA6':('晶振复用','HFXOUT / HFCLK_IN 复用。晶体输出与外部数字时钟输入是不同用法，按所选时钟模式核对。','board',15),
'PA15':('模拟输出复用','DAC_OUT 与 ADC、OPA、数字功能共享。启用 DAC 输出并连接到 PA15 时，官方不建议在同一脚再施加外部信号，避免输出冲突。','datasheet',72),
'PA16':('模拟输出复用','包含 ADC1 通道1 与 OPA1_OUT；用作模拟输出时先核对外接信号是否也在驱动该脚。J15 可把它连接到 BoosterPack。','board',6),
'PA17':('SHUTDOWN 唤醒','表6-2 标为 Standard with wake，支持最低功耗 SHUTDOWN 的专用唤醒能力。仍需正确配置，不能仅因接入信号就认为自动唤醒。','datasheet',14),
'PA19':('调试复用','SWDIO 调试数据脚。连接 XDS110 调试时保留其调试用途；重用前规划如何恢复调试连接。J101 13:14 对应 SWDIO。','board',9),
'PA20':('调试复用','SWCLK 调试时钟脚。调试过程中额外负载或冲突驱动可能影响连接；J101 15:16 对应 SWCLK。','board',9),
'PA21':('参考电压复用','与 VREF- 共享。选择外部参考电压时要遵循参考电压输入条件；不能同时按普通 GPIO 任意接线。','datasheet',12),
'PA22':('板载模拟电路','OPA0_OUT / GPAMP_OUT 复用；官方板光传感器相关电路通过 J16 接入。测外部信号前核对 J16。','board',6),
'PA23':('参考电压复用','与 VREF+ 共享。外部参考、比较器和数字功能需要按实际配置避免冲突。','datasheet',12),
'PA26':('板载模拟电路','光传感器相关电路通过 J18 接到 OPA0_IN0+。该脚也可复用 CAN_TX；换用途时核对 J18 和模拟配置。','board',6),
'PA27':('板载模拟电路','光传感器相关电路通过 J17 接到 OPA0_IN0-。该脚也可复用 CAN_RX；换用途时核对 J17 和模拟配置。','board',6),
'PA10':('串口与 BSL 通信','默认 BSL UART_TX，也是板载 XDS110 回传串口 TX。J21 1:2 选 XDS 通路；重用时先核对 J21、J101 和外部线路。','board',6),
'PA11':('串口与 BSL 通信','默认 BSL UART_RX，也是板载 XDS110 回传串口 RX。J22 1:2 选 XDS 通路；它是数据接口脚，不是默认 BSL 触发脚。','board',6),
'PB18':('纠正常见混淆','PB18 不是默认 BSL 触发脚，默认是 PA18。PB18 具有 ADC1_5、UART2_RX、SPI0_SCK 等复用；若人为重配 BSL 引脚，须以实际 NONMAIN 配置为准。','datasheet',13),
'PB21':('板载按键','官方示例将 PB21 接 S2 按键到 GND，使用内部上拉；按下为低。不要把它按下时的低电平误认为输入故障。','board',11),
'PB22':('板载 LED','通过 J5 接 RGB 蓝色通道；作为其他功能使用时核对 LED 负载与 J5。','board',6),
'PB24':('板载传感器','J9 默认将 PB24 接热敏电阻电路。读外部模拟量时先隔离或核对这个信号来源。','board',6),
'PB26':('板载 LED','通过 J6 接 RGB 红色通道。复用其他外设时核对 LED 和跳线。','board',6),
'PB27':('板载 LED','通过 J7 接 RGB 绿色通道。复用其他外设时核对 LED 和跳线。','board',6),
'VCORE':('禁止外接负载','只连接规定的 CVCORE 电容；不得外加电压，也不得连接外部负载。它不能用作模块电源。','datasheet',26),
'VDD':('供电条件','芯片推荐供电 1.62–3.6V；官方板外部 3.3V 电源接入要求另见板卡手册。USB 的 5V 与芯片 VDD 不是同一电源节点。','datasheet',25),
'VSS':('地参考','芯片地。外部信号电平必须以适当的共同地参考判断；核对电源与信号连接图。','datasheet',76),
'NRST':('复位','低有效复位。芯片启动要求 NRST 拉高至 VDD。复位信号和 BSL 触发信号共同影响启动过程。','datasheet',76)
}
for p in pins:
    n=p['name'];p['type']='电源/复位' if not n.startswith('P') else '开漏 ODIO' if n in ['PA0','PA1'] else '高驱动 HDIO' if n in ['PA10','PA11','PA28','PA31'] else '高速 HSIO' if n in ['PA9','PA12','PA13','PA14','PA19'] else '带 SHUTDOWN 唤醒' if n in ['PA17','PA18'] else '标准 SDIO'
    p['rules']=[]
    if n.startswith('P'):
        p['rules']=[{'label':'电气范围','text':'按该 IO 类型的推荐条件和电气特性选择输入电压、输出电流。普通 GPIO 不可由“芯片含5V容忍IO”推断为可直接接5V；绝对最大值不是正常工作目标。','source':'datasheet','page':25},{'label':'同脚复用','text':'每脚同一时间只连接一个由 IOMUX 管理的数字功能。模拟/唤醒信号可能另行启用，必须核对是否冲突。','source':'datasheet','page':14}]
    if n in special:
        label,text,src,pg=special[n];p['rules'].insert(0,{'label':label,'text':text,'source':src,'page':pg})
    else:p['rules'].insert(0,{'label':'已核对范围','text':'已核对表6-2的功能和IO类型。此卡未列专属禁用项；使用时仍须核对当前复用、电气条件、板上线路和适用勘误。','source':'datasheet','page':p['page']})
    if n.startswith('P'):
        threshold='VDD≥2.7V时，ODIO输入高电平阈值最低2.0V，低电平上限0.8V；其他供电条件见表。不要将门限值与推荐上拉电压混为一谈。' if n in ['PA0','PA1'] else '普通数字输入门限按VIH≥0.7×VDD、VIL≤0.3×VDD判断；例如VDD=3.3V时分别为≥2.31V与≤0.99V。模拟输入和NRST有独立条件。'
        p['rules'].append({'label':'数字输入门限','text':threshold,'source':'datasheet','page':35})
        if p['type']=='高驱动 HDIO':
            p['rules'].append({'label':'高驱动的冷门要求','text':'DRV=1高驱动配置时，官方要求串联电阻限制信号边沿速率。表中20mA等电流条件带有VDD/DRV/输出电平要求，不能当成任意负载的供电额定值。','source':'datasheet','page':37})
        speed='标准SDIO在VDD≥2.7V、CL=20pF条件下，端口输出频率表列32MHz；供电降低时限值不同。CPU跑80MHz不代表GPIO能输出80MHz。' if p['type'] in ['标准 SDIO','带 SHUTDOWN 唤醒'] else 'HSIO在VDD≥2.7V、CL=20pF时，DRV=0/1对应表列32/40MHz；实际还要满足负载和信号完整性条件。' if p['type']=='高速 HSIO' else 'HDIO在VDD≥2.7V、CL=20pF时，表列端口输出频率20MHz；提高驱动强度不能无限提高信号频率。' if p['type']=='高驱动 HDIO' else 'ODIO切换特性按FM+、CL=20–100pF等条件给出；上升过程受上拉与负载影响。不能套用推挽GPIO的速度结论。'
        p['rules'].append({'label':'速度也有条件','text':speed,'source':'datasheet','page':38})
    p['locations']=[]
    p['locationRefs']=[]
    for f in (ROOT/'实验工程').rglob('README.md'):
        s=f.read_text(encoding='utf8')
        for line in s.splitlines():
            cells=[c.strip() for c in line.split('|')[1:-1]]
            if len(cells)>=5 and cells[0]==n and cells[3] not in ['','N/A']:
                if cells[3] not in p['locations']:p['locations'].append(cells[3])
                ex=str(f.parent.relative_to(ROOT/'实验工程')).replace('\\','/')
                if not any(x['example']==ex for x in p['locationRefs']):p['locationRefs'].append({'example':ex,'location':cells[3]})
    p['bookmark']=n in special
out('pins.json',sorted(pins,key=lambda p:p['number']))
# 全部勘误条目索引，详情原文在本地 PDF。适用硅版本以官方矩阵为准。
ed=pymupdf.open(ROOT/'资料/errata.pdf');issues=[]
for i,page in enumerate(ed):
    if i<5:continue
    txt=re.sub(r'([A-Z0-9]+_ERR_\d)\s*\n(\d)\b',r'\1\2',page.get_text())
    matches=list(re.finditer(r'^[ \t]*([A-Z0-9]+_ERR_\d{2})(?:[ \t]+[^\n]*)?[ \t]*$',txt,re.M))
    for j,m in enumerate(matches):
        ident=m[1]
        section=txt[m.end():matches[j+1].start() if j+1<len(matches) else len(txt)]
        title=re.search(r'Function\s*\n([\s\S]*?)(?:\nDescription|\nDetails|\nWorkaround|\nwww\.ti\.com|\nAdvisory Descriptions|\nSLAZ742H)',section)
        label=' '.join(title[1].split()) if title else '详情与适用条件见官方原文'
        old=next((x for x in issues if x['id']==ident),None)
        if old:
            if old['title']=='详情与适用条件见官方原文' and title:old['title']=label
            continue
        issues.append({'id':ident,'page':i+1,'title':label})
for issue in issues:
    if issue['id']=='TIMER_ERR_07':issue['title']='Initial repeat counter has 1 less period than next repeats'
zh_path=ROOT/'scripts/errata_zh.json'
if zh_path.exists():
    translations=json.loads(zh_path.read_text(encoding='utf8'))
    for issue in issues:issue['zh']=translations.get(issue['id'],issue['title'])
out('errata.json',issues)
# 可离线检索的术语解释。
terms=[('GPIO','通用输入输出','把一个引脚配置为读取高低电平，或输出高低电平。具体可用电平、驱动能力由 IO 类型决定。','datasheet',11),('高电平 / 低电平','电压区间，不是抽象的“有没有电”','输入识别要满足数据手册中的 VIH/VIL；接线要有正确地参考。','datasheet',25),('开漏','只能主动拉低的一类输出','想得到高电平要通过上拉电阻。PA0/PA1 的开漏特点在 UART 功能下同样需要注意。','datasheet',76),('复用','一只引脚有多种可选用途','在 SysConfig/IOMUX 中选择本次用途；同脚多个功能不代表能同时任意启用。','datasheet',14),('烧录','把程序写入芯片非易失存储','CCS 编译得到程序文件，再通过调试器下载到 Flash。和复制代码到网页不是一回事。','board',3),('BSL','芯片内的串行加载程序','可通过 UART/I2C 写入存储；有规定的进入条件。默认 PA18 是本器件的触发脚。','bsl',6),('SWD','两线调试接口','SWDIO 和 SWCLK 分别是数据与时钟；配合电源参考、地和复位完成调试连接。','board',9),('跳线帽','短接两个指定排针的连接件','ON 表示接通，OFF 表示移除；三针选择器的1:2与2:3指不同通路。先看丝印和官方图再移动。','board',6),('工作区','CCS 存放你工作内容的位置','导入工程后在项目树中编辑；保留官方原始工程，练习时用副本。','board',3),('中断','事件发生时进入相应处理函数','主程序不用不停检查每个外设；需配置外设事件、NVIC和处理函数。','trm',1),('PWM','周期性的高低电平输出','频率描述重复速度，占空比描述一个周期内有效电平所占比例。实际极性由外设配置决定。','datasheet',1),('ADC','把模拟电压转换为数字码','结果依赖参考电压、采样时间、输入范围和分辨率；数字码不是天然的伏特值。','datasheet',1),('FIFO','按先入先出顺序暂存数据','硬件 FIFO 深度有限；发送接收代码必须检查状态，不能把缓冲区当成无限长。','trm',1),('NONMAIN','保存启动和安全配置的非主Flash区域','它会影响启动、BSL和调试权限；初学主线先阅读，实验不随意改写。','hardware',32)]
out('glossary.json',[dict(term=a,short=b,text=c,source=d,page=e) for a,b,c,d,e in terms])
print('引脚',len(pins),'勘误条目',len(issues),'术语',len(terms))
