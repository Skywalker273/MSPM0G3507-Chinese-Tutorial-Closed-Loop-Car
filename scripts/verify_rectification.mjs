/* Offline DOM + virtual-clock checks. No browser, board, or production-record writes. */
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const require=createRequire(path.join(root,'验证工具/界面核验/test.cjs'));
const {parseHTML}=require('linkedom');
const read=async p=>JSON.parse(await fs.readFile(path.join(root,p),'utf8'));
const course=await read('web/content/course.json'),practice=await read('web/content/practice.json');
const requestedCourse=process.argv.includes('--course')?process.argv[process.argv.indexOf('--course')+1]:null;
const reportSuffix=requestedCourse?'-'+requestedCourse:'';
const runCourses=requestedCourse?course.filter(c=>c.id===requestedCourse):course;
const input={course,practice,pins:await read('web/content/pins.json'),sources:await read('web/content/sources.json'),issues:await read('web/content/errata.json'),terms:await read('web/content/glossary.json'),examples:await read('web/content/examples.json'),images:await read('web/content/official-images.json'),teaching:await read('web/content/teaching.json')};
const protectedPath=path.join(root,'数据/学习记录.json'),hash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex'),protectedHash=hash(await fs.readFile(protectedPath));
const html=await fs.readFile(path.join(root,'web/index.html'),'utf8');
const dom=parseHTML(html),document=dom.document;
// Checkbox default state must match a browser, including newly added scenario controls.
Object.defineProperty(dom.HTMLInputElement.prototype,'checked',{configurable:true,get(){return this.hasAttribute('checked');},set(value){if(value)this.setAttribute('checked','');else this.removeAttribute('checked');}});
for(const name of ['scrollIntoView','focus','showModal','close'])if(!dom.HTMLElement.prototype[name])dom.HTMLElement.prototype[name]=function(){};
// LinkeDOM omits the browser's select.value setter; emulate only that standard DOM surface.
Object.defineProperty(dom.HTMLSelectElement.prototype,'value',{configurable:true,get(){return [...this.querySelectorAll('option')].find(o=>o.hasAttribute('selected'))?.getAttribute('value')??this.querySelector('option')?.getAttribute('value')??'';},set(value){for(const o of this.querySelectorAll('option')){if(o.getAttribute('value')===String(value))o.setAttribute('selected','');else o.removeAttribute('selected');}}});
// LinkeDOM 不实现 textarea 的光标与编辑 API；这里只补标准行为，不改被测代码。
const caretStore=new WeakMap();
Object.defineProperty(dom.HTMLTextAreaElement.prototype,'selectionStart',{configurable:true,get(){return (caretStore.get(this)||{start:0}).start;}});
Object.defineProperty(dom.HTMLTextAreaElement.prototype,'selectionEnd',{configurable:true,get(){return (caretStore.get(this)||{end:0}).end;}});
dom.HTMLTextAreaElement.prototype.setSelectionRange=function(a,b){caretStore.set(this,{start:Number(a)||0,end:b===undefined?(Number(a)||0):Number(b)});};
dom.HTMLTextAreaElement.prototype.setRangeText=function(repl,a,b,mode){const v=this.value||'',s=a??0,e=b??s;this.value=v.slice(0,s)+String(repl)+v.slice(e);const pos=mode==='select'?s:s+String(repl).length;this.setSelectionRange(pos,pos);return this.value;};
let now=0,nextId=1,raf=new Map(),timers=new Map();const errors=[],apiCalls=[],textBoxes=new Map();
function schedule(fn,delay,interval=false){const id=nextId++;timers.set(id,{fn,at:now+Math.max(1,Number(delay)||1),interval:interval?Math.max(1,Number(delay)||1):0});return id;}
const context=vm.createContext({document,console,structuredClone,URL,Blob,Date,Math,JSON,Set,Map,Promise,Number,String,Boolean,Object,Array,RegExp,performance:{now:()=>now},requestAnimationFrame:fn=>{const id=nextId++;raf.set(id,fn);return id;},cancelAnimationFrame:id=>raf.delete(id),setTimeout:(fn,d)=>schedule(fn,d),clearTimeout:id=>timers.delete(id),setInterval:(fn,d)=>schedule(fn,d,true),clearInterval:id=>timers.delete(id),matchMedia:()=>({matches:false,addEventListener(){}}),navigator:{clipboard:{writeText:async()=>{}}},location:{hash:'#home',href:'http://offline.invalid/#home'},localStorage:{getItem:()=>null,setItem(){}},__data:input});
context.window=context;context.globalThis=context;context.addEventListener=()=>{};
// 记录页面滚动位置：R19 要靠它断言"按键退出定位后页面不许跳回去"。
context.scrollY=0;
context.scrollTo=(x,y)=>{context.scrollY=Number(y)||0;};
context.reportError=error=>errors.push(error?.stack||String(error));
let bootstrap=await fs.readFile(path.join(root,'web/app.js'),'utf8');bootstrap=bootstrap.slice(0,bootstrap.lastIndexOf('(async()=>{try{const data='));
for(const file of ['signal-engine.js','peripheral-scenes.js','practice.js'])vm.runInContext(await fs.readFile(path.join(root,'web',file),'utf8'),context,{filename:file});
vm.runInContext(bootstrap,context,{filename:'app.js'});
context.__api=async(p,options)=>{apiCalls.push(p);if(p==='/api/state'){const data=JSON.parse(options.body);data.state.revision++;return {state:data.state};}if(p.startsWith('/api/draft'))return {draft:{revision:0,text:null,updatedAt:null}};if(p==='/api/backups')return [];return {};};
vm.runInContext(`state={schema:1,revision:0,updatedAt:null,profile:{board:'unconfirmed',reduceMotion:false},current:{lesson:'f01',step:0},nodes:{},pins:{},review:{},activity:[]};token='offline-test';course=__data.course;pins=__data.pins;sources=__data.sources;issues=__data.issues;terms=__data.terms;exampleMeta=__data.examples;officialImages=__data.images;practiceData=__data.practice;teachingData=__data.teaching;api=__api;shell();`,context);
const run=code=>vm.runInContext(code,context);
async function settle(){for(let i=0;i<12;i++)await Promise.resolve();await run('saveChain');for(let i=0;i<4;i++)await Promise.resolve();}
async function advance(ms){const target=now+ms;while(now<target){let time=Math.min(target,now+100);for(const t of timers.values())if(t.at<time)time=t.at;now=time;for(const [id,t] of [...timers])if(t.at<=now){if(t.interval)t.at=now+t.interval;else timers.delete(id);try{t.fn();}catch(e){errors.push(e.stack);}}const frame=[...raf.values()];raf.clear();for(const fn of frame)try{fn(now);}catch(e){errors.push(e.stack);}await settle();}}
async function click(selector){const e=document.querySelector(selector);assert(e,'Missing control '+selector);e.dispatchEvent(new dom.Event('click',{bubbles:true}));await settle();}
async function change(selector,value){const e=document.querySelector(selector);assert(e,'Missing input '+selector);if(e.type==='checkbox')e.checked=!!value;else e.value=String(value);if(e.tagName!=='SELECT'&&e.type!=='checkbox')e.dispatchEvent(new dom.Event('input',{bubbles:true}));e.dispatchEvent(new dom.Event('change',{bubbles:true}));await settle();const option={'#ss-speed':'speed','#ss-granularity':'granularity','#ss-byte':'byte','#ss-fifo':'fifo','#ss-scenario':'scenario'}[selector];if(option){const actual=context.SignalEngine.snapshot().options[option],expected=option==='fifo'?!!value:['speed','byte'].includes(option)?Number(value):String(value);assert.equal(actual,expected,selector+' must apply the requested choice');}}
async function render(c){context.__course=c;run('renderLesson(__course,0)');await settle();assert(document.querySelector('#section-principle'),c.id);assert(!document.querySelector('#toast.show')?.textContent?.match(/失败|Cannot|undefined|not a function|NaN/),document.querySelector('#toast.show')?.textContent);}
function collectTextBoxes(c){for(const group of document.querySelectorAll('#section-principle svg g')){const box=[...group.children].find(e=>e.tagName.toLowerCase()==='rect');if(!box)continue;const texts=[...group.children].filter(e=>e.tagName.toLowerCase()==='text'&&!e.classList.contains('ss-index'));for(const text of texts){const cls=text.getAttribute('class')||'',style=text.getAttribute('style')||'',size=Number(text.getAttribute('font-size')||/font-size:\s*([\d.]+)/.exec(style)?.[1]||(cls.includes('ss-token')?13:cls.includes('ss-node-sub')?10:cls.includes('ss-ring-text')?10:cls.includes('ss-node-title')?14:12));const item={course:c.id,node:group.getAttribute('data-node-id')||group.getAttribute('id')||group.getAttribute('class')||'legacy',text:text.textContent,x:Number(text.getAttribute('x')||0),y:Number(text.getAttribute('y')||0),anchor:text.getAttribute('text-anchor')||'start',size,mono:!!(cls.startsWith('ss-')||group.classList.contains('ss-bit')||group.classList.contains('ss-memory-cell')),bold:cls.includes('ss-token'),box:{x:Number(box.getAttribute('x')||0),y:Number(box.getAttribute('y')||0),width:Number(box.getAttribute('width')),height:Number(box.getAttribute('height'))}};textBoxes.set(JSON.stringify({...item,course:''}),item);}}}
function assertHealthy(c){assert.equal(errors.length,0,errors.join('\n'));const markup=document.querySelector('#section-principle')?.innerHTML||'',bad=/\bNaN\b|\bundefined\b/.exec(markup);assert(!bad,c.id+' invalid label: '+(bad?markup.slice(Math.max(0,bad.index-100),bad.index+150):''));for(const n of document.querySelectorAll('svg [transform],svg [d]'))assert(!/NaN|undefined/.test(n.getAttribute('transform')||n.getAttribute('d')||''),c.id+' invalid SVG');collectTextBoxes(c);}

const results=[],coverage=[],evidence={};let cases=0;
const by=id=>course.find(c=>c.id===id),engine=context.SignalEngine;
const uart=(id,options={})=>engine.buildEvents(by(id),options,practice.projects[by(id).practice]);
async function check(id,name,fn){try{await fn();results.push({id,name,pass:true});console.log('PASS '+id+' '+name);}catch(e){results.push({id,name,pass:false,error:e.stack});console.log('FAIL '+id+' '+e.message);}}
async function legacy(id,config={}){await render(by(id));await click('[data-pr="model-reset"]');for(const [key,value]of Object.entries(config))await change(key,value);return context.LegacyAnimationTest.events();}
await check('R01','同板引脚与独立双向来源',async()=>{
 const es=await legacy('i02'),labels=es[0].flow?.labels||[];
 assert(labels.some(x=>x.includes('PB2/SCL')),'动画总线标签必须写 PB2/SCL，实际：'+labels.join(' / '));
 assert(labels.some(x=>x.includes('PB3/SDA')),'动画总线标签必须写 PB3/SDA，实际：'+labels.join(' / '));
 const all=JSON.stringify(es);
 assert(!all.includes('PA31')&&!all.includes('PA28'),'动画里不应再出现旧的 PA31/PA28 引脚');
 assert(!all.includes('PA16/PA15'),'不能把 PA16/PA15 当成同板 I²C 引脚');
 assert(es.some(e=>(e.detail||'').includes('不由GPIO推挽驱高')),'必须说明高电平由上拉形成，不是 GPIO 推挽驱高');
 // 引脚事实必须和真实源码一致，而不是只在动画里写对
 const soft=await fs.readFile(path.join(root,'手敲工程/i2c_bitbang/soft_i2c.c'),'utf8');
 assert.equal(/^#define SCL BIT\((\d+)\)$/m.exec(soft)?.[1],'2','soft_i2c.c 的 SCL 必须是 PB2');
 assert.equal(/^#define SDA BIT\((\d+)\)$/m.exec(soft)?.[1],'3','soft_i2c.c 的 SDA 必须是 PB3');
 assert(soft.includes('IOMUX_PINCM15')&&soft.includes('IOMUX_PINCM16'),'soft_i2c.c 必须用 PINCM15/PINCM16');
 // 读 WHO_AM_I：地址写 → 寄存器号 → 重复起始 → 地址读 → 1 字节，且最后（唯一）字节 NACK
 const acks=es.filter(e=>e.i2c?.kind==='ack'),reads=acks.filter(e=>e.i2c.reading);
 assert.equal(reads.length,1,'i02 本课只读 1 个数据字节，实际 '+reads.length);
 assert.equal(reads[0].i2c.ack,false,'最后一个数据字节必须是 NACK');
 assert.equal(es.filter(e=>e.i2c?.kind==='start').length,2,'必须有起始与重复起始共 2 次');
 assert(es.some(e=>e.i2c?.kind==='whoami'),'必须有读取 WHO_AM_I 的事件');
 // 地址未被应答时，一个数据字节都不能读
 const failed=await legacy('i02',{'#model-ack':false});
 assert(!failed.some(e=>['whoami','raw','burst'].includes(e.i2c?.kind)),'地址 NACK 后不能继续读寄存器');
 assert(!failed.some(e=>e.i2c?.kind==='ack'&&e.i2c.reading),'地址 NACK 后不能出现数据读');
 cases+=2;evidence.R01={pins:by('i02').pinPlan.slice(0,4),success:es.at(-1),failure:failed.at(-1)};
});
await check('R02','日志空/满/可写三分支与环形回绕',async()=>{
 for(const scenario of ['empty','full','ready']){const es=await legacy('car12',{'#model-log':scenario}),logs=es.filter(e=>e.logger);assert(logs.length);const last=logs.at(-1).logger;assert.equal(last.writes,scenario==='ready'?1:0);assert.equal(last.tail,scenario==='ready'?0:255);for(const e of es.filter(e=>/日志|TXDATA|queue\[tail\]/.test(e.code)&&e.flow.kind==='data'))assert(!/GPIO|TIMG|编码器/.test(e.flow.labels[e.flow.to]));cases++;evidence['R02-'+scenario]=logs;}
 const logger=await fs.readFile(path.join(root,'手敲工程/小车公共/logger.c'),'utf8');assert(logger.includes('tail=(tail+1U)&255U'));assert(logger.includes('if(255U-((head-tail)&255U)<n)return;'));
});
await check('R03','DAC控制与码值终点互相独立',()=>{
 const es=context.PeripheralScenes.events(by('a04'),practice.projects.dac_voltage),en=es.filter(e=>e.code.includes('DL_DAC12_enable('));assert.equal(en.length,2);for(const e of en)assert.equal(e.flow.labels[e.flow.to],'DAC控制CTL0.ENABLE');const write=es.find(e=>e.code.includes('DL_DAC12_output12'));assert.equal(write.flow.labels[write.flow.to],'DAC码值DATA0');assert.equal(write.flow.data,'1638');cases++;evidence.R03=es;
});
await check('R04','main置高、首次高到低、延时与回退',async()=>{
 const es=await legacy('f07');
 const high=es.findIndex(e=>e.code.includes('DL_GPIO_setPins'));
 assert(high>=0,'f07 的 main 必须先把 PB22 置高（DL_GPIO_setPins）');
 assert.equal(es[high].gpio?.pb22,1,'main 置高后 PB22 应为 1');
 assert.equal(es[high].gpio?.ledOn,true,'PB22 高电平应点亮蓝灯');
 const first=es.findIndex(e=>e.label.startsWith('第一次toggle'));
 assert(first>high,'第一次 toggle 必须发生在 main 置高之后，实际 '+first+' vs '+high);
 assert.equal(es[first].gpio?.pb22,0,'第一次 toggle 是 高→低，PB22 应为 0');
 assert.equal(es[first].gpio?.ledOn,false,'第一次 toggle 后蓝灯应灭（共阴极、高电平才亮）');
 assert(es[first].code.includes('DL_GPIO_togglePins'),'第一次 toggle 必须来自 DL_GPIO_togglePins');
 // 信号名按课程重命名过，不能再出现官方默认的 USER_LED_1 / USER_TEST
 assert(es[first].code.includes('LED_BLUE_PIN'),'toggle 必须使用本课改名的 LED_BLUE_PIN');
 assert(!es.some(e=>/(USER_LED_1|USER_TEST)_PIN/.test(e.code)),'f07 已按课程改名，不应再出现 USER_*_PIN');
 const delay=es.find(e=>e.code.includes('delay_cycles(DELAY)'));
 assert(delay,'必须有 DELAY 延时事件');
 assert.equal(delay.gpio?.pb22,1,'延时期间 PB22 应保持高');
 assert(delay.detail.includes('16000000'),'DELAY 必须是真实值 16000000');
 for(let i=0;i<first;i++)await click('[data-pr="model-next"]');
 const before=JSON.stringify(context.LegacyAnimationTest.snapshot());
 await click('[data-pr="model-next"]');await click('[data-pr="model-prev"]');
 assert.equal(JSON.stringify(context.LegacyAnimationTest.snapshot()),before,'单步后再回退必须恢复同一状态');
 cases++;evidence.R04=es;
});
await check('R05','接收节点点击/键盘聚焦均解释RX，TX回归',async()=>{
 await render(by('c02'));const node=document.querySelector('[data-ss-inspect="serializer"]');node.dispatchEvent(new dom.Event('click',{bubbles:true}));assert(document.querySelector('#ss-inspect').textContent.includes('接收'));node.dispatchEvent(new dom.Event('focusin',{bubbles:true}));assert(document.querySelector('#ss-inspect').textContent.includes('接收'));assert(!document.querySelector('#ss-inspect').textContent.includes('拆成位送到TX'));await render(by('u02'));document.querySelector('[data-ss-inspect="serializer"]').dispatchEvent(new dom.Event('click',{bubbles:true}));assert(document.querySelector('#ss-inspect').textContent.includes('发送'));cases+=2;
});
await check('R06','四帧逐位、一次消费/保存、最后IRQ',()=>{
 const es=uart('c02'),B=1e6/9600,bytes=[77,83,80,33];for(let n=0;n<4;n++){for(let bit=0;bit<8;bit++){const e=es.find(e=>e.mode==='dma'&&e.role==='bit'&&e.time===(n*10+bit+1)*B);assert(e);assert.equal(e.rxLine,(bytes[n]>>bit)&1);assert.equal(e.bit,bit);assert.equal(e.remaining,4-n);assert.equal(e.dma[n],null);assert.equal(e.rx.length,0);}cases++;}
 const reads=es.filter(e=>e.label.startsWith('DMA读取RXDATA')),writes=es.filter(e=>e.label.startsWith('DMA写入'));assert.equal(reads.length,4);assert.equal(writes.length,4);assert.deepEqual(Array.from(writes,e=>e.remaining),[3,2,1,0]);assert.deepEqual(Array.from(writes,e=>e.destIndex),[1,2,3,4]);const irq=es.findIndex(e=>e.gCheckUART);assert(irq>es.indexOf(writes.at(-1)));assert(es.slice(0,irq).every(e=>!e.gCheckUART));evidence.R06={reads,writes,irq:es[irq]};
});
await check('R07','配置次序与重新使能',()=>{
 const es=uart('u03'),fields=['CTL0=0','ICLR=','IMASK=','NVIC_ClearPendingIRQ','NVIC_EnableIRQ','CTL0=UART_CTL0_ENABLE_ENABLE'];let previous=-1;for(const needle of fields){const index=es.findIndex(e=>e.code.includes(needle));assert(index>=previous&&index>=0,needle);previous=index;}assert(es.slice(2,previous).every(e=>e.uartEnabled===false));assert.equal(es[previous].uartEnabled,true);cases++;evidence.R07=es.slice(0,6);
});
await check('R08','轮询边界与错误只在main计数',async()=>{
 const es=uart('u04',{scenario:'framing'}),bad=es.find(e=>e.code.includes('if (!(GPIOA->DIN31_0'));assert.equal(bad.frameErrors,0);assert.equal(es.at(-1).frameErrors,1);assert.equal(es.at(-1).goodFrames,0);assert(!es.some(e=>e.code.includes('send_byte(data)')));for(const scenario of ['held-low','late-poll']){const e=uart('u04',{scenario});assert.equal(e.at(-1).error,'不保证同步');assert(!e.at(-1).goodFrames);cases++;}assert(!es.some(e=>e.transfer?.route.some(x=>/rxBuffer|rxRead/.test(x))));cases++;evidence.R08=es.slice(-2);
});
await check('R09','I²C字节数与固件一致、重复起始与最后字节NACK',async()=>{
 // 字节数先从真实固件读出来，再和动画比：动画不许和固件对不上
 const readLen=async(file,needle)=>{
  const text=await fs.readFile(path.join(root,'手敲工程',file),'utf8');
  const m=new RegExp('bus_read\\(MPU6050_ADDRESS7,\\s*'+needle+'[^;]*?,\\s*(\\d+)U?\\)').exec(text);
  assert(m,file+' 里找不到 bus_read(MPU6050_ADDRESS7, '+needle+', …, N)');
  return Number(m[1]);
 };
 const idLen=await readLen('i2c_controller/mpu6050.c','WHO_AM_I');
 const rawLen=await readLen('i2c_repeat_start/mpu6050.c','ACCEL_XOUT_H');
 assert.equal(idLen,1,'固件 MPU6050_ReadID 只读 1 字节');
 assert.equal(rawLen,14,'固件 MPU6050_ReadRaw 读 14 字节');
 for(const [id,len,register]of [['c03',idLen,0x75],['c04',rawLen,0x3b]]){
  const es=await legacy(id),i2c=es.filter(e=>e.i2c);
  const reads=i2c.filter(e=>e.i2c.kind==='ack'&&e.i2c.reading);
  const burst=i2c.find(e=>e.i2c.kind==='burst');
  const got=burst?burst.i2c.bytes:reads.length;
  assert.equal(got,len,id+' 动画读到的字节数必须等于固件真实字节数');
  const reg=i2c.findIndex(e=>e.i2c.kind==='reg');
  assert(reg>=0,id+' 必须先写出寄存器号');
  assert.equal(i2c[reg].i2c.reg,register,id+' 寄存器号必须与固件一致');
  const rs=i2c.findIndex((e,i)=>i>reg&&e.i2c.kind==='start'&&e.i2c.repeated);
  assert(rs>reg,id+' 必须在寄存器号之后出现重复起始（前一段不发 STOP）');
  if(burst){
   const nack=i2c.find(e=>e.i2c.kind==='nack');
   assert(nack,id+' 最后一个字节必须由控制机 NACK');
   assert.equal(nack.i2c.afterBytes,len,id+' NACK 必须发生在读满 '+len+' 字节之后');
   assert(i2c.indexOf(nack)>i2c.indexOf(burst),id+' NACK 必须在连续读之后');
  }else{
   assert.equal(reads.length,1,id+' 本课只读 1 个数据字节');
   assert.equal(reads[0].i2c.ack,false,id+' 最后一个数据字节必须 NACK');
  }
  cases++;evidence[id]=i2c.filter(e=>['start','reg','ack','burst','nack'].includes(e.i2c.kind));
  // 地址没被应答：一个数据字节都不能读，也不能伪造 NACK 之后的数据
  const fail=await legacy(id,{'#model-ack':false});
  assert(!fail.some(e=>['burst','nack','whoami','raw'].includes(e.i2c?.kind)),id+' 地址 NACK 后不能继续读寄存器');
  assert(!fail.some(e=>e.i2c?.kind==='ack'&&e.i2c.reading),id+' 地址 NACK 后不能出现数据读');
  cases++;
 }
});
await check('R10','SPI Mode0：8个时钟、最高位先发、上升沿采样、片选全程低',async()=>{
 for(const id of ['s01','c05','c06']){
  const es=await legacy(id),bits=es.map(e=>e.spi).filter(s=>s&&s.byte==='cmd');
  assert.equal(bits.length,24,id+' 0x9F 命令字节必须是 8 位 × 3 拍，实际 '+bits.length);
  assert.deepEqual([...new Set(bits.map(s=>s.bit))],[7,6,5,4,3,2,1,0],id+' 必须最高位先发（D7→D0）');
  assert.equal(bits.filter(s=>s.sample).length,8,id+' 必须正好 8 个采样沿，说明发了 8 个时钟');
  for(let n=0;n<8;n++){
   const [prep,sample,low]=bits.slice(n*3,n*3+3),expected=(0x9f>>(7-n))&1;
   assert.equal(prep.phase,'prepare',id+' 第'+n+'位第一拍应是 prepare');
   assert.equal(prep.sclk,0,id+' MOSI 只能在 SCLK 为低时改变');
   assert.equal(prep.mosi,expected,id+' MOSI 必须等于 0x9F 的第'+(7-n)+'位');
   assert.equal(sample.phase,'sample',id+' 第'+n+'位第二拍应是采样沿');
   assert.equal(sample.sclk,1,id+' 采样必须在 SCLK 为高时进行');
   assert.equal(sample.edge,'rise',id+' Mode0 规定上升沿采样');
   assert.equal(sample.mosi,expected,id+' 采样沿期间 MOSI 不得变化');
   assert.equal(low.phase,'low',id+' 第'+n+'位第三拍应回到低电平');
   assert.equal(low.sclk,0,id+' 每位结束 SCLK 必须回低');
   assert.equal(low.mosi,expected,id+' 回到低电平时 MOSI 保持不动');
  }
  const csLow=es.findIndex(e=>e.spi?.phase==='cs-low'),done=es.findIndex(e=>e.spi?.phase==='done');
  assert(csLow>=0&&done>csLow,id+' 必须有拉低片选与释放片选两个事件');
  for(const e of es.slice(csLow,done))if(e.spi&&e.spi.cs!==null)
   assert.equal(e.spi.cs,0,id+' 整笔读ID事务期间 PB6 片选必须一直是低');
  assert.equal(es[done].spi.cs,1,id+' 只有事务结束才释放片选');
  const reads=es.filter(e=>e.spi?.phase==='read');
  assert.equal(reads.length,3,id+' 必须读 3 个 ID 字节');
  assert(reads.every(e=>e.spi.unknown===true),id+' ID 字节必须标为待实测，不许由动画编造 MISO');
  assert(bits.every(s=>s.miso===null),id+' 命令阶段 MISO 不得预填假值');
  cases++;evidence[id]=bits.slice(0,3);
 }
});
await check('R11','SleepOnExit仅初始化配置，SysTick不新增NVIC或二次启动',async()=>{
 for(const id of ['g02','g03']){const es=await legacy(id),calls=es.filter(e=>/^[^/]*DL_SYSCTL_enableSleepOnExit\(\);/m.test(e.code));assert.equal(calls.length,1);assert.equal(es.filter(e=>e.code.includes('togglePins')).length,3);const ret=es.at(-1);assert(ret.code.startsWith('/*'));assert(!ret.code.includes('enableSleepOnExit('));if(id==='g03'){assert(!es.some(e=>e.code.includes('NVIC_EnableIRQ')));assert.equal(es.filter(e=>e.code.includes('DL_SYSTICK_config(')).length,1);}cases+=3;evidence[id]=es;}
});
await check('R12','P/PI独立算法序列与完整周期/回退恢复',async()=>{
 // Independent oracle follows controller.c: retain old I only on outward saturation.
 const oracle=(prev,I,target,measured,Kp,Ki,useI)=>{if(target<=0)return [0,0];const error=target-measured,candidate=useI?I+Ki*error/100:0,wanted=Kp*error+candidate;const accepted=(wanted>300&&error>0)||(wanted<0&&error<0)?I:candidate;const nextI=Math.min(300,Math.max(0,accepted));let out=Math.trunc(Math.min(300,Math.max(0,Kp*error+nextI)));if(out>prev+10)out=prev+10;if(out<prev-10)out=prev-10;return [nextI,out];};
 for(const integral of [false,true])for(const gains of [[0,0],[30,5],[100,50]]){let I=0,prev=0;for(const [target,measured]of [[10,0],[10,3],[10,20],[10,0],[10,100],[0,0],[-1,3],[10,9],[10,11]]){const actual=run(`piTrace(${prev},${I},${target},${measured},${gains[0]},${gains[1]},${integral})`),expected=oracle(prev,I,target,measured,...gains,integral);assert(Math.abs(actual.integral-expected[0])<1e-4);assert.equal(actual.output,expected[1]);I=actual.integral;prev=actual.output;cases++;}}
 const first=run('piTrace(0,0,10,0,30,0,false)');assert.equal(first.clipped,300);assert.equal(first.output,10);
 for(const id of ['car13','car14']){await legacy(id);const start=JSON.stringify(context.LegacyAnimationTest.snapshot());for(let i=0;i<13;i++)await click('[data-pr="model-next"]');assert.equal(run('model.cycles'),1);assert.equal(run('model.output[0]'),10);if(id==='car13'){assert.equal(run('model.integral[0]'),0);assert.equal(run('model.right'),0);}for(let i=0;i<13;i++)await click('[data-pr="model-prev"]');assert.equal(JSON.stringify(context.LegacyAnimationTest.snapshot()),start);await change('#model-cycle','cycle');await click('[data-pr="model-next"]');assert.equal(run('model.cycles'),1);await run('legacyPersist()');const saved=JSON.parse(JSON.stringify(run('node(currentLesson.id).legacyAnimation')));await render(by(id));assert.equal(run('model.cycles'),saved.model.cycles);assert(!context.LegacyAnimationTest.isPlaying());cases+=3;evidence[id]=saved;}
 for(const id of ['car15','car16']){const es=await legacy(id);assert(es.some(e=>e.code.includes('distance[0]-distance[1]')));assert(es.some(e=>e.code.includes('motor_set')));if(id==='car16')assert(es.some(e=>e.detail.includes('c只清故障')||e.label.includes('c只清故障')));cases++;}
});
await check('R13','CAN软件结构与消息RAM为不同节点',async()=>{
 for(const id of ['c07','c08']){const es=await legacy(id),write=es.find(e=>e.code.includes('DL_MCAN_writeMsgRam'));assert.notEqual(write.flow.from,write.flow.to);assert(write.flow.labels[write.flow.from].includes('软件'));assert(write.flow.labels[write.flow.to].includes('TX消息RAM'));if(id==='c07'){assert(write.code.includes('1U'));assert(write.detail.includes('00 34 56 78'));}else{assert(write.code.includes('0U'));assert(es[0].code.includes('dlc = 1U'));}cases++;evidence[id]=write;}
 const fail=await legacy('c08',{'#model-can-ack':false});assert(!fail.some(e=>e.signals.收到ACK));cases++;
});
await check('R14','OPA CPU控制支路与外部负反馈',()=>{
 const es=context.PeripheralScenes.events(by('a06'),practice.projects.opa_buffer);for(const e of es.filter(e=>e.code.includes('SYSCFG_DL_OPA_0_init')||e.code.includes('DL_OPA_enable(')))assert.equal(e.flow.labels[e.flow.from],'CPU控制配置');assert(es.some(e=>e.flow.from===2&&e.flow.to===3&&e.flow.kind==='signal'));cases++;evidence.R14=es;
});
await check('R15','正常换向不执行1ms，仅条件分支执行一次',async()=>{
 for(const id of ['car06','car07']){const normal=await legacy(id,{'#model-motor-branch':'normal'}),protect=await legacy(id,{'#model-motor-branch':'reverse'});assert.equal(normal.filter(e=>e.code.replace(/\/\*[\s\S]*?\*\//g,'').includes('delay_ms(1)')).length,0);assert.equal(protect.filter(e=>e.code.replace(/\/\*[\s\S]*?\*\//g,'').includes('delay_ms(1)')).length,1);assert(normal.some(e=>e.detail.includes('previous_sign[0/1]都归0')));assert(protect.some(e=>e.detail.includes('command=0均不进入')));cases+=5;evidence[id]={normal,protect};}
});
await check('R16','TX完整发送不能证明对端收到，未连接仍本机发完',()=>{
 for(const id of ['u02','c01','f08','u03'])for(const scenario of ['single','disconnected']){const es=uart(id,{scenario});const end=es.find(e=>e.eot);assert(end);assert(end.time>=10e6/9600);assert(!es.some(e=>e.where.startsWith('对端收到')||e.where.includes('已到达对端')));cases++;}evidence.R16=uart('c01',{scenario:'disconnected'}).slice(-2);
});
await check('R17','手敲清单三栏与真实源码一致',async()=>{
 const base=path.join(root,'手敲工程'),cache=new Map();
 const readText=async rel=>{if(!cache.has(rel))cache.set(rel,await fs.readFile(path.join(base,rel),'utf8'));return cache.get(rel);};
 let anchors=0,copies=0,tokens=0,courses=0;
 for(const c of course){
  const plan=c.handwritePlan;if(!plan)continue;
  courses++;
  for(const key of ['new','copy','read','tokens'])assert(Array.isArray(plan[key]),c.id+' 清单缺 '+key+' 栏');
  for(const item of plan.new){
   assert(['whole','core','measure'].includes(item.scope),c.id+' scope 非法：'+item.scope);
   const lines=(await readText(item.file)).split('\n');
   for(const a of item.anchors){
    anchors++;
    const actual=(lines[a.line-1]||'').trim(),declared=a.code.replace(/\.\.\.$/,'');
    assert.equal(actual.startsWith(declared),true,c.id+' '+item.file+' 第'+a.line+'行与锚点不符：实际「'+actual.slice(0,48)+'」');
    assert.equal(a.code.length<=96,true,c.id+' 锚点过长，会撑破清单格子');
   }
  }
  for(const item of plan.copy){
   const total=(await readText(item.file)).split('\n').length;
   const m=/^(\d+)(?:-(\d+))?$/.exec(item.lines);
   assert(m,c.id+' 照抄行范围格式错误：'+item.lines);
   const first=Number(m[1]),last=Number(m[2]||m[1]);
   assert(first>=1&&last<=total&&first<=last,c.id+' 照抄范围越界 '+item.lines+' / 共'+total+'行');
   assert.equal(last-first+1,item.count,c.id+' 照抄行数与范围不符：'+item.label);
   copies++;
  }
  for(const t of plan.tokens){
   tokens++;
   const header=await readText(c.practice+'/ti_msp_dl_config.h');
   assert(header.includes('#define '+t.name),c.id+' 读表名字不在生成头里：'+t.name);
   assert(t.hits>0,c.id+' 读表名字在源码里根本没被用到：'+t.name);
  }
 }
 assert(courses>=50,'有手敲清单的课程太少：'+courses);
 assert(anchors>=100&&copies>=140&&tokens>=100,anchors+'/'+copies+'/'+tokens);
 cases++;evidence.R17={courses,anchors,copies,tokens};
});
await check('R18','符号跳转：切到对应文件、命中行范围、激光红、任意键恢复且不改草稿',async()=>{
 for(const [id,sym] of [['i01','gpio_release'],['z01','gpio_output'],['car03','MOTOR_STBY_PIN'],['u02','UART0_BasicSend']]){
  const c=course.find(x=>x.id===id);await render(c);
  const chips=[...document.querySelectorAll('.plan-jump.plan-symbol')].filter(b=>b.textContent.trim()===sym);
  assert(chips.length,id+' 清单里没有 '+sym+' 的符号按钮');
  const chip=chips[0],from=Number(chip.getAttribute('data-from')),to=Number(chip.getAttribute('data-to'));
  assert(from>0&&to>=from,id+' '+sym+' 的跳转行范围非法：'+from+'..'+to);
  const key=chip.getAttribute('data-key'),expectFile=practice.projects[c.practice].files.find(f=>f.key===key);
  assert(expectFile,id+' '+sym+' 的 data-key 不在本工程文件里：'+key);
  const draft=document.querySelector('#code-draft'),valueBefore=draft?draft.value:null;
  chip.dispatchEvent(new dom.Event('click',{bubbles:true}));await settle();await advance(1);
  assert.equal(document.querySelector('#reference-name').textContent,expectFile.name,id+' 点击后参考区应切到 '+expectFile.name);
  const spots=[...document.querySelectorAll('#reference-code .code-line.code-spot')].map(e=>Number(e.dataset.line));
  assert.equal(spots.length,to-from+1,id+' '+sym+' 变红的行数应为 '+(to-from+1)+'，实际 '+spots.length);
  assert.equal(spots[0],from,id+' 红色起始行应为 '+from+'，实际 '+spots[0]);
  assert.equal(spots.at(-1),to,id+' 红色结束行应为 '+to+'，实际 '+spots.at(-1));
  assert(document.querySelector('#reference-code').classList.contains('code-spotting'),id+' 参考区应进入定位态');
  assert((document.querySelector('#spot-status')?.textContent||'').includes('按任意键'),id+' 必须提示按任意键退出');
  if(draft&&!draft.disabled)assert(draft.readOnly===true,id+' 定位期间草稿必须临时只读，否则任意键会覆盖已打代码');
  document.dispatchEvent(new dom.Event('keydown',{bubbles:true}));await settle();await advance(1);
  assert.equal(document.querySelectorAll('#reference-code .code-line.code-spot').length,0,id+' 按键后红行必须全部恢复原色');
  assert(!document.querySelector('#reference-code').classList.contains('code-spotting'),id+' 按键后参考区应退出定位态');
  assert.equal(document.querySelector('#spot-status').textContent,'',id+' 按键后提示应清空');
  if(draft&&!draft.disabled)assert(!draft.readOnly,id+' 按键后草稿必须解除只读');
  assert.equal(draft?draft.value:null,valueBefore,id+' 整个定位过程不得改动草稿内容');
  evidence['R18-'+id]={symbol:sym,file:expectFile.name,from,to};
  cases++;
 }

 // 同一段真实源码在四种草稿中的定位：有保护但绝不猜错选择区间。
 for(const scenario of ['empty','unique','duplicate','modified']){
  const c=by('z01');await render(c);
  const chip=[...document.querySelectorAll('.plan-jump.plan-symbol')].find(b=>b.textContent.trim()==='gpio_output');
  const from=Number(chip.dataset.from),to=Number(chip.dataset.to),key=chip.dataset.key;
  const file=practice.projects[c.practice].files.find(f=>f.key===key);
  const fragment=file.code.split('\n').slice(from-1,to).join('\n');
  const draft=document.querySelector('#code-draft');
  const value=scenario==='empty'?'':scenario==='unique'?'// own prefix\n'+fragment:scenario==='duplicate'?fragment+'\n'+fragment:'// rewritten by learner\nvoid gpio_output(void) { /* own work */ }';
  draft.value=value;draft.readOnly=false;draft.setSelectionRange(0,0);draft.scrollTop=41;
  const callsBefore=apiCalls.filter(p=>p.startsWith('/api/draft')).length;
  chip.dispatchEvent(new dom.Event('click',{bubbles:true}));await settle();
  assert.equal(draft.readOnly,true,scenario+' 定位期间必须只读');
  assert.equal(draft.value,value,scenario+' 定位不能改内容');
  if(scenario==='unique'){assert.equal(draft.selectionStart,'// own prefix\n'.length);assert.equal(draft.selectionEnd,value.length);}
  else{assert.equal(draft.selectionStart,0,scenario+' 不猜选区');assert.equal(draft.selectionEnd,0);assert(document.querySelector('#spot-status').textContent.includes('未找到唯一'));}
  const event=new dom.Event('keydown',{bubbles:true,cancelable:true});document.dispatchEvent(event);await settle();
  assert(event.defaultPrevented,scenario+' 退出按键不可输入草稿');assert.equal(draft.readOnly,false);assert.equal(draft.value,value);assert.equal(draft.scrollTop,41);
  assert.equal(apiCalls.filter(p=>p.startsWith('/api/draft')).length,callsBefore,scenario+' 定位退出不得发起草稿保存');
  evidence['R18-draft-'+scenario]={unchanged:true,correctSelection:true,exitKeyConsumed:true};cases++;
 }

});
await check('R19','按键退出定位后页面与两个代码区都不许移动',async()=>{
 for(const [id,sym] of [['i01','gpio_release'],['z01','gpio_output']]){
  const c=course.find(x=>x.id===id);await render(c);
  const chip=[...document.querySelectorAll('.plan-jump.plan-symbol')].find(b=>b.textContent.trim()===sym);
  assert(chip,id+' 找不到 '+sym+' 按钮');
  const ref=document.querySelector('#reference-code'),draft=document.querySelector('#code-draft');
  // 离线 DOM 的 scrollIntoView 是空桩。临时让它真的把参考区滚到落点，
  // 这样"停在落点"才有可观测的值，否则 0 和 0 分不出真假。
  const realScroll=dom.HTMLElement.prototype.scrollIntoView;
  dom.HTMLElement.prototype.scrollIntoView=function(){
   const pane=this.closest&&this.closest('#reference-code');
   if(pane){pane.scrollTop=260;pane.scrollLeft=12;}
  };
  // 模拟浏览器在 setSelectionRange 时把 textarea 滚到顶部；正确实现必须把这个位置保护住。
  const realSel=dom.HTMLTextAreaElement.prototype.setSelectionRange;
  dom.HTMLTextAreaElement.prototype.setSelectionRange=function(a,b){this.scrollTop=0;return realSel.call(this,a,b);};
  context.scrollY=120;
  if(ref){ref.scrollTop=0;ref.scrollLeft=0;}
  if(draft)draft.scrollTop=77;
  const valueBefore=draft?draft.value:null;
  chip.dispatchEvent(new dom.Event('click',{bubbles:true}));await settle();await advance(1);
  // 落点：参考区在 260/12，手敲区被 setSelectionRange 顶掉后应被还原成 77，页面留在 120
  assert.equal(ref?ref.scrollTop:0,260,id+' 落点后参考区应停在目标行，实际 '+(ref?ref.scrollTop:0));
  assert.equal(ref?ref.scrollLeft:0,12,id+' 落点后参考区横向位置应保留');
  if(draft)assert.equal(draft.scrollTop,77,id+' setSelectionRange 顶掉的手敲区滚动必须被还原，实际 '+draft.scrollTop);
  assert.equal(context.scrollY,120,id+' focus 不许把页面带走到手敲区，实际 '+context.scrollY);
  dom.HTMLElement.prototype.scrollIntoView=realScroll;
  dom.HTMLTextAreaElement.prototype.setSelectionRange=realSel;
  document.dispatchEvent(new dom.Event('keydown',{bubbles:true}));await settle();await advance(1);
  assert.equal(document.querySelectorAll('#reference-code .code-line.code-spot').length,0,id+' 按键后红行必须复原');
  // 退出只摘颜色：参考区、手敲区、页面全都停在落点，一个像素都不许退回点击前
  assert.equal(ref?ref.scrollTop:0,260,id+' 按键后参考区必须停在落点行，实际 '+(ref?ref.scrollTop:0));
  assert.equal(ref?ref.scrollLeft:0,12,id+' 按键后参考区横向位置必须停在落点');
  if(draft)assert.equal(draft.scrollTop,77,id+' 按键后手敲区必须停在落点，实际 '+draft.scrollTop);
  assert.equal(context.scrollY,120,id+' 按键后页面不许跳回去，实际 '+context.scrollY);
  assert.equal(draft?draft.value:null,valueBefore,id+' 按键不得改动草稿');
  cases++;evidence['R19-'+id]={refTop:ref?ref.scrollTop:0,draftTop:draft?draft.scrollTop:0,pageY:context.scrollY};
 }
});
await check('R20','手敲区叠层高亮与文本实时一致且滚动同步',async()=>{
 for(const id of ['i01','z02','car04']){
  const c=course.find(x=>x.id===id);
  if(!c||!c.practice)continue;
  await render(c);
  const draft=document.querySelector('#code-draft'),pre=document.querySelector('#draft-highlight');
  assert(draft&&pre,id+' 手敲区缺 textarea 或高亮层');
  assert(pre.getAttribute('aria-hidden')==='true',id+' 高亮层必须对读屏隐藏');
  draft.disabled=false;draft.readOnly=false;
  const sample='int main(void)\n{\n    /* 注释 */\n    gpio_release(GPIOB, SCL);\n    return 0x1F;\n}\n';
  draft.value=sample;draft.setSelectionRange(sample.length,sample.length);
  draft.dispatchEvent(new dom.Event('input',{bubbles:true}));
  await settle();await advance(16);await settle();
  // 高亮层现在带行号列：每一行是「行号 + 该行代码」，按行剥掉行号再比
  const gutters=[...pre.querySelectorAll('.ano-gutter')].map(g=>g.textContent);
  const body=pre.textContent.split('\n').map((row,i)=>gutters[i]&&row.startsWith(gutters[i])?row.slice(gutters[i].length):row).join('\n');
  assert.equal(body,sample,id+' 剥掉行号列后，高亮层文本必须和 textarea 完全一致');
  assert.equal(gutters.length,sample.split('\n').length,id+' 行号个数必须等于草稿行数');
  assert.deepEqual(gutters.map(Number),sample.split('\n').map((_,i)=>i+1),id+' 行号必须是 1..N 连续');
  assert(/syntax-(comment|keyword|number)/.test(pre.innerHTML),id+' 高亮层必须真的按语法着色');
  assert(!/code-line|line-number/.test(pre.innerHTML),id+' 高亮层不许复用参考区的 .code-line，否则和光标错位');
  pre.scrollTop=0;pre.scrollLeft=0;
  draft.scrollTop=42;draft.scrollLeft=8;
  draft.dispatchEvent(new dom.Event('scroll',{bubbles:false}));
  await settle();
  assert.equal(pre.scrollTop,42,id+' 高亮层竖向滚动必须跟随 textarea');
  assert.equal(pre.scrollLeft,8,id+' 高亮层横向滚动必须跟随 textarea');
  cases++;
 }
});
await check('R21','手敲区自动补齐：候选、接受、括号、Esc 与 Tab 互斥',async()=>{
 const c=course.find(x=>x.id==='i01');await render(c);
 const draft=document.querySelector('#code-draft'),box=document.querySelector('#draft-suggest');
 assert(draft&&box,'手敲区缺补全弹层');
 draft.disabled=false;draft.readOnly=false;
 const typeInto=(text)=>{draft.value=text;draft.setSelectionRange(text.length,text.length);draft.dispatchEvent(new dom.Event('input',{bubbles:true}));};
 const press=(k)=>{const e=new dom.Event('keydown',{bubbles:true});Object.assign(e,{key:k,preventDefault(){},stopImmediatePropagation(){}});draft.dispatchEvent(e);};
 // 1) 前缀命中本工程真实标识符才会弹
 typeInto('gpio_rel');await settle();await advance(16);await settle();
 assert.equal(box.hidden,false,'输入 gpio_rel 后应弹出候选');
 const names=[...box.querySelectorAll('li>span')].map(x=>x.textContent);
 assert(names.some(x=>x.startsWith('gpio_release')),'候选应包含本工程真实函数 gpio_release，实际：'+names.slice(0,6).join(','));
 assert(box.querySelectorAll('li[role="option"]').length>=1,'候选必须是 role=option');
 assert(box.querySelector('li[aria-selected="true"]'),'必须有一个默认选中项');
 // 2) Enter 接受；函数要自动补一对括号，光标停在括号中间
 press('Enter');await settle();await advance(16);await settle();
 assert(draft.value==='gpio_release()','接受后文本应为 gpio_release()，实际 '+JSON.stringify(draft.value));
 assert.equal(draft.selectionStart,13,'函数候选的光标应停在括号中间，实际 '+draft.selectionStart);
 assert.equal(box.hidden,true,'接受后弹层必须关闭');
 // 3) 弹层关闭后 Tab 仍保持原来的插入 4 空格
 draft.setSelectionRange(draft.value.length,draft.value.length);
 press('Tab');await settle();
 assert(draft.value==='gpio_release()    ','无弹层时 Tab 必须插入 4 空格，实际 '+JSON.stringify(draft.value));
 // 4) Esc 关闭且不改文本
 typeInto('DL_');await settle();await advance(16);await settle();
 const shownForDl=!box.hidden,textBeforeEsc=draft.value;
 assert(shownForDl,'输入 DL_ 后应弹出候选');
 press('Escape');await settle();
 assert.equal(box.hidden,true,'Esc 必须关闭弹层');
 assert.equal(draft.value,textBeforeEsc,'Esc 不许改动文本');
 // 5) 定位锁定期间不弹
 draft.readOnly=true;typeInto('gpio_rel');await settle();await advance(16);await settle();
 assert.equal(box.hidden,true,'readOnly 期间不许弹候选');
 draft.readOnly=false;
 cases++;evidence.R21={candidates:names.slice(0,8),accepted:draft.value};
});
await check('COMMON','52课逐事件绘制/回退，参数保存并暂停恢复，身份与数据保护',async()=>{
 async function defaultLegacyControls(c){
  const defaults={'#model-ack':true,'#model-i2c-target':true,'#model-can-ack':true,'#model-can-payload':0,'#model-mode':0,'#model-spi-ready':false,'#model-log':'ready','#model-motor-branch':'normal','#model-cycle':'action','#model-target':10,'#model-kp':30,'#model-ki':c.id==='car13'?0:5,'#model-load':2,'#model-adc':50,'#model-feed':c.id==='w01'?50:c.id==='w02'?700:300};
  for(const [selector,value]of Object.entries(defaults))if(document.querySelector(selector))await change(selector,value);
  if(document.querySelector('#model-byte'))await change('#model-byte',c.animation==='spi'?(['c05','c06'].includes(c.id)?1:90):c.id==='c03'?1:c.id==='c04'?0:85);
 }
 for(const c of course.filter(c=>c.animation)){await render(c);let count=0;if(engine.supports(c)){await click('[data-ss="reset"]');const es=uart(c.id);for(let index=0;index<es.length;index++){const expected=es[index];const snap=engine.snapshot();assert.equal(snap.index,index);assertHealthy(c);if(index<es.length-1)await click('[data-ss="next"]');count++;}await engine.flush();}else{await click('[data-pr="model-reset"]');await defaultLegacyControls(c);if(['car13','car14'].includes(c.id))await change('#model-cycle','action');const es=context.LegacyAnimationTest.events();for(let index=0;index<(es.length||8);index++){const before=JSON.stringify(context.LegacyAnimationTest.snapshot());await click('[data-pr="model-next"]');assertHealthy(c);await click('[data-pr="model-prev"]');assert.equal(JSON.stringify(context.LegacyAnimationTest.snapshot()),before);await click('[data-pr="model-next"]');count++;}await run('legacyPersist()');}
  const saved=JSON.stringify(run(`node('${c.id}').animation||node('${c.id}').legacyAnimation`));await render(c);assert(saved);assert.equal(engine.supports(c)?engine.snapshot().paused:!context.LegacyAnimationTest.isPlaying(),true);assert(!run(`node('${c.id}').verification?.hardware`));coverage.push({id:c.id,project:c.practice||c.sourceFile,eventsChecked:count,sourceAnchors:c.teaching.animationDepth.anchors.length,restoredPaused:true});cases++;
 }
 assert.equal(coverage.length,52);assert.equal(course.length,70);assert.equal(Object.keys(practice.projects).length,56);assert.equal(course.reduce((n,c)=>n+c.steps.length,0),559);
 const identities=await read('scripts/curriculum_identity.json');
 assert.deepEqual(course.map(c=>({id:c.id,steps:c.steps.map(s=>s.key),practice:c.practice||null,pre:c.teaching.prerequisites})),identities.courses,'逐课身份/步骤/工程/前置不得错位');
 assert.deepEqual(Object.fromEntries(Object.entries(practice.projects).map(([id,p])=>[id,p.files.map(f=>({key:f.key,name:f.name,role:f.role}))])),identities.projects,'文件键/路径/角色不得错位');
 // The user can keep learning in a different browser while this offline suite runs.
 // All API calls in this VM are handled by __api above; none reach the real server.
 assert(!apiCalls.some(p=>/^https?:/.test(p)));const after=hash(await fs.readFile(protectedPath));
 evidence.formalDataObservation={beforeHash:protectedHash,afterHash:after,unchanged:after===protectedHash,isolatedMockApi:true,interpretation:after===protectedHash?'观察期间正式文件无变化':'观察期间正式文件存在并行更新；本测试只读正式文件，所有写请求由内存mock处理，不将外部活动误报为测试写入'};
});
await check('MIGRATION','旧动画回到安全起点，已有完成/笔记/草稿键保留',async()=>{
 for(const id of ['c02','f07']){const c=by(id);await render(c);run('stopLessonAnimation()');await settle();run(`Object.assign(freshNode('${id}',state),{status:'done',note:'保留笔记',checks:['v2-goal'],codeFile:'preserved',animation:{schema:1,index:23,fraction:.4,options:{}},legacyAnimation:{schema:1,model:{lesson:'${id}',family:'gpio',index:23},undo:[]}})`);await render(c);assert.equal(engine.supports(c)?engine.snapshot().index:run('model.index'),0);const n=run(`node('${id}')`);assert.equal(n.status,'done');assert.equal(n.note,'保留笔记');assert.equal(n.codeFile,'preserved');cases++;}
});
run('stopLessonAnimation()');await settle();
const report={at:new Date().toISOString(),passed:results.filter(x=>x.pass).length,total:results.length,scenarioChecks:cases,animatedCourses:coverage.length,results,coverage,evidence,errors,productionRecordUnchanged:hash(await fs.readFile(protectedPath))===protectedHash,browserVerified:false,hardwareVerified:false,scope:'确定性离线DOM交互与针对R01～R16的语义断言；浏览器画面另验，不冒充实物'};
await fs.mkdir(path.join(root,'验证/动画整改20261028'),{recursive:true});
const reportPath=path.join(root,'验证/动画整改20261028/语义验收.json');
const prior=await fs.readFile(reportPath,'utf8').catch(()=>null);
if(prior)await fs.writeFile(path.join(root,'验证/动画整改20261028/语义验收.json.prev'),prior,'utf8');
await fs.writeFile(reportPath,JSON.stringify(report,null,2),'utf8');await fs.writeFile(path.join(root,'验证/动画整改20261028/文字边界输入.json'),JSON.stringify([...textBoxes.values()],null,2));console.log(`专项 ${report.passed}/${report.total}；${cases} 个情景断言；${coverage.length}课`);if(report.passed!==report.total)process.exitCode=1;
