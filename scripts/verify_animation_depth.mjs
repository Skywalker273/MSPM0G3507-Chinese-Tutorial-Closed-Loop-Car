/* Source/coverage contracts. These checks do not run a browser or write learning data. */
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const read=async name=>JSON.parse(await fs.readFile(path.join(root,name),'utf8'));
const course=await read('web/content/course.json'),projects=(await read('web/content/practice.json')).projects;
const hash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const records=path.join(root,'数据/学习记录.json'),before=hash(await fs.readFile(records));
const results=[],animated=course.filter(c=>c.animation);let anchors=0;const headers=new Set();
async function check(name,fn){try{await fn();results.push({name,pass:true});console.log('✓ '+name);}catch(e){results.push({name,pass:false,error:e.stack});console.log('✗ '+name+': '+e.message);}}
await check('每个动画课程都有逐课重点、底层链路、检查题和示意边界',()=>{
 assert.equal(animated.length,52);for(const c of animated){const d=c.teaching.animationDepth;assert(d,c.id);assert.equal(d.version,1);assert(d.chain.length>=3,c.id);assert(d.focus.length>20,c.id);assert(d.checkpoint.includes('？'),c.id);assert(d.scope.length>20,c.id);assert(d.anchors.length,c.id);for(const x of d.chain){assert(x.title&&x.body,c.id);}}
});
await check('每处源码入口均对应实际文件及真实行号，没有用虚构代码代替',async()=>{
 for(const c of animated)for(const a of c.teaching.animationDepth.anchors){const prefix=a.url.startsWith('/practice/')?'手敲工程':'实验工程';const file=path.join(root,prefix,decodeURIComponent(a.url.split('/').slice(2).join('/')));const lines=(await fs.readFile(file,'utf8')).split(/\r?\n/);assert.equal(lines[a.line-1]?.trim(),a.code,c.id+'/'+a.name+':'+a.line);assert(a.code.includes(a.symbol),c.id);if(a.fileKey){const f=projects[c.practice].files.find(x=>x.key===a.fileKey);assert(f,c.id);assert.equal(f.code.split('\n')[a.line-1]?.trim(),a.code,c.id);}else{assert.equal(c.sourceCode.split('\n')[a.line-1]?.trim(),a.code,c.id+' reading view line mismatch');}anchors++;}
});
await check('DriverLib继续向下的所有链接都有随包官方实现',async()=>{
 for(const c of animated)for(const h of c.teaching.animationDepth.driverlib){assert(h.url.startsWith('/sdk/'));await fs.access(path.join(root,'固件依赖/SDK/source',h.url.slice(5)));headers.add(h.url);}
});
await check('关键易混配置有区别，软件GPIO和SysTick不冒用其他外设',()=>{
 const by=id=>course.find(c=>c.id===id),p=id=>by(id).teaching.animation.parameters;
 assert.equal(p('f08').configuredClockHz,32000000);assert.equal(p('f08').oversampling,16);assert.equal(p('f08').actualFifoEnabled,true);assert.equal(p('u02').configuredClockHz,32000000);assert.equal(p('u02').oversampling,16);assert.equal(p('u03').actualFifoEnabled,false);
 assert.equal(p('u01').executor,'CPU / GPIO');assert.equal(p('u04').configuredHalfBitDelayUs,52);
 assert.equal(p('a03').adcInputChannel,2);assert.deepEqual(p('a03').resultSlots,[0,1,2,3]);assert.deepEqual(p('a03').sampleTimeFields,[100,50,100,50]);assert.equal(p('a03').timerMode,'ONE_SHOT');
 assert.equal(p('c03').readLength,1);assert.equal(p('c04').readLength,14);assert.equal(p('c04').repeatedStart,true);assert(by('c04').teaching.animationDepth.scope.includes('14'));
 assert(by('g03').teaching.animationDepth.driverlib.some(h=>h.name.endsWith('dl_systick.h')));assert(!by('g03').teaching.animationDepth.driverlib.some(h=>h.name==='dl_timer.h'));
 for(const id of ['car05','car06','car07','car08','car09','car10','car11','car12','car13','car14','car15','car16'])assert(by(id).teaching.animationDepth.scope.includes('默认固件'),id);
});
await check('课程ID、工程键和549个步骤键保留；实物课提示重新验收',async()=>{
 const old=await read('备份/第三版改造前-20261026-195258/web/content/course.json');const identity=list=>list.map(c=>[c.id,c.practice,c.steps.map(s=>s.key)]).sort((a,b)=>a[0].localeCompare(b[0]));assert.deepEqual(identity(course.filter(c=>c.id!=='car17')),identity(old));assert.equal(course.filter(c=>c.id!=='car17').reduce((n,c)=>n+c.steps.length,0),549);
 for(const id of ['u02','f08','c01','i01','i02','c03','c04','s01','c05','c06'])assert.equal(course.find(c=>c.id===id).revision,3,id);
});
await check('正式学习档案未被核验改写',async()=>{assert.equal(hash(await fs.readFile(records)),before);});
const report={at:new Date().toISOString(),passed:results.filter(x=>x.pass).length,total:results.length,animatedCourses:animated.length,sourceAnchors:anchors,officialImplementationFiles:headers.size,results,scope:'逐课覆盖与真实源码静态检查，不能证明电路或浏览器画面通过验收'};
await fs.writeFile(path.join(root,'验证/动画底层导读核验.json'),JSON.stringify(report,null,2));console.log(`底层导读 ${report.passed}/${report.total}，${anchors}处源码入口`);if(report.passed!==report.total)process.exitCode=1;
