"""Build a factual delivery report from saved acceptance evidence; never writes learning data."""
from pathlib import Path
import json
import hashlib
from datetime import datetime, timezone, timedelta

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'验证/动画整改20261028'
def read(name):return json.loads((ROOT/name).read_text(encoding='utf-8-sig'))
semantic=read('验证/动画整改20261028/语义验收.json')
layout=read('验证/动画整改20261028/浏览器布局验收.json')
interaction=read('验证/动画整改20261028/浏览器交互验收.json')
protection=read('验证/动画整改20261028/正式学习数据保护.json')
course=read('web/content/course.json')
assert semantic['passed']==semantic['total']==18
assert len(semantic['coverage'])==52
assert len(layout['rows'])==208
assert not [r for r in layout['rows'] if r['pageWidth']>r['width'] or r['invalidText'] or not r['hasDiagram'] or r.get('svgTextOverflow')]
assert len(interaction['reducedMotionChecks'])==52
assert not [r for r in interaction['reducedMotionChecks'] if not r['reduced'] or not r['diagram'] or not r['caption']]
assert protection.get('MissingFiles',0)==0

tasks=[
('R01','i02','从同一引脚表读取PA31/SCL、PA28/SDA；单板两角色、独立STXDATA回复A5与接收55，软件received和stored分别解释。','正常55/A5、地址无ACK；正常末字节NACK单独说明。'),
('R02','car12','日志queue→CPU取tail→STAT判断→TXDATA→发送缓存/发送电路→PA10独立支路；成功提交后tail才按256格环形规则前进。','队列空0写、UART满0写、可写1写且255→0；整帧容量不足仍按源码丢整帧。'),
('R03','a04','CTL0.ENABLE与DATA0独立节点；初始化和main的两次enable均为控制，output12才写1638码值。','两次使能终点均CTL0；码值1638无mV单位；理想输出与实测分开。'),
('R04','f07','补main置高及完整参数（含PB16测试脚）；约500ms后第一次toggle高→低，第二次低→高。','初值、main、高低有效和回退；约1s完整亮灭周期。'),
('R05','c02','DMA接收电路的点选/聚焦说明和关联代码统一为RX。','接收节点解释RX，u02发送节点仍解释TX；浏览器实际点选与键盘切换。'),
('R06','c02','MSP!四帧逐位/位中心/停止检查展开；UART收齐、DMA请求、读RXDATA、写数组、完成IRQ分开。','4读4写、索引0～3、剩余4→0；D3实际浏览器标记D3:1，重开同位置且暂停。'),
('R07','u03','按main补全关闭、格式、清外设标志、IMASK、清NVIC pending、开IRQ、重开ENABLE/TXE/RXE。','重新使能以前不称接收就绪；FIFO关闭与4格对照分开；ring满与硬件满分开。'),
('R08','u04','明确只是轮询当前低电平；及时发现起始低电平是前提；持续低/中途进入不保证同步。','返回-1时frame_errors仍0；main失败分支才加1，不成功计数也不回发。'),
('R09','c03、c04','读5/16字节全部展开：硬件RX FIFO形成→CPU消费1次→保存对应数组位置；无折叠末字节或二次读取总结。','5/16次配对消费与保存；地址NACK、不匹配16字节目标均不进入成功；RX_DONE不冒充填数组。'),
('R10','s01','固定Mode0每位拆成写MOSI、等5μs、SCLK高、等5μs、读DIN拼rx、SCLK低、tx左移。','00/5A/FF，8次读取与拼接；读时SCLK已高且已等待；Mode1～3仅原理对照。'),
('R11','g02、g03','SleepOnExit只在初始化配置；连续展开3次中断，返回显示按既有策略睡眠，无再次C调用。','SysTick不增外设NVIC/二次启动；两课各自时钟、LOAD和500ms间隔保留。'),
('R12','car13、car14；联查car15、car16','13个动作展开同一10ms周期：测量→CPU误差/P/PI→抗饱和/积分/输出/变化限制→motor_set→比较/波形→假想响应→下周期反馈。','54组独立算法输入序列、首拍300→10、目标≤0归零、双轮独立、整周期/逐动作/回退；计算按float32舍入，假想电机仍明确。'),
('R13','c07、c08','CPU软件结构与TX消息RAM分框，写RAM与提交请求分开；内部回环另有RX RAM及软件rxMsg；外部发送从TX RAM到MCAN再到总线。','c07 buffer1→RX buffer0、ID4/DLC4与00 34 56 78；c08 buffer0、ID4/DLC1、0/1按键示例；无ACK不称成功。'),
('R14','a06','增加CPU→OPA1控制支路，保留PB19→OPA1→PA16→外部PA17负端反馈。','OPEN模式仍需外部反馈；无虚构逐点C代码或精确建立时间，仪表结果待实物。'),
('R15','car06、car07','正常路径先s整车待机、目视停稳、v选方向、按键重启；1ms只在非零旧符号且反号的可选保护分支。','正常不执行1ms；保护分支一次；同号/旧0/command0条件说明；60μs与1ms含义分开。'),
('R16','硬件UART发送与回显','默认完成只陈述本机TX完整帧（含停止位）结束；对端连接/共地/格式匹配为条件，不由STAT推导接收成功。','未连接情景本机仍发完；TXFE=1/BUSY=1保留；不自动产生硬件成功记录。'),
]

stamp=datetime.now(timezone(timedelta(hours=8))).strftime('%Y-%m-%d %H:%M +08:00')
lines=['# 动画实际整改与验收报告','',f'生成时间：{stamp}（北京时间）','',
'**结论：R01～R16的软件整改和专项检查通过；52课已完成软件回归。真实浏览器四种宽度检查通过。200%原生缩放、实物测量和初学者实际理解测试仍待验，因此不宣称原规划第8节所有最终通过条件已经全部满足。**','',
'本次修改当前教程的共用动画、逐课分镜、源码导读及生成定义，历史备份保留。没有为适配动画改动参考固件，也未烧录开发板。','',
'## 1. 保护与变更范围','',f'- 整改前版本：`{protection["Baseline"]}`，包括web、scripts和正式数据SHA256。',
f'- 开工时正式数据目录有{protection["ProtectedFiles"]}个文件；交付核对时有{protection["CurrentFiles"]}个，原文件缺失0。工作期间有并行学习活动，正式记录更新并新增u01草稿，全部原样保留。当前文件与开工指纹不同，不能继续沿用“SHA256完全未变”的早期检查结论。',
'- 69课ID、55个工程键、代码文件键、课程revision及549个旧步骤键保留。旧完成状态不重置。',
'- 新动画进度带版本号；旧版本只回到本动画安全起点并暂停，提示复看。笔记、完成记录和草稿键保留；“已复核”另按动画版本记录，不冒用旧复核结果。',
'- 源文件：`web/practice.js`、`web/signal-engine.js`、`web/peripheral-scenes.js`、`web/practice.css`、`web/app.js`。',
'- 生成定义：`scripts/animation_depth.py`、`scripts/build_teaching.py`、`scripts/build_practice.py`；同步生成`web/content/course.json`、`web/content/teaching.json`。重新生成后SHA256一致。',
'- `scripts/build_v3_report.py --guides-only`同步逐工程跟做说明、实践手册及下载包内的说明；没有重写旧版总结报告，也没有改变包内参考C文件。',
'- 核验入口：`scripts/verify_rectification.mjs`。旧测试中“固定四框”等失效假设改为检查真实节点存在，保留原语义断言。','',
'## 2. 16项关闭情况','',
'以下“通过”仅表示表中列明的软件条件；每项的事件、默认/失败证据见[专项事件证据](验证/动画整改20261028/语义验收.json)。改前依据可对照原规划与备份。','',
'|编号|课程|整改结果|已核验条件|状态|','|---|---|---|---|---|']
for rid,cids,change,test in tasks:lines.append(f'|{rid}|{cids}|{change}|{test}|软件通过|')
lines+=['','## 3. 实际执行的检查','',
f'- 本轮专项：{semantic["passed"]}/{semantic["total"]}组测试通过，计数{semantic["scenarioChecks"]}项情景/算法/逐课检查。该数字混合了算法输入和逐课断言，不能当成同样多的互斥UI选项。',
'- UART独立深查：9/9组、196个配置/输入组合、5685个事件检查。',
'- 全量运行回归：13/13组、52课，152次场景运行；包含播放/暂停、单步、回退、重置、参数、源码入口和学习数据隔离。',
'- 核心外设回归：54/54项、37课；模拟/时钟/RTOS深查9/9项、8课。',
'- 导读事实检查：6/6组、168处实际源码行、27份随包官方实现；不能仅由“源码链接存在”推出所有物理行为已经实测。',
'- 第三版关联与状态回归：23/23项。数据/服务/备份/恢复/附件/草稿/迁移闭环：25/25项，使用独立测试目录。',
'- 真实浏览器：52课×360/768/1280/1920，共208组。逐次等待对应课程标题后检查页面宽度、动画存在、无效文本；768/1280/1920另检查SVG文字框。未发现整页横向溢出或已检文字框溢出。',
'- 减少动画：真实浏览器逐课单步52次，状态、图形和说明可见；另外核对DMA D3标记、RX点选/键盘说明及重开暂停；car12重开也保持暂停。控制台未发现错误。',
'- 代码与多节点图在自身容器滚动。检查是上述确定条件，不能将初始布局采样扩大为“所有时刻所有字形已人工审完”。','',
'### 检查结果文件','',
'|证据|文件|','|---|---|',
'|16项专项、逐课状态、默认/失败及算法证据|[语义验收.json](验证/动画整改20261028/语义验收.json)|',
'|208组真实浏览器布局|[浏览器布局验收.json](验证/动画整改20261028/浏览器布局验收.json)|',
'|减少动画、DMA暂停恢复、缩放限制|[浏览器交互验收.json](验证/动画整改20261028/浏览器交互验收.json)|',
'|正式数据保护|[正式学习数据保护.json](验证/动画整改20261028/正式学习数据保护.json)|',
'|生成一致性|[生成一致性.json](验证/动画整改20261028/生成一致性.json)|',
'|UART逐事件核验|[UART逐课深度核验.json](验证/UART逐课深度核验.json)|',
'|全量运行回归|[动画运行核验.json](验证/动画运行核验.json)|',
'|核心外设回归|[核心外设深度核验.json](验证/核心外设深度核验.json)|',
'|模拟/时钟/RTOS|[模拟时钟与RTOS深度核验.json](验证/模拟时钟与RTOS深度核验.json)|',
'|源码与身份关联|[动画底层导读核验.json](验证/动画底层导读核验.json)|',
'|本地数据闭环|[自动验证结果.json](验证/自动验证结果.json)|','',
'## 4. 52课逐课证据','',
'逐课事实依据、模型范围、检查问题和源码行已保存于课程`teaching.animationDepth`；本表只统计实际软件事件检查，不冒充硬件或真人理解测试。计数0或少量事件的连续模型按规定次数检查。','',
'|课程|工程/官方入口|本次检查事件数|真实源码入口数|恢复|','|---|---|---:|---:|---|']
for row in semantic['coverage']:
 lines.append(f'|{row["id"]}|{row["project"]}|{row["eventsChecked"]}|{row["sourceAnchors"]}|暂停恢复|')
lines+=['','## 5. 实际画面','',
'截图来自独立测试档案，不代表实物运行结果。','',
'![DMA在D3暂停，位标记为D3:1，数组尚未提前填入](验证/动画整改20261028/UART-DMA-D3.png)','',
'![PI首周期输出10，计算节点与驱动、反馈分开](验证/动画整改20261028/双轮PI-首拍10.png)','',
'[同板I²C角色与引脚](验证/动画整改20261028/同板I2C-PA31-PA28.png) · [DAC使能指向CTL0](验证/动画整改20261028/DAC-CTL0-使能.png) · [日志UART支路](验证/动画整改20261028/日志-UART-独立支路.png)','',
'## 6. 待验及边界','',
'1. **200%原生浏览器缩放待验。** 当前IAB缩放快捷键没有改变实际视口或devicePixelRatio，不能把640像素视口或CSS缩放冒称为200%验收。已完成的四宽度检查仍独立有效。',
'2. **实物待验。** 没有开发板、电气/时序/电压/电机测量证据；MG310电压、线序、模块VCC/STBY、CPR和轮径等未知项保持待核对。网页播放不自动勾选硬件通过。',
'3. **初学者实际理解测试待做。** 每课已有“谁执行、数据在哪、为何变化、如何证明”的说明与检查题，但本轮没有组织真人逐课回答，不能宣称已有学习效果统计。',
'4. **模型精度边界保留。** UART为9600标称时间，CPU/IRQ/DMA耗时不精确建模；SPI其他模式是原理比较；c04需要匹配目标；PI曲线是平均计数的一阶假想响应；模拟建立与负载效果仍需测量。',
'5. **源码定位仍需结合上下文阅读。** 168处导读入口逐行核对；共用动态入口会定位实际语句或关联函数供对照，硬件内部行为没有逐位C语句。未把所有硬件行为包装成可直接照抄的完整程序。','',
'## 7. 使用','',
'关闭旧页面后，沿原来的“开始学习.cmd”打开或刷新教程即可使用整改版。原动画暂停点若属于旧版本，会安全回到动画起点并提示复看。若要继续验收，请先完成第6节待验项目，再判断是否达到原规划全部最终条件。','']
(ROOT/'动画实际整改与验收报告-20261028.md').write_text('\n'.join(lines),encoding='utf8')

manifest={}
for name in ['web/practice.js','web/signal-engine.js','web/peripheral-scenes.js','web/practice.css','web/app.js','scripts/animation_depth.py','scripts/build_teaching.py','scripts/build_practice.py','scripts/build_v3_report.py','web/content/course.json','web/content/teaching.json','scripts/verify_rectification.mjs']:
 manifest[name]=hashlib.sha256((ROOT/name).read_bytes()).hexdigest()
(OUT/'交付文件指纹.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2),encoding='utf8')
print(json.dumps({'report':'动画实际整改与验收报告-20261028.md','courses':len(semantic['coverage']),'logicChecks':semantic['scenarioChecks'],'browserLayouts':len(layout['rows']),'remaining':['200%原生缩放','实物测量','真人理解测试']},ensure_ascii=False))
