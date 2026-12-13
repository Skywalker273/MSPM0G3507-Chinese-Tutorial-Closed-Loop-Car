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

const owned=course.filter(c=>c.animation&&!context.SignalEngine.supports(c)&&!context.PeripheralScenes.supports(c));let checks=0;const results=[],coverage=[];
const writeReport=async()=>{await fs.mkdir(path.join(root,'验证'),{recursive:true});await fs.writeFile(path.join(root,'验证/核心外设深度核验.json'),JSON.stringify({passed:results.filter(r=>r.pass).length,total:results.length,courseCount:owned.length,courseIds:owned.map(c=>c.id),coverage,results,boundaries:['逐事件播放/回退重建同一模型','W25Q64实物课固定SPI Mode0，命令与三字节ID分开','GY-521的I2C地址ACK/NACK及重复起始','ADC输入0/50/100%','WWDT服务0/125/300/500/700ms','PI连续150周期限幅300与每拍变化≤10','官方源码和实物驱动源码定位','改参数暂停保持画面/代码一致','正式学习档案哈希不变'],errors,realBoardVerified:false},null,2),'utf8');};
process.on('uncaughtException',async error=>{results.push({name:'未捕获运行或断言错误',pass:false,error:error.stack});await writeReport();console.error(error.stack);process.exitCode=1;});
const test=(name,fn)=>{try{fn();checks++;results.push({name,pass:true});console.log('PASS '+name);}catch(error){results.push({name,pass:false,error:error.stack});throw error;}};
for(const c of owned){
 await render(c);await click('[data-pr="model-reset"]');
 coverage.push({id:c.id,family:c.animation,practice:c.practice,defaultEventCount:context.LegacyAnimationTest.events().length||null,sourceFiles:practice.projects[c.practice].files.filter(f=>/\.[ch]$/.test(f.name)).map(f=>f.name),variants:[]});
 const choices=[null]; // W25Q64实物课固定Mode0，不提供会误导接线的模式切换。
 for(const mode of choices){
  if(mode!==null)await change('#model-mode',mode);
  const options=c.animation==='i2c'?[true,false]:c.id==='c08'?[true,false]:c.animation==='adc'?[0,50,100]:c.animation==='wwdt'?[0,125,300,500,700]:[null];
  for(const value of options){
   if(c.animation==='i2c')await change('#model-ack',value);
   if(c.id==='c08')await change('#model-can-ack',value);
   if(c.animation==='adc')await change('#model-adc',value);
   if(c.animation==='wwdt')await change('#model-feed',value);
   const n=run('modelEvents().length')||72;coverage.at(-1).variants.push({mode,value,eventCount:run('modelEvents().length')||null,stepsExercised:n});
   for(let i=0;i<n;i++){
    assertHealthy(c);const f=context.LegacyAnimationTest.flow();assert(f.labels[f.from]&&f.labels[f.to]&&f.why,c.id+' invalid typed flow');
    const before=JSON.stringify(run('model'));await click('[data-pr="model-next"]');await click('[data-pr="model-prev"]');assert.deepEqual(JSON.parse(JSON.stringify(run('model'))),JSON.parse(before),c.id+' step/back mismatch');await click('[data-pr="model-next"]');
   }
  }
 }
 test(c.id+' all events and control values',()=>assert.equal(errors.length,0,errors.join('\n')));
}

for(const id of ['car08','car09']){
 await render(course.find(c=>c.id===id));await click('[data-pr="model-reset"]');await click('[data-pr="model-next"]');const initial=run('({index:model.index,count:model.count})');
 await click('[data-pr="encoder-reverse"]');assert.equal(run('model.index'),initial.index);assert.equal(run('model.count'),initial.count);await click('[data-pr="model-next"]');
 assert.equal(run('model.count'),0);const before=run('model.count');await click('[data-pr="encoder-invalid"]');assert.equal(run('model.count'),before);assert.equal(run('model.invalid'),1);assert(run('!!model.lastInvalid'));
 await click('[data-pr="model-next"]');assert.equal(run('model.count'),before-1);await click('[data-pr="model-prev"]');assert(run('!!model.lastInvalid'));assert.equal(run('model.count'),before);
 test(id+' reversal preserves current count; invalid transition consumes no count and updates previous',()=>assert.equal(errors.length,0));
}
await render(course.find(c=>c.id==='c03'));await click('[data-pr="model-reset"]');await change('#model-ack',true);
test('c03 GY-521硬件I2C写寄存器地址、重复起始并读WHO_AM_I',()=>{const es=context.LegacyAnimationTest.events();assert(es.some(e=>e.label==='重复起始：SDA在SCL高时下降'));assert(es.some(e=>e.label.includes('地址0x68写：第九拍ACK')));assert(es.some(e=>e.label.includes('WHO_AM_I典型值0x68：第九拍NACK')));assert(es.some(e=>e.code.includes('MPU6050_ReadID(&id)')));assert(!es.some(e=>e.label.includes('目标第5字节')));});
await render(course.find(c=>c.id==='c04'));await click('[data-pr="model-reset"]');await change('#model-ack',true);
test('c04 GY-521硬件I2C重复起始读14字节，最后由控制机NACK',()=>{const es=context.LegacyAnimationTest.events();assert(es.some(e=>e.label==='重复起始：SDA在SCL高时下降'));assert(es.some(e=>e.label.includes('寄存器地址0x3B：第九拍ACK')));assert(es.some(e=>e.label==='GY-521连续返回14字节'));assert(es.some(e=>e.label==='第14字节后控制机发NACK'));assert(!es.some(e=>e.label.includes('示例A5')));});
await render(course.find(c=>c.id==='a03'));await click('[data-pr="model-reset"]');
test('a03 four independent samples/stores then four reads, same A2 channel',()=>{const es=context.LegacyAnimationTest.events();for(const phase of ['sample','store','read'])assert.equal(es.filter(e=>e.adc?.phase===phase).length,4);assert(es.some(e=>e.detail.includes('ONE_SHOT')));assert.equal(es.filter(e=>e.adc?.phase==='sar').length,48);});
await render(course.find(c=>c.id==='d01'));await click('[data-pr="model-reset"]');
test('d01 actual values and sixteen paired hardware reads/writes',()=>{const es=context.LegacyAnimationTest.events();assert.equal(es.filter(e=>e.actor==='not used').length,0);assert.equal(es.filter(e=>e.flow.kind==='data'&&e.flow.from===0).length,16);assert.equal(es.filter(e=>e.flow.kind==='data'&&e.flow.to===2).length,16);assert(es.some(e=>e.detail.includes('0xF0F0F0F0')));assert(es.some(e=>e.code.includes('gVerifyResult &=')));assert(es.every(e=>!e.code.includes(', CH0,')));});
await render(course.find(c=>c.id==='g04'));await click('[data-pr="model-reset"]');
test('g04 two hardware compare channels at real counter values',()=>{const e=context.LegacyAnimationTest.events().find(e=>e.pwm?.started&&e.pwm.count===1000);assert.equal(e.signals.PA12_CCP0,1);assert.equal(e.signals.PA13_CCP1,0);});
for(const id of ['car13','car14']){
 await render(course.find(c=>c.id===id));await change('#model-cycle','cycle');await click('[data-pr="model-reset"]');let previous=[0,0];
 for(let i=0;i<150;i++){await click('[data-pr="model-next"]');const m=run('model');for(let j=0;j<2;j++){assert(m.output?.[j]>=0&&m.output[j]<=300,id);assert(Math.abs(m.output[j]-previous[j])<=10,id);assert(m.integral[j]>=0&&m.integral[j]<=300,id);}previous=[...m.output];assertHealthy({id});}
 test(id+' actual PWM_LIMIT300/PWM_SLEW10 constraints',()=>assert.equal(errors.length,0));
 await change('#model-kp',0);if(id==='car14')await change('#model-ki',0);await click('[data-pr="model-reset"]');for(let j=0;j<10;j++)await click('[data-pr="model-next"]');assert.deepEqual(JSON.parse(JSON.stringify(run('model.output'))),[0,0]);
 await change('#model-kp',100);if(id==='car14')await change('#model-ki',50);await change('#model-load',8);await click('[data-pr="model-reset"]');previous=[0,0];for(let j=0;j<40;j++){await click('[data-pr="model-next"]');const m=run('model');for(let k=0;k<2;k++){assert(m.output[k]>=0&&m.output[k]<=300);assert(Math.abs(m.output[k]-previous[k])<=10);assert(m.integral[k]>=0&&m.integral[k]<=300);}previous=[...m.output];assertHealthy({id});}
 test(id+' zero and maximum controller parameters retain valid output bounds',()=>assert.equal(errors.length,0));

}
await render(course.find(c=>c.id==='c06'));await click('[data-pr="model-reset"]');
test('c06动画与工程都使用真实W25Q64驱动，不再指向旧双板回显目标',()=>{const es=context.LegacyAnimationTest.events(),files=practice.projects.spi_controller.files;assert(es.some(e=>e.code.includes('W25Q64_WriteEnable')));assert(es.some(e=>e.code.includes('W25Q64_PageProgram')));assert(files.some(f=>f.name.endsWith('/w25q64.c')));assert(!es.some(e=>e.code.includes('spi_peripheral_echo_interrupts')));});
for(const id of ['r01','r02','r03']){await render(course.find(c=>c.id===id));run('legacySource()');test(id+' official source disclosure opens',()=>assert([...document.querySelectorAll('#section-practice details')].some(e=>e.open&&e.textContent.includes('展开主程序源码'))));}
await render(course.find(c=>c.id==='i01'));await click('[data-pr="model-reset"]');await click('[data-pr="model-play"]');await advance(250);await change('#model-ack',false);
test('changing ACK教学条件 pauses to keep the event and code consistent',()=>assert(!context.LegacyAnimationTest.isPlaying()));
assert.equal(hash(await fs.readFile(protectedPath)),protectedHash,'Original learning record was modified');
results.push({name:'正式学习记录哈希保持不变',pass:true});await writeReport();console.log(JSON.stringify({checks,courses:owned.length,errors:errors.length,learningRecordUnchanged:true,report:'验证/核心外设深度核验.json'}));
