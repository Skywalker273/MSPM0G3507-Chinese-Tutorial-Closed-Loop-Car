from pathlib import Path
import json,html,datetime
ROOT=Path(__file__).resolve().parents[1]
def read(p):return json.loads((ROOT/p).read_text(encoding='utf8'))
courses=read('web/content/course.json');pins=read('web/content/pins.json');sources=read('web/content/sources.json');issues=read('web/content/errata.json');examples=read('web/content/examples.json');tests=read('验证/自动验证结果.json')
modules=list(dict.fromkeys(c['module'] for c in courses));steps=sum(len(c['steps']) for c in courses);chars=sum(len(s['body']) for c in courses for s in c['steps']);asset_count=len(list((ROOT/'web/assets').iterdir()))
def save(name,text):(ROOT/name).write_text(text,encoding='utf8')
intro='''# MSPM0G3507 本地学习网站：先读我

## 1. 怎样打开

双击当前文件夹中的 **开始学习.exe**。浏览器会自动打开本机学习网站。

备用入口是 **开始学习.cmd**。若未正常打开，运行 **诊断启动.cmd** 查看具体提示。

网站随包提供Windows x64运行组件，不需要安装Node、Python、npm，不需要输入命令。支持这台Windows电脑使用。网站仅监听127.0.0.1，不需要账号或云端服务。请保留整个文件夹，不要只复制启动图标。

## 2. 第一次做什么

1. 打开“设备与设置”，按实物选择板型。不确定就保留尚未确认。
2. 从第一课认识实物和引脚开始，读清楚启动、供电、开漏和调试限制。
3. 每个步骤先看图，完成动作，再对照“应该看到”的结果。
4. 点击“确认本步并保存”，收到保存成功后进入下一步。
5. 在课末写下实际结果，完成复习题和验收，再保存整课完成。

接线主线采用 **TI 官方 LP-MSPM0G3507 / MSPM0G3507SPMR / LQFP64**。其他厂家板卡应先核对板厂官方原理图、引脚和接口，不能照搬排针位置。本网站允许先阅读；标记官方板硬件实测前需要确认板型。

## 3. 关闭后怎样继续

节点、阅读位置、笔记、复习题、收藏和设置写在 **数据/学习记录.json**。重新打开同一个文件夹的启动入口，点击“继续学习”即可。

笔记输入后约0.8秒自动保存，也可以点击“保存笔记”或按Ctrl+S。关闭前检查右上角“已保存”时间；尚未保存时页面会提醒。不要同时在多个页面编辑同一档案；发生版本冲突时先保留当前文字，再刷新最新记录。

## 4. 怎样备份和搬迁

- 在“我的记录”点击“立即备份”或“导出学习档案”。
- 自动备份位于 **备份** 目录，保留最近30份正常档案备份；导入或恢复前会先备份当前记录。
- JSON导出包含文字记录、进度及附件索引；图片和TXT附件实际保存在 **数据/附件**，不嵌入JSON。
- 搬到新位置或另一台适配的Windows电脑：复制**整个网站文件夹**，再打开开始学习.exe。不要只复制exe或一个浏览器网址。
- 独立备份：至少同时保留“数据”和“备份”目录。更新网站时保留这两个目录。
- 主档案损坏时保留原文件，并显示恢复提示；从“我的记录”恢复已知有效的备份。

## 5. 离线范围

课程正文、配图、全站搜索、引脚卡、勘误摘要、6份PDF、附带源码和原理演示均在本地。

第一次安装CCS/SDK/驱动，以及打开官方外部链接时需要网络。浏览网页不会自动安装开发工具或给芯片烧录。附带的示例快照需要完整MSPM0 SDK和编译器；主线优先在CCS中创建已安装SDK的对应官方工程。

## 6. 看懂几个状态

- 未开始：没有开始这课。
- 进行中：保存了位置、步骤或笔记。
- 待验证：留下了记录，但硬件或结果尚待确认。
- 已完成：步骤、复习题、验收条件与结果记录均已确认。
- 内容已更新：课程修订号改变，旧记录保留，需要重新核对。

原理演示只是教学模型，不代表真实板卡已通过。本站没有把任何硬件实验预设为完成。

## 7. 常见问题

**双击index.html为什么不能正常保存？** 请使用“开始学习.exe/cmd”。本机服务负责把记录写入文件，不能仅靠file://页面保证长期档案。

**关闭浏览器后，本机服务怎么办？** 本机服务可继续等待下次打开，重复启动会复用同一实例。需要完全停止时运行“停止学习服务.cmd”；它只停止本项目记录的进程，记录文件不删除。之后再次打开开始学习即可。

**已经有CCS但画面不一样？** 在设备设置记录版本，参照相应官方版本文档。本课截图固定在MSPM0 SDK 2.11.00.07的CCS快速入门。

**PB18是不是不能用？** 默认BSL触发脚是PA18。PA18的启动时电平与配置有条件要求；PB18有自己的正常复用功能。请读引脚卡，不背绝对化口号。

**资料中两处文字不一致？** 页面标记已发现的差异，保留原始官方文件。接线前以匹配板卡修订的原理图进一步核对。

## 8. 文件用途

开始学习.exe / cmd：普通启动。诊断启动.cmd：显示启动问题。停止学习服务.cmd：停止本项目本机服务。建设报告.md/html：内容、资料和验证情况。完整教程.md：全课程文字版。引脚限制核对表.md：64脚规则快照。官方资料索引.md：来源与版本。验证：独立软件测试档案，不是你的学习记录。
'''
save('使用说明.md',intro)
source_lines=['# 官方资料索引','', '资料查阅与保存日期：2026-10-25。所有技术内容以官方文档与源码为依据，中文为教学重述。','']
for src in sources:
 source_lines += [f"## {src['title']}",f"版本：{src.get('version','')}。",f"官方来源：{src['url']}"]
 if src.get('local'):source_lines += [f"离线文件：资料/{src['local'].split('/')[-1]}",f"SHA-256：{src['sha256']}"]
 source_lines += ['']
source_lines+=['## 官方源码快照',f"仓库：{examples['repository']}",f"固定提交：{examples['commit']}",f"{len(examples['examples'])}组示例、{examples['files']}个文件。原版权和许可保留在文件中。",'','## 官方截图','9张CCS截图来自SDK 2.11.00.07快速入门，具体来源在web/content/official-images.json。','板卡和引脚页面由本地官方PDF渲染；10张原理图为依据官方资料的中文重绘。','运行组件：Node.js v24.18.0 Windows x64；许可见runtime/NODE-LICENSE.txt。']
save('官方资料索引.md','\n\n'.join(source_lines))
pin_lines=['# MSPM0G3507SPMR 64脚限制核对表','', '适用：TI官方LP-MSPM0G3507、LQFP64。脚号按芯片封装排列，不是板上排针顺序。状态与限制以实际配置、板卡修订和勘误矩阵核对。','']
for p in pins:
 pin_lines += [f"## 芯片脚{p['number']} / {p['name']} / {p['type']}",f"模拟：{p['analog'] or '表中未列'}",f"数字复用：{p['digital'] or '专用引脚'}",f"板上位置：{' / '.join(p['locations']) or '见原理图'}"]
 for r in p['rules']:pin_lines += [f"- **{r['label']}**：{r['text']}（{r['source']}，第{r['page']}页）"]
 pin_lines += ['']
save('引脚限制核对表.md','\n\n'.join(pin_lines))
book=['# MSPM0G3507 完整学习手册（网站文字版）','','请优先使用网站的分步、放大图片、限制卡与记录功能。本文保存所有课程正文，便于全文查找与长期留存。硬件操作以适用板卡和对应官方资料核对。','']
for index,c in enumerate(courses):
 book += [f"## {index+1:02d}. {c['title']}",f"阶段：{c['module']}。{c['subtitle']}",f"器材：{c['kit']}",f"相关引脚：{'、'.join(c['pins']) or '无额外接线'}"]
 if c['example']:book += [f"官方示例：实验工程/{c['example']}/README.md"]
 if c.get('pinPlan'):
  book += ['### 引脚配置（先看）','| 信号 | MCU脚 | 板上接点 | 方向/模式 | 初值 | 空闲/有效 |','|---|---|---|---|---|---|']
  book += ['|'+'|'.join(str(p[k]).replace('|','/') for k in ['signal','pin','header','mode','initial'])+'|'+p['idle'].replace('|','/')+' / '+p['active'].replace('|','/')+'|' for p in c['pinPlan']]
 if c.get('practice'):book += [f"完整工程：手敲工程/{c['practice']}/跟做说明.md；完整源码在网站工作台按文件查看。"]
 if c['id']=='car03':
  book += ['### 后续整车预留表（本关尚未全部启用）','| 信号 | MCU脚 | 板上接点 | 最终模式 | 复用限制 |','|---|---|---|---|---|']
  book += ['|'+'|'.join(x[k].replace('|','/') for k in ['signal','pin','header','mode','extra'])+'|' for x in c['reservedPinPlan']]
 for i,st in enumerate(c['steps']):
  book += [f"### {i+1}. {st['title']}",f"操作位置：{st['where']}",st['body'],f"![本步配图](web{st['visual']})",f"**成功现象**：{st['expected']}",f"**排查**：{st['fail']}"]
  if st.get('code'):book += ['```c\n'+st['code']+'\n```']
  source=next(x for x in sources if x['id']==st['source']);book += [f"官方依据：{source['title']}，{('第'+str(st['page'])+'页') if st.get('page') else '对应官方工程/指南章节'}。{source['url']}"]
 book += ['### 复习与验收',c['quiz']['q']]+[f"{'ABC'[i]}. {v}" for i,v in enumerate(c['quiz']['options'])]+[f"答案：{'ABC'[c['quiz']['answer']]}。{c['quiz']['explain']}"]+[f"- {v}" for v in c['criteria']]+['']
save('完整教程.md','\n\n'.join(book))
table='\n'.join(f"| {i+1:02d} | {c['module'].split(' / ')[0]} | {c['title']} | {len(c['steps'])} | {c['example'] or '官方手册/工具文档'} |" for i,c in enumerate(courses))
test_table='\n'.join(f"| {i+1} | {r['name']} | {'通过' if r['pass'] else '未通过'} |" for i,r in enumerate(tests['results']))
report=f'''# MSPM0G3507 本地学习网站建设报告

交付日期：2026年10月25日。位置：C:\\TI学习教程。版本：1.0。本轮已创建本地文件，没有云端发布。

## 已交付的内容

- {len(courses)}课、{steps}个分步节点，步骤正文{chars:,}个字符（含标点与英文，不含官方README与源码）。
- 64只封装引脚的档案、复用、电气条件、启动/板载限制、原文页码与收藏功能。
- {len(issues)}项勘误索引，逐项中文问题摘要、原始标题和本地PDF页码；适用性依官方硅版本矩阵判断。
- {len(examples['examples'])}组官方示例、{examples['files']}个文件，含30组DriverLib、5组FreeRTOS、4组综合子系统。
- 6份TI原始PDF，9张官方CCS截图，10张中文原理重绘图；共{asset_count}个本地视觉资源（含图标）。
- 学习路线、全站离线搜索、引脚地图、4项交互原理模型、笔记和附件、复习题、备份与恢复。
- Windows双击启动exe、备用cmd、诊断与停止入口、随包Node运行组件；不需要用户安装网站开发环境。

## 使用体验

背景采用黑色，面板深灰，重点按钮与节点使用镭射红；正文浅色。切换页面有短暂扫描线与淡入，完成节点后点亮状态；支持减少动画。

课程步骤统一为：目标、操作位置、配图、一个具体动作、成功现象、对应排查、官方出处。每课绑定器材和引脚限制，初次术语另有解释。图片可放大，源码可复制，原始README可离线读。

没有将模型演示或网页访问算作实机验证。硬件课完成前需逐步核对、回答复习题、勾选验收条件并记录实际结果。第三方板需要板厂官方原理图进一步适配。

## 官方资料与版本

数据手册SLASEX6C（2025-10）、技术参考手册SLAU846E（2026-07）、开发板手册SLAU873E（2026-09）、硬件开发指南SLAAE76E（2026-04）、BSL指南SLAU887A（2025-11）、勘误SLAZ742H（2026-08）。资料保留原版权，文件哈希与来源见官方资料索引.md。

CCS截图与操作参照MSPM0 SDK 2.11.00.07官方快速入门。用户实际CCS、编译器、SysConfig和SDK版本在设备档案记录。本轮未安装TI工具链，未宣称官方快照已经在本机编译通过。源码固定提交为{examples['commit']}，保持原始许可。开发工具安装与硬件下载依课程执行。

## 引脚限制的实现

对LQFP64全部64只脚，按数据手册表6-2抽取脚号与功能并检查脚号集合1–64无重复无缺漏。引脚规则与课程提示共用JSON资料，减少不同页面说法冲突。

重点覆盖默认PA18 BSL条件（纠正PB18混淆）、PA0/PA1开漏及上拉、PA19/PA20调试占用、PA2/ROSC、晶振与参考脚、DAC_OUT、VCORE禁止外部负载、板载LED/按键/传感器跳线、高驱动DRV=1串联电阻、电平识别门限、带测试条件的输出速度。

限制写明条件、影响和出处。对未列专属禁用项的脚，仍提示电气、复用、板载线路和勘误核对，不把“未列”解释成无限制。官方gpio_toggle_output README与板卡手册中RGB蓝色跳线文字有差异，页面标记并保留原文，要求与实际板卡修订原理图核对。

## 进度保存与恢复

本机服务仅监听127.0.0.1。浏览器负责界面；JSON档案位于数据/学习记录.json，不以localStorage作为唯一档案。保存先在服务端校验版本，写临时文件、同步并替换，再向页面确认成功；之后才进入下一步骤。多页面过期写入会被拒绝，避免无声覆盖。

保存字段包括当前课与步骤、已核对步骤、状态、笔记、答案、复习标记、收藏、设备与软件信息、附件索引。附件文件位于数据/附件。记录格式schema=1，课程和步骤使用固定编号，完成时记录课程修订号。后续内容修订可以提示复核而保留旧记录。

备份在周期性保存和手动操作等时机生成，最近30份正常备份轮换；导入/恢复前先备份当前档案。损坏主档案不会被默认空档案静默覆盖。导出JSON不内嵌附件，完整搬迁需带数据目录，建议复制整个网站文件夹。

## 课程总表

| 序号 | 阶段 | 课程 | 步骤 | 对应官方工程/依据 |
|---|---|---|---:|---|
{table}

## 软件验证

自动检查{tests['passed']}/{tests['total']}项通过，结果位于验证/自动验证结果.json。测试使用独立数据目录，与正式学习记录分开。

| 序号 | 检查内容 | 结果 |
|---|---|---|
{test_table}

浏览器已验证课程入口、节点保存与跳转、笔记刷新保留、整课验收、PA18/PB18引脚查询和交互原理模型；页面截图保存在当前文件夹。桌面布局进行了实际视觉检查。

## 验证边界与后续使用

本轮没有接入真实开发板，没有执行CCS构建、烧录、外设通信、模拟电路或实时性能测试。课程使用官方已发布例程与原文依据；对应硬件的实测状态由学习者真实记录。外部CAN收发器、编码器、信号源等未绑定具体型号的实验，需补相应器件官方手册确认接线。

本地核心阅读与记录没有外部字体、脚本或运行时网络依赖；官方外链和首次工具下载安装需要网络。本轮没有断开用户整机网络，离线范围通过本地资源检查和本机加载验证，避免影响其他应用。

## 维护与搬迁

更新内容时先备份数据与备份目录。修改课程正文保留固定ID；改变操作含义时提升课程revision。引脚变更在web/content/pins.json的共同资料中维护，并同步引用来源。生成脚本位于scripts，网站运行本身无需这些Python维护脚本。

当前文件夹中可直接双击开始学习.exe。详细操作见使用说明.md；完整正文见完整教程.md；来源与哈希见官方资料索引.md。
'''
review_note='''## 自动审核限制与保留项

Windows EXE启动器已由本机C#编译器编译成功，但运行测试被自动审核以“策略阻止”拒绝，未提供进一步原因。因此EXE运行不列为已通过项目；网页、本机服务、运行组件与数据闭环通过独立测试完成验证。

临时目录搬迁验证副本的清理同样被自动审核以“策略阻止”拒绝，故保留在“验证”目录以供复核。这些是独立测试档案，不属于正式学习记录。没有继续尝试被拒绝的启动与清理操作。

'''
report=report.replace('## 软件验证',review_note+'## 软件验证')
save('建设报告.md',report)
save('课程总览.md','# 课程总览\n\n| 序号 | 阶段 | 课程 | 步骤 | 官方依据 |\n|---|---|---|---:|---|\n'+table)
rows=''.join(f'<tr><td>{i+1:02}</td><td>{html.escape(c["title"])}</td><td>{len(c["steps"])}</td><td>{html.escape(c["module"])}</td></tr>' for i,c in enumerate(courses))
doc=f'''<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>MSPM0G3507 建设报告</title><style>body{{font:15px/1.9 "Microsoft YaHei",sans-serif;background:#0c0d12;color:#e6e8ef;margin:0}}main{{max-width:1000px;margin:auto;padding:50px 30px}}h1{{font-size:38px}}h1 span{{color:#ff4264}}h2{{border-top:1px solid #343744;padding-top:26px;margin-top:35px}}p,li{{color:#b0bacd}}a{{color:#ff8197}}.tag{{color:#ff8ba2;letter-spacing:2px;font-size:12px}}.stats{{display:flex;gap:30px;flex-wrap:wrap;background:#191b25;padding:25px;border:1px solid #3c303c;border-radius:13px}}.stats b{{font-size:30px;color:white;display:block}}table{{width:100%;border-collapse:collapse;font-size:13px}}td,th{{text-align:left;padding:12px;border-bottom:1px solid #303545}}img{{width:100%;border-radius:13px}}code{{background:#242735;padding:4px 8px;border-radius:4px}}small{{color:#8f9bb1}}</style><main><div class="tag">TI OFFICIAL SOURCES / LOCAL LEARNING / 2026.10.25</div><h1>MSPM0G3507<br><span>本地学习网站建设报告</span></h1><p>当前文件夹已具备独立运行所需文件。请回到文件夹，双击 <code>开始学习.exe</code>；备用入口为 <code>开始学习.cmd</code>。</p><div class="stats"><div><b>{len(courses)}</b>课程</div><div><b>{steps}</b>步骤</div><div><b>64</b>引脚档案</div><div><b>87</b>勘误中文摘要</div><div><b>{tests['passed']}/{tests['total']}</b>软件检查</div></div><h2>交付与使用</h2><ul><li>红黑界面、步骤配图、可放大原始图片与原理示意、完整官方源码。</li><li>节点、笔记、复习记录、设备档案与附件索引写入本地文件。</li><li>双击启动，无需安装网站开发工具；CCS/SDK与硬件实验依教程另行准备。</li><li>6份TI官方PDF、39组示例、9张CCS截图、10张中文原理重绘。</li></ul><p><a href="使用说明.md">详细使用说明</a> · <a href="建设报告.md">完整建设报告</a> · <a href="完整教程.md">完整教程文字版</a> · <a href="引脚限制核对表.md">64脚核对表</a> · <a href="官方资料索引.md">官方来源与哈希</a></p><h2>首页预览</h2><img src="网站预览.png" alt="网站实际首页截图"><h2>课程清单</h2><table><thead><tr><th>序号</th><th>课程</th><th>步骤</th><th>阶段</th></tr></thead><tbody>{rows}</tbody></table><h2>验证与范围</h2><p>软件保存闭环、备份恢复、重启与目录搬迁等检查通过。真实开发板的CCS编译、烧录、外设和电路实测尚未执行；网站会保留真实验证状态。第三方板需按板厂官方原理图核对。</p><p>搬迁时复制完整文件夹；JSON导出保留附件索引，图片文件需要随数据目录保留。官方链接和首次工具下载需联网，本地阅读与进度保存无云端依赖。</p><small>保留原始官方文档与源码许可。建设日期2026年10月25日。</small></main></html>'''
doc=doc.replace('</main>','<h2>自动审核限制</h2><p>EXE启动器已编译；其运行测试及临时验证副本清理被自动审核以“策略阻止”拒绝。EXE运行未列为通过项，验证副本保留。网页与数据闭环的17项独立检查通过。</p></main>')
save('建设报告.html',doc)
print('已生成：使用说明、建设报告MD/HTML、完整教程、引脚核对表、官方资料索引、课程总览')

# Preserve V3 documentation when the base reports are refreshed independently.
if (ROOT/'web/content/teaching.json').exists():
    import runpy
    runpy.run_path(str(ROOT/'scripts/build_v3_report.py'))
