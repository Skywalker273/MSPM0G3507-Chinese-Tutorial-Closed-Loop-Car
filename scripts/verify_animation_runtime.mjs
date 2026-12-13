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
let now=0,nextId=1,raf=new Map(),timers=new Map();const errors=[],apiCalls=[],textBoxes=new Map();
function schedule(fn,delay,interval=false){const id=nextId++;timers.set(id,{fn,at:now+Math.max(1,Number(delay)||1),interval:interval?Math.max(1,Number(delay)||1):0});return id;}
const context=vm.createContext({document,console,structuredClone,URL,Blob,Date,Math,JSON,Set,Map,Promise,Number,String,Boolean,Object,Array,RegExp,performance:{now:()=>now},requestAnimationFrame:fn=>{const id=nextId++;raf.set(id,fn);return id;},cancelAnimationFrame:id=>raf.delete(id),setTimeout:(fn,d)=>schedule(fn,d),clearTimeout:id=>timers.delete(id),setInterval:(fn,d)=>schedule(fn,d,true),clearInterval:id=>timers.delete(id),matchMedia:()=>({matches:false,addEventListener(){}}),navigator:{clipboard:{writeText:async()=>{}}},location:{hash:'#home',href:'http://offline.invalid/#home'},localStorage:{getItem:()=>null,setItem(){}},__data:input});
context.window=context;context.globalThis=context;context.addEventListener=()=>{};context.scrollTo=()=>{};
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
const results=[];let scenes=0,frames=0;
async function check(name,fn){try{await fn();results.push({name,pass:true});console.log('✓ '+name);}catch(e){results.push({name,pass:false,error:e.stack});console.log('✗ '+name+': '+e.message);}}
await check('每个可播放课程在真实DOM选择器下装载、播放、暂停、单步及回退',async()=>{
 for(const c of runCourses){if(!c.animation&&!context.PeripheralScenes.supports(c))continue;await render(c);if(context.SignalEngine.supports(c)){
   assert(document.querySelector('#ss-diagram svg'),c.id);await change('#ss-speed',3);const before=context.SignalEngine.snapshot().index;await click('[data-ss="play"]');await advance(1900);frames+=19;await click('[data-ss="play"]');const after=context.SignalEngine.snapshot().index;assert(after>before,c.id+' RAF never advanced');await click('[data-ss="next"]');await click('[data-ss="prev"]');
  }else{
   assert(document.querySelector('#model-canvas svg'),c.id);await change('#model-speed',3);const before=run('model.index');await click('[data-pr="model-play"]');await advance(1200);frames+=12;await click('[data-pr="model-play"]');assert(run('model.index')!==before||['encoder','power'].includes(c.animation),c.id+' timer never advanced');await click('[data-pr="model-next"]');await click('[data-pr="model-prev"]');
  }assertHealthy(c);scenes++;
 }
});
await check('UART所有可选短情景及FIFO开关运行至终点，并能重置恢复',async()=>{
 for(const c of runCourses.filter(c=>context.SignalEngine.supports(c))){await render(c);const select=document.querySelector('#ss-scenario'),scenarios=select?[...select.options].map(o=>o.value):['single'];const modes=document.querySelector('#ss-fifo')?[false,true]:[null];
  for(const scenario of scenarios)for(const fifo of modes){
   if(select)await change('#ss-scenario',scenario);if(fifo!==null)await change('#ss-fifo',fifo);await change('#ss-speed',3);
   await click('[data-ss="play"]');let ticks=0;while(document.querySelector('#ss-play').getAttribute('aria-label')==='暂停动画'&&ticks<800){await advance(100);ticks++;}frames+=ticks;assert(ticks<800,c.id+'/'+scenario+' never ended');assertHealthy(c);scenes++;
   await click('[data-ss="reset"]');const reset=context.SignalEngine.snapshot();assert.equal(reset.index,0,c.id);assert.equal(reset.fraction,0,c.id);assert.equal(document.querySelector('#ss-speed').value,String(reset.options.speed));
  }
 }
});
await check('既有外设所有离散事件可逐步绘制，W25Q64课程固定Mode0',async()=>{
 for(const c of runCourses.filter(c=>c.animation&&!context.SignalEngine.supports(c))){await render(c);
  if(c.animation==='spi'){assert(!document.querySelector('#model-mode'));assert(document.querySelector('#section-principle')?.textContent.includes('本课固定 Mode0'));}
  const count=run('modelEvents().length')||40;for(let i=0;i<count+1;i++){await click('[data-pr="model-next"]');assertHealthy(c);}scenes++;
 }
});
await check('所有动画暂停位置、参数及理解/编译/硬件记录互不混淆',async()=>{for(const c of runCourses.filter(c=>c.animation)){await render(c);if(context.SignalEngine.supports(c)){await click('[data-ss="next"]');await context.SignalEngine.flush();}else{await click('[data-pr="model-next"]');await run('legacyPersist()');}await settle();const n=run(`node(${JSON.stringify(c.id)})`);assert(!n.verification?.hardware,c.id);assert.notEqual(n.status,'done',c.id);assert((n.animation||n.legacyAnimation)?.paused,c.id);}});
await check('UART每条移动路径使用明确部件名，所有端点与实际图中部件一致',()=>{
 const engine=context.SignalEngine;assert.equal(typeof engine.layoutFor,'function');assert.equal(typeof engine.transferRoute,'function');
 for(const c of course.filter(c=>engine.supports(c)))for(const scenario of ['single','two','full','rx','framing','overrun','ring-full'])for(const fifo of [false,true]){
  const options={byte:165,scenario,fifo},events=engine.buildEvents(c,options,practice.projects[c.practice]);
  for(const ev of events){const transfer=engine.transferRoute(ev);if(!transfer)continue;const nodes=engine.layoutFor(c,options,ev).nodes;
   assert(['byte','bit','status','notification'].includes(transfer.type),c.id+'/'+ev.id);
   for(const id of transfer.route)assert(nodes[id],c.id+'/'+ev.label+' targets missing node '+id);
   for(const fraction of [0,.25,.5,.75,1]){const p=engine.routePosition(c,options,ev,fraction);assert(p&&p.length===2&&p.every(Number.isFinite),c.id+'/'+ev.label+' invalid path position');}
   const start=engine.routePosition(c,options,ev,0),end=engine.routePosition(c,options,ev,1),first=nodes[transfer.route[0]],last=nodes[transfer.route.at(-1)];
   assert(Math.hypot(start[0]-first.cx,start[1]-first.cy)<.1,c.id+' wrong start');assert(Math.hypot(end[0]-last.cx,end[1]-last.cy)<.1,c.id+' wrong destination');
   if(transfer.type==='status')assert.equal(transfer.route.at(-1),'cpu','状态应读取回CPU');
  }
 }
});
await check('回显、软件队列回发及软件GPIO发送各自进入正确发送通路',()=>{
 const engine=context.SignalEngine;
 for(const c of course.filter(c=>engine.supports(c))){const kind=engine.kind(c),events=engine.buildEvents(c,{byte:85,scenario:'single'},practice.projects[c.practice]);
  if(kind==='irq'||kind==='ring'){
   const tx=events.find(e=>/transmitData|uart_try_put/.test(e.code));assert(tx,c.id);const route=engine.transferRoute(tx);assert(route.route.includes('txWrite'),c.id+' 回发必须写TXDATA');assert(route.route.includes('txBuffer'),c.id+' 回发必须进入发送缓存');assert(!route.route.includes('rxPin'),c.id+' 回发不应进入RX引脚');assert(!route.route.includes('rxRead'),c.id+' 回发不应写RXDATA');
  }
  if(kind==='soft-tx'||kind==='soft-rx')for(const e of events){const t=engine.transferRoute(e);if(!t)continue;assert(!t.route.some(id=>/txWrite|txBuffer|rxBuffer|rxRead/.test(id)),c.id+' 软件收发不应使用UART寄存器');}
  if(kind==='soft-tx')assert(events.some(e=>e.bit===0&&engine.transferRoute(e)?.route.at(-1)==='txPin'),c.id);
 }
});
await check('UART DMA配置没有假字节，真正接收仅沿固定RXDATA到数组路径',()=>{
 const engine=context.SignalEngine,c=course.find(c=>c.id==='c02'),events=engine.buildEvents(c,{},practice.projects[c.practice]);assert(!events[0].transfer);assert(!events[1].transfer);
 const read=events.filter(e=>e.transfer?.type==='byte'&&e.transfer?.route.includes('dma')&&e.transfer?.route.includes('rxBuffer')),write=events.filter(e=>e.transfer?.route[0]==='dma'&&e.transfer?.route.at(-1)==='buffer');assert.equal(read.length,4);assert.equal(write.length,4);
 assert(events.every(e=>!e.transfer?.route.includes('txWrite')));assert.equal(events.at(-1).remaining,0);
});
await check('UART的0和最大值、I²C实物选项、SPI固定模式与看门狗默认情景正确',async()=>{
 if(!requestedCourse||requestedCourse==='u02'){const c=course.find(c=>c.id==='u02');await render(c);for(const byte of [0,255]){await change('#ss-byte',byte);await click('[data-ss="next"]');assert.equal(context.SignalEngine.snapshot().options.byte,byte);assertHealthy(c);}}
 if(!requestedCourse||requestedCourse==='i01'){const c=course.find(c=>c.id==='i01');await render(c);assert(document.querySelector('#model-ack'));assert(run('modelEvents().length')>0);assertHealthy(c);}
 if(!requestedCourse||requestedCourse==='s01'){const c=course.find(c=>c.id==='s01');await render(c);assert(!document.querySelector('#model-mode'));assert(run('modelEvents().length')>0);assertHealthy(c);}
 for(const [id,value] of [['d04','300'],['w01','50'],['w02','700']]){if(requestedCourse&&id!==requestedCourse)continue;await render(course.find(c=>c.id===id));assert.equal(document.querySelector('#model-feed').value,value,id+' default feeding scene');assertHealthy({id});}
});
await check('外设动画区分数据搬运、控制和通知，显式路径没有未知端点',async()=>{
 assert(context.LegacyAnimationTest,'Missing legacy diagnostics');for(const c of runCourses.filter(c=>c.animation&&!context.SignalEngine.supports(c))){await render(c);const count=context.LegacyAnimationTest.events().length||24;for(let i=0;i<count;i++){const flow=context.LegacyAnimationTest.flow();assert(['data','control','signal','derived','notification'].includes(flow.kind),c.id+' unknown flow kind');assert(flow.labels[flow.from]&&flow.labels[flow.to],c.id+' wrong flow endpoint');assert(flow.fromNodeId&&flow.toNodeId,c.id+' unnamed endpoints');assert(flow.why&&flow.why!=='undefined',c.id+' missing reason');await click('[data-pr="model-next"]');}}
});
await check('拖动时间轴、暂停及减少动画选项保持状态同步',async()=>{
 const c=course.find(c=>c.id==='u02');await render(c);await click('[data-ss="reset"]');
 await change('#ss-granularity','bit');await change('#ss-speed',2);await click('[data-ss="play"]');
 const timeline=document.querySelector('#ss-timeline');timeline.value='3.25';timeline.dispatchEvent(new dom.Event('input',{bubbles:true}));await settle();
 let position=context.SignalEngine.snapshot();assert.equal(position.index,3);assert.equal(position.fraction,.25);assert.equal(document.querySelector('#ss-play').getAttribute('aria-label'),'播放动画');
 await advance(1000);assert.equal(context.SignalEngine.snapshot().index,position.index);assert.equal(context.SignalEngine.snapshot().fraction,position.fraction);
 run('state.profile.reduceMotion=true');await click('[data-ss="next"]');assertHealthy(c);run('state.profile.reduceMotion=false');
 await click('[data-ss="play"]');await click('[data-ss="reset"]');await advance(1000);position=context.SignalEngine.snapshot();assert.equal(position.index,0);assert.equal(position.fraction,0);
});
await check('GPIO对应实际初始化源码，QEI仅在新反向边沿通知CPU',async()=>{
 for(const id of ['z01','f07']){await render(course.find(c=>c.id===id));await click('[data-pr="model-reset"]');const events=context.LegacyAnimationTest.events();
  if(id==='z01'){assert(events.some(e=>e.code.includes('DOUTTGL31_0')));assert(!events.some(e=>e.code.includes('DOUTSET31_0')));}
  else{assert(events.some(e=>e.code.includes('DL_GPIO_clearPins')),'f07 必须有预装低电平初值的 clearPins');
   assert(events.some(e=>e.gpio&&e.gpio.pb22===0&&e.gpio.ledOn===false),'PB22 低电平时蓝灯必须是灭的');
   assert(events.some(e=>e.gpio&&e.gpio.pb22===1&&e.gpio.ledOn===true),'PB22 高电平时蓝灯才亮（共阴极）');
   assert(!events.some(e=>/低电平使蓝灯亮|低电平.{0,4}点亮/.test((e.detail||'')+(e.label||''))),'共阴极RGB不能写成低电平点亮');}
 }
 await render(course.find(c=>c.id==='g06'));await click('[data-pr="model-reset"]');await click('[data-pr="model-next"]');assert(!/^case DL_TIMER_IIDX_DIR_CHANGE:/m.test(document.querySelector('#model-code').textContent));
 const count=run('model.count');await click('[data-pr="encoder-reverse"]');assert.equal(run('model.count'),count);assert(!run('model.justDirectionChanged'));
 await click('[data-pr="model-next"]');assert(run('model.justDirectionChanged'));assert(/^case DL_TIMER_IIDX_DIR_CHANGE:/m.test(document.querySelector('#model-code').textContent));
 await click('[data-pr="model-next"]');assert(!run('model.justDirectionChanged'));
});
await check('每课底层导读能定位完整源码的真实行，含RTOS无独立工程回退',async()=>{
 for(const c of runCourses.filter(c=>c.animation)){await render(c);const d=c.teaching.animationDepth;assert(document.querySelector('#animation-depth'),c.id);document.querySelector('#animation-depth').open=true;assert.equal(document.querySelectorAll('[data-action="depth-source"]').length,d.anchors.length,c.id);
  for(let i=0;i<d.anchors.length;i++){await click('[data-action="depth-source"][data-index="'+i+'"]');const a=d.anchors[i],highlight=document.querySelector(a.fileKey?'#reference-code .ss-source-highlight':'#lesson-official-source .ss-source-highlight');assert(highlight,c.id+'/'+a.symbol+' no source highlight');assert(highlight.textContent.includes(a.code),c.id+'/'+a.symbol+' wrong source line');}
 }
});
await check('核验过程中未修改正式学习档案',async()=>{assert.equal(hash(await fs.readFile(protectedPath)),protectedHash);});
run('stopLessonAnimation()');await settle();
const report={at:new Date().toISOString(),courseFilter:requestedCourse,environment:'离线DOM解析器及虚拟时钟；没有使用浏览器或真实开发板',playableCourses:runCourses.filter(c=>c.animation||context.PeripheralScenes.supports(c)).map(c=>c.id),passed:results.filter(x=>x.pass).length,total:results.length,sceneRuns:scenes,virtualFrameBatches:frames,results,errors,productionRecordUnchanged:hash(await fs.readFile(protectedPath))===protectedHash};
await fs.writeFile(path.join(root,'验证/动画运行核验'+reportSuffix+'.json'),JSON.stringify(report,null,2));console.log(`运行核验 ${report.passed}/${report.total}，场景 ${scenes}`);if(report.passed!==report.total)process.exitCode=1;
await fs.writeFile(path.join(root,'验证/动画文字边界输入'+reportSuffix+'.json'),JSON.stringify([...textBoxes.values()],null,2));
