/* 教学校订与冻结关系验收；只读当前工程及正式学习档案。 */
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import vm from 'node:vm';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const read=p=>fs.readFile(path.join(root,p),'utf8');
const json=async p=>JSON.parse(await read(p));
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const course=await json('web/content/course.json'),practice=await json('web/content/practice.json'),route=await json('web/content/teaching.json');
const identity=await json('scripts/curriculum_identity.json');
const originalCourses=await json('检查报告/课程联动整改-20261107/修改前备份/web/content/course.json');
const audit='检查报告/课程与代码全量检查-20261106/';
const frozen=await json(audit+'冻结对应关系基线.json');
const before=await json('检查报告/课程联动整改-20261107/修改前SHA256.json');
const atResume=await json('检查报告/课程联动整改-20261107/继续工作时档案指纹.json');
const fromResume=process.argv.includes('--from-resume');
const historicalRecordChanges=[];
const results=[];const by=id=>course.find(c=>c.id===id);
async function check(name,fn){try{await fn();results.push({name,pass:true});console.log('PASS '+name);}catch(e){results.push({name,pass:false,error:e.stack});console.log('FAIL '+name+' '+e.message);}}
await check('70课559步骤与工程/文件键/角色逐项保持',async()=>{
 assert.deepEqual(course.map(c=>({id:c.id,steps:c.steps.map(s=>s.key),practice:c.practice||null,pre:c.teaching.prerequisites})),identity.courses);
 assert.deepEqual(Object.fromEntries(Object.entries(practice.projects).map(([id,p])=>[id,p.files.map(f=>({key:f.key,name:f.name,role:f.role}))])),identity.projects);
 for(const c of course){const b=frozen.identity.find(x=>x.id===c.id);assert.equal(c.revision,b.revision);assert.equal(c.sourceFile||null,b.sourceFile);assert.equal(c.example||null,b.example);assert.deepEqual(c.pinPlan||[],frozen.pinPlanByCourse[c.id],c.id+' 引脚关系');}
 for(const c of course){
  const b=originalCourses.find(x=>x.id===c.id);
  for(const key of ['pins','resources','reservedPinPlan','officialPins','wiringVisual','sourceCode','hardware','variants','additionalSources'])assert.deepEqual(c[key],b[key],c.id+'/'+key);
  for(const key of ['equipment','sections','stepSection','pinRoles','animation','wiringDiagram','animationDepth','images'])assert.deepEqual(c.teaching[key],b.teaching[key],c.id+'/'+key);
  for(const [i,s] of c.steps.entries())for(const key of ['source','page','visual','code'])assert.deepEqual(s[key],b.steps[i][key],c.id+'/'+s.key+'/'+key);
 }
 for(const [id,p] of Object.entries(practice.projects)){
  const b=frozen.projects[id],meta=await json('手敲工程/'+id+'/project.json');
  assert.deepEqual(meta.sources.map(x=>path.relative(root,path.resolve(root,'手敲工程',id,x)).replaceAll('\\','/')),b.declaredSources,id+' 编译源');assert.deepEqual(meta.defines||[],b.defines);assert.equal(meta.linker?path.posix.normalize('手敲工程/'+id+'/'+meta.linker):'手敲工程/公共/mspm0g3507.ld',b.linker);
  assert.deepEqual(p.files.map(f=>({key:f.key,name:f.name,url:f.url,role:f.role})),b.files);
 }
});
await check('路线、前置与补学返回保持对应',async()=>{
 for(const k of ['main','car','branches','order'])assert.deepEqual(route[k],frozen.navigation[k]);
 const app=await read('web/app.js');assert(app.includes("c.id==='u03'"));assert(app.includes("['car11','car12']"));assert(app.includes('返回小车当前关卡'));
 for(const id of ['car11','car12'])assert(by(id).steps.some(s=>s.body.includes('补学提示：')&&s.body.includes('RX环形缓冲')));
});
await check('70课知识题独立、每题答案与解释完整',async()=>{
 const legacy=await json('scripts/curriculum_quiz_legacy.json');
 const app=await read('web/app.js');
 const quizLogic=app.slice(app.indexOf('function quizRevision('),app.indexOf('function completion('));
 const ctx=vm.createContext({esc:String});
 vm.runInContext(quizLogic,ctx);
 assert.equal(new Set(course.map(c=>c.quiz.q)).size,70);
 for(const c of course){
  const prior=originalCourses.find(x=>x.id===c.id);
  assert.deepEqual(c.quiz.previous,{revision:prior.revision,...prior.quiz},c.id);
  assert.deepEqual(c.quiz.previous,legacy[c.id]);assert(c.quiz.revision>prior.revision);
  assert.deepEqual(c.criteria.slice(0,-1),prior.criteria,c.id+' 原验收下标');
  assert(c.quiz.options.length===3);assert(c.quiz.answer>=0&&c.quiz.answer<3);assert(c.quiz.explain.length>15);assert(c.criteria.some(x=>x.startsWith('本课原理核对：')),c.id);
  for(const [answer,option] of prior.quiz.options.entries()){
   const record={answer,answerRevision:prior.revision,note:'old',status:'done'};
   const description=ctx.previousQuizHTML(c,record);
   assert(description.includes(option)&&description.includes(answer===prior.quiz.answer?'回答正确':'需复习'));
   ctx.recordQuizAnswer(c,record,c.quiz.answer);
   assert.equal(record.answerRevision,c.quiz.revision);assert.equal(record.previousAnswers[prior.revision],answer);
   assert.equal(ctx.previousQuizHTML(c,record),description);assert.equal(record.note,'old');assert.equal(record.status,'done');
  }
 }
 assert(!JSON.stringify(course).includes('选择本课允许调整的一个参数'));
});
await check('无SysConfig工程不再被指向不存在的图形配置',async()=>{
 for(const c of course.filter(c=>c.handwritePlan)){
  const plan=c.handwritePlan;
  if(!plan.syscfg.length)assert(!plan.workflow.includes('在 .syscfg 图形界面'),c.id);
  for(const f of plan.syscfg)await fs.access(path.join(root,'手敲工程',f));
  assert(!plan.linked.some(x=>x.reason.includes('本课只用这三个启动辅助')),c.id);
 }
 for(const id of ['r01','r02','r03']){const s=by(id).steps.find(s=>s.key.endsWith('-s04'));assert(s.body.includes('main-blinky.c'));assert(!s.body.includes('先在.syscfg中找到'));}
});
await check('手敲锚点与照抄区间互斥且说明一致',async()=>{
 for(const c of course.filter(c=>c.handwritePlan))for(const n of c.handwritePlan.new){
  for(const a of n.anchors||[])for(const p of c.handwritePlan.copy.filter(p=>p.file===n.file)){
   const nums=p.lines.split('-').map(Number);assert(!(a.line>=nums[0]&&a.line<=nums.at(-1)),c.id+'/'+n.file+':'+a.line);
  }
  if(n.scope==='core')assert(!n.instruction.includes('按函数顺序手敲应用主体'),c.id);
 }
});
await check('PWM、I2C、节拍/时钟和小车操作事实闭环',async()=>{
 assert(!JSON.stringify(by('g04')).includes('改代码改不出波形'));assert(!JSON.stringify(by('c03').handwritePlan).includes('确认 ID 后读取六轴数据'));
 assert(by('p03').steps.find(s=>s.key.endsWith('-s05')).expected.includes('25%、10%、75%、50%'));
 assert(by('g03').steps.some(s=>s.body.includes('15999999')&&s.body.includes('7999999')));
 assert(by('d02').steps.some(s=>s.body.includes('39062.5Hz')&&s.body.includes('9765')));
 assert(by('car12').steps.some(s=>s.body.includes('发送c清故障')));
 assert(by('car13').steps.some(s=>s.body.includes('car13只执行单轮P控制，不响应l/r')));
});
await check('看门狗三份配置与生成LOAD和时钟关系一致',async()=>{
 for(const [id,ms,load] of [['wwdt_healthy',300,297],['wwdt_early',50,49],['wwdt_late',700,694]]){
  const cfg=await read('手敲工程/'+id+'/wwdt_window_mode_periodic_reset.syscfg'),h=await read('手敲工程/'+id+'/ti_msp_dl_config.h');
  assert(cfg.includes('"'+ms+' ms"'));assert(cfg.includes('timerClkPrescale   = 33'));assert(cfg.includes('window0ClosedPeriod = "25"'));
  assert.equal(Number(/TIMER_0_INST_LOAD_VALUE\s+\((\d+)U\)/.exec(h)[1]),load);assert.equal(Math.round(ms/1000*32768/33)-1,load);
 }
});
await check('网页代码与实际文件、编译证明一致',async()=>{
 const normalize=s=>s.replace(/\r\n/g,'\n').replace(/^\uFEFF/,'');
 for(const p of Object.values(practice.projects)){assert(p.compiled,p.id+' 编译证明失效');for(const f of p.files)assert.equal(normalize(f.code),normalize(await read('手敲工程/'+f.name)),f.name);}
 const proof=await json('验证/固件编译结果.json');assert.equal(proof.results.length,56);for(const r of proof.results){assert(r.ok,r.id);for(const [p,h]of Object.entries(r.fileHashes))assert.equal(hash(await fs.readFile(path.join(root,p))),h,p);}
});
await check('编译器、SDK、运行时、界面依赖、公共底座和学习档案不变',async()=>{
 let checked=0;
 for(const [file,h]of Object.entries(before))if(/^(固件依赖|runtime|实验工程)\//.test(file)||/^验证工具\/(arm-gnu|界面核验)\//.test(file)||/^手敲工程\/(公共|小车公共|小车公共扩展_v1)\//.test(file)){
  assert.equal(hash(await fs.readFile(path.join(root,file))),h,file);checked++;
 }
 assert(checked>5000);results.protectedFiles=checked;
 const paths=(await fs.readdir(path.join(root,'数据'),{recursive:true,withFileTypes:true})).filter(e=>e.isFile()).map(e=>path.relative(root,path.join(e.parentPath,e.name)).replaceAll('\\','/')).sort();
 const historical=Object.fromEntries(Object.entries(before).filter(([f])=>f.startsWith('数据/')));
 const expected=fromResume?atResume:historical;
 for(const f of [...new Set([...paths,...Object.keys(historical)])]){
  const current=paths.includes(f)?hash(await fs.readFile(path.join(root,f))):null;
  if(current!==(historical[f]??null))historicalRecordChanges.push({file:f,before:historical[f]??null,current});
 }
 assert.deepEqual(paths,Object.keys(expected).sort(),'档案文件清单');
 for(const f of paths)assert.equal(hash(await fs.readFile(path.join(root,f))),expected[f],f);
});
await check('完整教材70章与总览70行均与最终课程对应',async()=>{
 const book=(await read('完整教程.md')).replaceAll('\r\n','\n'),table=await read('课程总览.md');
 assert.equal((book.match(/^## \d+\./gm)||[]).length,70);assert.equal((table.match(/^\| \d+ \|/gm)||[]).length,70);
 for(const [i,id] of route.order.entries()){
  const c=by(id),chapter=book.split(/^## \d+\. /m)[i+1];
  assert(chapter.includes('课程：'+id+'；')&&chapter.includes(c.quiz.q));
  assert.deepEqual([...chapter.matchAll(/^步骤键：(.+)$/gm)].map(m=>m[1].trim()),c.steps.map(s=>s.key));
  for(const s of c.steps){assert(chapter.includes(s.body.replaceAll('\r\n','\n')),id+'/'+s.key+' 正文');assert(chapter.includes('操作位置：'+s.where));}
 }
 for(const m of book.matchAll(/\]\(<([^>]+)>\)/g)){
  const local=m[1].split('#')[0];
  if(!local.startsWith('http'))await fs.access(path.resolve(root,local));
 }
});
const report={at:new Date().toISOString(),passed:results.filter(r=>r.pass).length,total:results.length,protectedFiles:results.protectedFiles,results,dataBaseline:fromResume?'继续工作时的6个现有文件':'整改前历史快照',historicalRecordChanges,originalDataByteIdentical:!historicalRecordChanges.length,hardwareVerified:false};
const output=fromResume?'课程联动整改验收-本次运行.json':'课程联动整改验收.json';
await fs.writeFile(path.join(root,'验证',output),JSON.stringify(report,null,2));
console.log(`课程联动验收 ${report.passed}/${report.total}`);if(report.passed!==report.total)process.exitCode=1;
