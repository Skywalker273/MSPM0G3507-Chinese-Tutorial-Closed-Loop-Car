"""Build an evidence-linked audit of existing animations, without touching records."""
from pathlib import Path
from datetime import datetime
import json

ROOT = Path(__file__).resolve().parents[1]
read = lambda name: json.loads((ROOT / name).read_text(encoding='utf8'))
courses = read('web/content/course.json')
animated = [c for c in courses if c.get('animation')]
names = [
    '动画运行核验', '动画底层导读核验', 'UART逐课深度核验',
    '核心外设深度核验', '模拟时钟与RTOS深度核验', '第三版验证结果', '自动验证结果',
]
reports = {name: read('验证/' + name + '.json') for name in names}
for name, report in reports.items():
    assert report['passed'] == report['total'], name + ' has a failed check'
assert reports['动画运行核验']['courseFilter'] is None, 'Need a full runtime result'
groups = {
    'UART逐课深度核验': reports['UART逐课深度核验']['coverage'],
    '核心外设深度核验': reports['核心外设深度核验']['coverage'],
    '模拟时钟与RTOS深度核验': reports['模拟时钟与RTOS深度核验']['coverage'],
}
reviewed = {}
for group, entries in groups.items():
    for entry in entries:
        assert entry['id'] not in reviewed, 'Duplicate review: ' + entry['id']
        reviewed[entry['id']] = (group, entry)
assert set(reviewed) == {c['id'] for c in animated}, 'Incomplete lesson coverage'
assert set(reports['动画运行核验']['playableCourses']) == set(reviewed)

rows = []
for c in animated:
    depth = c['teaching']['animationDepth']
    group, entry = reviewed[c['id']]
    rows.append(dict(id=c['id'], title=c['title'], family=c['animation'], project=c.get('practice'),
                     reviewReport='验证/' + group + '.json', focus=depth['focus'],
                     sourceAnchors=len(depth['anchors']), checkQuestion=depth['checkpoint'],
                     scope=depth['scope'],
                     eventCount=entry.get('defaultEventCount', entry.get('eventCount')),
                     boundary=entry.get('boundary')))
fit = read('验证/布局文字边界核验.json')
textfit = read('验证/动画文字边界核验.json')
assert fit['outOfBounds'] == textfit['outOfBounds'] == 0
manifest = dict(at=datetime.now().isoformat(timespec='seconds'), animatedCourses=len(animated),
                sourceAnchors=sum(x['sourceAnchors'] for x in rows),
                runtimeSceneRuns=reports['动画运行核验']['sceneRuns'],
                realBrowserVerified=False, realBoardVerified=False, coverage=rows,
                reports={k: dict(passed=v['passed'], total=v['total']) for k, v in reports.items()})
(ROOT / '验证/动画原理逐课覆盖.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding='utf8')

report = f'''# 动画原理深度复核报告

复核日期：2026-10-29。结果已写入当前教程文件夹；已打开的页面按Ctrl+F5刷新。

本轮核对现有{len(animated)}个动画课程。检查执行者、真实数据路径、状态产生原因、代码顺序、时钟/长度/通道配置、完整实验流程与初学者解释，并直接补正发现的问题。课程ID、工程键、549个步骤键及原完成记录保留；UART两节教学工程已同步更新。

## 本轮修正与补齐

| 内容 | 修正后的讲解与过程 |
| --- | --- |
| UART配置 | u02和f08都使用BUSCLK 32MHz、16倍过采样、IBRD=208/FBRD=21、9600 8N1；第一节只周期发送U，第二节主循环轮询回显并读取板载S2。标称串行时间、分频估算和实测分开。 |
| UART完整回显 | f08普通字节由板端真实回发，问号命令返回S2状态和COUNT；中断环形队列及软件逐位收发保留在选修分支。提交字节与线路发完分开。 |
| UART细节 | 停止位开始不提前判错；软件写位与右移分为不同动作；CPU插入访问不使硬件移位回跳。硬件溢出和软件队列满分开。 |
| UART DMA | 4次硬件请求、4次字节读写、固定RXDATA与递增数组分开；单次模式搬完后DMAEN清零。IRQ通知与main亮灯补齐，明确本例没有自动比较数组、不会自动重启下一批。 |
| 计时/PWM/捕获 | 区分源、分频、计数、边界事件、IRQ与软件变量；500ms翻转对应1s完整亮灭。PWM按实际两个通道与更新方式讲解；捕获时刻与ISR到达时刻分开。 |
| I²C | i01/i02先用GPIO模拟开漏读GY-521的ACK、器件ID和六轴原始值；c03/c04换成I2C1硬件，继续读同一块传感器并讲重复起始。软件与硬件访问分开。 |
| I²C对端条件 | GY-521是本课实物对端；读取WHO_AM_I与原始数据后仍要以实物现象核对，不能把示意返回值当成实测。 |
| SPI/CAN | 软件SPI与SPI1硬件分别读取W25Q64的JEDEC ID，硬件进阶课在指定测试扇区完成受控写读；CAN区分内部回环与真实总线。 |
| ADC | a03的四个MEM槽连续采同一通道2，SCOMP0/1配置100/50交替；不是四根不同输入线。一次计时触发、逐次采样/内部试探/保存、MEM3事件和CPU读取分开。 |
| 块DMA | 16项32位真实数组逐项读写，源/目标地址按4字节前进，IRQ后由CPU比较；不再用索引冒充数组值或使用不存在的CH0代码宏。 |
| 模拟与时钟 | DAC按初始化已使能的真实顺序讲解；OPA反馈断电接好，输出沿外部导线返回负端；比较器硬件边沿与CPU处理分开。MCLK80MHz与CLKOUT40MHz分开。 |
| Flash | 解释实验地址、每次解锁、保护恢复、四种写宽、小端字节序及读回。MSPM0擦除态直接读取不确定，应使用BLANKVERIFY判空白；与已编程字里的FF填充分开。 |
| Flash从RAM执行 | SDK的关键小函数在SRAM写CMDEXEC并轮询STATCMD。已核对本课application.ld的.ramfunc、startup复制流程及现有.map的SRAM放置，未改固件。 |
| RTOS | 三课分别展开任务/栈和现场、4字节按值复制、绝对节拍与tickless条件。Rx短延时后先恢复仍就绪的Tx，不能立即画Idle运行。官方源码入口可在无独立工程时打开。 |
| 小车 | 分别覆盖波形验证、三种停机、驱动封装、双轮符号、CPR/轮径、10ms测速与100ms日志、P/PI限幅与斜率、距离外环及故障锁存/重新开始。默认待机与未知实物条件继续保留。 |

## 怎样做到通俗且能继续深入

每步先回答“谁在做、数据在哪里、为什么变化”，再显示字段和C代码。数据、电平、控制、通知和计算结果分别标识，硬件内部功能不编造可读地址。

每课动画后新增“顺着本课源码，再向下一层”：有逐课重点、至少三层原理链、一道暂停检查题，共{manifest['sourceAnchors']}处完整源码真实行入口，以及{reports['动画底层导读核验']['officialImplementationFiles']}份官方实现入口。可以从DriverLib调用继续查看寄存器操作。没有逐位C语句的硬件动作会明确说明。

旧版看过的课程建议从“重置”重新观察新增步骤。动画理解、自己的编译结果与实物验收继续分别记录。

## 软件验证

'''
for name, result in reports.items():
    report += f"- {name}：{result['passed']}/{result['total']}项通过（原始文件：验证/{name}.json）。\n"
report += f'''
全量页面运行覆盖{len(animated)}课、{manifest['runtimeSceneRuns']}次场景；UART另核对{reports['UART逐课深度核验']['sceneRuns']}组情景、{reports['UART逐课深度核验']['eventChecks']}个事件。接线图{fit['textLines']}行和动画框内{textfit['textLabels']}条文字的字形边界检查均为0条越界。所有写入检查使用内存或独立测试档案，核对正式档案未被测试改写。

## 逐课覆盖

每行均已在所属专项中复核，并通过全量页面运行。事件数为默认离散事件数量；连续曲线与AB模型不以有限帧数代表完整过程。

| 课程 | 重点 | 源码入口 | 默认事件 |
| --- | --- | --- | --- |
'''
for row in rows:
    count = row['eventCount'] if row['eventCount'] is not None else '连续/按情景'
    report += f"| {row['id']} · {row['title']} | {row['focus']} | {row['sourceAnchors']} | {count} |\n"
report += '''
## 保留的简化与依据

- 波形使用标称串行时间或逻辑事件顺序，不模拟每条CPU指令、总线争用和ISR延迟。I²C的重复中间字节有明确折叠说明，UART积压会展开一项完整回发，其余项留给下一轮。
- ADC内部试探、QEI累计概念、模拟负反馈和RTOS上下文保存均标为功能原理；不把内部逻辑假装成软件可逐拍读取的外设寄存器。
- PI响应是一阶教学模型，不是MG310实测模型；真实CPR、轮径、电气条件与方向仍需核对。RTOS保留官方应用源码，完整内核版本、移植和FreeRTOSConfig仍需按SDK确认。
- 主要依据为本课完整工程、随包SDK实现和本地TI官方手册。UART的SLAU846E第1250页概览表存在与第1304～1305页逐字段定义及SDK getter不一致的表述，采用后者交叉核对；该资料差异没有被称作官方已发布芯片勘误。
- 核验未使用真实浏览器或开发板。此前浏览器预览未获授权，本轮没有绕过；不同屏幕/缩放的实际画面与电气时序、输出电压、计数丢失和电机运行仍需实际验收。

机器可读覆盖表：验证/动画原理逐课覆盖.json。维护时先运行各专项与全量运行检查，再运行文字边界检查和scripts/build_animation_audit.py刷新本报告。
'''
(ROOT / '动画原理深度复核报告.md').write_text(report, encoding='utf8')
print(f"已汇总{len(rows)}课、{manifest['sourceAnchors']}处源码入口；未修改学习记录或固件。")
