import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {execFile} from 'node:child_process';

const ROOT=path.dirname(fileURLToPath(import.meta.url));
const args=process.argv.slice(2), arg=(name,fallback)=>args.includes(name)?args[args.indexOf(name)+1]:fallback;
const DATA=path.resolve(arg('--data',path.join(ROOT,'数据'))), BACKUP=path.resolve(arg('--backup',path.join(ROOT,'备份')));
const PORT=Number(arg('--port',4337)), FILE=path.join(DATA,'学习记录.json');
const APP='mspm0-learning-local-v1', WORKSPACE=crypto.createHash('sha256').update(ROOT+'|'+DATA).digest('hex').slice(0,16);
const TOKEN=crypto.randomBytes(24).toString('hex');
const now=()=>new Date().toISOString();
const blank=()=>({schema:1,revision:0,updatedAt:null,profile:{board:'unconfirmed',nickname:'学习者',reduceMotion:false},current:{lesson:'f01',step:0},nodes:{},pins:{},review:{},activity:[]});
const entryAliases=new Map();
const entryMap=JSON.parse(await fs.readFile(path.join(ROOT,'web','content','entry-names.json'),'utf8'));
if(entryMap.projects?.length!==56)throw Error('入口命名映射不完整。');
for(const item of entryMap.projects||[]){
  if(!/^[a-z0-9_-]{1,60}$/.test(item.project)||!/^[a-z0-9_.-]+\.c$/i.test(item.originalEntry)||item.newEntry!=='empty.c')throw Error('入口命名映射无效。');
  const current=item.project+'__'+item.newEntry,legacy=item.project+'__'+item.originalEntry;
  entryAliases.set(current,{current,legacy});entryAliases.set(legacy,{current,legacy});
}
const draftKey=file=>crypto.createHash('sha256').update(file).digest('hex');
async function storedDraft(lesson,file){
  const key=draftKey(file),target=path.join(DATA,'代码草稿',lesson,key+'.json');
  try{return {draft:JSON.parse(await fs.readFile(target,'utf8')),target,key,file};}
  catch(e){if(e.code==='ENOENT')return null;throw Error('草稿读取失败，原文件已保留，请先备份数据目录。');}
}
async function findDraft(lesson,file){
  const alias=entryAliases.get(file),order=alias?[alias.current,alias.legacy]:[file];
  for(const name of [...new Set(order)]){
    const found=await storedDraft(lesson,name);
    if(found){if(found.draft.lesson!==lesson||found.draft.file!==name)throw Error('草稿标识与文件不一致，原文件已保留。');return found;}
  }
  return null;
}
await fs.mkdir(DATA,{recursive:true});await fs.mkdir(BACKUP,{recursive:true});
let state=blank(), recovery=null;
function validate(s){
  if(!s||s.schema!==1||!s.profile||!s.current||!s.nodes||!s.pins||!s.review||!Array.isArray(s.activity))throw Error('学习档案结构不正确，请选择本站导出的 JSON 文件。');
  if(typeof s.current.lesson!=='string'||!Number.isInteger(s.current.step)||s.current.step<0)throw Error('阅读位置格式不正确。');
  if(JSON.stringify(s).length>4_000_000)throw Error('档案过大，请将图片放在实验附件中。');
  for(const [key,n] of Object.entries(s.nodes)){if(!/^[a-z0-9_-]{1,60}$/.test(key)||!n||!['doing','verified','done'].includes(n.status))throw Error('节点记录格式不正确。');if(n.note!==undefined&&typeof n.note!=='string')throw Error('笔记格式不正确。');}
  if(s.activity.length>1000)s.activity=s.activity.slice(-1000);
  return s;
}
try{state=validate(JSON.parse(await fs.readFile(FILE,'utf8')));}catch(e){if(e.code!=='ENOENT'){recovery='主档案读取失败，已保留原文件；请从「我的记录」选择备份恢复。';await fs.copyFile(FILE,path.join(BACKUP,'损坏档案-'+Date.now()+'.json')).catch(()=>{});}}
let queue=Promise.resolve();
function serial(fn){const next=queue.then(fn);queue=next.catch(()=>{});return next;}
async function backup(){
  if(!state.updatedAt)return;
  const name='学习档案-'+new Date().toISOString().replace(/[:.]/g,'-')+'-'+state.revision+'.json';
  await fs.writeFile(path.join(BACKUP,name),JSON.stringify(state,null,2),'utf8');
  const files=(await fs.readdir(BACKUP)).filter(x=>x.startsWith('学习档案-')&&x.endsWith('.json')).sort();
  for(const name of files.slice(0,Math.max(0,files.length-30)))await fs.unlink(path.join(BACKUP,name));
}
async function commit(next,forceBackup=false){
  validate(next);
  if(recovery&&!forceBackup)throw Error(recovery);
  if(forceBackup||next.revision%15===0||!state.updatedAt)await backup();
  next.revision=state.revision+1;next.updatedAt=now();
  const temp=FILE+'.tmp-'+process.pid;
  const fh=await fs.open(temp,'w');try{await fh.writeFile(JSON.stringify(next,null,2),'utf8');await fh.sync();}finally{await fh.close();}
  await fs.rename(temp,FILE);state=next;recovery=null;return state;
}
function json(res,status,obj){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(obj));}
async function body(req,limit=5_000_000){let n=0,parts=[];for await(const b of req){n+=b.length;if(n>limit)throw Error('文件过大，单次操作上限为 5MB。');parts.push(b);}return Buffer.concat(parts);}
const MIME={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.pdf':'application/pdf','.zip':'application/zip','.md':'text/plain; charset=utf-8','.txt':'text/plain; charset=utf-8','.c':'text/plain; charset=utf-8','.h':'text/plain; charset=utf-8','.syscfg':'text/plain; charset=utf-8','.projectspec':'text/plain; charset=utf-8'};
let currentPort=PORT;
const server=http.createServer(async(req,res)=>{
 try{
  const host=req.headers.host||'';
  if(!/^(127\.0\.0\.1|localhost):\d+$/.test(host))return json(res,403,{error:'仅允许本机访问。'});
  const u=new URL(req.url,'http://'+host), p=decodeURIComponent(u.pathname);
  if(req.method==='OPTIONS')return json(res,403,{error:'不接受跨站请求。'});
  if(p==='/api/health')return json(res,200,{app:APP,workspace:WORKSPACE,port:currentPort});
  if(p==='/api/state'&&req.method==='GET')return json(res,200,{state,token:TOKEN,recovery});
  if(p==='/api/draft'&&req.method==='GET'){
   const lesson=u.searchParams.get('lesson'),file=u.searchParams.get('file');
   if(!/^[a-z0-9_-]{1,60}$/.test(lesson||'')||typeof file!=='string'||file.length>200||/[\\/\x00-\x1f]/.test(file))throw Error('草稿标识无效。');
   const found=await findDraft(lesson,file);
   const draft=found?{...found.draft,file}:{lesson,file,revision:0,text:null,updatedAt:null};
   return json(res,200,{draft});
  }
  if(p==='/api/backups'&&req.method==='GET')return json(res,200,(await fs.readdir(BACKUP)).filter(n=>n.endsWith('.json')&&!n.startsWith('代码草稿-')).sort().reverse());
  if(p==='/api/export'&&req.method==='GET'){
   res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent('MSPM0学习档案.json'),'Cache-Control':'no-store'});return res.end(JSON.stringify(state,null,2));
  }
  if(p.startsWith('/api/')&&['POST','PUT'].includes(req.method)){
   if(req.headers['x-learning-token']!==TOKEN||req.headers['content-type']!=='application/json')return json(res,403,{error:'请刷新本站页面后重试保存。'});
   if(req.headers.origin&&!['http://127.0.0.1:'+currentPort,'http://localhost:'+currentPort].includes(req.headers.origin))return json(res,403,{error:'来源不匹配。'});
   const b=JSON.parse((await body(req)).toString('utf8'));
   return await serial(async()=>{
    if(p==='/api/draft'){
     if(!/^[a-z0-9_-]{1,60}$/.test(b.lesson||'')||typeof b.file!=='string'||b.file.length>200||/[\\/\x00-\x1f]/.test(b.file)||typeof b.text!=='string'||b.text.length>500000)throw Error('草稿格式无效，单文件最多50万字符。');
     const found=await findDraft(b.lesson,b.file),alias=entryAliases.get(b.file);
     const storageFile=alias&&(b.file===alias.current||found?.file===alias.current)?alias.current:b.file;
     const key=draftKey(storageFile),folder=path.join(DATA,'代码草稿',b.lesson),target=path.join(folder,key+'.json');
     const previous=found?.draft||{revision:0};
     if(previous.revision!==b.baseRevision)return json(res,409,{error:'另一个页面更新了这个草稿。当前输入仍在页面，请先下载当前草稿，再刷新载入最新版本。'});
     await fs.mkdir(folder,{recursive:true});
     if(previous.updatedAt&&previous.revision%10===0)await fs.copyFile(found.target,path.join(BACKUP,'代码草稿-'+b.lesson+'-'+key.slice(0,8)+'-'+Date.now()+'.json'));
     const draft={lesson:b.lesson,file:storageFile,revision:previous.revision+1,text:b.text,updatedAt:now()};
     const temporary=target+'.tmp-'+process.pid,handle=await fs.open(temporary,'w');
     try{await handle.writeFile(JSON.stringify(draft,null,2),'utf8');await handle.sync();}finally{await handle.close();}
     await fs.rename(temporary,target);return json(res,200,{draft:{...draft,file:b.file}});
    }
    if(p==='/api/state'){
     if(b.baseRevision!==state.revision)return json(res,409,{error:'另一个页面已保存更新，请刷新后继续；当前输入会保留在页面。',state});
     const next=validate(b.state);next.revision=state.revision;return json(res,200,{state:await commit(next)});
    }
    if(p==='/api/import')return json(res,200,{state:await commit({...validate(b.state),revision:state.revision},true)});
    if(p==='/api/backup'){await backup();return json(res,200,{ok:true});}
    if(p==='/api/stop'){
     json(res,200,{ok:true});
     setTimeout(()=>server.close(()=>process.exit(0)),80);
     setTimeout(()=>process.exit(0),1600).unref();
     return;
    }
    if(p==='/api/restore'){
     if(typeof b.name!=='string'||path.basename(b.name)!==b.name||!b.name.endsWith('.json'))throw Error('备份名称无效。');
     const restored=validate(JSON.parse(await fs.readFile(path.join(BACKUP,b.name),'utf8')));return json(res,200,{state:await commit({...restored,revision:state.revision},true)});
    }
    if(p==='/api/attachment'){
     if(!/^[a-z0-9_-]{1,60}$/.test(b.lesson)||!['image/png','image/jpeg','image/webp','text/plain'].includes(b.type))throw Error('只接收 PNG、JPG、WebP 或 TXT 实验附件。');
     const raw=Buffer.from(b.data||'','base64');if(raw.length>3_000_000)throw Error('附件不能超过 3MB。');
     const ext={'image/png':'.png','image/jpeg':'.jpg','image/webp':'.webp','text/plain':'.txt'}[b.type];
     const name=b.lesson+'-'+crypto.randomBytes(8).toString('hex')+ext;await fs.mkdir(path.join(DATA,'附件'),{recursive:true});await fs.writeFile(path.join(DATA,'附件',name),raw);
     return json(res,200,{name,url:'/attachments/'+name,original:String(b.name).slice(0,150)});
    }
    return json(res,404,{error:'未找到操作。'});
   });
  }
  if(!['GET','HEAD'].includes(req.method))return json(res,405,{error:'不支持此操作。'});
  let base=path.join(ROOT,'web'),relative=p==='/'?'index.html':p.slice(1);
  if(p.startsWith('/docs/')){base=path.join(ROOT,'资料');relative=p.slice(6);}
  else if(p.startsWith('/examples/')){base=path.join(ROOT,'实验工程');relative=p.slice(10);}
  else if(p.startsWith('/sdk/')){base=path.join(ROOT,'固件依赖','SDK','source');relative=p.slice(5);}
  else if(p.startsWith('/practice/')){base=path.join(ROOT,'手敲工程');relative=p.slice(10);}
  else if(p.startsWith('/attachments/')){base=path.join(DATA,'附件');relative=p.slice(13);}
  const target=path.resolve(base,relative);if(!target.startsWith(base+path.sep))return json(res,403,{error:'路径不允许访问。'});
  const stat=await fs.stat(target);if(!stat.isFile())return json(res,404,{error:'文件不存在。'});
  const type=MIME[path.extname(target).toLowerCase()]||'application/octet-stream';
  // The tour is a self-contained HTML document; keep the ordinary app policy unchanged.
  const scriptPolicy=p==='/launchpad-tour.html'?"'self' 'unsafe-inline' https://cdn.jsdelivr.net":"'self'";
  const headers={'Content-Type':type,'X-Content-Type-Options':'nosniff','Cache-Control':'no-cache','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src "+scriptPolicy+"; connect-src 'self'; object-src 'self'; frame-src 'self'; base-uri 'self'; frame-ancestors 'self'"};
  if(req.headers.range&&type==='application/pdf'){
   const m=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range);if(m){const start=Number(m[1]),end=Math.min(m[2]?Number(m[2]):stat.size-1,stat.size-1);if(start<=end){const f=await fs.open(target,'r'),buf=Buffer.alloc(end-start+1);await f.read(buf,0,buf.length,start);await f.close();res.writeHead(206,{...headers,'Content-Range':`bytes ${start}-${end}/${stat.size}`,'Content-Length':buf.length,'Accept-Ranges':'bytes'});return res.end(buf);}}
  }
  res.writeHead(200,{...headers,'Content-Length':stat.size});res.end(req.method==='HEAD'?undefined:await fs.readFile(target));
 }catch(e){if(!res.headersSent)json(res,e.code==='ENOENT'?404:400,{error:e.code==='ENOENT'?'文件不存在。':e.message});else res.end();}
});
function openBrowser(port){if(process.platform==='win32')execFile('cmd.exe',['/d','/c','start','','http://127.0.0.1:'+port],{windowsHide:true});}
for(let port=PORT;port<PORT+15;port++){
 const occupied=await new Promise(resolve=>{server.once('error',resolve);server.listen(port,'127.0.0.1',()=>{server.removeAllListeners('error');resolve(null);});});
 if(!occupied){currentPort=port;break;}
 if(occupied.code!=='EADDRINUSE')throw occupied;
 try{const r=await fetch('http://127.0.0.1:'+port+'/api/health',{signal:AbortSignal.timeout(1000)});const h=await r.json();if(h.app===APP&&h.workspace===WORKSPACE){if(args.includes('--open'))openBrowser(port);process.exit(0);}}catch{}
 if(port===PORT+14)throw Error('没有可用的本机端口，请关闭重复运行的学习网站后重试。');
}
await fs.mkdir(path.join(ROOT,'.runtime'),{recursive:true});
await fs.writeFile(path.join(ROOT,'.runtime',`server-${currentPort}.json`),JSON.stringify({pid:process.pid,port:currentPort,workspace:WORKSPACE,data:DATA}));
console.log('Local: http://127.0.0.1:'+currentPort);
if(args.includes('--open'))openBrowser(currentPort);
process.on('SIGINT',()=>server.close(()=>process.exit(0)));process.on('SIGTERM',()=>server.close(()=>process.exit(0)));
