"""实践版课程与工程浏览器。幂等生成内容，绝不读取或改写学习档案。"""
from pathlib import Path
import json,re,html,hashlib,zipfile
import pymupdf as fitz
R=Path(__file__).resolve().parents[1];W=R/'web';P=R/'手敲工程'
read=lambda p:json.loads((R/p).read_text(encoding='utf8'))
save=lambda p,v:(R/p).write_text(json.dumps(v,ensure_ascii=False,indent=2),encoding='utf8')
entry_names={item['project']:item['originalEntry'] for item in read('web/content/entry-names.json')['projects']}
courses=[c for c in read('web/content/course.json') if not c.get('v2Generated')]
pins=read('web/content/pins.json');pin_by={p['name']:p for p in pins}
HEADERS={'PA10':'J4.34','PA11':'J4.33','PA12':'J4.32','PA13':'J4.31','PB2':'J1.9','PB3':'J1.10','PB6':'J2.13','PB7':'J2.14','PB8':'J2.15','PB9':'J1.7','PB12':'J2.19','PB14':'J12.3','PB15':'J2.17','PB16':'J2.11','PB17':'J2.18','PA28':'J4.38','PA31':'J4.37','PA29':'J12.1','PA30':'J12.2','PB21':'板载S2 / 下侧排针J27：须按20页核对孔号','PB22':'板载蓝灯 / J5 出厂已接通','PA0':'板载红灯 LED1 / J4 出厂已接通；PA0 为开漏','PB26':'板载 RGB 红灯 / J6 出厂已接通','PB27':'板载 RGB 绿灯 / J7 出厂已接通','PA19':'J101 SWDIO通路','PA20':'J101 SWCLK通路','PA15':'J3.30','PA25':'J1.2','PA26':'J1.5','PA27':'J1.8','PA22':'J3.24；J16 出厂接光传感器支路','PB24':'J1.6','PB19':'J3.23','PB18':'J3.25','PA24':'J3.27','PA17':'J3.28','PA16':'经J15选择后到J3.29','PA21':'R3默认接GND；R10未焊，非默认直通J28.8','PA23':'R22未焊，非默认直通J28.10；VREF+保留去耦','PB0':'J2.12','PB1':'J4.39','PB4':'J4.40','PB20':'J4.36','PB13':'J4.35'}
for name in ['PA12','PA13']:
    p=pin_by[name];p.setdefault('legacyLocations',p.get('locations',[]));p['locations']=[HEADERS[name]+'（SLAU873E第20页；旧README存在脚号差异）']
    if not any(x['label']=='LaunchPad排针纠错' for x in p['rules']):p['rules'].insert(0,dict(label='LaunchPad排针纠错',text=f'{name}对应{HEADERS[name]}。旧示例README把PA12/PA13重复写到J4_32；原文保留作差异对照。本表按SLAU873E第20页修正。',source='board',page=20))
for name,header in HEADERS.items():
    if name not in pin_by:continue
    p=pin_by[name];p.setdefault('legacyLocations',p.get('locations',[]));p['verifiedBoardHeader']=header;p['locations']=[header+'（按SLAU873E第20页核对，连接条件保留在文字中）']
for name,text in {
    'PA21':'LP板上R3默认把VREF−/PA21接GND；R10默认未焊，不是无条件直通J28.8。未处理该接地支路前，不把PA21设为输出高。使用参考时保留正确模拟地与去耦。',
    'PA23':'VREF+/PA23默认由C8向VREF−去耦，C7默认未焊；R22默认未焊，J28.10不是默认直通测试点。内部参考不是模块电源，不向此脚外加5V。',
    'PB9':'LP板上PB9/SPI1 SCLK在J1.7，不能按SPI其他信号所在的J2推断孔号。本车用它作BIN2时，SPI1必须停用。',
    'PA16':'J3.29由J15选择信号：PA16和PA18不是同一个网，核对J15后再测运放输出；PA18还涉及默认BSL启动条件。'
}.items():
    p=pin_by[name]
    p['rules']=[r for r in p['rules'] if r['label']!='本版板载接线核对']
    p['rules'].insert(0,dict(label='本版板载接线核对',text=text,source='board',page=20))
save('web/content/pins.json',pins)

def row(signal,pin,mode,initial,idle,active,to,extra=''):
    p=pin_by.get(pin,{})
    return dict(signal=signal,pin=pin,package=p.get('number','—'),pincm=p.get('pincm','—'),header=HEADERS.get(pin,'按本页官方图核对；不把MCU封装脚号当排针号'),mode=mode,initial=initial,idle=idle,active=active,to=to,extra=extra)
UART=[row('TX','PA10','UART0外设输出 / 推挽','高','高','起始位低 / 8N1','板载XDS110串口接收通路；外接USB串口时接其RX','默认DRV=0；不额外并接另一个输出源'),row('RX','PA11','UART0外设输入','输入','对端空闲高','接收低起始位','板载XDS110串口发送通路；外接时接其TX','3.3V逻辑；接外部终端前断开冲突的板载TX通路')]
I2C=[row('SCL','PB2','I2C1开漏 / 软件版用DOE释放','释放','上拉为高','拉低或释放','目标机PB2；一只4.7kΩ上拉到3.3V','R59/R60默认未焊；不能认为板上已有上拉'),row('SDA','PB3','双向开漏 / 需开启输入','释放','上拉为高','数据 / ACK低有效','目标机PB3；一只4.7kΩ上拉到3.3V','第9拍发方必须释放；不能推挽输出高')]
SPI=[row('CS','PB6','GPIO推挽 / 官方控制机SPI1片选','高','高','低有效','软件自环仅接逻辑分析仪；双板接目标PB17','控制PB6和目标PB17不是同一个引脚'),row('SCLK','PB9','控制机推挽输出','低','Mode0为低','上升沿采样','目标机PB9','软件版不启用SPI1；按GPIO控制'),row('MOSI / PICO','PB8','控制机推挽输出','低','无协议固定值','最高位先发','自环短接PB7；双板接目标PB8','数据由控制机发给目标机'),row('MISO / POCI','PB7','控制机输入','输入','取决于目标，未选中可高阻','目标驱动数据','自环来自PB8；双板来自目标PB7','不得把两端都配成推挽输出')]
CAR=[row('PWMA','PA12','TIMG0_CCP0推挽输出','低 / 0%','待机时低','20kHz高电平驱动时段','TB6612 PWMA','本工程停用CAN_TX等同脚复用'),row('PWMB','PA13','TIMG0_CCP1推挽输出','低 / 0%','待机时低','20kHz高电平驱动时段','TB6612 PWMB','停用CAN_RX；与PWMA共享同一个TIMG0计数器'),row('AIN1','PB6','GPIO推挽输出','低','待机低','与AIN2共同决定方向','TB6612 AIN1','停用SPI1片选'),row('AIN2','PB7','GPIO推挽输出','低','待机低','与AIN1共同决定方向','TB6612 AIN2','停用SPI1 POCI'),row('BIN1','PB8','GPIO推挽输出','低','待机低','与BIN2共同决定方向','TB6612 BIN1','停用SPI1 PICO'),row('BIN2','PB9','GPIO推挽输出','低','待机低','与BIN1共同决定方向','TB6612 BIN2','停用SPI1 SCLK'),row('STBY','PB12','GPIO推挽输出，先初始化','低','低=双路高阻','高=允许驱动','TB6612 STBY','必须确认绿色模块是否已把STBY硬拉高；若不能独立控制则不能直接套本工程'),row('左编码器A','PB14','数字输入 / 双边沿中断','输入上拉','由AB机械位置决定','A/B相位变化','经电平核对/转换后的左MG310 A','不是5V推挽容忍脚；开集输出上拉按厂家条件选'),row('左编码器B','PB15','数字输入 / 双边沿中断','输入上拉','由AB机械位置决定','与A组成Gray码','左MG310 B（匹配3.3V后）','先手转验方向，再使能电机'),row('右编码器A','PB16','数字输入 / 双边沿中断','输入上拉','由AB机械位置决定','A/B相位变化','右MG310 A（匹配3.3V后）','GPIOB组1中断与左轮共用向量，处理时必须辨认状态'),row('右编码器B','PB17','数字输入 / 双边沿中断','输入上拉','由AB机械位置决定','与右A组成Gray码','右MG310 B（匹配3.3V后）','停用SPI1目标机片选'),*UART]

COMMON_AUDIT=['核对开发板为LP-MSPM0G3507，芯片封装LQFP64；本页孔号依据SLAU873E第20页，实物修订不同先逐网核对。','只连接本实验线路；使用官方配置的工程，特别检查“未用引脚输出低”列表，它们也会实际驱动外接线。','保留PA19/PA20的SWD、NRST和供电参考；避免PA18在复位检查阶段被驱成默认BSL有效高电平。','确认所有普通数字接口都满足当前3.3V供电的输入/输出条件；VCORE只接规定电容，不给模块供电。','核对本页外设、定时器、DMA通道、IRQ和时钟；用完断电移除跳线，再切到下一实验。']
SOURCE_PAGE={'uart':1242,'i2c':1322,'spi':1414,'can':1748,'dma':523,'power':234,'wwdt':2510,'gpio':663,'encoder':663,'pwm':2103,'pi':2103}
def svg_wiring(name,rows):
    # Use the same measured, wrapping layout as the current course wiring figure.
    # Keep legacy filenames for old steps and bookmarks; never truncate the list.
    from build_teaching import wiring_diagram
    source=wiring_diagram(dict(id=name,pinPlan=rows))
    target=W/'assets'/('wiring-'+name+'.svg')
    if source:
        target.write_text((W/source.lstrip('/')).read_text(encoding='utf8'),encoding='utf8')
    else:
        target.write_text('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 180"><rect width="1000" height="180" rx="16" fill="#111015"/><text x="28" y="55" fill="#e9d4e2" font-size="17" font-family="Microsoft YaHei, sans-serif">本课没有新增外部数据线，请按正文核对供电与调试通路。</text></svg>',encoding='utf8')
    return '/assets/'+target.name

builds={r['id']:r for r in read('验证/固件编译结果.json')['results']}
projects={}
def file_role(path, folder, meta):
    """Show file provenance without asking students to hand type generated output."""
    if path.name in {'ti_msp_dl_config.c', 'ti_msp_dl_config.h'}:
        origin = 'SysConfig 实际生成文件（已按本课信号命名）' if folder.name in {'rgb_toggle', 'qei_hardware'} else 'SysConfig 自动生成快照（教学注释见独立阅读对照）'
        return 'generated', origin, '在 .syscfg 图形界面改设置并重新生成；不要手改本文件。本站编译入口只编译当前快照。'
    if path.suffix == '.syscfg':
        return 'syscfg', 'SysConfig 配置输入', '在 CCS 的 SysConfig 界面配置外设、引脚和名称；它不是要逐行手敲的 C 文件。'
    if path.name == 'startup.c':
        return 'reference', 'TI 启动文件快照', '阅读复位入口和内存初始化；初学阶段保留原文件。'
    if path.suffix in {'.ld', '.projectspec'}:
        return 'reference', '工程基础文件', '阅读内存范围或工程设置；本课先保留原文件。'
    if path.parent.name == '公共':
        return 'shared_handwrite', '教程编写的公共驱动', '只在下方“本课新敲”清单点名本文件时重写对应函数；其他函数直接沿用完整底稿。'
    if folder.name in {'i2c_target', 'i2c_target_register', 'spi_target'}:
        return 'reference', '配套目标机工程', '这是通信实验给另一端加载的完整工程；当前课程先按接线步骤使用，不把它当成本课新增手敲题。'
    if meta.get('officialExample'):
        return 'handwrite', 'TI 示例主体（加入教程注释）', '保留完整C底稿与TI许可证；只重写本课清单指定范围，无新增项时按步骤阅读、配置或测量。'
    return 'handwrite', '教程编写的本课代码', '按本课步骤手敲对应函数；无需一次敲完整系列的所有文件。'
for folder in P.iterdir():
    if not(folder/'project.json').exists():continue
    meta=json.loads((folder/'project.json').read_text(encoding='utf8'));paths=[]
    for p in folder.iterdir():
        if p.suffix in ['.c','.h','.ld','.syscfg','.projectspec'] and p.is_file():paths.append(p)
    paths+=list((P/'公共').glob('*.c'))+list((P/'公共').glob('*.h'))+list((P/'公共').glob('*.ld'))
    if folder.name.startswith('car'):
        shared=P/('小车公共扩展_v1' if folder.name=='car17' else '小车公共')
        paths+=list(shared.glob('*.c'))+list(shared.glob('*.h'))
    for dep in builds.get(folder.name,{}).get('fileHashes',{}):
        local=R/dep
        if local.is_relative_to(P) and local.suffix in {'.c','.h','.ld'} and local not in paths:paths.append(local)
    paths.sort(key=lambda p:(0 if p.name==Path(meta['sources'][0]).name and p.parent==folder else 1,p.as_posix()))
    files=[]
    for p in paths:
        rel=p.relative_to(P).as_posix();role,origin,role_note=file_role(p,folder,meta)
        files.append(dict(key=rel.replace('/','__'),name=rel,code=p.read_text(encoding='utf8'),url='/practice/'+rel,
                          role=role,origin=origin,roleNote=role_note))
    b=builds.get(folder.name,{})
    verified=b.get('ok',False) and bool(b.get('fileHashes')) and all((R/f).exists() and hashlib.sha256((R/f).read_bytes()).hexdigest()==h for f,h in b.get('fileHashes',{}).items())
    projects[folder.name]=dict(id=folder.name,title=meta['title'],officialExample=meta.get('officialExample'),previousEntry=entry_names[folder.name],files=files,compiled=verified,build=b.get('size',''),modifications=meta.get('modifications',[]),physicalVerified=False)

def snippet(project,symbol):
    for f in projects[project]['files']:
        text=f['code'];m=re.search(r'(?m)^.*\b'+re.escape(symbol)+r'\s*\([^;{}]*\)\s*\{',text)
        if not m:continue
        start=m.start();brace=text.find('{',m.start());depth=1;i=brace+1
        while i<len(text) and depth:
            if text[i]=='{':depth+=1
            elif text[i]=='}':depth-=1
            i+=1
        return text[start:i]
    return ''
def st(key,title,body,expected,visual,source='trm',page=None,code=''):
    return dict(key='v2-'+key,title=title,body=body,expected=expected,visual=visual,where='本课引脚表 → 手敲工程 → CCS / 实物仪器',source=source,page=page,code=code,fail='先回到本课引脚表和资源占用表，按本步“应看到的结果”定位。保存接线、参数和真实现象；不要把网页动画当作板端测量。')

def create(id,module,title,subtitle,project,rows,family,topics,proof,resources,variants=None,new=False,source='trm',visual=None):
    c=next((x for x in courses if x['id']==id),None)
    if c is None:
        c=dict(id=id,module=module,title=title,subtitle=subtitle,hardware=True,kit='LP-MSPM0G3507、数据USB线、CCS；另见本课接线和器材说明',pins=[],example=None,officialPins=[],criteria=[],quiz={},minutes=60,revision=2,steps=[],v2Generated=True);courses.append(c)
    c.update(title=title,subtitle=subtitle,revision=2,practice=project,animation=family)
    c['pinPlan']=rows;c['resources']=resources;c['variants']=variants or [];c['preflight']=COMMON_AUDIT.copy();c['pins']=list(dict.fromkeys([x['pin'] for x in rows]+['PA18','PA19','PA20']))
    c['wiringVisual']=svg_wiring(project,rows);visual=visual or c['wiringVisual'];page=4 if source=='tb6612' else SOURCE_PAGE.get(family)
    p=projects[project];instructions=f'完整文件夹：手敲工程/{project}。双击“编译本工程.cmd”，窗口应出现PASS {project}。这一步只生成固件，不自动给芯片下载。\n输出在build/{project}.elf和.bin；.map用于查看占用。当前网站附带Arm GNU 14.3工具链、固定版TI头文件、启动文件和链接文件，不需要再手工补一个初始化函数。\n在CCS选择MSPM0G3507/XDS110目标，启动调试连接后用Load Program装载本课.elf，再Resume。使用GNU固件时直接加载ELF；不要把它当成TI Arm Clang的.projectspec导入。首次CCS/XDS110安装步骤仍见起步课程。'
    watch_vars={'uart_register':'gSentCount、gSendFailures','i2c_bitbang':'transaction_result','i2c_one_board':'transaction_result、device_id、sample','i2c_controller':'gResult、gDeviceID','i2c_repeat_start':'gResult、gDeviceID、gSample','spi_bitbang':'gJedecId','spi_register':'gIdValid、gJedecId','spi_controller':'gFlashStep、gJedecId、gBefore、gAfter'}
    if project in watch_vars:
        instructions += ('\n第一次操作时按以下小步走，不跳步：\n'
                         '1. 断电按本页接线；复查无短路后，用数据USB连接开发板。\n'
                         '2. 在Windows设备管理器的“端口”中找到板载XDS110虚拟串口的实际COM号，记下号码；没有端口先检查数据线和驱动。\n'
                         '3. 打开串口终端，选刚找到的COM号，设为9600波特、8数据位、无校验、1停止位；关闭流控和本地回显。\n'
                         '4. 双击本工程编译入口，确认看到PASS，再确认build目录里出现同名.elf。失败时先读报错行，不下载旧ELF。\n'
                         '5. 在CCS连接本块板的XDS110，选择Load Program并指定刚生成的.elf；加载完成后按Resume。\n'
                         '6. 看串口文字；需要看变量时在CCS的Expressions窗口添加'+watch_vars[project]+'。暂停时数值只是暂停瞬间的快照，继续运行后再观察是否变化。')
    if project=='uart_register':
        wire_tail = ('\n本课只用开发板板载XDS110虚拟串口与数据USB线，不需要在PA10/PA11上加杜邦线或另接USB串口模块。'
                     '断电核对跳帽：J21在1:2、J101的9:10接通板端TX；J22在1:2、J101的7:8接通板端RX。'
                     'CCS调试还需保留J101的13:14与15:16。位置依据随包TI UART例程README；不同板卡或修订先按实物丝印与原理图核对。'
                     '重新上电后再找真实COM号。')
    elif project in {'i2c_bitbang','i2c_one_board','i2c_controller','i2c_repeat_start'}:
        wire_tail = '\n再看GY-521的实物丝印：VCC接已核实的3.3V，GND接开发板GND。建议保持AD0为低，本工程默认使用7位地址0x68；若AD0为高，i01需把SoftI2C_Probe参数和成功日志改为0x69，其余三课需把mpu6050.h的MPU6050_ADDRESS7改为0x69，WHO_AM_I预期值仍为0x68。确认SCL/SDA上拉到3.3V，逐根复查后再上电。'
    elif project in {'spi_bitbang','spi_register','spi_controller'}:
        wire_tail = '\n再看W25Q64模块的实物丝印：VCC接已核实的3.3V，GND接开发板GND；若WP/HOLD引出且模块未上拉，应按所购模块资料使其处于非使能高电平。逐根复查后再上电。'
    else:
        wire_tail = '\n信号地要有共同参考。双板实验可以各自用USB供电并共地，不把两块板的3.3V稳压输出直接并联；确认电平兼容后才连接信号。'
    steps=[st('goal','本关要拿到什么结果',proof+'\n先阅读顶部引脚、电气模式和资源表，再看动画。动画每按一次“下一拍”只推进一个信号事件，它是教学模型；真实参数以仪器为准。','能够用一句话说出本关的输入、程序处理和可观测输出。',visual,source,page),st('wire','断电，按信号名逐根接线','先断开USB和外部电源。\n'+'\n'.join(f"{x['signal']}：{x['pin']}（{x['header']}，MCU封装脚{x['package']}）→{x['to']}；{x['mode']}，初始化{x['initial']}，空闲{x['idle']}。{x['extra']}" for x in rows)+wire_tail,'每根线都能指认两端，未用模块已取下，SWD和BSL条件明确。',c['wiringVisual'],'board',20),st('build','打开完整工程，先建立可编译基线',instructions,'编译成功，build中有本工程ELF；先不把示例动画当作硬件通过。','/assets/workflow.svg','example' if c.get('example') else source,page)]
    for j,t in enumerate(topics):
        name,body,expected,*symbol=t
        code=snippet(project,symbol[0]) if symbol else ''
        steps.append(st('part'+str(j+1),name,body,expected,visual,source,page,code))
    steps.extend([st('run','下载、测量，一项项验收',proof+'\n下载前再次勾选接线核对项；Resume后先观察本课最小结果，再改一个参数。调试器暂停会改变中断、串口、DMA和看门狗行为；测时序时清除不必要的断点。\n把理论值、实测值、误差和条件分开写。先复现默认结果，再做替代引脚或故障注入。','日志、示波器或调试变量与本课预期逐项对应。',visual,source,page),st('record','保存证据，带着记忆进入下一关','在笔记里记录板型修订、跳线、引脚、工程ID、改动参数、真实现象和未解决问题。可上传仪器截图或TXT日志。\n本页代码手敲区按“课程＋文件”独立保存到数据/代码草稿；源码参考和你的草稿分开显示。页面提示“已写入本机”后再关闭。换电脑时保留整个文件夹；只导出进度JSON不包含草稿正文和附件文件。\n先逐步确认，再回答复习题和验收项。没有做过的硬件实验保持待验证。','重新打开后仍能找到当前步骤、笔记、草稿和附件。','/assets/workflow.svg',source,page)])
    c['steps']=steps;c['minutes']=max(40,len(steps)*7)
    c['criteria']=['已按顶部引脚表核对实物、电气模式和本工程资源','已逐步操作，记录真实日志或测量结果','已手敲并能解释本课关键代码','已核对适用勘误和未用引脚初始化影响']
    c['quiz']=dict(q='本课什么情况可以记为实机通过？',options=['网页动画播放正常','完整工程编译、正确接线并测到本课预期结果','只复制了函数名'],answer=1,explain='编译、接线与实测是三个不同环节。完成记录需要你的真实证据。')
    c['hardware']=True
    return c

create('z01','底层 / 从一行C到一个电平','从位掩码到GPIO寄存器：亲手点亮PB22','先学volatile、位运算、上电复位、IOMUX、输出锁存和DOE；以后不再把初始化当黑盒。','gpio_register',[row('蓝灯 LED_BLUE','PB22','普通GPIO推挽输出','低=灭','按程序翻转','高=亮','板载 RGB 蓝色通道；J5 出厂已接通','本课用原装板直接观察，不外接 LED，也不改跳帽')],'gpio',[
('先分清“数”和“位”','BIT(22)等于1U<<22，得到的不是数字22，而是只有第22位为1的32位掩码。OR用于合并需要操作的位；AND掩码用于取出关注位。对寄存器写值前要查清读写属性：写1清除的ICLR、只写的复位寄存器都不能当普通变量做|=。','能手算BIT(3)=0x8，并解释为什么读GPIO返回值不一定等于1。'),
('volatile不是锁','TI头文件把寄存器声明成volatile，使每次访问发生。volatile不保证“读取→修改→写入”是原子操作，也不保证两个中断共享队列绝不会丢数据。GPIO输出在本工程用PRIMASK保护需要的读加写；一写寄存器完成的DOESET/DOECLR则直接赋掩码。','能指出哪一段需要临界区，为什么恢复原来的中断状态。','gpio_write'),
('从复位到可访问的端口','board_init首先写RSTCTL，带上KEY、RESETSTKYCLR和RESETASSERT；再写PWREN的KEY与ENABLE。随后覆盖官方16周期的启动等待。它复位GPIO，用官方时钟转移API把可能残留的HSCLK/LFCLK恢复到32MHz SYSOSC，明确MDIV/ULPCLK，再启动SysTick。不配置所有脚为输出，也不写NONMAIN。','能按官方头文件找到每一个位名，知道魔数地址不必手写。','board_init'),
('先锁存初值，再开输出','先DOECLR关闭驱动，再装入低电平，接通PINCM50的GPIO功能，最后DOESET打开输出。这个顺序避免蓝灯或外部驱动在配置中看到非预期脉冲。PB22驱动板载RGB蓝灯，高电平亮；PA0/PA1是开漏型，输出“1”要上拉才能形成高电平。','PB22初始熄灭，没有把PA0当成普通推挽。','gpio_output'),
('把GPIO勘误写进自己的函数','GPIO_ERR_06相关条件下，TI DriverLib使用DOUTTGL计算差异。本工程按同一路线先读当前值，只翻转目标值不同的位。不能看到TGL就盲目写掩码，否则“设置高”会变成每调用一次翻转一次。','连续调用写高不会造成反复亮灭。','gpio_write'),
('从启动文件追到main','公共/startup.c来自同一TI快照，复位后复制.data、清零.bss，再调用main。mspm0g3507.ld明确把向量放Flash起点，SRAM从0x20200000开始，并为栈留至少2KiB。此C工程没有C++构造函数；__libc_init_array是明确的空入口。','能找到复位向量、初始栈地址、main和链接内存范围。')
], '蓝灯以约0.5s亮、0.5s灭运行。把delay_ms(500)改成250，重新编译、下载；实测周期从约1s变为约0.5s。板载RGB蓝灯高有效，示波器高电平时灯亮；PA0独立红灯才是低有效。',['GPIOB / PB22','SysTick只计时不发IRQ','SYSOSC复位基线32MHz；不切PLL'],variants=['可单独改用PB26/PINCM57红灯或PB27/PINCM58绿灯，但同时核对对应J6/J7和LED极性；必须改引脚位与PINCM两个量。'])

uart_topics=[('逐位看0x55为什么是U','UART没有时钟线。接收机从空闲高到低的起始沿建立采样时间：起始0、8位数据最低位先发、停止1。0x55的位序为1/0/1/0/1/0/1/0。终端9600 8N1每个字节占10个位，理论有效载荷上限约960字节/s，不是9600字节/s。','能在动画上逐位指出起始、D0、D7和停止位。','send_byte'),('不用空循环猜波特率','本工程delay_us读SysTick，按32MHz计时，标称每位等待104us。函数调用、GPIO写入、中断会额外加时，因此这份软件发送器先用于示波器和低速教学；测得真实位宽满足接收端容差后才能把收到U当作通过。CPU时钟改80MHz时不能继续用32倍换算。','实测位宽、帧宽与104.17us/1.0417ms理论值接近，并记录误差。','delay_us'),('先发一帧，再重复发送','PA10先配置GPIO输出高，send_byte先拉低一位，循环8次取value&1，再回到高作为停止位。每500ms发送一次，终端关闭本地回显，应出现U。软件接收需要起始确认和位中心采样，不能把这个只有发送的例子说成完整接收驱动。','知道本工程只实现发送；接收由后续硬件UART课程完成。','main')]
create('u01','通信 / 先看到数据','选修：用GPIO逐位发送UART字符','单独一条物理帧分支：边看波形边手敲起始位、位序和停止位。','uart_bitbang',[{**x,'mode':'GPIO推挽发送（只用TX）' if x['signal']=='TX' else '本例不启用UART RX，不需外接'} for x in UART],'uart',uart_topics,'逻辑分析仪接PA10与GND，设置9600 8N1，捕获0x55。若终端稳定收到U，保存位宽与整帧宽测量；软件开销过大时先校准，不能只凭delay函数参数宣称波特率准确。',['GPIOA PA10','SysTick 32MHz计时','UART0外设关闭，避免GPIO与外设同时抢引脚'],variants=['硬件UART0可选PB0 TX/PB1 RX（PINCM12/13）；需要同步修改IOMUX、线路并避开其他项目；PA0/PA1具有开漏限制，初学主线不用它们。'])
create('u02','通信 / 先看到数据','UART必学① / 底层：让板子发出第一个 U','先看一帧的位序，再手敲UART0初始化与发送函数；本课只验证发送，不要求先写软件接收。','uart_register',UART,'uart',[
('先把十个位数清楚','UART线路空闲为高。发送0x55（ASCII字母U）时，先发低起始位，随后8个数据位最低位先发，最后保持一位高停止位。0x55的数据位依次是1、0、1、0、1、0、1、0；9600、8N1时一帧标称约1.042ms。先在动画上逐位数，再看真实串口显示。','能按顺序指出起始位、D0到D7与停止位，知道0x55和字符U的关系。','main'),
('把9600写成寄存器设置','打开uart0_basic.c的UART0_BasicInit。板上本课用32MHz BUSCLK和16倍过采样，分频数32,000,000÷(16×9600)=208.333…，所以IBRD写208、FBRD写21。先关闭UART，再设置时钟、PA10/PINCM21和PA11/PINCM22、8数据位无校验1停止位，最后使能。不要把PINCM21误当PA21。','能在源码逐行找到时钟、整数/小数分频、帧格式和外设使能。','UART0_BasicInit'),
('只提交一个字节，硬件负责逐位发','打开UART0_BasicSend：先查TXFF，满时有界等待；有空位才把0x55写进TXDATA。写入只表示CPU把字节交给UART0，起始位、8位数据和停止位由UART硬件发送；发送缓存空TXFE=1时，移位器仍可能忙。','能指出TXFF、TXDATA和BUSY各自表示什么，不把写TXDATA说成整帧已经发送完。','UART0_BasicSend'),
('沿main追到终端的U','main先调用board_init和UART0_BasicInit，每500ms调用一次UART0_BasicSend(0x55)。终端选XDS110实际COM号，9600、8N1、关闭本地回显和流控；不输入任何字符，只看板子周期输出U。gSentCount记录提交成功次数，gSendFailures记录等待超时次数。RXFE和RXDATA只在本课认识含义，下一节再实际接收。','不敲键盘也看到约每半秒一个U；能从main追到寄存器发送函数。','main')
], '只用一块LaunchPad和数据USB线。编译、下载并Resume后，终端在正确的XDS110 COM口以9600、8N1持续收到U；不输入字符也会出现。记录COM号、gSentCount与真实终端截图。',['UART0 / PA10 TX、PA11 RX','32MHz BUSCLK / 16倍过采样 / 9600 8N1','本课轮询发送；不使用UART IRQ或DMA'],variants=['软件GPIO逐位发0x55留在u01选修；第一次必学课先用UART0硬件稳定发出真实字符。'])
create('u03','通信 / 先看到数据','选修：UART中断接收与环形队列','拆开NVIC、外设中断、单生产者单消费者环形队列与溢出统计。','uart_irq_ring',UART,'uart',[
('先把三个使能分开','UART本身ENABLE、UART接收中断IMASK、CPU的NVIC使能分别负责不同层。清旧的接收状态和NVIC pending后再打开。此入门工程明确关闭FIFO，每个字符触发接收，避免把半满阈值、超时事件同时引进来。','知道为什么只开NVIC仍不一定进入中断。','main'),
('中断只搬走已经到达的数据','ISR先循环读空RXDATA，写ring[head]，再用DMB公布新head。不要在ISR里等一整行输入、发长串日志或做控制算法。清理本例启用的RX标志；发生错误中断时按真实启用项扩展。','能指出ISR中没有阻塞发送。','UART0_IRQHandler'),
('64个格子为什么只放63个字节','head==tail表示空，保留一个格子区分满：next=(head+1)&63，next==tail时丢新数据并计dropped。&63只适用于容量64这样的2次幂。主循环发送成功才推进tail，不提前丢弃待发字符。','暂停主循环并连续发送时，dropped增加；恢复后队列不越界。','main'),
('顺着一个字节走完整条路','终端发A→UART接收寄存器→IRQ→ring→主循环→TXDATA→终端。把这六处画在笔记里。增加命令解析时从ring中取字节，不能让新业务抢ISR的接收职责。','能用断点观察head、tail变化，但知道断点会人为造成溢出。')
], '9600 8N1下连续发送ASCII字符，回显顺序保持一致。正常测试dropped为0；故意暂停主循环再发足够数据，能观察溢出计数；恢复后不能越界或死锁。',['UART0 RX IRQ / UART0_INT_IRQn','ring64，有效63字节','ISR写head，主循环写tail；无DMA'])

create('i01','通信 / 先看到数据','I²C底层①：亲手拉低与释放，不推挽拉高','用DOE模拟开漏，逐步发START、地址、8位数据、第9拍ACK和STOP。','i2c_bitbang',[{**x,'mode':'GPIO模拟开漏：输出0/高阻释放，保持输入采样'} for x in I2C]+UART,'i2c',[
('把开漏做成两种动作','输出0：先把输出锁存写0，再DOESET；释放：DOECLR，靠外部上拉形成1。GPIO输入通路保持开启，这样释放后还能读取真实SCL/SDA。不能把“写1”当作释放，也不能用另一端推挽强拉高。','在代码中找不到推挽驱动SCL/SDA为高的路径。','gpio_pull_low'),
('START和STOP只在SCL高时改变SDA','START是SCL高时SDA从高到低，STOP是SCL高时SDA从低到高。普通数据位在SCL低阶段准备，在高阶段稳定。上电两线都要能回到高，先量空闲电平再发第一帧。','动画与捕获波形中的起止条件一致。','start'),
('7位地址和8位线上字节分开记','目标地址0x48不包含读写位。写操作线上发送(0x48<<1)|0=0x90；读为0x91。write_byte从0x80开始取位，所以高位先发，和UART相反。目标用另一个LaunchPad的i2c_target_register工程。','逻辑分析仪解码到地址0x48写，而不是误填0x90作为7位地址。','write_byte'),
('第9拍为什么要松手','发方发完8位后释放SDA，接收方拉低表示ACK；发方在第9拍SCL高时读取。读到高就是NACK，不能继续装作成功。每次释放SCL后等待实际DIN为高，1ms仍未升高就返回超时；这也覆盖目标拉伸时钟。','目标断开时报告NACK；SCL被拉住时报超时而不死循环。','scl_high'),
('用目标机把这个字节接住','第二块LP运行i2c_target_register：I2C1目标地址0x48，PB2/PB3复用，PINCM的HIZ1开启开漏、INENA开启输入。收到0x55后串口显示RX=85（十进制）。先启动目标机，再启动软件控制机。两板共地，3.3V不并联。','控制机显示I2C ACK 55；目标机显示RX=85。')
], '器材：两块LP，两个4.7kΩ上拉，信号线、可选逻辑分析仪。控制PB2→目标PB2、PB3→PB3、GND→GND。先不开目标，观察NACK；再运行目标，得到ACK和0x55。上拉只接同一个已确认3.3V参考。',['GPIOB PB2/PB3软件开漏','第二块板I2C1硬件目标','UART0日志；SysTick定时'],variants=['I2C1可选PA29 SCL/PINCM4、PA30 SDA/PINCM5，J12.1/2；须同时改GPIO位、PINCM和代码指向GPIOA，并停用TIMG8 QEI。'])

create('u04','通信 / 先看到数据','选修：软件UART接收与位中心采样','亲手写一个可接收单字符的软件UART，明确它不能同时收发的边界。','uart_bitbang_echo',[{**x,'mode':'GPIO推挽输出（软件发送）' if x['signal']=='TX' else 'GPIO输入 / 内部上拉（软件采样）'} for x in UART],'uart',[
('轮询到低电平后，先等半位确认','前提是从空闲高开始，CPU及时轮询到新出现的低电平。本例只判断当前DIN，没有保存前一电平，不能准确捕获下降沿。发现PA11低后先等52us确认仍低，再每104us采一位；理想及时轮询时D0约在起始后1.5个位处，轮询延迟及指令开销会带来偏差。最低位先收，持续低或从数据中途进入不保证重新同步。','能在波形中标出8个数据位中心，并说明及时轮询的前提。','receive_byte'),
('停止位也要检查','8位采完再等一位，到停止位中心应该高；若为低返回帧错误。短毛刺假起始也返回错误。软件采样不是16倍硬件过采样，时钟/中断开销积累会让最后几位采偏，必须测量并校准。','good_frames和frame_errors各有清楚含义。','receive_byte'),
('只用单字节、留出回显间隔','接收成功后send_byte阻塞发送，期间没有第二个接收线程。终端每次只发一个ASCII字节并间隔至少10ms；连续流测试应切换硬件UART中断/DMA，不能给此例加个大数组就声称不会漏数据。','单字符A/B/U能分别回显，连续发送失效时能说明原因。','main')
], '仍用板载XDS110通路，9600 8N1，关闭本地回显。先确认软件TX的实测位宽，再单个发送ASCII，观察good_frames增加；通过示波器校核采样时间。',['GPIOA PA10 TX / PA11 RX','SysTick时间基准；不启用UART0硬件','单线程半双工教学；无连续流保证'])

ONE_BOARD=[row('软件SCL','PB2','GPIO模拟开漏 / 保持输入采样','释放','外部上拉高','低或释放','跳线接PA31 / J4.37；4.7kΩ上拉3.3V','不是把PB2设推挽高'),row('软件SDA','PB3','双向GPIO模拟开漏','释放','外部上拉高','发数据或释放接收','跳线接PA28 / J4.38；4.7kΩ上拉3.3V','第9拍及读操作时控制机释放'),row('硬件目标SCL','PA31','I2C0_SCL / INENA＋HIZ1开漏','释放','上拉高','由总线时钟决定','来自PB2 / J1.9','本工程UART0仍在PA10/11，PA31不用UART'),row('硬件目标SDA','PA28','I2C0_SDA / INENA＋HIZ1开漏','释放','上拉高','目标自动ACK/发送A5','来自PB3 / J1.10','默认DRV=0；不用本脚其他复用'),*UART]
create('i02','通信 / 先看到数据','I²C底层②：一块板，写55、重复起始、读回A5','PB2/PB3的软件控制机通过两根跳线连接本芯片PA31/PA28的I2C0目标机。','i2c_one_board',ONE_BOARD,'i2c',[
('先理解为什么同一芯片也能通信','CPU用GPIO制造时序，而I2C0硬件目标独立识别地址和移位。只要硬件FIFO已准备好，就不需要CPU在每一位之间运行第二个任务。PB2→PA31传SCL、PB3↔PA28传SDA，仍需真实跳线和外部上拉。','不是内部寄存器造假读数，而是经过实际IO引脚的总线。'),
('目标地址、输入和开漏一起配置','target_init开启I2C0，PA31/PINCM6为SCL，PA28/PINCM3为SDA，两脚INENA开启且HIZ1开启，使高输出转高阻。SOAR启用7位地址0x48，SCTR开启目标功能。发送前STXDATA预放0xA5。','能逐行解释目标初始化，不依赖未给出的SysConfig。','target_init'),
('先写，再不松开总线地转读','发START、0x90写地址、0x55数据，逐字节检查ACK；不发STOP，再次START并发0x91读地址。目标硬件已准备A5；软件控制机每位释放SDA、抬SCL采样，最后一字节发NACK然后STOP。','捕获里有两个START，一个STOP，读尾部NACK是正常终止。','read_byte'),
('两端都比较，才叫完整闭环','事务结束后读I2C0目标的接收FIFO，应存0x55；控制机读回应为0xA5。两个方向都匹配并且事务成功才置PASS，串口打印stored=85 read=165。只看地址ACK还不能证明数据正确。','两个实际硬件FIFO方向均验证。','main'),
('故障只改一项','断电后移除一根跳线再复测，预期NACK或超时/FAIL；恢复后重新运行。不要在不断电条件下把信号拉到5V来做错误注入。总线空闲不高先查上拉、IOMUX和是否被其他输出占用。','能从捕获定位未到达的地址、数据或停止条件。')
], '一块LP，两根跳线、两个4.7kΩ上拉，USB终端9600。PB2→PA31，PB3→PA28。输出I2C stored=85 read=165 PASS，波形解码到0x48写55、Repeated START、0x48读A5、NACK、STOP。',['软件GPIO PB2/3','I2C0硬件目标 PA31/28','UART0 PA10/11独立日志；不启用I2C1外设'],variants=['使用两块板时回到i01的I2C1目标方案；不要把PA28/31单板接线与PB2/3双板目标配置混用。'])

create('s01','通信 / 先看到数据','SPI底层①：自己制造8个时钟，收回0x5A','一块板就能做：PB8短接PB7；分别配置CS、SCLK、MOSI输出与MISO输入。','spi_bitbang',SPI+UART,'spi',[
('先把四根线的方向写清楚','本例是控制机：CS/SCLK/MOSI为推挽输出，MISO为输入。PB8→PB7短接形成外部自环；CS只供观察，不能把MISO也设输出来凑电平。没有外部目标时，MISO空闲值不是协议规定的固定0或1。','能按方向解释每根线，不发生输出对打。'),
('Mode0：空闲低，第一沿采样','CPOL=0让SCLK空闲为低；CPHA=0让第一个上升沿采样。先在低电平半拍摆好MOSI，再升高SCLK，读取MISO，然后降回低。对端在采样沿前后满足建立和保持条件。','单步动画中数据改变与采样时刻分离。','transfer'),
('全双工不是先发完再收','每一拍左移rx并采入一位，同时从tx高位输出。8次后rx应为0x5A。即使业务只写，SPI也会产生接收数据，硬件版不能长期不读接收FIFO。','能手算0x5A的MSB序列01011010。','transfer'),
('片选把一笔事务包起来','CS先低，等待数据建立，发8拍，再保证末尾保持后拉高。硬件外设会按帧格式驱动片选，但GPIO片选要自己维护。切换模式应在CS高、控制器空闲时进行，不能在一笔帧中途改CPOL。','捕获到CS低期间恰好8个时钟，SCLK回到低再释放CS。','main'),
('速度由实测决定','delay_us(5)只是每半拍等待的下限，GPIO操作和函数调用会降低实际时钟。不要标榜这个软件实现等于精确100kHz。先比对位序与边沿，再根据实测解释吞吐率，后续改成SPI1硬件版。','记录实际SCLK和时序，拆掉回环线时读数改变但不乱写输入脚。')
], '断电短接PB8到PB7。运行后9600串口每0.5s报告SPI RX=90（0x5A十进制）。逻辑分析仪按Mode0、MSB first、8位解码；PB6 CS低期间8拍。',['GPIOB PB6/7/8/9','不启用SPI1硬件','UART0日志，SysTick延时'],variants=['SPI1也有PA2 SCLK、PA16 PICO、PA17 POCI等复用可能，但PA2可能接ROSC、部分板有额外负载。本教学主线固定PB组，不提供未经原理图核对的替代接线。'])

# 原有课程保持ID，替换模板段落为能追到完整文件的工程课。
DETAILS={
 'c01':('uart_register','uart',UART,'UART进阶：看懂FIFO空满与发送完成',[
 ('观察同一底层发送工程','这一节是u02的进阶观察，不换器件和接线。main仍每500ms提交0x55，uart0_basic.c先查TXFF再写TXDATA。gSentCount增加表示提交成功，不能仅凭它证明停止位已经走完整帧。','能说出本课仍只发送U，不把它误说成回显。','UART0_BasicSend'),
 ('区分缓存空与线路空闲','TXFF=1表示发送FIFO满，暂时不能提交新字节；TXFE=1表示FIFO空，但当前字节可能仍在移位发送，BUSY可能为1。按源码和动画解释，再用可选逻辑分析仪观察PA10上的完整起始、数据、停止位；暂停调试器不能代替实时波形。','终端仍持续收到U，能解释TXFF、TXFE与BUSY的不同。','UART0_BasicSend')],
 '这是一节选修状态观察课：沿用u02的工程与实际COM号，看到周期U并记录gSentCount；有仪器再测一帧，不能把本课当成另一次回显实验。',['UART0 PA10/PA11','发送FIFO与BUSY状态','无UART IRQ / DMA']),
 'c02':('uart_dma','uart',UART,'UART＋DMA：固定长度接收，从触发到搬完',[
 ('画出搬运方向','打开ti_msp_dl_config.c和主C文件，找到DMA源为UART RXDATA、目标为接收数组的赋值。源地址不能递增，目标地址要递增，数据宽度按UART字符数据设置。本课UART_PACKET_SIZE=4的接收缓冲区不等于任意长度协议。','能指出DMA源、目标、宽度和传输数。'),('谁触发，谁通知完成','UART接收事件触发DMA。UART0的DMA_DONE_RX完成中断置标志；主循环再处理数据。先清标志、装地址和长度、开通道，再允许外设触发。重装通道前确认上轮已结束，不边写缓冲边发给别的任务。','能从配置找到DMA通道、UART事件和IRQ。'),('区分串口错误与搬运完成','DMA只移动收到的寄存器数据，不验证帧格式、包头、长度或CRC。发送少于缓冲区长度时可能一直等“搬完”；发送更多则需要重新布置缓冲和溢出策略。先按当前官方例程要求的固定长度测试。','少发、刚好、多发三种输入各有记录。')],'按本工程原始README设置串口参数和接收长度，在调试器观察数组和DMA完成标志。随后少发一个字符验证为什么不会完成。',['以ti_msp_dl_config.h的DMA_CH定义为准','UART0 RX事件；UART0_INT_IRQn / DMA_DONE_RX']),
 'c03':('i2c_controller','i2c',I2C,'I²C控制机＋目标机：把ACK落到实物',[
 ('先启动匹配目标机','控制板用i2c_controller，第二板用i2c_target。二者都给了完整C、配置和可编译ELF。核对同一7位地址、数组长度和接收顺序；不能拿软件单字节目标来配官方多字节事务。','两板软件版本和事务长度相配。'),('初始化也会驱动别的脚','本项目原始配置将大量unusedPinIndexes设为输出并拉低。它们会影响仍连接的小车、传感器和外部串口，所以运行前移除其他模块。顶部资源审查展开实际未用脚列表，不只看两根I2C线。','所有未用外接线已清空，PB2/3有真实上拉。'),('从状态机到FIFO','查MASTER.MSA/MCTR/MSR、MTXDATA/MRXDATA和MFIFOSR。地址、方向和字节数属于一笔控制事务；写FIFO并不等于已经出现ACK。轮询忙和错误状态，错误后走停止/恢复流程。','可在捕获中区分地址ACK和每个数据字节ACK。')],'按照原始README启动目标后触发控制事务，比较两端数组并用示波器确认0/3.3V开漏波形。',['I2C1 PB2/3，两板各自配置','一组外部上拉；无SPI1'],),
 'c04':('i2c_repeat_start','i2c',I2C,'I²C重复起始：写入与读回为什么不分家',[
 ('连续事务的转向点','先用写方向发地址和寄存器/数据，再在不发STOP的情况下产生Repeated START，以读方向重新寻址。0x48的写地址字节0x90、读地址字节0x91只作为位运算例子，实际地址以本工程配置为准。','能在捕获中找到两个START和最后一个STOP。'),('最后一个读字节由控制机NACK','读操作中接收方变成控制机：中间字节ACK表示继续，最后字节NACK表示不再要，随后STOP。不能把所有NACK都笼统当异常。','能根据事务位置解释最后一个NACK。'),('状态机不是延时拼起来','在原始主C文件找到中断状态枚举、写完成到读开始的跳转和错误分支。发起读取前保存目标缓冲、期望长度；完成中断不直接操作尚未拥有的数据。','能复述写阶段、转向、读阶段、完成四个状态。')],'使用本工程README指定的匹配目标程序，保存含Repeated START和末字节NACK的完整一帧。',['I2C1中断状态机','核对本课原始事务长度和目标配置']),
 'c05':('spi_register','spi',SPI,'SPI硬件内部回环：从寄存器配置到一收一发',[
 ('先用内部回环排除外部线','官方内部loopback让SPI发送数据回到接收路径，用来核对外设配置和缓冲逻辑。它不能证明外部MISO、接插件或另一个目标已接好。本例不需要把PB8/PB7再短接。','先不接外部目标，内部数组比对通过。'),('逐项读SPI控制位','在配置文件找到时钟源与分频、DSS位数、SPO/SPH模式、控制机模式、片选设置和loopback使能。DSS编码值与实际位数不总是同一个数。展开下面提供的官方源码实现，再对照TRM。','能指出本工程的位宽、模式和时钟来自哪里。'),('每发一个字节就读接收','TXFIFO有空间才放数据，RXFIFO有数据才取。发送寄存器可写不代表SPI总线已经闲下来；结束事务和改配置前要查BUSY。','发送接收长度一致，比较每个元素。')],'运行本工程并在主C文件的结果比较位置观察发送/接收数组；外部接线测试另做下一关。',['SPI1内部loopback','实际时钟/模式以本项目生成配置为准']),
 'c06':('spi_controller','spi',SPI,'SPI双板：控制PB6，目标PB17，四线逐根验',[
 ('最容易接错的是片选','控制板PB6 CS→目标板PB17 CS；控制PB9 SCLK→目标PB9；PB8 PICO→PB8 PICO；PB7 POCI←PB7 POCI；共GND。先给目标板加载spi_target，再给控制板加载spi_controller。','没有把两个PB6直接照抄为两板片选。'),('目标脚方向与控制脚相反','目标PB9时钟输入、PB8接收输入、PB7发送输出、PB17片选输入。目标未选中时POCI可为高阻，不能为追求“固定空闲低”又开启GPIO输出。','两端输出方向无冲突。'),('触发按键也要审查BSL','官方示例常用PA18/S1触发；它也是默认BSL高有效脚。普通上电先不按住S1，程序运行后再按README触发。目标先准备缓冲，控制机最后发时钟。','普通启动不因外接PA18电平进入BSL；事务被正确触发。')],'两板各跑对应程序，按本工程README触发并核对数组与逻辑分析波形。首次保留官方模式，之后只改变一项CPOL/CPHA来解释失败。',['SPI1双板','控制机片选PB6、目标PB17','原始例程S1/PA18触发条件']),
 'c07':('can_loopback','can',[], 'MCAN底层：帧、消息RAM、过滤器与内部回环',[
 ('CAN不是两个GPIO互相发位','CAN控制器负责位时序、仲裁、帧格式、CRC和错误处理。CAN_TX/RX只是控制器与收发器间的逻辑信号，不是CANH/CANL。内部回环用于先验证控制器和消息结构，不需要外部收发器。','明确内部回环能证明的范围。'),('把一帧拆开看','在主C文件中逐项找到标识符、标准/扩展格式、DLC、FDF、BRS和payload。CAN FD的DLC不是所有情况下都等于字节数，后续大于8字节时必须按表映射。','能指出本工程实际使用的帧类型、ID和数据。'),('消息RAM也有布局','展开初始化函数，找到TX缓冲、RX FIFO/缓冲、过滤器数量和地址偏移。过滤器决定哪些帧进入哪条接收路径；没有配置接收过滤和消息区不能靠开NVIC补救。','能从C文件画出发送请求到接收完成的路径。'),('仲裁用显性压住隐性','两节点同时发时，标识符等位参与逐位仲裁，发送隐性却读到显性的节点让出总线。网页演示是逻辑模型；实际位时间由MCAN硬件和时钟配置完成，不承诺用软件位翻转实现可靠CAN FD。','能解释较小仲裁ID通常更优先的前提。')],'不接外部收发器运行内部回环，在接收完成位置比较ID、DLC和payload；关闭loopback后的外部ACK不能由本测试替代。',['MCAN / Message RAM','内部回环；无外部CANH/CANL']),
 'c08':('can_bus','can',[row('CAN_TX','PA12','MCAN逻辑推挽输出','由外设','隐性逻辑高','收发器转换成总线差分','外部3.3V兼容CAN收发器TXD','小车PWM使用同脚，先彻底移除小车接线'),row('CAN_RX','PA13','MCAN逻辑输入','输入','由收发器','接收RXD','外部收发器RXD','不能直接接CANH/CANL')], '外部CAN：收发器、终端和真实ACK',[
 ('先拿到收发器的厂家手册','本工程只给MCU逻辑侧PA12/PA13；外部收发器的VCC/VIO、STB/EN、引脚号必须按你实际型号的官方手册配置。未指定收发器型号时，不凭模块颜色编电源脚接法。两节点匹配位时序，各有接收能力。','信号路径明确：MCAN→TXD/RXD→CANH/CANL→对端。'),('总线两端各一个终端','直线总线的物理两端配置匹配总线的终端，常见高速CAN为两端各120Ω；不要每个中间节点都加。断电用仪表核对终端等效电阻及共参考条件，具体收发器条件以厂家文件为准。','有按实际收发器手册核对的接线与终端记录。'),('发送请求不等于被确认','单节点在普通模式下通常收不到其他节点ACK，会出现重发和错误计数。查看控制器状态、TX完成/错误状态和总线捕获，不把“TX请求位写成功”当作通信成功。','对端工作后得到真实ACK和对应接收帧。')],'需要两节点和匹配收发器。保持官方默认帧格式/位时序，接收端先运行，发送后核对ACK、ID和payload；只做内部回环时不标本课完成。',['MCAN PA12/13','与小车TIMG0 PWM互斥','外部器件型号待实际指定']),
 'd01':('dma_block','dma',[], 'DMA块搬运：16个32位数，地址与计数手工推导',[
 ('先在纸上搬一次','gSrcData[16]位于Flash只读区，gDstData[16]在SRAM；源和目标都按uint32_t四字节步进。传输数是16项，不是64项；总字节数16×4=64。DMA不会自动知道数组长度，错误数量会越界覆盖。','能列出第0、1、15项的源与目标地址。'),('拆开通道的四件事','主C先装源地址、目标地址、传输数，再enableChannel和startTransfer。配置中的数据宽度、地址递增和传输模式决定一次触发如何推进；不是每个DMA工程都用同样的递增规则。','能根据主C和生成配置解释CH0的宽度、步进与软件触发。'),('完成通知不等于数据正确','DMA_IRQn处理完成事件，置gChannel0InterruptTaken；主循环唤醒后逐项比较gDstData[i]与gSrcData[i]，得出gVerifyResult，再执行__BKPT。这个断点是官方验收点，不能误判成程序卡死。','16项逐一匹配，理解__WFE等待和__BKPT停住的不同原因。'),('先单次，再考虑循环和竞争','本课是软件触发一次块搬运。串口DMA要源固定目标递增，ADC DMA还要匹配采样触发和缓冲所有权。生产者写一个缓冲时消费者不能同时读出半成品，双缓冲先明确交接状态再实现。','能说明为什么把CH0直接用于两个外设会冲突。')],'本数据搬运不需要外部数据线。运行到__BKPT，16个目标值与源值一致，gVerifyResult通过。保留SWD；若原始配置用PA0 LED、PA15测试脚，只按其原始接法观察，不在这些脚外接其他模块。',['DMA CH0，软件触发','源Flash→目标SRAM / 32位 / 双地址递增','DMA IRQ；PA0/PA15按生成配置核对']),
 'd02':('clock_pll','gpio',[], '时钟树：从复位32MHz到受控的PLL配置',[
 ('先承认所有时间都依赖时钟','CPU延时、UART分频、I2C定时、SPI位速率和PWM计数器都有来源频率。本课用官方sysctl_mclk_syspll完整工程，先读配置与初始化，不把80MHz填进一个变量就认为硬件改变。','能画出时钟源→分频→CPU/BUSCLK→外设的路径。'),('切换有准备与生效顺序','逐项看SYSPLL配置、等待状态、锁定/有效判断、闪存等待周期和切换顺序。修改之前记录板上晶体/ROSC/供电条件；数据手册允许范围和硅版本勘误都要满足。','能指出代码中等待时钟就绪的地方。'),('换时钟后重新算所有外设','先测一个受控时钟输出或定时器波形确认，再重新计算UART/PWM参数。公共board.c假定复位32MHz，本课不能把它的delay_us直接接到80MHz主循环而不改基数。','切换前后理论和实测均有记录，不发生“改频后串口全乱码却只换波特率”。')],'按原始官方工程运行并观察规定时钟输出/结果；记录主频、来源、分频和测量条件。',['SYSCTL/SYSPLL','时钟输出引脚按配置；不可占用PA2 ROSC而不审查']),
 'd03':('power_stop','power',[row('BUSCLK观察灯','PA0','开漏输出 / 板载LED需上拉','以配置为准','周期变化','低电平亮','板载LED1，按J19及LED跳线','不能当普通推挽引脚接模块'),row('MFCLK观察灯','PB22','GPIO推挽输出','以配置为准','约500ms翻转','高电平亮','板载蓝灯 / J5','测芯片电流时需分离LED负载')], '低功耗：SLEEP0到STOP0，时钟和电流分别验',[
 ('先按实际代码修正文档差异','当前官方快照实际使用TIMG0和TIMG8，不能照README中TIMG1误写来找寄存器。TIMG0基于MFCLK，PB22约500ms翻转；另一路BUSCLK定时驱动PA0。每10次相关事件改变策略。','找到当前头文件的真实INST宏与两个时钟配置。'),('看灯只证明功能，不证明功耗','SLEEP0时BUSCLK相关PA0节奏约250ms，进入STOP0后约2s；MFCLK一路保持其配置行为。先用示波器比较周期，再看事件和模式状态。是否停钟由模式、外设请求和时钟策略共同决定。','记录两种模式下两路周期，知道为什么节奏不同。'),('把测量接线单独做一遍','从功能验证切换为电流测量前，断电，按板手册处理J101供电/调试隔离，并分离LED、传感器、XDS110等非MCU负载。独立电源与电流表串联接入规定供电路径，保持正确参考，不用电流档并接电源。','测的是定义清楚的供电支路，不把整板USB电流当芯片电流。'),('调试器会改变低功耗行为','TRM调试章说明调试连接和暂停会影响低功耗。先完成下载，再退出调试、独立供电复测，并记录仪器量程与采样方式；功能观察与电流观察分别留证据。','能解释为什么带断点的数值不能直接当待机功耗结论。')],'先按官方接法验证PA0/PB22节奏，再按官方隔离方式测电流。报告列模式、时钟源、调试是否连接、LED/传感器是否隔离和实测支路电流。',['TIMG0 + TIMG8（以源码为准）','MFCLK / BUSCLK两条路径','J101测量和调试隔离需独立核对']),
 'd04':('wwdt_healthy','wwdt',[], '窗口看门狗①：300ms喂狗，MCU应持续正常运行',[
 ('先把三个“复位”分清','本例periodic_reset指周期性重启WWDT计数器，不是让MCU每隔500ms复位。WWDT0周期500ms，前25%=125ms为禁止喂狗窗口；约300ms重启计数处在允许窗口。正常程序应该持续工作。','不会把每次喂狗误说成MCU复位。'),('把实际时间算到装载值','看门狗LFCLK 32768Hz、分频4、计数2^12，得500ms。喂狗定时器32768/(32+1)=992.97Hz，LOAD=297，约300.1ms。装载值与计数次数差1，不能凭注释猜。','能算出125ms边界与约300ms的服务点。'),('口令寄存器不能无脑|=','WWDTCTL0/1要求32位写且KEY分别为0xC9和0xBE，读回口令字段为0；CTL0正确首次写后受到保护。喂狗是向WWDTCNTRST完整写0x000000A7，其他值会违规。完整初始化在配置文件中展开。','能指出本教学主C中的32位0xA7写入。'),('调试暂停时谁还在计时','本工程调试暂停下WWDT/喂狗定时器的冻结策略必须一起核对。不要在一个继续跑另一个暂停的组合下解释“窗口随机失效”。最终退出调试，用独立运行验证。','正常运行时持续喂狗，启动现象不反复重演。')],'运行健康版，观察长期不出现MCU反复启动；在约300ms服务点观察0xA7写入。与下面50ms过早、约700ms超时两个独立工程对照。',['WWDT0：500ms / 25%闭窗','定时器服务约300.1ms','原始配置可能驱动未用GPIO，先移除外设']),
}

for id,item in DETAILS.items():
    project,family,rows,title,topics,proof,resources=item
    old=next(c for c in courses if c['id']==id)
    create(id,old['module'],title,'按完整文件、真实引脚与观察点逐步做；官方工程与本站拆解并排对照。',project,rows,family,topics,proof,resources)

# 通信实物课仍沿用原有课号、步骤键和六段教学框架。
# 软件与硬件实现使用同一器件，学生可在相同接线下比较结果。
GY_I2C=[
    row('SCL','PB2','GPIO模拟开漏或I2C1开漏','释放','3.3V上拉为高','控制机产生时钟','GY-521 SCL','先查模块是否自带上拉；不可上拉到5V'),
    row('SDA','PB3','GPIO模拟开漏或I2C1开漏','释放','3.3V上拉为高','双向数据和ACK','GY-521 SDA','读数据和第9拍时控制机必须释放SDA'),
]
W25_SPI=[
    row('CS','PB6','GPIO推挽输出','高','高','低电平选中','W25Q64 CS','0x9F命令和三个ID字节读取期间保持低'),
    row('SCLK','PB9','软件GPIO或SPI1时钟输出','低','Mode0为低','上升沿采样','W25Q64 CLK','模式与器件手册核对'),
    row('MOSI / PICO','PB8','软件GPIO或SPI1输出','低','按事务','主机发送','W25Q64 DI','DI是Flash输入'),
    row('MISO / POCI','PB7','软件GPIO或SPI1输入','输入','由器件决定','主机接收','W25Q64 DO','DO是Flash输出；不得设为输出'),
]
REAL_COMM={
 'i01':dict(project='i2c_bitbang',family='i2c',title='软件I²C①：亲手拉低和释放，找到GY-521的ACK',
  subtitle='用GPIO逐位产生I²C时序；先确认真实传感器会应答，再进入寄存器读取。',
  rows=GY_I2C+UART,resources=['GPIOB PB2/PB3模拟开漏','GY-521/MPU6050，3.3V供电与3.3V上拉','UART0日志；不启用I2C1外设'],
  topics=[
   ('先认清四根线','断电，把GY-521的VCC接已核对的3.3V、GND接板上GND、SCL接PB2、SDA接PB3。对照模块丝印逐根指认，不按排针位置猜。先查模块上拉；接上电源后空闲SCL和SDA都应为高。','四根线能逐根复述；两条总线空闲为高。'),
   ('只允许拉低或释放','在soft_i2c.c中先把输出锁存写0，再开启输出实现拉低；关闭输出实现释放。SCL和SDA的高电平由上拉形成。先单步观察两种动作及实际输入电平。','代码中没有把SCL或SDA推挽驱成高。'),
   ('逐位发出起始和地址','先释放两线；SCL保持高时拉低SDA形成START。按最高位先发出7位地址加写位。AD0接低时先试7位0x68；AD0接高时试0x69。线上地址字节是地址左移一位再加方向位。','能指出START、7位地址、读写位，不把0xD0当作7位地址。'),
   ('第九拍交给传感器','发完8位后释放SDA，再抬起SCL读取ACK。低是目标应答，高是NACK；等待SCL上升必须有超时。最后发STOP。故意断开模块时应报告失败，断电后恢复接线。','有模块时可获得地址ACK；断开时返回NACK或超时，程序不会死等。'),
   ('按原理复述一遍','依次说出空闲高、START、地址加写位、ACK、STOP。对照动画和代码找每一步；有分析仪时只将捕获当额外证据。','能说出每个电平是谁拉低、谁释放。')],
  proof='只接一块LaunchPad和一块GY-521。编译、下载后看串口或调试变量中的地址探测状态；必须实际连模块才可标实物通过。'),
 'i02':dict(project='i2c_one_board',family='i2c',title='软件I²C②：从GY-521读出器件ID和六轴原始值',
  subtitle='继续使用GPIO模拟I²C，把地址应答推进到寄存器读取和真实数据变化。',
  rows=GY_I2C+UART,resources=['GPIOB PB2/PB3软件I²C','GY-521/MPU6050','UART0日志；不启用I2C0/I2C1外设'],
  topics=[
   ('先找到传感器封装文件','打开本课工程，先看 soft_i2c.h/.c 中上一课已有的起止与 ACK，再补寄存器读写；随后在 mpu6050.h 写地址、数据结构和声明，在 mpu6050.c 写 ID、唤醒、原始数据读取，最后让 main 调用。按下方“本课新敲”清单逐项完成；其他函数留在完整底稿中。','能指出main→mpu6050→soft_i2c的调用方向。'),
   ('先读WHO_AM_I','先发送START、器件写地址和寄存器地址0x75，不发STOP就发送重复起始和器件读地址，读1字节后NACK、STOP。WHO_AM_I常见值0x68；总线地址因AD0可能为0x68或0x69，两者不能混淆。','能看到有效ID，并在波形中找到重复起始。'),
   ('唤醒后才读数据','写PWR_MGMT_1寄存器0x6B的睡眠控制，再从0x3B起连续读14字节。开始前核对量程设置；每次读取要检查返回值，错误时不展示旧数据。','传感器已唤醒，连续读不超时；失败时打印明确错误。'),
   ('把字节变成有符号数','相邻高低字节组合为16位有符号数；依寄存器顺序分开三轴加速度、温度、三轴角速度。程序当前打印的是原始码，不是角度：默认±2g时可手算“某轴原始码÷16384”约得g，默认±250°/s时可手算“某轴原始码÷131”约得°/s。静止时由重力方向决定，某一轴的绝对加速度约1g；不要要求三轴都为1g。','平放时某一轴重力方向原始码绝对值接近16384；手转模块时对应角速度原始码变化。'),
   ('故意做一次错误检查','先保存正常读数，再断电拔掉SDA或改成错误地址；重新上电后应出现NACK或超时。断电复原并再次读到ID和变化数据。','正常与异常两组现象都记录，程序不死循环。')],
  proof='同一块GY-521与同一组PB2/PB3接线；先读ID，后读六轴。结果以实机读数为准。'),
 'c03':dict(project='i2c_controller',family='i2c',title='硬件I²C①：用外设读取同一块GY-521',
  subtitle='保持传感器和接线，改由I2C1外设产生时序，对照前两节软件实现。',
  rows=GY_I2C+UART,resources=['I2C1 PB2/PB3硬件控制机','GY-521/MPU6050','UART0日志'],
  topics=[
   ('先只换工程不换线','断电后核对VCC、GND、SCL、SDA。打开本课empty.c、mpu6050.c/.h和hard_i2c.c/.h。查I2C1引脚复用、时钟、速率与7位地址；本课不需要第二块目标板。','能够说出软件课与硬件课使用的是同一块GY-521。'),
   ('让外设发送并检查状态','按本课代码配置I2C1，再向0x75发寄存器地址并读取ID。CPU写配置和FIFO；I2C外设产生位时序。每笔事务检查完成、NACK、总线忙和超时。','读出实际器件ID；能指出它来自真实GY-521。'),
   ('与软件结果对照','保留相同的7位地址和WHO_AM_I寄存器，分别运行i02和c03，记录两次ID。c03当前只读器件ID；连续读取原始加速度在下一节c04进行。','两种实现都能读到正确ID；能解释外设承担了哪些逐位工作。')],
  proof='只用一块LaunchPad和一块GY-521；读取WHO_AM_I，保存硬件I2C与软件I2C的ID对照记录。'),
 'c04':dict(project='i2c_repeat_start',family='i2c',title='硬件I²C②：重复起始连续读取GY-521',
  subtitle='在同一颗传感器上完成写寄存器地址、重复起始、连续读取与异常恢复。',
  rows=GY_I2C+UART,resources=['I2C1 PB2/PB3硬件控制机','GY-521/MPU6050','重复起始、多字节接收与错误处理'],
  topics=[
   ('先画出整笔事务','从0x3B读取前，先以写方向发送寄存器地址，再在保持总线的条件下产生Repeated START，改成读方向。写下START、地址、ACK、寄存器、重复起始、读、NACK、STOP的顺序。','能在动画中找到两个START和最后一个STOP。'),
   ('连续读取14字节','用hard_i2c的连续读接口把14字节送入固定缓冲，接收完成后再由mpu6050.c按寄存器顺序解析。中间字节继续接收，最后一字节NACK是正常结束。','三轴加速度和角速度随动作变化；末尾NACK不会误报为地址失败。'),
   ('错误也要结束一笔事务','拔线或改错地址前先断电；再运行时观察NACK或超时，清理状态并返回错误。恢复接线后重新读ID和数据。调试断点会改变时序，测量时去掉断点。','通信失败有明确状态，主循环可继续或重试，不沿用上一帧旧数据。')],
  proof='拿到真实连续读数，保留一次正常日志和一次断线异常日志；编译和动画本身不算实机完成。'),
 's01':dict(project='spi_bitbang',family='spi',title='软件SPI：逐位读取W25Q64的JEDEC ID',
  subtitle='用GPIO制造8位时钟，通过真实Flash读出ID，认识一整笔片选事务。',
  rows=W25_SPI+UART,resources=['GPIOB PB6/PB7/PB8/PB9软件SPI','W25Q64 3.3V模块','UART0日志'],
  topics=[
   ('先核对Flash六根线','断电把3.3V、GND、CS、CLK、DI、DO逐根连好。W25Q64的DI接MCU MOSI/PB8，DO接MCU MISO/PB7。确认PB8和PB7没有短接；核对模块WP/HOLD的空闲状态。','能解释每根线的方向，没有两个输出对接。'),
   ('先看Mode0的一个位','在soft_spi.c里先将时钟置低、摆好MOSI，再升高时钟采样MISO，最后回低。每字节八拍，最高位先发。实际时钟频率以代码和测量为准。','能指出一次采样沿，MISO始终是输入。'),
   ('片选包住整条命令','在w25q64.c中先拉低CS，发送0x9F，继续发送占位字节以读出厂商、类型和容量三个字节，最后才拉高CS。不能每发送一个字节就抬高CS。','一笔事务内CS保持低，命令后共读取三个ID字节。'),
   ('记录实际芯片ID','在串口或调试变量看三个实际字节；厂商字节可能为0xEF，但以所购器件实测及资料核对，不把固定ID硬编码成通过条件。读到全0或全FF先查供电、CS、DI/DO和模式。','能说明读到的三个字节从哪条线进入MCU。'),
   ('再试断线排错','断电移除DO线，再运行并记录读数与错误提示。恢复接线，重新获取一致的ID。操作只读ID，不擦写Flash。','正常和断线现象可区分；没有进行擦写。')],
  proof='一块LaunchPad加一块W25Q64，按Mode0读取真实JEDEC ID，并保存实际值。'),
 'c05':dict(project='spi_register',family='spi',title='硬件SPI①：用SPI1读取同一块W25Q64',
  subtitle='同一Flash、同一组线，切换到SPI1外设并对照软件SPI的ID结果。',
  rows=W25_SPI+UART,resources=['SPI1 PB6/PB7/PB8/PB9硬件控制机','W25Q64 3.3V模块','UART0日志'],
  topics=[
   ('先从软件工程切到硬件工程','断电检查原六根线，打开本课empty.c、w25q64.c/.h及hard_spi.c/.h。查SPI1实例、Mode0、位宽、时钟和PB6片选配置；本课不使用内部回环。','能指出这次由SPI1产生时钟，Flash仍是同一块。'),
   ('一次片选读三个字节','等待SPI空闲后拉低CS，发0x9F，再发占位字节并同步取回三个ID字节，确认接收FIFO已经取空及总线不忙，再释放CS。','片选低期间可得到三字节实际ID；没有只读到发送回声。'),
   ('和软件SPI对照并排错','记录s01与c05实际ID。两次应对应同一器件；若不一致先查软件采样沿、硬件模式、CS持续时间及DI/DO方向，不能只改一个常量让程序显示成功。','两种实现读到一致ID；能解释由谁产生时钟。')],
  proof='以真实Flash ID与软件SPI结果一致为验收；记录硬件SPI时钟、片选和接收的实际现象。'),
 'c06':dict(project='spi_controller',family='spi',title='硬件SPI②：在W25Q64指定测试扇区写入并读回',
  subtitle='先读器件ID，再小范围进行写使能、擦除、页编程和掉电重读。',
  rows=W25_SPI+UART,resources=['SPI1 PB6/PB7/PB8/PB9硬件控制机','W25Q64 3.3V模块','限定测试扇区；写前读ID'],
  topics=[
   ('先认准测试区域','默认工程的 ENABLE_FLASH_WRITE_DEMO 为0，只读ID及测试区前4字节，不执行擦写。先在CCS查看gJedecId和gBefore；确认是Winbond 64 Mbit器件、0x007FF000所在最后4KiB扇区没有要保留的数据。扇区擦除会清除整个扇区。条件不符就停在只读阶段。','能在代码中找到开关、唯一测试扇区地址和本次读到的原内容。'),
   ('按器件顺序写入','确认数据可擦除后，手动把 ENABLE_FLASH_WRITE_DEMO 改为1，重新编译并下载。程序发送写使能，检查状态；擦除指定扇区，等待忙位清除并设置超时；页编程时遵守页边界；写完再次等待忙位清除。每条命令都用完整片选事务。','能讲出写使能→擦除→等待→页编程→等待的顺序，并指出当前开关值。'),
   ('逐字节比较并掉电复查','从相同地址读回测试数据，逐字节和预期比较。保存第一次结果，然后把写入宏改回0、重新编译下载，断电重启后在CCS查看gBefore或gAfter；若gFlashStep为0xE6，查看gAfter四字节与期望53 50 49 21逐个比较。','两次读回一致且与写入内容相符；有真实日志和测试条件。')],
  proof='只操作指定测试扇区，读回后关闭写入开关再掉电复查；记录真实结果。')
}
for lesson_id,spec in REAL_COMM.items():
    lesson_rows=[dict(x) for x in spec['rows']]
    for signal in lesson_rows:
        if lesson_id in {'i01','i02'} and signal['pin'] in {'PB2','PB3'}:
            signal['mode']='GPIO模拟开漏：只拉低或释放；I2C1外设关闭'
        elif lesson_id in {'c03','c04'} and signal['pin'] in {'PB2','PB3'}:
            signal['mode']='I2C1硬件开漏；不由CPU逐位翻GPIO'
        elif lesson_id=='s01' and signal['pin'] in {'PB7','PB8','PB9'}:
            signal['mode']='软件SPI GPIO'+('输入' if signal['pin']=='PB7' else '推挽输出')+'；SPI1外设关闭'
        elif lesson_id in {'c05','c06'} and signal['pin'] in {'PB7','PB8','PB9'}:
            signal['mode']='SPI1硬件'+('输入' if signal['pin']=='PB7' else '输出')+'；CPU不逐位翻GPIO'
    c=create(lesson_id,'通信 / 先看到数据',spec['title'],spec['subtitle'],spec['project'],lesson_rows,spec['family'],spec['topics'],spec['proof'],spec['resources'])
    c['revision']=3
    c['sourceCode']=(P/spec['project']/'empty.c').read_text(encoding='utf8')
    c['example']=None
    c['officialPins']=[]
    c['kit']='LP-MSPM0G3507一块、数据USB线、杜邦线、3.3V器件模块；I2C用GY-521，SPI用W25Q64。'
    c['preflight']=[point.replace('使用官方配置的工程','使用本课工程') for point in c['preflight']]
    c['preflight']+=['本课内容已更新；旧版完成记录须按真实模块重新验收。','先用实物读数验证，再记录“实物通过”；编译或动画结果只记录各自状态。']

for id,name,title,explain,result in [
 ('w01','wwdt_early','窗口看门狗②：约50ms过早喂狗','LOAD=49，在992.97Hz下约50.35ms，仍处在0～125ms闭窗。与健康版相比只改服务点，不同时改窗口或时钟。','首次约50ms服务即可能触发违规并复位；重复启动现象与健康版明显不同。'),
 ('w02','wwdt_late','窗口看门狗③：约700ms来不及喂狗','LOAD=694，在992.97Hz下约699.9ms；WWDT在500ms已超时。程序不能等到700ms再补救。','约500ms超时复位，定时器预定服务点尚未到达。')]:
    create(id,'系统 / 写出可解释的程序',title,'单独的完整故障注入工程；先健康运行，再对照闭窗和超时。',name,[],'wwdt',[
    ('先保留健康基线','先运行wwdt_healthy并保存不反复启动的记录，再打开当前独立目录。三工程的源代码与配置均在本地，不需要现场删掉一半程序。','健康版已证明供电、调试、基本程序可工作。'),
    ('只改变一个变量',explain,'能计算服务时间和违规边界，并在.h文件找到具体LOAD值。'),
    ('如何观察复位而不是猜','记录启动指示/复位原因寄存器和外部时序。反复停在main入口可作为线索，但调试器复位策略也可能重复加载。先按TRM读取实际复位来源，再退出调试复测。看门狗异常不是随意更改NONMAIN的理由。','有复位来源和时间的证据，而非只看到灯闪。')],result+'完成对照后用CCS下载已知健康固件恢复；不修改启动安全配置。',['WWDT0 500ms / 125ms闭窗','喂狗定时器LFCLK/33','故障注入后回到健康固件'])

# 其他已有硬件课增加完整工程入口，保留原有逐步教学内容。
ATTACH={'f07':'rgb_toggle','f08':'uart_echo','g01':'gpio_interrupt','g02':'timer_periodic','g03':'systick_ticks','g04':'pwm_scope','g05':'timer_capture','g06':'qei_hardware','a01':'adc_poll','a02':'adc_reference','a03':'adc_timer','a04':'dac_voltage','a05':'comparator','a06':'opa_buffer','d05':'flash_write'}
for c in courses:
    if c['id'] not in ATTACH:continue
    c['practice']=ATTACH[c['id']]
    if c['id']=='g04':
        c['pinPlan']=[row('PWM0','PA12','TIMG0_CCP0推挽外设输出','配置阶段低；启动后PWM','SLEEP期间继续PWM','约62.5Hz / 75%高电平','示波器CH1；本关不接TB6612','32MHz/256/2000，比较值500'),row('PWM1','PA13','TIMG0_CCP1推挽外设输出','配置阶段低；启动后PWM','SLEEP期间继续PWM','约62.5Hz / 50%高电平','示波器CH2','比较值1000；同一TIMG0周期')]
        c['animation']='pwm';c['resources']=['TIMG0双通道 / PA12 PA13','BUSCLK32MHz / prescale255 / period2000；62.5Hz','与小车20kHz工程分别编译，不能混用参数']
    elif c['id']=='f08':c['pinPlan']=UART;c['animation']='uart'
    else:
        plan=[]
        for x in c.get('officialPins',[]):
            pin=x['pin'];fn=x['function'];per=x['peripheral'];mode='见本工程生成配置';init='以初始化赋值为准';idle='随本例工作状态';active='依本例功能'
            if per=='VREF':
                mode='模拟参考专用；不配置数字推挽/上下拉';init='缓冲稳定后约2.5V' if pin=='PA23' else '模拟地0V';idle='连续模拟参考，无逻辑空闲位';active='不是普通GPIO高/低';fn+='；PA23保留C8到VREF−的默认去耦，C7默认未焊；PA21经R3默认接GND。不得外加电源或给模块供电。'
            elif any(y in fn.upper() for y in ['ADC','OPA','COMP','DAC']):mode='模拟功能 / 不配置数字推挽';init='模拟路径';idle='由输入/输出电压决定';active='在电源/参考允许范围内'
            elif pin in ['PA19','PA20'] or 'SWCLK' in fn or 'SWDIO' in fn:mode='调试专用 / 保留';init='由调试链路控制'
            elif 'Input' in fn or 'input' in fn:mode='数字输入';init='按生成配置的上下拉'
            elif 'Output' in fn or 'output' in fn:mode='输出；PA0/1为开漏，其余查IO类型';init='以setPins/clearPins为准'
            plan.append(row(per,pin,mode,init,idle,active,fn,'下方完整.h/.c给出精确宏；原始未用脚初始化也在审查表列出'))
        c['pinPlan']=plan;c['resources']=[c.get('example') or '本课工程','活动引脚之外还要核对unusedPinIndexes'];c['animation']={'f07':'gpio','g01':'irq','g02':'timer','g03':'timer','g05':'capture','g06':'encoder','a01':'adc','a02':'adc','a03':'adc'}.get(c['id'])

CAR_LESSONS=[
('认清六根线、三条电源路径','把MG310霍尔电机与绿色驱动板当作独立器件识别，先不接VM。',[
('用户实物与还缺的参数','已确认：TI LaunchPad、绿色多5V/GND扩展TB6612板、轮趣MG310霍尔版。尚未确认：模块型号/原理图、VCC是否固定5V、STBY是否硬拉高、MG310额定电压、供电线序、减速比和轮径。主线不套用GMR的500线参数，也不凭线色分配六根线。','在笔记中逐项填“已知/待厂家资料核对”。'),
('分开电机和编码器','六线电机常分为两根电机功率线和四根编码器线，但连接器顺序、线色、编码器供电范围和输出类型必须按这一批MG310的厂家资料。先标记M+/M−、ENC VCC/GND/A/B逻辑名；未知项保持断开，不把电机功率线接到MCU。','没有按颜色猜出5V、GND或AB。'),
('逻辑VCC与电机VM不是同一个电源','TB6612芯片VCC工作范围2.7～5.5V，VM工作范围2.5～13.5V。芯片手册的15V是绝对最大值，不能拿来给未知MG310选电池。多5V扩展口不证明VCC可任意改成3.3V。先断电核对走线和模块原理图。','画出LaunchPad 3.3V逻辑、TB6612逻辑VCC、电机VM和共地。'),
('3.3V能不能驱动5V逻辑','Toshiba VIH最小为0.7×VCC；若模块逻辑VCC=5V，则3.3V不保证被识别为高。模块允许独立3.3V VCC且核对无反供时可用3.3V逻辑；若VCC固定5V，则按实际器件官方手册选择适合推挽PWM/方向信号的电平转换。不要用一次能转就宣布电气达标。','控制接口的高低电平门限有文档依据。')],'只有USB与UART基线，无VM、无电机驱动。终端显示MG310 LAB stage=1并可回显字符。'),
('TB6612真值表：转动、短刹车、滑行、待机','先把每一行控制条件与输出状态对上，再写代码。',[
('待机最先记住','STBY=L时两通道输出均为高阻，与IN/PWM当前状态无关。芯片内部有弱下拉，但绿色模块可能另外拉高STBY；若无法独立拉低，就不能直接套本课故障停机设计。','能说明PB12低为什么要作为第一条输出初始化。'),
('PWM低不等于滑行','STBY=H、IN1/IN2相反时，PWM=H为驱动，PWM=L为Short brake。IN1=IN2=L、PWM=H才是Stop高阻；IN1=IN2=H为短刹车。不要把duty=0一概命名为coast。','能手填四种模式的IN1/IN2/PWM/STBY。'),
('把语义留在函数名里','motor_standby影响整片两路；motor_brake和motor_coast作用于指定轮。代码明确实现真值表；set_speed(0)采用coast语义，最后停机/异常采用全局standby。正反转切换先停、确认停稳，再发下一次方向。','可以从API名字预测实际电桥模式。','motor_coast')],'本关不接VM、不驱动电机。逐行对照Toshiba第4页真值表和motor.c的三种停机函数。'),
('冻结资源：这辆车只认这一张引脚表','从现在起每一根线、定时器和中断都有唯一用途。',[
('先锁定PWM与方向','PA12/TIMG0_CCP0为PWMA、PA13/TIMG0_CCP1为PWMB，共享20kHz周期。PB6/7为AIN1/2，PB8/9为BIN1/2，PB12为STBY。此车工程不初始化SPI1和MCAN，不能把它们的初始化文件再拷进来。','两路PWM占同一个TIMG0，不与其他周期计时共用。'),
('双轮不是两套硬件QEI','MSPM0G3507只有TIMG8提供本路线需要的硬件QEI能力，不能虚构两套独立QEI。主线用PB14/15、PB16/17的GPIO双边沿中断解码；后续可把单轮改成硬件QEI作对照，但需重新审查引脚和资源。','不把TIMG0 PWM和TIMG8 QEI误认为随便互换。'),
('日志和控制节拍也留位置','UART0 PA10/11保留XDS110串口，PA19/20保留SWD，TIMG6做10ms内部节拍，SysTick只读计时不发IRQ。GPIOB两轮共享GROUP1_IRQHandler；ISR只计数，不打印。','能从资源表找到所有IRQ，且没有同名中断处理函数重定义。')],'把本课资源表保存为接线基线；逐条标明已停用的SPI/CAN和所有剩余模块。'),
('先GPIO、后VM：用仪表确认安全初值','电机电源仍断开，先证明STBY和方向脚按预期输出。',[
('打开第4关完整工程','car04/empty.c只选CAR_STAGE=4，公共car_app.c控制阶段行为。board_init后先motor_init，PB12低，再配置四个方向和两个PWM脚低。这里尚未启用TIMG0 PWM外设。','编译car04，确认不是错加载car06或car16。','motor_init'),
('按顺序量七根控制线','仅USB供电，先量PB12，再量PB6/7/8/9、PA12/13。相对于LaunchPad GND都应接近0V。模块逻辑侧连接前先确认其不会从固定5V口反向驱动这些线；VM仍不连接。','记录七个实测初值，STBY没有被扩展板拉高。'),
('输出初值为什么先于DOE','公共gpio_output先禁输出、预装DOUT、选PINCM、最后开DOE。MCU复位到main之前的引脚状态仍取决于板上外部电路，所以不能只用软件初始化承诺上电绝无驱动；模块STBY外部确定低的条件必须核对。','能区分复位阶段与main初始化后的保证范围。','gpio_output')],'VM断开；七根控制线全低，串口有stage=4提示。不能以电机没转替代电平测量。'),
('双PWM示波器验收：20kHz、25%与50%','不通电机电源，分别看两通道和边界切换。',[
('从时钟算到计数值','32MHz BUSCLK，不分频、prescale=0，period=1600，20kHz周期50us。TI PWM初始化将LOAD设为period−1=1599。边沿对齐向下计数，LOAD事件置高、向下比较事件置低，因此比较值与高电平时长反向对应。','能手算20kHz和25%≈12.5us。','pwm_init'),
('先看两个固定占空比','第5关设PWMA=250‰、PWMB=500‰，STBY一直低。测PA12和PA13，周期应一致，占空比分别约25%和50%，存在一个计数级别量化。不要只用万用表的平均电压判断PWM频率。','保存两路同屏波形并标出周期/高电平时长。','pwm_write'),
('0%与100%单独处理','本实现用GPIO强制低/高处理端点，避免比较值边界出现窄脉冲。恢复定时器复用可能有一个过渡周期，初始化和模式切换在STBY低时进行，enable前等超过一个PWM周期。ZERO事件更新用于运行时改变占空比。','理解端点和复用切换，先确认波形再接VM。','pwm_force_gpio')],'只量波形，不接VM。PA12约20kHz/25%、PA13约20kHz/50%，PB12保持0V。'),
('单电机架空：低占空比、方向和三种停机','先完成模块供电与电机额定条件核对，再允许第一只轮子动。',[
('满足前置条件才改确认值','car_config.h的CAR_HARDWARE_CONFIRMED默认0，编译后只待机。根据真实模块/电机厂家资料确认VCC、VM、功率与编码器线序；先使用限流供电、架空，仅接A通道电机。确认后改1并重新编译，不能把验证目录里的测试参数固件下载上板。','所有确认项有依据；默认固件不会自行启动。'),
('第一次启动只按一次S2','上电不自跑；先释放S2再按下，左轮以150‰命令短时运转。运行最多2s，1s没有新的g保持指令便停机。终端发送s立即进入全局待机。未知额定电压没有确认前不要进入这一步。','启动、超时、s停机三种行为均可复现。'),
('反转需要停稳再选方向','先s，确认轮子停稳。第6/7关在未运行时发v改变下次方向，然后释放再按S2。b为短刹车，o为高阻滑行，s为两路待机。记录实际机械方向，再统一MOTOR_SIGN，不能同时换电机两线又改符号。','能够口述真值表并用三种停机方式核对差异。','motor_set')],'轮子架空，单次短时。验收先前进→s停机→停稳→反向，再分别核对短刹、滑行和待机；异常或发热立即回到待机排查。'),
('封装TB6612驱动：两轮独立、停机共用','从寄存器到明确的.c/.h接口，仍能追到每条线。',[
('接口与资源分开','car.h声明接口，motor.c封装方向和PWM，car_config.h集中硬件和符号参数。wheel=0左轮、1右轮。每次命令先限幅至PWM_LIMIT，默认300‰；错误wheel直接返回。','可以只看头文件调用驱动，也可以打开实现逐行解释。','motor_set'),
('单轮验证后再开双轮','先未运行时发l，只选择左轮；S2启动、s停机。再发r只选右轮。两只物理镜像安装可能需要相反电机符号，但最终正命令都应让车辆向前。测试阶段不用同步换编码器AB。','左右轮与软件编号一致，未选中轮处于coast。'),
('共享STBY的影响要写清','TB6612的STBY影响两路，因此一轮切换方向而拉低STBY会暂时关闭另一轮。控制器正常前进速度环不请求反转；换向测试先让整车停稳。函数内的1ms间隔不是“电机已停稳”的证明。','知道这是一个双通道共用待机的驱动，不伪装两颗独立芯片。','motor_standby')],'保存左右轮各自的正方向、三种停止状态和对应引脚电平。更换任何接线后重做这张记录。'),
('一只霍尔编码器：先用手转，看AB相','VM断开，只给已核对的编码器电源和3.3V兼容信号。',[
('先验证电气接口','MG310霍尔版的具体供电范围和输出电路尚未知。若为5V推挽，普通PB14/15不可直连，先按厂家器件手册完成电平转换；若为开集输出，确认可将信号上拉到3.3V。不能从“编码器供电5V”推出信号一定安全。','在接MCU前量到与其门限匹配的高低电平。'),
('两位编码，不是两个独立脉冲','手动慢转左输出轮。一个方向AB依次00→01→11→10→00，反向顺序相反。每个合法变化只改一位；若看见00直接跳11，多半是漏边沿、噪声或采样太慢，不能猜方向。','能用示波器或逻辑分析仪读出相位先后。'),
('先采初态再开中断','encoder_init开启PB14/15输入和双边沿，先采DIN初始AB，再清pending、开IMASK/NVIC，避免把初始位置当作一次运动。UART每100ms报告累计raw值、非法跳变和运行状态，此关STBY始终低。','来回手转计数方向相反，静止不持续跳变。','encoder_init')],'VM断开；左轮手转时累计计数变化，反转回原位置净值接近0；静止时不持续增加invalid。'),
('四倍频查表：16格状态转移，不猜非法方向','自己填出查表，再逐句读GROUP1_IRQHandler。',[
('把表的索引算明白','oldAB<<2 | newAB把2位旧状态和2位新状态拼成0～15索引。00→01填+1，01→11填+1；倒过来填−1；相同填0；相差两位填0且invalid++。一次完整电气周期累加±4，所以叫四倍频。','能独立写出16格表，并验证完整正反向循环。'),
('中断里的工作必须短','先读取GROUP1组来源并确认GPIOB，再读本工程GPIOB pending，清这些位，一次DIN快照同时拿AB，再查表更新raw和invalid。禁止串口打印、浮点PI或长延时。GPIO边沿会在忙时合并；中断解码并非无限速计数器。','能说明分组中断与单个端口事件的区别，并解释高速时为什么可能丢计数。','GROUP1_IRQHandler'),
('计数溢出也要有定义','raw用uint32_t按模2^32累加，避免有符号溢出未定义。相邻10ms快照的无符号差再按目标编译器int32_t解释，只在周期差小于2^31时有效。两轮和非法计数一并在短临界区取快照。','解释volatile、临界区和模减法各解决什么问题。','encoder_snapshot')],'用四状态模型验证±4、重复状态0、非法跳变不计方向；再用慢速手转保存实际波形与计数。'),
('第二编码器与符号统一：两轮向前都计正','加右轮后，先保持VM断开，逐轮标定符号。',[
('右AB单独接到PB16/17','右A→PB16，右B→PB17，电平转换后再接。GPIOB高半区POLARITY31_16中每脚占2位，不能把低半区移位位置照搬。所有四脚共享GROUP1，但只有本项目启用的位被处理。','右轮转动不增加左轮计数。'),
('把车辆向前当统一正方向','用手把左轮沿车辆前进的实际滚动方向转动，记计数符号；再做右轮。必要时只改ENCODER_SIGN_LEFT/RIGHT，重新编译。电机方向和编码器方向独立验收，不能为了让闭环“看起来正”一起乱改。','两个轮子向前滚动时delta都为正。'),
('先断电重启验证初态','不同停车位置AB初态不同，重启后仍应从当前状态开始统计，不多算第一步。不动时两轮delta应为0附近，invalid不持续增长。噪声先解决地线、边沿与布线，不先靠滤波掩盖。','重启、左右独立、正反转三组记录齐全。')],'两轮单独手转，确认互不串计；同向前滚均正，反向均负。然后才可设置ENCODER_DIRECTION_CONFIRMED=1。'),
('标定每圈计数、轮径：不靠猜减速比','霍尔版参数未知也可以先测出控制真正需要的量。',[
('手转输出轮10整圈','VM断开，给轮胎贴标记。记录开始raw，沿同一方向慢转输出轮10整圈，记录结束raw；CPR=绝对计数差/10。这里测的是减速箱输出轮整圈，不是电机转子圈。重复正向和反向，比较一致性。','左右CPR各有至少两次重复测量。'),
('厂家PPR与实测CPR如何对上','若厂家明确PPR按电机轴单相周期定义，则输出轮CPR=PPR×4×减速比；如果厂家已给四倍频计数，就不能再乘4。当前没有对应版本官方参数，故不填13线、20倍等网络常见值，优先采用上述实测CPR。','不会把PPR、四倍频和减速比重复计算。'),
('量有效轮径并写进配置','装好轮胎、带实际负载，直线滚10圈量距离L，D=L/(10π)。分别填左右COUNTS_PER_WHEEL_REV与WHEEL_DIAMETER_MM；不要只填一个平均数。四个值默认0，闭环阶段检查>0才允许启动。','car_config.h只有真实测量值，无随意凑的占位参数。')],'保存“方向、圈数、起止计数、CPR、滚动距离、有效轮径、重复误差”表。改配置后重新编译car11与下一关。'),
('10ms测速与100ms日志：控制不能等串口','第一次把时间、编码器和短时开环放到同一个程序里。',[
('固定采样周期从哪里来','TIMG6用32MHz BUSCLK、prescale=31，计时频率1MHz；LOAD=9999，10000个计数约10ms。ISR只control_ticks++，主循环处理一次快照。若运行中发现跨过多个tick则停机，而不是默默假装还是10ms。','能在代码里找到真实装载值和失约判断。','tick_10ms_init'),
('差分计数换速度','delta=本次raw−上次raw；rev/s=delta/(CPR×0.01)，rpm=delta×6000/CPR；mm/s=delta×πD/(CPR×0.01)。日志每100ms输出最近一个10ms样本，不是自动把10个样本平均；需要均值时明确累加再除。','能拿一帧delta手算左右速度。'),
('为什么不用printf堵住主循环','9600bps发40字节约42ms，超过10ms周期。本项目logger.c先把完整CSV放入256字节队列，主循环每次最多送一个字节到UART FIFO；满则丢整帧。ISR不打印，控制更新不等待整行发完。','程序记录周期失约，且正常日志不会导致它。','log_frame')],'VM核对完成后才做短时开环；先架空观察CSV六列：左delta、右delta、累计invalid、状态、左输出千分比、右输出千分比。状态0待机、1运行、−1故障；s普通停机，g保持通信；故障状态−1时先停止、发送c清故障，再松开并按S2重启；普通s停机未锁故障时可松开再按S2。'),
('单轮P控制：先让误差方向正确','从目标线速度计算目标计数，只先调比例环节。',[
('先把单位统一成每10ms计数','target=目标mm/s×0.01×CPR/(πD)，measured=delta。KP单位为“千分比输出/每周期计数误差”。不能把以rpm为输入的旧增益直接搬来。默认TARGET_SPEED_MM_S=20只是低速起步目标，不保证适合所有实际电机。','手算目标计数、当前误差和初始P输出。'),
('闭环先验证符号','car13调用pi_update但integral=false。若给正命令计数变负，误差会越变越大，应立即s停机，返回符号关修正；不能通过加大KP处理。先只接/测试一个轮；需要l/r开环核对时回到car06/07并加载对应工程。car13只执行单轮P控制，不响应l/r；核对后重新加载car13再继续。','正误差让输出增加，增速后误差减小。','pi_update'),
('限幅和爬坡都要看得见','输出限制0～PWM_LIMIT，默认30%；每10ms最多改变PWM_SLEW=10‰。本前进速度环不自动反转，目标≤0清积分与历史输出。先小KP，记录起转、稳态偏差和振荡，再按一项参数一组记录调整。','不会把静摩擦起不来直接归结为代码坏。')],'完成CPR/轮径和符号确认后重新编译；架空低速单轮调P，保存目标/实测/占空比记录。只有方向和周期正常才进入PI。'),
('双轮PI：积分、限幅、抗饱和和爬坡','自己写积分更新条件，再把两套状态分别给左右轮。',[
('积分为什么乘采样时间','I_next=I+KI×0.01×error，P=KP×error。KI按秒定义，采样周期改变时积分增量也必须改变。左右轮各有一份PIState，不能共用一个integral或previous。','能指出左右状态并分别复位。','pi_update'),
('饱和时不要继续越积越多','输出已顶上限且误差还要求加速，暂停积分增长；输出在下限且误差继续要求减速也不累积。积分本身再限幅。停车/故障/重新启动清积分，避免上一趟的残留命令让下一趟突然冲出。','能说明解除负载后为什么不该长时间冲过目标。'),
('先P后I，一次只动一个参数','把KI先设0确认P行为，再逐步加I消除稳态误差。不要用长时间堵转测试抗饱和，TB6612并没有本项目可读的电流传感反馈。先架空短时、记录两轮稳定性，再低速落地。','有各参数组的真实CSV与现象，不以“感觉快”调参。')],'两轮同时低速运行，目标线速度相同，计数目标按各自CPR和轮径分别换算；记录稳态误差、输出饱和和启停。'),
('编码器走直线：速度内环＋累计距离差外环','把左右“走了多少毫米”拉近，不把等PWM当作直线。',[
('先把累计量换成毫米','每周期dS=delta×πD/CPR，分别累计sL、sR。左右编码器CPR或轮径不同，不能直接相减raw计数。开始新一趟时清累计距离；停车时不继续带着旧的距离差启动。','左右各走一段相同实测距离时，估算毫米值接近。'),
('外环改目标，内环追速度','e_distance=sL−sR。左边走多则降低左目标、提高右目标；修正先按mm/周期计算，再分别换算成左右目标计数。限制在基准目标的20%以内，防止测量噪声把一边目标翻负。','能解释修正符号，并在仿真动画中改变左右差观察目标变化。'),
('直线验收用地面标线','先1小段、低速、短时，量实际终点横向偏差和两轮累计距离，再重复多次。轮胎打滑、装配角度、地面和轮径误差都会影响航向；仅编码器闭环不能保证绝对方向，后续需要航向传感器时再扩展。','报告重复试验、横向偏差和距离误差，而非只截一帧速度。')],'先架空确认修正方向，再在平坦场地低速短距离测试。保留手动s停机；记录真实距离、累计距离、终点偏差和重复一致性。'),
('完整工程验收：故障停机、复位与重新开始','把每条故障路径做一遍，留下可复现的项目档案。',[
('上电、复位和急停都从待机开始','默认不自跑；必须先释放S2再按下。s无条件全局standby；控制失约、累计非法跃迁过多、边沿率超预算、运行超过2s或通信保持超过1s均停止并锁存故障。c只在停止时清状态，排查接线后再重新按S2。','不因按住S2、复位或旧命令自动恢复转动。'),
('逐项验证软件能发现的异常','低速架空先发s，再故意不给g让通信超时；验证单次运行时间限制。周期失约和非法跃迁建议先在代码模型/受控仿真中验证，再在无VM状态做输入注入。不要靠让电机长时间堵转制造故障。','每项测试都有触发条件、状态码、STBY实测低和恢复步骤。'),
('承认这份工程的检测范围','没有电流、电压、温度采样硬件，本工程不能检测全部堵转、欠压或短路；TB6612内部保护不等于完整系统保护。第16关已增加“输出≥100‰且连续500ms无边沿”的异常停机；低速/低CPR下可能误触发，必须与实际最低速度核对。它不区分断线和卡住，也不覆盖全部电气故障。','项目报告明确已有检测与硬件待补能力。'),
('把完整项目交给下一次的自己','最终包保存main、car_config、motor、encoder、controller、logger、board、startup、链接文件、官方来源和编译结果。把实际模块型号、MG310霍尔供电/线序、CPR、轮径、符号与实测日志补进项目README。所有参数修改后重新编译，不能只改网页草稿就认为芯片已更新。','下一次只看项目目录与记录，也能重新接线、编译和验收。')],'完整走通“断电核对→默认待机→S2短时启动→s/超时停机→c清故障→重新释放按S2”。最终仍以实车测量为准。')]

for stage,(title,subtitle,topics,proof) in enumerate(CAR_LESSONS,1):
    rows=UART if stage<4 else CAR[:7]+[row('启动按键','PB21','数字输入 / 内部上拉','高','释放高','按下低','板载S2','上电先释放，随后按下才接受新启动')]+(CAR[7:9] if 8<=stage<10 else CAR[7:11] if stage>=10 else [])+UART
    c=create(f'car{stage:02}','小车 / TB6612与MG310霍尔编码器',f'小车 {stage:02} / '+title,subtitle,f'car{stage:02}',rows,'encoder' if 8<=stage<=12 else 'pi' if stage>=13 else 'pwm',topics,proof,['TIMG0双PWM / PA12 PA13（第5关起）','TIMG6内部10ms / 无外部脚','GROUP1 GPIOB编码器IRQ（第8/10关逐步开启）','UART0日志 / PA10 PA11；SWD PA19 PA20保留','停用SPI1、MCAN和其他占用这些脚的外设'],source='tb6612' if stage<8 else 'trm',visual='/assets/tb6612-p4.png' if stage==2 else None)
    if stage<5:c['animation']=None
    for step in c['steps']:
        if step['source']=='tb6612' and stage==1:step['page']=5 if step['key']=='v2-part4' else 3
        if step['key'].startswith('v2-part') and stage in [3,4,5]:
            step['source']='board' if stage==3 else 'trm';step['page']=20 if stage==3 else 663 if stage==4 else 2103
    c['reservedPinPlan']=CAR;c['preflight']+=['本实物为MG310霍尔版；不使用GMR线数。编码器供电/输出类型、额定电机电压和模块VCC接法未知时，不接未知电源，也不把CAR_HARDWARE_CONFIRMED改1。','VM从符合电机额定条件和TB6612工作/热条件的独立电源来；不能由LaunchPad 3.3V小电源带电机。TB6612峰值3.2A只允许数据表规定的短脉冲，不是持续电流。','本阶段接线只用当前表内信号；完整预留表用于查冲突，不能因此把下一阶段电机电源提前接上。']
    c['additionalSources']=[dict(id='trm',page=2103),dict(id='tb6612',page=4)]
    if stage>=13:
        c['additionalSources']+=[dict(id='motor-control',page=9),dict(id='pi-guide',page=1),dict(id='pi-guide-2',page=1)]
        for step in c['steps']:
            if step['key'].startswith('v2-part'):step['source']='motor-control';step['page']=9
        c['subtitle']+=' 参考TI闭环原理；C1104文档的引脚、功率级和电流环不照搬到本车。'
    c['quiz']=dict(q='MG310霍尔版减速比未知，应该怎样得到每圈计数？',options=['套用GMR的500线','保持VM断开，手转输出轮10整圈，用实测计数差除以10并重复核对','凭线色估算'],answer=1,explain='以输出轮为标定对象，得到控制需要的真实CPR；供电与线序仍需厂家依据，不能靠计数标定替代。')

# 从生成的官方配置抽取实际GPIO方向/初值，避免“只给一个函数名”。
def inspect_config(project):
    p=projects[project];files=p['files'];cfg=next((f['code'] for f in files if f['name'].endswith('ti_msp_dl_config.c')),'');header=next((f['code'] for f in files if f['name'].endswith('ti_msp_dl_config.h')),'')
    defines=dict(re.findall(r'^#define\s+(\w+)\s+([^\n]+)',header,re.M));bycm={int(x['pincm']):x['name'] for x in pins if str(x.get('pincm','')).isdigit()}
    def expand(s):
        for _ in range(6):
            new=re.sub(r'\b[A-Z][A-Z0-9_]+\b',lambda m:defines.get(m[0],m[0]),s)
            if new==s:break
            s=new
        return s
    modes={};levels={}
    for m in re.finditer(r'DL_GPIO_(init\w+)\s*\(([^;]+?)\);',cfg,re.S):
        func=m[1];args=expand(m[2]);cm=re.search(r'IOMUX_PINCM(\d+)',args)
        if not cm:continue
        pin=bycm.get(int(cm[1]));
        if not pin:continue
        mode='数字输入' if 'Input' in func else '推挽输出' if 'Output' in func else '模拟通路 / 数字输出关闭'
        if pin in ['PA0','PA1'] and 'Output' in func:mode='开漏输出（器件固有ODIO），高电平需上拉'
        if 'PULL_UP' in args:mode+=' / 内部上拉'
        if 'PULL_DOWN' in args:mode+=' / 内部下拉'
        modes[pin]=mode
    for m in re.finditer(r'DL_GPIO_(setPins|clearPins)\s*\(([^,]+),([^;]+)\);',cfg,re.S):
        port=expand(m[2]);mask=expand(m[3]);bank='A' if 'GPIOA' in port else 'B' if 'GPIOB' in port else None
        if bank:
            for bit in re.findall(r'DL_GPIO_PIN_(\d+)\b',mask):levels['P'+bank+bit]='高' if m[1]=='setPins' else '低'
    unused=[];m=re.search(r'unusedPinIndexes\[\]\s*=\s*\{([^}]+)\}',cfg,re.S)
    if m:unused=[bycm[int(n)] for n in re.findall(r'IOMUX_PINCM(\d+)',m[1]) if int(n) in bycm]
    return dict(modes=modes,levels=levels,unused=unused)
for p in projects.values():p['audit']=inspect_config(p['id'])

for c in courses:
    project=c.get('practice')
    if project:
        p=projects[project];audit=p['audit']
        if c['id'] in ATTACH and c['id'] not in ['f08','g04']:
            for line in c.get('pinPlan',[]):
                pin=line['pin']
                if pin in audit['modes']:line['mode']=audit['modes'][pin]
                if pin in audit['levels']:
                    line['initial']=audit['levels'][pin]
                    if 'LED' in (line['signal']+' '+line['to']).upper():
                        polarity='高有效' if pin in {'PB22','PB26','PB27'} else '低有效' if pin=='PA0' else '极性按板卡电路核对'
                        line['idle']='取决于灯程序；'+polarity+'，初始化'+audit['levels'][pin]
        c.setdefault('pinPlan',[]);c.setdefault('resources',[]);c.setdefault('preflight',COMMON_AUDIT.copy())
        c['wiringVisual']=svg_wiring(c['id'],c['pinPlan'])
        c['codeGuide']=['先看文件标签上的来源：本课手敲、自动生成、图形配置或阅读参考。','先手敲本课 main 或驱动；到 .syscfg 核对引脚和外设名称，生成的 ti_msp_dl_config.c/.h 只阅读。','按本步解释手敲关键函数；右侧草稿只用于本课手敲文件，并按文件独立保存。','草稿下载后替换本地对应 C/H 文件，再双击编译入口；改 .syscfg 须先用 CCS/SysConfig 重新生成。']
    else:
        c['pinPlan']=[]
        for pin in c.get('pins',[]):
            if pin in pin_by and pin.startswith('P'):
                p=pin_by[pin];c['pinPlan'].append(row('本课核对',pin,p['type'],'阅读课不驱动该脚','按实际电路','以本课正文为准','官方引脚档案','先看专属限制，再接实物'))

# 已有课程也采用本地完整工程的操作顺序，避免旧版泛化步骤遮住可执行入口。
ATTACH_TEACH={
 'f07':'main里先SYSCFG_DL_init，再进入循环翻转RGB三个位。对照GPIO初始化中的setPins/clearPins确认初值，不能把“写1”直接等同“亮”。原装板 RGB 跳帽出厂已接通，本课不用改；先只改一个延时，记录亮灭周期如何变化。IO电平和LED极性是两件事。',
 'f08':'本教程的uart_echo工程使用公共board.c轮询UART0，普通字符回显；问号命令读取板载S2/PB21并回KEY与COUNT。关闭终端本地回显，核对9600 8N1。',
 'g01':'先给输入定义确定电平，再配置边沿、清历史状态、打开外设中断、打开NVIC。GROUP1是共享向量，核对来源后才处理本端口的标志。按键抖动可能造成多个边沿；中断次数不等于按下次数。不要在ISR里延时或打印，再用一次短接/松开与真实按键对照。',
 'g02':'main先初始化、开NVIC、启用Sleep-on-exit，然后启动定时器并WFI。ZERO事件进入TIMER_0_INST_IRQHandler，才翻转LED与测试脚。一次翻转只是半个方波周期；先从配置.c中的时钟、分频、LOAD推导中断周期，再测测试脚的完整周期。暂停调试会改变观察条件。',
 'g03':'SysTick是24位内核递减计数器，不是TIMG外设。逐句找到LOAD、VAL、CTRL中时钟源/使能/中断使能以及SysTick_Handler。计数N拍装载N−1；LOAD不能超过0xFFFFFF。全局变量在中断和主循环间共享时用volatile，但复合读改写仍需考虑原子性。不要把这里的SysTick IRQ实现与小车只读计时实现同时链接。',
 'g04':'这个工程是TI的SLEEP期间PWM示例：32MHz/(255+1)/2000=62.5Hz，周期16ms。CC0比较值500对应约75%高电平，CC1比较值1000对应约50%。main进入睡眠不等于定时器停止。先测PA12、PA13两路周期一致，再单独改变一个比较值；它与小车20kHz工程是两套配置。',
 'g05':'按顶部表把本板PWM输出接到捕获输入，不能把两路输出互连。main同步启动PWM与捕获定时器。第一次CC1只建立同步，后续CC1才保存gCaptureCnt；CC0提供高电平时段。查看pwmPeriod和pwmDuty，结合源码中的gLoadValue差值公式逐项验算。ZERO超时会把gSynced清除，表示脉冲范围或接线还需排查。__BKPT(0)是官方有意暂停，不是程序崩溃。',
 'g06':'本工程只启用一套TIMG8硬件QEI。A/B先接已核对电平的正交源，手动正反转；方向变化触发QEI_0_INST_IRQHandler，读取DL_TimerG_getQEIDirection后改变板载LED。先验证相序与方向，再观察计数寄存器；不能凭LED亮灭推断每圈脉冲数。双轮主线另用四个GPIO解码，不能把这套硬件复制成第二个TIMG8。',
 'a01':'adc_poll目录名不代表纯轮询：这份官方程序是软件触发转换、ADC结果中断置gCheckADC、主循环用WFE等待。逐句跟startConversion→MEM0结果中断→getMemResult→重新enableConversions。Watch查看gAdcResult，超过0x7FF时板载LED按低有效逻辑控制。输入从GND、参考范围内中间电压逐档改变，绝不把5V直接接ADC。',
 'a02':'本工程先等待DL_VREF_getStatus报告READY，再进行单次ADC转换；实际内部参考为2.5V。0x7FF附近对应约半参考电压，约1.25V，仅为名义值。adcResult是main局部变量，必要时在赋值之后断点查看，不能把优化后不可见误判为未转换。PA21默认接地、PA23保留C8去耦，参考输出不用于给外部模块供电。',
 'a03':'TIMER_0启动后由硬件事件触发ADC序列。程序只在MEM3结果就绪时置gCheckADC，然后依次把MEM0～MEM3读到gADCResult[0..3]并执行__BKPT(0)。这四项是配置定义的序列项，不能自行认定为四个物理输入。先在配置.c核对各MEM通道和触发路由；基线是采完一组后暂停查看，不是无限串口采样器。',
 'a04':'本例用2500mV参考、目标1000mV，代码按(1000×4095)/2500得到1638，再output12并enable DAC。万用表量顶部表的DAC输出脚对GND；先比较名义1.000V与实测，再只改目标电压。DAC输出能力、负载与参考误差都影响结果，不能拿它当电源或直接带电机。',
 'a05':'本地实际配置channelEnable=POS、posChannel=0，外部PA26接正端；terminalSelect=NEG把内部VREF DAC接负端。旧README有IN0−文字，不能据此把输入接错；以当前配置和TI器件映射交叉核对。main按1000×255/2500写8位阈值码，约1V；并有20mV迟滞。让受控输入缓慢跨过阈值两侧，观察OUTPUT_EDGE/EDGE_INV中断与低有效LED，不把迟滞造成的两个切换点当ADC误差。',
 'a06':'main只有初始化和WFI，实际缓冲器通路在SYSCFG_DL_OPA_init等配置中。先核对正端输入、负端反馈与输出三条路径，并按顶部表设置J15选择；J3.29不是PA16/PA18无条件短接。用电源范围内的低阻可调输入，量Vin与Vout；先空载再改变一个已知负载，检查跟随误差。轨到轨不代表任意输入或任意负载都能无误差贴近电源轨。',
 'd05':'先打开application.ld：应用限于0x0000～0x0FFF，官方实验写入0x1000的区域不放应用代码。逐句查看Flash解锁、擦除、编程、完成/失败状态与读回比较；扇区擦除不是只清一个变量。断电前先确认本次操作地址与链接图一致，只对保留实验区操作。不要修改NONMAIN或把用户数据区与代码区重叠。'
}
for c in courses:
    if c['id'] not in ATTACH:continue
    name=c['practice'];c['revision']=2
    for s in c['steps']:
        if not s['key'].startswith('v2-'):s['key']='v2-'+s['key']
    c['steps'][1]['title']='打开本地完整工程并编译'
    c['steps'][2]['title']='按顶部引脚表核对实物'
    c['steps'][1]['body']=f'当前完整工程：手敲工程/{name}。保留整个教程目录，双击本工程“编译本工程.cmd”；看到PASS后检查build/{name}.elf、.bin和.map。这一步不烧录芯片。\n在CCS选择MSPM0G3507/XDS110，连接目标后用Load Program加载本课ELF，再Resume。原始SDK导入方法仍保留在下方官方快照；若走那条方法才需要完整SDK与对应TI编译环境，不能把GNU工程当TI Arm Clang工程直接导入。'
    c['steps'][2]['body']='先断开USB和外部电源，再逐项对照顶部引脚表：\n'+'\n'.join(f"{x['signal']}：{x['pin']} / {x['header']} → {x['to']}；{x['mode']}；初值{x['initial']}。{x['extra']}" for x in c['pinPlan'])+'\n还要展开“未用引脚”列表：它们也可能输出低。只连接本实验器件，保留SWD，确认参考地与电平后再上电。'
    c['steps'][4]['body']=f'使用本课build/{name}.elf建立基线；在CCS连接、Load Program后Resume。下面“应看到”是实际验收项，网页动画不算实测。仅在读取稳定变量的位置暂停；测波形、脉冲和中断频率时去掉断点。\n'+c['steps'][4]['expected']
    c['steps'][5]['body']='按下方完整代码逐句执行这条数据路径：\n'+ATTACH_TEACH[c['id']]+'\n本课手敲主程序；到 .syscfg 查看配置输入，再到生成的 ti_msp_dl_config.c/.h 核对结果，不逐行手敲生成文件。外设 API 的原始实现可由工作台底部 TI DriverLib 链接离线打开。'
    c['steps'][5]['code']=snippet(name,'main')
    c['codeGuide'][0]='先读本步具体观察点，再打开main；不要跳过初始化与中断处理。'

# UART 主线压成两节：u02先看底层发送，f08再做真实回显和按键查询。
# 旧ID与步骤键不动；修改过内容的旧完成记录需按新实物结果复核。
for uart_id in ['u02','c01']:
    uart_course=next(c for c in courses if c['id']==uart_id)
    uart_course['revision']=3
    uart_course['sourceCode']=(P/'uart_register'/'empty.c').read_text(encoding='utf8')
    uart_course['example']=None
    uart_course['officialPins']=[]
    uart_course['kit']='LP-MSPM0G3507一块、数据USB线、电脑串口终端；板载XDS110已经接到UART0。'
    uart_course['codeGuide']=['先看empty.c：board_init之后调用UART0_BasicInit；主循环只发送0x55，每次间隔500ms。',
                              '再看uart0_basic.h和uart0_basic.c：按时钟、引脚、分频、帧格式、使能、查TXFF、写TXDATA的顺序手敲。',
                              '本工程没有UART中断服务函数；RXFE/RXDATA留给下一节应用课真正使用。',
                              '草稿替换同名源文件后重新编译和加载ELF；网页草稿不会自动改写板上程序。']
    uart_course['criteria']=['已用板载XDS110真实COM口、9600 8N1观察到不输入时周期输出U',
                             '已在empty.c和uart0_basic.c指出初始化、TXFF检查与TXDATA写入',
                             '已区分编译成功、gSentCount增加与串口终端实际收到U']
    uart_course['quiz']=dict(q='u02终端每半秒出现U，说明哪条路径已经被实机验证？',
                             options=['电脑键盘输入经本地回显显示','板上UART0按8N1发送0x55，经XDS110到电脑','网页动画能显示U就算板子发出了U'],
                             answer=1,explain='本课不读取电脑字节；真实U来自板子周期发送，仍需正确COM口与终端设置。')

uart_advanced=next(c for c in courses if c['id']=='c01')
uart_advanced['subtitle']='选修状态观察：沿用u02工程，分清发送FIFO满、FIFO空和线路仍在发送。'
uart_advanced['criteria']=['已沿用u02的真实COM口观察到周期U',
                           '已结合UART0_BasicSend说明TXFF满时为什么不能写TXDATA',
                           '已说明TXFE=1时BUSY仍可能为1，不能据此宣称停止位已发完']
uart_advanced['quiz']=dict(q='TXFE已经为1，能断言当前字符的停止位也发完了吗？',
                            options=['能，FIFO空就代表整帧结束','不能，字符可能仍在内部串行发送电路中','只能看gSentCount判断'],
                            answer=1,explain='TXFE只描述发送排队区；线路上是否仍活动要结合BUSY与实际波形。')

uart_app=next(c for c in courses if c['id']=='f08')
uart_app.update(title='UART必学② / 应用：回显字符并查询按键数据',
                subtitle='沿用同一块板和9600 8N1；先真实回显，再让问号命令返回会随S2变化的数据。',
                revision=3,example=None,officialPins=[],sourceFile=None,
                readme=(P/'uart_echo'/'README.md').read_text(encoding='utf8'),animation='uart',
                sourceCode=(P/'uart_echo'/'empty.c').read_text(encoding='utf8'),
                kit='LP-MSPM0G3507一块、数据USB线、电脑串口终端；按键S2在板上，无需另买模块。')
uart_app['pinPlan']=UART+[row('板载S2','PB21','GPIO数字输入 / 内部上拉','释放为高','高=松开','按下接地为低','LaunchPad板载S2；不用外接线','在收到?时采样，先按稳再查询')]
uart_app['pins']=list(dict.fromkeys([x['pin'] for x in uart_app['pinPlan']]+['PA19','PA20']))
uart_app['resources']=['UART0 / PA10 TX、PA11 RX / XDS110虚拟串口','板载S2 / PB21数字输入与内部上拉','9600 8N1；本课轮询收发，不使用IRQ或DMA']
uart_app['preflight']=COMMON_AUDIT.copy()+['本课只用板载USB串口与板载S2，不在PA10/PA11并接第二个发送端。','先关闭终端本地回显，再将收到的字符记为板端结果。']
uart_app['wiringVisual']=svg_wiring('f08',uart_app['pinPlan'])
uart_steps=uart_app['steps']
uart_step_text=[
 ('本课先拿到两个真实结果','先完成上一节底层课，确认不敲键盘也能看到周期字母U。本课改用uart_echo工程：电脑发A，开发板回A；电脑发?，开发板读板载S2并回KEY=UP或KEY=DOWN和查询次数。两个结果都要用真实终端观察，动画只帮助理解。','能说出本课输入是电脑发来的字节，输出是板端真正回发的字符或按键状态。'),
 ('断电核对通路与板载按键','1. 拔下USB，确认板型为LP-MSPM0G3507。\n2. 找到板载S2；它连PB21，按下接地，本工程启用内部上拉。\n3. 按板卡丝印逐个核对跳帽：J21在1:2、J101的9:10接TX；J22在1:2、J101的7:8接RX；CCS调试还要保留J101的13:14与15:16。不同板卡修订先看对应原理图。\n4. 本课只需数据USB线，不给PA10/PA11加杜邦线，也不接第二个USB串口模块。\n5. 按本课引脚表确认TX、RX、S2和SWD，再插回USB。','能够指认S2、USB和四组必要跳帽，知道电脑与板子之间已有串口桥接。'),
 ('编译本课工程，再加载正确ELF','1. 打开手敲工程/uart_echo，先看empty.c与project.json。\n2. 双击“编译本工程.cmd”，等窗口显示PASS uart_echo；若失败，先读报错，不用旧ELF。\n3. 确认build/uart_echo.elf已经生成。\n4. 在CCS连接本块板的MSPM0G3507/XDS110，选择Load Program加载这个ELF，再按Resume。\n5. 不在收发过程中停断点；暂停会让终端等待，影响现象。','编译通过且已加载本课ELF；编译成功单独记录，不算实物通过。'),
 ('把电脑终端设成9600 8N1','1. 在Windows设备管理器“端口”中找到板载XDS110虚拟串口的实际COM号。\n2. 打开串口终端，选这个COM号；设9600波特、8数据位、无校验、1停止位。\n3. 关闭硬件/软件流控和本地回显；最好选“按键立即发送一个字符”。\n4. 终端若是“按Enter才发送”，它可能附加回车或换行；本工程会忽略它们。','终端已经连接正确COM口，输入字符不会被电脑本地假回显。'),
 ('先回显A，再让问号读按键','1. 只发送一个大写A，终端应由板端返回一个A。\n2. 按住板载S2，等按稳后发送?；应看到KEY=DOWN与COUNT数字。\n3. 松开S2，再发送?；应看到KEY=UP，COUNT比上一次增加1。\n4. 如果此前试过?，COUNT不一定从1开始；只检查它每次有效查询加1。\n5. 两种按键状态都由收到?那一刻的真实PB21输入决定。','普通字符确实回显；按住与松开S2得到不同KEY状态，COUNT随查询增加。'),
 ('顺着源码找数据从哪里来','先看main：board_init后调用uart_init，接着把PB21设为上拉输入。主循环调用uart_get；RXFE表明没有未读字节时不会读取RXDATA，读一次就消费一个字节。handle_byte忽略回车/换行；普通字节交给uart_put回发，?进入reply_button_state，读取PB21并输出KEY与COUNT。gLastReceived、gButtonPressed、gQueryCount和gTxTimeoutCount可在CCS Expressions观察。本课是轮询版，不会进入UART中断，也不使用DMA。','能从电脑发送的一个字节追到UART接收、分支判断、按键读取与UART发送。'),
 ('留下能复查的实物记录','记下板型、实际COM号、终端9600 8N1设置、是否关闭本地回显、A回显截图，以及S2按住和松开两次?查询的完整回复。若只看到本地输入不等于板端成功；先核对本地回显、COM号、ELF、Resume和USB数据线。笔记与草稿保存在本机数据目录，实机验收只勾选亲自观察到的结果。','保存A、KEY=DOWN、KEY=UP和递增COUNT的真实日志或截图。')]
assert len(uart_steps)==len(uart_step_text)==7
for index,(title,body,expected) in enumerate(uart_step_text):
    uart_steps[index].update(title=title,body=body,expected=expected,source='trm',page=1242,
                             visual=uart_app['wiringVisual'] if index in [1,2] else '/assets/workflow.svg')
uart_steps[5]['code']=snippet('uart_echo','handle_byte')
uart_app['codeGuide']=['先打开empty.c：找到UART初始化、PB21输入初始化和主循环。','沿uart_get追到RXFE/RXDATA，再沿uart_put追到TXFF/TXDATA。','观察handle_byte怎样分流普通字符与问号命令。','本课没有UART中断或DMA；把旧TI例程只作目录内历史对照。']
uart_app['criteria']=['已关闭本地回显并用正确COM口、9600 8N1收到真实A回显','已按住与松开S2分别查询到KEY=DOWN和KEY=UP','已看到COUNT按有效问号查询递增并保存真实日志']
uart_app['quiz']=dict(q='怎样证明?的回复确实来自开发板？',options=['终端本地回显打开时看到?','关闭本地回显后，按住与松开S2得到不同KEY且COUNT递增','网页动画显示KEY变化'],answer=1,explain='板载按键状态和查询次数来自当前程序；记录实际终端与板端结果。')

# 只改教学文字和本课手敲源码；旧步骤 key、数量和课程先后顺序保持不变。
for lesson in courses:
    if lesson.get('practice') and (P/lesson['practice']).joinpath('ti_msp_dl_config.c').exists():
        for step in lesson['steps']:
            step['body']=step['body'].replace('需要改配置时保存.syscfg并重新构建；不要只编辑生成文件来维持一次偶然成功。',
                '要改变 .syscfg 参数，须在装有对应 TI SDK 与 SysConfig 的 CCS 工程中保存并重新生成 ti_msp_dl_config.c/.h，再构建。本站“编译本工程.cmd”只编译目录里已有的生成快照，不会运行 SysConfig；不要直接编辑生成文件。')

def revise_step(lesson_id, key, title, body, expected=None):
    lesson=next(c for c in courses if c['id']==lesson_id)
    step=next(s for s in lesson['steps'] if s['key']==key)
    step['title']=title;step['body']=body
    if expected is not None:step['expected']=expected
    return step

z01=next(c for c in courses if c['id']=='z01');z01['revision']=3
revise_step('z01','v2-wire','认出板载蓝灯：原装板不用接线',
    '1. 断开 USB，确认开发板是 LP-MSPM0G3507。\n2. 在板上找到 RGB 灯的蓝色通道，它连 PB22；J5 出厂已把 PB22 接到灯，原装板直接使用，跳帽设置不用动。\n3. 本课不接外部 LED、杜邦线或第二块板。只用数据 USB 线连接开发板，保留原有下载调试通路。\n4. 在 empty.c 找到 LED_BLUE_PORT=GPIOB、LED_BLUE_PIN=BIT(22)、LED_BLUE_IOMUX=PINCM50，确认这三个名字指向同一只脚。板卡原理图第 19 页显示 RGB 共阴极接 GND，所以 PB22 高电平亮、低电平灭；PA22 属于板载光传感器支路，不能命名成 LED_BLUE。\n5. 只有蓝灯不亮且你知道曾改动过板上跳帽时，才断电对照板卡原理图核对 J5。',
    '能指认 PB22 蓝灯与三个宏；原装板不需要新接线或改跳帽。')
z01['codeGuide']=['先在 empty.c 顶部手敲 LED_BLUE_PORT、LED_BLUE_PIN、LED_BLUE_IOMUX 三个名字，再逐行敲 main。',
    '公共/board.h 和 board.c 是已提供的底座：读 gpio_output/gpio_write 的实现，追到 DOE、DOUTTGL 和 PINCM。',
    '下载 empty.c 草稿替换同名文件，再编译、用 CCS 加载本课 ELF 并运行；网页草稿不会自动进芯片。']

f07=next(c for c in courses if c['id']=='f07');f07['revision']=3
for pin,signal,endpoint in [('PB22','LED_BLUE','板载 RGB 蓝灯；J5 出厂接通'),
                            ('PB26','LED_RGB_RED','板载 RGB 红灯；J6 出厂接通'),
                            ('PB27','LED_RGB_GREEN','板载 RGB 绿灯；J7 出厂接通'),
                            ('PB16','TEST_PIN','测试输出；本课不接外部模块')]:
    for line in f07['pinPlan']:
        if line['pin']==pin:
            line.update(signal=signal,to=endpoint)
            if pin in {'PB22','PB26','PB27'}:line.update(idle='低=灭',active='高=亮')
revise_step('f07','v2-f07-s01','认出 RGB 三色灯和测试脚',
    '1. 确认是原装 LP-MSPM0G3507。蓝灯 PB22/J5、红灯 PB26/J6、绿灯 PB27/J7 都是板载连接，出厂设置不用动。\n2. PB16 是这份示例额外驱动的测试输出，先让外部排针悬空，不要接其他模块。\n3. 在引脚表核对三只灯的真实 GPIO 位和 PINCM；PA22 是光传感器支路，不属于 RGB 灯。',
    '能指出 PB22、PB26、PB27 三色通道和 PB16 测试输出，原装板不加跳线。')
revise_step('f07','v2-f07-s02','先在图形配置里命名，再读生成文件',
    '1. 在 CCS 中双击 gpio_toggle_output.syscfg，找到 GPIO_LEDS 的四个 GPIO 子项。依照真实脚依次命名：PB22→LED_BLUE、PB26→LED_RGB_RED、PB27→LED_RGB_GREEN、PB16→TEST_OUTPUT；保持 PORTB、输出模式和原有初值。\n2. 保存配置并让 SysConfig 重新生成。打开 ti_msp_dl_config.h，逐一核对 GPIO_LEDS_LED_BLUE_PIN=PB22、GPIO_LEDS_LED_RGB_RED_PIN=PB26、GPIO_LEDS_LED_RGB_GREEN_PIN=PB27、GPIO_LEDS_TEST_OUTPUT_PIN=PB16。名称不是在主C文件里再手写一次。\n3. 打开 ti_msp_dl_config.c，看 SYSCFG_DL_GPIO_init 中的引脚复用、初值和输出使能；这是工具生成文件，只读核对，不在此改名。\n4. 手敲 empty.c 时直接使用生成头里的 GPIO_LEDS_* 宏；若你在 CCS 更改了图形配置，必须先重新生成再用本教程编译入口。',
    '能分清 .syscfg 是配置输入、ti_msp_dl_config.c/.h 是生成输出、empty.c 是本课手敲主程序。')
revise_step('f07','v2-f07-s03','手敲主程序并编译默认版',
    '1. 打开 empty.c，保留顶部 TI 许可证和 include；只手敲 DELAY 定义与 main 中的初始化、初值和循环。不要再增加 LED_* 到 GPIO_LEDS_* 的同义宏。\n2. 核对 DELAY=16000000，32MHz 时一次等待约 0.5 秒。\n3. 从完整源文件底稿中重写本课内容；下载的文件必须仍包含完整许可证、include 和 main，不能用只写一个函数的片段覆盖整文件。双击“编译本工程.cmd”，看到 PASS rgb_toggle 并生成 build/rgb_toggle.elf。\n4. 用 CCS/XDS110 连接这块板，Load Program 选刚生成的 ELF，再 Resume。此编译入口不会重新运行 SysConfig。',
    '生成新的 ELF，三色板载灯按当前主程序翻转；编译通过与灯真实变化分别记录。')['code']=snippet('rgb_toggle','main')
revise_step('f07','v2-f07-s04','看默认灯色与初始高低',
    '1. 运行后逐个观察蓝、红、绿的亮灭，不要只记“灯闪了”。\n2. 在主程序找到 clearPins、setPins、togglePins；再对照生成配置的初始化低电平。\n3. 这三只 RGB 灯共阴极接 GND，PB22/PB26/PB27 输出高时亮、输出低时灭；不要和 PA0/J4 独立红灯的低有效接法混淆。记录每只灯的初始状态和翻转间隔。',
    '能把每只灯的初始亮灭对应到真实 PB22/PB26/PB27 电平。')
revise_step('f07','v2-f07-s05','只改 DELAY，再比较闪烁速度',
    '1. 先记录默认 DELAY=16000000 时两个相邻翻转之间的时间，约 0.5 秒。\n2. 只把手敲主文件里的 DELAY 改成 8000000，不改 .syscfg 或生成文件；重新编译、加载新 ELF、Resume。\n3. 预期翻转间隔约 0.25 秒。实际延时还含指令开销，目测只作初步判断；若用示波器，测同一脚相邻边沿。\n4. 改回 16000000，再构建恢复基线。',
    '记录两组 DELAY 值和观察到的速度，知道翻转间隔与完整亮灭周期不同。')
revise_step('f07','v2-f07-s06','保存两次结果并解释忙等待',
    '记录板型、默认跳帽未动、三色初值、DELAY 的两组数值、编译结果与真实灯色。delay_cycles 会让 CPU 忙等；以后处理按键、中断与通信时，不能靠长忙等待替代事件机制。',
    '有默认版和改动版两组可复查记录，并能解释低有效灯与忙等待。')['code']=''

g04=next(c for c in courses if c['id']=='g04');g04['revision']=3
g04['codeGuide']=['先看 .syscfg 的 PA12/PA13、时钟和占空比；ti_msp_dl_config.c/.h 是 SysConfig 生成快照，只读核对。',
    '手敲 empty.c 的 main：初始化、启动 TIMG0、进入等待。',
    '把探头和地夹接好，再加载 ELF、Resume。先测 62.5Hz 基线，再在手敲主文件里只改一个比较值。']
revise_step('g04','v2-g04-s03','断电接示波器：先 PA12，再 PA13',
    '1. 拔下开发板 USB，先把示波器探头设为 ×10，并把仪器通道的探头倍率也设为 ×10。\n2. 把探头地夹接开发板 GND，探头尖端接 PA12（J4.32）；不要把地夹接到 PA12、3V3 或 5V。\n3. 若有双通道，再把 CH2 尖端接 PA13（J4.31），两只地夹都只接 GND；单通道时先测 PA12，断电移到 PA13 再测。\n4. 本课只接示波器，不接 TB6612 或电机电源。旧 TI README 把 PA13 排针号也写成 J4_32；按随包板卡原理图第 20 页，本教程用 PA13=J4.31。',
    '能在板上分别指认 PA12/J4.32、PA13/J4.31 与 GND；探头倍率和仪器设置一致。')
revise_step('g04','v2-g04-s04','先算预期，再核对生成配置',
    '1. 打开 timx_timer_mode_pwm_edge_sleep.syscfg，找 TIMG0、PA12/PA13、clockPrescale=256、timerCount=2000、占空比 75%/50%。\n2. 打开生成的 ti_msp_dl_config.c/.h，核对 PWM_0_INST=TIMG0、输入时钟 125000Hz、CC0 比较值 500、CC1 比较值 1000。\n3. 手算频率 32000000÷256÷2000=62.5Hz，周期 16ms；PA12 高电平约 12ms，PA13 约 8ms。\n4. 生成文件不是手敲题。改 .syscfg 后须在有 TI SDK/SysConfig 的 CCS 工程中重新生成；本站编译入口只编译已有快照。',
    '在真实文件中找到四个参数，并独立算出 16ms、12ms 和 8ms。')
revise_step('g04','v2-g04-s05','运行基线并在屏幕上量周期和高电平',
    '1. 编译本课工程，看到 PASS pwm_scope；在 CCS 加载 build/pwm_scope.elf 并 Resume，测波形时不要停断点。\n2. 示波器选 DC 耦合、约 1V/格、5ms/格、上升沿触发、阈值约 1.5V；这是开始值，按屏幕实际波形再调整。\n3. 先看 PA12：高电平约 3.3V、低电平约 0V；量同方向相邻边沿得到周期约 16ms，再量高电平约 12ms，12÷16≈75%。\n4. 再看 PA13：周期仍约 16ms，高电平约 8ms，8÷16≈50%。双通道可同屏比较；若屏幕不稳定，先查 GND、探头倍率、触发通道与 Resume 状态。',
    '保存两路真实波形，标出 PA12/PA13 的 16ms 周期及各自高电平时长。')
revise_step('g04','v2-g04-s07','只改手敲主文件的一个比较值',
    '1. 保留默认波形截图。在手敲主文件的 SYSCFG_DL_init() 后、DL_TimerG_startCounter() 前增加一行：DL_TimerG_setCaptureCompareValue(PWM_0_INST, 1000, GPIO_PWM_0_C0_IDX);\n2. 这行只覆盖 PA12 对应的 CC0 比较值；PA13 的 CC1 保持 1000。不要修改 ti_msp_dl_config.c。\n3. 重新编译、加载新的 ELF、Resume。PA12 应变成约 50%（高电平约 8ms），PA13 仍约 50%；两路频率保持 62.5Hz。\n4. 删除增加的那一行、重新构建，恢复 75%/50% 基线。',
    '能用前后两张波形证明只改变 PA12 的高电平时长，周期与 PA13 不变。')
revise_step('g04','v2-g04-s08','按波形排查并保存证据',
    '记录板型、PA12/J4.32、PA13/J4.31、探头倍率、耦合、时基、触发阈值、默认与改动后的周期/高电平时长。若没有波形，按“ELF 和 Resume → 探头尖端/地夹 → 输出引脚 → .syscfg 与生成快照 → 定时器启动”逐项排查。小车 car05 是另一份 20kHz 工程，不能拿它的 50µs 周期当本课预期。',
    '保存可复查的默认 75%/50% 和修改后 50%/50% 结果。')

g06=next(c for c in courses if c['id']=='g06');g06['revision']=3
revise_step('g06','v2-g06-s04','给编码器 A/B 起可读名字',
    '1. 在 CCS 双击 timg_qei_mode.syscfg，找到 TIMG8 QEI 的 ccp0Pin=PA29 和 ccp1Pin=PA30。这两路在硬件 QEI 里固定叫 PHA、PHB，分别对应编码器 A、B 相。\n2. 保存并重新生成后，在 ti_msp_dl_config.h 核对 GPIO_QEI_0_PHA_PORT/PIN=GPIOA/PA29 与 GPIO_QEI_0_PHB_PORT/PIN=GPIOA/PA30；主C文件不再另写 ENC_A/B 的同义宏。\n3. 在 GPIO_LEDS 子项把 PA0 板载红灯命名 LED_RED，重新生成后核对 GPIO_LEDS_LED_RED_PIN=PA0。PA0 是开漏、低电平亮；板上原接法不用改。\n4. PA22 接板载光传感器支路，不是蓝灯或编码器输入。若以后自己新建 GPIO 编码器工程，才在 GPIO 配置中命名输入；本课保留硬件 PHA/PHB 名称。',
    '能在生成头中找到 PA29/PHA、PA30/PHB 和 PA0/LED_RED，不写第二套同义宏。')
g06['codeGuide']=['先读 .syscfg 的 TIMG8 PHA/PHB 引脚，再对照生成头文件中的 PA29/PA30。',
    '在图形配置中给 PA0 红灯命名 LED_RED；主C文件直接用生成宏，只写 main 与方向变化中断。',
    '生成配置只读；给真实 A/B 输入 3.3V 兼容波形，观察计数方向及板载红灯。']
g06['pinPlan']=[{**r,'signal':('编码器 A / ENC_A' if r['pin']=='PA29' else '编码器 B / ENC_B' if r['pin']=='PA30' else '红灯 LED_RED' if r['pin']=='PA0' else r['signal'])} for r in g06['pinPlan']]
for line in g06['pinPlan']:
    if line['pin']=='PA0':line.update(to='板载红灯 LED1；J4 出厂已接通，PA0 为开漏',idle='高=灭',active='低=亮')
    elif line['pin']=='PA29':line['to']='3.3V 兼容正交信号 A，经 J12.1 输入'
    elif line['pin']=='PA30':line['to']='3.3V 兼容正交信号 B，经 J12.2 输入'

car05=next(c for c in courses if c['id']=='car05');car05['revision']=3
revise_step('car05','v2-part2','示波器先量 PA12，再量 PA13',
    '1. 本关 VM 保持断开，TB6612 的 STBY=PB12 保持低。探头设 ×10，仪器倍率也选 ×10；地夹只接开发板 GND。\n2. CH1 尖端接 PA12/J4.32；若有 CH2，尖端接 PA13/J4.31。单通道时断电换脚。\n3. 选 DC 耦合、约 1V/格、10µs/格、上升沿触发约 1.5V；按屏幕波形微调。\n4. PA12 的 PWMA 预期周期 50µs、高电平约 12.5µs，算得 25%；PA13 的 PWMB 预期周期同为 50µs、高电平约 25µs，算得 50%。允许一个计数级别的量化差。\n5. 再用表或示波器确认 PB12/STBY 为低，才保存两路同屏波形。不要用万用表平均电压推断 PWM 频率，也不要把 g04 的 16ms 周期套到这里。',
    '保存 20kHz 的两路波形，标明 50µs 周期、12.5µs/25µs 高电平和 STBY 低电平。')
car05['codeGuide']=['先看 car.h 中 MOTOR_STBY 与方向脚，再看公共 board.h 的 BOARD_PWMA/PWMB 和 board.c 的 TIMG0 配置。',
    '本课在 car_app.c 找 250‰/500‰ 的命令，在 motor.c 找 STBY 保持低的路径；按本步手敲相关函数。',
    '先断 VM，再用示波器量 20kHz/25% 与 20kHz/50%；本课与 g04 的 62.5Hz 工程分别编译。']

car08=next(c for c in courses if c['id']=='car08');car08['revision']=3
revise_step('car08','v2-part3','用 ENC_LEFT_A/B 宏逐行接到中断',
    '1. 在 car.h 找 ENC_LEFT_A_BIT=14、ENC_LEFT_B_BIT=15，再看 ENC_LEFT_A_PIN、ENC_LEFT_B_PIN、各自的 PINCM31/32；它们对应 PB14/J12.3 和 PB15/J2.17。\n2. 这个小车工程手写 GPIO 配置，没有 .syscfg；宏名是程序里的可读别名。以后若新建 SysConfig GPIO 工程，应把信号命名 ENC_LEFT_A、ENC_LEFT_B 并选实际脚，不能凭名字自动得到正确接线。\n3. 在 encoder.c 的 encoder_init 先逐行配置两路输入，再读取 DIN 保存初态，随后设置双边沿、清 pending、打开 IMASK 和 NVIC。先取初态是为了避免上电第一拍乱计数。\n4. 保持 VM 断开，手动慢转左输出轮，终端每 100ms 看 raw 是否变化；反转应改变计数方向，静止时 invalid 不应持续增加。PA22 接板载光传感器支路，不是本车编码器输入。',
    '能用宏逐项说出 PB14/PB15、PINCM31/32，并观察到手转时真实 raw 变化。')
car08['codeGuide']=['先读 car.h：ENC_LEFT_A/B 是手写宏，对应 PB14/PB15，不是 PA22。',
    '按本步在 encoder.c 手敲左轮输入初始化、初态采样和中断入口；公共 board.c 只按当前调用追读。',
    'VM 断开后慢慢手转，再观察终端 raw 与 invalid；先验证电平兼容才连接编码器。']

car10=next(c for c in courses if c['id']=='car10');car10['revision']=3
revise_step('car10','v2-part1','用 ENC_RIGHT_A/B 宏接入右轮',
    '1. 保持 VM 断开，先核对右编码器输出电路和 3.3V 电平兼容。\n2. 在 car.h 找 ENC_RIGHT_A_BIT=16、ENC_RIGHT_B_BIT=17，对应 ENC_RIGHT_A_PIN/PINCM33 和 ENC_RIGHT_B_PIN/PINCM43；它们落在 PB16/J2.11 与 PB17/J2.18。\n3. 断电接右 A→PB16、右 B→PB17、编码器地→开发板 GND；不要把数字 16/17 当作 PINCM 号。\n4. 在 encoder.c 手敲 both 分支的两路 gpio_input 和 POLARITY31_16 双边沿设置。GPIOB 高半区每脚占 2 位，不能照搬低半区的位移位置。\n5. 上电只手转右轮，观察右 raw 变化而左 raw 保持；两轮都用同一个 GROUP1 向量，但按各自位掩码处理。',
    '能说出右轮两个宏的端口、脚位、PINCM 与接点，并证实左右计数不串。')

flash=next(c for c in courses if c['id']=='d05')
flash['resources']+=['本地GNU工程用application.ld限制应用在前4KiB；0x1000实验扇区禁止放代码']
flash['steps'][0]['body']=flash['steps'][0]['body'].split('\n本站随附flash_write工程增加application.ld：')[0]+'\n本站随附flash_write工程增加application.ld：应用只占0x0000～0x0FFF，官方样例使用的0x1000实验区单独留空。代码增长超过4KiB会链接失败；先重新设计存储布局，不能为了通过链接就删掉这条限制。'
next(c for c in courses if c['id']=='d02')['animation']=None

from car17_course import add_car17
add_car17(courses, projects, create, row, CAR, UART)

ORDER=['起步 / 从实物开始','底层 / 从一行C到一个电平','基础 / GPIO与时间','模拟 / 把电压读明白','通信 / 先看到数据','系统 / 写出可解释的程序','多任务 / 官方FreeRTOS','综合 / 把知识串起来','小车 / TB6612与MG310霍尔编码器']
COMMS=['u02','f08','u01','u04','c01','u03','c02','i01','i02','c03','c04','s01','c05','c06','c07','c08']
rank={c['id']:i for i,c in enumerate(courses)}
courses.sort(key=lambda c:(ORDER.index(c['module']),COMMS.index(c['id']) if c['id'] in COMMS else rank[c['id']]))
assert len({c['id'] for c in courses})==len(courses)
from build_teaching import apply_teaching
apply_teaching(courses, project_data=projects)
from handwrite_plan import attach_plans, plan_markdown
attach_plans(courses, projects)
from car17_course import complete_car17
complete_car17(courses, projects)


for c in courses:
    if not c.get('practice'):continue
    plan=c['handwritePlan']
    c['codeGuide']=[
        '先看下方三栏清单：“本课新敲”才需要从空白处打一遍，“照抄生成”整段复制，“只读懂”认得即可。',
        ('在 CCS 图形界面核对本工程 .syscfg，配置变动后再生成；生成 C/H 只核对，不手改。' if plan['syscfg'] else '本工程直接使用现有 C/H 与公共底座，按实际文件核对配置及引脚。'),
        '载入完整文件底稿，只重写列出的定义、函数或有行锚点的那几行；下载草稿替换本地文件时必须保持整份文件完整。',
        '重新编译，确认 PASS 后加载本次新 ELF 并 Resume；按步骤记录板上实测现象。']
save('web/content/course.json',courses)
save('web/content/practice.json',dict(version=2,projects=projects,hardware=dict(board='LP-MSPM0G3507',driver='绿色TB6612扩展板，具体型号未知',motor='轮趣MG310，霍尔编码器',unknown=['MG310额定电压与减速比','编码器供电范围、输出电路与连接器线序','模块VCC/STBY实际接法','实际CPR与有效轮径']),sourcePolicy='硬件事实依据TI/Toshiba原文；MG310未确认参数不使用第三方数值；教学代码明确标注为本站编写。'))
sources=read('web/content/sources.json');sources=[s for s in sources if s['id'] not in ['tb6612','wheeltec','motor-control','pi-guide','pi-guide-2']]
sources.extend([dict(id='tb6612',title='Toshiba TB6612FNG 官方数据表',version='2026-05-13 / 11页',url='https://toshiba.semicon-storage.com/info/docget.jsp?did=10660&prodName=TB6612FNG',local='/docs/tb6612.pdf'),dict(id='wheeltec',title='轮趣科技厂家下载中心（MG310具体电气参数仍待对应型号资料）',version='不以第三方线序/线数补缺',url='https://www.wheeltec.net/down/class/index.php',local=None)])
for name,title,url in [('motor-control','TI 官方MSPM0有感有刷直流电机控制应用笔记（C1104，仅借鉴原理）','https://www.ti.com/lit/an/slaaem1/slaaem1.pdf'),('pi-guide','TI 官方PI控制器教学 Part I','https://www.ti.com/lit/ta/ssztcg3/ssztcg3.pdf'),('pi-guide-2','TI 官方PI控制器教学 Part II','https://www.ti.com/lit/ta/ssztcg4/ssztcg4.pdf')]:sources.append(dict(id=name,title=title,url=url,version='官方PDF本地快照；不照搬其他MCU的引脚与驱动电路',local='/docs/'+name+'.pdf'))
for source in sources:
    if source.get('local','') and source['local'].endswith('.pdf'):
        path=R/'资料'/source['local'].split('/')[-1];source['sha256']=hashlib.sha256(path.read_bytes()).hexdigest();source['bytes']=path.stat().st_size
        with fitz.open(path) as pdf:source['pages']=len(pdf)
save('web/content/sources.json',sources)

# 完整源代码包包含公共文件；编译依赖使用当前教程根目录内随附组件。
for project,p in projects.items():
    folder=P/project
    md=f"# {project} / {p['title']}\n\n适用：MSPM0G3507、TI LaunchPad。\n\n"
    md+='## 本地编译与下载\n\n保留完整教程文件夹，双击本目录的“编译本工程.cmd”。输出build/'+project+'.elf、.bin和.map。此脚本不连接或下载芯片。CCS/XDS110连接目标后Load Program装载ELF，再Resume。\n\n源代码压缩包不重复包含体积很大的Node、编译器和SDK；独立取出后需放回原教程目录，或自行按官方工具链设置依赖。网页中的所有学习内容与代码可离线查看。\n\n'
    if p['officialExample']:md+='依据TI官方 '+p['officialExample']+'；保留源文件许可证。教学改动：'+('；'.join(p['modifications']) or '仅增加本地GNU构建入口；主程序/配置沿用官方快照。')+'\n\n'
    else:md+='本站编写的教学C代码，寄存器/行为依据TI官方头文件、TRM与适用勘误；不是TI官方发布的现成例程。\n\n'
    lessons=[c for c in courses if c.get('practice')==project]
    for c in lessons:
        md+='## '+c['title']+'\n\n'+c['subtitle']+'\n\n### 引脚表（先看）\n\n|信号|MCU脚|板上接点|模式|初值|空闲|有效|连接|\n|---|---|---|---|---|---|---|---|\n'
        for x in c.get('pinPlan',[]):md+='|'+'|'.join(str(x[k]).replace('|','/') for k in ['signal','pin','header','mode','initial','idle','active','to'])+'|\n'
        if c['id']=='car03':
            md+='\n### 后续整车预留表（本关尚未全部启用）\n\n只用于冻结资源，不因此提前接VM。\n\n|信号|MCU脚|板上接点|最终模式|复用限制|\n|---|---|---|---|---|\n'
            for x in c['reservedPinPlan']:md+='|'+'|'.join(x[k].replace('|','/') for k in ['signal','pin','header','mode','extra'])+'|\n'
        for j,s in enumerate(c['steps'],1):md+=f"\n### {j}. {s['title']}\n\n{s['body']}\n\n应看到：{s['expected']}\n"+(f"\n```c\n{s['code']}\n```\n" if s.get('code') else '')
    md+='\n## 资源审查\n\n未用引脚被官方配置初始化为输出的列表：'+('、'.join(p['audit']['unused']) or '本项目未检测到unusedPinIndexes批量初始化；仍应检查完整配置。')+'\n\n## 验证边界\n\n'+('本版本源码已通过Arm GNU目标编译与链接。' if p['compiled'] else '本版本源码待重新编译确认。')+'没有进行真实开发板、模块或电机运行验证；按课程逐项实测后记录。\n'
    (folder/'跟做说明.md').write_text(md,encoding='utf8')
    with zipfile.ZipFile(P/(project+'-源代码.zip'),'w',zipfile.ZIP_DEFLATED) as z:
        for f in p['files']:z.write(P/f['name'],'手敲工程/'+f['name'])
        for f in ['project.json','编译本工程.cmd','跟做说明.md']:z.write(folder/f,'手敲工程/'+project+'/'+f)
        z.write(R/'scripts/build_firmware.mjs','scripts/build_firmware.mjs')

with zipfile.ZipFile(P/'全部手敲工程-源代码.zip','w',zipfile.ZIP_DEFLATED) as z:
    for f in P.rglob('*'):
        if f.is_file() and f.suffix in ['.c','.h','.ld','.json','.md','.cmd','.syscfg','.mjs']:z.write(f,f.relative_to(R))
    z.write(R/'scripts/build_firmware.mjs','scripts/build_firmware.mjs')

book='# MSPM0G3507 保姆级实践教程（第三版）\n\n硬件按每课的实物配置准备：通信七课使用GY-521或W25Q64，其余课程按各课说明。源码构建与实物验收分开记录。\n\n'
for c in courses:
    if not c.get('practice'):continue
    book+='\n## '+c['title']+'\n\n工程：'+c['practice']+'\n\n'
    plan=c['handwritePlan']
    book+='### 本课手敲清单\n\n'+plan_markdown(plan)+'\n\n'+plan['workflow']+'\n\n'
    for j,s in enumerate(c['steps'],1):book+=f"### {j}. {s['title']}\n\n{s['body']}\n\n验收：{s['expected']}\n\n"+(f"```c\n{s['code']}\n```\n\n" if s.get('code') else '')
(R/'保姆级实践教程.md').write_text(book,encoding='utf8')
print(json.dumps(dict(courses=len(courses),steps=sum(len(c['steps']) for c in courses),projects=len(projects),compiled=sum(p['compiled'] for p in projects.values()),carLessons=sum(c['id'].startswith('car') for c in courses)),ensure_ascii=False))


# Refresh the V3 six-section follow-along guides after base project metadata.
import runpy
runpy.run_path(str(R/'scripts/build_v3_report.py'))

# 六段式跟做说明由上面两个生成器写出；在最终打包前附加本课精确任务。
for project in projects:
    folder=P/project
    guide=folder/'跟做说明.md'
    lines=['\n## 本课手敲清单与文件归属\n']
    lessons=[x for x in courses if x.get('practice')==project]
    if not lessons:
        lines.append('\n本工程是给通信实验另一端加载的配套目标机程序，不是本课新增手敲题；'
                     '按对应课程的接线步骤使用即可，C 源码只读核对。\n')
    for c in lessons:
        plan=c['handwritePlan']
        lines.append('\n### '+c['title']+'\n')
        lines.append(plan_markdown(plan))
        if plan['syscfg']:
            lines.append('- **图形配置**：'+('、'.join('`'+s+'`' for s in plan['syscfg']))+'；在 CCS/SysConfig 中改设置并重新生成。')
        if plan['generated']:
            lines.append('- **自动生成，只读核对**：'+('、'.join('`'+s+'`' for s in plan['generated']))+'。')
        if plan['supplied']:
            lines.append('- **本课先沿用**：'+('；'.join('`'+s['file']+'`'+('（'+('、'.join(s['symbols']))+'）' if s['symbols'] else '') for s in plan['supplied']))+'。')
        if plan['special']:lines.append('- **特别注意**：'+plan['special'])
        lines.append('\n'+plan['workflow']+'\n')
    guide.write_text(guide.read_text(encoding='utf8')+'\n'.join(lines)+'\n',encoding='utf8')

# The V3 guide generator runs after the first archive pass. Package the final
# guide text so downloads and the visible local files describe the same lesson.
for project, p in projects.items():
    folder=P/project
    with zipfile.ZipFile(P/(project+'-源代码.zip'),'w',zipfile.ZIP_DEFLATED) as z:
        for f in p['files']:
            z.write(P/f['name'],'手敲工程/'+f['name'])
        for name in ['project.json','编译本工程.cmd','跟做说明.md','W25Q64实物操作步骤.md','build.mjs','接线说明.md','验收标准.md']:
            source=folder/name
            if source.exists(): z.write(source,'手敲工程/'+project+'/'+name)
        z.write(R/'scripts/build_firmware.mjs','scripts/build_firmware.mjs')
with zipfile.ZipFile(P/'全部手敲工程-源代码.zip','w',zipfile.ZIP_DEFLATED) as z:
    for f in P.rglob('*'):
        if f.is_file() and f.suffix in ['.c','.h','.ld','.json','.md','.cmd','.syscfg','.mjs']:
            z.write(f,f.relative_to(R))
    z.write(R/'scripts/build_firmware.mjs','scripts/build_firmware.mjs')

# 从最终课程按路线生成完整教材、总览。
from sync_curriculum_books import sync_books
sync_books(courses)
