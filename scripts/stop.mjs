import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const folder=path.join(root,'.runtime');
for(const name of await fs.readdir(folder).catch(()=>[])){
 if(!/^server-\d+\.json$/.test(name))continue;
 try{
  const r=JSON.parse(await fs.readFile(path.join(folder,name),'utf8'));
  if(!path.resolve(r.data).startsWith(root+path.sep))continue;
  const url='http://127.0.0.1:'+Number(r.port);
  const health=await (await fetch(url+'/api/health',{signal:AbortSignal.timeout(700)})).json();
  if(health.app!=='mspm0-learning-local-v1'||health.workspace!==r.workspace)continue;
  const envelope=await (await fetch(url+'/api/state')).json();
  await fetch(url+'/api/stop',{method:'POST',headers:{'Content-Type':'application/json','X-Learning-Token':envelope.token},body:'{}'});
 }catch{}
}
