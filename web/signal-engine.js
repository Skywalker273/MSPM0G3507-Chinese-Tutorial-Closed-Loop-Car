'use strict';
/* Deterministic teaching scenes. Physical UART time is independent of presentation time. */
window.SignalEngine = (() => {
 const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const hex = n => '0x' + Number(n).toString(16).padStart(2, '0').toUpperCase();
 const clone = x => JSON.parse(JSON.stringify(x));
 const $s = s => document.querySelector(s);
 const cap = (v, lo, hi) => Math.max(lo, Math.min(hi, Number(v) || 0));
 const SCENE_REVISION=3;
 const scenarios = [['disconnected','对端未连接（教学条件）'],['single','单个字节（默认字符U）'],['two','连续两个字节'],['full','队列满，拒绝本次写入'],['rx','后续课程推演：接收一字节'],['framing','后续课程推演：停止位错误'],['overrun','后续课程推演：接收缓存满'],['app-echo','应用课：发A，收A'],['app-query-up','应用课：问号查询，按键松开'],['app-query-down','应用课：问号查询，按键按下'],['ring-full','软件队列满，丢弃新字节'],['held-low','持续低电平：不保证同步'],['late-poll','中途开始轮询：不保证同步']];
 let active = null, raf = 0, saveTimer = 0, animationDirty = false, saveVersion=0, savedVersion=0, lastStopped=null;
 const supports = c => !!c && (c.animation === 'uart' || c.practice === 'uart_dma');
 function kind(c) {
  if(c.practice === 'uart_dma')return 'dma';
  if(c.practice === 'uart_bitbang')return 'soft-tx';
  if(c.practice === 'uart_bitbang_echo')return 'soft-rx';
  if(c.practice === 'uart_irq_ring')return 'ring';
  if(c.practice === 'uart_echo')return 'app';
  return 'uart';
 }
 function defaults(c) { const k=kind(c);return {byte:k==='app'?65:85,fifo:!['irq','ring'].includes(k),scenario:k==='app'?'app-echo':'single',speed:1,granularity:'action'}; }
 function cleanOptions(c, given={}) {
  const d = defaults(c);
  return {...d,byte:Math.round(cap(given.byte ?? d.byte,0,255)),fifo:given.fifo === undefined?d.fifo:!!given.fifo,
   scenario:scenarios.some(([s])=>s===given.scenario&&(kind(c)==='app'?s.startsWith('app-'):!s.startsWith('app-')))?given.scenario:d.scenario,
   speed:[0.5,1,1.5,2,3].includes(Number(given.speed))?Number(given.speed):1,
   granularity:['action','bit','frame'].includes(given.granularity)?given.granularity:'action'};
 }
 function dmaFacts(project) {
  const files=project?.files||[], f=files.find(x=>/gRxPacket\[/.test(x.code||''));
  const source=f?.code||'', match=/#define\s+UART_PACKET_SIZE\s*\(?\s*(\d+)/.exec(source);
  return {length:match?Number(match[1]):0,buffer:/gRxPacket\[/.test(source)?'gRxPacket':'待核对接收数组',file:f?.name||'',verified:!!match};
 }
 function ringFacts(project) {
  const f=(project?.files||[]).find(x=>/#define\s+CAPACITY\s+/.test(x.code||'')),m=/#define\s+CAPACITY\s+\(?\s*(\d+)/.exec(f?.code||'');
  return {capacity:m?Number(m[1]):0,file:f?.name||'',verified:!!m};
 }
 function configFacts(c,project) {
  const k=kind(c),files=project?.files||[],own=files.filter(f=>f.name.startsWith(c.practice+'/')),all=own.map(f=>f.code).join('\n');
  if(k.startsWith('soft'))return {software:true,baud:9600,bitDelay:104,halfDelay:52,clock:null,oversampling:null,ibrd:null,fbrd:null,actualFifo:false,format:'8N1',verified:/delay_us\(104\)/.test(all)};
  const header=own.find(f=>/ti_msp_dl_config\.h$/.test(f.name))?.code||'';
  const def=name=>{const m=new RegExp('#define\\s+'+name+'\\s+\\(?\\s*(\\d+)').exec(header);return m?Number(m[1]):null;};
  const os=/DL_UART_OVERSAMPLING_RATE_(\d+)X/.exec(all),id=/#define\s+UART_0_IBRD_\w+\s+\(?\s*(\d+)/.exec(header),fd=/#define\s+UART_0_FBRD_\w+\s+\(?\s*(\d+)/.exec(header);
  const clock=def('UART_0_INST_FREQUENCY')??(k==='irq'?32768:32000000),oversampling=os?Number(os[1]):16,ibrd=id?Number(id[1]):208,fbrd=fd?Number(fd[1]):21;
  return {software:false,baud:def('UART_0_BAUD_RATE')??9600,clock,clockName:k==='irq'?'LFCLK':'BUSCLK',oversampling,ibrd,fbrd,actualFifo:!['irq','ring'].includes(k),format:'8N1',configuredBaud:clock/(oversampling*(ibrd+fbrd/64)),verified:k==='irq'||k==='dma'?!!(os&&id&&fd):files.some(f=>/IBRD\s*=\s*208/.test(f.code||''))};
 }
 function configSummary(c,project) {
  const f=configFacts(c,project),k=kind(c);
  if(f.software)return '真实工程：CPU读写GPIO，等待104μs；接收先等52μs确认起始位。这里的9600是标称对照，代码执行和中断会改变实测位宽。';
  return '真实工程：UART0，'+f.clockName+' '+(f.clock/1e6>=1?(f.clock/1e6)+'MHz':f.clock+'Hz')+'，'+f.oversampling+'×过采样，IBRD='+f.ibrd+'、FBRD='+f.fbrd+'；8N1、目标9600。FIFO'+(f.actualFifo?'开启4格':'关闭，单字节保持')+'。'+(['irq','ring'].includes(k)?'切换4格是教学对照，不修改工程。':'')+(k==='irq'?'硬件每位使用3个采样节拍；位中心圆点用于说明采样位置，不代表所有内部采样时钟。':'');
 }
 function configExplanation(c,project){
  const f=configFacts(c,project),k=kind(c);
  if(f.software)return '8N1表示8个数据位、没有校验位、1个停止位，再加起始位共10位。CPU先用DIN读引脚高低，或用DOUT写输出锁存；value >>= 1只是C变量右移。'+(k==='soft-rx'?'本课不能边回发边轮询接收，只适合间隔至少10ms的单字符实验。':'真实main固定发0x55，动画中改字节只是对照。');
  return '8N1表示8个数据位、无校验、1个停止位；起始位固定为低。UART时钟先经过分频产生位节拍：整数分频IBRD加上分数分频FBRD/64，再配合'+f.oversampling+'×过采样。按配置计算波特率约'+f.configuredBaud.toFixed(2)+'，这是计算值，实测还受时钟误差影响。FIFO是硬件排队区；发送和接收各自独立。'+(k==='uart'?'本课真实main只每500ms向TXDATA提交0x55，终端看到U。动画改字节、接收和错误情景是教学推演，并非此工程当前运行结果。':k==='app'?'本课真实main在主循环中用uart_get轮询接收。普通字符回显；收到问号时读S2/PB21并返回KEY与COUNT。终端须关闭本地回显。':k==='ring'?'软件ring是另一个SRAM数组，由CPU维护head和tail，不能把它当UART内部FIFO。':k==='dma'?'DMA按每个UART接收请求搬1字节，收够4字节后单次通道停用；再次接收需要重新装载并启用。':'接收事件通知NVIC，CPU才进入ISR（中断处理函数）；ISR读数据、提交回发后即可返回。');
 }
 function reducedMotion() {return (typeof state!=='undefined'&&!!state.profile?.reduceMotion)||(typeof window.matchMedia==='function'&&window.matchMedia('(prefers-reduced-motion: reduce)').matches);}
 function uartFacts(c) {
  const tx=(c.pinPlan||[]).find(p=>/TX/i.test(p.signal)),rx=(c.pinPlan||[]).find(p=>/RX/i.test(p.signal));
  return {tx:tx?.pin||'PA10',rx:rx?.pin||'PA11',txHeader:tx?.header||'J4.34',rxHeader:rx?.header||'J4.33',instance:'UART0'};
 }
 function buildEvents(c, provided={}, project) {
  const o=cleanOptions(c,provided),k=kind(c),bits=Array.from({length:8},(_,i)=>(o.byte>>i)&1),B=1e6/9600;
  const capacity=o.fifo?4:1,ringCapacity=ringFacts(project).capacity,events=[],frames=[];
  let s={owner:'外部 / 空闲',where:'CPU变量',mode:'tx',fifo:[],rx:[],serial:null,receivedBits:0,bit:-2,tx:1,rxLine:1,txfe:1,txff:0,busy:0,rxfe:1,eot:0,error:'无',time:0,txActive:false,rxActive:false,
   variable:null,head:0,tail:0,dropped:0,ring:Array(ringCapacity).fill(null),dma:[],remaining:0,queueCapacity:capacity};
  const transfer=(route,type='byte',label=null)=>({route,type,label});
  const add=(label,code,detail,patch={},extra={})=>{
   Object.assign(s,patch);s.txfe=Number(s.fifo.length===0);s.txff=Number(s.fifo.length>=capacity);s.rxfe=Number(s.rx.length===0);
   const t=extra.transfer||null;
   const entry={...clone(s),id:c.id+':'+events.length,label,code,detail,role:'action',duration:760,token:t?.route||null,transfer:t,sourceNeedle:code.split('\n')[0],...extra};events.push(entry);return entry;
  };
  const frameRecord=(direction,value,start,bad=false)=>frames.push({direction,byte:value,start,end:start+10*B,badStop:bad});
  const finish=()=>{for(const e of events)e.frames=clone(frames);return events;};
  const txFrame=(value,base,mode='tx')=>{
   const route=mode==='ring-tx'?['txLogic','txPin']:['txLogic','txPin','external'];
   frameRecord('tx',value,base);
   add('发送缓存交给内部发送电路','/* UART硬件取走排队字节，CPU不逐位执行 */','发送缓存已经空了（TXFE=1），但完整字符还没发完（BUSY=1）。接下来每一位都由UART自动输出。',{mode,fifo:[],serial:value,bit:-2,busy:1,txActive:true,owner:'UART发送硬件',where:'UART内部发送电路',time:base},{value,transfer:transfer(['txBuffer','txLogic']),keyState:true});
   add('回发起始位：TX拉低','/* UART硬件输出起始位，不是CPU写GPIO */','对端看到TX下降沿，开始安排自己的采样节拍；CPU此时可处理其他工作。',{tx:0,bit:-1,time:base},{role:'bit',wave:0,value,transfer:transfer(route,'bit','起始0')});
   for(let i=0;i<8;i++)add('回发 D'+i+' = '+((value>>i)&1),'/* UART硬件输出当前数据位，低位先发 */','这次真正发的是'+hex(value)+'的第'+i+'位。TXDATA里的提交操作早已结束，不能从TXDATA读出右移过程。',{tx:(value>>i)&1,bit:i,time:base+(i+1)*B},{role:'bit',wave:(value>>i)&1,value,transfer:transfer(route,'bit')});
   add('回发停止位：保持高电平一整位','/* UART硬件输出停止位 */','最后一个数据位发完后，还要保持完整停止位时间；现在BUSY仍为1。',{tx:1,bit:8,time:base+9*B},{role:'bit',wave:1,value,transfer:transfer(route,'bit','停止1')});
   add('本机回发完整结束，包括停止位','/* 发送电路和排队区无后续数据，达到EOT条件 */','这一帧包含停止位的完整发送已结束。这里隔离了后续收发，BUSY才变为0；真实程序若有接收活动或后续排队字节，BUSY仍可能为1。',{busy:0,eot:1,txActive:false,serial:null,bit:9,time:base+10*B,where:'本机TX已完整输出 '+hex(value)+'；对端结果待核对'},{role:'frame',value});
  };
  const softFrame=(value,base=0)=>{
   const b=Array.from({length:8},(_,i)=>(value>>i)&1);frameRecord('tx',value,base);
   add(k==='soft-rx'?'CPU写低，开始回发':'CPU写低，开始发送','gpio_write(GPIOA, BIT(10), false); bit_delay();',k==='soft-rx'?'从现在起CPU忙于发送，无法同时轮询PA11。形参value是副本，右移它不会改变main中的data。':'CPU把PA10写低作为起始位。每一位都靠CPU写GPIO和等待；这里没有UART硬件串行器。',{mode:'soft-tx',serial:value,bit:-1,tx:0,time:base,owner:'CPU',where:'PA10 / GPIO输出'},{role:'bit',wave:0,value,transfer:transfer(['cpu','gpio','txPin'],'bit','起始0')});
   for(let i=0;i<8;i++){
    add('CPU输出 D'+i+' = '+b[i],'gpio_write(GPIOA, BIT(10), (value & 1U) != 0);\nbit_delay();','先取软件变量value的最低位，写到PA10，再等待约104μs。此时右移语句还没有执行。',{tx:b[i],bit:i,serial:value>>i,time:base+(i+1)*B},{role:'bit',wave:b[i],value,transfer:transfer(['cpu','gpio','txPin'],'bit'),sourceNeedle:'gpio_write(GPIOA,BIT(10),(value&1U)!=0)'});
    add('CPU右移软件变量，准备下一位','value >>= 1;','保持PA10当前电平，把C变量右移1位。移动的是软件变量，GPIO输出锁存仍保持刚才的高或低。',{serial:value>>(i+1),time:base+(i+2)*B,where:'软件变量value'},{value,sourceNeedle:'value>>=1'});
   }
   add('CPU写高，并等完停止位','gpio_write(GPIOA, BIT(10), true); bit_delay();','还需保持完整停止位时间，CPU才能从send_byte返回。',{tx:1,bit:8,time:base+9*B,where:'PA10 / GPIO输出'},{role:'bit',wave:1,value,transfer:transfer(['cpu','gpio','txPin'],'bit','停止1')});
   add('send_byte返回：软件发送完整结束',k==='soft-rx'?'send_byte(data);':'send_byte(0x55);','图按9600的标称位时间排列；真实代码每位延时104μs，还叠加指令与可能的中断。需要测量确认。',{serial:null,bit:9,time:base+10*B,where:'send_byte返回调用者'},{role:'frame',value,sourceNeedle:'send_byte'});
  };
  if(k==='app'){
   const query=o.scenario!=='app-echo',pressed=o.scenario==='app-query-down',value=query?0x3F:o.byte;
   add('先打开UART0，并把S2设为输入上拉','board_init();\nuart_init();\ngpio_input(GPIOB, S2_PIN, S2_PINCM, true);',configSummary(c,project)+' 这一步只配置外设和PB21，没有收到或发出任何字节。',{owner:'CPU',where:'UART0与S2已初始化'},{sourceNeedle:'gpio_input(GPIOB, S2_PIN'});
   frameRecord('rx',value,0);
   add('电脑从串口发出'+(query?'问号 ?':'一个普通字符'),'/* 电脑通过XDS110向PA11发送8N1帧 */','终端关闭本地回显；现在看到的发送动作还不是板端回包。',{mode:'rx',owner:'电脑 / XDS110',where:'PA11 / RX起始位',rxLine:0,busy:1,rxActive:true,bit:-1,time:0},{role:'bit',value,transfer:transfer(['external','rxPin'],'bit','起始0')});
   for(let i=0;i<8;i++)add('UART0接收 D'+i+' = '+((value>>i)&1),'/* UART0硬件按位接收；CPU不逐位翻PA11 */','接收数据最低位D0先到；完整停止位到来前，CPU还不能把这帧当作有效字符。',{rxLine:(value>>i)&1,bit:i,time:(i+1)*B,serial:value&((1<<(i+1))-1),receivedBits:i+1},{role:'bit',value,transfer:transfer(['external','rxPin','rxLogic'],'bit')});
   add('停止位为高，UART0收到完整字节','/* UART0检查停止位，把完整字节放入RX FIFO */','直到完整8N1帧收齐，RXFE才会由1变成0；按键此时还没被读取。',{rxLine:1,rx:[value],busy:0,rxActive:false,bit:9,time:10*B,owner:'UART0接收硬件',where:'RX FIFO / RXDATA读取入口'},{role:'frame',value,transfer:transfer(['rxPin','rxLogic','rxBuffer'])});
   add('主循环先查RXFE，再读一次RXDATA','if (uart_get(&received)) handle_byte(received);','uart_get先检查RXFE是否为0，再读RXDATA；这次读取才从硬件缓存消费一个字符。当前读到'+hex(value)+'。',{rx:[],variable:value,owner:'CPU / 主循环',where:'软件变量received',mode:'rx'},{value,transfer:transfer(['rxBuffer','rxRead','cpu']),sourceNeedle:'uart_get(&received)'});
   if(!query){
    add('普通字节进入回显分支','else send_char((char)received);','handle_byte收到的不是问号，也不是终端附带的回车或换行，所以原字节交给发送函数。',{owner:'CPU / handle_byte',where:'回显字节 '+hex(value),mode:'tx'},{value,sourceNeedle:'handle_byte'});
    add('CPU把回显字节提交给TXDATA','uart_put((uint8_t)ch);','公共驱动检查TXFF并有界等待，然后写TXDATA。提交成功只说明已入发送路径，接下来UART0才输出各个位。',{fifo:[value],busy:1,txActive:true,owner:'CPU',where:'UART0发送缓存'},{value,transfer:transfer(['cpu','txWrite','txBuffer']),sourceNeedle:'uart_put'});
    txFrame(value,10*B);
   }else{
    add('问号进入查询分支','if (received == (uint8_t)\'?\') reply_button_state();','这次不回显问号；程序读取板载S2状态并生成可读的KEY与COUNT。',{owner:'CPU / handle_byte',where:'进入问号查询',mode:'rx'},{sourceNeedle:'reply_button_state'});
    add('读取S2并把查询次数加1','gButtonPressed = button_pressed() ? 1U : 0U;','此情景假设S2'+(pressed?'按下':'松开')+'，仅用于解释代码分支；真实结果由PB21输入电平决定，不能把动画当作实测。gQueryCount由0变1。',{owner:'CPU / 查询处理',where:'PB21状态与gQueryCount',buttonPressed:pressed,queryCount:1},{sourceNeedle:'gButtonPressed = button_pressed'});
    const answer='\\r\\nKEY='+(pressed?'DOWN':'UP')+' COUNT=1\\r\\n';
    add('逐字提交KEY和COUNT回复','send_text("\\r\\nKEY=");\nsend_text(gButtonPressed ? "DOWN" : "UP");\nsend_text(" COUNT=");\nsend_uint32(gQueryCount);','本情景会回复'+answer+'。实际程序逐字经uart_put送出；这里把多字节输出压成一个教学动作，不伪造每一字节的实测波形。终端必须关闭本地回显。',{owner:'CPU / UART0发送',where:'TXDATA逐字提交回复',mode:'tx',busy:0,eot:1,txActive:false},{transfer:transfer(['cpu','txWrite','txBuffer','txLogic','txPin','external'],'data','KEY/COUNT'),sourceNeedle:'send_text("\\r\\nKEY=")'});
   }
   return finish();
  }
  if(!k.startsWith('soft')&&k!=='dma'){
   add('先初始化时钟、引脚和8N1格式',k==='irq'?'SYSCFG_DL_init();':c.practice==='uart_register'?'board_init();\nUART0_BasicInit();':'board_init();\nuart_init();',configSummary(c,project)+' PA10连接TX复用；PA11连接RX复用并使能数字输入。这里只设置规则，没有开始搬字节。',{owner:'CPU',where:'UART与引脚已配置'},{sourceNeedle:k==='irq'?'SYSCFG_DL_init':c.practice==='uart_register'?'UART0_BasicInit':'uart_init'});
   if(k==='ring'){
    add('先关闭UART，再设置8位格式','UART0->CTL0=0;\nUART0->LCRH=UART_LCRH_WLEN_DATABIT8;','本课重新配置期间UART未使能，接收尚未就绪；默认FIFO关闭。',{uartEnabled:false,where:'UART关闭，配置帧格式'});
    add('清外设旧事件，再允许RX通知','UART0->CPU_INT.ICLR=UART_CPU_INT_ICLR_RXINT_CLR;\nUART0->CPU_INT.IMASK=UART_CPU_INT_IMASK_RXINT_SET;','清旧RX标志后允许通知；字节不存入IMASK。',{where:'RX事件开关配置'});
    add('清CPU旧pending，再允许IRQ','NVIC_ClearPendingIRQ(UART0_INT_IRQn);\nNVIC_EnableIRQ(UART0_INT_IRQn);','NVIC只决定CPU是否响应，UART仍未重新开启。',{where:'IRQ允许，UART仍关闭'});
    add('重新打开UART发送和接收','UART0->CTL0=UART_CTL0_ENABLE_ENABLE|UART_CTL0_TXE_ENABLE|UART_CTL0_RXE_ENABLE;','最后设置ENABLE、TXE、RXE，此后才接收就绪。4格开关只是教学对照，不修改固件。',{uartEnabled:true,where:'UART重新使能，进入主循环'});
   }
   if(k==='irq')add('CPU打开UART中断，然后等待字符','NVIC_EnableIRQ(UART_0_INST_INT_IRQN);\nDL_SYSCTL_enableSleepOnExit();\n__WFI();','SYSCFG已打开UART接收事件，NVIC允许CPU响应。__WFI让CPU等待中断；UART外设仍可接收，SleepOnExit让CPU处理后回到睡眠。',{owner:'CPU / 等待中断',where:'等待UART接收事件'},{sourceNeedle:'NVIC_EnableIRQ'});
  }
  const read=k==='irq'?'gEchoData = DL_UART_Main_receiveData(UART_0_INST);':'*value = (uint8_t)UART0->RXDATA;';
  if(k==='dma'){
   const f=dmaFacts(project),length=f.length,bytes=[77,83,80,33];s.mode='dma';s.dma=Array(length).fill(null);s.remaining=length;s.gCheckUART=false;s.dmaEnabled=false;s.remainingConfigured=false;
   add('先配置UART、字节宽度和接收触发','SYSCFG_DL_init();','本课UART0硬件FIFO开启；接收阈值为一个条目。DMA配置是单次传输、正常模式：源和目标宽度均为1字节，源地址不变，目标每次加1。',{owner:'CPU',where:'UART与DMA配置'},{sourceNeedle:'SYSCFG_DL_init'});
   add('规定每次从哪里取数据','DL_DMA_setSrcAddr(DMA, DMA_CH0_CHAN_ID, (uint32_t)(&UART_0_INST->RXDATA));',f.verified?'固定源是UART0的RXDATA读取入口；设置地址只是在写规则，没有把任何接收字节搬走。':'没有从源码找到数组长度，暂停演示，先核对工程。',{owner:'CPU',where:'DMA源地址配置'});
   if(!f.verified)return finish();
   add('规定写到哪个真实数组','DL_DMA_setDestAddr(DMA, DMA_CH0_CHAN_ID, (uint32_t)&gRxPacket[0]);','目标是SRAM中的'+f.buffer+'，共'+length+'个字节位置。目标地址从第0格开始，每完成一次字节搬运就前进1格。',{where:'DMA目标地址配置',destIndex:0});
   add('设置数量，然后启用DMA通道','DL_DMA_setTransferSize(DMA, DMA_CH0_CHAN_ID, UART_PACKET_SIZE);\nDL_DMA_enableChannel(DMA, DMA_CH0_CHAN_ID);','UART_PACKET_SIZE='+length+'。本课检查通道确已启用；这只说明已准备好，还没有收到字符。',{where:'DMA CH0准备就绪',dmaEnabled:true,remainingConfigured:true});
   add('CPU打开完成中断，等待硬件接收','NVIC_EnableIRQ(UART_0_INST_INT_IRQN);\ngCheckUART = false;\nDL_SYSCTL_disableSleepOnExit();\nwhile (false == gCheckUART) { __WFE(); }','CPU等待事件；UART负责逐位接收，DMA负责搬字节。以下用配套示例的MSP!演示，真实收到什么取决于外部发送端。',{owner:'CPU / 等待事件',where:'等待gCheckUART',cpuSleeping:true},{sourceNeedle:'NVIC_EnableIRQ'});
   for(let i=0;i<length;i++){
    const value=bytes[i%bytes.length];frameRecord('rx',value,i*10*B);
    add('第'+(i+1)+'个字符开始进入RX引脚','/* 外部发送端发起始位，UART硬件开始逐位接收 */','先在电线上收起始位、8个数据位和停止位；这期间DMA还没有完整字节可搬。',{owner:'UART接收硬件',where:'PA11 / UART接收电路',rxLine:0,busy:1,rxActive:true,time:i*10*B,serial:null,receivedBits:0,bit:-1},{role:'bit',value,transfer:transfer(['external','rxPin'],'bit','起始0')});
    let assembled=0;
    for(let bit=0;bit<8;bit++){
     add('第'+(i+1)+'帧 D'+bit+' = '+((value>>bit)&1),'/* 外部发送当前位；UART接收电路尚未采样 */','当前仅是这一位的线路电平；DMA还没有完整条目可读。',{rxLine:(value>>bit)&1,bit,time:(i*10+bit+1)*B},{role:'bit',value,transfer:transfer(['external','rxPin','rxLogic'],'bit')});
     assembled|=((value>>bit)&1)<<bit;
     add('位中心采样 D'+bit,'/* UART硬件采样并拼入当前字节；无CPU逐位C语句 */','已确认前'+(bit+1)+'位，尚未进入RX缓存或数组。',{time:(i*10+bit+1.5)*B,serial:assembled,receivedBits:bit+1},{value,transfer:transfer(['rxPin','rxLogic'],'bit')});
    }
    add('第'+(i+1)+'帧停止位','/* 外部保持停止高电平；UART尚需检查 */','停止位开始不等于完整帧已结束。',{rxLine:1,bit:8,time:(i*10+9)*B},{role:'bit',value,transfer:transfer(['external','rxPin','rxLogic'],'bit','停止1')});
    add('UART检查停止位为高','/* 接收硬件检查停止位；实际内部节拍以过采样配置为准 */','图按标称位中心说明；收完停止位后再展示完整字符入缓存。',{time:(i*10+9.5)*B},{value});
    add('收齐第'+(i+1)+'个字节：'+String.fromCharCode(value)+' ('+hex(value)+')','/* 完整字符进入RX缓存，产生RX DMA请求 */','串行接收已经结束。字节现在只在UART硬件RX缓存里，RXFE变为0；还没有进入gRxPacket。',{owner:'UART接收硬件',where:'UART接收缓存 / RXDATA读取入口',rx:[value],rxLine:1,busy:0,rxActive:false,time:(i+1)*10*B,serial:value,receivedBits:8,bit:9},{role:'frame',value,transfer:transfer(['rxPin','rxLogic','rxBuffer'])});
    add('接收事件请求DMA搬运一个条目','/* RX FIFO一个条目阈值 → UART0_RX DMA触发 */','这是硬件发出的请求信号，不是CPU进入接收中断，也不是数据已经复制。',{owner:'UART接收硬件',where:'UART0_RX硬件DMA请求'},{transfer:transfer(['rxBuffer','dma'],'notification','DMA请求'),sourceNeedle:'DL_UART_Main_enableDMAReceiveEvent'});
    add('DMA读取RXDATA：消费一个硬件条目','/* 固定源地址：&UART_0_INST->RXDATA；读取宽度1字节 */','DMA像CPU读取RXDATA一样消费一个接收条目；接收缓存只在这次读取减少一次。数据先暂由DMA持有。本配置只搬数据低8位，未把RXDATA的错误字段存入数组，仍需另行检查错误状态。',{owner:'DMA',where:'DMA正在搬运的字节',rx:[],dmaLatch:value},{value,transfer:transfer(['rxBuffer','dma']),sourceNeedle:'DL_DMA_setSrcAddr'});
    const dest=[...s.dma];dest[i]=value;
    add('DMA写入 gRxPacket['+i+']','/* 写1字节 → 目标地址+1 → 剩余数量-1 */','目标格保存'+hex(value)+'；已完成'+(i+1)+'/'+length+'字节。下次仍读取RXDATA，数组写入位置则前进一格。',{owner:'DMA',where:'gRxPacket['+i+']',dma:dest,remaining:length-i-1,destIndex:i+1,dmaLatch:null,dmaEnabled:i<length-1},{value,transfer:transfer(['dma','buffer']),sourceNeedle:'DL_DMA_setDestAddr'});
   }
   add('数量到0，UART提出接收DMA完成中断','/* DMA完成 → UART DMA_DONE_RX事件 → NVIC */','收满'+length+'字节后，单次传输模式自动清除DMAEN，产生本课UART0完成事件。此后若要收下一批，需要重新装数量、目标地址并启用通道；当前工程只收这一批。CPU现在才处理完成通知。',{owner:'UART / NVIC',where:'DMA_DONE_RX中断请求'},{transfer:transfer(['dma','cpu'],'notification','完成IRQ'),sourceNeedle:'DL_UART_Main_enableInterrupt'});
   add('CPU进入中断，把完成标志置为真','case DL_UART_MAIN_IIDX_DMA_DONE_RX:\n    gCheckUART = true;','中断处理函数只修改gCheckUART这个C布尔变量，不把数组再复制一遍。数组内容是'+s.dma.map(hex).join(' ')+'。',{owner:'CPU / UART中断',where:'gCheckUART = true',gCheckUART:true,cpuSleeping:false},{role:'frame',sourceNeedle:'case DL_UART_MAIN_IIDX_DMA_DONE_RX'});
   add('主程序发现完成，亮灯后等待','DL_SYSCTL_enableSleepOnExit();\nDL_GPIO_clearPins(GPIO_LEDS_PORT, GPIO_LEDS_USER_LED_1_PIN | GPIO_LEDS_USER_TEST_PIN);\n__WFI();','gCheckUART为真后，主程序退出等待并驱动指示灯。注意：这个示例没有自动比较数据或校验和；亮灯证明流程走到这里，仍要在调试器中逐格核对数组内容。',{owner:'CPU / 主程序',where:'完成指示与等待',cpuSleeping:true},{role:'frame',sourceNeedle:'DL_GPIO_clearPins'});return finish();
  }
  if(k==='soft-tx'){
   s.mode='soft-tx';
   add('先把发送线保持为高','gpio_output(GPIOA, BIT(10), IOMUX_PINCM21, true);','本课把PA10当普通GPIO用：CPU亲自改高低电平，再自己等待。UART外设没有参与，没有TXDATA和UART状态位。',{owner:'CPU',where:'软件变量value',serial:o.byte});
   softFrame(o.byte);
   add('主循环等500ms，再发下一个U','delay_ms(500);','真实main重复发送0x55，并在两帧之间等500ms。图只展开这一帧；选择其他字节是教学对照，并不会自动修改empty.c。',{owner:'CPU',where:'主循环帧间等待'},{role:'frame',sourceNeedle:'delay_ms(500)'});return finish();
  }
  if(k==='soft-rx'){
   s.mode='soft-rx';s.frameErrors=0;s.goodFrames=0;
   if(['held-low','late-poll'].includes(o.scenario)){
    add('轮询不保证重新同步','if(GPIOA->DIN31_0&BIT(11))return 0;','此函数只检查现在是否为低，没有保存前一电平。持续低或从数据中途开始轮询时，不保证找到正确起始位；半位确认只过滤短低脉冲，源码没有自动重同步算法。请回到空闲高、间隔至少10ms的单字符条件。',{mode:'soft-rx',rxLine:0,where:'同步条件不足，结果不确定',error:'不保证同步',owner:'CPU轮询GPIO'},{role:'frame'});return finish();
   }
   frameRecord('rx',o.byte,0,o.scenario==='framing');
   add('从空闲高开始，CPU轮询PA11当前电平','if (GPIOA->DIN31_0 & BIT(11)) return 0;','PA11是普通GPIO输入，电平来自外部发送端。CPU读取GPIO输入入口DIN，程序变量data用来拼字节；这里没有RXDATA或UART FIFO。',{where:'外部发送线 / PA11',owner:'CPU',variable:0});
   add('外部发送端拉低，起始位到来','/* PA11由高变低 */','前提是CPU及时轮询到新出现的低电平；代码没有保存前一电平，不能准确捕获下降沿。随后等半位再次确认，以过滤短低脉冲。',{rxLine:0,time:0,bit:-1,owner:'外部发送端'},{role:'bit',transfer:transfer(['external','rxPin','gpio'],'bit','起始0')});
   add('CPU在半位处确认起始低电平','delay_us(52);\nif (GPIOA->DIN31_0 & BIT(11)) return -1;','现在约在起始位中间。确认仍是低后，再等一位，第一次数据采样就落在D0中间。',{time:.5*B,owner:'CPU',where:'GPIO输入入口 / 起始确认'},{transfer:transfer(['gpio','cpu'],'bit','读0'),sourceNeedle:'delay_us(52)'});
   let value=0;
   for(let i=0;i<8;i++){
    add(`外部发送 D${i} = ${bits[i]}`,'/* 外部发送端改变电平；CPU还在等待采样时刻 */','电平先到达PA11；程序不会因为电平变化就自动读到字节。要等到这一位中间，CPU才读取一次。',{time:(1+i)*B,rxLine:bits[i],bit:i,owner:'外部发送端',where:'PA11输入引脚'},{role:'bit',value:o.byte,transfer:transfer(['external','rxPin','gpio'],'bit'),wave:bits[i]});
    value|=bits[i]<<i;
    add(`位中心采样 D${i} = ${bits[i]}`,'delay_us(104);\nif (GPIOA->DIN31_0 & BIT(11)) data |= (uint8_t)(1U << bit);',`约在起始后${(1.5+i).toFixed(1)}位时读一次PA11，把这个${bits[i]}放进data的第${i}位。后面还没采到的位置仍是未知。`,{time:(1.5+i)*B,variable:value,receivedBits:i+1,owner:'CPU',where:'软件变量data'},{value:o.byte,transfer:transfer(['gpio','cpu','software'],'bit'),sourceNeedle:'if(GPIOA->DIN31_0&BIT(11))data|='});
   }
   const bad=o.scenario==='framing';
   add('外部进入停止位','/* 发送端应保持高电平；错误场景故意保持低 */','停止位本应为高。CPU仍需在预定时刻检查它。',{time:9*B,rxLine:bad?0:1,bit:8,owner:'外部发送端'},{role:'bit',transfer:transfer(['external','rxPin','gpio'],'bit',bad?'错误0':'停止1'),wave:bad?0:1});
   add('CPU在停止位中间检查高低','delay_us(104);\nif (!(GPIOA->DIN31_0 & BIT(11))) return -1;',bad?'停止位读到低，receive_byte返回-1；此时frame_errors仍为0，等main处理返回值时才增加。拼出的data不交给调用者。':'停止位中心为高，检查通过；下一步程序才把拼好的data交给调用者。软件发回期间不能同时采样接收。',{time:9.5*B,error:bad?'停止位错误':'无',where:bad?'receive_byte返回-1':'data等待交给调用者',owner:'CPU'},{role:'frame',transfer:transfer(['gpio','cpu'],'bit',bad?'错误0':'读1'),sourceNeedle:'if(!(GPIOA->DIN31_0&BIT(11)))return -1'});
   if(bad)add('返回失败：只累计错误，不回发','else if (status < 0) { frame_errors++; }','receive_byte返回-1，主循环把frame_errors加1；good_frames不增加，也不调用send_byte。这个简化软件接收器用于间隔足够的单字符练习。',{owner:'CPU / 主循环',where:'frame_errors = 1',frameErrors:1,goodFrames:0},{role:'frame',sourceNeedle:'else if(status<0)'});
   else{
    add('返回成功：把拼好的字节交给main','*value = data;\nreturn 1;','现在才把完整字节写给调用者。这个C变量赋值不是读UART的RXDATA。',{owner:'CPU',where:'main中的data',variable:o.byte},{sourceNeedle:'*value=data;'});
    add('主循环记录一次成功，再调用软件回发','good_frames++;\nsend_byte(data);','good_frames加1。随后CPU用PA10逐位回发同一个字节；回发期间无法采样PA11，实机测试请让字符间隔至少10ms。',{owner:'CPU / 主循环',where:'good_frames = 1',goodFrames:1,frameErrors:0},{sourceNeedle:'good_frames++;'});
    softFrame(o.byte,9.5*B);
   }
   return finish();
  }
  if(k==='irq'||k==='ring'||['rx','framing','overrun','ring-full'].includes(o.scenario)){
   s.mode='rx';frameRecord('rx',o.byte,0,o.scenario==='framing');const isRing=k==='ring',bad=o.scenario==='framing',over=o.scenario==='overrun',ringFull=isRing&&o.scenario==='ring-full';
   if(ringFull){s.ring=Array.from({length:ringCapacity},(_,i)=>i===ringCapacity-1?null:(0x30+i)&255);s.head=ringCapacity-1;}
   add(ringFull?'先设置一个已满的软件队列场景':'本机接收端等待字符','/* RXFE=1：硬件接收缓存里没有可读字符 */',ringFull?`这是独立的满队列练习：软件ring有${ringCapacity-1}项未处理，head下一格会追上tail；硬件RX缓存此时仍为空。`:'接收线空闲为高。RXFE=1表示硬件接收缓存空，CPU现在不该读RXDATA。',{owner:'外部发送端',where:'PA11 / RX引脚'});
   add('接收起始沿，UART开始忙','/* 外部下降沿 → UART接收电路 */','外部发送端拉低RX。UART开始接收，所以BUSY=1；它也会因为接收而忙，并不只代表正在发送。',{rxLine:0,busy:1,rxActive:true,time:0,bit:-1,owner:'UART接收硬件',where:'RX引脚 → 接收电路'},{role:'bit',transfer:transfer(['external','rxPin','rxLogic'],'bit','起始0'),wave:0});
   let assembled=0;
   for(let i=0;i<8;i++){
    add(`线路进入 D${i} = ${bits[i]}`,'/* 外部发送器送来当前数据位 */','这根线此刻只表示一位0或1。UART还要按自己的节拍采样，才能把各位拼成一个字节。',{rxLine:bits[i],bit:i,time:(i+1)*B,owner:'外部发送端',where:'RX引脚'},{role:'bit',value:o.byte,transfer:transfer(['external','rxPin','rxLogic'],'bit'),wave:bits[i]});
    assembled|=bits[i]<<i;
    add(`接收采样 D${i} = ${bits[i]}`,'/* UART硬件在位中心采样，把该位拼入接收字节 */',`接收电路采到D${i}=${bits[i]}。目前只确认了前${i+1}位，完整字符还没进入RX缓存，CPU也还不能把它当完整字符读取。`,{time:(i+1.5)*B,receivedBits:i+1,serial:assembled,owner:'UART接收硬件',where:'UART内部接收拼字节电路'},{value:o.byte});
   }
   add('进入停止位，UART仍在接收','/* 线路进入停止位，还没有完成停止位检查 */','本来应保持高电平一整位；图中先呈现线路电平，再呈现硬件采样检查，不能在停止位刚开始时提前判定错误。',{rxLine:bad?0:1,time:9*B,bit:8},{role:'bit',duration:1000,wave:bad?0:1});
   add('UART采样检查停止位','/* UART硬件检查停止位电平；不是CPU逐位执行 */',bad?'此时采到低电平，标为FRMERR（帧格式错误）。现有简化工程不完整处理错误；这个场景展示异常，不声称代码已经恢复。':'采到停止位为高。这里按标称位中部表示检查过程；实际内部采样节拍以本课过采样配置与TRM为准。',{time:9.5*B,error:bad?'FRMERR':'无',owner:'UART接收硬件'},{sourceNeedle:'RXDATA'});
   add('完整字符进入本机RX缓冲','/* 完整字符入RX缓存：RXFE由1变0 */',bad?'缓存中有原始字符及错误信息。现有简化工程没有完整错误恢复流程；这里展示错误现象，不声称软件已经修复它。':'一个完整字节现在等在硬件接收缓存里。没有后续收发时BUSY可回到0，但RXFE仍为0，直到CPU或DMA把字节取走。',{rx:[o.byte],busy:0,rxActive:false,time:10*B,owner:'UART接收硬件',where:'UART硬件RX缓存'},{role:'frame',value:o.byte,transfer:transfer(['rxLogic','rxBuffer'])});
   if(over){
    for(let i=1;i<capacity;i++){frameRecord('rx',0x30+i,i*10*B);add(`CPU没读取，硬件RX缓存占用${i+1}/${capacity}`,'/* 新字符到达，CPU仍未读取RXDATA */','这里变满的是UART内部硬件缓存，和SRAM里的软件ring队列是两回事。',{rx:[...s.rx,0x30+i],serial:0x30+i,receivedBits:8,time:(i+1)*10*B,owner:'UART接收硬件',where:'UART硬件RX缓存'},{value:0x30+i,transfer:transfer(['external','rxPin','rxLogic','rxBuffer'])});}
    frameRecord('rx',0x7e,capacity*10*B);
    add('新字符又到，硬件接收溢出','/* OVRERR：硬件接收缓存已满 */','硬件没有空位置了，后来的字符不能正常入队。需要检查错误状态、提高处理速度或重新设计接收方式；软件队列的dropped是另一种统计。',{error:'OVRERR',serial:0x7e,receivedBits:8,time:(capacity+1)*10*B,owner:'UART接收硬件',where:'接收溢出状态'},{role:'frame'});
   }
   if(k==='uart')add('CPU先检查接收缓存是否非空','if (UART0->STAT & UART_STAT_RXFE_MASK) return false;','RXFE=0说明至少有一个完整条目可读。检查状态本身不会消费字符，下一次读RXDATA才会取走它。',{owner:'CPU',where:'STAT.RXFE = 0'},{transfer:transfer(['status','cpu'],'status','RXFE=0'),sourceNeedle:'if(UART0->STAT&UART_STAT_RXFE_MASK)'});
   if(isRing||k==='irq')add('UART提出请求，CPU进入中断处理','void UART0_IRQHandler(void)',isRing?'现在只是通知CPU“有字节可读”。字节还在硬件RX缓存里，下一步真正读RXDATA时才取出。':'接收事件经过NVIC通知CPU。中断是一次处理机会，不会自动把字节搬进C变量。',{owner:'CPU / UART中断',where:'UART接收中断'},{transfer:transfer(['rxLogic','cpu'],'notification','IRQ请求'),sourceNeedle:isRing?'void UART0_IRQHandler':'getPendingInterrupt'});
   if(k==='irq'){
    add('CPU读取中断来源，进入RX分支','switch (DL_UART_Main_getPendingInterrupt(UART_0_INST)) {\ncase DL_UART_MAIN_IIDX_RX:', 'IIDX是中断来源编号入口：它告诉CPU本次处理哪个事件。读取这个编号不会取走RX缓存里的字符，下一句真正读RXDATA时才消费数据。',{owner:'CPU / UART中断',where:'已选择RX中断分支'},{sourceNeedle:'switch (DL_UART_Main_getPendingInterrupt'});
    add('翻转指示脚，供实机观察中断','DL_GPIO_togglePins(GPIO_LEDS_PORT, GPIO_LEDS_USER_LED_1_PIN | GPIO_LEDS_USER_TEST_PIN);','这句控制板载指示灯和测试GPIO，可用仪器观察中断到达。它没有读取或回发字符，字节仍在硬件接收缓存。',{owner:'CPU / UART中断',where:'指示与测试GPIO'},{sourceNeedle:'DL_GPIO_togglePins'});
   }
   const value=s.rx[0],remaining=s.rx.slice(1);
   add('CPU读取RXDATA，消费一个条目',read,'读RXDATA就是从硬件接收缓存取出一项，放到软件变量。队列只在这里减少一次；不是进入中断时已经减少过。',{rx:remaining,variable:value,owner:isRing||k==='irq'?'CPU / UART中断':'CPU',where:k==='irq'?'软件变量gEchoData':'软件变量value'},{value,transfer:transfer(['rxBuffer','rxRead','cpu']),sourceNeedle:isRing?'while(uart_get(&value))':k==='irq'?'gEchoData = DL_UART_Main_receiveData':'UART0->RXDATA'});
   if(isRing&&ringCapacity){
    if(ringFull)add('软件队列满，丢新并计数','if (next == tail) { dropped++; continue; }','head下一格等于tail，说明软件队列没有空位。这次新读到的字节不写入ring，dropped加1，旧的未处理数据保持不变。',{dropped:1,owner:'CPU / UART中断',where:'dropped = 1'});
    else{
     const ring=[...s.ring];ring[s.head]=value;const newHead=(s.head+1)%ringCapacity;
     add('ISR先写数据，再公布新的head','ring[head] = value; __DMB(); head = next;',`CPU把字节存入SRAM里的ring[${s.head}]，再移动head这个写入指针。硬件RX缓存和这个软件队列是两块不同的存储，${ringCapacity}格中保留1格区分满空。`,{ring,head:newHead,where:'软件ring数组',owner:'CPU / UART中断'},{value,transfer:transfer(['cpu','ring']),sourceNeedle:'ring[head]=value;__DMB();head=next'});
    }
    if(over){
     while(s.rx.length){
      const nextValue=s.rx[0];
      add('中断循环继续取下一个硬件缓存字节',read,'实际中断里有while循环：只要硬件RX缓存还有字节，就继续读。主循环必须等这次中断把这些字节处理完后才运行。',{rx:s.rx.slice(1),variable:nextValue,owner:'CPU / UART中断',where:'中断内软件变量value'},{value:nextValue,transfer:transfer(['rxBuffer','rxRead','cpu']),sourceNeedle:'while(uart_get(&value))'});
      const nextHead=(s.head+1)%ringCapacity;
      if(nextHead===s.tail)add('软件队列也满了，保留旧数据并丢新','if (next == tail) { dropped++; continue; }','这里的软件队列满与前面的硬件溢出不同。此次读取已经消费硬件缓存，但不能覆盖软件队列里的旧数据。',{dropped:s.dropped+1,where:'软件丢弃计数'});
      else{const queued=[...s.ring];queued[s.head]=nextValue;add('把后续字节存到软件队列','ring[head] = value; __DMB(); head = next;','每读一个硬件缓存字节，才写入软件队列一次，然后移动写入位置。',{ring:queued,head:nextHead,where:'软件ring数组'},{value:nextValue,transfer:transfer(['cpu','ring']),sourceNeedle:'ring[head]=value;__DMB();head=next'});}
     }
    }
    add('清除接收事件，再离开中断','UART0->CPU_INT.ICLR = UART_CPU_INT_ICLR_RXINT_CLR;','中断里的while已经取完当前硬件RX条目。写ICLR清的是事件标志，不是再读一次RXDATA，也不清空软件ring。',{owner:'CPU / UART中断',where:'接收事件已清除'},{sourceNeedle:'UART0->CPU_INT.ICLR=UART_CPU_INT_ICLR_RXINT_CLR'});
    const sent=s.ring[s.tail],newTail=(s.tail+1)%ringCapacity;
    add('主循环先从ring取待处理字节','uint8_t value = ring[tail];','主循环读取软件队列的tail位置。这个读取只取得软件变量；还没有把字节写给UART，tail此刻也还没前进。',{mode:'ring-tx',variable:sent,owner:'CPU / 主循环',where:'主循环变量value'},{value:sent,transfer:transfer(['ring','cpuMain']),sourceNeedle:'uint8_t value=ring[tail]'});
    add('提交到TXDATA成功，再前进tail','if (uart_try_put(value)) { __DMB(); tail = (tail + 1U) & (CAPACITY - 1U); }','字节经发送写入口TXDATA进入发送缓存，不能跑回RX引脚。提交成功才移动tail；数组旧内存值可能仍保留，有效数据范围由head和tail决定。',{tail:newTail,fifo:[sent],busy:1,txActive:true,owner:'CPU / 主循环',where:'UART发送缓存'},{value:sent,transfer:transfer(['cpuMain','txWrite','txBuffer']),sourceNeedle:'if(uart_try_put(value))'});
    txFrame(sent,s.time,'ring-tx');
    const pending=(s.head-s.tail+ringCapacity)%ringCapacity;
    if(pending)add('当前字节已回发，主循环继续取队列','if (tail != head) { /* 下一轮继续处理 */ }','这次展开一项的完整回发；软件队列仍有'+pending+'项等待处理。真实主循环可在UART发送当前帧时提前提交后续字节，前提是TXFF=0。',{owner:'CPU / 主循环',where:'软件ring还剩'+pending+'项'},{role:'frame',sourceNeedle:'if(tail!=head)'});

   }else if(k==='irq'){add('中断回显：写发送入口TXDATA','DL_UART_Main_transmitData(UART_0_INST, gEchoData);','把gEchoData提交给发送路径。发送写入口是TXDATA，接收读取口是RXDATA，不能把这次回显画到RXDATA上。硬件随后还要发起始位、数据位、停止位。',{mode:'tx',fifo:[value],serial:null,bit:-2,receivedBits:0,busy:1,txActive:true,where:'UART发送缓存',owner:'CPU / UART中断'},{value,transfer:transfer(['cpu','txWrite','txBuffer']),sourceNeedle:'DL_UART_Main_transmitData'});
    add('中断处理结束，UART继续自动回发','/* IRQ返回；SleepOnExit使CPU回到等待状态 */','CPU已经提交字节，可以离开中断。之后每一位由UART发送电路完成；CPU没有等待BUSY变为0才返回。',{owner:'CPU / 中断返回',where:'UART已接管发送'},{sourceNeedle:'DL_SYSCTL_enableSleepOnExit'});
    txFrame(value,s.time);
   }
   return finish();
  }
  add('线路空闲，发送缓存里没有排队字节','/* 没有发送或接收活动 */','TX为高；TXFE=1表示发送缓存空，TXFF=0表示没满，BUSY=0表示当前没有收发。先分清“缓存里的字节”和“线上正在发送的位”。',{owner:'CPU / 主循环',where:'待发变量value'});
  add('只检查这次要用的TXFF','if (UART0->STAT & UART_STAT_TXFF_MASK) return false;','CPU读取状态入口STAT，问一句“发送缓存满了吗”。这是读状态，不是在传送0x55，所以画面显示状态返回CPU，而不是字节跑进TXDATA。',{owner:'CPU',where:'STAT.TXFF'},{duration:660,transfer:transfer(['status','cpu'],'status','TXFF=0'),sourceNeedle:'if(UART0->STAT&UART_STAT_TXFF_MASK)return false'});
  add('CPU写TXDATA，字节入队','UART0->TXDATA = value;','CPU把一个完整字节写到TXDATA入口，硬件把它排进发送缓存。这个入口只用于提交字节，不能从这里逐位读到右移过程。',{fifo:[o.byte],busy:1,txActive:true,where:'TX发送缓存',owner:'CPU',time:0},{value:o.byte,transfer:transfer(['cpu','txWrite','txBuffer']),sourceNeedle:'UART0->TXDATA=value'});
  add('内部转交：队列空，但发送未结束','/* UART内部：发送缓存 → 内部串行发送电路 */','UART把字节从排队区取走，交给内部发送电路，准备一个位一个位发出去。所以TXFE已经是1，BUSY仍然是1。内部电路的位格是讲解图，不是软件可读寄存器。',{fifo:[],serial:o.byte,busy:1,txActive:true,where:'UART内部发送电路',owner:'UART发送硬件'},{value:o.byte,transfer:transfer(['txBuffer','txLogic']),keyState:true,sourceNeedle:'return true;'});
  const frame=(value,second=false)=>{frameRecord('tx',value,second?10*B:0);
   const base=second?10*B:0;
   add((second?'第二帧 / ':'')+'起始位，TX拉低','/* UART硬件拉低TX，CPU不逐位写GPIO */','硬件先发一位低电平，告诉对端“一个新字符开始了”。CPU这时可以继续做其他工作。',{tx:0,bit:-1,time:base,serial:value,where:'TX引脚',owner:'UART发送硬件'},{role:'bit',duration:1100,wave:0,transfer:transfer(['txLogic','txPin','external'],'bit','起始0'),value});
   for(let i=0;i<8;i++){
    const bit=(value>>i)&1;
    add((second?'第二帧 / ':'')+`D${i} = ${bit}`,'/* UART硬件发送当前位，CPU不逐位执行 */',`现在发D${i}=${bit}，最低位D0先发。位格的右移表示硬件内部工作；TXDATA写入口不会跟着变成这个右移值。`,{tx:bit,bit:i,time:base+(i+1)*B,where:'TX引脚 → 外部线路',owner:'UART发送硬件'},{role:'bit',duration:1000,wave:bit,transfer:transfer(['txLogic','txPin','external'],'bit'),value,sourceNeedle:'UART0->TXDATA=value'});
    if(!second&&i===1&&o.scenario==='two')add('第一帧未结束，CPU提交下一字节','UART0->TXDATA = value;','第一帧还在发送D1，CPU已经可以把第二字节0x41放进发送缓存。CPU写入口是另一次短访问，不是占用一个串行位时间。',{fifo:[0x41],owner:'CPU',where:'TX发送缓存',time:base+2.5*B},{transfer:transfer(['cpu','txWrite','txBuffer']),value:0x41,duration:720,sourceNeedle:'UART0->TXDATA=value'});
   }
   add((second?'第二帧 / ':'')+'停止位，保持完整一位','/* TX保持高电平，持续一个完整停止位 */','8个数据位后还要完整保持这一位高电平。此刻TX可能已经为高，但停止位尚未结束，BUSY仍为1。',{tx:1,bit:8,time:base+9*B,owner:'UART发送硬件'},{role:'bit',duration:1100,wave:1,transfer:transfer(['txLogic','txPin','external'],'bit','停止1'),keyState:s.fifo.length===0});
  };
  if(o.scenario==='full'){
   for(let i=0;i<capacity;i++)add(`CPU继续提交，发送队列 ${i+1}/${capacity}`,'UART0->TXDATA = value;','当前字符已经交给内部发送电路。CPU短时间提交后续字节，这些字节在发送缓存里排队；它们都要经过TXDATA写入口。',{fifo:[...s.fifo,0x30+i],owner:'CPU',where:'TX发送缓存'},{transfer:transfer(['cpu','txWrite','txBuffer']),value:0x30+i,sourceNeedle:'UART0->TXDATA=value'});
   add('TXFF=1，本次没有写TXDATA','if (UART0->STAT & UART_STAT_TXFF_MASK) return false;','发送缓存满了，UART0_BasicSend继续等待；若约100ms内仍无空位则返回false，本次不会写TXDATA，也没有新字节入队。本情景是故障与缓存机制推演，不是默认每500ms发U时会出现的现象。',{owner:'CPU',where:'等待超时后返回false；发送缓存保持不变'},{keyState:true,sourceNeedle:'UART_STAT_TXFF_MASK'});return finish();
  }
  frame(o.byte);
  if(o.scenario==='two'){
   add('第一帧完成，第二字节交给内部串行器','/* 内部硬件取下一个排队字节，继续发送 */','第一字节的停止位已经结束。缓存里还有0x41，硬件接着发送它；整个两字节序列还没结束，所以BUSY不必先回到0。',{time:10*B,fifo:[],serial:0x41,owner:'UART发送硬件',where:'UART内部发送电路'},{transfer:transfer(['txBuffer','txLogic']),value:0x41,role:'frame',keyState:true});frame(0x41,true);
  }
  add('包含停止位的完整发送结束','/* 无后续发送字节，达到EOT发送结束条件 */','发送缓存和内部发送电路都没有后续字节，且本情景没有接收活动，BUSY才回到0。之前函数返回，只说明字节提交成功，并不等于线上的字符已经发完。',{time:(o.scenario==='two'?20:10)*B,busy:0,eot:1,txActive:false,serial:null,bit:9,where:'本机已将完整帧输出到TX线路，含停止位',owner:'UART发送硬件'},{role:'frame'});
  add(o.scenario==='disconnected'?'对端未连接，本机无法由STAT判断断线':'条件示意：对端按独立时钟解码','/* 对端按自己的时钟采样、拼字节并检查停止位 */','只有假设已正确连接、共地、波特率和帧格式匹配，对端才可能解码。本机发送结束不能证明电脑收到，需接收端显示、日志或测量证据。电脑和XDS110使用通用接收模型。',{owner:'外部接收端',where:o.scenario==='disconnected'?'对端未接收；本机仍可发完':'假设条件满足时对端可解码 '+hex(o.scenario==='two'?0x41:o.byte)},{role:'frame'});return finish();
 }
 function stateReasons(ev,k) {
  return {TXFF:ev.txff?`发送队列占用${ev.fifo.length}/${ev.queueCapacity}，已经满，不能再提交。`:`发送队列占用${ev.fifo.length}/${ev.queueCapacity}，尚未满。`,
   TXFE:ev.txfe?'发送队列已空；这只描述排队区，不描述内部串行器是否完成。':`发送队列仍有${ev.fifo.length}字节等待串行发送。`,
   BUSY:ev.busy?(ev.rxActive?'UART还在收当前字符，所以BUSY=1。CPU是否正在执行别的代码不影响这个含义。':'UART仍有要发的字节，或当前字符还在线上发送，所以BUSY=1。它也会因为接收而变为1。'):'现在没有正在发送或接收的字符，所以BUSY=0。缓存里留着没读的字节，不等于仍在接收。',
   RXFE:ev.rxfe?'本机RX缓冲没有可读条目。':`本机RX缓冲有${ev.rx.length}个未消费条目，CPU/DMA读取后才出队。`,
   RXDATA:'这是本机UART接收缓存的读取入口，不是物理RX引脚。CPU或DMA读一次取走一个条目；RX条目包含8位数据和错误标志。本课(uint8_t)或字节宽度DMA只取数据部分，不等于检查过错误。',
   TXDATA:'这是本机UART提交发送字节的写入口，不是物理TX引脚。写入1个字节，硬件会把它排队后逐位发送；不能从这里读出右移过程。',
   DMAEN:ev.dmaEnabled?'DMA通道已启用，等待或处理每个UART接收请求。':'DMA通道尚未启用，或本次单次传输已收满并自动停用；收下一批需重新装载和启用。',
   DMASZ:ev.remainingConfigured?'还剩'+ev.remaining+'次字节传输，写完目标字节后才减1；不是按串行位减。':'CPU还没有装入本次传输数量；计划收'+ev.dma.length+'字节。',
   EOT:ev.eot?'当前发送序列没有后续数据，完整字符含停止位已完成。':'当前尚未到本情景的完整发送结束条件。'};
 }
 function render(c) {
  if(!supports(c))return '';
  const project=typeof practiceFor==='function'?practiceFor(c):null,k=kind(c), titles={uart:'看见U从发送入口走到电脑',app:'收到A回A，收到问号读按键',dma:'从 RXDATA，到真实接收数组','soft-tx':'CPU亲手移动每一位','soft-rx':'把采样点，放到位中心',ring:'硬件缓冲与软件队列，一眼分清',irq:'从接收事件，到中断回显'};
  return `<section class="signal-lab signal-studio" id="signal-lab"><div class="signal-heading"><div><span class="eyebrow">SIGNAL STUDIO / 动作 · 状态 · 代码</span><h2>${titles[k]}</h2><p>先看谁在做事、数据经过哪里。寄存器是CPU与硬件交流的读写入口；名字可用来找到对应代码。悬停或点选方框可展开解释。</p></div><span class="ss-live-label">可交互教学模型</span></div>
   <div class="ss-controls"><div class="ss-transport"><button data-ss="play" id="ss-play" class="primary" aria-label="播放动画">▶ 播放</button><button data-ss="prev" aria-label="回退一步">← 回退</button><button data-ss="next" aria-label="单步前进">单步 →</button><button data-ss="reset">↺ 重置</button></div><div class="ss-options"><label>推进<select id="ss-granularity" aria-label="动画推进单位"><option value="action">按动作</option><option value="bit">按位</option><option value="frame">按帧</option></select></label><label>速度<select id="ss-speed" aria-label="动画速度">${[.5,1,1.5,2,3].map(v=>`<option value="${v}" ${v===1?'selected':''}>${v}×</option>`).join('')}</select></label>${k!=='dma'?`<label>字节<input id="ss-byte" aria-label="演示数据字节" value="${hex(defaults(c).byte)}" maxlength="4"></label>`:''}${['uart','irq','ring'].includes(k)?'<label class="ss-toggle"><input type="checkbox" id="ss-fifo" checked>对照：4字节硬件缓存</label>':''}</div></div>
   ${['uart','app','soft-rx','ring'].includes(k)?`<div class="ss-scenarios"><label>短情景<select id="ss-scenario">${scenarios.filter(([v])=>k==='soft-rx'?['single','framing','held-low','late-poll'].includes(v):k==='ring'?['single','overrun','ring-full'].includes(v):k==='app'?v.startsWith('app-'):!['ring-full','held-low','late-poll'].includes(v)&&!v.startsWith('app-')).map(([v,t])=>`<option value="${v}">${t}</option>`).join('')}</select></label>${k==='uart'?'<button data-ss="key" class="ss-key-link">直达：TXFE = 1 · BUSY = 1 ↗</button>':''}</div>`:''}
   <p class="model-disclaimer">对端示意前提：正确连接、共地、波特率和格式匹配。本机TX发完不能证明电脑已收到。</p><div class="ss-config"><p>${E(configSummary(c,project))}</p><details><summary>先读懂这些名称，再看动作</summary><p>${E(configExplanation(c,project))}</p></details></div><div class="ss-context" id="ss-context"></div><div class="ss-diagram" id="ss-diagram"></div>
   <div class="ss-status" id="ss-status"></div><div class="ss-wave" id="ss-wave"></div>
   <div class="ss-scrub"><span id="ss-counter"></span><input type="range" min="0" max="1" value="0" step="0.001" id="ss-timeline" aria-label="拖动动画位置"><output id="ss-time"></output></div>
   <div class="ss-explanation"><div><span class="eyebrow" id="ss-owner"></span><h3 id="ss-caption"></h3><p id="ss-detail"></p><div id="ss-inspect" class="ss-inspect" aria-live="polite">点选状态位，查看“为什么现在是这个值”。</div></div><div class="ss-code"><div class="ss-code-header"><b>对应的关键 C 操作</b><button data-ss="source">定位完整源码 ↗</button></div><pre id="ss-code" tabindex="0"></pre><a id="ss-source-link" href="/sdk/ti/driverlib/${k.startsWith('soft')?'dl_gpio.h':k==='dma'?'dl_dma.h':'dl_uart.h'}" target="_blank" rel="noopener">${k.startsWith('soft')?'GPIO定义与寄存器依据':k==='dma'?'DMA DriverLib实现与寄存器依据':'UART DriverLib实现与寄存器依据'} ↗</a></div></div>
   <details class="ss-prediction"><summary>先预测，再单步：下一步，数据会在哪里？</summary><p>${k==='dma'?'搬完一个字节后，RXDATA入口要换地址吗？数组下一格在哪里，还差几个字节？':k==='soft-tx'?'下一步会把PA10写成高还是低？代码正在取软件变量的哪一位？':k==='soft-rx'?'现在到这一位中间了吗？CPU读到的0或1会放进data哪一位？':k==='ring'?'字节现在在硬件接收缓存，还是软件ring里？下一步是谁把它取走？':k==='app'?'收到A后，哪次读取会取走RXDATA？收到问号后，什么时候才读PB21？':k==='irq'?'进入中断就算取出字符了吗？下一步哪句代码才真正读取RXDATA？':'TXFE=1时整帧一定发完了吗？即使TX已发完，能证明电脑收到了吗？不能，仍需接收端证据。'}</p><button data-ss="predict">我已预测，运行下一步 →</button><p id="ss-answer" hidden></p></details>
   <p class="model-disclaimer">连续运动用于看清数据路径；CPU访问单独标记，串行波形按9600bps标称时间绘制，CPU指令耗时、IRQ延迟与DMA延迟没有虚构成精确实测值。${k.startsWith('soft')?'本课没有硬件UART移位器，位时间由CPU安排。':'内部发送/接收电路是功能示意，不是可读寄存器。'}动画不连接实物，观看进度、编译结果与实物验收分别记录。移动标记回放本步流向，状态显示本步操作后的结果。参数与暂停位置保存在本机学习档案，重新打开后保持暂停；对照开关不修改工程。</p>
   ${k.startsWith('soft')?'<details class="ss-evidence"><summary>本课GPIO软件收发的依据</summary><p>本课数据经过GPIO输出DOUT或输入DIN，由CPU安排等待和采样；没有经过UART0的TXDATA/RXDATA或FIFO。完整empty.c与公共board.c可核对每次GPIO访问及延时。</p><div class="actions"><a href="/sdk/ti/driverlib/dl_gpio.h" target="_blank" rel="noopener">GPIO定义与寄存器说明 ↗</a><a href="/docs/reference.pdf" target="_blank" rel="noopener">本地技术参考手册 ↗</a></div></details>':'<details class="ss-evidence"><summary>官方依据与本课映射</summary><p>MSPM0 G系列TRM：第1244页FIFO操作、第1304～1305页STAT；本地DriverLib可核对DL_UART_isBusy、DL_UART_isTXFIFOEmpty等实现。关闭FIFO后，发送保持位与接收保持位各自独立，不能把两者合成一格。TRM第1246页解释过采样，第1248页解释分频；第1304～1305页STAT逐字段定义与SDK实现相互核对。</p><div class="actions"><a href="/docs/reference.pdf#page=1244" target="_blank" rel="noopener">本地 G 系列技术参考手册 ↗</a><a href="https://www.ti.com/lit/ug/slau846/slau846.pdf" target="_blank" rel="noopener">TI 官方技术参考手册 ↗</a><a href="/sdk/ti/driverlib/dl_uart.h" target="_blank" rel="noopener">本地 dl_uart.h ↗</a></div></details>'}</section>`;
 }
 function snapshot() {
  if(!active)return null;
  const event=active.events[active.index];return {schema:2,sceneRevision:SCENE_REVISION,options:clone(active.options),eventId:event.id,eventMode:event.mode,transfer:event.transfer?clone(event.transfer):null,index:active.index,fraction:Math.round(active.fraction*1000)/1000,paused:true,updatedAt:new Date().toISOString()};
 }
 function persist(immediate=false) {
  clearTimeout(saveTimer);
  if(!active)return Promise.resolve();
  const id=active.course.id,data=snapshot(),version=++saveVersion;animationDirty=true;
  const write=()=>typeof mutate==='function'?mutate(next=>{freshNode(id,next).animation=data;}).then(()=>{savedVersion=Math.max(savedVersion,version);animationDirty=savedVersion<saveVersion;}).catch(()=>{animationDirty=true;}):Promise.resolve();
  if(immediate)return write();
  saveTimer=setTimeout(write,450);return Promise.resolve();
 }
 function stop() {
  cancelAnimationFrame(raf);raf=0;clearTimeout(saveTimer);
  if(active){active.playing=false;lastStopped={id:active.course.id,data:snapshot(),revision:typeof state!=='undefined'?state.revision:null};const pending=lastStopped;Promise.resolve().then(()=>{if(lastStopped===pending)lastStopped=null;});persist(true);active=null;}
 }
 function mount(c) {
  stop();if(!$s('#ss-diagram'))return;
  const memory=lastStopped?.id===c.id&&lastStopped.revision===(typeof state!=='undefined'?state.revision:null)?lastStopped.data:null;
  const saved=memory||(typeof node==='function'?node(c.id).animation:null),options=cleanOptions(c,saved?.options),project=typeof practiceFor==='function'?practiceFor(c):null;lastStopped=null;
  const compatible=saved?.sceneRevision===SCENE_REVISION;
  const events=buildEvents(c,options,project);
  active={course:c,project,options,events,index:cap(compatible?saved.index:0,0,events.length-1),fraction:cap(compatible?saved.fraction:0,0,.999),playing:false,last:0,k:kind(c),hover:null,pinned:null};
  active.index=Math.floor(active.index);
  syncControls();paint();if(saved&&!compatible&&typeof toast==='function')toast('动画步骤已更新，已暂停回到安全起点；完成记录、笔记和草稿保留，请复看。');
 }
 function syncControls() {
  if(!active)return;
  const o=active.options;
  for(const [id,value] of [['ss-speed',o.speed],['ss-granularity',o.granularity],['ss-byte',hex(o.byte)],['ss-scenario',o.scenario]])if($s('#'+id))$s('#'+id).value=value;
  if($s('#ss-fifo'))$s('#ss-fifo').checked=o.fifo;
  if($s('#ss-timeline'))$s('#ss-timeline').max=String(active.events.length-1);
  if($s('#ss-play')){$s('#ss-play').textContent=active.playing?'Ⅱ 暂停':'▶ 播放';$s('#ss-play').setAttribute('aria-label',active.playing?'暂停动画':'播放动画');}
 }
 function textLines(text,maxWidth,font=12){
  const lines=[];let line='',width=0;
  for(const ch of String(text??'')){const w=font*(/[^\x00-\xff]/.test(ch)?1:/[MW@#]/.test(ch)?.8:.59);if(line&&width+w>maxWidth){lines.push(line);line='';width=0;}line+=ch;width+=w;}if(line)lines.push(line);return lines;
 }
 function svgBox(n,hot=false){
  const {cx,cy,w=150,h=78,label,sub,inspect}=n,x=cx-w/2,y=cy-h/2;
  const title=textLines(label,w-18,14),titleFont=title.length>1?12:14,titleRows=textLines(label,w-18,titleFont),subRows=textLines(sub,w-18,10);
  const first=titleRows.length>1?19:27,subStart=first+titleRows.length*16+4;
  return `<g class="ss-node ${hot?'is-active':''}" data-node-id="${E(n.id)}" data-ss-inspect="${E(inspect||n.id)}" tabindex="0" role="button" aria-label="查看${E(label)}的作用与代码"><title>${E(label+'：'+sub)}</title><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="12"/>${titleRows.map((t,i)=>`<text x="${cx}" y="${y+first+i*16}" text-anchor="middle" class="ss-node-title" style="font-size:${titleFont}px">${E(t)}</text>`).join('')}${subRows.map((t,i)=>`<text x="${cx}" y="${y+subStart+i*12}" text-anchor="middle" class="ss-node-sub" style="font-size:10px">${E(t)}</text>`).join('')}</g>`;
 }
 function layoutFor(c,provided={},ev={}){
  const o=cleanOptions(c,provided),k=kind(c),facts=uartFacts(c),nodes={},mode=ev.mode||'tx';
  const add=(id,cx,cy,w,label,sub,inspect=id,h=78)=>nodes[id]={id,cx,cy,w,h,label,sub,inspect};
  if(k==='dma'){
   add('external',75,88,130,'外部发送端','逐位送字符','external');add('rxPin',250,88,130,facts.rx+' / RX',facts.rxHeader+' · 输入','pin');add('rxLogic',430,88,150,'接收拼字节','UART硬件收齐8位','serializer');
   add('rxBuffer',620,88,170,'RX缓存 / RXDATA','接收缓存的读取入口','RXDATA');add('dma',800,88,140,'DMA CH0','硬件搬运1字节','dma');add('buffer',1000,88,170,'gRxPacket['+(ev.dma?.length||4)+']','SRAM数组；每次写下一格','buffer');
   add('cpu',970,280,180,'CPU / 完成中断','只配规则与处理完成','cpu');
   return {nodes,width:1100,height:330,mode:'dma'};
  }
  if(k==='ring'){
   add('cpu',75,70,135,'CPU / 中断','从RXDATA取字节','cpu');add('rxBuffer',330,70,205,'RX缓存 / RXDATA','硬件缓存与读取入口','RXDATA');nodes.rxRead={...nodes.rxBuffer,id:'rxRead'};
   add('rxLogic',560,70,165,'接收拼字节','UART硬件收齐8位','serializer');add('rxPin',785,70,160,facts.rx+' / RX',facts.rxHeader+' · 输入','pin');add('external',1000,70,165,'外部发送端','独立发送字符','external');
   nodes.ring={id:'ring',cx:330,cy:190,w:0,h:0,label:'软件ring队列',sub:'内存中的排队区',inspect:'ring'};
   add('cpuMain',75,355,135,'CPU / 主循环','读ring，再提交发送','cpu');add('txWrite',330,355,175,'TXDATA','只提交发送字节','TXDATA');add('txBuffer',560,355,170,'TX发送缓存',o.fifo?'4字节排队区':'单字节保持位','fifo');add('txLogic',785,355,165,'内部发送电路','之后逐位发送','serializer');add('txPin',1000,355,165,facts.tx+' / TX',facts.txHeader+' · 输出','pin');
   return {nodes,width:1100,height:430,mode};
  }
  add('cpu',75,88,135,'CPU',ev.variable!==null&&ev.variable!==undefined?'变量 = '+hex(ev.variable):mode.includes('rx')?'等待完整字符':'待发 '+hex(o.byte),'cpu');
  if(k==='soft-tx'||k==='soft-rx'){
   const rx=mode==='soft-rx';add('gpio',260,88,145,rx?'GPIO输入DIN':'GPIO输出DOUT',rx?'CPU读取引脚电平':'CPU写高或低','gpio');
   add('software',440,88,150,rx?'C变量data':'C变量value',rx?'已拼好 '+hex(ev.variable||0):'待发变量 '+hex(ev.serial??o.byte),'software');
   add('timing',625,88,150,rx?'位中心采样':'软件等待一位',rx?'CPU到点才读取':'CPU安排位时间','software');
   add(rx?'rxPin':'txPin',820,88,150,(rx?facts.rx:facts.tx)+' / '+(rx?'RX':'TX'),(rx?facts.rxHeader:facts.txHeader)+(rx?' · 输入':' · 输出'),'pin');
   add('external',1015,88,145,rx?'外部发送端':'外部接收端','使用自己的收发逻辑','external');
  }else if(mode==='rx'){
   add('status',75,174,110,'STAT状态','CPU读取当前状态','RXFE',50);
   add('rxRead',260,88,145,'RXDATA','读取1次，取走1项','RXDATA');add('rxBuffer',440,88,150,'RX接收缓存',o.fifo?'4字节排队区':'单字节保持位','fifo');
   add('rxLogic',625,88,150,'接收拼字节','硬件内部；不是地址','serializer');add('rxPin',820,88,150,facts.rx+' / RX',facts.rxHeader+' · 输入','pin');add('external',1015,88,145,'外部发送端','独立发送字符','external');
  }else{
   add('txWrite',260,88,145,'TXDATA','写入1字节，提交发送','TXDATA');add('txBuffer',440,88,150,'TX发送缓存',o.fifo?'4字节排队区':'单字节保持位','fifo');add('txLogic',625,88,150,'内部发送电路','硬件逐位发送','serializer');add('txPin',820,88,150,facts.tx+' / TX',facts.txHeader+' · 输出','pin');add('external',1015,88,145,'外部接收端','按自己的节拍采样','external');
   add('status',75,174,110,'STAT状态','CPU读取当前状态','TXFF',50);
  }
  return {nodes,width:1100,height:260,mode};
 }
 function transferRoute(ev){return ev?.transfer?clone(ev.transfer):null;}
 function routePoints(c,options,ev){
  const layout=layoutFor(c,options,ev),route=ev?.transfer?.route||[],points=[];
  for(const id of route){const n=layout.nodes[id];if(!n)return [];const last=points.at(-1);if(last&&Math.abs(last[0]-n.cx)>280&&Math.abs(last[1]-n.cy)<10){const track=n.cy>280?300:20;points.push([last[0],track],[n.cx,track]);}points.push([n.cx,n.cy]);}
  return points;
 }
 function routePosition(c,options,ev,fraction=0){
  const pts=routePoints(c,options,ev);if(!pts.length)return null;if(pts.length===1)return pts[0];const lengths=pts.slice(1).map((p,i)=>Math.hypot(p[0]-pts[i][0],p[1]-pts[i][1])),total=lengths.reduce((a,b)=>a+b,0);let at=cap(fraction,0,1)*total;
  for(let i=0;i<lengths.length;i++){if(at<=lengths[i]||i===lengths.length-1){const f=lengths[i]?at/lengths[i]:1;return [pts[i][0]+(pts[i+1][0]-pts[i][0])*f,pts[i][1]+(pts[i+1][1]-pts[i][1])*f];}at-=lengths[i];}return pts.at(-1);
 }
 function tokenLabel(ev,options){
  if(ev.transfer?.label)return ev.transfer.label;if(ev.transfer?.type==='bit'&&ev.bit>=0&&ev.bit<8)return 'D'+ev.bit+':'+(((ev.value??options.byte)>>ev.bit)&1);return hex(ev.value??options.byte);
 }
 function diagram(ev){
  const a=active,k=a.k,o=a.options,layout=layoutFor(a.course,o,ev),nodes=layout.nodes,route=ev.transfer?.route||[],rx=ev.mode==='rx'||ev.mode==='soft-rx'||ev.mode==='dma',soft=k.startsWith('soft');
  let s=`<svg viewBox="0 0 ${layout.width} ${layout.height}" role="img" aria-label="${E('本步数据流向：'+route.map(id=>nodes[id]?.label||id).join(' → '))}"><defs><linearGradient id="ss-data-gradient"><stop stop-color="#ff4267"/><stop offset="1" stop-color="#ff9eaf"/></linearGradient><filter id="ss-glow"><feGaussianBlur stdDeviation="5"/></filter></defs>`;
  const pts=routePoints(a.course,o,ev);if(pts.length>1)s+=`<polyline points="${pts.map(p=>p.join(',')).join(' ')}" fill="none" stroke="${ev.transfer.type==='notification'?'#76d8dc':'#ff799b'}" stroke-width="2" stroke-dasharray="${ev.transfer.type==='notification'?'4 4':'0'}" opacity=".5"/>`;
  for(const n of Object.values(nodes)){if(n.id==='rxRead'&&k==='ring'||n.id==='ring')continue;s+=svgBox(n,route.includes(n.id));}
  if(k==='dma'){
   (ev.dma||[]).forEach((v,i)=>{const x=860+i*54;s+=`<g class="ss-memory-cell"><rect x="${x}" y="153" width="45" height="46" rx="7"/><text x="${x+22.5}" y="173" text-anchor="middle">${v===null?'待收':hex(v)}</text><text x="${x+22.5}" y="190" text-anchor="middle" class="ss-index">[${i}]</text></g>`;});
   s+=`<text x="20" y="175" class="ss-data-label">${ev.remainingConfigured?'还需接收 '+ev.remaining+' / '+ev.dma.length+' 字节':'计划接收 '+ev.dma.length+' 字节，尚未装数量'}</text><text x="20" y="207" class="ss-node-sub">源入口固定：RXDATA；数组目标：每次前进1字节。</text><text x="20" y="238" class="ss-node-sub">先收进UART，再由DMA读取，最后写进数组；没有经过TXDATA。</text>`;
  }else if(k==='ring'){
   const count=(ev.head-ev.tail+ev.ring.length)%ev.ring.length;
   s+=`<text x="20" y="132" class="ss-node-sub">软件ring[${ev.ring.length}]：head写入位置=${ev.head}，tail读取位置=${ev.tail}，待处理${count}项，丢新计数=${ev.dropped}</text>`;
   ev.ring.forEach((v,i)=>{const x=18+(i%32)*33,y=148+Math.floor(i/32)*49,pending=ev.head>=ev.tail?i>=ev.tail&&i<ev.head:i>=ev.tail||i<ev.head;s+=`<g><title>${E('ring['+i+']：'+(pending?'当前有效待处理数据':'当前不在有效队列中，旧内存值可残留'))}</title><rect x="${x}" y="${y}" width="27" height="27" rx="5" class="ss-ring-cell ${i===ev.head?'head':''} ${i===ev.tail?'tail':''} ${pending?'pending':'stale'}"/><text x="${x+13.5}" y="${y+18}" text-anchor="middle" class="ss-ring-text ${pending?'':'stale'}">${v===null?'·':v.toString(16).toUpperCase()}</text><text x="${x+13.5}" y="${y+39}" text-anchor="middle" class="ss-index">${i}</text></g>`;});
   s+=`<text x="20" y="266" class="ss-node-sub">上排：接收→中断→软件队列。下排：主循环取软件队列→TXDATA→发送缓存。</text><text x="20" y="293" class="ss-node-sub">灰格可能保留旧内存值；是否有效由head、tail决定。${ev.ring.length}格中保留1格区分满和空。</text><text x="20" y="418" class="ss-node-sub">回发经过TXDATA→发送缓存→逐位输出；观察下面的TX波形，提交成功早于整帧结束。</text>`;
  }else{
   const bufferNode=nodes[rx?'rxBuffer':'txBuffer'];if(bufferNode){const q=rx?ev.rx:ev.fifo,n=o.fifo?4:1,x=bufferNode.cx-65;for(let i=0;i<n;i++){const w=n===4?30:130,xx=x+i*34;s+=`<rect x="${xx}" y="139" width="${w}" height="34" rx="6" class="ss-fifo-cell ${q[i]!==undefined?'occupied':''}"/><text x="${xx+w/2}" y="160" text-anchor="middle" class="ss-fifo-value">${q[i]!==undefined?Number(q[i]).toString(16).toUpperCase():'空'}</text>`;}}
   const bitNode=nodes[soft?'software':rx?'rxLogic':'txLogic'];if(bitNode){const baseX=bitNode.cx-77,receive=rx,serial=soft?(rx?ev.variable||0:ev.serial??0):ev.serial??o.byte;
    for(let i=0;i<8;i++){const x=baseX+(7-i)*19,sent=!receive&&!soft&&ev.bit>=0&&i<ev.bit,hot=receive?i===ev.receivedBits-1:soft?i===0:i===ev.bit,known=receive?i<ev.receivedBits:soft||ev.serial!==null,value=known?(serial>>i)&1:'?',shift=!receive&&!soft&&ev.bit>=0&&ev.bit<8?serialShift(ev):0;s+=`<g id="ss-bit-${i}" transform="translate(${sent?0:shift*19} 0)" class="ss-bit ${hot?'current':''} ${sent?'sent':''}"><rect x="${x}" y="144" width="17" height="29" rx="4"/><text x="${x+8.5}" y="164" text-anchor="middle">${value}</text><text x="${x+8.5}" y="190" text-anchor="middle" class="ss-index">${soft&&!rx?'b':'D'}${i}</text></g>`;}
    const note=soft?(!rx?'value = '+hex(ev.serial??0)+'：CPU每次取最低位b0':'data = '+hex(ev.variable||0)+'：采到一位才填一位'):rx?'本字符拼位示意；?表示还没采到，不是额外缓存':ev.serial===null?'发送电路还没取到字节；位格暂为空':'硬件内部逐位发送；此图不是TXDATA可读内容';s+=`<text x="${Math.max(18,bitNode.cx-120)}" y="214" class="ss-node-sub">${E(note)}</text>`;
   }
   const pin=nodes[rx?'rxPin':'txPin'];if(pin)s+=`<circle cx="${pin.cx}" cy="161" r="12" class="ss-pin-level ${(rx?ev.rxLine:ev.tx)?'high':'low'}"/><text x="${pin.cx+22}" y="166" class="ss-data-label">${rx?'RX='+ev.rxLine:'TX='+ev.tx}</text>`;
   s+=`<text x="18" y="244" class="ss-node-sub">${E(ev.owner+'：'+ev.where)}</text>`;
  }
  const point=routePosition(a.course,o,ev,reducedMotion()?1:a.fraction);
  if(point){const label=tokenLabel(ev,o),w=Math.max(58,Math.min(120,label.length*11+18));s+=`<g id="ss-token" data-transfer="${E(route.join('>'))}" transform="translate(${point[0]} ${point[1]})"><circle r="24" fill="#ff4267" opacity=".2" filter="url(#ss-glow)"/><rect x="${-w/2}" y="-15" width="${w}" height="30" rx="15" fill="url(#ss-data-gradient)"/><text text-anchor="middle" y="5" class="ss-token-text">${E(label)}</text></g>`;}
  return s+'</svg>';
 }
 function waveGeometry(ev) {
  const frames=ev.frames||[],B=1e6/9600,total=Math.max(10*B,...frames.map(f=>f.end)),directions=['rx','tx'].filter(d=>frames.some(f=>f.direction===d));
  return {frames,B,total,directions,plotLeft:83,plotWidth:955,x:t=>83+955*(1+Math.max(0,Math.min(total,t))/B)/(total/B+2)};
 }
 function wave(ev) {
  const g=waveGeometry(ev),rows=g.directions.length?g.directions:['tx'],height=rows.length*100+58;
  let svg='<svg viewBox="0 0 1100 '+height+'" role="img" aria-label="按本课事件联动的接收与发送标称波形">';
  rows.forEach((direction,row)=>{
   const top=26+row*100,hi=top+14,lo=top+48,frames=g.frames.filter(f=>f.direction===direction),unit=955/(g.total/g.B+2);
   let path='M'+g.plotLeft+' '+hi+' H'+g.x(0);
   for(const f of frames){
    path+=' H'+g.x(f.start);
    const bits=[0,...Array.from({length:8},(_,i)=>(f.byte>>i)&1),f.badStop?0:1];
    bits.forEach((bit,i)=>{
     const x=g.x(f.start+i*g.B),y=bit?hi:lo;
     path+=' V'+y+' H'+g.x(f.start+(i+1)*g.B);
     if(frames.length<=2)svg+='<text x="'+(x+unit/2)+'" y="'+(top+2)+'" text-anchor="middle" class="ss-index">'+(i===0?'START':i===9?'STOP':'D'+(i-1))+'</text>';
     if(direction==='rx'&&i>=1&&i<=8)svg+='<circle cx="'+(x+unit/2)+'" cy="'+y+'" r="2.5" class="ss-sample"/>';
    });
    svg+='<text x="'+g.x(f.start+5*g.B)+'" y="'+(lo+18)+'" text-anchor="middle" class="ss-index">'+hex(f.byte)+'</text>';
    if(!f.badStop)path+=' V'+hi;
   }
   path+=' H'+(g.plotLeft+g.plotWidth);
   svg+='<text x="18" y="'+(hi+5)+'" class="ss-wave-label">'+direction.toUpperCase()+'</text><path d="M'+g.plotLeft+' '+lo+' H'+(g.plotLeft+g.plotWidth)+'" class="ss-wave-grid"/><path d="'+path+'" class="ss-wave-path"/>';
  });
  const x=g.x(physicalTime());svg+='<rect id="ss-wave-cursor" x="'+(x-1)+'" y="16" width="2" height="'+(height-48)+'" class="ss-cursor"/><circle id="ss-wave-dot" cx="'+x+'" cy="17" r="4" fill="#fff"/><text x="83" y="'+(height-10)+'" class="ss-index">标称9600：每位104.17μs；8N1每帧1.0417ms。圆点示意数据采样。</text></svg>';
  return svg+'<p class="ss-time-note">同一时间游标联动动作与波形；RX和TX是不同引脚。CPU访问、IRQ响应、DMA响应另列动作，未按一个位宽拖长。'+(active.k==='irq'?'本课真实3×过采样，图中的中部圆点不表示所有内部采样时钟。':active.k.startsWith('soft')?'软件等待104μs，图示位中心按标称9600对照，真实位宽需测量。':'')+'</p>';
 }
 function serialShift(ev,time=ev.time) {
  const B=1e6/9600,f=(ev.frames||[]).find(f=>f.direction==='tx'&&time>=f.start-1e-6&&time<f.end-1e-6);
  return f?cap((time-f.start)/B-1,0,8):Math.max(0,ev.bit);
 }
 function physicalTime() {
  if(!active)return 0;
  const a=active,ev=a.events[a.index],next=a.events[a.index+1];
  return ev.time+(ev.role==='bit'&&next?Math.max(0,next.time-ev.time)*(reducedMotion()?0:a.fraction):0);
 }
 function motion() {
  if(!active)return;
  const a=active,ev=a.events[a.index],fraction=reducedMotion()?1:a.fraction,token=$s('#ss-token');
  if(token&&ev.transfer){const point=routePosition(a.course,a.options,ev,(1-Math.cos(fraction*Math.PI))/2);if(point)token.setAttribute('transform',`translate(${point[0]} ${point[1]})`);}
  if(ev.mode==='tx'&&!a.k.startsWith('soft')&&a.k!=='ring'&&a.k!=='dma'&&ev.bit>=0&&ev.bit<8){for(let i=ev.bit;i<8;i++)$s('#ss-bit-'+i)?.setAttribute('transform',`translate(${serialShift(ev,physicalTime())*19} 0)`);}
  const t=physicalTime(),x=waveGeometry(ev).x(t);
  $s('#ss-wave-cursor')?.setAttribute('x',x-1);$s('#ss-wave-dot')?.setAttribute('cx',x);
  if($s('#ss-timeline'))$s('#ss-timeline').value=String(a.index+a.fraction);
  const time=$s('.ss-physical');if(time)time.textContent='标称串行时间 '+t.toFixed(2)+' μs';
 }
 function paint() {
  if(!active||!$s('#ss-diagram'))return;
  const a=active,ev=a.events[a.index];if(!ev)return;
  const soft=a.k.startsWith('soft'),bits=stateReasons(ev,a.k);
  $s('#ss-diagram').innerHTML=diagram(ev);$s('#ss-wave').innerHTML=wave(ev);
  $s('#ss-context').innerHTML=`<span class="ss-owner-chip">${E(ev.owner)}</span><span>本步完成后，数据在 <b>${E(ev.where)}</b></span><span class="ss-physical">标称串行时间 ${ev.time.toFixed(2)} μs</span>`;
  $s('#ss-status').innerHTML=soft?'<span class="ss-status-disabled">本课使用GPIO软件收发：UART0状态寄存器不参与此数据路径。</span>'+ (a.k==='soft-rx'?'<span class="ss-soft-count">成功 good_frames='+Number(ev.goodFrames||0)+' · 错误 frame_errors='+Number(ev.frameErrors||0)+'</span>':''):[['TXFF',ev.txff],['TXFE',ev.txfe],['BUSY',ev.busy],['RXFE',ev.rxfe]].map(([name,v])=>`<button data-ss-inspect="${name}" class="ss-status-bit ${v?'is-one':''} ${name==='TXFE'&&ev.txfe&&ev.busy?'is-key':''}" title="${E(bits[name])}"><span>${name}</span><b>${v}</b><small>点选原因</small></button>`).join('')+`<div class="ss-error"><span>错误</span><b>${E(ev.error)}</b></div>`;
  if(a.k==='dma')$s('#ss-status').innerHTML+=[['DMAEN',Number(ev.dmaEnabled)],['DMASZ',ev.remainingConfigured?ev.remaining:'—']].map(([name,v])=>'<button data-ss-inspect="'+name+'" class="ss-status-bit"><span>'+name+'</span><b>'+v+'</b><small>点选原因</small></button>').join('');
  $s('#ss-counter').textContent=`${a.index+1} / ${a.events.length}`;$s('#ss-timeline').value=String(a.index+a.fraction);
  $s('#ss-time').textContent=a.playing?'运行中':a.index===0&&a.fraction===0?'准备好 · 已暂停':'已暂停 · 可回退';
  $s('#ss-owner').textContent=ev.role==='bit'?'SERIAL BIT / 串行位时间':ev.role==='frame'?'FRAME / 完整字符事件':'ACTION / CPU或硬件访问事件';
  $s('#ss-caption').textContent=ev.label;$s('#ss-detail').textContent=ev.detail;
  $s('#ss-code').textContent=ev.code;
  a.inspectionNeedle=null;
  a.inspectionOfficial=false;
  const sourceButton=$s('.ss-code-header [data-ss="source"]');if(sourceButton)sourceButton.textContent='定位完整源码 ↗';
  restoreInspection();motion();
 }
 function restoreInspection(){
  if(!active)return;if(active.hover){inspect(active.hover);return;}
  const ev=active.events[active.index];active.inspectionNeedle=null;active.inspectionOfficial=false;
  if($s('#ss-code')){$s('#ss-code').textContent=ev.code;$s('#ss-code').classList.remove('is-linked');}
  if($s('#ss-inspect'))$s('#ss-inspect').textContent='移到方框或状态位上看解释；点击可固定，单步后回到当前动作。';
  if($s('#ss-source-link')){
   const soft=active.k.startsWith('soft'),dma=active.k==='dma';
   $s('#ss-source-link').href='/sdk/ti/driverlib/'+(soft?'dl_gpio.h':dma?'dl_dma.h':'dl_uart.h');
   $s('#ss-source-link').textContent=soft?'GPIO定义与寄存器依据 ↗':dma?'DMA DriverLib实现与寄存器依据 ↗':'UART DriverLib实现与寄存器依据 ↗';
  }
  const b=$s('.ss-code-header [data-ss="source"]');if(b)b.textContent='定位完整源码 ↗';
 }
 function inspect(name) {
  if(!active||!$s('#ss-inspect'))return;
  const ev=active.events[active.index],reasons=stateReasons(ev,active.k);
   const text=reasons[name]||({cpu:ev.owner.includes('CPU')?'CPU正在执行本步高亮代码。读写一次寄存器，就是和硬件交换一次状态或数据。':'本步由'+ev.owner+'完成。CPU不需要为硬件UART的每一位写GPIO，可以继续执行其他代码。',fifo:`这是UART里的硬件排队区，当前${active.options.fifo?'有4个字节位置':'关闭FIFO，只有1个保持位置'}。排队区空了，不代表线上当前字符已经发完；它也不是软件ring数组。`,serializer:(ev.mode==='rx'||active.k==='dma'||(active.k==='ring'&&ev.mode!=='ring-tx'))?'这里是UART接收电路：先逐位采样并拼字节，收齐后才交给RX缓存。它不是TXDATA，也不是可供CPU逐拍读取的移位寄存器。':'UART内部发送电路把字节拆成位送到TX引脚。它是功能示意；CPU不能从TXDATA读出这些右移过程。',pin:'当前引脚与本课pinPlan一致。方向、初值、复用与排针位置请对照上方接线表。',external:'外部器件使用通用收发逻辑，不标注MSPM0的寄存器。',dma:'DMA固定读取UART RXDATA，按本课真实字节长度写入gRxPacket；CPU配置通道并处理完成事件。',buffer:'真实接收数组来自本课C文件。目标地址每次前进1字节，剩余数据项减1。',ring:`这是SRAM内存里的软件ring[${ev.ring.length}]数组，和UART内部缓存分开。head指向下一格要写的位置，tail指向下一格待处理数据；满时丢弃新字节并把dropped加1。`,gpio:'DIN是CPU读到的引脚高低；DOUT是GPIO输出锁存。输出还需要正确PINCM复用与DOE输出使能，接收配置INENA与上拉。本课CPU自己延时和采样，没有UART FIFO。',software:'这是C程序的软件变量；值右移或按位重组可在源码中找到。'})[name]||ev.detail;
  $s('#ss-inspect').innerHTML=`<b>${E(name)}</b><span>${E(text)}</span>`;
  const sourceFiles=[...(active.project?.files||[])].sort((a,b)=>Number(b.name.startsWith(active.course.practice+'/'))-Number(a.name.startsWith(active.course.practice+'/')));
  const sourceLines=sourceFiles.flatMap(f=>f.code.split('\n'));
  const findLine=pattern=>sourceLines.find(line=>pattern.test(line));
  let code=ev.code,needle=ev.sourceNeedle;
  if(name==='TXDATA'){code=(active.k==='irq'?findLine(/DL_UART_Main_transmitData/):null)||findLine(/UART0->TXDATA\s*=/)||ev.code;needle=code.trim();}
  if(name==='RXDATA'){code=findLine(/(?:\*value\s*=.*RXDATA|gEchoData\s*=.*receiveData|setSrcAddr\(.*RXDATA)/)||ev.code;needle=code.trim();}
  if(name==='fifo'){const actual=defaults(active.course).fifo,chosen=active.options.fifo;code='/* 真实工程：'+(actual?'FIFO开启（4字节缓存）':'FIFO关闭（单字节保持位）')+'；当前演示：'+(chosen?'4格':'1格')+'。对照开关不改源码。 */\n'+(active.k==='ring'?(findLine(/UART0->CTL0=0;/)||'/* empty.c关闭FIFO */'):active.k==='irq'?'/* ti_msp_dl_config.c未启用FIFO；syscfg明确enableFIFO=false */':findLine(/UART0->CTL0=.*UART_CTL0_FEN_ENABLE/)||findLine(/DL_UART_Main_enableFIFO/)||'/* 查本课CTL0.FEN配置 */');needle=active.k==='irq'?'SYSCFG_DL_UART_0_init':active.k==='ring'?'UART0->CTL0=0;':code.split('\n').at(-1).trim();}
  if(name==='serializer'){const receiving=ev.mode==='rx'||active.k==='dma'||(active.k==='ring'&&ev.mode!=='ring-tx');code=receiving?'/* UART接收电路按位采样并拼字节；没有CPU逐位执行的C语句。 */\n/* 完整字符进入RX缓存后，软件才通过RXDATA读取。 */':'/* UART内部发送电路逐位输出；CPU没有逐位执行的C语句。 */\n'+(findLine(/UART0->TXDATA\s*=/)||findLine(/DL_UART_Main_transmitData/)||'/* 触发来自写发送入口 */');needle=receiving?'RXDATA':findLine(/UART0->TXDATA\s*=/)?.trim()||ev.sourceNeedle;}
  if(name==='gpio'||name==='pin'){const receiving=ev.mode==='soft-rx'||active.k==='dma'||ev.mode==='rx';code=active.k.startsWith('soft')?(findLine(receiving?/gpio_input\(GPIOA,BIT\(11\)/:/gpio_output\(GPIOA,BIT\(10\)/)||ev.code):(findLine(receiving?/PINCM\[IOMUX_PINCM22\]/:/PINCM\[IOMUX_PINCM21\]/)||ev.code);needle=code.trim();}
  if(name==='ring'){code=findLine(/ring\[head\]=value/)||ev.code;needle=code.trim();}
  if(name==='dma'){code=(findLine(/DL_DMA_setSrcAddr/)||'/* 固定RXDATA源地址 */')+'\n'+(findLine(/DL_DMA_setDestAddr/)||'')+'\n'+(findLine(/DL_DMA_setTransferSize/)||'');needle='DL_DMA_setSrcAddr';}
  if(name==='buffer'){code=findLine(/volatile uint8_t gRxPacket\[/)||ev.code;needle=code.trim();}
  if(name==='external'){code='/* 外部器件独立执行通用收发逻辑。\n * 本机源码中没有控制对端内部采样的C语句。 */';needle=null;}
  if(['TXFF','TXFE','BUSY','RXFE'].includes(name)){
   const fn={TXFF:'DL_UART_isTXFIFOFull',TXFE:'DL_UART_isTXFIFOEmpty',BUSY:'DL_UART_isBusy',RXFE:'DL_UART_isRXFIFOEmpty'}[name];
   code=`/* 当前STAT.${name}=${({TXFF:ev.txff,TXFE:ev.txfe,BUSY:ev.busy,RXFE:ev.rxfe})[name]}：${text}\n * 下面是官方读取方法，供对照；不表示本课每一步都在执行这次读取。 */\n/* dl_uart.h：${fn} */\nreturn ((uart->STAT & UART_STAT_${name}_MASK) == UART_STAT_${name}_SET);`;needle=null;
  }
  if(name==='DMAEN'||name==='DMASZ'){
   code='/* 官方读取方法对照，不表示本课每步都在调用：'+text+' */\n'+(name==='DMAEN'?'DL_DMA_isChannelEnabled(DMA, DMA_CH0_CHAN_ID);':'DL_DMA_getTransferSize(DMA, DMA_CH0_CHAN_ID);');needle=null;
  }
  active.inspectionNeedle=needle;
  active.inspectionOfficial=['TXFF','TXFE','BUSY','RXFE','DMAEN','DMASZ'].includes(name);
  if($s('#ss-source-link'))$s('#ss-source-link').href='/sdk/ti/driverlib/'+(['DMAEN','DMASZ'].includes(name)?'dl_dma.h':active.k.startsWith('soft')?'dl_gpio.h':'dl_uart.h');
  if($s('#ss-source-link'))$s('#ss-source-link').textContent=['DMAEN','DMASZ'].includes(name)?'DMA DriverLib实现与寄存器依据 ↗':active.k.startsWith('soft')?'GPIO定义与寄存器依据 ↗':'UART DriverLib实现与寄存器依据 ↗';
  const button=$s('.ss-code-header [data-ss="source"]');if(button)button.textContent=active.inspectionOfficial?'查看官方实现 ↗':'定位完整源码 ↗';
  $s('#ss-code').textContent=code;
  $s('#ss-code').classList.add('is-linked');
 }
 function duration(ev) {return ev.duration/active.options.speed;}
 function tick(now) {
  if(!active||!active.playing)return;
  const a=active,dt=a.last?Math.min(100,now-a.last):0;a.last=now;a.fraction+=dt/duration(a.events[a.index]);
  if(a.fraction>=1){
   a.fraction=0;
   if(a.index>=a.events.length-1){a.playing=false;syncControls();paint();persist(true);return;}
   a.index++;persist();paint();
  }
  motion();raf=requestAnimationFrame(tick);
 }
 function pause() {
  if(!active)return;active.playing=false;cancelAnimationFrame(raf);raf=0;active.last=0;syncControls();paint();persist(true);
 }
 function move(delta) {
  if(!active)return;pause();const a=active,unit=a.options.granularity;let n=a.index;
  do{n+=delta;}while(n>0&&n<a.events.length-1&&unit!=='action'&&a.events[n].role!==(unit==='bit'?'bit':'frame'));
  a.index=cap(n,0,a.events.length-1);a.fraction=0;a.hover=null;a.pinned=null;paint();persist();
 }
 async function source() {
  if(!active)return;
  if(active.inspectionOfficial){$s('#ss-source-link')?.click();return;}
  if(active.hover==='external'){if(typeof toast==='function')toast('这是外部器件的通用接收逻辑；本机工程没有对端内部代码。');return;}
  const a=active,ev=a.events[a.index],needle=a.inspectionNeedle??ev.sourceNeedle??'', normalized=s=>s.replace(/\s+/g,'');
  const files=a.project?.files||[];let hit=null;
  for(const f of files){const lines=f.code.split('\n'),line=needle?lines.findIndex(x=>normalized(x).includes(normalized(needle))):-1;if(line>=0){hit={file:f,line};break;}}
  if(!hit){
   const marker=/RXDATA|TXDATA|uart_try_put|uart_get/.exec(ev.code)?.[0];
   if(marker)for(const f of files){const line=f.code.split('\n').findIndex(x=>x.includes(marker));if(line>=0){hit={file:f,line};break;}}
  }
  if(hit&&typeof prepareWorkbench==='function'){
   await prepareWorkbench(a.course,hit.file.key);
   const lines=[...document.querySelectorAll('#reference-code .code-line')];lines.forEach(x=>x.classList.remove('ss-source-highlight'));
   const line=lines[hit.line];if(line){line.classList.add('ss-source-highlight');line.scrollIntoView({block:'center',behavior:typeof state!=='undefined'&&state.profile?.reduceMotion?'instant':'smooth'});}
   if(typeof toast==='function')toast(`已定位 ${hit.file.name} 第${hit.line+1}行。`);
  }else{
   $s('#workbench')?.scrollIntoView({block:'start',behavior:'smooth'});
   if(typeof toast==='function')toast('这一拍由硬件内部执行，没有一条逐位执行的C语句；完整源码里可查看提交或配置操作。');
  }
 }
 document.addEventListener('click',e=>{
  const b=e.target.closest('[data-ss]');if(b&&active){
   const action=b.dataset.ss;
   if(action==='play'){
    if(active.playing)pause();else{if(active.index===active.events.length-1){active.index=0;active.fraction=0;}active.playing=true;active.last=0;syncControls();raf=requestAnimationFrame(tick);}
   }else if(action==='next'||action==='predict'){move(1);if(action==='predict'){const answer=$s('#ss-answer');answer.hidden=false;answer.textContent=active.events[active.index].detail;}}
   else if(action==='prev')move(-1);
   else if(action==='reset'){
    pause();active.options=defaults(active.course);active.events=buildEvents(active.course,active.options,active.project);active.index=0;active.fraction=0;active.hover=null;active.pinned=null;syncControls();paint();persist(true);
   }else if(action==='key'){
    pause();if(active.options.scenario!=='single'){active.options.scenario='single';active.events=buildEvents(active.course,active.options,active.project);}
    active.index=Math.max(0,active.events.findIndex(x=>x.txfe===1&&x.busy===1));active.fraction=0;syncControls();paint();inspect('TXFE');persist(true);
   }else if(action==='source')source().catch(err=>typeof toast==='function'&&toast(err.message));
  }
  const target=e.target.closest('[data-ss-inspect]');if(target&&active){active.pinned=target.dataset.ssInspect;active.hover=active.pinned;inspect(active.hover);}
 });
 document.addEventListener('pointerover',e=>{const t=e.target.closest('[data-ss-inspect]');if(t&&active){active.hover=t.dataset.ssInspect;inspect(active.hover);}});
 document.addEventListener('pointerout',e=>{const t=e.target.closest('[data-ss-inspect]');if(!t||!active||t.contains?.(e.relatedTarget))return;active.hover=active.pinned||null;restoreInspection();});
 document.addEventListener('focusin',e=>{const t=e.target.closest('[data-ss-inspect]');if(t&&active){active.hover=t.dataset.ssInspect;inspect(active.hover);}});
 document.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.matches('[data-ss-inspect]')){e.preventDefault();inspect(e.target.dataset.ssInspect);}});
 document.addEventListener('change',e=>{
  if(!active)return;const id=e.target.id;if(!['ss-speed','ss-granularity','ss-byte','ss-fifo','ss-scenario'].includes(id))return;
  const requestedValue=e.target.value,requestedChecked=e.target.checked;pause();const a=active;
  if(id==='ss-speed')a.options.speed=Number(requestedValue);
  if(id==='ss-granularity')a.options.granularity=requestedValue;
  if(id==='ss-byte'){const n=Number(requestedValue);if(!Number.isInteger(n)||n<0||n>255){e.target.value=hex(a.options.byte);if(typeof toast==='function')toast('请输入0～255或0x00～0xFF。');return;}a.options.byte=n;}
  if(id==='ss-fifo')a.options.fifo=requestedChecked;
  if(id==='ss-scenario')a.options.scenario=requestedValue;
  if(['ss-byte','ss-fifo','ss-scenario'].includes(id)){a.index=0;a.fraction=0;}
  a.events=buildEvents(a.course,a.options,a.project);a.index=Math.min(a.index,a.events.length-1);syncControls();paint();persist(true);
 });
 document.addEventListener('input',e=>{if(e.target.id==='ss-timeline'&&active){const requestedPosition=e.target.value;pause();const v=cap(requestedPosition,0,active.events.length-1);active.index=Math.floor(v);active.fraction=v-Math.floor(v);paint();persist();}});
 document.addEventListener('visibilitychange',()=>{if(document.hidden&&active)pause();});
 window.addEventListener('pagehide',()=>{if(active){active.playing=false;persist(true);}});
 return {configExplanation,serialShift,waveGeometry,configFacts,configSummary,supports,render,mount,stop,snapshot,buildEvents,kind,dmaFacts,ringFacts,stateReasons,layoutFor,transferRoute,routePosition,flush:()=>persist(true),isDirty:()=>animationDirty};
})();
