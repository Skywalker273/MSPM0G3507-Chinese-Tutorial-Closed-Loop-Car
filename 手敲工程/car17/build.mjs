/* 本地交叉编译。只生成固件文件，不连接开发板、不下载、不改启动配置。 */
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import crypto from 'node:crypto';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const projects=path.join(root,'手敲工程'),common=path.join(projects,'公共');
const bin=path.join(root,'验证工具','arm-gnu','bin');
const sdk=path.join(root,'固件依赖','SDK','source');
const gcc=path.join(bin,'arm-none-eabi-gcc.exe');
const base=['-mcpu=cortex-m0plus','-mthumb','-mfloat-abi=soft','-D__MSPM0G3507__','-std=c11','-O1','-g3','-gdwarf-3','-Wall','-Wextra','-Werror','-Wno-unknown-pragmas','-ffreestanding','-fno-builtin','-ffunction-sections','-fdata-sections','-I'+sdk,'-I'+path.join(sdk,'third_party','CMSIS','Core','Include'),'-I'+common];
async function run(exe,args){return new Promise((resolve,reject)=>{const p=spawn(exe,args,{windowsHide:true,cwd:root});let log='';p.stdout.on('data',x=>log+=x);p.stderr.on('data',x=>log+=x);p.on('error',reject);p.on('close',code=>code===0?resolve(log):reject(Error(log||'compiler exit '+code)));});}
await fs.access(gcc).catch(()=>{throw Error('缺少随附的 Arm GNU 编译器。请保留「验证工具/arm-gnu」文件夹。');});
const cache=path.join(projects,'car17','build','sdk');await fs.mkdir(cache,{recursive:true});
const sources=(await fs.readdir(path.join(sdk,'ti','driverlib'))).filter(x=>x.endsWith('.c')).map(x=>path.join(sdk,'ti','driverlib',x));
sources.push(path.join(sdk,'ti','driverlib','m0p','sysctl','dl_sysctl_mspm0g1x0x_g3x0x.c'));
const objects=[];
const vendorWarnings=[];
for(const source of sources){const object=path.join(cache,path.basename(source)+'.o');objects.push(object);const a=await fs.stat(source),b=await fs.stat(object).catch(()=>null);if(!b||a.mtimeMs>b.mtimeMs){const log=await run(gcc,[...base,'-Wno-unused-parameter','-Wno-error=maybe-uninitialized','-c',source,'-o',object]);if(log)vendorWarnings.push({source,log});}}
if(vendorWarnings.length)await fs.writeFile(path.join(cache,'TI源码编译提示.json'),JSON.stringify(vendorWarnings,null,2));
const archive=path.join(cache,'driverlib.a');await run(path.join(bin,'arm-none-eabi-ar.exe'),['rcs',archive,...objects]);
const commonObjects=[];
for(const name of ['board','startup']){const object=path.join(cache,name+'.o');await run(gcc,[...base,'-c',path.join(common,name+'.c'),'-o',object]);commonObjects.push(object);}
const requested=process.argv[2]||'car17',configuredCheck=requested==='--configured-check';
if (!['car17','--all'].includes(requested)) throw Error('仅允许 car17 或隔离回归');
const all=(await fs.readdir(projects,{withFileTypes:true})).filter(x=>x.isDirectory()).map(x=>x.name);
const ids=requested==='--all'?all.filter(x=>x!=='car17' && /^[a-z0-9_-]+$/.test(x)):configuredCheck?['car16']:[requested];
const results=[];
for(const id of ids){
 if(!/^[a-z0-9_-]+$/.test(id))throw Error('工程名称无效。');
 const folder=path.join(projects,id),meta=await fs.readFile(path.join(folder,'project.json'),'utf8').then(JSON.parse).catch(()=>null);
 if(!meta)continue;
 const linker=meta.linker?path.join(folder,meta.linker):path.join(common,'mspm0g3507.ld');
 const output=requested==='--all'?path.join(projects,'car17','build','regression',id):configuredCheck?path.join(root,'验证','参数启用编译检查'):path.join(folder,'build');await fs.mkdir(output,{recursive:true});const elf=path.join(output,id+'.elf');
 try{
  const inputs=meta.sources.map(x=>path.resolve(folder,x));const localObjects=[];let log='';
  const checkDefines=configuredCheck?['CAR_HARDWARE_CONFIRMED=1','ENCODER_DIRECTION_CONFIRMED=1','COUNTS_PER_WHEEL_REV_LEFT=1000.0f','COUNTS_PER_WHEEL_REV_RIGHT=800.0f','WHEEL_DIAMETER_MM_LEFT=48.0f','WHEEL_DIAMETER_MM_RIGHT=49.0f']:[];
  for(let i=0;i<inputs.length;i++){const object=path.join(output,'source-'+i+'.o');log+=await run(gcc,[...base,'-I'+folder,...(meta.officialExample?['-Wno-error']:[]),...[...(meta.defines||[]),...checkDefines].map(x=>'-D'+x),'-c',inputs[i],'-o',object]);localObjects.push(object);}
  log+=await run(gcc,['-mcpu=cortex-m0plus','-mthumb',...localObjects,...commonObjects,archive,'-nostdlib','-T'+linker,'-Wl,--gc-sections','-Wl,-Map='+path.join(output,id+'.map'),path.join(root,'验证工具','arm-gnu','lib','gcc','arm-none-eabi','14.3.1','thumb','v6-m','nofp','libgcc.a'),'-o',elf]);
  await run(path.join(bin,'arm-none-eabi-objcopy.exe'),['-O','binary',elf,path.join(output,id+'.bin')]);
  const size=await run(path.join(bin,'arm-none-eabi-size.exe'),[elf]);
  const evidenceFiles=[...inputs,...(await fs.readdir(folder)).filter(x=>x.endsWith('.h')).map(x=>path.join(folder,x)),linker,path.join(folder,'project.json'),...(await fs.readdir(common)).filter(x=>/\.(c|h|ld)$/.test(x)).map(x=>path.join(common,x)),...(id.startsWith('car')?(await fs.readdir(path.join(projects,id==='car17'?'小车公共扩展_v1':'小车公共'))).filter(x=>/\.(c|h)$/.test(x)).map(x=>path.join(projects,id==='car17'?'小车公共扩展_v1':'小车公共',x)):[])];
  const fileHashes={};for(const file of [...new Set(evidenceFiles)])fileHashes[path.relative(root,file).replaceAll('\\','/')]=crypto.createHash('sha256').update(await fs.readFile(file)).digest('hex');
  console.log('PASS '+id);results.push({id,ok:true,log,size,fileHashes,configuredCheck,checkDefines});
 }catch(e){console.error('FAIL '+id+'\n'+e.message);results.push({id,ok:false,log:e.message});if(requested!=='--all')break;}
}
if(results.length){
 const target=path.join(projects,'car17','build',requested==='--all'?'regression.json':'car17.json');
 const at=new Date().toISOString(),compiler=(await run(gcc,['--version'])).split(/\r?\n/)[0],sdkCommit='20807db79aa17b49f87ab8ec87f6b6d63ee2cb32';
 let savedResults=results.map(r=>({...r,at}));
 // 单工程重编译更新本工程证据；不丢掉相同工具链下其他工程的既有证据。
 if(!configuredCheck&&requested!=='--all'){
  const prior=await fs.readFile(target,'utf8').then(JSON.parse).catch(()=>null);
  if(prior?.compiler===compiler&&prior.sdkCommit===sdkCommit&&JSON.stringify(prior.compilerFlags)===JSON.stringify(base)){
   savedResults=[...prior.results.filter(r=>!results.some(n=>n.id===r.id)).map(r=>({...r,at:r.at||prior.at})),...savedResults].sort((a,b)=>a.id.localeCompare(b.id));
  }
 }
 await fs.mkdir(path.dirname(target),{recursive:true});
 await fs.writeFile(target,JSON.stringify({at,compiler,sdkCommit,compilerFlags:base,kind:configuredCheck?'Synthetic calibration values for link checking only; NEVER FLASH this validation output':'ARM Cortex-M0+ C compile and application link; no hardware download',results:savedResults},null,2));
}
if(!results.length||results.some(x=>!x.ok))process.exitCode=1;
