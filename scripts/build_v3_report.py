"""Rebuild V3 guides/reports from the current content; never touch learning records or C sources."""
from pathlib import Path
import json, html, re, zipfile, sys

R = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(R / 'scripts'))
from handwrite_plan import plan_markdown as PLAN_MD  # noqa: E402
read = lambda p: json.loads((R / p).read_text(encoding='utf8'))
courses = read('web/content/course.json')
projects = read('web/content/practice.json')['projects']
sources = read('web/content/sources.json')
docs = sum(bool(s.get('local', '').endswith('.pdf')) for s in sources if s.get('local'))
steps = sum(len(c['steps']) for c in courses)
GUIDES_ONLY = '--guides-only' in sys.argv
save = lambda p, s: (R / p).write_text(s, encoding='utf8') if not GUIDES_ONLY or p == '保姆级实践教程.md' else None

usage = f'''# MSPM0G3507 学习网站 · 第三版使用说明

双击 **开始学习.exe**，备用入口是 **开始学习.cmd**。已经打开的网站按 Ctrl+F5 刷新。网站在本机运行；保留整个教程文件夹。

## 学习入口

侧栏只有七项：学习首页、学习路线、引脚与限制、原理演示、我的记录、资料与术语、设备与设置。

“学习路线”包含全部{len(courses)}课、{len(projects)}个完整工程。UART必学只保留连续两节：u02底层发送U，f08真实回显并查询板载S2；软件逐位、中断队列和DMA留作选修。小车作为主线基础后的综合项目展开{sum(c["id"].startswith("car") for c in courses)}关；I²C、SPI、CAN、ADC、DMA、RTOS可按需要进入拓展分支。小车前置提示提供补课链接，也允许提前阅读。

原来的 #practice、#car、#glossary、#trouble 入口保留兼容。原理演示索引进入课程共用的动画，可返回课程。资料与术语统一查询官方文档、术语、勘误、示例；目前本地有{docs}份官方PDF，页面数量按内容统计。

## 每课跟做顺序

1. 本课实物配置：先清点名称、数量、用途、必需或选配、电气条件。
2. 引脚配置与接线：核对MCU脚、封装脚、PINCM、排针、方向、初值和资源；查看官方配置实际驱动的未用脚。
3. 引脚作用与雷点补充：读清信号、启动、调试、开漏、电源及板载占用条件。
4. 底层原理与动画演示：看数据位置、执行者、寄存器状态、代码和波形的同步变化。
5. 手敲工程与实机操作：先看每个文件的来源，只在“本课手敲”文件中练习；编译后下载到实物验证。
6. 学习记录、笔记与验收：记录板型、跳帽、参数、日志、照片和测量结果，再完成复习题及验收。

## 动态UART示范

在学习路线先打开“UART必学①”u02。开发板每半秒经UART0发送0x55，电脑终端看到U；这节只做发送，不要求电脑输入。动画观察字节从CPU经TXDATA写入口进入发送缓冲、内部串行器，再到TX引脚和接收端。内部串行器是功能示意，没有虚构软件可读的寄存器地址。

使用播放、暂停、回退、单步、重置和速度控件；将鼠标移到状态位、数据部件或代码上查看说明，点击源码入口定位完整文件。u02默认情景对应真实周期发送U；连续字节、缓冲已满、接收未读和错误是清楚标明的教学推演。关键现象是TXFE=1而BUSY=1：缓冲已空，字符仍在发送。

9600、8N1每位理论约104.17μs，一帧约1.0417ms。教学播放有意放慢；CPU访问事件与串行位时间分开。BUSY也包含接收活动；线路为高可能是数据1、停止位或空闲。

UART DMA依照现有工程演示固定RXDATA源、gRxPacket[4]目标、字节步进及UART DMA_DONE_RX完成事件。课程动画是教学模型，不连接开发板。

第一次学硬件时，先读动画前“先看谁在做，再跟着数据走”的说明。CPU是执行C程序的部分，外设是按配置独立工作的硬件，寄存器是程序与硬件交互的入口，FIFO是先进先出的缓冲队列。移动的标记会注明是数据、电平、控制还是通知；程序发出请求和线路实际完成传输是不同步骤。

观察时按“谁在做 → 数据现在在哪 → 发生了什么变化 → 对应哪句代码”四个问题单步前进。鼠标移出部件后恢复当前步骤代码，避免把悬停查看的初始化语句误当成正在运行的语句。

每课动画后有“顺着本课源码，再向下一层”。这里先说明本课重点、底层处理链和一个检查问题，再提供可定位到完整源码真实行的入口；调用DriverLib后，还可以继续打开对应官方实现。硬件自己工作的步骤会明确说明没有一条CPU逐位执行的C语句。

第二节f08继续使用同一块开发板、BUSCLK 32MHz、16倍过采样、9600 8N1。电脑发A，板子真实回A；电脑发问号，板子读取S2/PB21并返回KEY和COUNT。终端须关闭本地回显；这节用主循环轮询接收，不使用UART中断。波形时间是9600标称示意。DMA选修工程搬完后仅亮灯提示，数组仍需自己核对；新一批接收需要按源码重装并使能。

## 草稿怎样运行

参考工程和网页草稿分开保存。每课的手敲清单分三栏：**本课新敲**才需要从空白处打一遍（带行锚点，只重写锚到的那几行），**照抄生成**整段复制（许可证头、include、SYSCFG_DL_init()、外设参数初始化、引脚PINCM常量、SysTick/NVIC样板），**只读懂**认得即可（*_INST、*_PIN、*_IRQHandler、CHAN_ID 这类生成标识符，以及ISR分派骨架和等待循环）。文件标签分为本课手敲、已提供、自动生成和图形配置。打开本课文件后先载入完整底稿，只重写清单中的段落，保留许可证、包含文件和其他函数；不能用单个函数片段覆盖整个C文件。.syscfg 在 CCS/SysConfig 图形界面配置，ti_msp_dl_config.c/.h 由工具生成、只读核对；这两个文件里的导读已单独放进同目录的 ti_msp_dl_config.阅读对照.md，改配置重新生成也不会丢。旧草稿仍保存在本机，非本课手敲文件的旧草稿只读并可下载。草稿约0.8秒自动保存，Ctrl+S可手动保存。

下载当前草稿，先备份你修改过的工程，再替换相应手敲 C/H 文件；双击该工程“编译本工程.cmd”，在CCS连接MSPM0G3507/XDS110，用Load Program加载build下的.elf并Resume。该编译入口只使用目录里已有的 ti_msp_dl_config.c/.h，不运行 SysConfig。修改 .syscfg 后，先用装有对应 TI SDK/SysConfig 的 CCS 工程重新生成配置代码，再构建。网页不会自动把草稿烧录到板上。DriverLib实现可在完整工程区域继续打开查看。

## 记录与恢复

“看过原理”“编译通过”“实物验收通过”分别记录。动画播完不能自动标记实物成功。单纯布局改动不清除原来的完成记录；新增要求提供复核提示。

节点、步骤、笔记、参数和动画暂停位置保存在 **数据/学习记录.json**。动画重新打开时恢复为暂停。笔记正文只在课末有一个入口；图片与TXT附件仍在 **数据/附件**；代码草稿仍按课程和文件保存在 **数据/代码草稿**。

“我的记录”支持立即备份、导出、导入和恢复。JSON档案包含文字和附件索引，不包含草稿正文和附件二进制。完整备份至少复制整个“数据”和“备份”文件夹；迁移建议复制整个教程文件夹。

## 实物条件

主线接线适用TI官方LP-MSPM0G3507 / MSPM0G3507SPMR / LQFP64。其他板卡先按板厂原理图核对。PA18涉及默认BSL条件；PA19/PA20保留SWD；PA0/PA1注意开漏；VCORE是专用电容节点；PA21/PA23注意板上参考连接。

MG310电机额定电压、编码器供电和线序、模块VCC/STBY实际接法、减速比、CPR和轮径仍需厂家资料或实测。小车继续使用GPIO AB相解码，不把概念参考g06变成两套硬件QEI。默认硬件确认和标定值保持0，未核对前保持待机。

详细的动画设计、扩展顺序和验收边界见“第三版动画与课程设计.md”。
'''
save('使用说明.md', usage)

maintenance = '''# 第三版开发者维护说明

web/app.js负责七项导航、统一路线、六段课程模板、资料搜索与学习记录；web/styles.css负责布局。

web/practice.js保留引脚审查、完整参考文件和按文件草稿，接入web/signal-engine.js与signal-engine.css。UART引擎用同一事件对象同步数据、执行者、状态、代码和波形，始终暂停恢复，减少动画时使用状态切换。web/peripheral-scenes.js提供DAC、比较器、OPA、时钟、Flash和RTOS的源码事件；其他外设共用动态路径、回退及保存层。PI回退保留最近60步，重新打开后也可继续回退。

scripts/curriculum_review.py保存逐课知识题、参数实验与事实校订，由build_teaching.py调用；不得改变课程/步骤/工程/前置键。scripts/curriculum_identity.json及verify_curriculum.mjs守住本次冻结关系。

历史题目保存在scripts/curriculum_quiz_legacy.json。题目版本独立于步骤版本。学员再次答题时，页面保留旧题的选择，按当时的选项解释。课程总览与完整手册按teaching.json中的课程ID顺序生成。

scripts/build_teaching.py是结构化器材、前置、章节映射、引脚解释和场景配置的生成源；web/content/teaching.json提供主线、小车和拓展顺序；course.json保留稳定课程ID、步骤键、工程键和revision。路线与下一课必须使用同一顺序。

## 内容更新

先保留用户自行修改过的C和配置。仅整理教学数据时运行 python -X utf8 scripts/build_teaching.py，不要重跑make_firmware.py覆盖参考工程。build_course.py和build_practice.py已接入第三版元数据生成；维护时仍以最终build_practice.py结果为准。

python -X utf8 scripts/build_v3_report.py按当前内容生成使用说明、跟做手册与报告，不修改用户记录或C文件。历史build_delivery_report.py结束时也会刷新第三版报告。第三版专用报告不引用第二版浏览器检查作为本次证据。

## 检查

runtime/node.exe scripts/verify.mjs验证服务器、附件、草稿、备份、恢复及现有固件证据，使用独立测试档案。

runtime/node.exe scripts/verify_v3.mjs验证第三版数据、页面模板、旧链接和动画模型。它是无浏览器检查；真实浏览器外观仍需人工验收。测试输出保存在验证目录，不能当作正式学习记录。

runtime/node.exe scripts/verify_animation_runtime.mjs使用验证工具/界面核验中的离线DOM解析器和虚拟时钟，操作所有动画课程及可选场景，检查播放、暂停、回退、重置、参数、真实部件端点及代码路径。它不启动浏览器，也不写正式学习档案。使用--course时输出带课程后缀的局部报告，不覆盖全量结果。

python -X utf8 scripts/verify_diagram_fit.py核对接线图字形边界；先跑全量动画运行检查，再运行python -X utf8 scripts/verify_animation_text_fit.py核对采集的动画框中文字。SVG接线图必须调用build_teaching.py同一套实际字宽换行与行高计算，不用截断或裁切隐藏溢出。

python -X utf8 scripts/verify_handwrite_fit.py核对三栏手敲清单的文字边界：静态检查新样式里没有text-overflow/line-clamp/文本盒overflow:hidden/多余的white-space:nowrap，再用本机Microsoft YaHei与Consolas真实字形宽度，把清单里每段真实文字放进320px视口下最窄的盒子。宽度模型写在脚本顶部并输出到验证/手敲清单文字边界核验.json，假设变了必须同步改。

scripts/handwrite_plan.py是逐课手敲清单的唯一来源，清单分三栏：new（本课新敲，带行锚点与逐符号定位目标）、copy（照抄生成，不考默写）、read（只读懂）。行锚点与符号目标都用源码片段声明，构建时解析成真实行号并要求片段在该文件里唯一出现，找不到或重复就直接报错；不允许清单和源码悄悄脱节。TI派生工程的锚点集中在TI_CORE，SysConfig等价块集中在COPY_EQUIV，符号定位由resolve_target按“宏→函数定义→typedef→声明行”的顺序解析。

手敲清单的交互：卡片里不再挂“打开某文件”的整文件链接；文件名只作标识，右侧每个符号是一个按钮，点一下自动切到对应文件、滚到该符号的定义行区间、把那段真实源码打成激光红（连注释和关键字一起变红），同时把手敲区临时只读；仅在草稿存在唯一相同片段时选择，空白、重复和改写片段保留原选择并提示核对。按任意键或点别处即恢复原色，整个定位过程不写入草稿，所以不会覆盖已经手敲的内容。跳转用的class是.plan-jump与data-pr="spot"，落点样式是.code-line.code-spot；reduce-motion时只剩静态红条，不做脉冲。

scripts/handwrite_notes.py存放逐行注释：键是（文件, 行号），值是该源码行的完整中文注释。网页在每个“本课新敲”下面渲染一个可折叠的“逐行注释版”，一行真实源码配一行完整注释，锚点行加底色标出。构建时有两条硬约束：凡是要渲染的源码行必须有注释，缺一条就让构建失败；注释表里也不许有多余的键，源文件增删行导致行号错位会让构建立刻失败，而不是把注释悄悄贴到别的行上。上下文宽度是锚点前后各2行，纯结构行（只有括号和分号）不要求注释。整段手敲项篇幅较大，不另做逐行注释，改由完整参考区源码自带的注释承担。

runtime/node.exe scripts/verify_rectification.mjs是R01～R21的动画与手敲区语义校验：不只验证“能跑”，还验证引脚归属、电平因果、协议时序和字节数与真实固件一致。它要求练习.js的动画事件带spi与i2c载荷；这些字段只供校验读取，不改变任何画面。R09的字节数先从未改动的mpu6050.c里读出再和动画比，R10要求每位三拍、8个时钟、最高位先发、上升沿采样、片选全程低、且ID字节必须标为待实测而不预填假值，R17把手敲清单的行锚点、照抄行范围、生成标识符读表逐条对回源码。新增动画细节时必须同步改断言，不允许把断言放宽来换绿灯。脚本覆盖语义验收.json前会先写一份同目录的语义验收.json.prev。

手敲区是“透明文字textarea + 背后同尺寸pre高亮”的叠层：pre负责上色（复用同一套.syntax-*类），textarea负责光标、选区、输入法和撤销。两层必须逐项一致——font、padding、white-space、tab-size、border、box-sizing、letter-spacing。verify_handwrite_fit.py会解析practice.css并逐项比对这七个度量，声明不一致直接报错，因为任何一项差一点都会让文字和光标错位。scroll事件不冒泡，所以滚动同步监听直接挂在textarea自身，不能用document的捕获阶段（离线核验环境也不支持捕获）。

手敲区的自动补齐全部本地化：候选词表来自本工程真实源码（宏、函数、DL_*接口）、配置生成宏、本课点名要写的符号和C关键字，不联网也不引第三方库。前缀2字符以上自动弹，Ctrl+Space强制全量；上下键选择、Enter或Tab接受、Esc关闭。函数候选接受时自动补一对括号并把光标停在括号中间，宏和常量只插名字。Tab只在弹层打开时被拦截，否则保持原有的插入4空格；定位锁定期间不弹候选。

点击清单里的行号或符号会跳转并用激光红标出目标行，同时把手敲区临时只读，唯一匹配时选择对应文本；未匹配时不得按源码行号猜选区。按任意键或点别处只摘掉颜色，页面、参考区、手敲区全都停在落点，绝不退回点击前的位置——这是明确契约，不要改回“退出时还原滚动”。要防的只有两件事：focus把页面带到手敲区、setSelectionRange把textarea滚走；两者都在原地写回。R19专门守这条，R20守高亮叠层与滚动同步，R21守补齐与Tab互斥。

scripts/extract_generated_notes.py把注入到ti_msp_dl_config.c里的教学注释搬到同目录的ti_msp_dl_config.阅读对照.md，生成文件恢复成SysConfig原样（可逐字节对照SDK快照）。生成文件的头写着DO NOT EDIT，任何人真的在CCS里重新生成都会冲掉注进去的注释，所以不能把导读写在生成文件里。脚本幂等；改了生成快照后要重跑，并重新编译刷新验证/固件编译结果.json里的哈希。

scripts/animation_depth.py为每个动画课程提供经审查的重点、概念链、检查题、范围及真实源码行入口，由build_teaching.py生成；新增动画课程如果没有逐课条目会报错。verify_animation_depth.mjs检查全部源码行与SDK链接，verify_uart_deep.mjs、verify_peripheral_depth.mjs、verify_extra_depth.mjs分别检查UART、核心外设和模拟/时钟/RTOS的具体原理约束。不能用运行成功替代这些语义检查。

UART路径使用明确的cpu、txWrite、txBuffer、rxBuffer、dma等部件ID。配置动作不画成一个字节，读取状态返回CPU，回显写入TXDATA；软件GPIO收发不经过硬件UART寄存器。外设flow.kind分别表示数据、控制、电平、计算结果和通知。新增场景要显式说明执行者、目的地及原因。

源码改动后才需要按原维护流程编译。此次教学布局与动画调整没有改动固件C、工具链或原有学习数据。编译证据不能代替真实开发板验收。

## 数据与硬件约束

学习档案继续schema=1；保留课程、工程和代码文件键，不以布局更新提升revision或重置旧完成状态。动画参数和暂停位置放在对应课程节点，导出和恢复随原档案一起进行。

源码草稿与学习档案分别保存，完整备份整个数据目录。禁止把动画结束写成实物通过。

官方依据优先使用匹配版本的本地PDF、原理图和SDK源码。TXFE见SLAU846E第1304页、BUSY见第1305页、四格FIFO见第1244页。TXDATA是写入口；UART DMA实际为gRxPacket[4]，完成事件来自UART0 DMA_DONE_RX。保留MG310/VCC/STBY等待核对条件。
'''
save('开发者维护说明.md', maintenance)

book = '# MSPM0G3507 保姆级实践教程（第三版）\n\n按六段流程跟做。课程顺序与步骤键保持原样；通信七课改用GY-521或W25Q64实物，编译与实测分开记录。\n\n'
project_guides = {}
for c in courses:
    start = len(book)
    t = c.get('teaching', {})
    book += f"\n## {c['title']}（{c['id']}）\n\n{c['subtitle']}\n\n"
    book += '### 1. 本课实物配置\n\n'
    for e in t.get('equipment', []):
        book += f"- {e.get('name', '')} × {e.get('quantity', 1)}：{e.get('purpose', '')}；{e.get('electrical', e.get('interface', '按本课条件核对'))}。\n"
    book += '\n### 2. 引脚配置与接线\n\n'
    if c.get('pinPlan'):
        book += '| 信号 | MCU / 封装 / PINCM | 板上接点 | 模式 / 初值 | 实际连接 |\n|---|---|---|---|---|\n'
        for p in c['pinPlan']:
            book += '| ' + ' | '.join(str(x).replace('|', '/') for x in [p['signal'],f"{p['pin']} / {p['package']} / {p['pincm']}",p['header'],f"{p['mode']} / {p['initial']}",p['to']])+' |\n'
    else:
        book += '本课按正文核对实物、供电和调试通路；不凭阅读步骤额外驱动引脚。\n'
    book += '\n资源：'+'；'.join(c.get('resources', []))+'。\n\n### 3. 引脚作用与雷点补充\n\n'
    for p in c.get('pinPlan', []):
        book += f"- {p['pin']}：空闲{p['idle']}；有效{p['active']}。{p.get('extra', '')}\n"
    for p in c.get('preflight', []): book += '- '+p+'\n'
    book += ('\n### 4. 底层原理与源码追踪\n\n本课按下方状态处理、诊断调度和精确源码入口学习；没有能够代替实车时序测量的动画。\n\n' if c['id']=='car17' else '\n### 4. 底层原理与动画演示\n\n打开课程第四段的共用动画。先预测下一步，再单步观察数据、状态、代码和波形，最后解释原因；参数与恢复位置仅代表教学演示。\n\n')
    depth = t.get('animationDepth')
    if depth:
        book += depth['focus']+'\n\n'
        for item in depth['chain']: book += '**'+item['title']+'**：'+item['body']+'\n\n'
        book += '暂停后试着解释：'+depth['checkpoint']+'\n\n'
        book += '源码追踪入口（网页中可直接定位）：\n\n'
        for a in depth['anchors']:
            prefix='手敲工程/' if a['fileKey'] else '实验工程/'
            book += '- `'+prefix+a['name']+'` 第'+str(a['line'])+'行：`'+a['symbol']+'`。\n'
        book += '\n演示范围：'+depth['scope']+'\n\n'
    if c['id']=='c02': book += '真实路径：UART RXDATA固定源 → gRxPacket[4]逐字节递增目标 → UART0 DMA_DONE_RX完成事件。\n\n'
    book += '### 5. 手敲工程与实机操作\n\n'
    if c.get('practice'):book += f"完整工程：手敲工程/{c['practice']}。下载草稿后替换对应源文件，双击编译入口，再在CCS加载本工程ELF。\n\n"
    if c.get('practice') and c.get('handwritePlan'):
        book += '**本课手敲清单（三栏）**\n\n' + PLAN_MD(c['handwritePlan']) + '\n\n'
    for i, s in enumerate(c['steps'], 1):
        book += f"**步骤{i} / {s['key']}：{s['title']}**\n\n{s['body']}\n\n预期：{s['expected']}\n\n"
        if s.get('code'):book += '```c\n'+s['code']+'\n```\n\n'
        if s.get('fail'):book += '排错：'+s['fail']+'\n\n'
    book += '### 6. 学习记录、笔记与验收\n\n记录实际板型、引脚、跳帽、编译和测量结果；附上照片、波形或日志。分开确认看过原理、编译通过、实物验收。\n\n'
    book += '复习题：'+c['quiz']['q']+'\n\n'
    book += '\n'.join('- '+s for s in c['criteria'])+'\n\n'
    if c.get('practice'): project_guides.setdefault(c['practice'], []).append(book[start:])
save('保姆级实践教程.md', book)
for key, chapters in project_guides.items():
    file_table='## 工程文件来源与本课要做的事\n\n|文件|来源|本课动作|\n|---|---|---|\n'
    for file in projects[key]['files']:
        file_table+='|`'+file['name']+'`|'+file['origin'].replace('|','/')+'|'+file['roleNote'].replace('|','/')+'|\n'
    file_table+=('\n修改 .syscfg 后，须用匹配版本重新生成配置代码；本目录“编译本工程.cmd”不会运行 SysConfig。\n\n' if any(f['role']=='syscfg' for f in projects[key]['files']) else '\n本工程直接编译当前 C/H 与公共底座，没有需要打开的 .syscfg 文件。\n\n')
    guide = '# '+key+' · 第三版跟做说明\n\n保留整个教程文件夹。双击本目录“编译本工程.cmd”，CCS/XDS110连接目标后加载build/'+key+'.elf并Resume。\n\n'+file_table+''.join(chapters)
    if key in {'spi_bitbang','spi_register','spi_controller'}:
        guide += '\n### W25Q64逐项操作清单\n\n本目录还有 [`W25Q64实物操作步骤.md`](W25Q64实物操作步骤.md)。按清单从只读ID开始，写入课先核对测试扇区内没有要保留的数据。\n'
    guide_path=R/'手敲工程'/key/'跟做说明.md'
    guide_path.write_text(guide,encoding='utf8')
    archive=R/'手敲工程'/(key+'-源代码.zip')
    if archive.exists():
        entry='手敲工程/'+key+'/跟做说明.md'
        with zipfile.ZipFile(archive) as z: contents=[(f,z.read(f.filename)) for f in z.infolist() if f.filename!=entry]
        with zipfile.ZipFile(archive,'w',zipfile.ZIP_DEFLATED) as z:
            for f,content in contents: z.writestr(f,content)
            z.write(guide_path,entry)
all_archive=R/'手敲工程/全部手敲工程-源代码.zip'
if all_archive.exists():
    entries={'手敲工程/'+key+'/跟做说明.md' for key in project_guides}
    with zipfile.ZipFile(all_archive) as z: contents=[(f,z.read(f.filename)) for f in z.infolist() if f.filename not in entries]
    with zipfile.ZipFile(all_archive,'w',zipfile.ZIP_DEFLATED) as z:
        for f,content in contents: z.writestr(f,content)
        for key in project_guides: z.write(R/'手敲工程'/key/'跟做说明.md','手敲工程/'+key+'/跟做说明.md')

checks=[]
for p in ['验证/自动验证结果.json','验证/第三版验证结果.json','验证/动画运行核验.json',
          '验证/动画底层导读核验.json','验证/UART逐课深度核验.json',
          '验证/核心外设深度核验.json','验证/模拟时钟与RTOS深度核验.json']:
    if (R/p).exists():
        d=read(p); checks.append(f"- {p}：{d.get('passed', '?')}/{d.get('total', '?')}项通过。")
for p in ['验证/布局文字边界核验.json','验证/动画文字边界核验.json']:
    if (R/p).exists():
        d=read(p); checks.append(f"- {p}：核对{d.get('textLines', d.get('textLabels', '?'))}条文字，{d.get('outOfBounds', '?')}条越界。")
report=f'''# MSPM0G3507 学习网站第三版改造报告

保留{len(courses)}课、{steps}个步骤、{len(projects)}个完整工程与原课程/步骤/工程/代码文件键，整理为七项导航和六段学习流程。更新文件位于当前教程文件夹，仍使用原本的本机启动入口。

## 已完成的改造

- 学习路线与手敲工程合并，小车17关作为综合项目，拓展外设并行阅读；前置缺项提供补课入口。
- 课程依次排列器材、接线、引脚作用、原理动画、完整工程及实机操作、记录笔记与验收。
- 官方资料、术语、勘误、示例共用入口和搜索；PDF数量按现有数据统计。
- UART必学压成连续两课：u02只让板子周期发送U，f08用板载XDS110真实回显，并读取板载S2返回KEY与COUNT；旧软件逐位、FIFO、中断和DMA课留作选修。
- UART动态数据路径展示缓冲、串行移位、波形及代码；支持暂停观察发送缓冲空但UART仍忙，悬停部件可查看对应真实代码，点击可定位完整文件和行号。
- UART DMA场景依现有4字节接收工程绘制，纠正旧8字节描述；不再套用Flash到SRAM的块搬运图。
- 原记录、附件和草稿的保存方式延续，动画恢复为暂停，理解/编译/实物验证分开记录。
- 其他外设增加与当前事件对应的数据移动、执行者说明、回退、速度选择和暂停恢复。CAN内部回环与外部仲裁分开，g06硬件QEI与小车GPIO查表分开。
- DAC、比较器、OPA、时钟、Flash及三节RTOS课程新增各自的源码事件演示；OPA明确外部反馈条件，RTOS使用真实1项队列、1000ms发送周期及50ms短延时。
- 内容生成脚本包含第三版结构化配置，跟做手册和维护说明已同步。
- 接线图按实际字宽换行并增高，保留完整引脚与接点说明；首页学习入口统一为有留白的圆角按钮。
- 动画采用明确的部件路径，修复UART回显/环形队列回发、软件GPIO发送与寄存器目的地不一致的情况；状态读取、配置和事件通知分别标识。
- 修复暂停刷新覆盖新控件值的问题，支持数据0、FIFO切换、场景/速度选择和时间轴拖动；新增硬件小白阅读指引和白话说明。
- GPIO按本课实际DOUTTGL勘误兼容实现及官方RGB低初值分开讲解；QEI普通AB边沿与方向变化中断分开；捕获、SPI、CAN、ADC、WWDT及OPA补正因果与执行者。详细记录见“动画核验与修正报告.md”。
- 第二轮逐课深查补齐UART回发整帧、I²C完整读写事务、ADC同通道四次采样、DMA完成后的主流程、小车分关控制/故障及三节不同重点的RTOS过程。52课均有底层导读与真实源码定位，详细覆盖及保留的简化见“动画原理深度复核报告.md”。

## 软件验证

{chr(10).join(checks)}

所有写入测试都使用验证目录下的独立档案。正式学习记录不作为测试输入输出。UART两节教学工程的C源码已更新；当前56个工程的目标编译与链接结果以本轮验证报告为准。

逐项浏览器实测、引脚投影和软件构建结果见「检查报告/课程联动整改-20261107/软件验收报告.md」。硬件现象由学员按各课条件实测后记录。

## 后续动画深化

UART提供连续位移、内部移位、波形游标与短情景。其他外设提供事件驱动的动态路径和原理图；部分计数或模拟量仍使用明确标注的归一化示意，真实配置宏可另外展开。它们不宣称达到电路仿真、完整芯片仿真或实测的精度。后续可按“第三版动画与课程设计.md”继续深化逐课错误注入、参数和仪器对照。

MG310电气、线序、VCC/STBY和标定条件仍待核对。完成记录与原笔记保留，新增教学要求提示复核。
'''
save('改造报告.md',report)
blocks=[]
for line in report.splitlines():
    if line.startswith('# '):blocks.append('<h1>'+html.escape(line[2:])+'</h1>')
    elif line.startswith('## '):blocks.append('<h2>'+html.escape(line[3:])+'</h2>')
    elif line.strip():blocks.append('<p>'+html.escape(line)+'</p>')
save('改造报告.html','<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>第三版改造报告</title><style>body{max-width:960px;margin:48px auto;padding:0 26px;background:#111015;color:#d8d5df;font:15px/1.9 system-ui}h1{color:#fff}h2{margin-top:32px;color:#ff7d94}p{padding:3px 0}</style>'+''.join(blocks)+'</html>')
print('仅同步跟做说明、实践手册与源代码包内的说明；未修改学习数据或C源码。' if GUIDES_ONLY else '第三版说明、维护指南、跟做手册和改造报告已生成；未修改学习数据或C源码。')
