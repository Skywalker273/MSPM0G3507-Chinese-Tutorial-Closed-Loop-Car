"""刷新本版交付说明；不读写用户学习数据。"""
from pathlib import Path
import json,html,runpy,re,hashlib
R=Path(__file__).resolve().parents[1]
runpy.run_path(str(R/'scripts/build_reports.py'))
read=lambda name:json.loads((R/name).read_text(encoding='utf8'))
cs=read('web/content/course.json');meta=read('web/content/practice.json');tests=read('验证/自动验证结果.json');fw=read('验证/固件编译结果.json');sources=read('web/content/sources.json')
browser=read('验证/浏览器验证V2.json');browser_count=len(browser['results'])
ps=meta['projects'];steps=sum(len(c['steps']) for c in cs);count=len(ps);docs=sum(bool(s.get('local')) for s in sources);compiled=sum(p['compiled'] for p in ps.values())
def save(name,text):(R/name).write_text(text,encoding='utf8')
instructions=(R/'使用说明.md').read_text(encoding='utf8').replace('6份PDF',f'{docs}份官方PDF')
instructions=instructions.replace('附带的示例快照需要完整MSPM0 SDK和编译器；主线优先在CCS中创建已安装SDK的对应官方工程。',f'“实验工程”保留原始SDK导入方式。“手敲工程”现有{count}个完整本地工程，已随附GNU工具链、所需TI头文件、启动和链接文件，可双击各工程内编译入口；CCS/XDS110用于连接与加载ELF。')
instructions+='''

## 9. 第二版：先进入这两个入口

侧栏“手敲工程”：按GPIO、UART、I²C、SPI、CAN、DMA/系统和模拟/时间分支学习。侧栏“编码器小车”：按16关逐步完成TB6612＋MG310霍尔电机项目。

每课先看最上方红色引脚表，列出MCU脚、封装脚、PINCM、板上接点、推挽/开漏/输入、初值、空闲与有效电平。展开“还会驱动未用脚”审查原始配置。不要把不同实验的初始化文件拼在一起。

“逐拍演示”可播放、暂停、单步、改数据。UART位序、I²C开漏/ACK/重复起始、SPI采样沿、CAN仲裁、DMA地址步进、WWDT窗口、GPIO中断、计时、ADC逐次逼近、编码器和PI分别演示。模型不连接实物。

“打开完整代码”显示完整参考与手敲区。文件标签包含main、配置、公共驱动、启动和链接文件。草稿按课程＋文件保存在数据/代码草稿，约0.8秒自动保存；Ctrl+S同时保存笔记和草稿。

要运行修改过的代码：下载草稿→替换本地对应源文件→双击“编译本工程.cmd”→CCS连接MSPM0G3507/XDS110→Load Program选build中的.elf→Resume。源码ZIP不重复附带大型工具链，单独解压请放回本教程目录结构。保留整个文件夹即可使用随附构建组件。

## 10. 备份代码草稿

“导出学习档案”JSON只包含进度、文字笔记和附件索引，不包含代码草稿正文、图片及TXT附件。完整备份至少复制整个“数据”文件夹；“备份”也一起保留。迁移整站时仍建议复制完整教程文件夹。

## 11. 你的实物与待确认项

已知：TI LaunchPad、绿色多5V/GND扩展TB6612板、轮趣MG310霍尔版。尚未知：模块型号/VCC/STBY实际接法、电机额定电压、编码器供电/线序、减速比、CPR和轮径。不会套用GMR参数或猜线色。

小车默认CAR_HARDWARE_CONFIRMED=0、标定值=0，保持待机。先按厂家资料确认电气条件，再通过手转输出轮10整圈标定CPR。验证目录里用于编译覆盖的测试参数不代表你的电机，不能下载这些测试固件。

本版核对的关键孔位：PA12=J4.32，PA13=J4.31；PB6=J2.13、PB7=J2.14、PB8=J2.15、PB9=J1.7。PA21经R3默认接地，PA23需保留VREF去耦且R22默认未焊。完整条件见每课表及官方第20页原理图。
'''
save('使用说明.md',instructions)

pin_table='| 信号 | MCU脚 | 板上接点 | 模式 | 初值/有效条件 |\n|---|---|---|---|---|\n'
car=next(c for c in cs if c['id']=='car16')
for row in car['pinPlan']:pin_table+='|'+ '|'.join([row['signal'],row['pin'],row['header'],row['mode'],row['initial']+'；'+row['active']])+'|\n'
inventory='| 工程 | 入口课程 | 来源 | 构建基线 |\n|---|---|---|---|\n'
for name,p in ps.items():
    links='、'.join(c['id'] for c in cs if c.get('practice')==name) or '供匹配双板实验使用'
    origin='TI '+p['officialExample'] if p['officialExample'] else '本站教学代码，依据官方寄存器/原理'
    inventory+=f'| {name} | {links} | {origin} | '+('ARM编译链接通过' if p['compiled'] else '源码更新需重编译')+' |\n'
checks='| 检查 | 结果 |\n|---|---|\n'+''.join('|'+x['name']+'|'+('通过' if x['pass'] else '未通过')+'|\n' for x in tests['results'])
report=f'''# MSPM0G3507 学习网站改造报告 / 第二版

日期：2026年10月26日。位置：当前教程文件夹。版本：2.0。仅在本机运行。

## 交付结果

- {len(cs)}课、{steps}个操作节点，{count}个完整可构建工程，其中小车16关。
- 每课顶部放置引脚配置表，列出PA/PB、封装脚、PINCM、LaunchPad接点、方向、电气模式、初值、空闲/有效状态和去向。
- 通信按物理信号→GPIO软件实现→硬件寄存器→中断/队列→DMA分层。完整C、配置、启动文件、链接文件和中文注释一起提供。
- 支持可暂停、单步和改值的时序/状态演示；源码参考与按文件保存的手敲区并排。
- 学习位置、节点、笔记、复习与引脚核对沿用本地档案；代码草稿另存文件。原有档案不重置，内容更新按课程revision提示复核。
- {docs}份TI/Toshiba官方PDF、固定提交的TI SDK头文件与DriverLib源码、官方示例和离线配图。硬件参数未知处明确留待核对。

打开方式仍为开始学习.exe或开始学习.cmd。打开后选“手敲工程”或“编码器小车”。本次沿用启动入口，运行验证通过随附Node启动网站服务完成；没有新增EXE启动测试。

## 一节课怎样走完

1. 先读顶部固定引脚表，展开资源、未用脚初始化和上电核对。
2. 按断电接线步骤逐线核对，不并接两个推挽输出，也不把普通GPIO接5V。
3. 运行默认完整工程，建立能复现的基线；构建只产生文件，不自动烧录。
4. 用本步解释与动画理解位序、时钟、寄存器和状态，再逐行手敲。
5. 下载草稿到对应源文件，重新构建；CCS加载ELF并Resume。
6. 用串口、调试变量、示波器或仪表观察课内指定结果，记录真实证据。
7. 保存节点、笔记和草稿。读完动画或编译通过都不自动等于硬件通过。

## 已落实的通信与系统实验

UART包含GPIO逐位发送、位中心采样接收、寄存器分频/FIFO轮询、中断环形队列与DMA。软件收发例明确只验单字符，不能承诺连续流不丢失；硬件路线承担连续接收。

I²C包含软件开漏、START/STOP、7位地址、ACK/NACK、时钟拉伸超时和Repeated START。i2c_one_board通过PB2→PA31、PB3→PA28，在一块LP上连接软件控制机与I2C0目标；预期写入0x55、读回0xA5。另提供匹配的双板控制/目标完整工程。

SPI包含GPIO Mode0外部自环、硬件内部自环和双板控制/目标。双板片选控制PB6→目标PB17，时钟PB9、PICO PB8、POCI PB7；方向与模式逐项列明。软件例与硬件例分别构建。

MCAN包含消息RAM、帧字段、过滤与内部回环，以及需要真实收发器/对端ACK的外部路线。不会把CAN_TX/RX当作CANH/CANL，也不把软件位翻转描述为可靠CAN FD实现。

DMA块搬运逐项核对Flash→SRAM的16项32位数据、地址递增、数量、触发、IRQ与逐项验证；UART DMA另按固定长度和缓冲所有权解释。

低功耗例按实际源码使用TIMG0/TIMG8，分别核对时钟与LED节奏。芯片电流测量与功能验证分开，说明J101隔离、板载负载及调试影响。

WWDT分为健康约300ms、过早约50ms、超时约700ms三工程；周期500ms、闭窗125ms。明确0xA7是重启计数器，正常健康程序不应周期性复位MCU。口令寄存器采用规定的32位写法。

Flash例独立application.ld把应用限制在前4KiB，为官方样例0x1000擦写区留空；代码增大越界时会链接失败，不能悄悄覆盖应用。ADC、DAC、比较器、OPA、GPIO、计时和捕获均有完整对应工程。

## 小车16关与固定资源

用户确认实物：TI LaunchPad＋绿色TB6612扩展板＋轮趣MG310霍尔编码器。额定电压、模块型号/逻辑VCC/STBY接法、编码器线序/输出电路与机械参数仍未知。教材不填第三方PPR、减速比或线色。

16关依次为：识别电源/六线→TB6612真值表→冻结资源→无VM测GPIO→双PWM波形→单轮架空→驱动封装→单编码器AB→四倍频查表→双轮符号→CPR/轮径标定→10ms测速与非阻塞日志→单轮P→双轮PI→累计距离差校正→故障停机与项目验收。

{pin_table}

另保留PA19/PA20 SWD，避开PA18默认BSL入口；TIMG0只做双PWM，TIMG6只做10ms内部节拍，UART0保留日志。两轮采用GPIO双边沿解码，共用GROUP1先分发到GPIOB再读/清事件；不虚构第二套硬件QEI。

motor.c明确区分standby、short brake、coast，先设置STBY低再配置其他线。PWM为20kHz，0%/100%明确处理；切换复用后给足一个周期再使能驱动。encoder.c用16格状态表、非法跃迁计数和成对原子快照；controller.c用独立左右PI状态、限幅、抗饱和和输出爬坡；logger.c非阻塞发送六列CSV，不在ISR里打印。

主程序默认不自跑；确认电气条件和标定后重新编译，先释放再按S2接受启动。s停机，g保持通信，c仅在停止时清故障。默认1s通信保持超时、单次2s运行上限；周期失约、非法跳变和边沿率超预算会停机。第16关另有“输出≥100‰且连续500ms无边沿”异常停机，阈值必须与最低速度/CPR核对。没有电流、电压、温度采样硬件，不能据此声称检测全部堵转或电气故障。

直线外环先把各轮计数换成毫米，再比较累计距离；修正目标速度，内环跟踪。它不能消除打滑、装配和地面带来的绝对航向误差。参数与实车验收仍由真实记录完成。

## 官方依据与本版纠错

引脚与复用以MSPM0G3507数据手册、TRM和LP原理图为依据；芯片/板卡/SDK版本分别列明。已核对PA12=J4.32、PA13=J4.31，PB6=J2.13、PB7=J2.14、PB8=J2.15、PB9=J1.7。PA21经R3默认接地；PA23有C8去耦，R22未焊，不是默认直通排针。原始README和许可证保留，差异直接标出。

TB6612按Toshiba原表区分VCC、VM、工作范围、输入门限和四种控制模式。MG310缺少对应批次官方电气资料时不猜测。PI与速度反馈原理另参照TI官方电机应用笔记与PI文章；其中C1104的引脚、功率级和电流环没有直接移植到本车。

来源入口见[官方资料索引](官方资料索引.md)。SDK固定提交：20807db79aa17b49f87ab8ec87f6b6d63ee2cb32。源码是TI原例还是本站教学代码，在工作台与工程说明中分别标明。

## 保存、备份与版本

数据/学习记录.json沿用schema=1及版本冲突保护。课程ID不变；改写操作含义时revision=2，旧笔记、附件与历史检查不删除，更新课的新步骤单独核对。

数据/代码草稿/课程ID/哈希.json按文件独立保存，含正文、修订号和时间；临时文件同步后原子替换。旧页面提交旧版本会被拒绝，当前输入留在页面，可先下载再刷新。草稿每10个版本保留旧稿备份；这不替代完整数据目录备份。

进度JSON导出不包含草稿正文或附件二进制。完整迁移应复制整个教程目录；至少备份“数据”和“备份”。所有验证使用“验证”里的独立档案；本次没有把测试节点、测试代码或测试参数写入正式档案。

## 软件与构建验证

{compiled}/{count}个工程已通过Arm GNU 14.3.Rel1的Cortex-M0+编译与应用链接，产生ELF/BIN/MAP。另用明确标为测试的标定值编译小车第16关，覆盖默认待机参数会被优化移除的闭环路径；这些值不代表MG310实际参数，测试固件不得用于实车。

TI原始DriverLib在该编译器下存在已记录的未用参数/枚举路径相关警告；未悄悄修改其实现。本站自写源文件按Wall/Wextra/Werror检查。完整编译日志、源码哈希、向量表与内存边界检查结果见验证目录。

本地服务与数据检查{tests['passed']}/{tests['total']}通过。浏览器另外完成{browser_count}项检查，包含顶部引脚表、整车预留表、笔记/草稿重载恢复、PI单周期、编码器正反转/非法跃迁，以及I²C/SPI重来后选项与时序一致。浏览器截图与记录单独保存：验证/浏览器验证V2.json。

{checks}

没有连接真实开发板、电机或仪器，没有执行实机烧录、转动、精度或功耗验收。网页教学模型、交叉编译与实物运行分开标注。

## 工程清单

本地完整构建覆盖本轮裸机实验与16关小车。起步、官方FreeRTOS和综合课程保留对应SDK导入路线；首次CCS/XDS110环境按起步课准备。

{inventory}

## 开发者维护

运行网页只需要随附Node组件。内容维护用scripts/build_practice.py；参考工程生成用scripts/make_firmware.py，会覆盖本站生成的参考源文件，维护前先备份你改过的工程。构建用runtime/node.exe scripts/build_firmware.mjs --all；闭环编译覆盖用--configured-check；验证用scripts/verify.mjs；最后生成内容和报告。

不要把测试档案复制到正式数据。改变公共驱动或配置后必须重编译受影响工程；源码哈希不匹配时不把旧的“构建通过”继续当作新代码证据。具体维护流程见[开发者维护说明](开发者维护说明.md)。
'''
save('改造报告.md',report);save('建设报告.md',report)
css='body{margin:0;background:#0e0c12;color:#eee4f1;font:15px/1.9 "Microsoft YaHei",sans-serif}main{max-width:1100px;margin:auto;padding:45px 25px}h1{font-size:38px}h1 span,a{color:#ff6187}h2{margin-top:35px;border-top:1px solid #493044;padding-top:25px}p,li{color:#baa9c4}table{width:100%;border-collapse:collapse;font-size:12px}td,th{text-align:left;vertical-align:top;border-bottom:1px solid #3b293e;padding:11px}th{background:#251723}.stats{display:flex;gap:30px;flex-wrap:wrap;padding:25px;border:1px solid #6a2f48;background:#291725;border-radius:12px}.stats b{display:block;font-size:33px}.table{overflow:auto}img{width:100%;border-radius:12px}small{color:#9e86ac}code{color:#ffc5d6}.links{display:flex;gap:20px;flex-wrap:wrap}'
rows=''.join('<tr><td>'+html.escape(name)+'</td><td>'+html.escape(p['officialExample'] or '本站教学代码')+'</td><td>'+('通过' if p['compiled'] else '待重新构建')+'</td></tr>' for name,p in ps.items())
doc=f'''<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>MSPM0G3507 第二版改造报告</title><style>{css}</style><main><small>OFFICIAL SOURCES / LOCAL LEARNING / 2026.10.26</small><h1>MSPM0G3507<br><span>从寄存器，到编码器小车</span></h1><p>引脚表前置、逐行代码、时序单步、独立手敲草稿与16关小车实践已接入。请双击当前文件夹的开始学习.exe或开始学习.cmd。</p><div class="stats"><div><b>{len(cs)}</b>课</div><div><b>{steps}</b>节点</div><div><b>{count}</b>完整工程</div><div><b>{compiled}/{count}</b>ARM构建</div><div><b>{tests['passed']}/{tests['total']}</b>本地检查</div></div><h2>入口与文档</h2><div class="links"><a href="改造报告.md">完整改造报告</a><a href="使用说明.md">使用说明</a><a href="保姆级实践教程.md">逐步实践手册</a><a href="完整教程.md">全课程文字版</a><a href="官方资料索引.md">官方来源</a><a href="开发者维护说明.md">维护说明</a></div><h2>学习页面</h2><img src="手敲工程预览.png" alt="完整源码与持久化手敲区实际页面"><h2>引脚配置前置</h2><img src="小车引脚预览.png" alt="小车课程顶部引脚配置表"><h2>小车学习路线</h2><img src="小车课程预览.png" alt="16关小车课程入口"><h2>内容与工程</h2><p>UART、I²C、SPI、CAN按底层信号与完整工程分别讲解；DMA、低功耗和WWDT有独立实验证据点。PWM、SysTick、ADC、DAC、比较器与OPA使用对应工程，避免把小车初始化混入其他课程。</p><p>MG310已确认霍尔版；模块VCC/STBY、电机额定电压、编码器线序/电气与机械参数仍待实物核对。小车默认待机，按16关逐步确认后再运行。未进行真实开发板或电机验收。</p><h2>来源与保存</h2><p>{docs}份TI/Toshiba官方PDF与固定SDK快照保存在本地。原始文档和源码保留；教学代码单独标明。节点、笔记与草稿长期写入本机文件；迁移时带上整个文件夹。</p><h2>工程构建清单</h2><div class="table"><table><tr><th>工程</th><th>来源</th><th>ARM编译链接</th></tr>{rows}</table></div><h2>验证范围</h2><p>{compiled}份完整工程通过ARM编译与链接，小车闭环另做测试参数编译覆盖；{tests['passed']}项本地数据与资源检查通过。浏览器另完成{browser_count}项交互核对。真实接线、烧录、功耗和车辆直线精度需要学习者按教程实际记录。</p><small>第一版文档保存在备份/第一版文档保留；正式学习记录未被测试档案覆盖。</small></main></html>'''
save('改造报告.html',doc);save('建设报告.html',doc)
save('开发者维护说明.md',f'''# 开发者维护说明

## 目录与职责

| 目录/文件 | 用途 |
|---|---|
| web/app.js、styles.css | 原学习应用、路由、节点/笔记与全站资料 |
| web/practice.js、practice.css | 引脚前置、时序模型、源码/草稿工作台 |
| web/content/course.json | {len(cs)}课、{steps}步骤，稳定ID与revision |
| web/content/practice.json | {count}工程的完整参考代码、审查与构建证据 |
| server.mjs | 仅本机服务、原子保存、版本冲突、附件及静态资源 |
| 数据 | 正式用户记录、附件、代码草稿；维护脚本不得重置 |
| 手敲工程 | 完整C、配置、启动/链接、构建入口、跟做说明与源代码ZIP |
| 固件依赖/SDK | TI固定提交的设备头文件/CMSIS/DriverLib源码 |
| 验证工具/arm-gnu | 随附Windows x64交叉编译器 |
| 验证 | 独立测试数据、构建日志与测试参数；不得当作正式档案 |

## 维护顺序

1. 先备份数据、备份目录，以及用户改过的手敲工程。make_firmware.py会重建参考代码，不能在未保留修改时直接运行。
2. 编辑内容源scripts/build_practice.py、界面web/practice.js或公共C文件。保留课程ID；更改操作含义时提升revision，不能替用户标记实机通过。
3. 需要重建参考工程时：python -X utf8 scripts/make_firmware.py。不要无缘由重跑它覆盖已手改源码。
4. 编译全部：runtime/node.exe scripts/build_firmware.mjs --all。单个工程把--all换为工程名。
5. 小车闭环编译覆盖：runtime/node.exe scripts/build_firmware.mjs --configured-check。只用合成值覆盖编译路径，输出在验证目录，不可烧录。
6. 生成内容：python -X utf8 scripts/build_practice.py。它按源文件哈希判断构建证据，不修改用户记录。
7. 软件验证：runtime/node.exe scripts/verify.mjs。始终用独立数据/备份目录。
8. 生成报告：python -X utf8 scripts/build_delivery_report.py。浏览器检查后保存截图/验证记录。

源码包不重复打包大型运行组件。独立打包整站时必须保留runtime、固件依赖和验证工具。网站运行无需Python；Python与PyMuPDF只用于内容维护和PDF页数核对。单工程重编译会保留相同工具链下其他工程的独立编译证据。

## 持久化与兼容

进度API保留schema=1。更新课程保留旧节点和笔记；新的检查、题目和验收记录带内容修订号，防止旧内容自动通过新要求。

草稿API用课程ID＋文件键隔离，文件键先哈希再落盘；PUT/POST带当前令牌与baseRevision。草稿和进度各有版本，互不覆盖。JSON进度导出不包含草稿正文和附件二进制；完整备份整个数据目录。

网站更新后先用停止学习服务.cmd正常停止旧服务，再重新打开开始学习入口，使后端新接口生效。不要按名称批量结束系统Node进程。

## 已确认的特殊点

- PA18是默认BSL高有效脚，PB18不是；实际入口仍受启动配置与时序约束。
- PA0/PA1开漏、VCORE专用电容、SWD PA19/20、VREF及板载负载限制保留在引脚档案。
- PB9在J1.7；PB6/7/8在J2.13/14/15。PA12/13在J4.32/31。
- 双轮主线用GPIO正交解码；GROUP1先读来源再处理GPIOB；TIMG8不被虚构成两套QEI。
- WWDT健康版不应周期复位MCU，0xA7只重启计数。
- Flash实验区0x1000通过项目专用链接文件从应用空间分离。
- 小车默认硬件确认与标定值为0。实际电气与机械参数必须有厂家依据/实测，不能套GMR参数到霍尔版本。
''')
# 基础生成器保留全书内容；补上本版总览与前置引脚矩阵。
book=(R/'完整教程.md').read_text(encoding='utf8')
book=f'# 第二版：{len(cs)}课 / {steps}节点 / {count}工程\n\n'+book
save('完整教程.md',book)
index=(R/'官方资料索引.md').read_text(encoding='utf8')
index=index.replace('资料查阅与保存日期：2026-10-25。','资料查阅与保存日期：2026-10-25至2026-10-26。')
index+='\n\n## 本地构建工具与教学代码\n\nArm GNU Toolchain 14.3.Rel1，官方来源：https://developer.arm.com/tools-and-software/gnu-toolchain 。本次存档下载地址为 https://armkeil.blob.core.windows.net/developer/Files/downloads/gnu/14.3.rel1/binrel/arm-gnu-toolchain-14.3.rel1-mingw-w64-x86_64-arm-none-eabi.zip 。\n\n手敲工程中标注“本站教学代码”的C实现由本项目编写，硬件事实依据官方原文，不冒充TI/Toshiba发布的完整小车例程。MG310未知参数不使用第三方资料代填。\n'
save('官方资料索引.md',index)
print('第二版报告、全书、使用说明和维护说明已更新')

# Keep the current V3 guides after historical report generation.
if (R/'web/content/teaching.json').exists():
    runpy.run_path(str(R/'scripts/build_v3_report.py'))
