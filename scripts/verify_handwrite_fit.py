"""核验三栏手敲清单的每个字都留在自己的框里。

两件事分开做，缺一不可：

1. 静态规则审计 —— 新样式里不允许出现任何会把字挤出去或藏起来的写法：
   不用 text-overflow:ellipsis、不用 line-clamp、文本盒子不加 overflow:hidden、
   除“第 N 行”这个小标记外不用 white-space:nowrap，而且每个装文本的盒子
   都必须显式声明 min-width:0 或 overflow-wrap/word-break。

2. 字形边界实测 —— 用本机 Microsoft YaHei / Consolas 的真实字形宽度，
   把清单里每一段真实文字放进最窄的那个盒子（320px 视口、单列、窄屏竖排表格），
   检查最宽的单字是否还塞得进去。这里不使用省略号或裁切来掩盖越界。

刻意不做成“浏览器排版验收”：本仓库没有浏览器自动化，所以宽度模型在下面
明确写死并输出到报告里，任何一条假设变了都能一眼看出。
"""
from pathlib import Path
import json
import re
from PIL import ImageFont

ROOT = Path(__file__).resolve().parents[1]
CSS = (ROOT / 'web/practice.css').read_text(encoding='utf8')
CSS_NOCMT = re.sub(r'/\*.*?\*/', '', CSS, flags=re.S)
COURSES = json.loads((ROOT / 'web/content/course.json').read_text(encoding='utf8'))
FONTS = Path('C:/Windows/Fonts')

# ── 宽度模型（320px 视口，最窄的情况）─────────────────────────────────────
VW = 320
PAGE_PADDING = 48          # #main 左右留白，按保守值取
PLAN_PADDING = 30          # .handwrite-plan 窄屏 padding:15px × 2
PLAN_W = VW - PAGE_PADDING - PLAN_PADDING
ROW_CONTENT = PLAN_W - 24 - 2          # .handwrite-plan>ol>li padding:12 + border
COL_CONTENT = PLAN_W - 28 - 2          # .plan-col padding:12/14 + border
FOLD_CONTENT = PLAN_W - 24 - 2         # .plan-fold padding:9/12 + border
ANCHOR_CONTENT = ROW_CONTENT - 18 - 2  # .plan-anchors>li padding:7/9 + border
CELL_CONTENT = FOLD_CONTENT - 16       # 窄屏竖排：td 占满一行，去掉左右 padding
BADGE_CONTENT = ROW_CONTENT - 18

BOXES = {
    'row': ROW_CONTENT, 'col': COL_CONTENT, 'fold': FOLD_CONTENT,
    'anchor': ANCHOR_CONTENT, 'cell': CELL_CONTENT, 'badge': BADGE_CONTENT,
    # 符号按钮：li 内容宽 − 按钮左右 padding 9×2 − 边框
    'chip': ROW_CONTENT - 20,
    # 逐行注释版：plan 内容宽 − ano-list padding 12×2 − 行号列 32 − 列间距 8 − 边框
    'ano': PLAN_W - 24 - 2 - 24 - 32 - 8 - 2,
    'ano-no': 32,
    'fold2': PLAN_W - 24 - 2,
}

# 字体：中文正文按 Microsoft YaHei，代码按 Consolas，磅值与 practice.css 一致
TEXT = ('msyh.ttc', {12, 13, 17})
MONO = ('consola.ttf', {10, 11, 12})
_cache = {}


def font(kind, size):
    key = (kind, size)
    if key not in _cache:
        name = TEXT[0] if kind == 'text' else MONO[0]
        _cache[key] = ImageFont.truetype(str(FONTS / name), size)
    return _cache[key]


def widest_glyph(kind, size, text):
    f = font(kind, size)
    return max((f.getlength(ch) for ch in set(text) if ch.strip() or ch == ' '), default=0.0)


def full_width(kind, size, text):
    return font(kind, size).getlength(text)


# ── 1. 静态规则审计 ───────────────────────────────────────────────────────
def block(selector):
    """按“选择器组”取声明块：.a,.b{...} 里查 .a 也要能命中。"""
    found = []
    for sel_group, body in re.findall(r'([^{}]+)\{([^{}]*)\}', CSS_NOCMT):
        parts = [p.strip() for p in sel_group.split(',')]
        if selector in parts:
            found.append(body.strip())
    return ' '.join(found) if found else None


AUDIT = []
REQUIRED = [
    ('.handwrite-plan>ol>li>div', ('min-width:0',)),
    ('.handwrite-plan .plan-col', ('min-width:0',)),
    ('.handwrite-plan .plan-table-wrap', ('max-width:100%', 'overflow-x:auto')),
    ('.handwrite-plan .plan-anchors>li', ('overflow-wrap:anywhere', 'word-break:break-word')),
    ('.handwrite-plan .plan-anchors code', ('white-space:pre-wrap', 'overflow-wrap:anywhere')),
    ('.handwrite-plan .plan-col>ul>li>p', ('overflow-wrap:anywhere', 'word-break:break-word')),
    ('.handwrite-plan .plan-col>ul>li>b', ('overflow-wrap:anywhere', 'word-break:break-word')),
    ('.handwrite-plan .plan-fold', ('overflow-wrap:anywhere', 'word-break:break-word')),
    ('.handwrite-plan .plan-fold>summary', ('overflow-wrap:anywhere', 'word-break:break-word')),
    ('.handwrite-plan .plan-fold-note', ('overflow-wrap:anywhere', 'word-break:break-word')),
    ('.handwrite-plan .plan-table td', ('overflow-wrap:anywhere', 'word-break:break-word', 'white-space:normal')),
    ('.handwrite-plan .plan-table th', ('overflow-wrap:anywhere', 'word-break:break-word', 'white-space:normal')),
    ('.handwrite-plan>ol>li', ('min-width:0',)),
    ('.handwrite-plan .plan-file', ('overflow-wrap:anywhere', 'word-break:break-word')),
    ('.handwrite-plan .plan-syms', ('min-width:0',)),
    ('.handwrite-plan .plan-jump', ('white-space:normal', 'overflow-wrap:anywhere', 'word-break:break-word')),
    ('.handwrite-plan .plan-instruction', ('overflow-wrap:anywhere', 'word-break:break-word')),
    ('.spot-hint', ('overflow-wrap:anywhere', 'word-break:break-word', 'min-width:0')),
    ('.handwrite-plan .plan-annotated', ('min-width:0',)),
    ('.handwrite-plan .plan-annotated>summary', ('overflow-wrap:anywhere', 'word-break:break-word')),
    ('.handwrite-plan .ano-list', ('min-width:0',)),
    ('.handwrite-plan .ano-row', ('min-width:0',)),
    ('.handwrite-plan .ano-code', ('white-space:pre-wrap', 'overflow-wrap:anywhere', 'min-width:0')),
    ('.handwrite-plan .ano-note', ('overflow-wrap:anywhere', 'word-break:break-word', 'min-width:0')),
    ('.handwrite-plan .plan-ano-gap', ('overflow-wrap:anywhere', 'word-break:break-word')),
    ('.handwrite-plan .plan-linked', ('overflow-wrap:anywhere', 'word-break:break-word')),
    ('.draft-suggest>li', ('overflow-wrap:anywhere', 'word-break:break-word', 'white-space:normal')),
    ('.draft-editor>.draft-highlight', ('white-space:pre', 'overflow:hidden', 'pointer-events:none')),
    ('.draft-editor>#code-draft', ('caret-color:#ecdeed', 'color:transparent', 'box-sizing:border-box')),
]
for selector, needed in REQUIRED:
    body = block(selector)
    if body is None:
        AUDIT.append(dict(selector=selector, problem='样式选择器缺失'))
        continue
    for prop in needed:
        if prop not in body.replace(' ', ''):
            AUDIT.append(dict(selector=selector, problem='缺少 ' + prop))

BANNED = ['text-overflow', 'line-clamp', 'overflow:hidden']
plan_css_start = CSS.find('三栏手敲清单')
plan_css = CSS[plan_css_start:] if plan_css_start >= 0 else ''
# 手敲区高亮叠层是镜像层：它自己必须 overflow:hidden，靠程序同步滚动跟随 textarea。
# 这不是"把字藏起来"，所以从禁用扫描里剔除这一条规则后再查。
plan_scan = re.sub(r'\.draft-editor>\.draft-highlight\{[^}]*\}', '', plan_css)
for banned in BANNED:
    if banned.replace(' ', '') in plan_scan.replace(' ', ''):
        AUDIT.append(dict(selector='(三栏样式段)', problem='出现禁用写法 ' + banned))
nowrap = re.findall(r'([^{}]+)\{([^}]*white-space:nowrap[^}]*)\}', plan_css)
for sel, _ in nowrap:
    sel = sel.strip().split('\n')[-1].strip()
    if '.plan-line' not in sel:
        AUDIT.append(dict(selector=sel, problem='文本盒子用了 white-space:nowrap'))


# ── 1b. 手敲区叠层：两层度量必须逐项一致，否则文字和光标会错位 ──────────
def declarations(selector):
    out = {}
    for sel_group, body in re.findall(r'([^{}]+)\{([^{}]*)\}', CSS_NOCMT):
        if selector in [p.strip() for p in sel_group.split(',')]:
            for piece in body.split(';'):
                if ':' not in piece:
                    continue
                key, value = piece.split(':', 1)
                out[key.strip()] = value.strip()
    return out


SHARED_METRICS = ['font', 'white-space', 'tab-size', 'border', 'box-sizing', 'letter-spacing']


def strip_important(value):
    return (value or '').replace('!important', '').strip()


def px(value, fallback=0.0):
    m = re.match(r'^\s*(-?[\d.]+)px\s*$', value or '')
    return float(m.group(1)) if m else fallback


def padding_box(decl):
    """把 padding 简写解析成 (上, 右, 下, 左)。"""
    raw = strip_important(decl.get('padding'))
    if not raw:
        return None
    parts = raw.split()
    if len(parts) == 1:
        return (px(parts[0]),) * 4
    if len(parts) == 2:
        return (px(parts[0]), px(parts[1]), px(parts[0]), px(parts[1]))
    if len(parts) == 3:
        return (px(parts[0]), px(parts[1]), px(parts[2]), px(parts[1]))
    return (px(parts[0]), px(parts[1]), px(parts[2]), px(parts[3]))


def line_box(decl):
    """从 font 简写里取 (字号, 行盒高度)。"""
    raw = strip_important(decl.get('font')) or ''
    m = re.match(r'([\d.]+)px\s*/\s*([\d.]+)', raw)
    if not m:
        return None
    size, lh = float(m.group(1)), float(m.group(2))
    return size, size * lh


# textarea 的度量来自所有命中它的规则（原有 #code-draft 加上后加的高特异性规则）
draft_decl = declarations('#code-draft')
draft_decl.update(declarations('.draft-editor>#code-draft'))
overlay_decl = declarations('.draft-editor>.draft-highlight')
gutter_decl = declarations('.draft-editor>.draft-highlight>.ano-gutter')
editor_decl = declarations('.draft-editor')

# 1) 字面必须相同的度量（剥掉 !important 后比较）
for metric in SHARED_METRICS:
    a, b = strip_important(draft_decl.get(metric)), strip_important(overlay_decl.get(metric))
    if not a and not b:
        continue                      # 两层都没声明 -> 用的都是同一个默认值，等价
    if not a or not b:
        AUDIT.append(dict(selector=metric, problem='两层都要声明 %s：textarea=%r 高亮层=%r' % (metric, a, b)))
    elif a.replace(' ', '') != b.replace(' ', ''):
        AUDIT.append(dict(selector=metric, problem='两层 %s 不一致：textarea=%r 高亮层=%r' % (metric, a, b)))

# 2) 几何等价：上内距 / 行盒高度 / 代码左起点 / 右内距
draft_pad, overlay_pad = padding_box(draft_decl), padding_box(overlay_decl)
draft_box, overlay_box = line_box(draft_decl), line_box(overlay_decl)
gutter_width = px(strip_important(gutter_decl.get('width')), 0.0)
if not gutter_width:
    gutter_width = px(strip_important(gutter_decl.get('min-width')), 0.0)
gutter_pad = padding_box(gutter_decl) or (0.0, 0.0, 0.0, 0.0)

if draft_box is None or overlay_box is None:
    AUDIT.append(dict(selector='font', problem='两层都要能从 font 简写里解析出字号/行高'))
else:
    if abs(draft_box[0] - overlay_box[0]) > 0.01:
        AUDIT.append(dict(selector='font-size', problem='两层字号必须相同：textarea=%.2f 高亮层=%.2f' % (draft_box[0], overlay_box[0])))
    if abs(draft_box[1] - overlay_box[1]) > 0.01:
        AUDIT.append(dict(selector='line-box', problem='两层行盒高度必须相同：textarea=%.2f 高亮层=%.2f' % (draft_box[1], overlay_box[1])))

if draft_pad is None or overlay_pad is None:
    AUDIT.append(dict(selector='padding', problem='两层都要声明 padding'))
    if gutter_width:
        AUDIT.append(dict(selector='gutter', problem='行号列宽度已声明为 %.0fpx' % gutter_width))
else:
    if abs(draft_pad[0] - overlay_pad[0]) > 0.01:
        AUDIT.append(dict(selector='padding-top', problem='两层上内距必须相同（否则首行顶边不齐）：textarea=%.1f 高亮层=%.1f' % (draft_pad[0], overlay_pad[0])))
    # 代码左起点 = 容器左内距 + 行号列占位。textarea 自己让出 60px，高亮层靠行内行号占位。
    overlay_code_left = overlay_pad[3] + gutter_width
    draft_code_left = draft_pad[3]
    if abs(draft_code_left - overlay_code_left) > 0.01:
        AUDIT.append(dict(selector='code-left', problem='代码左起点必须相同：textarea=%.1f 高亮层=%.1f（行号%.0f+左内距%.1f）' % (draft_code_left, overlay_code_left, gutter_width, overlay_pad[3])))
    if abs(draft_pad[2] - overlay_pad[2]) > 0.01:
        AUDIT.append(dict(selector='padding-bottom', problem='两层下内距必须相同：textarea=%.1f 高亮层=%.1f' % (draft_pad[2], overlay_pad[2])))

# 3) 左右两个代码区的首行文字顶边必须相等（"顶部平齐"的真正不变式）
heading_decl = declarations('.pane-heading')
note_decl = declarations('.file-role-note')
ref_code_decl = declarations('.reference-code')


def min_height_of(decl):
    raw = strip_important(decl.get('min-height'))
    return px(raw, 0.0) if raw else 0.0


heading_h = min_height_of(heading_decl)
note_h = min_height_of(note_decl)
ref_pad_top = (padding_box(ref_code_decl) or (0.0, 0.0, 0.0, 0.0))[0]
if overlay_pad is None:
    AUDIT.append(dict(selector='first-line', problem='无法解析高亮层 padding，首行对齐无法校验'))
else:
    ref_left_top = heading_h + note_h + ref_pad_top
    draft_left_top = heading_h + note_h + overlay_pad[0]
    if abs(ref_left_top - draft_left_top) > 0.01:
        AUDIT.append(dict(selector='first-line-top', problem='两侧首行顶边不等：参考区 %.1fpx 手敲区 %.1fpx（标题%.0f + 说明%.0f + 代码上内距）' % (ref_left_top, draft_left_top, heading_h, note_h)))
    # 说明条必须两边都存在且同一套规则，否则高度来源不同就会再次错位
    if '.file-role-note' not in CSS_NOCMT or '.readonly-file-note' not in CSS_NOCMT:
        AUDIT.append(dict(selector='file-role-note', problem='两侧说明条必须共用同一套 .file-role-note 规则'))

# 4) 行号列必须和参考区那一列同宽（这才叫"两套一样的行号列"）
ref_gutter = declarations('.line-number')
ref_pad = padding_box(ref_gutter) or (0.0, 0.0, 0.0, 0.0)
ref_gutter_width = px(strip_important(ref_gutter.get('min-width')), 0.0) + ref_pad[3] + ref_pad[1]
if gutter_width and abs(ref_gutter_width - gutter_width) > 0.01:
    AUDIT.append(dict(selector='gutter-width', problem='手敲区行号列 %.0fpx 与参考区 %.0fpx 不一致' % (gutter_width, ref_gutter_width)))

# ── 2. 逐段文字的字形边界 ────────────────────────────────────────────────
def chunks():
    for c in COURSES:
        plan = c.get('handwritePlan')
        if not plan:
            continue
        for item in plan['new']:
            yield 'row', 'text', 12, item['instruction'], c['id'] + ' 说明'
            yield 'row', 'mono', 11, item['file'], c['id'] + ' 文件名'
            for t in item.get('targets') or []:
                yield 'chip', 'mono', 12, t['symbol'], c['id'] + ' 符号按钮'
            for s in item['symbols']:
                yield 'chip', 'text', 12, s, c['id'] + ' 符号'
            yield 'badge', 'text', 10, { 'core': '只写锚点', 'whole': '整段手敲', 'measure': '填写实测值' }[item['scope']], c['id'] + ' 标记'
            for a in item['anchors']:
                yield 'anchor', 'mono', 11, a['code'], c['id'] + ' 锚点代码'
                yield 'chip', 'text', 10, '第 %d 行' % a['line'], c['id'] + ' 行号按钮'
                if a['label']:
                    yield 'anchor', 'text', 11, a['label'], c['id'] + ' 锚点说明'
            rows = item.get('annotated') or []
            if rows:
                hit = sum(1 for r in rows if r['anchor'])
                yield 'fold2', 'text', 12, '逐行注释版 · 真实源码行', c['id'] + ' 注释块标题'
                yield 'fold2', 'text', 11, '%d 行，其中 %d 行是你要写的' % (len(rows), hit), c['id'] + ' 注释块副标题'
                for r in rows:
                    yield 'ano-no', 'mono', 11, str(r['line']), c['id'] + ' 注释块行号'
                    yield 'ano', 'mono', 12, r['code'], c['id'] + ' 注释块代码'
                    yield 'ano', 'text', 12, r['note'], c['id'] + ' 注释块注释'
        for item in plan['copy']:
            yield 'col', 'text', 13, item['label'], c['id'] + ' 照抄标题'
            yield 'col', 'mono', 10, item['file'] + ' 第 ' + item['lines'] + ' 行', c['id'] + ' 照抄位置'
            yield 'col', 'text', 12, item['equivalent'], c['id'] + ' 等价生成'
            yield 'col', 'text', 12, item['note'], c['id'] + ' 照抄说明'
        for item in plan['read']:
            yield 'col', 'text', 13, item['label'], c['id'] + ' 读懂标题'
            yield 'col', 'text', 12, item['note'], c['id'] + ' 读懂说明'
        for t in plan['tokens']:
            yield 'cell', 'mono', 11, t['name'], c['id'] + ' 读表名字'
            yield 'cell', 'text', 11, t['note'], c['id'] + ' 读表说明'
            yield 'cell', 'text', 10, '名字：', c['id'] + ' 竖排标签'
        if plan['pinmap']:
            yield 'fold', 'text', 12, plan['pinmap']['note'], c['id'] + ' 引脚表说明'
            for row in plan['pinmap']['rows']:
                for cell in row:
                    yield 'cell', 'mono', 11, cell, c['id'] + ' 引脚单元格'
        if plan['special']:
            yield 'row', 'text', 12, plan['special'], c['id'] + ' 特别注意'
        yield 'row', 'text', 12, plan['workflow'], c['id'] + ' 流程说明'


rows, issues, tall = 0, [], []
tightest = None
for box, kind, size, text, hint in chunks():
    if not text:
        continue
    rows += 1
    available = BOXES[box]
    w = widest_glyph(kind, size, text)
    if w <= 0:
        continue
    margin = available - w
    if tightest is None or margin < tightest['margin']:
        tightest = dict(box=box, hint=hint, glyph=round(w, 2), available=round(available, 1), margin=round(margin, 2))
    if margin < 0:
        issues.append(dict(box=box, hint=hint, font=(kind, size), glyph=round(w, 2),
                           available=round(available, 1), text=text[:80]))
    # 可读性提示（不算越界）：需要折很多行才装得下，说明该拆短句
    need = full_width(kind, size, text)
    lines = need / available if available else 999
    if lines > 12:
        tall.append(dict(hint=hint, box=box, lines=round(lines, 1), chars=len(text), head=text[:48]))

# 唯一允许 nowrap 的标记：算一遍真实文字的最坏宽度
line_badges = [a['line'] for c in COURSES for item in (c.get('handwritePlan') or {}).get('new', []) for a in item['anchors']]
if line_badges:
    worst = '第 %d 行' % max(line_badges)
    need = full_width('text', 10, worst)
    if need > BADGE_CONTENT:
        issues.append(dict(box='badge', hint='white-space:nowrap 行号标记', font=('text', 10),
                           glyph=round(need, 2), available=BADGE_CONTENT, text=worst))

report = dict(viewport=VW, boxes_needed=rows, outOfBounds=len(issues),
              staticAuditProblems=len(AUDIT), tightest=tightest,
              readabilityWarnings=len(tall),
              model=dict(note='窄屏 320px、单列、表格竖排时每个盒子的可用文字宽度（px）', **BOXES),
              method='静态样式规则审计 + 本机 Microsoft YaHei / Consolas 真实字形边界；不使用省略号或裁切掩盖越界。')
(ROOT / '验证/手敲清单文字边界核验.json').write_text(
    json.dumps(dict(report, issues=issues, audit=AUDIT, readability=tall), ensure_ascii=False, indent=2), encoding='utf8')
print(json.dumps(report, ensure_ascii=False))
if issues or AUDIT:
    for x in issues[:10]:
        print('越界', x)
    for x in AUDIT[:10]:
        print('规则', x)
    raise SystemExit(1)
