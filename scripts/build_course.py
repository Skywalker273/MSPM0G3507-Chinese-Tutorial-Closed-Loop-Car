from pathlib import Path
import json,re,sys,html
ROOT=Path(__file__).resolve().parents[1];sys.stdout.reconfigure(encoding='utf8')
COURSES=[]
def s(title,body,expected,fail='',visual='workflow.svg',where='Windows 电脑 / CCS',source='ccs',page=None,code=None):
    return dict(title=title,body=body,expected=expected,fail=fail,visual='/assets/'+visual,where=where,source=source,page=page,code=code)
def course(id,module,title,subtitle,steps,pins=[],example=None,kit='官方 LP-MSPM0G3507、USB 数据线、Windows 电脑',quiz=None,hardware=True,minutes=25):
    for i,step in enumerate(steps):step['key']=id+'-s'+str(i+1).zfill(2)
    c=dict(id=id,module=module,title=title,subtitle=subtitle,steps=steps,pins=pins,example=example,kit=kit,quiz=quiz or {'q':'遇到与本课不一样的板卡或软件画面，应该先做什么？','options':['核对板型、版本和官方出处，再选择对应操作','随机换引脚反复烧录','先把所有跳线都拔掉'],'answer':0,'explain':'每课都绑定适用板型和来源。差异应先核对，记录当前现象后再排查。'},hardware=hardware,minutes=minutes,revision=1)
    COURSES.append(c);return c
course('f01','起步 / 从实物开始','先认识这块板，不急着接线','把接口、芯片、调试器和电源分清，建立你的设备档案。',[
s('先确认教程适用的板型','本手册硬件主线采用 TI 官方 LP-MSPM0G3507，芯片是 64脚 LQFP 的 MSPM0G3507SPMR。先看板上丝印，再对照官方照片。不同厂家的 MSPM0G3507 板子可能使用不同 USB 口、调试器、LED 和排针位置。\n打开左侧「设备与设置」，按实物选择。还不能确认时保留“尚未确认”，先阅读；不要照搬接线。','板上名称、接口布局与本课对应；或者已经明确记录“尚未确认”。','不要仅凭主控芯片同名就认定板卡完全一样。','board-official.png','断电的开发板 / 本站设置','board',2),
s('找出 USB 插座与 XDS110 区域','把官方图放大。先找到 USB to PC，再找到 XDS110 onboard debug probe；它负责电脑与目标芯片之间的下载、调试和串口桥接。\n本板使用 Micro-B USB 插座。确认你拿的是能传数据的线，不要用只有充电功能的线。','能在断电板上指出 USB 插座、调试器区域与目标芯片区域。','如果实物是 USB-C 或没有 XDS110，先回到板型确认。','board-official.png','断电的开发板','board',5),
s('找到 Reset、S1 与 S2，不混用','Reset 用于复位目标芯片。S1 连接 PA18，并与默认 BSL 进入功能相关；S2 在官方示例中用作 PB21 输入按键。\n先只辨认位置，不按住 S1 上电。按键标识与芯片引脚名是两层信息，要同时记下来。','知道哪个是复位，哪个涉及 BSL，哪个用于按键输入实验。','如果不确定按键丝印，放大官方图并查看本地原始手册。','board-official.png','断电的开发板','board',11),
s('认识跳线帽：先保持默认状态','跳线帽是套在两根排针上、使其导通的小连接件。J101 是隔离区域，包含电源、串口、复位、SWD 和 BSL 通路；它不是单一开关。\n先拍一张当前板卡照片保存。首次实验按官方默认连接检查，暂不进行低功耗测量，不成组拔下全部跳线。','能找出 J101，并在移动任何跳线前保留原始状态照片。','缺失的跳线必须按信号名称逐项核对，不能凭数量补上。','launchpad-p6.png','断电的开发板','board',6),
s('区分 USB 5V、板上3.3V和芯片供电','USB 端口输入和芯片 VDD 是不同电源节点。MSPM0G3507 的推荐 VDD 范围为1.62–3.6V；官方板的外部3.3V接入要求另见开发板手册。\n首次实验只使用官方 USB 供电路线，暂不叠加外部电源。VCORE 不能当电源输出给模块使用。','能说出“5V排针不等于普通GPIO可接5V”，并指出 VCORE 禁止外接负载。','已经接了外部电源时先断电，按官方供电选择重新核对。','connect.svg','断电的开发板','datasheet',25),
s('记录你的起点','在本课末尾写下板上丝印、USB类型、是否有XDS110、当前跳线是否完整。可以附上板卡照片。\n还没拿到板子也可以完成本课的认识部分；硬件实验等实物条件确认后再做。点击“保存笔记”后观察保存时间。','设备信息和本课笔记已经保存，重新打开仍能看到。','若提示保存失败，保留当前输入，先检查文件夹是否可写。','workflow.svg','本网站 / 我的记录','board',2)
],pins=['VDD','VCORE','PA18','PB21'],hardware=False,quiz={'q':'芯片同为MSPM0G3507，能否直接照搬另一厂家板子的排针位置？','options':['不能，先核对板卡原理图和丝印','可以，芯片同名就一定一样','只要USB能插上就可以'],'answer':0,'explain':'芯片封装脚号、端口名称、板上排针位置是三种标识。板载线路由板卡设计决定。'})

course('f02','起步 / 从实物开始','引脚不是万能接口','学会查限制，先记住启动、开漏、调试与电源这几类例外。',[
s('分清三个编号','PA18 是端口名；在本课64脚封装中对应物理脚11；开发板排针又有自己的J编号。\n点击本站「引脚地图」，搜索 PA18。先读“芯片脚号”，再读“板上引出”；接线时以官方板图和对应工程 README 双重核对。','能区分端口名、封装脚号、板上排针位置。','用“第18脚”来代替PA18会造成歧义，必须写完整名称。','datasheet-p12.png','本网站 / 引脚地图','datasheet',12),
s('重点：默认 BSL 脚是 PA18','PA18 默认参与 BSL GPIO 触发；启动检查执行、GPIO触发启用时，有效电平可能改变启动去向。默认有效高。\n外接模块在刚上电和复位时的电平也要核对。PB18 是另一只脚，不要把它记成默认 BSL 引脚。','能解释应用没有启动时为什么要检查PA18及其外接电路。','这不是“PA18永远不能用”。改变NONMAIN配置属于进阶操作，本课先保持默认。','bsl.svg','本网站 / 官方BSL图','bsl',6),
s('重点：PA0和PA1是开漏','开漏输出可以主动拉低；输出高需要外部上拉。UART功能也不能忽略这一点。官方板 J19/J20 用于上拉电压选择。\n首次课程保持3.3V上拉配置。先看原理图和跳线表，再观察LED；输出设为1并不代表引脚内部在主动推高。','能用自己的话解释“设为高却不升高”时为何先检查上拉。','不可把PA0/PA1的5V容忍特性推广到其他普通GPIO。','launchpad-p6.png','本网站 / 引脚卡','datasheet',76),
s('重点：保留 PA19/PA20 调试通路','PA19 是 SWDIO，PA20 是 SWCLK。在本课程使用板载 XDS110 时，保持相应调试连接。\n以后要重用它们，先阅读官方调试连接章节并规划恢复方式。当前不要为了多出两个GPIO而断开调试线路。','知道两根调试信号的名字和用途。','电脑能识别XDS110，但不能连接目标芯片时，也要检查这条通路。','launchpad-p9.png','本网站 / 官方板图','board',9),
s('重点：VCORE 不能带模块','VCORE 只按规定连接 CVCORE 电容；数据手册禁止外加电压或外接负载。\n板上“有电压的脚”不一定是供电接口。接传感器前应寻找正式的3V3和GND接口，并确认传感器要求。','能在引脚卡中找到VCORE禁止事项和出处。','不要用万用表测到某个电压后就推断它能给模块供电。','datasheet-p26.png','本网站 / 电源限制','datasheet',26),
s('查看板载占用和复用','PB22、PB26、PB27关联RGB LED；PB24关联热敏电阻；PA22/26/27关联光传感器线路。\n这类限制来自开发板，不等于芯片永久不能使用这些脚。接外部模块前，打开该引脚卡，核对要调整的跳线和当前外设配置。','能查到至少两只脚的板载连接，并找到对应跳线表。','课程卡和官方原文有歧义时先停止接线，把文档版本与实际板卡修订记下。','launchpad-p6.png','本网站 / 引脚地图','board',6),
s('看限制的条件，不只背一句话','同一脚只可连接一个IOMUX管理的数字功能；模拟与唤醒信号还需单独核对。外部晶振、参考电压和模拟输出也会影响用法。\n以后每次接线依次检查：本脚电气类型→启动作用→当前复用→板载连接→适用勘误。','能够照这五项检查一个本次实验引脚。','“未列专属禁用项”不等于“没有任何限制”。','datasheet-p14.png','本网站 / 引脚地图','datasheet',14)
],pins=['PA18','PB18','PA0','PA1','PA19','PA20','VCORE'],hardware=False,quiz={'q':'默认配置下，与BSL触发相关的是哪一只引脚？','options':['PB18','PA18','VCORE'],'answer':1,'explain':'数据手册表6-2标注PA18为Default BSL_Invoke；实际进入条件还取决于启动和BSL配置。'})

course('f03','起步 / 从实物开始','第一次 USB 连接：先看到设备','连接、供电、驱动、设备枚举，各自确认一遍。',[
s('先清空外部实验接线','断开板子USB与外部电源，取下尚未核对的外部模块信号线。检查没有金属物压在板子下面。\n把板卡平放，保持本课需要的默认跳线。先只建立电脑与官方板之间的USB连接。','桌面上只有电脑、官方板和USB数据线构成首次连接。','如果板卡不是本课官方板，先核对其供电和调试器。','connect.svg','断电的开发板','board',3),
s('把 USB 线两端接对','小的Micro-B接头插入开发板XDS110区域的USB插座；另一端接电脑USB主机口。\n按接头形状对齐后平稳插入，不用杜邦线把USB电源另接到普通GPIO。','板上电源指示灯亮起。','不亮时依次更换已知可用USB口与数据线，核对插座位置。','board-official.png','电脑与开发板','board',3),
s('安装官方开发工具以提供驱动','进入下一课按TI官方入口安装CCS。官方板首次连接需要驱动支持。\n已装过CCS时可以先检查设备管理器；存在未知设备或黄色标记时，核对安装完成情况和TI官方驱动说明，不从不明驱动站下载。','电脑能识别调试探针，设备列表没有对应错误标记。','“灯亮”只证明部分供电正常，不能证明USB数据线和调试驱动正常。','connect.svg','Windows / CCS安装','board',3),
s('找到实际 COM 号','右键Windows开始按钮→设备管理器→展开“端口(COM和LPT)”。\n拔下并重新插入同一块板，比较新增的串口条目，记录实际COM号。此动作只用于识别设备；不要在程序下载过程中拔线。','记录了本机实际出现的串口号，例如COM后面的数字；不照抄示例号码。','没有端口时核对驱动和USB线；出现多个XDS条目时按TI回传UART通路识别。','uart.svg','Windows / 设备管理器','board',10),
s('区分串口与调试连接','同一个USB线可以承载XDS110调试与回传UART，但两者是不同功能。\n串口用于你的程序与终端传数据；SWD用于下载和调试芯片。能打开COM口不代表已经烧录，CCS能连接也不代表UART参数匹配。','能说出串口与SWD各负责什么。','以后分别按“下载连接问题”和“串口输出问题”排查。','launchpad-p9.png','本网站 / 连接原理','board',9),
s('保存连接信息','在笔记记录USB线、电脑端口、设备名称和COM号。首次连接顺利后，后续实验优先保持相同路线。\n点击保存，看到已保存时间后再进入下一课。','连接信息保存在本地学习档案中。','COM号以后可能变化，重连失败时重新检查实际枚举结果。','workflow.svg','本网站 / 本课记录','board',10)
],pins=['PA19','PA20','PA10','PA11','VDD'])

course('f04','起步 / 从实物开始','安装 CCS 与 MSPM0 SDK','从官方入口安装，让工具、芯片和示例工程互相匹配。',[
s('打开TI官方工具入口','在资料库打开Code Composer Studio官方链接，选择适合本机Windows的安装包。\n网站课程和资料可离线阅读；第一次安装开发工具通常需要联网下载。安装包版本和日期写入本课笔记。','下载来自ti.com或software-dl.ti.com的CCS安装包。','看到多个年代的界面时，以本课采用的CCS Theia官方截图为参照，先核对版本。','ccs-1.png','Windows / 浏览器','ccs'),
s('选择固定的学习工作目录','准备一个便于识别的工作目录，例如 C:\\TI_MSPM0_Workspace。网站继续放在当前中文文件夹，工程工作区单独管理。\n启动安装程序并阅读选项；使用你有写权限的目录，记录实际安装位置。','能够找到CCS安装位置和以后放工程的工作目录。','不要把源码临时放进下载压缩包内直接编辑。','workflow.svg'),
s('启动CCS并找到Getting Started','在开始菜单找到Code Composer Studio并打开。首次启动等待界面初始化。\n若未看到欢迎页，按官方流程从Help→Getting Started打开。对照截图找到Create a new project with Code Composer Studio IDE。','屏幕上能看到创建工程入口。','界面语言不同可按英文关键词查找；不要把旧版Eclipse菜单当作当前界面。','ccs-1.png'),
s('在向导中选对设备或LaunchPad','点击创建工程，先选择LP-MSPM0G3507或对应MSPM0G3507设备，再选择本课后续示例。\n注意板型、工程名称、编译器和RTOS/No-RTOS是不同选项；第一次选择No-RTOS和TI Arm Clang。','工程向导明确显示目标设备、示例、工程名和编译器。','列表不对时先检查当前设备筛选条件，不随便选择相似型号。','ccs-2.png'),
s('根据向导安装SDK与编译器','如果MSPM0 SDK或编译器尚未安装，CCS会提示安装相关依赖。\n本资料截图基于SDK 2.11.00.07官方快速入门；记录你实际安装的SDK、SysConfig和编译器版本。等待安装完成提示，不在下载中途关闭窗口。','依赖安装完成，工程导入成功。','安装失败先检查官方提示的网络、路径和错误信息，保留完整信息。','ccs-3.png'),
s('检查安装完成与项目树','安装完成后关闭安装窗口，返回项目视图。对照截图找到工程根目录、主C文件和.syscfg文件。\n第一次只打开文件，不删除自动生成的配置代码。以后通过.syscfg修改配置，生成的文件可能被重新写入。','能够在项目树定位主C文件和SysConfig文件。','工程只有灰色条目或缺少依赖时先解决导入问题，再进入编译。','ccs-5.png'),
s('记录版本，不把截图当成唯一真相','在本课笔记填入CCS版本、SDK版本、编译器版本、工作目录。\n本网站附带的GitHub官方源码快照有独立commit编号；课程主线优先使用本机已安装SDK中的对应完整工程，避免随意混搭版本。','有一份可用于排错的环境版本记录。','版本不一致时先比较对应版本官方文档，再决定是否迁移工程。','ccs-4.png')
],hardware=False,minutes=35)

course('f05','起步 / 从实物开始','创建第一个工程并编译','先让原始官方工程编译成功，再做修改。',[
s('选择官方 gpio_toggle_output','按上一课打开新建工程向导。选LP-MSPM0G3507，搜索gpio_toggle_output；使用No-RTOS与TI Arm Clang。\n给副本起名，如learn_rgb_01。保留原始SDK示例以供比较。','项目树出现自己的工程副本。','搜索不到时核对SDK安装与设备筛选；资料库可查看本地官方源码作为对照。','ccs-2.png'),
s('先读README的引脚分配','本例主要使用PB22、PB26、PB27驱动RGB通道，并使用PB16测试信号。\n打开本课“官方工程”区域，读Peripherals & Pin Assignments，再读跳线与使用说明。原装 LP-MSPM0G3507 的 J5/J6/J7 出厂已接通，直接观察板载三色灯，不用改跳帽。','知道蓝 PB22、红 PB26、绿 PB27 是板载 RGB 通道，PB16 是测试输出。','官方README与跳线表出现不一致文字时，回到板卡原理图核对；本课不凭笔误改接线。','launchpad-p6.png','CCS / README','example'),
s('打开主C文件，找到初始化和循环','打开gpio_toggle_output.c，先找到include，再找到main。SYSCFG_DL_init()负责调用生成的初始化流程；while(1)是反复执行的位置。\n先不修改函数名、引脚宏和自动生成代码，只观察官方程序结构。','能指出初始化发生在循环之前，并找到delay_cycles与togglePins调用。','遇到不认识的API先看函数名和官方定义，暂不凭语法猜测硬件行为。','workflow.svg','CCS / 编辑器','example'),
s('打开.syscfg看当前配置','双击同工程的.syscfg，找到GPIO分配和系统时钟。把PB22/26/27与README逐一对应。\n不要把别的工程的.syscfg复制进来。当前先保留默认配置，确保第一次成功可以复现。','SysConfig能正常打开，没有未解决的引脚冲突提示。','打不开时核对SysConfig与SDK产品配置，不直接手改生成文件来绕过问题。','ccs-6.png'),
s('保存后点击Build Project(s)','保存所有改动。右键项目根节点→Build Project(s)，等待构建结束。\n阅读Problems/Console中的最终结果；寻找错误而不只是看滚动的输出。警告与错误含义不同，先记录首条真实错误。','构建结束且无阻止构建的错误。','缺少头文件、编译器或SDK路径时先检查Products和依赖；不要随机添加同名文件。','ccs-7.png'),
s('理解“编译成功”还不等于“板上运行”','编译在电脑上把源码转换成目标程序。下一课通过Debug下载到芯片，再按Resume运行。\n此时还没有LED变化也正常；先把构建成功的结果和版本保存。','能说出编辑、编译、下载、运行的区别。','不要因为灯没变化就反复修改编译参数。','workflow.svg')
],pins=['PB22','PB26','PB27','PB16'],example='gpio_toggle_output',hardware=False)

course('f06','起步 / 从实物开始','第一次下载与断点调试','看到main、继续运行、暂停观察，再退出调试。',[
s('下载前检查连接','接好已验证的USB数据线，确认板卡供电与J101对应调试通路。关闭会占用同一调试探针的其他工具。\n本课保持PA19/PA20调试用途，不接入额外负载；不要按住S1进行普通上电。','CCS工程已成功编译，板卡与探针连接条件明确。','探针被识别但目标连接失败时，分别检查供电、复位、SWD通路和启动配置。','connect.svg','开发板 / CCS','board',9),
s('点击Debug或按F5','选中自己的工程，点击Debug图标/Start debugging，或按官方流程使用F5。\n等待连接和程序加载完成。首次遇到探针固件更新时，按官方提示完成并保持供电。','CCS进入调试视图，程序加载结束。','保留完整连接错误，先按本站排错入口判断是探针、目标还是工程配置问题。','ccs-8.png'),
s('认识停在main的位置','程序可能在启动断点停住。观察当前执行行箭头，而不是立即判断程序卡死。\n在main中初始化完成后找一行可执行语句，点击行号旁设置断点。红点只是调试标记，不会写进C语法。','知道当前程序处于暂停状态，能找到已设置断点。','没有命中时检查断点位置是否可执行，以及当前调试的是否是这个工程。','ccs-8.png'),
s('按Resume让程序运行','点击Continue/Resume。等待超过一个完整闪烁周期，再观察RGB灯。\n程序暂停时外设与CPU行为需按调试配置理解；观察时间相关现象时应让程序实际运行。','官方RGB现象出现，或者能记录清楚实际看到的灯状态。','先检查J5/J6/J7和是否仍暂停，不立即改源码。','workflow.svg'),
s('暂停并查看变量','点击Pause/Halt。用Variables或Expressions查看当前可见变量；局部变量可见性取决于作用域和优化。\n第一次只读取，不改寄存器和内存值。记下变量名、显示进制和暂停位置。','能区分源码文本、变量当前值和外设寄存器。','变量看不到时先核对作用域、优化和当前调用栈，不把它当作芯片故障。','ccs-8.png'),
s('删除临时断点并结束调试','再次点击临时断点将其移除，再按Resume确认运行。结束时使用Stop/Terminate。\n退出调试与断电不同；普通学习记录写在本站，CCS工作文件保存到工作目录。','能结束会话并再次发起同一工程的调试。','下次运行总停在旧位置时先查看Breakpoints列表。','workflow.svg'),
s('保存真实结果','在笔记写下板型、跳线、首次连接结果、是否命中断点、灯的实际现象。\n只有你确实执行并核对成功，才将硬件实验标为完成。本站不会通过浏览页面自动判定实机成功。','已保存自己的实测结果。','失败也可以保存笔记并保持“待验证”，以后回到同一节点继续。','workflow.svg','本网站 / 本课记录','ccs')
],pins=['PA19','PA20','PA18'],example='gpio_toggle_output')

course('f07','基础 / GPIO与时间','让 RGB 闪烁：读懂第一段代码','从不改动的官方例程开始，只改一个参数，观察一次因果关系。',[
s('恢复官方默认示例作为基线','使用已编译并下载过的gpio_toggle_output工程。对照本课官方源码，确认DELAY为16000000，注释说明基于32MHz CPU时钟近似0.5秒。\n先恢复默认、运行，再做下一步实验。','得到可重复的基线闪烁现象。','时钟与代码版本不一致时，延时注释不能直接套用。','workflow.svg','CCS / 编辑器','example'),
s('读三种GPIO操作','在源码中找到clearPins、setPins、togglePins。它们分别影响输出位，toggle会翻转所选位。\n管脚电平如何对应LED亮灭，还取决于板上LED接法。先通过官方板图确认，不把“高=亮”当作通用结论。','能指出当前程序在哪些语句设置初始状态、在哪些语句翻转输出。','灯的极性要通过原理图解释，不凭颜色猜。','launchpad-p6.png','CCS / 编辑器','example'),
s('只把DELAY改为原来的一半','将DELAY从16000000改为8000000，保存、重新编译、重新下载、Resume。\n保持系统时钟和其他代码不变。记录翻转间隔相对之前的变化。','在其他条件相同时，翻转比原来更快。','修改后没变化，先确认保存、构建、下载的是同一个工程。','workflow.svg','CCS / 编辑器','example',None,'#define DELAY (8000000)'),
s('恢复默认并观察不同颜色关系','恢复16000000，再次构建下载。官方说明红色通道与蓝色、绿色的初始翻转关系不同。\n逐个记录看到的颜色，而不是只写“成功”。','记录至少两次参数设置及对应结果。','某一色一直不亮时先核对相应J5/J6/J7与GPIO宏。','launchpad-p6.png','开发板 / CCS','example'),
s('理解忙等待的代价','delay_cycles期间CPU执行等待，当前简单例程没有安排其他任务。\n下一阶段用定时器中断和低功耗等待完成周期动作，再比较程序组织方式。这里先记住：会闪灯只是最小成功，不代表已经学会多任务。','能解释为什么不能到处堆延时来处理复杂事件。','延时长短变化也可能受时钟改变影响，记录实验条件。','interrupt.svg','本网站 / 原理示意','example'),
s('保存两组实验结果','在笔记中按“DELAY值／时钟条件／观察现象”记录两组结果。\n写下你对GPIO电平与LED极性的解释，完成本课复习题。','有两组可比较的实测记录。','若只做了阅读，保持进行中或待验证。','workflow.svg','本网站 / 本课记录','example')
],pins=['PB22','PB26','PB27','PB16'],example='gpio_toggle_output',quiz={'q':'只修改C文件后，怎样让板上运行新程序？','options':['保存→编译→下载→继续运行','刷新本网站就可以','只点保存即可'],'answer':0,'explain':'电脑源码、构建产物和芯片Flash是不同位置。需要完成完整操作链。'})

course('f08','通信 / 先看到数据','串口回显：输入一个字，原样回来','使用官方9600bps回显示例，把COM号、通路和参数逐一对齐。',[
s('选择官方回显示例','创建uart_echo_interrupts_standby的No-RTOS工程。它等待接收字符，然后回显；官方默认波特率为9600bps。\n先阅读README与.syscfg，再编译。不要把另一个多字节轮询示例的使用方法套进来。','工程和使用说明都对应当前回显示例。','串口例程名称相似，先看Example Summary。','ccs-2.png','CCS / 新建工程','example'),
s('核对板载回传串口通路','官方板通过XDS110的UART-over-USB回传到电脑。PA10是UART0_TX，PA11是UART0_RX。\n按官方跳线表检查J21/J22选择XDS通路，并核对J101相应UART跳线。首次使用这条板载路线，不额外接另一套USB串口输出到同一脚。','串口线逻辑通路明确，保持3.3V匹配。','板载串口与外部USB串口同时驱动接收脚会造成冲突，先核对并只保留本课路线。','uart.svg','开发板 / 断电核对跳线','board',10),
s('下载并运行，不停在断点','编译成功后Debug下载，点击Resume。然后打开终端工具；确认程序确实在运行。\n如果你在接收处理中保留断点，每次收到字节都可能暂停，观察回显前先移除临时断点。','程序运行，CCS没有停在临时断点。','串口打开不代表芯片代码已经运行。','ccs-8.png','CCS / Debug','example'),
s('在终端选择本机实际COM号','在CCS官方终端视图可用时创建Serial连接；也可按TI板卡手册使用串口终端。\n选择设备管理器实际枚举的回传UART端口。设置波特率9600，并逐项对照当前.syscfg中的数据位、校验和停止位。关闭软件流控或硬件流控的额外假设，以当前示例配置为准。','终端连接了正确的端口，参数与工程一致。','端口被占用时关闭另一个串口工具，不同时打开两份连接。','uart.svg','Windows / 串口终端','example'),
s('发送单个ASCII字符','先关闭终端“本地回显”以便辨认是否真的收到板端返回。发送一个英文字母A。\n如果工具按行发送，点击Send或按对应发送键。第一次不用中文，避免编码和多字节影响判断。','看到由板端返回的同一字符，接收事件对应LED/测试脚变化。','只出现终端自身键盘回显不能算板端成功；断开板端发送通路进行判断前须先断电核对。','uart.svg','Windows / 串口终端','example'),
s('按现象排查','完全无回显：先查COM号、Resume与跳线。乱码：先查波特率和帧格式。端口打不开：先查驱动与占用。\n每次只改一个因素，并记录改动前后的结果，避免同时换线、换波特率又换程序。','能按实际现象选择一条排查路线。','先恢复官方默认程序和通路，建立能复现的最小条件。','workflow.svg','Windows / CCS','example'),
s('记录端口与真实数据','写下COM号、9600bps、终端工具、发送的字符、收到的内容和LED现象。\n可上传终端截图或TXT日志；附件保存在本机数据目录，学习档案导出会保留附件索引，搬迁时带上整个文件夹。','有一条真实发送与接收的实验记录。','没有板卡时可以先阅读；模拟演示不能代替这条记录。','uart.svg','本网站 / 本课记录','example')
],pins=['PA10','PA11','PA0','PA15'],example='uart_echo_interrupts_standby',minutes=35,quiz={'q':'终端有字符显示，怎样避免把本地回显误判为板端返回？','options':['先关闭本地回显，再验证板端回显','只看屏幕出现字符就算成功','把波特率随机改大'],'answer':0,'explain':'终端可自己显示键盘输入。需要确认接收的数据确实来自开发板。'})

course('f09','基础 / GPIO与时间','按键输入：按下为什么是低','用官方轮询示例学会上拉、输入状态和LED极性。',[
s('创建gpio_software_poll工程','使用官方No-RTOS示例gpio_software_poll，选TI Arm Clang。\nREADME明确PB21是带内部上拉的标准输入，PA0是开漏输出。先编译默认工程。','能在README与SysConfig找到PB21和PA0。','不要把S1/PA18当作本例的S2/PB21。','ccs-2.png','CCS / 工程','example'),
s('断电检查S2与LED线路','本例使用板载S2把PB21连到GND；示例启用内部上拉。PA0通过对应跳线接LED1并有上拉选择。\n对照官方图检查，先保持J19的3.3V上拉和LED通路，不给PB21额外接5V。','按键、输入引脚与LED线路对应清楚。','板卡不是LP时先核对该板按键和LED原理图。','board-official.png','断电的开发板','example'),
s('先预测未按和按下的电平','未按时，由上拉让PB21保持高；按下S2时连到GND，读到低。\n先在笔记写下预测，再运行验证。把输入电平、程序判断、输出电平与LED亮灭分别记录。','知道“按下=低”是这套电路的结果。','有些板按键接法不同，不能把结论推广到所有按键。','interrupt.svg','本网站 / 实验预测','example'),
s('编译、下载并按S2','执行保存→Build→Debug→Resume。按下与松开S2，观察LED1。\n不要按Reset来代替S2，也不要为了重复按键而让板子不断复位。','LED随按键输入发生官方说明中的相应变化。','无变化先查运行状态、PB21配置、PA0上拉和LED跳线。','workflow.svg','CCS / 开发板','example'),
s('阅读轮询判断代码','在主C文件找到读取输入和更新输出的语句。轮询是程序不断检查输入状态。\n先辨认“读取一个位掩码”和“判断是否为零”的关系；不要假设返回值一定是整数1。','能指出输入读取、条件判断和输出操作三部分。','API返回位掩码时，应按代码与官方API含义解释。','workflow.svg','CCS / 编辑器','example'),
s('认识机械抖动与下一步','本例展示输入与轮询，不等于已经实现所有按键消抖和短长按功能。\n先通过后续GPIO中断、定时器实验理解事件与时间，再设计稳定的按键状态处理；不要用一个很长的阻塞延时掩盖所有现象。','能区分基础输入实验与完整按键交互。','重复触发时先记录现象，不立即认为芯片中断损坏。','interrupt.svg','本网站 / 原理','example')
],pins=['PB21','PA0'],example='gpio_software_poll',quiz={'q':'此官方例程中，S2按下时PB21为什么为低？','options':['S2把该节点接到GND','所有按键按下都必然为低','PA18触发了BSL'],'answer':0,'explain':'GPIO_software_poll官方README给出PB21内部上拉和S2接地关系。'})

course('f10','起步 / 从实物开始','程序不启动？理解 BSL 与复位','先学辨认和排查，初学阶段不改写启动安全区。',[
s('理解BSL与应用程序的区别','BSL是芯片内的串行加载程序，可通过规定接口修改存储。它与自己的main不是同一段代码。\nBSL进入有规定条件，不能把每次上电都理解为执行自己的程序。默认PA18触发只是其中一种进入方式。','能区分BSL、启动代码和应用程序。','空白芯片、应用请求等也可能导致进入BSL，不能只盯着一个引脚。','bsl.svg','本网站 / 启动原理','bsl',6),
s('核对默认触发引脚与电平','在官方数据手册表6-2找到PA18的Default BSL_Invoke。\nBSL GPIO触发启用、启动检查执行时，满足配置电平与时序会触发。默认高有效；引脚与极性可以被配置改写。先看当前设备配置来源。','知道默认值与“实际配置”是两个层次。','本课程不通过随意关闭BSL或调试权限来解决连接问题。','datasheet-p12.png','本网站 / 官方引脚表','datasheet',12),
s('检查S1是否被按住和外接模块状态','普通启动时先不要按住S1。断电后查看PA18外接线路，检查外部器件在上电/复位阶段是否驱动触发电平。\n诊断时先恢复官方最小板卡连接，保留原线路照片，避免反复随机接线。','能够记录外接线路与启动结果的对应关系。','PA18不能悬空到不确定状态；BSL手册明确提示配置的触发GPIO应有确定上下拉。','board-official.png','断电的开发板','bsl',7),
s('按普通流程复位与再次运行','在默认板卡连接下，通过CCS连接目标并加载已知可工作的官方示例。Resume后观察。\n需要复位时使用Reset，并记录是否有S1同时按下。不要把“复位”“下载”“恢复出厂”混为一谈。','能复现普通应用启动或记录完整错误。','连接仍失败时查看SWD、供电、NRST、工程目标与适用勘误。','workflow.svg','开发板 / CCS','board',11),
s('认识NONMAIN的作用','NONMAIN保存启动和安全相关配置，错误修改可能影响启动、BSL和调试访问。\n本课只读官方说明；不执行NONMAIN擦写、调试锁定或安全口令实验。需要修改时，应另外准备完整配置、恢复条件和官方操作依据。','能说明为什么不能把NONMAIN示例当作普通LED示例试运行。','不要通过网上未知脚本执行整片擦除或安全配置改写。','bsl.svg','本网站 / 官方硬件指南','hardware',32),
s('留下有用的故障记录','记录板型、芯片标识、供电、PA18线路、按键状态、Reset操作、CCS错误和最终现象。\n在“接线与排错”选择“不运行/疑似BSL”路线；未解决时保持待验证，避免后续实验建立在不确定状态上。','有足够信息让下一次排查可以接着进行。','不要只记录“板子坏了”，优先记录能观察和复现的现象。','workflow.svg','本网站 / 我的记录','bsl',6)
],pins=['PA18','PB18','NRST','PA19','PA20'],hardware=False,quiz={'q':'PA18的正确使用原则是哪一个？','options':['永远不能接任何东西','核对启动时电平、BSL配置和外接电路，再使用','PB18才是默认BSL脚'],'answer':1,'explain':'默认BSL触发条件与启动配置有关。PA18还具备其他复用功能，不能绝对化为永久禁用。'})

# 扩展实验定义由同目录脚本补充。
exec((ROOT/'scripts/course_labs.py').read_text(encoding='utf8'))

module_order=['起步 / 从实物开始','基础 / GPIO与时间','模拟 / 把电压读明白','通信 / 先看到数据','系统 / 写出可解释的程序','多任务 / 官方FreeRTOS','综合 / 把知识串起来']
COURSES.sort(key=lambda c:module_order.index(c['module']))

for c in COURSES:
    ex=c['example']
    if ex:
        folder=ROOT/'实验工程'/ex;readme=(folder/'README.md').read_text(encoding='utf8')
        tables=readme.split('## Peripherals & Pin Assignments',1)
        rows=[]
        if len(tables)>1:
            for line in tables[1].split('## ',1)[0].splitlines():
                parts=[x.strip() for x in line.split('|')[1:-1]]
                if len(parts)==3 and re.fullmatch(r'P[AB]\d+',parts[1]):rows.append(dict(peripheral=parts[0],pin=parts[1],function=parts[2]))
        c['officialPins']=rows
        c['pins']=list(dict.fromkeys(c['pins']+[x['pin'] for x in rows]))
        cfiles=[p for p in folder.glob('*.c') if p.name not in ['ti_msp_dl_config.c','ti_drivers_config.c','main.c','main_freertos.c']]
        if not cfiles:cfiles=list(folder.glob('*.c'))
        c['sourceFile']=str(cfiles[0].relative_to(ROOT/'实验工程')).replace('\\','/') if cfiles else None
        c['readme']=readme;c['usage']=readme.split('## Example Usage')[-1].strip()
        c['sourceCode']=cfiles[0].read_text(encoding='utf8').split('*/',1)[-1].strip() if cfiles else ''
    for st in c['steps']:
        if st['source']=='example' and ex:st['example']=ex
    c['criteria']=['已核对本课涉及的引脚限制与适用板型','已完成本课操作并记录实际结果' if c['hardware'] else '已完成阅读和对应核对','已回答复习题并理解解释']
assert len({c['id'] for c in COURSES})==len(COURSES)
from build_teaching import apply_teaching
apply_teaching(COURSES)
(ROOT/'web/content/course.json').write_text(json.dumps(COURSES,ensure_ascii=False,indent=2),encoding='utf8')
sources=[x for x in json.loads((ROOT/'web/content/sources.json').read_text(encoding='utf8')) if x['id'] in ['datasheet','trm','board','hardware','bsl','errata']]
versions={'datasheet':'SLASEX6C / Rev.C / 2025-10','trm':'SLAU846E / Rev.E / 2026-07','board':'SLAU873E / Rev.E / 2026-09','hardware':'SLAAE76E / Rev.E','bsl':'SLAU887A / Rev.A / 2025-11','errata':'SLAZ742H / Rev.H / 2026-08'}
for source in sources:source['version']=versions[source['id']]
sources.extend([{'id':'ccs','title':'CCS 官方快速入门（含9张离线截图）','version':'MSPM0 SDK 2.11.00.07','url':'https://software-dl.ti.com/msp430/esd/MSPM0-SDK/2_11_00_07/docs/english/quickstart_guides/doc_guide/doc_guide-srcs/quickstart_guide_ccs_theia.html','local':None}, {'id':'sdk','title':'SDK 官方示例指南','version':'2.11.00.07','url':'https://software-dl.ti.com/msp430/esd/MSPM0-SDK/2_11_00_07/docs/english/sdk_users_guide/doc_guide/doc_guide-srcs/examples_guide.html','local':None},{'id':'ccs-download','title':'Code Composer Studio 官方安装入口','version':'安装时记录实际版本','url':'https://www.ti.com/tool/CCSTUDIO','local':None},{'id':'sdk-download','title':'MSPM0 SDK 官方安装入口','version':'课程参照2.11.00.07','url':'https://www.ti.com/tool/MSPM0-SDK','local':None},{'id':'example','title':'TexasInstruments 官方SDK源码','version':json.loads((ROOT/'web/content/examples.json').read_text(encoding='utf8'))['commit'],'url':'https://github.com/TexasInstruments/mspm0-sdk','local':None}])
(ROOT/'web/content/sources.json').write_text(json.dumps(sources,ensure_ascii=False,indent=2),encoding='utf8')
print('课程',len(COURSES),'教学步骤',sum(len(c['steps']) for c in COURSES),'中文正文',sum(len(st['body']) for c in COURSES for st in c['steps']))
