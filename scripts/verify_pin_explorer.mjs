// Test the shipped controller with the bundled Three math and a DOM fixture.
// The projection oracle reads actual SVG geometry, not the controller's diagnostics.
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const require=createRequire(path.join(root,'验证工具/界面核验/test.cjs'));
const {parseHTML}=require('linkedom');
const html=await fs.readFile(path.join(root,'web/launchpad-tour.html'),'utf8');
const data=JSON.parse(html.match(/id="tour-data">([\s\S]*?)<\/script>/)[1]);
const kernel=await fs.readFile(path.join(root,'scripts/launchpad-pin-explorer.js'),'utf8');
const vendor=await fs.readFile(path.join(root,'资料/LP-MSPM0G3507/vendor/three-r160.min.js'),'utf8');
const results=[];
for(const [width,height] of [[946,310],[1600,450],[358,354],[288,240]]){
 const {document,HTMLElement,Event}=parseHTML('<html><body><canvas></canvas></body></html>');
 Object.defineProperty(HTMLElement.prototype,'offsetWidth',{configurable:true,get(){return this.classList.contains('pin-callout')?(width<620?170:215):width;}});
 Object.defineProperty(HTMLElement.prototype,'offsetHeight',{configurable:true,get(){return this.classList.contains('pin-callout')?140:height;}});
 const callbacks=new Map();let id=0,renderCount=0;
 const context={document,crypto:{randomUUID:()=>`canvas-${width}`},innerWidth:width,innerHeight:height,console:{warn(){}},performance:{now:()=>renderCount*16.67},requestAnimationFrame:fn=>{callbacks.set(++id,fn);return id;},cancelAnimationFrame:id=>callbacks.delete(id)};
 context.window=context;context.parent={};vm.createContext(context);vm.runInContext(vendor,context);vm.runInContext(kernel,context);
 const T=context.THREE,camera=new T.PerspectiveCamera(45,width/height,.03,180),canvas=document.querySelector('canvas'),messages=[];
 let explorer;const render=()=>{renderCount++;explorer.updateCamera();explorer.updateLabel();};
 explorer=context.createLaunchpadExplorer({THREE:T,gsap:{},camera,renderer:{domElement:canvas},data,listen:(el,n,fn,opt)=>el.addEventListener(n,fn,opt),post:(type,value)=>messages.push({type,...value}),render,reduced:true});
 const flush=()=>{for(const [id,fn] of [...callbacks]){callbacks.delete(id);fn();}};
 const press=(key,shiftKey=false)=>{const event=new Event('keydown',{cancelable:true});Object.assign(event,{key,shiftKey});canvas.dispatchEvent(event);flush();};
 const ui=document.querySelector('.pin-explorer');let views=0,maxError=0;
 function compare(t){const p=new T.Vector3(...t.anchor).project(camera),x=(p.x*.5+.5)*width,y=(.5-p.y*.5)*height;
  const expected=[Math.max(12,Math.min(width-12,p.z>1||p.z< -1?width-x:x)),Math.max(52,Math.min(height-57,p.z>1||p.z< -1?height-y:y))];
  const dot=document.querySelector('.leader-dot'),error=Math.hypot(+dot.getAttribute('cx')-expected[0],+dot.getAttribute('cy')-expected[1]);maxError=Math.max(maxError,error);assert(error<=2);views++;
 }
 explorer.enter();flush();
 for(const record of data.pinMap.records){
  for(const target of record.locations){explorer.select({name:record.name,target:target.id});flush();assert.equal(ui.dataset.visibility,'visible',`${width}px ${record.name} ${target.id} recommended view`);compare(target);}
  const target=record.locations.find(t=>t.id===record.defaultTarget);
  for(const orientation of ['ArrowLeft','ArrowDown','ArrowUp']){
   explorer.select({name:record.name});flush();const expectedView=canvas.dataset.view;
   press(orientation);compare(target);press('+');compare(target);press('-');press('-');compare(target);
   explorer.select({name:record.name});flush();assert.equal(canvas.dataset.view,expectedView,record.name+' resets deterministically');
  }
 }
 const before=renderCount;flush();flush();assert.equal(renderCount,before,'idle draws no frames');
 explorer.setSuspended(true);press('ArrowLeft');assert.equal(renderCount,before,'suspended draws no frames');explorer.setSuspended(false);flush();assert(renderCount>before);
 const last=data.pinMap.records.at(-1),anchor=new T.Vector3(...last.locations.find(t=>t.id===last.defaultTarget).anchor);explorer.select({name:last.name});flush();
 const cameraBefore=camera.position.clone(),projectionBefore=anchor.clone().project(camera);explorer.dock(anchor,2);explorer.dockFrame(0,{w:width,h:height});
 assert(camera.position.distanceTo(cameraBefore)<1e-6,'dock begins at the live camera');assert(anchor.clone().project(camera).distanceTo(projectionBefore)<1e-6,'dock begins at the live projection');
 for(let i=1;i<=60;i++)explorer.dockFrame(i/60,{w:width+(288-width)*i/60,h:height+(240-height)*i/60});
 const finalPosition=camera.position.clone(),finalProjection=anchor.clone().project(camera);
 explorer.finishDock();context.innerWidth=288;context.innerHeight=240;explorer.resize();explorer.enter();flush();
 assert(camera.position.distanceTo(finalPosition)<1e-6,'no camera jump when docking ends');assert(anchor.clone().project(camera).distanceTo(finalProjection)<1e-6,'no projection jump when real viewport changes');
 explorer.dispose();assert.equal(document.querySelector('.pin-explorer'),null);assert.equal(callbacks.size,0);
 results.push({width,height,targets:146,views,maxProjectionError:maxError,recommendedViews:'all visible',idleAndSuspend:true,deterministicReset:true});
}
console.log(JSON.stringify(results,null,2));
await fs.mkdir(path.join(root,'验证/引脚三维20261106'),{recursive:true});await fs.writeFile(path.join(root,'验证/引脚三维20261106/投影与视角验收.json'),JSON.stringify(results,null,2));
