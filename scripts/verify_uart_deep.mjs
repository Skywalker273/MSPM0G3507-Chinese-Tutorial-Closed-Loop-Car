/* UART semantic/temporal checks against bundled project sources. Pure model; no board, browser, or learning-data writes. */
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const read=async file=>JSON.parse(await fs.readFile(path.join(root,file),'utf8'));
const course=await read('web/content/course.json'),practice=await read('web/content/practice.json');
const context=vm.createContext({console,document:{addEventListener(){}},setTimeout,clearTimeout,URL,performance:{now:()=>0}});
context.window=context;context.addEventListener=()=>{};
vm.runInContext(await fs.readFile(path.join(root,'web/signal-engine.js'),'utf8'),context);
const engine=context.SignalEngine,uart=course.filter(c=>engine.supports(c)),B=1e6/9600,plain=v=>JSON.parse(JSON.stringify(v));
const near=(a,b,message)=>assert(Math.abs(a-b)<1e-6,message||String(a)+' != '+b);
const tests=[],coverage=[];let sceneRuns=0,eventChecks=0;
async function check(name,fn){try{await fn();tests.push({name,pass:true});console.log('✓ '+name);}catch(e){tests.push({name,pass:false,error:e.stack});console.log('✗ '+name+': '+e.message);}}
const projectFor=c=>practice.projects[c.practice],eventsFor=(c,o={})=>engine.buildEvents(c,o,projectFor(c));
const source=c=>projectFor(c).files.filter(f=>f.name.startsWith(c.practice+'/')).map(f=>f.code).join('\n');
const selectors={uart:['single','two','full','rx','framing','overrun'],app:['app-echo','app-query-up','app-query-down'],irq:['single'],ring:['single','overrun','ring-full'],'soft-tx':['single'],'soft-rx':['single','framing'],dma:['single']};
await check('7课真实配置：GPIO104/52us、必学两课32MHz16×，FIFO默认独立核对',()=>{
 assert.equal(uart.length,7);
 for(const c of uart){
  const f=engine.configFacts(c,projectFor(c)),k=engine.kind(c);
  assert(f.verified,c.id+' config source not found');
  if(k.startsWith('soft')){assert(f.software);assert.equal(f.bitDelay,104);assert.match(source(c),/delay_us\(104\)/);if(k==='soft-rx')assert.match(source(c),/delay_us\(52\)/);}
  else{assert.equal(f.baud,9600);assert.equal(f.format,'8N1');assert.equal(f.clock,32000000);assert.equal(f.oversampling,16);assert.equal(f.ibrd,208);assert.equal(f.fbrd,21);assert.equal(f.actualFifo,!['irq','ring'].includes(k));}
  coverage.push({id:c.id,project:c.practice,kind:k,facts:plain(f),scenarios:selectors[k],boundary:k==='app'?'实机轮询回显与S2状态查询；按键电平必须在真实板上核对':k==='ring'?'完整展开一项回发；积压项明确留给下一轮':k==='dma'?'按完整帧展示RX；DMA延迟省略；未声称自动比较数组':k.startsWith('soft')?'软件延时与指令耗时需实测；非连续无间隔接收器':'u02默认每500ms发U；接收和队列满为教学推演'});
 }
});
await check('所有可见情景、五种关键数据、FIFO开关：每个字节路径端点、时序、满空值及波形一致',()=>{
 for(const c of uart){
  const k=engine.kind(c),fifos=['uart','irq','ring'].includes(k)?[false,true]:[k==='dma'||k==='app'],bytes=k==='dma'?[85]:[0,1,85,128,255];
  for(const scenario of selectors[k])for(const fifo of fifos)for(const byte of bytes){
   const o={scenario,fifo,byte},events=eventsFor(c,o),capacity=fifo?4:1;assert(events.length>0);
   let lastTime=0;
   for(const [i,e]of events.entries()){
    assert(e.time+1e-6>=lastTime,c.id+'/'+scenario+'/'+i+' time reversal');lastTime=e.time;
    assert.equal(e.txfe,Number(e.fifo.length===0));assert.equal(e.txff,Number(e.fifo.length>=capacity));assert.equal(e.rxfe,Number(e.rx.length===0));
    assert(e.fifo.length<=capacity);assert(e.rx.length<=capacity);
    if(!k.startsWith('soft'))assert.equal(e.busy,Number(e.txActive||e.rxActive),c.id+'/'+scenario+' BUSY must match activity');
    if(e.transfer){const nodes=engine.layoutFor(c,o,e).nodes;for(const id of e.transfer.route)assert(nodes[id],c.id+'/'+scenario+' unknown node '+id);for(const fraction of [0,.25,.5,.75,1])assert(engine.routePosition(c,o,e,fraction).every(Number.isFinite));}
    if(k.startsWith('soft'))assert(!e.transfer?.route.some(n=>['txWrite','txBuffer','rxRead','rxBuffer'].includes(n)));
    if(e.transfer?.type==='byte'&&e.transfer.route.includes('rxBuffer')&&e.transfer.route.at(-1)==='cpu')assert.equal(e.rx.length,events[i-1].rx.length-1);
    if(e.transfer?.type==='status')assert.equal(e.transfer.route.at(-1),'cpu');
    eventChecks++;
   }
   const frames=events.at(-1).frames;for(const frame of frames){near(frame.end-frame.start,10*B);assert.equal(frame.byte&255,frame.byte);}
   const g=engine.waveGeometry(events.at(-1));assert(g.x(0)<g.x(g.total));assert(g.directions.every(d=>['rx','tx'].includes(d)));
   sceneRuns++;
  }
 }
});
await check('硬件发送：0x55低位先发、完整停止位、队列空仍忙、连续帧以及拒绝写入各自准确',()=>{
 const c=uart.find(c=>c.id==='u02');
 for(const fifo of [false,true]){
  const e=eventsFor(c,{byte:85,fifo}),bits=e.filter(e=>e.role==='bit'&&e.bit>=0&&e.bit<8);
  assert.deepEqual(plain(bits.map(e=>e.tx)),[1,0,1,0,1,0,1,0]);
  assert(e.some(e=>e.txfe===1&&e.busy===1&&e.serial===85));assert.equal(e.at(-1).busy,0);
  const stop=e.find(e=>e.role==='bit'&&e.bit===8);near(stop.time,9*B);assert.equal(stop.busy,1);near(e.at(-1).time,10*B);
  const two=eventsFor(c,{scenario:'two',fifo}),write2=two.find(e=>e.transfer?.type==='byte'&&e.value===65&&e.transfer.route.includes('txWrite'));
  near(write2.time,2.5*B);assert.equal(write2.busy,1);assert.equal(write2.fifo[0],65);assert.equal(two.at(-1).frames.length,2);
  const d1=two.find(e=>e.role==='bit'&&e.bit===1);near(engine.serialShift(d1),1);near(engine.serialShift(write2),1.5);
  const full=eventsFor(c,{scenario:'full',fifo});assert.equal(full.at(-1).txff,1);assert.equal(full.at(-1).transfer,null);assert.equal(full.at(-1).fifo.length,fifo?4:1);
 }
});
await check('硬件接收：只在采样后确认数据位，停止位开始时不能提前判错误；RXDATA只消费一次',()=>{
 const c=uart.find(c=>c.id==='u02');
 for(const scenario of ['rx','framing']){
  const e=eventsFor(c,{byte:128,scenario}),samples=e.filter(e=>e.label.startsWith('接收采样'));
  assert.equal(samples.length,8);samples.forEach((sample,i)=>{near(sample.time,(i+1.5)*B);assert.equal(sample.receivedBits,i+1);assert.equal(sample.serial,128&((1<<(i+1))-1));});
  const stop=e.find(e=>e.bit===8&&e.role==='bit');near(stop.time,9*B);assert.equal(stop.error,'无');
  const check=e.find(e=>e.label==='UART采样检查停止位');near(check.time,9.5*B);assert.equal(check.error,scenario==='framing'?'FRMERR':'无');
  const reads=e.filter(e=>e.transfer?.type==='byte'&&e.transfer.route.includes('rxRead'));assert.equal(reads.length,1);assert.equal(reads[0].variable,128);assert.equal(reads[0].rxfe,1);
 }
});
await check('f08轮询应用：普通字节真实回显，问号读取板载S2与查询次数',()=>{
 const c=uart.find(c=>c.id==='f08'),echo=eventsFor(c,{byte:65,scenario:'app-echo'}),read=echo.find(e=>e.transfer?.route.includes('rxRead'));
 assert(read);assert.equal(read.rx.length,0);assert(echo.some(e=>e.code.includes('uart_get(&received)')));
 const write=echo.find(e=>e.transfer?.route.includes('txWrite'));assert.equal(write.value,65);
 const tx=echo.filter(e=>e.mode==='tx'&&e.role==='bit');assert.equal(tx.length,10);assert.deepEqual(plain(tx.filter(e=>e.bit>=0&&e.bit<8).map(e=>e.tx)),[1,0,0,0,0,0,1,0]);
 assert.equal(echo.at(-1).busy,0);assert.deepEqual(plain(echo.at(-1).frames.map(f=>f.direction)),['rx','tx']);near(echo.at(-1).time,20*B);
 const up=eventsFor(c,{scenario:'app-query-up'}),down=eventsFor(c,{scenario:'app-query-down'});
 assert(up.some(e=>e.buttonPressed===false));assert(down.some(e=>e.buttonPressed===true));assert(up.some(e=>e.detail.includes('KEY=UP')));assert(down.some(e=>e.detail.includes('KEY=DOWN')));
 assert(!JSON.stringify(echo).includes('NVIC_EnableIRQ'));assert.match(source(c),/button_pressed\(\)/);assert.match(engine.configSummary(c,projectFor(c)),/16×过采样/);
});
await check('u03软件ring：ISR先排空硬件RX并清事件，main只在提交成功后推进tail；满时丢新',()=>{
 const c=uart.find(c=>c.id==='u03');
 for(const fifo of [false,true]){
  const e=eventsFor(c,{scenario:'overrun',fifo}),mainIndex=e.findIndex(e=>e.mode==='ring-tx'),entry=e[mainIndex];
  assert.equal(entry.rx.length,0);assert.equal(entry.head,fifo?4:1);assert.equal(entry.tail,0);
  assert(e.slice(0,mainIndex).some(e=>e.code.includes('ICLR')));
  const write=e.find(e=>e.transfer?.route[0]==='cpuMain');assert.equal(write.tail,1);assert.equal(write.value,85);assert.equal(e.at(-1).busy,0);
  const full=eventsFor(c,{scenario:'ring-full',fifo});assert(full.some(e=>e.head===63&&e.tail===0&&e.dropped===1));assert.equal(full.at(-1).frames.find(f=>f.direction==='tx').byte,0x30);assert.equal(full.at(-1).tail,1);assert.equal(full.at(-1).dropped,1);
 }
});
await check('GPIO发送与接收：value写位后才右移；成功回显与失败计数分开，绝不经过UART寄存器',()=>{
 const tx=uart.find(c=>c.id==='u01'),rx=uart.find(c=>c.id==='u04'),e=eventsFor(tx,{byte:128});
 const shifts=e.filter(e=>e.code==='value >>= 1;');assert.equal(shifts.length,8);shifts.forEach((v,i)=>assert.equal(v.serial,128>>(i+1)));
 const good=eventsFor(rx,{byte:128}),bad=eventsFor(rx,{byte:128,scenario:'framing'});
 assert.equal(good.at(-1).goodFrames,1);assert.equal(good.at(-1).frameErrors,0);assert.equal(good.at(-1).frames.length,2);
 assert.equal(good.at(-1).frames[1].byte,128);near(good.at(-1).frames[1].start,9.5*B);assert.equal(good.filter(e=>e.mode==='soft-tx'&&e.role==='bit').length,10);
 assert.equal(bad.at(-1).frameErrors,1);assert.equal(bad.at(-1).goodFrames,0);assert.equal(bad.at(-1).frames.length,1);assert(!bad.some(e=>e.mode==='soft-tx'));
 for(const item of good)for(const id of item.transfer?.route||[])assert(!['txWrite','txBuffer','rxRead','rxBuffer'].includes(id));
});
await check('u02/c01默认情景只发送U，不把上一版轮询回显误作当前源码',()=>{
 for(const c of uart.filter(c=>engine.kind(c)==='uart')){
  const e=eventsFor(c),code=source(c);
  assert.match(code,/UART0_BasicSend\(0x55U\)/);assert.doesNotMatch(code,/rx_count|uart_get\(/);
  assert(e.some(x=>x.transfer?.route.includes('txWrite')));assert(!e.some(x=>x.transfer?.route.includes('rxRead')));
  assert.equal(e.at(-1).frames.length,1);near(e.at(-1).time,10*B);
 }
});
await check('c02真实DMA：4次UART请求与4次字节读/写分开；固定RXDATA源、数组逐格递增、完成后才通知main',()=>{
 const c=uart.find(c=>c.id==='c02'),e=eventsFor(c),code=source(c),read=e.filter(e=>e.transfer?.type==='byte'&&e.transfer.route[0]==='rxBuffer'&&e.transfer.route.at(-1)==='dma'),write=e.filter(e=>e.transfer?.type==='byte'&&e.transfer.route[0]==='dma'&&e.transfer.route.at(-1)==='buffer');
 assert.match(code,/DL_DMA_WIDTH_BYTE/);assert.match(code,/DL_DMA_ADDR_UNCHANGED/);assert.match(code,/DL_DMA_ADDR_INCREMENT/);assert.match(code,/DL_UART_RX_FIFO_LEVEL_ONE_ENTRY/);
 assert.equal(read.length,4);assert.equal(write.length,4);assert.equal(e.filter(e=>e.transfer?.type==='notification'&&e.transfer.label==='DMA请求').length,4);
 write.forEach((item,i)=>{assert.equal(item.destIndex,i+1);assert.equal(item.remaining,3-i);assert.equal(item.dma[i],[77,83,80,33][i]);assert.equal(read[i].rx.length,0);});
 assert(e.filter(e=>e.code.includes('DL_DMA_set')).every(e=>e.transfer===null));assert(e.every(e=>!e.transfer?.route.includes('txWrite')));
 assert.deepEqual(plain(e.at(-1).dma),[77,83,80,33]);assert.equal(e.at(-1).remaining,0);assert.equal(e.at(-1).gCheckUART,true);assert.equal(e.at(-1).dmaEnabled,false);
 const done=e.findIndex(e=>e.code.includes('case DL_UART_MAIN_IIDX_DMA_DONE_RX')),lastWrite=e.lastIndexOf(write.at(-1));assert(done>lastWrite);assert(e.at(-1).code.includes('DL_GPIO_clearPins'));assert.match(e.at(-1).detail,/没有自动比较数据/);
 assert.equal(e.at(-1).frames.length,4);assert(e.at(-1).frames.every(f=>f.direction==='rx'));
});
const report={at:new Date().toISOString(),environment:'pure deterministic model; no browser/board/production learning-data write',sceneRuns,eventChecks,passed:tests.filter(t=>t.pass).length,total:tests.length,coverage,tests,evidence:['本地TI TRM p528单次传输DMASZ到0自动清DMAEN','本地TI SLAU846E TRM pp1244–1249 UART架构/采样/分频','本地TI TRM pp1304–1306 STAT与阈值逐字段定义','固件依赖/SDK/source/ti/driverlib/dl_uart.h, dl_dma.h','手敲工程各课main/config及公共board.c'],sourceNotes:['本地SLAU846E p1250表24-3中，RXFE/RXFF/TXFE/TXFF的FEN说明与各行首句、p1304–1305字段定义及SDK getter存在不一致；采用后者与SDK实现交叉确认的空/满含义，未把该差异当作已发布芯片勘误。已只读渲染原页核对文字。'],limits:['位时间为9600标称示意；未声称实测IRQ/指令/DMA延迟','中断/软件队列完整展开一项回发；其余积压项明确留给下一轮','故障场景只解释现象；简化固件未实现所有错误恢复','UART DMA原程序仅亮灯提示完成，没有自动比较数组']};
await fs.writeFile(path.join(root,'验证/UART逐课深度核验.json'),JSON.stringify(report,null,2));
console.log('UART深查 '+report.passed+'/'+report.total+'，'+sceneRuns+'场景，'+eventChecks+'事件');
if(report.passed!==report.total)process.exitCode=1;
