import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {buildPinMap} from './launchpad-pin-map.mjs';
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const read=async p=>JSON.parse(await fs.readFile(path.join(root,p),'utf8'));
const source=await read('资料/LP-MSPM0G3507/mesh-work/board-scene.json'),pins=await read('web/content/pins.json'),map=await read('web/content/board-pin-map.json');
assert.deepEqual(map,buildPinMap(source,pins));assert.equal(map.records.length,64);
let locations=0,conditional=0;
for(const r of map.records){
 const p=pins.find(p=>p.number===r.number);assert.equal(r.name,p.name);
 const chip=source.pads.find(p=>p.ref==='MSP1'&&Number(p.pin)===r.number);
 const ct=r.locations.find(t=>t.kind==='chip');assert.equal(ct.padId,chip.id);assert.equal(ct.ref,'MSP1');
 assert(r.locations.find(t=>t.id===r.defaultTarget));assert.equal(new Set(r.locations.map(t=>t.id)).size,r.locations.length);
 for(const t of r.locations){locations++;const original=source.pads.find(p=>p.id===t.padId);assert.equal(original.ref,t.ref);assert.equal(original.pin,t.pad);assert.deepEqual(t.xy,original.xy);assert.equal(t.net,original.net);
  assert(Math.abs(t.anchor[0]+original.xy[1]*.08)<1e-6);assert(Math.abs(t.anchor[2]+original.xy[0]*.08)<1e-6);assert(Math.abs(t.anchor[1]-t.heightMm*.08)<1e-6);
  let net=chip.net;for(const e of t.path){assert(net===e.a||net===e.b);const pp=source.pads.filter(p=>p.ref===e.ref);assert(pp.some(p=>p.net===e.a)&&pp.some(p=>p.net===e.b));net=e.a===net?e.b:e.a;}assert.equal(net,t.net);
  if(t.conditional){conditional++;assert(t.condition.includes('需确认')||t.condition.includes('未焊'));}
  if(t.kind==='hole')assert.equal(source.components.find(c=>c.ref===t.ref).fitted,false);
  if(t.side==='bottom'){assert.equal(source.components.find(c=>c.ref===t.ref).side,'BOTTOM');assert(t.heightMm< -10);}
 }
}
const find=name=>map.records.find(p=>p.name===name);
assert.equal(find('PA18').locations.find(t=>t.label==='J3.29').conditional,true);
assert.equal(find('PA23').locations.find(t=>t.label==='J28.10').conditional,true);
assert.equal(find('PA21').defaultTarget,'MSP1.17');
assert.equal(find('VCORE').locations.length,1);
for(const [name,label] of [['PA19','J101.14'],['PA20','J101.16'],['PB21','J27.4'],['PB22','J27.5']])assert(find(name).locations.some(t=>t.label===label));
const report={date:'2026-11-06',pins:64,locations,conditional,passed:true,checks:['芯片脚号与64个官方焊盘逐一对应','全部目标坐标及接点号回对源PCB','每条路径回溯实际器件的两端网络','未焊排针与条件连接不冒充默认接通','PA18/PA19/PA20/PA21/PA23/VCORE/PB21/PB22专项']};
await fs.mkdir(path.join(root,'验证/引脚三维20261106'),{recursive:true});await fs.writeFile(path.join(root,'验证/引脚三维20261106/逐脚数据验收.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
