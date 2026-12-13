"""car17 的独立课程及源码定位。仅操作教程工作副本，保持 car01–16 不变。"""
from pathlib import Path
import re
from handwrite_plan import resolve_target, derive_common, derive_read, functions, plan_markdown

ROOT = Path(__file__).resolve().parents[1]
EXT = '小车公共扩展_v1/'
BOUNDARY = '已实现定距、急停锁存和原始电平诊断；编译及离线替身测试不代表实车通过。接线、停车波形、距离精度和中断负载下实时性均待实测。'


def add_car17(courses, projects, create, row, car, uart):
    rows = [dict(r) for r in car if r['signal'] != 'STBY']
    rows.insert(6, row('STBY 固定使能', 'PB12', '本引脚留空，不接模块', '未连接', '模块 STBY 固定 3.3V', '不能软件拉低', 'PB12 留空；模块 STBY 保持已确认的固定 3.3V', '禁止 PB12 并接固定电源节点。停机只撤销 PWM 并清低方向输出。'))
    rows.insert(7, row('S2 启停与复位', 'PB21', '输入上拉', '高', '高', '按下低', '板载 S2', '三拍消抖；运行时长按约1秒，锁存后松手再长按2秒。'))
    topics = [
        ('先分清入口和依赖', 'empty.c 包含小车公共扩展_v1/car_app.c；project.json 另外编译 encoder.c、motor.c、controller.c、logger.c，并链接公共/board.c、startup.c和链接脚本。不要另行编译 car_app.c，否则 main 和中断入口会重复定义。完整包内的函数、头文件和配置均须保留。', '能在文件列表中找全七个扩展文件，并区分包含与单独编译。'),
        ('确认参数后才允许启动', 'car_config.h 的硬件确认、方向确认、左右 CPR 与有效轮径默认均未确认。先按 car11 实测，再填写本扩展副本；不改旧小车公共。左右每毫米计数分别为 CPR/(π×轮径)，不可混用。默认短按应锁存 CONFIG 原因8。TARGET_SPEED_MM_S 是编译配置，当前串口没有任意速度设置。', '没有实测值保持零；不能下载验证目录中的合成标定固件。', 'start'),
        ('定距、减速与失反馈保护', '串口发送1、3、5选择100、300、500mm，静止且短按S2释放后启动。运行时持续每1秒内发送g保活。左右轮独立换算距离，平均距离到目标即DONE；剩余25%开始减速，最低请求速度5mm/s。无前进反馈至少100拍且累计请求至少2个计数才锁存STALL；低分辨率时可能晚于1秒，必须以实际参数试验。RUN_LIMIT_TICKS统一为6000拍（60秒）。', '区分距离、计数与时间；实车误差和停车滑行不能靠仿真认定。', 'control'),
        ('急停与锁存复位', '运行中长按S2约1秒或收到s，清低方向输出并撤销PWM。STBY固定3.3V，不能称为切断电源或输出高阻。锁存后必须先松手，再重新长按2秒，同时编码器静止2秒；复位只回IDLE，还需另一次短按才能启动。漏控制拍先锁存DEADLINE，再处理按键。', '持续按住不复位；重按复位不启动；记录识别长按到PWM撤销的实际波形。', 'service_tick'),
        ('原始电平、序号和丢帧', '主循环每累计50个10ms拍调度诊断，错过拍时不再依赖now%50。-17帧是状态/原因/目标/左右距离，-18与-19帧是左/右A/B电平、原始计数和非法数。-20帧是诊断序号/累计丢帧数/控制拍。d只切换-18/-19。队列不足丢整帧并计数，恢复发送后可观察；满队列时-20也可能丢失，因此PC必须同时看序号与累计数。', '断开串口读取或注入忙状态时主循环不等待；实际10ms/500ms时序仍须仪器测量。', 'main'),
    ]
    create('car17','小车 / TB6612与MG310霍尔编码器','第17关：定距、急停锁存与编码器诊断', BOUNDARY, 'car17',rows,None,topics,BOUNDARY, ['TIMG0 PWM / PA12、PA13','TIMG6 10ms控制拍','GPIOB编码器组中断','UART0 / 9600 8N1'], source='tb6612')
    c = next(c for c in courses if c['id']=='car17')
    c['steps'][0]['body'] = BOUNDARY + '\n先核对固定STBY接法、参数和完整底稿，再架空验证。'
    c['steps'][1]['body'] = (ROOT/'手敲工程/car17/接线说明.md').read_text(encoding='utf8')
    c['steps'][-2]['body'] = (ROOT/'手敲工程/car17/验收标准.md').read_text(encoding='utf8')
    c['criteria'] = ['56工程编译与链接结果逐项留存','默认未标定不启动，既有55工程源码不改','定距每档5次的实测误差全部达标（待实车）','S2锁存/复位及PWM撤销时序达标（待实车）','10ms控制与500ms诊断在真实中断负载下达标（待实车）']


def complete_car17(courses, projects):
    c = next(c for c in courses if c['id']=='car17')
    for item in c['teaching']['equipment']:
        if 'TB6612' in item['name']:
            item['interface']='本扩展按用户确认的固定STBY=3.3V接法；PB12留空。VCC与编码器电平继续按实物核对。'
            item['electrical']='功率级先断开；固定STBY无法由软件拉低。停机撤销PWM并清低方向输出，实际停车波形待测。'
    c['teaching']['animation']['parameters']['logPeriodMs']=500
    files = {f['name']: f for f in projects['car17']['files']}
    plan = dict(new=[],copy=[],read=[],tokens=[],license=None,pinmap=None,supplied=[],linked=[],syscfg=[],generated=[])
    tasks = [
        ('car_app.c', ['start','stop','button','control','service_tick'], '必须掌握并手敲这些状态处理函数；保留文件其他部分。先判断原因，再决定状态；停止函数统一撤销输出。'),
        ('logger.c', ['log_frame'], '在完整日志底稿中手敲整帧容量判断及丢帧累计，不改已有数字格式化、环形队列和非阻塞发送规则。'),
    ]
    for name, symbols, instruction in tasks:
        key=EXT+name; code=files[key]['code']
        targets=[dict(symbol=s,line=resolve_target(code,s)[0],end=resolve_target(code,s)[1],kind=resolve_target(code,s)[2]) for s in symbols]
        plan['new'].append(dict(file=key,symbols=symbols,instruction=instruction,scope='whole',targets=targets,anchors=[],annotated=[]))
        if name=='logger.c':
            line=next(i+1 for i,l in enumerate(code.splitlines()) if 'log_dropped_frames++;return;' in l)
            note='空间不够就累计丢帧并立即返回；整个帧都不入队，不留下半帧。'
            plan['new'][-1].update(scope='core',anchors=[dict(line=line,code=code.splitlines()[line-1].strip(),label=note)],annotated=[dict(line=line,code=code.splitlines()[line-1],anchor=True,note=note)])
    # 主循环只练习诊断新增段，初始化和已有主循环框架归阅读，不要求重复手敲。
    key=EXT+'car_app.c'; code=files[key]['code']; lines=code.splitlines()
    anchors=[]
    for needle,note in [
        ('service_tick(now,elapsed,delta,invalid,activity,','把实测拍差与编码器快照交给同一状态处理函数，漏拍优先锁存。'),
        ('if(now-last_diagnostic>=DIAGNOSTIC_PERIOD_TICKS)', '用无符号拍差判断500ms调度，避免漏过整除时刻后长期不输出。'),
        ('last_diagnostic=now;', '记录本轮诊断调度时刻；不补发积压的旧诊断。'),
        ('diagnostic_sequence++;','每次调度递增，PC结合丢帧累计检查缺组。'),
        ('log_frame(-20,','新增诊断序号、累计丢帧数与控制拍；本帧也可能因队列满而丢失。')]:
        found=[(i+1,l) for i,l in enumerate(lines) if needle in l]
        assert len(found)==1,(needle,found)
        n,l=found[0];anchors.append(dict(line=n,code=l.strip(),label=note))
    plan['new'].append(dict(file=key,symbols=['main'],instruction='只手敲下面列出的新增调度语句；main其余部分沿用并阅读。',scope='core',targets=[dict(symbol='main',line=resolve_target(code,'main')[0],end=resolve_target(code,'main')[1],kind='function')],anchors=anchors,annotated=[dict(line=a['line'],code=lines[a['line']-1],anchor=True,note=a['label']) for a in anchors]))
    for name in ['car17/empty.c', EXT+'car_app.c', EXT+'logger.c']:
        derive_common('car17',name,files[name]['code'],plan)
        derive_read('car17',name,files[name]['code'],plan)
    readings=[('motor.c','motor_standby','只读掌握：固定STBY接法下，方向输出清低、两路PWM撤销；这不证明物理停车距离。'),('encoder.c','GROUP1_IRQHandler','只读掌握：四路AB由真实GPIO中断处理；非法变化与事件数用于故障和静止判定。'),('encoder.c','encoder_snapshot','只读掌握：关中断取得一致快照，再恢复原中断状态。'),('controller.c','pi_update','只读掌握：原有PI、限幅和斜率约束；本次不修改控制器。'),('logger.c','log_pump','只读掌握：UART忙立即返回，成功写一个字节后才移动tail。'),('car_app.c','main','只读掌握：初始化、标定换算、串口命令及诊断字段；手敲范围仅限上方列出的新增语句。')]
    for name,symbol,note in readings:
        key=EXT+name; start,end,_=resolve_target(files[key]['code'],symbol)
        plan['read'].append(dict(file=key,label=symbol,lines=f'{start}-{end}',count=end-start+1,note=note,kind='function',symbol=symbol))
    for symbol in ['CAR_HARDWARE_CONFIRMED','ENCODER_DIRECTION_CONFIRMED','COUNTS_PER_WHEEL_REV_LEFT','COUNTS_PER_WHEEL_REV_RIGHT','WHEEL_DIAMETER_MM_LEFT','WHEEL_DIAMETER_MM_RIGHT','RUN_LIMIT_TICKS','NO_PROGRESS_TICKS','STALL_MIN_EXPECTED_COUNTS','DIAGNOSTIC_PERIOD_TICKS']:
        key=EXT+'car_config.h';start,end,_=resolve_target(files[key]['code'],symbol)
        plan['read'].append(dict(file=key,label=symbol,lines=str(start),count=1,note='核对配置含义；标定量必须实测，确认项默认保持0，时间以10ms一拍换算。',kind='config',symbol=symbol))
    plan['linked']=[dict(file='公共/board.c',symbols=['board_init','uart_init','tick_10ms_init'],reason='由构建脚本链接真实公共驱动，不能删去这些依赖。')]
    plan['supplied']=[dict(file=f['name'],symbols=functions(f['code']),reason='保留完整底稿；只重写上方点名部分。') for f in files.values() if f['name'].startswith(EXT)]
    plan['special']='car17 使用独立小车公共扩展_v1，不修改 car01～16 的小车公共。empty.c 只包含 car_app.c，main 和 IRQ 定义仅出现一次。'+BOUNDARY
    plan['workflow']='先下载完整工程，核对包含和链接依赖；在完整底稿中只重写点名函数或新增语句。未完成实测时保留零标定和未确认开关。重新编译本次源码，再按验收表逐项记录实际结果。'
    c['handwritePlan']=plan


def sync_car17_books(courses):
    from sync_curriculum_books import sync_books
    sync_books(courses)
