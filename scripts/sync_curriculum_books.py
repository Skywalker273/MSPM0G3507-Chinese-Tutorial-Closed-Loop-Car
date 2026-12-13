"""从最终课程数据更新总览和完整教材，保留课/步骤标识与所有正文。"""
from pathlib import Path
import json
R=Path(__file__).resolve().parents[1]
def sync_books(courses=None):
    courses=courses or json.loads((R/'web/content/course.json').read_text(encoding='utf8'))
    route=json.loads((R/'web/content/teaching.json').read_text(encoding='utf8'))
    by={c['id']:c for c in courses};ordered=[by[i] for i in route['order']]
    projects=json.loads((R/'web/content/practice.json').read_text(encoding='utf8'))['projects']
    sources = {s['id']: s for s in json.loads((R/'web/content/sources.json').read_text(encoding='utf8'))}
    meta = json.loads((R/'web/content/examples.json').read_text(encoding='utf8'))
    overview=['# 课程总览','',f'{len(courses)}课 / {sum(len(c["steps"]) for c in courses)}步骤 / {len(projects)}工程；按网站默认路线排列。','', '| 序号 | 课程ID | 阶段 | 课程 | 步骤 | 依据 / 工程 |','|---|---|---|---|---:|---|']
    book=['# MSPM0G3507 完整学习手册（网站文字版）','', '本文由当前课程数据生成，保留每课正文、步骤键、预期结果、引脚、工程与复习题。网站还提供图片放大、源码定位、动画和独立学习记录。编译、软件推演与实物验收分别记录。','']
    for i,c in enumerate(ordered,1):
        project=c.get('practice');ex=c.get('example')
        overview.append(f'| {i:02} | {c["id"]} | {c["module"]} | {c["title"]} | {len(c["steps"])} | {project or ex or "官方手册/工具文档"} |')
        book += [f'## {i:02}. {c["title"]}', '',f'课程：{c["id"]}；阶段：{c["module"]}。{c["subtitle"]}', '', '工程：'+(project or ex or '本课无独立固件工程')+'；前置：'+('、'.join(c['teaching']['prerequisites']) or '无')+'。','', '器材：'+c.get('kit','见网站本课清单'),'']
        if project:
            book += [f'[工程跟做说明](<手敲工程/{project}/跟做说明.md>)','']
            flash = f'手敲工程/{project}/W25Q64实物操作步骤.md'
            if (R/flash).exists(): book += [f'[W25Q64 实物操作步骤](<{flash}>)','']
        if ex:
            if ex.startswith('rtos/'): branch = 'examples/rtos/LP_MSPM0G3507/'+ex[5:]
            elif ex.startswith('subsystems/'): branch = 'examples/nortos/LP_MSPM0G3507/msp_subsystems/'+ex[11:]
            else: branch = meta['base'] + ex
            book += [f'[本地官方示例说明](<实验工程/{ex}/README.md>) · [对应版本的官方源码]({meta["repository"]}/tree/{meta["commit"]}/{branch})','']
        if c.get('sourceFile'):
            book += [f'[本课官方源文件](<实验工程/{c["sourceFile"]}>)','']
        if c.get('pins'): book += ['相关引脚：'+'、'.join(c['pins']),'']
        wiring = c['teaching'].get('wiringDiagram') or c.get('wiringVisual')
        if wiring: book += [f'![本课接线图](<web{wiring}>)','']
        if c.get('pinPlan'):
            book += ['### 引脚配置','', '| 信号 | MCU脚/封装脚/PINCM | 板上接点 | 方向/模式 | 初值 | 空闲/有效 | 连接 | 复用限制 |','|---|---|---|---|---|---|---|---|']
            for p in c['pinPlan']:book.append('| '+' | '.join(str(x).replace('|','/') for x in [p['signal'],f'{p["pin"]}/{p["package"]}/{p["pincm"]}',p['header'],p['mode'],p['initial'],p['idle']+' / '+p['active'],p.get('to',''),p.get('extra','')])+' |')
            book.append('')
        if c.get('reservedPinPlan'):
            book += ['后续整车预留资源','']+['- '+' / '.join(str(p[k]) for k in ('signal','pin','header','mode','extra')) for p in c['reservedPinPlan']]+['']
        if c.get('preflight'): book += ['上电前核对','']+['- '+x for x in c['preflight']]+['']
        for j,s in enumerate(c['steps'],1):
            book += [f'### {j}. {s["title"]}', '', '步骤键：'+s['key'], '', '操作位置：'+s['where'], '',s['body'],'','应看到：'+s['expected'],'']
            if s.get('fail'):book += ['排查：'+s['fail'],'']
            if s.get('visual'):book += ['![本步配图](<web'+s['visual']+'>)','']
            if s.get('code'):book += ['```c',s['code'],'```','']
            ref = sources[s['source']]
            pg = f'，第{s["page"]}页' if s.get('page') else ''
            line = f'依据：[{ref["title"]}{pg}]({ref["url"]})'
            if ref.get('local'):
                dest = '资料/' + ref['local'].removeprefix('/docs/')
                if s.get('page'): dest += f'#page={s["page"]}'
                line += f' · [离线原文](<{dest}>)'
            book += [line,'']
        if c.get('handwritePlan'):
            from handwrite_plan import plan_markdown
            book += ['### 手敲范围','',plan_markdown(c['handwritePlan']),c['handwritePlan']['workflow'],'']
        q=c['quiz'];book += ['### 本课知识核对','',q['q'],'']+[f'{j+1}. {o}' for j,o in enumerate(q['options'])]+['',f'答案：{q["answer"]+1}。{q["explain"]}','','### 验收条件','']+['- '+x for x in c.get('criteria',[])]+['']
    (R/'课程总览.md').write_text('\n'.join(overview)+'\n',encoding='utf8')
    (R/'完整教程.md').write_text('\n'.join(book)+'\n',encoding='utf8')

if __name__=='__main__': sync_books()
