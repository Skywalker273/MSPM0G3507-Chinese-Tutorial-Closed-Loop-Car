import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {sampleHole,polygonArea,pointInPolygon} from './prepare_launchpad_drills.mjs';

const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const dir=path.join(ROOT,'资料','LP-MSPM0G3507','reference-upgrade');
const source=JSON.parse(await fs.readFile(path.join(ROOT,'资料','LP-MSPM0G3507','mesh-work','board-scene.json'),'utf8'));
const parts=JSON.parse(await fs.readFile(path.join(dir,'render-parts.json'),'utf8'));
const drills=JSON.parse(await fs.readFile(path.join(dir,'drill-contours.json'),'utf8'));
const kernel=await fs.readFile(path.join(ROOT,'scripts','launchpad-relief.js'),'utf8');
const vendor=await fs.readFile(path.join(ROOT,'资料','LP-MSPM0G3507','vendor','three-r160.min.js'),'utf8');
const sandbox={console:{warn(){},log(){},error:console.error}};vm.createContext(sandbox);vm.runInContext(vendor,sandbox);
const T=sandbox.THREE;assert.equal(T.REVISION,'160');
const checks=[],warnings=[];
function check(name,fn){try{const details=fn();checks.push({name,pass:true,...details});console.log('✓ '+name);}catch(error){checks.push({name,pass:false,message:error.message});console.error('✗ '+name+': '+error.message);}}
function shapeOf(outline,holes){const s=new T.Shape(outline.map(p=>new T.Vector2(...p)));for(const ring of holes)s.holes.push(new T.Path(ring.map(p=>new T.Vector2(...p))));return s;}
function geometryStats(g,depth){
  const p=g.attributes.position,n=g.attributes.normal,ix=g.index,triangles=[],top=[];let volume=0,topArea=0,finite=true;
  const index=i=>ix?ix.getX(i):i,count=ix?ix.count:p.count;
  for(const a of Object.values(g.attributes))for(const x of a.array)if(!Number.isFinite(x))finite=false;
  for(let i=0;i<count;i+=3){
    const vs=[0,1,2].map(j=>{const k=index(i+j);return[p.getX(k),p.getY(k),p.getZ(k)];});
    const [a,b,c]=vs;
    volume+=(a[0]*(b[1]*c[2]-b[2]*c[1])+a[1]*(b[2]*c[0]-b[0]*c[2])+a[2]*(b[0]*c[1]-b[1]*c[0]))/6;
    if(vs.every(v=>Math.abs(v[2]-depth)<1e-5)){
      const area=Math.abs((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]))/2;
      if(area>1e-12){top.push(vs.map(v=>v.slice(0,2)));topArea+=area;}
    }
  }
  return {vertexCount:p.count,finite,volumeMm3:Math.abs(volume),topAreaMm2:topArea,topTriangles:top};
}
function containsTriangle(p,[a,b,c]){
  const cross=(p,q,r)=>(q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0]);
  const x=cross(a,b,p),y=cross(b,c,p),z=cross(c,a,p),e=1e-8;
  return(x>=-e&&y>=-e&&z>=-e)||(x<=e&&y<=e&&z<=e);
}
const outline=source.board.outline,t=source.board.nominalThicknessMm;
const expectedArea=polygonArea(outline)-drills.contours.reduce((s,c)=>s+polygonArea(c.points),0);
const fixed=new T.ExtrudeGeometry(shapeOf(outline,drills.contours.map(c=>c.points)),{depth:t,steps:1,bevelEnabled:false,curveSegments:8});
const fixedStats=geometryStats(fixed,t);
const unsafe=new T.ExtrudeGeometry(shapeOf(outline,parts.holes.map(sampleHole)),{depth:t,steps:1,bevelEnabled:false,curveSegments:8});
const unsafeStats=geometryStats(unsafe,t);
check('407源钻孔的5长槽使用源焊盘全局旋转',()=>{
  assert.equal(parts.holes.length,407);const slots=parts.holes.filter(h=>h.type===2);assert.equal(slots.length,5);
  for(const h of slots){const pad=source.pads.find(p=>p.id===h.sourcePadId);assert.ok(pad);assert.equal(h.rotation,(pad.rotation+pad.holeRotation)%360);}
  return {slots:slots.map(h=>({sourcePadId:h.sourcePadId,rotation:h.rotation}))};
});
check('相交U槽并集后405独立洞环完整保留407钻孔来源',()=>{
  assert.equal(drills.contours.length,405);assert.equal(drills.contours.filter(c=>c.kind==='thermal-isolation-union-slot').length,1);
  assert.deepEqual(drills.contours.flatMap(c=>c.sourceHoleIndices).sort((a,b)=>a-b),parts.holes.map((_,i)=>i));
  const merged=drills.contours.find(c=>c.sourceHoleIndices.length===3),polys=merged.sourceHoleIndices.map(i=>sampleHole(parts.holes[i]));
  let samples=0,mismatches=0;
  for(let x=-16.7;x<-13.8;x+=.023)for(let y=-28.2;y<-23.5;y+=.023){samples++;if(pointInPolygon([x,y],merged.points)!==polys.some(p=>pointInPolygon([x,y],p)))mismatches++;}
  assert.equal(mismatches,0);return {independentContours:405,sourceHoles:407,occupancySamples:samples,mismatches,unionAreaMm2:polygonArea(merged.points)};
});
check('真实Three r160 Earcut三角化后帽面面积、闭合体积与独立多边形面积一致',()=>{
  assert.ok(fixedStats.finite);assert.ok(Math.abs(fixedStats.topAreaMm2-expectedArea)<.02);
  assert.ok(Math.abs(fixedStats.volumeMm3-expectedArea*t)<.04);
  assert.ok(expectedArea>5500&&expectedArea<58.42*106.553);
  return {expectedAreaMm2:expectedArea,triangulatedAreaMm2:fixedStats.topAreaMm2,expectedVolumeMm3:expectedArea*t,triangulatedVolumeMm3:fixedStats.volumeMm3,vertices:fixedStats.vertexCount};
});
check('PCB帽面不会盖住任何源钻孔中心',()=>{
  const covered=parts.holes.flatMap((h,i)=>fixedStats.topTriangles.some(tr=>containsTriangle(h.xy,tr))?[i]:[]);
  assert.deepEqual(covered,[]);return {holeCentersTested:407,coveredHoleCenters:covered.length};
});
check('61缺失STEP包络全部未进入可见原生源体',()=>{
  const missing=new Set(source.componentBodies.filter(b=>b.isStepEnvelope).map(b=>b.sourceIndex));assert.equal(missing.size,61);
  const byIndex=new Map(source.componentBodies.map(b=>[b.sourceIndex,b]));
  for(const b of [...parts.bodies,...parts.switchBodies]){assert.ok(!missing.has(b.sourceIndex));const original=byIndex.get(b.sourceIndex);assert.ok(original&&!original.isStepEnvelope);assert.deepEqual(b.contour,original.contour);assert.equal(b.z0,original.minZMm);assert.equal(b.z1,original.maxZMm);}
  return {excludedEnvelopes:missing.size,visibleNativeSourceBodies:parts.bodies.length,switchSourceBodies:parts.switchBodies.length};
});

// 仅替换画布与GPU环境烘焙；所有Shape/Extrude/Box/BufferGeometry实际调用r160原实现。
const noop=()=>{};
function canvasMock(){const canvas={width:1,height:1};const context=new Proxy({
  getImageData(x,y,w,h){const data=new Uint8ClampedArray(w*h*4);data.fill(128);return{data,width:w,height:h};},
  createImageData(w,h){return{data:new Uint8ClampedArray(w*h*4),width:w,height:h};},
  createLinearGradient(){return{addColorStop:noop};},createRadialGradient(){return{addColorStop:noop};}
},{get:(o,k)=>k in o?o[k]:noop,set:(o,k,v)=>{o[k]=v;return true;}});canvas.getContext=()=>context;return canvas;}
const capture={phase:null,calls:[],geometries:[]};
class InstrumentedExtrude extends T.ExtrudeGeometry {
  constructor(shape,options){super(shape,options);capture.geometries.push({geometry:this,phase:capture.phase,options:{...options},holeCount:shape?.holes?.length||0,localStats:shape?.holes?.length>=400?geometryStats(this,options.depth):null});}
}
const facade={...T,ExtrudeGeometry:InstrumentedExtrude,PMREMGenerator:class{fromEquirectangular(){return{texture:new T.Texture(),dispose:noop};}dispose(){}}};
const calibrations=JSON.parse(await fs.readFile(path.join(ROOT,'资料','LP-MSPM0G3507','official-photos-calibration.json'),'utf8'));
parts.drillContours=drills;
const data={scale:.08,board:{widthMm:58.42,heightMm:106.553,thicknessMm:1.6,outline},photos:{top:{calibration:calibrations[0].affinePixelFromCadXY},bottom:{calibration:calibrations[1].affinePixelFromCadXY}},relief:parts};
let instrumented=kernel.replace('function qfp(','function qfpOriginal(');
assert.notEqual(instrumented,kernel,'Cannot find qfp geometry function to trace');
instrumented=instrumented.replace(/(\s+)qfp\('MSP1'/,`$1function qfp(...args){capture.calls.push(args);capture.phase=args[0];try{return qfpOriginal(...args);}finally{capture.phase=null;}}$1qfp('MSP1'`);
assert.ok(instrumented.includes('capture.calls.push'),'Cannot install non-mutating qfp trace');
const runtime={document:{createElement:type=>{assert.equal(type,'canvas');return canvasMock();}},console,capture};vm.createContext(runtime);vm.runInContext(instrumented,runtime,{filename:'launchpad-relief.js'});
let root,executionError;const resources=[];
try{root=runtime.buildLaunchpadRelief({THREE:facade,scene:new T.Scene(),renderer:{capabilities:{getMaxAnisotropy:()=>8}},data,resource:r=>{resources.push(r);return r;},topTexture:new T.Texture({width:2000,height:1334}),bottomTexture:new T.Texture({width:2000,height:1334})});}catch(error){executionError=error;}
check('运行完整质感层后所有实际合批顶点/法线/UV有限',()=>{
  if(executionError)throw executionError;let vertices=0;assert.ok(root.children.length>0);
  for(const mesh of root.children)for(const [name,a]of Object.entries(mesh.geometry.attributes)){for(const x of a.array)assert.ok(Number.isFinite(x),name+' non-finite');if(name==='position')vertices+=a.count;}
  return {materialBatches:root.children.length,vertices,audit:root.userData};
});
check('渲染内核实际给PCB两半板体使用405个不相交洞环',()=>{
  if(executionError)throw executionError;
  const pcb=capture.geometries.filter(c=>c.holeCount>=400);assert.equal(pcb.length,2);
  for(const c of pcb){assert.equal(c.holeCount,405);assert.ok(c.localStats.finite);assert.ok(Math.abs(c.localStats.topAreaMm2-expectedArea)<.02);assert.ok(Math.abs(c.localStats.volumeMm3-expectedArea*t/2)<.03);}
  return {slabs:2,holesPerSlab:405};
});
check('主/调试芯片的实际192根引脚逐根落入对应官方焊盘',()=>{
  if(executionError)throw executionError;
  const expected={MSP1:{count:64,pitch:.5,body:10,bodyHeight:1.4,span:12,maxHeight:1.6},XDS1:{count:128,pitch:.4,body:14,bodyHeight:1,span:16,maxHeight:1.2}};
  const details=[];
  for(const [ref,e]of Object.entries(expected)){
    const args=capture.calls.find(a=>a[0]===ref);assert.ok(args);assert.equal(args[1],e.body);assert.equal(args[2],e.bodyHeight);assert.equal(args[3],e.pitch);assert.equal(args[4]*4,e.count);assert.equal(args[5],e.span);
    const geos=capture.geometries.filter(c=>c.phase===ref),leads=geos.filter(c=>!c.options.bevelEnabled),body=geos.find(c=>c.options.bevelEnabled);assert.equal(leads.length,e.count);assert.ok(body);
    body.geometry.computeBoundingBox();const bb=body.geometry.boundingBox;assert.ok(bb.max.y/data.scale<=e.maxHeight+1e-5);assert.ok(bb.min.y/data.scale>=.05-1e-5);
    const pads=source.pads.filter(p=>p.ref===ref);assert.equal(pads.length,e.count);const used=new Set();
    for(const lead of leads){lead.geometry.computeBoundingBox();const a=lead.geometry.boundingBox;
      const rect={xmin:-a.max.z/data.scale,xmax:-a.min.z/data.scale,ymin:-a.max.x/data.scale,ymax:-a.min.x/data.scale};
      const hits=pads.flatMap((p,i)=>{const c=Math.cos(p.rotation*Math.PI/180),s=Math.sin(p.rotation*Math.PI/180),hx=(Math.abs(c)*p.sizeMm[0]+Math.abs(s)*p.sizeMm[1])/2,hy=(Math.abs(s)*p.sizeMm[0]+Math.abs(c)*p.sizeMm[1])/2;return Math.min(rect.xmax,p.xy[0]+hx)-Math.max(rect.xmin,p.xy[0]-hx)>.02&&Math.min(rect.ymax,p.xy[1]+hy)-Math.max(rect.ymin,p.xy[1]-hy)>.02?[i]:[];});
      assert.equal(hits.length,1,ref+' lead must overlap one pad');assert.ok(!used.has(hits[0]),ref+' duplicate pad contact');used.add(hits[0]);
    }
    details.push({ref,leads:leads.length,uniquePadContacts:used.size,nominalBodyMm:e.body,pitchMm:e.pitch,assembledBodyMaxHeightMm:bb.max.y/data.scale});
  }
  assert.equal(root.userData.qfpLeads,192);return {chips:details};
});
warnings.push('Material/BRDF, true component curved topology, GPU shading and shadows are outside this geometry-only test. Canvas/GPU-PMREM are stubbed; Three r160 geometry is real.');
warnings.push('Package evidence: PM0064A local datasheet.pdf p107; PDT0128A official MSP432E401Y datasheet p155 verified by parent, source https://www.ti.com/lit/ds/symlink/msp432e401y.pdf.');
const beforeFix={overlappingShapeHoles:407,triangulatedTopAreaMm2:unsafeStats.topAreaMm2,correctTopAreaMm2:expectedArea,capAreaErrorMm2:unsafeStats.topAreaMm2-expectedArea,volumeErrorMm3:unsafeStats.volumeMm3-expectedArea*t,coveredHoleCenters:parts.holes.flatMap((h,i)=>unsafeStats.topTriangles.some(tr=>containsTriangle(h.xy,tr))?[i]:[]),conclusion:'Intersecting Shape.holes violates Earcut assumptions; use405 pre-unioned contours, retain407 source-drill records.'};
const report={date:'2026-10-29',threeRevision:T.REVISION,passed:checks.filter(c=>c.pass).length,total:checks.length,kernelSha256:crypto.createHash('sha256').update(kernel).digest('hex'),beforeFix,checks,warnings};
await fs.writeFile(path.join(ROOT,'验证','主板质感几何验收.json'),JSON.stringify(report,null,2));
for(const r of resources)r.dispose?.();fixed.dispose();unsafe.dispose();
console.log(JSON.stringify({passed:report.passed,total:report.total,beforeFixAreaErrorMm2:beforeFix.capAreaErrorMm2,beforeFixCoveredCenters:beforeFix.coveredHoleCenters.length}));
if(report.passed!==report.total)process.exitCode=1;
