/* Isolated regression for entry-file draft aliases. Never uses production learning data. */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const evidence=path.join(root,'验证','入口命名草稿兼容-'+Date.now());
const data=path.join(evidence,'数据'),backup=path.join(evidence,'备份');
const lesson='u01',legacy='uart_bitbang__main.c',current='uart_bitbang__empty.c';
const key=file=>crypto.createHash('sha256').update(file).digest('hex');
const folder=path.join(data,'代码草稿',lesson);
await fs.mkdir(folder,{recursive:true});await fs.mkdir(backup,{recursive:true});
const legacyPath=path.join(folder,key(legacy)+'.json');
await fs.writeFile(legacyPath,JSON.stringify({lesson,file:legacy,revision:17,text:'original user draft',updatedAt:'2026-11-01T00:00:00.000Z'},null,2));
const probe=net.createServer();
await new Promise((resolve,reject)=>probe.once('error',reject).listen(0,'127.0.0.1',resolve));
const port=probe.address().port;
await new Promise(resolve=>probe.close(resolve));
const base='http://127.0.0.1:'+port;
const child=spawn(process.execPath,[path.join(root,'server.mjs'),'--port',String(port),'--data',data,'--backup',backup],{cwd:root,windowsHide:true,stdio:'ignore'});
let token=null;
const read=async file=>{
 const response=await fetch(base+'/api/draft?lesson='+lesson+'&file='+encodeURIComponent(file));
 assert.equal(response.status,200);
 return (await response.json()).draft;
};
const write=async(file,baseRevision,text)=>{
 const response=await fetch(base+'/api/draft',{method:'PUT',headers:{'Content-Type':'application/json','X-Learning-Token':token},body:JSON.stringify({lesson,file,baseRevision,text})});
 return {status:response.status,body:await response.json()};
};
try{
 let ready=false;
 for(let attempt=0;attempt<100;attempt++){
  try{const response=await fetch(base+'/api/state');if(response.ok){token=(await response.json()).token;ready=true;break;}}catch{}
  await new Promise(resolve=>setTimeout(resolve,100));
 }
 assert(ready,'isolated server failed to start');
 assert.equal((await read(current)).text,'original user draft');
 assert.equal((await read(current)).revision,17);
 assert.equal((await read(legacy)).revision,17);
 assert.equal((await write(legacy,17,'old tab wrote first')).status,200);
 assert.equal((await write(current,17,'stale new tab')).status,409);
 assert.equal((await read(current)).text,'old tab wrote first');
 assert.equal((await read(current)).revision,18);
 assert.equal((await write(current,18,'new tab takes over')).status,200);
 assert.equal((await read(legacy)).text,'new tab takes over');
 assert.equal((await read(legacy)).revision,19);
 assert.equal((await write(legacy,18,'stale old tab')).status,409);
 assert.equal((await write(legacy,19,'old tab follows new revision')).status,200);
 assert.equal((await read(current)).revision,20);
 assert.equal((await read(current)).text,'old tab follows new revision');
 assert.equal((await read('uart_bitbang__board.c')).revision,0);
 const original=JSON.parse(await fs.readFile(legacyPath,'utf8'));
 assert.equal(original.revision,18);
 assert.equal(original.text,'old tab wrote first');
 const migrated=JSON.parse(await fs.readFile(path.join(folder,key(current)+'.json'),'utf8'));
 assert.equal(migrated.revision,20);
 assert.equal(migrated.file,current);
 console.log('PASS: legacy draft text and revision preserved; old/new pages share conflict checks; original draft retained.');
}finally{
 if(token){try{await fetch(base+'/api/stop',{method:'POST',headers:{'Content-Type':'application/json','X-Learning-Token':token},body:'{}'});}catch{}}
 await new Promise(resolve=>setTimeout(resolve,300));
 if(child.exitCode===null)child.kill();
 const runtimeFile=path.join(root,'.runtime','server-'+port+'.json');
 const runtime=await fs.readFile(runtimeFile,'utf8').then(JSON.parse).catch(()=>null);
 if(runtime?.pid===child.pid&&runtime?.data===data)await fs.unlink(runtimeFile);
}
