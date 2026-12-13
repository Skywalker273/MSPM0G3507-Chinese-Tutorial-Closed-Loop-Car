/* Pure rendering/model verification. No browser, network, or production learning data. */
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const protectedRecordHash=crypto.createHash('sha256').update(await fs.readFile(path.join(root,'数据/学习记录.json'))).digest('hex');
const read=async p=>JSON.parse(await fs.readFile(path.join(root,p),'utf8'));
const data={course:await read('web/content/course.json'),pins:await read('web/content/pins.json'),sources:await read('web/content/sources.json'),issues:await read('web/content/errata.json'),terms:await read('web/content/glossary.json'),examples:await read('web/content/examples.json'),images:await read('web/content/official-images.json'),practice:await read('web/content/practice.json'),teaching:await read('web/content/teaching.json')};
const elements=new Map(), listeners=new Map();
function element(key){if(!elements.has(key))elements.set(key,{innerHTML:'',textContent:'',value:'',dataset:{},style:{},classList:{add(){},remove(){},toggle(){}},addEventListener(){},setAttribute(){},getAttribute(){return null;},querySelector:s=>element(key+' '+s),querySelectorAll:()=>[],scrollIntoView(){},focus(){},close(){},showModal(){}});return elements.get(key);}
const absent=new Set(['#reference-code','#model-canvas','#signal-canvas','#signal-engine','#se-canvas','#se-stage']);
const document={querySelector:s=>absent.has(s)?null:element(s),querySelectorAll:()=>[],body:element('body'),hidden:false,addEventListener(name,fn){if(!listeners.has(name))listeners.set(name,[]);listeners.get(name).push(fn);},removeEventListener(name,fn){if(listeners.has(name))listeners.set(name,listeners.get(name).filter(x=>x!==fn));}};
const location={hash:'#home',href:'http://test.invalid/#home'};
const context=vm.createContext({console,document,location,structuredClone,URL,Blob,Date,Math,JSON,Set,Map,Promise,Number,String,Boolean,Object,Array,RegExp,performance:{now:()=>0},requestAnimationFrame:()=>1,cancelAnimationFrame(){},setTimeout:()=>1,clearTimeout(){},setInterval:()=>1,clearInterval(){},matchMedia:()=>({matches:false,addEventListener(){}}),navigator:{clipboard:{writeText:async()=>{}}},localStorage:{getItem:()=>null,setItem(){}},__data:data});
context.window=context;context.globalThis=context;context.addEventListener=()=>{};context.scrollTo=()=>{};
const script=await fs.readFile(path.join(root,'web/app.js'),'utf8');
const boot=script.lastIndexOf('(async()=>{try{const data=');assert(boot>0,'app bootstrap marker');
vm.runInContext(await fs.readFile(path.join(root,'web/signal-engine.js'),'utf8'),context);
vm.runInContext(await fs.readFile(path.join(root,'web/peripheral-scenes.js'),'utf8'),context);
vm.runInContext(await fs.readFile(path.join(root,'web/practice.js'),'utf8'),context);
vm.runInContext(script.slice(0,boot),context);
vm.runInContext(`state={schema:1,revision:0,updatedAt:null,profile:{board:'unconfirmed',reduceMotion:false},current:{lesson:'f01',step:0},nodes:{},pins:{},review:{},activity:[]}; token='test'; course=__data.course;pins=__data.pins;sources=__data.sources;issues=__data.issues;terms=__data.terms;exampleMeta=__data.examples;officialImages=__data.images;practiceData=__data.practice; teachingData=__data.teaching; api=async(p,o)=>{if(p==='/api/state'){const n=JSON.parse(o.body).state;n.revision++;return {state:n};}if(p==='/api/backups')return [];if(p.startsWith('/api/draft'))return {draft:{revision:0,text:null,updatedAt:null}};return {};};`,context);
const results=[];
async function check(name,fn){try{await fn();results.push({name,pass:true});console.log('✓ '+name);}catch(e){results.push({name,pass:false,error:e.stack});console.log('✗ '+name+': '+e.message);}}
async function emit(name,properties={}){const target={dataset:{},id:'',matches(){return false;},closest(selector){if(selector==='[data-ss]'&&this.dataset.ss)return this;if(selector==='[data-ss-inspect]'&&this.dataset.ssInspect)return this;if(selector==='[data-pr]'&&this.dataset.pr)return this;return null;},...properties};for(const fn of listeners.get(name)||[])await fn({target,preventDefault(){}});}
await check('69课原有标识保持，新增car17，56工程完整',async()=>{const old=await read('备份/第三版改造前-20261026-195258/web/content/course.json');const identity=list=>list.map(c=>[c.id,c.practice,c.steps.map(s=>s.key)]).sort((a,b)=>a[0].localeCompare(b[0]));assert.deepEqual(identity(data.course.filter(c=>c.id!=='car17')),identity(old));assert.equal(data.course.length,70);assert.equal(data.course.filter(c=>c.id==='car17').length,1);assert.equal(Object.keys(data.practice.projects).length,56);for(const id of ['u02','f08','c01','i01','i02','c03','c04','s01','c05','c06'])assert.equal(data.course.find(c=>c.id===id).revision,3,id);});
await check('七节实物课的网页源码、模块文件和软硬件模式与磁盘工程一致',async()=>{for(const [id,driver,device] of [['i01','soft_i2c',null],['i02','soft_i2c','mpu6050'],['c03','hard_i2c','mpu6050'],['c04','hard_i2c','mpu6050'],['s01','soft_spi','w25q64'],['c05','hard_spi','w25q64'],['c06','hard_spi','w25q64']]){const c=data.course.find(x=>x.id===id),p=data.practice.projects[c.practice],folder=path.join(root,'手敲工程',c.practice);assert.equal(c.sourceCode,(await fs.readFile(path.join(folder,'empty.c'),'utf8')).replace(/\r\n/g,'\n'),id+'/empty.c');for(const name of [driver+'.c',driver+'.h',...(device?[device+'.c',device+'.h']:[])])assert(p.files.some(f=>f.name.endsWith('/'+name)),id+'/'+name);const prose=c.steps.map(s=>s.body).join('\n');assert(!/0x48|写55|读回A5|自环短接PB7/.test(prose),id);if(id[0]==='i')assert(c.pinPlan.filter(x=>['PB2','PB3'].includes(x.pin)).every(x=>x.mode.includes('GPIO模拟开漏')&&x.mode.includes('I2C1外设关闭')),id);if(id[0]==='c'&&Number(id.slice(1))<=4)assert(c.pinPlan.filter(x=>['PB2','PB3'].includes(x.pin)).every(x=>x.mode.includes('I2C1硬件开漏')),id);if(id==='s01')assert(c.pinPlan.filter(x=>['PB7','PB8','PB9'].includes(x.pin)).every(x=>x.mode.includes('软件SPI GPIO')&&x.mode.includes('SPI1外设关闭')),id);if(id==='c05'||id==='c06')assert(c.pinPlan.filter(x=>['PB7','PB8','PB9'].includes(x.pin)).every(x=>x.mode.includes('SPI1硬件')),id);}});
await check('七项导航且没有重复入口',()=>{vm.runInContext('shell()',context);const html=element('#app').innerHTML;const nav=html.match(/<nav>([\s\S]*?)<\/nav>/)[1];assert.equal((nav.match(/data-nav=/g)||[]).length,7);for(const label of ['学习首页','学习路线','引脚与限制','原理演示','我的记录','资料与术语','设备与设置'])assert(nav.includes(label),label);});
await check('549个旧步骤均保留六段顺序、单一笔记入口及定位键',()=>{for(const c of data.course)for(let i=0;i<c.steps.length;i++){context.__id=c.id;context.__step=i;vm.runInContext('renderLesson(course.find(c=>c.id===__id),__step)',context);const html=element('#main').innerHTML;assert.deepEqual([...html.matchAll(/data-section="([a-z]+)"/g)].map(m=>m[1]),['equipment','wiring','limits','principle','practice','records'],c.id);assert.equal((html.match(/id="lesson-note"/g)||[]).length,1,c.id);assert(html.includes('data-step-key="'+c.steps[i].key+'"'),c.id);assert(html.includes('lesson-verification'),c.id);}});
await check('所有课的结构化器材、前置与章节映射可用',()=>{const ids=new Set(data.course.map(c=>c.id));for(const c of data.course){assert(c.teaching,c.id);assert(c.teaching.equipment.length,c.id);for(const item of c.teaching.equipment){assert(item.name);assert(item.quantity);assert(item.purpose);}for(const p of c.teaching.prerequisites||[])assert(ids.has(typeof p==='string'?p:p.id),c.id+' prerequisite');}});
await check('课内接线图与引脚表来自同一配置且文件存在',async()=>{for(const c of data.course){if(!c.pinPlan?.length)continue;assert(c.teaching.wiringDiagram,c.id);const svg=await fs.readFile(path.join(root,'web',c.teaching.wiringDiagram.slice(1)),'utf8');for(const p of c.pinPlan)assert(svg.includes(p.pin),c.id+'/'+p.pin);assert(svg.includes('教学'));}});
await check('资料统一入口、术语和官方资料可搜索',()=>{vm.runInContext('sourceView()',context);const html=element('#main').innerHTML+element('#resource-results').innerHTML;assert(html.includes('术语'));assert(html.includes('勘误'));assert(html.includes('PDF'));});
await check('旧 practice/car/glossary/trouble 路由可解析',async()=>{for(const [hash,expected] of [['#practice','main-path'],['#car','car-project'],['#glossary','resource-results'],['#trouble','main-path']]){vm.runInContext('currentLesson=null',context);location.hash=hash;element('#main').innerHTML='';await vm.runInContext('renderRoute()',context);assert(element('#main').innerHTML.includes(expected),hash+' did not render '+expected);}});
await check('路线与下一课共用定义，UART先底层后应用，70课各出现一次',()=>{const ids=Array.from(vm.runInContext('learningOrder().map(c=>c.id)',context));assert.equal(ids.length,70);assert.equal(new Set(ids).size,70);assert.deepEqual(ids,[...data.teaching.main,...data.teaching.car,...data.teaching.branches.flatMap(b=>b.lessons)]);const idx=data.teaching.main.indexOf('u02');assert(idx>=0);assert.equal(data.teaching.main[idx+1],'f08');assert(!['u01','u04','u03','c01','c02'].some(id=>data.teaching.main.includes(id)));vm.runInContext('roadmap()',context);const rows=[...element('#main').innerHTML.matchAll(/class="lesson-row" href="#lesson\/([^/]+)\//g)].map(m=>m[1]);assert.deepEqual(rows,ids);});
const uart=data.course.find(c=>c.id==='u02'),projectFor=c=>data.practice.projects[c.practice],events=(c,o={})=>context.SignalEngine.buildEvents(c,{byte:85,fifo:true,scenario:'single',...o},projectFor(c));
await check('UART两课源码与动画对应真实发送、回显和S2查询',async()=>{const app=data.course.find(c=>c.id==='f08');assert.equal(uart.practice,'uart_register');assert.equal(app.practice,'uart_echo');for(const c of [uart,app]){const main=await fs.readFile(path.join(root,'手敲工程',c.practice,'empty.c'),'utf8');assert.equal(c.sourceCode,main.replace(/\r\n/g,'\n'));}assert(uart.sourceCode.includes('UART0_BasicSend(0x55U)'));assert(!uart.sourceCode.includes('uart_get('));assert(app.sourceCode.includes('if (uart_get(&received)) handle_byte(received)'));assert(app.sourceCode.includes('button_pressed()'));assert(!app.sourceCode.includes('IRQHandler'));const echo=events(app,{byte:65,scenario:'app-echo'}),query=events(app,{scenario:'app-query-down'});assert(echo.some(e=>e.code.includes('uart_get(&received)')));assert(echo.some(e=>e.code.includes('uart_put((uint8_t)ch)')));assert(query.some(e=>e.buttonPressed===true));assert(query.some(e=>e.detail.includes('KEY=DOWN')));assert(!JSON.stringify(echo).includes('NVIC_EnableIRQ'));});
await check('UART 0x55低位先发且包含FIFO空仍忙状态和完整停止位',()=>{const ev=events(uart);assert(ev.some(e=>e.txfe===1&&e.busy===1&&e.fifo.length===0&&e.serial===85));const bits=ev.filter(e=>/^D\d/.test(e.label));assert.deepEqual(Array.from(bits,e=>e.tx),[1,0,1,0,1,0,1,0]);const stop=ev.find(e=>e.label.includes('停止位'));assert.equal(stop.busy,1);const done=ev.find(e=>e.eot);assert.equal(done.busy,0);assert(Math.abs(done.time-10e6/9600)<0.0001);assert(!ev.some(e=>/TXDATA.*>>/.test(e.code)));});
await check('UART CPU提交与串行位时间区分、双字节在首帧中排队',()=>{const ev=events(uart,{scenario:'two'});const submitted=ev.find(e=>e.label.includes('CPU提交下一字节'));assert(submitted);assert(submitted.time<10e6/9600);assert.equal(submitted.role,'action');assert(ev.filter(e=>e.label.includes('起始位，TX拉低')).length===2);assert.equal(ev.find(e=>e.eot).time,20e6/9600);});
await check('FIFO开关容量4/1且满后失败分支不写TXDATA',()=>{for(const fifo of [true,false]){const ev=events(uart,{fifo,scenario:'full'}),last=ev.at(-1);assert.equal(last.queueCapacity,fifo?4:1);assert.equal(last.txff,1);assert.equal(last.fifo.length,fifo?4:1);assert(last.code.includes('return false'));assert(!last.code.includes('TXDATA ='));assert.equal(last.token,null);}});
await check('接收未读、RXDATA消费、停止位错误与积压溢出分别出现',()=>{const rx=events(uart,{scenario:'rx'});const unread=rx.find(e=>e.rx.length&&e.busy===0);assert.equal(unread.rxfe,0);assert.equal(rx.at(-1).rxfe,1);assert.equal(rx.at(-1).variable,85);assert(events(uart,{scenario:'framing'}).some(e=>e.error==='FRMERR'));assert(events(uart,{scenario:'overrun'}).some(e=>e.error==='OVRERR'));});
await check('UART DMA严格使用真实4字节、固定RXDATA和UART完成事件',()=>{const c=data.course.find(c=>c.id==='c02'),ev=events(c);assert.equal(context.SignalEngine.dmaFacts(projectFor(c)).length,4);assert.equal(ev.at(-1).remaining,0);assert.deepEqual(Array.from(ev.at(-1).dma),[77,83,80,33]);assert(ev.some(e=>e.code.includes('&UART_0_INST->RXDATA')));assert(ev.some(e=>e.code.includes('DMA_DONE_RX')));assert.equal(ev.at(-1).dmaEnabled,false);assert.equal(ev.at(-1).gCheckUART,true);assert(!JSON.stringify(ev).includes('Flash源'));});
await check('软件收发与硬件串口使用不同执行者和代码路径',()=>{const tx=events(data.course.find(c=>c.practice==='uart_bitbang')),rx=events(data.course.find(c=>c.practice==='uart_bitbang_echo'));assert(tx.filter(e=>e.role==='bit').every(e=>e.owner==='CPU'));assert(rx.some(e=>e.time===.5e6/9600));assert(rx.some(e=>e.time===1.5e6/9600));assert(rx.some(e=>e.code.includes('DIN31_0')));});
await check('软件ring容量与实际C宏一致，硬件RX缓冲独立',()=>{const c=data.course.find(c=>c.practice==='uart_irq_ring'),main=projectFor(c).files.find(f=>f.code.includes('#define CAPACITY')),capacity=Number(/#define CAPACITY\s+(\d+)/.exec(main.code)[1]),ev=events(c,{scenario:'ring-full'});assert.equal(ev[0].ring.length,capacity);assert(ev.some(e=>e.head===capacity-1&&e.dropped===1));assert(events(c).some(e=>e.rxfe===1&&e.head!==e.tail));});
await check('动画操作保存参数与暂停位置，恢复不自动播放或验收',async()=>{context.__lesson=uart;vm.runInContext('currentLesson=__lesson; SignalEngine.mount(__lesson)',context);await emit('click',{dataset:{ss:'next'}});await emit('click',{dataset:{ss:'next'}});await context.SignalEngine.flush();const before=context.SignalEngine.snapshot();assert(before.index>0);assert.equal(before.paused,true);context.SignalEngine.stop();await vm.runInContext('saveChain',context);context.SignalEngine.mount(uart);const after=context.SignalEngine.snapshot();assert.equal(after.index,before.index);assert.equal(after.paused,true);const n=vm.runInContext('node("u02")',context);assert(!n.verification?.hardware);context.SignalEngine.stop();await vm.runInContext('saveChain',context);});
await check('同步重绘UART不丢失尚未落盘的游标',async()=>{context.SignalEngine.mount(uart);await emit('click',{dataset:{ss:'next'}});const before=context.SignalEngine.snapshot();context.SignalEngine.stop();context.SignalEngine.mount(uart);assert.equal(context.SignalEngine.snapshot().index,before.index);context.SignalEngine.stop();await vm.runInContext('saveChain',context);});
await check('DAC、比较器、OPA、时钟、Flash与RTOS具备各自源码事件',()=>{for(const id of ['a04','a05','a06','d02','d05','r01','r02','r03']){const c=data.course.find(c=>c.id===id),ev=context.PeripheralScenes.events(c,projectFor(c));assert(ev.length>=5,id);assert(ev.every(e=>e.code&&e.detail&&e.flow&&e.flow.labels.length>=4&&e.flow.labels[e.flow.from]&&e.flow.labels[e.flow.to]),id);assert.equal(c.teaching.animation.family,context.PeripheralScenes.family(c));}const r=context.PeripheralScenes.events(data.course.find(c=>c.id==='r01'));assert(r.some(e=>e.code.includes('vTaskDelayUntil')));assert(r.some(e=>e.signals.队列有项===1));const opa=context.PeripheralScenes.events(data.course.find(c=>c.id==='a06'),projectFor(data.course.find(c=>c.id==='a06')));assert(opa.some(e=>e.detail.includes('OPEN')));assert(opa.some(e=>e.flow.from===2&&e.flow.to===3&&e.flow.kind==='signal'&&e.detail.includes('输出节点')));});
await check('旧完成状态、笔记和附件不会因新版布局重置',()=>{vm.runInContext(`state.nodes.f01={status:'done',contentRevision:course.find(c=>c.id==='f01').revision,note:'保留的实测笔记',checks:['f01-s01'],criteria:[0],attachments:[{url:'/attachments/example.txt',original:'日志'}]};`,context);const before=vm.runInContext('JSON.stringify(state.nodes.f01)',context);vm.runInContext('renderLesson(course.find(c=>c.id==="f01"),0)',context);assert.equal(vm.runInContext('JSON.stringify(state.nodes.f01)',context),before);assert(!element('#main').innerHTML.includes('建议复核：'));assert.equal(vm.runInContext('isDone(course.find(c=>c.id==="f01"))',context),true);});
await check('本轮验证不改动正式学习档案',async()=>{const bytes=await fs.readFile(path.join(root,'数据/学习记录.json'));assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),protectedRecordHash);});
await check('CAN内部回环与外部仲裁展示不同数据路径',()=>{absent.delete('#model-canvas');vm.runInContext('currentLesson=course.find(c=>c.id==="c07");startLessonAnimation(currentLesson)',context);const ev=vm.runInContext('modelEvents()',context);assert(ev.some(e=>e.label==='MCAN内部回环'));assert(!ev.some(e=>e.label.includes('ID第')));assert(vm.runInContext('legacyFlow().labels.join(" ")',context).includes('内部回环'));vm.runInContext('currentLesson=course.find(c=>c.id==="c08");startLessonAnimation(currentLesson)',context);assert(vm.runInContext('modelEvents().some(e=>e.label.includes("ID第"))',context));});
await check('I²C两端拉低与线电平一致，硬件课不伪装成CPU逐位写GPIO',()=>{for(const id of ['i01','i02','c03','c04']){context.__id=id;vm.runInContext('currentLesson=course.find(c=>c.id===__id);startLessonAnimation(currentLesson);model.byte=__id==="c03"?1:__id==="c04"?0:85;model.ack=true',context);const ev=vm.runInContext('modelEvents()',context);assert(ev.length>20,id);for(const e of ev){if(e.signals.SDA===null){assert.equal(e.signals.SCL,null,id+e.label);continue;}assert.equal(typeof e.signals.控制机拉低SDA,'number',id+e.label);assert.equal(typeof e.signals.目标机拉低SDA,'number',id+e.label);assert.equal(e.signals.SDA,e.signals.控制机拉低SDA||e.signals.目标机拉低SDA?0:1,id+e.label);}if(id.startsWith('c')){assert(ev.some(e=>e.code.includes('DL_I2C_startControllerTransfer')));assert(!ev.some(e=>/^(release|pull_low)\(/.test(e.code)));}}});
await check('PI单步回退与同步重绘保持状态及参数一致',async()=>{for(const [k,v] of [['model-speed','1'],['model-kp','30'],['model-ki','5'],['model-load','2']])element('#'+k).value=v;vm.runInContext('currentLesson=course.find(c=>c.id==="car14");startLessonAnimation(currentLesson);for(let i=0;i<8;i++)advanceModel()',context);const previous=vm.runInContext('JSON.stringify(model)',context);vm.runInContext('advanceModel();legacyBack()',context);assert.deepEqual(JSON.parse(vm.runInContext('JSON.stringify(model)',context)),JSON.parse(previous));const before=vm.runInContext('model.index',context);vm.runInContext('stopLessonAnimation();startLessonAnimation(currentLesson)',context);assert.equal(vm.runInContext('model.index',context),before);await vm.runInContext('legacyPersist()',context);assert.equal(vm.runInContext('node("car14").legacyAnimation.paused',context),true);vm.runInContext('stopLessonAnimation()',context);await vm.runInContext('saveChain',context);absent.add('#model-canvas');});
await check('生成文件只读、逐课手敲清单区分公共底座且旧步骤未改名',async()=>{
 const p=data.practice.projects.pwm_scope,byName=name=>p.files.find(f=>f.name.endsWith('/'+name));
 assert.equal(byName('ti_msp_dl_config.c').role,'generated');
 assert.equal(byName('ti_msp_dl_config.h').role,'generated');
 assert.equal(byName('timx_timer_mode_pwm_edge_sleep.syscfg').role,'syscfg');
 assert.equal(byName('empty.c').role,'handwrite');
 assert.equal(byName('board.c').role,'shared_handwrite');
 assert.equal(byName('startup.c').role,'reference');
 absent.delete('#reference-code');context.__lesson=data.course.find(c=>c.id==='g04');
 vm.runInContext('currentLesson=__lesson',context);
 const html=vm.runInContext('practiceWorkbench(__lesson)',context);
 assert(html.includes('自动生成')&&html.includes('本课新敲')&&html.includes('已提供 / 本课沿用'));
 await vm.runInContext('prepareWorkbench(__lesson,"pwm_scope__ti_msp_dl_config.c")',context);
 assert.equal(element('#code-draft').disabled,true);assert.equal(element('#code-draft').hidden,true);
 assert(element('#file-origin').textContent.includes('SysConfig 自动生成'));
 await vm.runInContext('prepareWorkbench(__lesson,"公共__board.c")',context);
 assert.equal(element('#code-draft').disabled,true);assert.equal(element('#readonly-file-note').hidden,false);
 context.__lesson=data.course.find(c=>c.id==='f08');vm.runInContext('currentLesson=__lesson',context);
 await vm.runInContext('prepareWorkbench(__lesson,"公共__board.c")',context);
 assert.equal(element('#code-draft').disabled,false);assert.equal(element('#readonly-file-note').hidden,true);
 for(const id of ['f07','g06','u02','f08','i01','i02','c03','c04','s01','c05','c06','car05','car16']){
  const c=data.course.find(x=>x.id===id);assert(c.handwritePlan&&Array.isArray(c.handwritePlan.new),id);
  for(const item of c.handwritePlan.new){assert(data.practice.projects[c.practice].files.some(f=>f.name===item.file),id+' '+item.file);}
 }
 assert(data.course.find(x=>x.id==='c01').handwritePlan.new.length===0);
 assert(!data.course.find(x=>x.id==='f07').steps.map(s=>s.body).join('').includes('手敲主文件再定义'));
 const rgb=data.practice.projects.rgb_toggle.files,findRgb=name=>rgb.find(f=>f.name.endsWith('/'+name));
 assert(findRgb('ti_msp_dl_config.h').code.includes('GPIO_LEDS_LED_BLUE_PIN'));
 assert(findRgb('empty.c').code.includes('GPIO_LEDS_LED_BLUE_PIN'));
 assert(!findRgb('empty.c').code.includes('#define LED_BLUE_PIN'));
 context.__lesson=data.course.find(x=>x.id==='f07');
 const rgbEvents=vm.runInContext('auditedLegacyEvents(__lesson,{family:"gpio",lesson:"f07"})',context);
 assert(rgbEvents.some(e=>e.code.includes('GPIO_LEDS_LED_BLUE_PIN')));
 assert(!rgbEvents.some(e=>e.code.includes('GPIO_LEDS_USER_LED_1_PIN')));
 absent.add('#reference-code');
});
await check('三栏清单：行锚点指向真实行、照抄范围落在文件内、生成标识符来自生成头',()=>{
 const proj=id=>data.practice.projects[id],filesOf=c=>proj(c.practice).files;
 const byName=(c,name)=>filesOf(c).find(f=>f.name===name);
 const plans=data.course.filter(c=>c.handwritePlan);
 let anchors=0,copies=0,tokens=0,annoRows=0,annoItems=0;
 for(const c of plans){
  const plan=c.handwritePlan;
  for(const key of ['new','copy','read','tokens'])assert(Array.isArray(plan[key]),c.id+' '+key);
  assert('linked' in plan&&'license' in plan&&'pinmap' in plan,c.id);
  for(const item of plan.new){
   const f=byName(c,item.file);assert(f,c.id+' '+item.file);
   assert(['whole','core','measure'].includes(item.scope),c.id+' scope');
   assert(Array.isArray(item.annotated),c.id+' '+item.file+' 缺逐行注释块');
   for(const a of item.anchors){
    const line=f.code.split('\n')[a.line-1];
    assert(line!==undefined,c.id+' 行号越界 '+item.file+' '+a.line);
    const snippet=a.code.replace(/\.\.\.$/,'');
    assert(line.trim().startsWith(snippet.slice(0,Math.min(40,snippet.length))),c.id+' 第'+a.line+'行与锚点不符：'+line.trim().slice(0,60));
    assert(a.code.length<=96,c.id+' 锚点过长');
    anchors++;
   }
   // 逐行注释版：凡是要渲染的源码行都必须带完整注释，且锚点行必须落在块里
   if(item.anchors.length){
    assert(item.annotated.length>0,c.id+' '+item.file+' 有锚点却没有逐行注释块');
    const lines=item.annotated.map(r=>r.line);
    for(const a of item.anchors)assert(lines.includes(a.line),c.id+' '+item.file+' 锚点第'+a.line+'行没进注释块');
    assert(new Set(lines).size===lines.length,c.id+' '+item.file+' 注释块有重复行');
    for(const r of item.annotated){
     assert(typeof r.note==='string'&&r.note.length>=12,c.id+' '+item.file+' 第'+r.line+'行注释缺失或过短');
     assert(typeof r.anchor==='boolean',c.id+' '+item.file+' 第'+r.line+'行缺 anchor 标记');
     assert(r.code.trim()!=='',c.id+' '+item.file+' 第'+r.line+'行代码为空');
     assert(r.note.length<=220,c.id+' '+item.file+' 第'+r.line+'行注释过长，会让格子撑破：'+r.note.length);
     annoRows++;
    }
    annoItems++;
   }
  }
  for(const item of plan.copy){
   const f=byName(c,item.file);assert(f,c.id+' copy '+item.file);
   const total=f.code.split('\n').length;
   const m=/^(\d+)-(\d+)$/.exec(item.lines)||/^(\d+)$/.exec(item.lines);
   assert(m,c.id+' copy 行范围格式 '+item.lines);
   const first=Number(m[1]),last=Number(m[2]||m[1]);
   assert(first>=1&&last<=total&&first<=last,c.id+' copy 越界 '+item.lines+'/'+total);
   assert(item.count===last-first+1,c.id+' copy 行数不符 '+item.label);
   assert(item.note&&item.equivalent,c.id+' copy 说明缺失');
   copies++;
  }
  if(plan.license){const f=byName(c,plan.license.file);assert(/Copyright \(c\)/.test(f.code.slice(0,2000)),c.id+' 许可证声明不存在');}
  for(const t of plan.tokens){
   assert(byName(c,c.practice+'/ti_msp_dl_config.h').code.includes('#define '+t.name),c.id+' 读表名字不在生成头里：'+t.name);
   assert(['irq','instance','chan','pin','port','value'].includes(t.kind),c.id+' token kind '+t.kind);
   assert(t.hits>0,c.id+' token 未被用到 '+t.name);
   tokens++;
  }
 }
 // 生成文件里不许再留教程注解：注解已外移到同目录的阅读对照文件
 for(const p of Object.values(data.practice.projects))for(const f of p.files)if(/ti_msp_dl_config\.[ch]$/.test(f.name)){
  assert(!/生成代码阅读提示/.test(f.code),f.name+' 仍有注入注解');
  assert(/DO NOT EDIT/.test(f.code),f.name+' 缺少 DO NOT EDIT 头');
 }
 // TI 例程派生工程：许可证头一律进“照抄生成”，不再算手敲
 for(const id of ['a04','d05','g05','c07','c08','d03','c02','g06','w01','w02','a06']){
  const c=data.course.find(x=>x.id===id);assert(c.handwritePlan.copy.some(x=>x.kind==='license')||c.handwritePlan.new.length===0,id+' 许可证未归入照抄');
 }
 assert(data.course.find(c=>c.id==='car11').handwritePlan.new[0].scope==='measure');
 assert(data.course.find(c=>c.id==='w01').handwritePlan.new.length===0);
 assert(data.course.find(c=>c.id==='w02').handwritePlan.new.length===0);
 assert(data.course.find(c=>c.id==='car03').handwritePlan.pinmap.rows.length===14);
 assert(anchors>30&&copies>60&&tokens>30,anchors+'/'+copies+'/'+tokens);
 assert(annoItems>=55&&annoRows>=380,annoItems+' 项 / '+annoRows+' 行逐行注释');
 // 渲染冒烟：三栏、锚点、读表、引脚表、口播都要真的出现在 HTML 里，且不含 undefined
 absent.delete('#reference-code');
 for(const id of ['g02','g04','g05','d05','c07','car03','car11','car16','a06','w01','u02','i01','s01','c06','car12']){
  const c=data.course.find(x=>x.id===id);context.__lesson=c;
  vm.runInContext('currentLesson=__lesson',context);
  const html=vm.runInContext('practiceWorkbench(__lesson)',context);
  assert(!/undefined|NaN|\[object Object\]/.test(html),id+' 渲染出现 undefined/NaN');
  assert(html.includes('本课新敲'),id+' 缺三栏标题');
  if(c.handwritePlan.new.some(i=>i.anchors.length))assert(html.includes('plan-anchors'),id+' 缺行锚点块');
  if(c.handwritePlan.new.some(i=>(i.annotated||[]).length))assert(html.includes('plan-annotated')&&html.includes('逐行注释版'),id+' 缺逐行注释版');
  for(const item of c.handwritePlan.new)for(const t of item.targets||[])
   assert(html.includes(`data-symbol="${t.symbol}"`)&&html.includes(`data-from="${t.line}"`),id+' 缺符号跳转按钮：'+t.symbol);
  assert(!/data-pr="file"[^>]*>1\. 打开/.test(html),id+' 左侧不应再有整文件跳转按钮');
  if(c.handwritePlan.copy.length)assert(html.includes('照抄生成'),id+' 缺照抄栏');
  if(c.handwritePlan.read.length)assert(html.includes('只读懂'),id+' 缺只读懂栏');
  if(c.handwritePlan.tokens.length)assert(html.includes('plan-table--tokens')&&html.includes('data-th="名字"'),id+' 缺生成标识符读表');
  if(c.handwritePlan.pinmap)assert(html.includes('plan-table--pins')&&html.includes('data-th="PINCM"'),id+' 缺引脚表');
  if(!c.handwritePlan.new.length)assert(html.includes('本课没有新增手敲代码'),id+' 缺无手敲提示');
 }
 absent.add('#reference-code');
});
await check('板载 LED 引脚和两种 PWM 测量参数来自实际工程',()=>{
 const courseBy=id=>data.course.find(c=>c.id===id),lessonText=id=>courseBy(id).steps.map(s=>s.body).join('\n');
 assert(!courseBy('z01').teaching.equipment.some(e=>e.name.includes('跳线帽')));
 assert(!courseBy('f07').teaching.equipment.some(e=>e.name.includes('跳线帽')));
 assert(!courseBy('g04').teaching.equipment.some(e=>e.name.includes('跳线帽')));
 assert(courseBy('z01').pinPlan.some(p=>p.pin==='PB22'&&p.signal.includes('LED_BLUE')));
 assert(courseBy('g06').pinPlan.some(p=>p.pin==='PA29'&&p.signal.includes('ENC_A')));
 assert(courseBy('g06').pinPlan.some(p=>p.pin==='PA30'&&p.signal.includes('ENC_B')));
 assert(lessonText('z01').includes('PA22 属于板载光传感器支路'));
 assert(courseBy('z01').pinPlan.some(p=>p.pin==='PB22'&&p.initial==='低=灭'&&p.active==='高=亮'));
 absent.delete('#model-canvas');
 for(const id of ['z01','f07']){
  context.__id=id;vm.runInContext('currentLesson=course.find(c=>c.id===__id);startLessonAnimation(currentLesson)',context);
  const events=vm.runInContext('modelEvents()',context).filter(e=>e.gpio);
  assert(events.length>=3,id);
  for(const event of events)assert.equal(event.gpio.ledOn,Boolean(event.gpio.pb22),id+': '+event.label);
 }
 vm.runInContext('stopLessonAnimation()',context);absent.add('#model-canvas');
 assert(lessonText('g04').includes('16ms')&&lessonText('g04').includes('12ms'));
 assert(lessonText('car05').includes('50µs')&&lessonText('car05').includes('12.5µs'));
});
const report={at:new Date().toISOString(),passed:results.filter(r=>r.pass).length,total:results.length,results,scope:'JavaScript模型及页面模板检查。真实浏览器操作另见课程联动整改的浏览器实测记录。'};
await fs.writeFile(path.join(root,'验证/第三版验证结果.json'),JSON.stringify(report,null,2));
if(process.argv.includes('--preview')){
 const index=events(uart).findIndex(e=>e.role==='bit'&&e.bit===2);
 context.SignalEngine.stop();await vm.runInContext('saveChain',context);
 context.__preview={schema:1,options:{byte:85,fifo:true,scenario:'single',speed:1,granularity:'action'},index,fraction:.45,paused:true};
 vm.runInContext('state.nodes.u02.animation=__preview;currentLesson=course.find(c=>c.id==="u02");SignalEngine.mount(currentLesson)',context);
 const ev=events(uart)[index],body=s=>s.replace(/^<svg[^>]*>/,'').replace(/<\/svg>$/,'');
 const css=await fs.readFile(path.join(root,'web/signal-engine.css'),'utf8');
 const escape=s=>String(s).replace(/[&<>]/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[x]));
 const status=[['TXFF',ev.txff,'队列未满'],['TXFE',ev.txfe,'队列已经空'],['BUSY',ev.busy,'字符仍在发送'],['RXFE',ev.rxfe,'本机没有未读字符']].map(([k,v,n],i)=>`<g transform="translate(${42+i*280} 392)"><rect width="258" height="70" rx="10" fill="${k==='TXFE'||k==='BUSY'?'#351c2a':'#1b171f'}" stroke="${k==='TXFE'||k==='BUSY'?'#a64b6a':'#413044'}"/><text x="16" y="25" fill="#d8bdce" font-size="13">${k}</text><text x="218" y="32" fill="#ff9ab6" font-size="26">${v}</text><text x="16" y="52" fill="#a990aa" font-size="12">${n}</text></g>`).join('');
 const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="820" viewBox="0 0 1200 820"><style>${css}text{font-family:Consolas,'Microsoft Yahei',sans-serif}</style><rect width="1200" height="820" rx="22" fill="#121015"/><text x="42" y="44" fill="#ff7397" font-size="12">SIGNAL STUDIO / UART0 · 9600 · 8N1</text><text x="42" y="85" fill="#f1e6ed" font-size="31">数据在移动，状态与代码同步。</text><text x="42" y="118" fill="#ac95ad" font-size="13">PA10 / J4.34 · 0x55低位先发 · 当前D2 = 1 · 已暂停</text><g transform="translate(42 136)">${body(element('#ss-diagram').innerHTML)}</g>${status}<g transform="translate(42 479)">${body(element('#ss-wave').innerHTML)}</g><rect x="42" y="642" width="1116" height="126" rx="12" fill="#201721" stroke="#4a2b40"/><text x="62" y="674" fill="#ff9bb8" font-size="15">TXFE = 1，同时BUSY = 1</text><text x="62" y="706" fill="#d0b7cc" font-size="13">CPU已提交字节；队列已空，内部串行器仍在发送当前字符。TXDATA是写入口。</text><text x="62" y="738" fill="#ad95b0" font-size="12">对应操作：UART0-&gt;TXDATA = value;    ·    当前位由UART硬件发送，CPU不逐位写TX</text><text x="42" y="800" fill="#826e8a" font-size="11">由实际动画组件导出的静态状态预览；不等同于浏览器截图或实物测量。</text></svg>`;
 const file=path.join(root,'验证/第三版UART状态预览.svg');await fs.writeFile(file,svg);
 const require=createRequire('C:/Users/Lenovo/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/preview.cjs');
 await require('sharp')(Buffer.from(svg)).png().toFile(path.join(root,'第三版UART状态预览.png'));
 console.log('已从实际动画组件导出静态状态预览。');
}
console.log(`通过 ${report.passed}/${report.total}`);if(report.passed!==report.total)process.exitCode=1;
