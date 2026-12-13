"""Non-destructive V3 teaching metadata. Does not touch progress, drafts or C files.

Run after either content generator; identifiers, revisions and reference files stay stable.
"""
from pathlib import Path
import json
import re
import html
import textwrap
import unicodedata
from functools import lru_cache
from animation_depth import build_depth

ROOT = Path(__file__).resolve().parents[1]
SECTIONS = [
    ('equipment', '本课实物配置'), ('wiring', '引脚配置与接线'),
    ('limits', '引脚作用与雷点补充'), ('principle', '底层原理与动画演示'),
    ('practice', '手敲工程与实机操作'), ('records', '学习记录、笔记与验收'),
]
MAIN = ['f01', 'f02', 'f03', 'f04', 'f05', 'f06', 'f10', 'z01', 'f07', 'f09',
        'g01', 'g02', 'g03', 'g04', 'u02', 'f08', 'g06']
BRANCHES = [
    ('timing', '时间测量与输入捕获', ['g05']),
    ('uart', 'UART进阶：软件逐位、FIFO与中断缓冲', ['u01', 'u04', 'c01', 'u03']),
    ('i2c', 'I²C：从拉低释放到硬件事务', ['i01', 'i02', 'c03', 'c04']),
    ('spi', 'SPI：软件移位与硬件读写 Flash', ['s01', 'c05', 'c06']),
    ('can', 'CAN：内部回环与真实总线', ['c07', 'c08']),
    ('analog', '模拟：ADC、DAC、比较器与OPA', ['a01', 'a02', 'a03', 'a04', 'a05', 'a06']),
    ('dma', 'DMA：块搬运与UART接收', ['d01', 'c02']),
    ('system', '系统：时钟、低功耗、看门狗与Flash', ['d02', 'd03', 'd04', 'w01', 'w02', 'd05']),
    ('rtos', 'RTOS：任务、队列与阻塞', ['r01', 'r02', 'r03']),
    ('capstone', '综合练习与可复现实验包', ['p02', 'p03', 'p04', 'p05', 'p01']),
]


def read(name, fallback):
    p = ROOT / name
    return json.loads(p.read_text(encoding='utf8')) if p.exists() else fallback


def item(name, quantity, purpose, required=True, interface='', electrical=''):
    return dict(name=name, quantity=quantity, purpose=purpose, required=required,
                interface=interface, electrical=electrical)


@lru_cache(maxsize=32)
def _diagram_font(size, bold=False):
    """Use the same named CJK font as the SVG when available; no runtime dependency."""
    try:
        from PIL import ImageFont
        path = Path('C:/Windows/Fonts/msyhbd.ttc' if bold else 'C:/Windows/Fonts/msyh.ttc')
        return ImageFont.truetype(str(path), size) if path.exists() else None
    except (ImportError, OSError):
        return None


def _diagram_text_width(text, size, bold=False):
    font = _diagram_font(size, bold)
    if font is not None:
        return float(font.getlength(text))
    # Conservative portable fallback: CJK and wide capitals each reserve a full em.
    return sum(0 if unicodedata.combining(ch) else size if unicodedata.east_asian_width(ch) in 'WF' or ch in 'MW@%#' else size * .72 for ch in text)


def _diagram_wrap(text, width, size, bold=False):
    """Wrap every character, including long unbroken identifiers, without dropping text."""
    result = []
    for paragraph in str(text or '').split('\n'):
        line = ''
        for ch in paragraph:
            if line and _diagram_text_width(line + ch, size, bold) > width - 4:
                result.append(line)
                line = ch
            else:
                line += ch
        result.append(line)
    return result or ['']


def _diagram_lines(text, x, top, width, size, color, bold=False, box=''):
    lines = _diagram_wrap(text, width, size, bold)
    font = _diagram_font(size, bold)
    ascent, descent = font.getmetrics() if font is not None else (size * 1.2, size * .3)
    line_height = max(size * 1.55, ascent + descent + 2)
    baseline = top + ascent
    spans = ''.join(f'<tspan x="{x}" y="{baseline + i * line_height:.2f}">{html.escape(line)}</tspan>' for i, line in enumerate(lines))
    markup = f'<text data-fit-box="{box}" data-wrap-width="{width}" font-family="Microsoft YaHei, Noto Sans CJK SC, sans-serif" font-size="{size}" font-weight="{700 if bold else 400}" fill="{color}">{spans}</text>'
    return markup, (len(lines) - 1) * line_height + ascent + descent


def wiring_diagram(c):
    rows = c.get('pinPlan', [])
    if not rows:
        return None
    width, margin, left_x, left_w, right_x, right_w, padding = 1000, 28, 28, 322, 474, 498, 16
    title, title_h = _diagram_lines('本课逻辑接线 / ' + c['id'] + ' · 与上表使用同一份引脚配置', margin, 19, width - margin * 2, 15, '#ff7394', True, 'canvas')
    y = 19 + title_h + 22
    content = [title]
    for i, r in enumerate(rows):
        left_parts, right_parts = [], []
        left_top = right_top = y + padding
        def line_at(text, x, top, available, size, color, bold, key):
            return _diagram_lines(text, x + padding, top, available - padding * 2, size, color, bold, key)
        # Classify the local pin, never the peer's RX/TX name in the connection text.
        mode, signal, endpoint = r['mode'], r['signal'].upper(), r['to']
        incoming, outgoing = '输入' in mode, '输出' in mode
        if not incoming and not outgoing and '模拟参考' not in mode:
            incoming = signal == 'RX' or bool(re.search(r'\binput\b|\b(?:Positive|Negative) Channel\b|^Debug Clock$', endpoint, re.I))
            outgoing = signal == 'TX' or bool(re.search(r'\boutput\b', endpoint, re.I))
        both = '双向' in mode or (incoming and outgoing) or (signal in ['SCL', 'SDA'] and '开漏' in mode) or bool(re.search(r'^Debug Data In Out$', endpoint, re.I))
        if both:
            incoming = outgoing = True
        color = '#78d0ce' if incoming else '#ff7899'
        for text, size, fill, bold in [(r['pin'], 19, color, True), ('位置：' + r['header'], 12, '#cbb4c9', False), ('模式：' + r['mode'], 12, '#b9a1b9', False)]:
            part, text_h = line_at(text, left_x, left_top, left_w, size, fill, bold, f'left-{i}')
            left_parts.append(part)
            left_top += text_h + 7
        for text, size, fill, bold in [(r['signal'], 15, '#ecdae7', True), ('另一端：' + r['to'], 13, '#c4acc3', False)]:
            part, text_h = line_at(text, right_x, right_top, right_w, size, fill, bold, f'right-{i}')
            right_parts.append(part)
            right_top += text_h + 9
        row_h = max(108, left_top - y - 7 + padding, right_top - y - 9 + padding)
        cy = y + row_h / 2
        markers = ('marker-start="url(#v3-arrow)" marker-end="url(#v3-arrow)"' if both else 'marker-start="url(#v3-arrow)"' if incoming else 'marker-end="url(#v3-arrow)"' if outgoing else '')
        direction = 'bidirectional' if both else 'input' if incoming else 'output' if outgoing else 'reference'
        content.append(f'<g data-direction="{direction}"><title>{html.escape(r["signal"] + "：" + r["to"] + "；" + r["mode"])}</title><rect id="left-{i}" x="{left_x}" y="{y:.2f}" width="{left_w}" height="{row_h:.2f}" rx="12" fill="#211b25" stroke="#4a3443"/><rect id="right-{i}" x="{right_x}" y="{y:.2f}" width="{right_w}" height="{row_h:.2f}" rx="12" fill="#1b171f" stroke="#3b2a39"/>{"".join(left_parts)}{"".join(right_parts)}<path d="M{left_x + left_w + 8} {cy:.2f} H{right_x - 10}" stroke="{color}" stroke-width="2" {markers}/></g>')
        y += row_h + 16
    footer, footer_h = _diagram_lines('教学逻辑图；接口朝向、供电与跳帽仍按匹配实物修订的TI原理图核对。GND共参考。', margin, y + 5, width - margin * 2, 12, '#9b889f', False, 'canvas')
    content.append(footer)
    height = y + 5 + footer_h + 22
    svg = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height:.2f}" role="img" aria-label="{html.escape(c["id"])}本课引脚逻辑连接教学示意"><defs><marker id="v3-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10Z" fill="#bb8eaa"/></marker></defs><rect id="canvas" width="{width}" height="{height:.2f}" rx="16" fill="#111015"/>{"".join(content)}</svg>'
    name = 'v3-wiring-' + c['id'] + '.svg'
    (ROOT / 'web/assets' / name).write_text(svg, encoding='utf8')
    return '/assets/' + name


def equipment(c):
    cid = c['id']
    dual = False  # 通信实物课改为一块 LaunchPad 搭配 GY-521 或 W25Q64。
    result = [
        item('TI LP-MSPM0G3507开发板', '2块' if dual else '1块',
             '目标板与配对端' if dual else '目标芯片、XDS110下载调试与板载器件',
             interface='MSPM0G3507SPMR / LQFP64；板型与修订按实物核对',
             electrical='首次只沿官方USB供电；不把5V排针当普通GPIO电平'),
        item('可传数据的USB线', '2根' if dual else '1根', '供电、下载、调试与串口桥接',
             interface='官方LaunchPad为Micro-B；其他板型按实物接口匹配',
             electrical='线缆须支持数据；连接前核对供电来源'),
        item('Windows电脑与CCS', '1套', '阅读资料、编译、加载ELF及调试变量',
             interface='CCS/XDS110；网站随附本地GNU编译组件',
             electrical='编译成功与实机运行分别记录'),
    ]
    if (c.get('pinPlan') or c.get('hardware')) and cid not in {'u02', 'f08', 'c01', 'z01', 'f07', 'g04'}:
        result.append(item('跳线帽与杜邦线', '按下方引脚表逐根准备', '完成本课指定信号与参考地连接',
                           interface='J101保留所需下载/串口通路；断电改线',
                           electrical='输入输出不可争用；模块与开发板共地，先核对模块供电和引脚顺序'))
    if cid in {'z01', 'f07'}:
        result.append(item('板载 RGB 指示灯', '开发板自带', '直接观察蓝灯' if cid == 'z01' else '直接观察蓝、红、绿三色灯',
                           interface='PB22/J5 蓝；PB26/J6 红；PB27/J7 绿，出厂已接通',
                           electrical='原装板跳帽设置不用动；若曾改动且灯不亮，断电后才核对板卡原理图'))
    if cid.startswith(('u', 'car')) or cid in ['f08', 'c01', 'c02', 'p02']:
        terminal_purpose = ('只观察开发板每半秒输出的U，不用从电脑发送字符'
                            if cid in {'u02', 'c01'} else '按真实COM口观察日志、发送本课字节')
        result.append(item('串口终端', '1个', terminal_purpose,
                           interface='UART0经板载XDS110；外接终端需断开冲突通路',
                           electrical='本课实际波特率以配置和下方步骤为准；关闭本地回显及流控'))
    if cid == 'f08':
        result.append(item('板载S2按键', '开发板自带1个', '响应问号命令时返回真实按键状态',
                           interface='PB21数字输入；按键位置与连接以本课板卡图核对',
                           electrical='本工程启用上拉，按下读低；无需额外接线'))
    if cid in ['u01', 'u04', 'u02', 'c01', 'g04', 'g05', 'g06', 'i01', 'i02', 's01', 'c06', 'p03'] or cid.startswith('car'):
        required = cid in ['g04', 'g05', 'g06', 'p03', 'car04', 'car05', 'car08']
        result.append(item('示波器或逻辑分析仪及探头', '1套' if required else '选配1套', '验证电平、位时间、相位或PWM频率',
                           required=required, interface='探头接本课信号脚与GND参考',
                           electrical='输入量程、地夹连接与被测电路兼容；不将地夹跨接电源'))
    if cid in ['g05', 'g06']:
        result.append(item('双通道可控信号源' if cid == 'g06' else '可控方波信号源', '1台',
                           '产生相差90°的AB相输入' if cid == 'g06' else '提供已知周期与占空比输入',
                           interface='信号脚按本课引脚表；g06仅展示单个硬件QEI实例',
                           electrical='输出满足3.3V接口门限；输入不得悬空；幅度先测量'))
    if cid in ['a01', 'a02', 'a03', 'a05', 'a06', 'p02', 'p04']:
        result.append(item('可调受控电压源与万用表', '各1套', '提供并测量实际模拟输入',
                           interface='接本课指定模拟输入与模拟参考地',
                           electrical='先核对VDD、VREF与该模拟脚范围，再缓慢施加输入；不接未指定传感器'))
    elif cid in ['a04', 'd03']:
        result.append(item('万用表或适合量程的测量仪', '1套', '测量输出电压' if cid == 'a04' else '测量规定供电路径电流',
                           interface='按官方测量接线及J101隔离条件',
                           electrical='先选量程和端子；电流测量不能直接跨接电源'))
    if cid in ['c03', 'c04', 'i01', 'i02']:
        result.append(item('I²C上拉电阻', '每线应有有效上拉；是否另加先看模块', '在线路释放时建立高电平',
                           interface='接双方认可的逻辑电源；避免重复上拉过强',
                           electrical='先查 GY-521 模块是否已有上拉及上拉到哪路电源；需要外加时接到 3.3V，阻值结合已有电阻和总线条件确定'))
        result.append(item('GY-521 / MPU6050 模块', '1块', '作为软件和硬件 I²C 的同一个真实读数对象',
                           interface='SCL、SDA、VCC、GND；AD0 状态决定通常使用的 7 位地址 0x68 或 0x69',
                           electrical='按所购模块电路核实 3.3V 供电、引脚顺序及 SCL/SDA 上拉电压'))
    if cid in ['s01', 'c05', 'c06']:
        result.append(item('W25Q64 SPI Flash 模块', '1块', '软件和硬件 SPI 共用，先读芯片 ID，再学习指定测试区读写',
                           interface='CS、SCLK、DI(MOSI)、DO(MISO)、VCC、GND；WP/HOLD 依模块电路核对',
                           electrical='模块供电和逻辑信号均按 3.3V 核实；不可把裸芯片引脚顺序套到模块排针'))
    if cid == 'c08':
        result += [item('CAN收发器模块与匹配对端', '各1套', '连接MCAN逻辑接口与真实CANH/CANL总线',
                        interface='具体型号、CAN FD能力、供电与引脚仍须选定后核对',
                        electrical='不得将MCU_TX/RX直接接CANH/CANL；确认3.3V逻辑兼容'),
                   item('总线线缆与终端匹配', '按拓扑准备', '形成符合物理层要求的总线',
                        interface='终端位置、阻值和线长按收发器官方要求',
                        electrical='先断电检查连接；内部回环不证明真实ACK成功')]
    if cid.startswith('car'):
        n = int(cid[3:])
        result += [item('绿色TB6612扩展模块', '1块', '控制双路有刷电机',
                        interface='模块具体型号、VCC/STBY接法待厂家资料与实物核对',
                        electrical='VM与逻辑VCC分开辨认；未确认条件保持STBY低'),
                   item('轮趣MG310霍尔编码器电机', '2只', '双轮驱动与AB相反馈',
                        interface='电机端、编码器供电及AB线序待核对；不按线色猜测',
                        electrical='额定电压、减速比、编码器输出电路和供电范围待确认'),
                   item('独立电机电源及可控断电开关', '1套', '给VM供电并提供停机手段',
                        required=n >= 6,
                        interface='第1～5关保持电机电源断开；按当前关卡逐步接入',
                        electrical='额定值须匹配已确认电机/模块；逻辑共地，不从MCU GPIO供电'),
                   item('车轮、底盘与架空支撑', '1套', '测轮径、标定CPR及架空低占空比验收',
                        required=n >= 6, interface='轮胎有效直径与输出轮10圈标定单独记录',
                        electrical='CPR、轮径等标定初值保持0；不因阅读进度自动确认')]
    return result


def section_for(step):
    key, title = step['key'], step['title']
    if key.endswith('record') or re.search('记录|保存证据|复习|验收包', title): return 'records'
    if key.endswith('wire') or re.search('接线|逐根|连接.*信号', title): return 'wiring'
    if re.search('限制|禁用|雷点|供电|BSL|引脚不是', title): return 'limits'
    if re.search('器材|确认.*板型|所需.*实物|认清.*线', title): return 'equipment'
    if key.endswith(('build', 'run')) or re.search('编译|下载|实测|断点|加载|排错|打开.*工程|手敲', title): return 'practice'
    return 'principle'


def prerequisites(c):
    cid = c['id']
    exact = {
        'f01': [], 'f02': ['f01'], 'f03': ['f01', 'f02'], 'f04': ['f03'],
        'f05': ['f04'], 'f06': ['f05'], 'f10': ['f02', 'f06'],
        'z01': ['f06', 'f02'], 'f07': ['z01'], 'f09': ['z01'], 'g01': ['f09', 'z01'],
        'g02': ['z01'], 'g03': ['g02'], 'g04': ['g02'], 'g05': ['g02', 'g04'],
        'u01': ['z01', 'g03'], 'u04': ['u01', 'f09'], 'u02': ['z01', 'g03'],
        'c01': ['u02'], 'f08': ['u02', 'f09'], 'u03': ['f08', 'g01'],
        'g06': ['g01'], 'c02': ['u02', 'd01'], 'd01': ['z01'],
        'i01': ['z01', 'f08'], 'i02': ['i01'], 'c03': ['i02'], 'c04': ['c03'],
        's01': ['z01', 'g03'], 'c05': ['s01'], 'c06': ['c05'],
        'c07': ['u02'], 'c08': ['c07'],
        'a01': ['f02', 'f06'], 'a02': ['a01'], 'a03': ['a01', 'g02'],
        'a04': ['a01'], 'a05': ['a01'], 'a06': ['a01'],
        'd02': ['g02', 'u02'], 'd03': ['d02', 'g01'], 'd04': ['g02'],
        'w01': ['d04'], 'w02': ['d04'], 'd05': ['f06'],
        'r01': ['u03', 'g03'], 'r02': ['r01'], 'r03': ['r01', 'g03'],
        'p02': ['a01', 'u03'], 'p03': ['g01', 'g04'], 'p04': ['a03', 'a04'],
        'p05': ['g03', 'u03'], 'p01': ['p05'],
    }
    if cid.startswith('car'):
        n = int(cid[3:])
        stages = [(3, ['f06', 'f02', 'z01', 'u02']),
                  (7, ['z01', 'f09', 'g02', 'g04']),
                  (10, ['g01', 'g06']), (12, ['g02', 'u03']),
                  (14, ['car10', 'car11', 'car12']), (16, ['car14', 'car12'])]
        result = ['car11','car12','car16'] if n == 17 else next(ids[:] for end, ids in stages if n <= end)
        if n > 1: result.insert(0, f'car{n-1:02d}')
        return list(dict.fromkeys(result))
    return exact.get(cid, [])


def pin_roles(c, pins):
    result = []
    rows = c.get('pinPlan', [])
    covered = {r['pin'] for r in rows}
    rows = rows + [dict(pin=p, signal='本课限制核对', mode='见官方专用条件', idle='依实际电路',
                        initial='未启用本课输出', to='引脚档案')
                   for p in c.get('pins', []) if p not in covered]
    for r in rows:
        p = pins.get(r['pin'], {})
        rules = p.get('rules', [])
        hazards = ([r['extra']] if r.get('extra') else []) + [x['text'] for x in rules]
        signal = r['signal']
        purpose = f"{signal}：{r.get('to', '按本课信号通路连接')}"
        if signal == 'TX': purpose = '把UART串行数据送到对端RX；本机主动输出，不能并联其他推挽输出'
        if signal == 'RX': purpose = '接收对端TX；本机作为输入，线路电平由对端发送器决定'
        reset = '复位状态独立于程序初值；先按数据手册、板载上下拉和启动配置核对，再运行初始化。'
        if r['pin'] == 'PA18': reset = 'PA18与默认高有效BSL进入条件有关；还受启动配置及时序约束。PB18不是默认BSL脚。'
        if r['pin'] in ['PA19', 'PA20']: reset = '保留SWD下载调试通路；复用前确认仍有恢复与调试路径。'
        if r['pin'] in ['PA0', 'PA1']: reset += ' 此脚为开漏类型；写高表示释放，实际高电平需要有效上拉。'
        if r['pin'] == 'VCORE': reset = 'VCORE是内核稳压电容节点，按官方要求接电容；不外加电压、不给模块供电。'
        refs = [dict(id={'bootloader': 'bsl', 'launchpad': 'board', 'reference': 'trm'}.get(x.get('source'), x.get('source', 'datasheet')), page=x.get('page')) for x in rules]
        refs.append(dict(id='board', page=20))
        refs = [dict(t) for t in dict.fromkeys(tuple(x.items()) for x in refs)]
        result.append(dict(pin=r['pin'], signal=signal, purpose=purpose,
                           direction=r.get('mode', ''), idle=r.get('idle', ''),
                           initial=r.get('initial', ''), reset=reset, hazards=hazards,
                           change=['PINCM及功能选择', 'GPIO位掩码、方向、初值和输入使能',
                                   '外设实例/通道/IRQ配置', '实际排针、板载负载、跳帽及接线图'], sources=refs))
    return result


def scene(c, projects):
    cid, project = c['id'], c.get('practice')
    configured_family = c.get('animation')
    family = configured_family or {'a04': 'dac', 'a05': 'comparator', 'a06': 'opa',
                                    'd02': 'clock', 'd05': 'flash', 'r01': 'rtos',
                                    'r02': 'rtos', 'r03': 'rtos'}.get(cid, 'reading')
    if family in ['dac', 'comparator', 'opa', 'clock', 'flash', 'rtos']:
        configured_family = family
        c['animation'] = family
    variant = project or cid
    params = {}
    paths = {
        'gpio': ['CPU位掩码', 'DOUT锁存', 'PINCM复用', 'DOE', '实际引脚/负载'],
        'irq': ['外部边沿', 'GPIO事件', 'IMASK', 'NVIC', 'ISR', '事件清除'],
        'timer': ['时钟源', '分频', '计数/LOAD', '事件', 'CPU或输出'],
        'pwm': ['时钟', '计数器', '比较值', '更新边界', 'PWM引脚'],
        'capture': ['外部边沿', '锁存计数', '捕获寄存器', 'IRQ', 'CPU读取'],
        'uart': ['CPU', 'TXDATA写入口', '4格发送FIFO', '内部串行器（功能示意）', 'TX引脚', '波形', '通用接收端'],
        'i2c': ['MSPM0 拉低/释放', 'GY-521 应答/输出', '3.3V 上拉', '实际 SCL/SDA', 'ACK/NACK 与读数'],
        'spi': ['MSPM0 发命令', 'CS 与 SCLK', '实际 MOSI/MISO', 'W25Q64 返回数据', 'CPU 保存读数'],
        'can': ['MCAN消息RAM', '发送请求', '仲裁', '收发器/总线或内部回环', '过滤', 'ACK'],
        'dma': ['源数据项', '读源地址', 'DMA通道', '写目标地址', '剩余数量', '完成IRQ'],
        'adc': ['模拟输入', '采样保持', '转换', '结果寄存器', 'CPU读取'],
        'encoder': ['AB输入', '前后状态', '合法性判断', '有符号计数', '输出轮标定'],
        'pi': ['采样计数差', '速度', 'P/PI', '限幅/抗积分饱和', 'PWM', '电机', '编码器反馈'],
        'wwdt': ['计数时钟', '闭窗', '开窗', '服务或超时', '计数重启/复位原因'],
        'power': ['时钟来源', '电源策略', 'CPU睡眠', '继续运行的外设', '唤醒'],
        'clock': ['来源', '稳定等待', '分频', '切换', '外设时序变化'],
        'flash': ['地址归属', '扇区擦除', '编程', '状态', '读回比较'],
        'dac': ['数字码值', '参考电压', 'DAC转换', '模拟输出测量'],
        'comparator': ['两个模拟输入', '阈值/迟滞', '比较结果', '事件'],
        'opa': ['输入电压', '反馈连接', '输出与输入关系', '实测'],
        'rtos': ['就绪任务', '运行/阻塞', '队列', '节拍', '唤醒'],
    }
    if family == 'uart':
        params = dict(baud=9600, dataBits=8, parity='none', stopBits=1, byte=85,
                      fifoDepth=4, holdingDepth=1, bitTimeUs=1000000 / 9600,
                      frameTimeUs=1000000 * 10 / 9600)
        # Official sample courses may have different actual divisors. Preserve them.
        config = '\n'.join(f['code'] for f in projects.get(project, {}).get('files', [])
                           if f['name'].startswith(str(project) + '/') and f['name'].endswith(('.h', '.c')))
        match = re.search(r'#define\s+UART_0_BAUD_RATE\s+\(?(\d+)', config)
        if match: params['baud'] = int(match[1])
        params['bitTimeUs'] = 1000000 / params['baud']
        params['frameTimeUs'] = 10000000 / params['baud']
        params['nominalBitTimeUs'] = params['bitTimeUs']
        params['nominalFrameTimeUs'] = params['frameTimeUs']
        if project == 'uart_dma':
            family, variant = 'uart', 'rx-dma'
            match = re.search(r'#define\s+UART_PACKET_SIZE\s+\(?(\d+)', config)
            params.update(buffer='gRxPacket', length=int(match[1]) if match else 4,
                          source='&UART_0_INST->RXDATA', destination='&gRxPacket[0]',
                          sourceIncrement=False, destinationIncrement=True, widthBits=8,
                          channel='DMA_CH0_CHAN_ID = 0', completion='UART0 IRQ / DMA_DONE_RX',
                          exampleBytes=[77, 83, 80, 33])
    if project == 'dma_block': params = dict(count=16, widthBits=32, source='gSrcData', destination='gDstData', sourceIncrement=True, destinationIncrement=True)
    if family == 'uart':
        if project in ['uart_bitbang', 'uart_bitbang_echo']:
            params.update(executor='CPU / GPIO', configuredBitDelayUs=104,
                          configuredHalfBitDelayUs=52 if project == 'uart_bitbang_echo' else None,
                          timingBasis='串行图用标称9600bps；实际软件延时还包含指令开销与中断影响')
        else:
            freq, oversampling, integer, fractional = 32000000, 16, 208, 21
            params.update(clockSource='BUSCLK', configuredClockHz=freq,
                          oversampling=oversampling, integerDivisor=integer, fractionalDivisor=fractional,
                          baudFromConfiguredNominalClock=freq / (oversampling * (integer + fractional / 64)),
                          actualFifoEnabled=project != 'uart_irq_ring',
                          timingBasis='波形按标称串行时间展示；分频估算不是板端实测，CPU访问事件不占一个固定位宽')
    if cid == 'a03':
        params.update(adcInputChannel=2, resultSlots=[0, 1, 2, 3], sampleTimeFields=[100, 50, 100, 50],
                      timer='TIMG0', timerLoad=4095, timerClock='LFCLK / 9', timerMode='ONE_SHOT',
                      nominalTriggerSeconds=1.125, eventChannel=1, pauseAfterRead=True)
    if project == 'uart_irq_ring': params['softwareRing'] = dict(capacity=64, usable=63, producer='ISR/head', consumer='main/tail')
    if cid.startswith('car'): params.update(pwmHz=20000, controlPeriodMs=10, logPeriodMs=100,
                                             cpr=None, wheelDiameter=None, hardwareConfirmed=False,
                                             decoder='双轮GPIO正交状态查表；不是两套硬件QEI')
    data_path = paths.get(family, ['实物/资料', '核对', '操作', '记录'])
    if project == 'uart_dma': data_path = ['对端串行数据', 'PA11 / UART0_RX', '接收解码与RX FIFO', '固定RXDATA源', 'DMA CH0 / 8位搬运', 'gRxPacket[0..3]', 'UART0 DMA_DONE_RX', 'CPU检查数组']
    if project == 'uart_bitbang': data_path = ['CPU取字节', '位掩码', 'GPIO PA10写电平', 'SysTick延时', '下一位', 'TX波形']
    if project == 'uart_bitbang_echo': data_path = ['PA11输入', '起始确认', '位中心采样', 'CPU逐位重组', '停止位检查', 'GPIO PA10软件回发']
    if project == 'uart_register': data_path = ['main选择0x55', 'UART0初始化与9600分频', 'TXFF检查', 'TXDATA提交', 'UART0硬件移位', 'PA10输出完整8N1帧', '电脑终端显示U']
    if project == 'uart_echo': data_path = ['电脑发送A或?', 'PA11/UART0硬件接收', 'RXFE检查与RXDATA读取', '普通字节回显／问号分支', 'PB21按键状态与查询计数', 'TXDATA提交', '电脑终端显示结果']
    if project == 'uart_irq_ring': data_path = ['UART0 RX FIFO', 'ISR读RXDATA', '软件ring[64] / head', 'main读取tail', '满空与丢弃计数', 'TXDATA回发']
    if cid == 'a03': data_path = ['TIMG0单次计时', '事件通道1触发ADC0', '同一通道2连续四次采样', 'MEM0～MEM3各自保存', 'MEM3就绪事件/IRQ', 'CPU读gADCResult[0..3]', '__BKPT暂停观察']
    if cid == 'c07': data_path = ['CPU写TX buffer 1', 'MCAN内部回环', '本课ID=4过滤与RX buffer 0', '完成事件/IRQ', 'CPU读取消息RAM并比较4字节']
    if cid == 'c08': data_path = ['CPU写消息RAM / ID=4 / DLC=1', 'MCAN发送请求', '收发器与外部总线', '同格式标准ID仲裁示意', '对端合法帧检查和ACK', '发送状态；应用处理另行验证']
    if cid == 'c04':
        params.update(writeLength=1, readLength=14, repeatedStart=True,
                      peerRequirement='GY-521 已按实际模块地址应答；先写起始寄存器地址 0x3B，再重复起始连续读取 14 字节')
    if cid == 'c03':
        params.update(writeLength=1, readLength=1, repeatedStart=True,
                      peerRequirement='GY-521 已按实际模块地址应答；先写 WHO_AM_I 寄存器地址 0x75，再读取 1 字节')
    return dict(family=configured_family, plannedFamily=family, variant=variant, pins=c.get('pinPlan', []),
                resources=c.get('resources', []), dataPath=data_path,
                parameters=params, sourceLinks=[dict(id='trm', page=1244), dict(id='trm', page=1304), dict(id='trm', page=1305)] if family == 'uart' else [],
                modelOnly=True, execution='教学离散事件；运动为可视插值，不代表MCU指令级仿真')


def apply_teaching(courses, write_route=True, project_data=None):
    from curriculum_review import apply_review
    apply_review(courses)
    pins = {p['name']: p for p in read('web/content/pins.json', [])}
    projects = project_data if project_data is not None else read('web/content/practice.json', {}).get('projects', {})
    ids = {c['id'] for c in courses}
    main = [x for x in MAIN if x in ids]
    car = sorted(x for x in ids if x.startswith('car'))
    branches = [dict(id=key, title=title, lessons=[x for x in lessons if x in ids]) for key, title, lessons in BRANCHES]
    known = set(main + car + [x for b in branches for x in b['lessons']])
    missing = [c['id'] for c in courses if c['id'] not in known]
    if missing: branches.append(dict(id='additional', title='其他拓展', lessons=missing))
    flat = main + car + [x for b in branches for x in b['lessons']]
    assert len(flat) == len(ids) == len(set(flat)), 'Route must include every existing lesson once'
    route = dict(version=3, main=main, car=car, branches=branches,
                 sections=[dict(id=key, title=title) for key, title in SECTIONS],
                 order=flat, carProject=dict(title='TB6612＋MG310霍尔编码器直线小车',
                    entryPrerequisites=['f06', 'f02', 'z01', 'u02'], allowEarlyReading=True,
                    encoderNote='g06只借用AB相概念；小车使用双轮GPIO解码，不能视为两套硬件QEI。',
                    unknown=['MG310额定电压、减速比', '编码器供电、输出电路与线序', '模块VCC/STBY实际接法', 'CPR、轮径']))
    for c in courses:
        cid = c['id']
        # Correct factual prose against the bundled C; preserve step keys/revision.
        if cid == 'u04':
            for s in c['steps']:
                if s['key'] == 'v2-part1':
                    s['title'] = '轮询到低电平后，先等半位确认'
                    s['body'] = '前提是从空闲高开始，CPU及时轮询到新出现的低电平。本例只判断当前DIN，没有保存前一电平，不能准确捕获下降沿。发现PA11低后先等52us确认仍低，再每104us采一位；理想及时轮询时D0约在起始后1.5个位处，轮询延迟及指令开销会带来偏差。最低位先收，持续低或从数据中途进入不保证重新同步。'
                    s['expected'] = '能在波形中标出8个数据位中心，并说明及时轮询的前提。'
                if s['key'] == 'v2-part2' and 'main才执行frame_errors++' not in s['body']:
                    s['body'] += '\nreceive_byte返回-1的当下frame_errors不变；main才执行frame_errors++。失败不增加good_frames，也不回发。'
        if cid == 'c02':
            c['resources'] = ['DMA CH0 / UART0 RX触发 / 源固定、目标递增、8位数据', 'UART0 IRQ / DMA_DONE_RX；不是DMA_IRQn', 'gRxPacket[UART_PACKET_SIZE]，本课UART_PACKET_SIZE = 4']
            for s in c['steps']:
                s['body'] = s['body'].replace('固定8字节缓冲区', '本课UART_PACKET_SIZE=4的接收缓冲区').replace('DMA完成IRQ置标志', 'UART0的DMA_DONE_RX完成中断置标志')
        if cid == 'f08':
            for s in c['steps']:
                s['body'] = re.sub(r'\n本课配置使用LFCLK名义32768Hz、3倍过采样、IBRD=1/FBRD=9[^\n]*', '', s['body'])
        if cid == 'a03':
            for s in c['steps']:
                if s['key'] == 'v2-a03-s06' and 'SCOMP0=100' not in s['body']:
                    s['body'] += '\n已按配置核对：MEM0～MEM3都采ADC0通道2，SCOMP0=100与SCOMP1=50交替选择；这是四次采样，只有一根外部输入线。TIMG0按LFCLK/9、LOAD=4095作ONE_SHOT，经事件通道1启动序列；按名义LFCLK算约1.125s，读取后在__BKPT暂停。采样字段值不直接等于微秒，须结合ADC时钟定义换算。'
        if cid == 'a06':
            for s in c['steps']:
                s['body'] = s['body'].replace('SYSCFG_DL_OPA_init', 'SYSCFG_DL_OPA_0_init')
        if cid in ['r01', 'r02', 'r03']:
            for s in c['steps']:
                s['body'] = s['body'].replace('选择与示例一致的No-RTOS或FreeRTOS环境', '本课选择FreeRTOS环境')
        sections = [dict(id=key, title=title, stepKeys=[s['key'] for s in c['steps'] if section_for(s) == key]) for key, title in SECTIONS]
        note = '建议前置用于补课提示；允许提前阅读，不清除已开始的项目。'
        if cid.startswith('car'): note += ' P/PI在第13～14关内部学习；I²C、SPI、CAN、ADC、DMA、RTOS均非小车开工硬性前置。g06仅引用AB概念，小车坚持GPIO解码。'
        if cid == 'g06': note += ' 本课硬件QEI是单独实验；进入小车只需理解AB相、方向与非法跃迁，双轮使用GPIO状态查表。'
        trouble = [dict(symptom=s.get('expected', '本步现象不符'), check=s['fail'], stepKey=s['key']) for s in c['steps'] if s.get('fail')]
        images = [dict(src=s['visual'], type='教学示意图' if s['visual'].endswith('.svg') else '官方原图/原理图/手册截图',
                       source=s.get('source'), page=s.get('page')) for s in c['steps'] if s.get('visual')]
        images = [dict(t) for t in dict.fromkeys(tuple(x.items()) for x in images)]
        c['teaching'] = dict(version=3, routeOrder=flat.index(cid), equipment=equipment(c),
                             prerequisites=[x for x in prerequisites(c) if x in ids], prerequisitesNote=note,
                             sections=sections, stepSection={s['key']: section_for(s) for s in c['steps']},
                             pinRoles=pin_roles(c, pins), animation=scene(c, projects), wiringDiagram=wiring_diagram(c),
                             animationDepth=build_depth(c, projects),
                             troubleshooting=trouble, images=images,
                             reviewRequired=(['核对UART DMA真实4字节长度及UART0完成事件'] if cid == 'c02' else ['区分本课单实例硬件QEI与小车双轮GPIO解码'] if cid == 'g06' else ['复核本课新增动态数据路径、状态原因与源码对应关系'] if c.get('animation') else []),
                             sourcePolicy='硬件事实以匹配器件/板卡修订的官方手册、原理图及本课真实SDK源码为准；未知条件保持待核对。')
        if c.get('animation'):
            c['teaching']['animationRevision'] = 2
            c['teaching']['reviewRequired'] = ['动画整改版2：请复看数据去向、真实执行顺序及示例边界；原完成记录、笔记和草稿保留。']
    if write_route:
        (ROOT / 'web/content/teaching.json').write_text(json.dumps(route, ensure_ascii=False, indent=2), encoding='utf8')
    return route


if __name__ == '__main__':
    path = ROOT / 'web/content/course.json'
    courses = json.loads(path.read_text(encoding='utf8'))
    before = [(c['id'], c.get('practice'), c['revision'], [s['key'] for s in c['steps']]) for c in courses]
    route = apply_teaching(courses)
    assert before == [(c['id'], c.get('practice'), c['revision'], [s['key'] for s in c['steps']]) for c in courses]
    path.write_text(json.dumps(courses, ensure_ascii=False, indent=2), encoding='utf8')
    print(json.dumps(dict(courses=len(courses), steps=sum(len(c['steps']) for c in courses),
                         equipment=sum(len(c['teaching']['equipment']) for c in courses),
                         main=len(route['main']), car=len(route['car']),
                         branches=len(route['branches']), preservesIds=True), ensure_ascii=False))
