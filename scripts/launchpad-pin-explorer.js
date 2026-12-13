/* Inlined by build_launchpad_tour.mjs. Uses only the already bundled r160 + GSAP. */
function createLaunchpadExplorer({THREE,gsap,camera,renderer,data,listen,post,render,reduced}) {
  const records=data.pinMap.records,canvas=renderer.domElement;
  const ui=document.createElement('section');ui.className='pin-explorer';ui.hidden=true;
  ui.innerHTML=`<div class="explorer-heading"><b>LP-MSPM0G3507</b><span>实物引脚定位 · Rev A</span></div>
    <div class="explorer-state" role="status" aria-live="polite">整板视图 · 在下方选择一个引脚</div>
    <svg class="pin-leader" aria-hidden="true"><path class="leader-shadow"/><path class="leader-white"/><circle class="leader-halo" r="9"/><circle class="leader-dot" r="4"/><path class="leader-arrow"/></svg>
    <div class="pin-callout" hidden><div class="pin-callout-head"><strong></strong><span></span></div><div class="pin-callout-location"></div><div class="pin-visibility"></div><label>查看位置<select aria-label="切换引脚实际位置"></select></label><button class="pin-return" type="button">回到这个引脚 ↗</button></div>
    <nav class="explorer-controls" aria-label="主板视角"><button data-view="overview">整板</button><button data-view="top">正面</button><button data-view="bottom">背面</button><button data-view="focus">定位所选</button><button data-view="out" aria-label="缩小主板">−</button><button data-view="in" aria-label="放大主板">＋</button></nav>
    <div class="explorer-help">左键旋转 · 右键 / Shift 拖动平移 · 滚轮缩放</div>`;
  document.body.appendChild(ui);
  const $=s=>ui.querySelector(s),card=$('.pin-callout'),state=$('.explorer-state'),locationLabel=$('.pin-callout-location'),visibility=$('.pin-visibility'),selector=$('select');
  const line=$('.leader-white'),shadow=$('.leader-shadow'),dot=$('.leader-dot'),halo=$('.leader-halo'),arrow=$('.leader-arrow'),svg=$('svg');
  const view={theta:.45,phi:.52,radius:17,tx:0,ty:0,tz:0};
  let active=false,dead=false,suspended=false,selected=null,target=null,tween=null,raf=0,requestId=0,manual=false,lastSide='right',lastSize='',frames=0,lastFrame=0,lastMoving=false,samples=[],docking=null,afterDock=null,dockMetrics=null;
  canvas.dataset.instance=crypto.randomUUID();
  let drag=null;const pointers=new Map(),ray=new THREE.Ray(),direction=new THREE.Vector3();
  // Cheap physical blockers: board slab, actual chip packages and fitted connectors.
  // Contact openings are handled by their outward-facing anchor, not a filled hole.
  const blockers=[];
  function block(ref,min,max){blockers.push({ref,box:new THREE.Box3(new THREE.Vector3(...min),new THREE.Vector3(...max))});}
  block('PCB',[-data.board.heightMm*.04,-.128,-data.board.widthMm*.04],[data.board.heightMm*.04,0,data.board.widthMm*.04]);
  const world=(x,y,z)=>[-y*.08,z*.08,-x*.08];
  for(const [ref,half,height] of [['MSP1',5,1.5],['XDS1',7,1.1]]){const c=data.relief.components.find(c=>c.ref===ref);block(ref,world(c.xy[0]+half,c.xy[1]+half,0),world(c.xy[0]-half,c.xy[1]-half,height));}
  for(const c of data.relief.components.filter(c=>c.bboxMm&&(c.ref==='USB2'||data.relief.connectors.some(k=>k.ref===c.ref)))){const b=c.bboxMm;block(c.ref,world(b[3],b[4],b[2]),world(b[0],b[1],b[5]));}
  function size(){return docking?.viewport||{w:innerWidth,h:innerHeight};}
  function invalidate(){if(!active||dead||suspended||document.hidden||raf)return;raf=requestAnimationFrame(()=>{raf=0;if(active&&!dead&&!suspended)render();});}
  function stop(){tween?.kill();tween=null;docking=null;afterDock=null;if(!dockMetrics?.finishing)dockMetrics=null;lastMoving=false;ui.dataset.moving='false';}
  function radiusFor(span){const {w,h}=size(),usable=Math.min(w/(w<620?1.05:1.35),h*.65);return Math.max(1.4,span/(2*Math.tan(Math.PI/8))*(h/Math.max(100,usable)));}
  function desired(t){let d=new THREE.Vector3(...t.direction).normalize();const radius=radiusFor(t.span),anchor=new THREE.Vector3(...t.anchor);for(const elevation of [null,2.5,5,10]){const candidate=elevation===null?d.clone():new THREE.Vector3(t.direction[0],(t.side==='bottom'?-1:1)*elevation,t.direction[2]).normalize();d=candidate;if(!occlusion(t,anchor.clone().addScaledVector(d,radius)))break;}return {theta:Math.atan2(d.x,d.z),phi:Math.acos(d.y),radius,tx:t.anchor[0],ty:t.anchor[1],tz:t.anchor[2]};}
  function move(to,instant=false){stop();manual=false;const tau=Math.PI*2;to.theta=view.theta+((to.theta-view.theta+Math.PI)%tau+tau)%tau-Math.PI;
    if(instant||reduced){Object.assign(view,to);invalidate();return;}
    const flip=(view.phi-Math.PI/2)*(to.phi-Math.PI/2)<0;
    ui.dataset.moving='true';
    tween=gsap.timeline({onUpdate:invalidate,onComplete:()=>{tween=null;ui.dataset.moving='false';invalidate();}});
    if(flip){tween.to(view,{radius:Math.max(view.radius,to.radius,13),duration:.18,ease:'power2.out'}).to(view,{theta:to.theta,phi:to.phi,tx:to.tx,ty:to.ty,tz:to.tz,duration:.52,ease:'power2.inOut'}).to(view,{radius:to.radius,duration:.26,ease:'power2.out'});}
    else tween.to(view,{...to,duration:.75,ease:'power2.inOut'});
  }
  function select(selection,id=0,instant=false){
    const r=records.find(r=>r.name===selection?.name);if(!r)return false;
    selected=r;target=r.locations.find(t=>t.id===selection.target)||r.locations.find(t=>t.id===r.defaultTarget);requestId=id;
    card.hidden=false;svg.hidden=false;$('.pin-callout-head strong').textContent=r.name;$('.pin-callout-head span').textContent='芯片 '+r.number+' 脚';
    selector.replaceChildren(...r.locations.map(t=>{const o=document.createElement('option');o.value=t.id;o.textContent=t.label+(t.kind==='chip'?' · 芯片脚':t.kind==='hole'?' · 预留焊孔':t.side==='bottom'?' · 背面插孔':' · 板上针位')+(t.conditional?' · 有连接条件':'');return o;}));selector.value=target.id;
    locationLabel.textContent=target.label+(target.kind==='hole'?' · 未装排针':target.side==='bottom'?' · 板背面':' · 元件面');locationLabel.title=target.condition;
    state.textContent=r.name+' · '+target.label;ui.dataset.pin=r.name;ui.dataset.target=target.id;canvas.dataset.pin=r.name;
    move(desired(target),instant);post('focused',{name:r.name,target:target.id,requestId:id});return true;
  }
  function overviewValues(side='top'){const {w,h}=size();return {theta:.1,phi:side==='bottom'?Math.PI-.8:.8,radius:Math.max(radiusFor(5.2),10.2*h/(2*Math.tan(Math.PI/8)*w*.86)),tx:0,ty:0,tz:0};}
  function overview(side='top',instant=false){stop();manual=false;move(overviewValues(side),instant);state.textContent=(side==='bottom'?'背面':'整板')+'视图'+(selected?' · 已选 '+selected.name:' · 在下方选择引脚');}
  // Carry the live cinematic camera into the dock. Responsive framing converges
  // continuously to the exact explorer pose; no second canvas or final-frame snap.
  function dock(aim,duration){
    stop();const delta=camera.position.clone().sub(aim),radius=delta.length();
    const from={theta:Math.atan2(delta.x,delta.z),phi:Math.acos(delta.y/radius),radius,tx:aim.x,ty:aim.y,tz:aim.z,offsetX:camera.view?.enabled?camera.view.offsetX/camera.view.fullWidth:0,offsetY:camera.view?.enabled?camera.view.offsetY/camera.view.fullHeight:0};
    Object.assign(view,from);target=null;card.hidden=true;svg.hidden=true;active=true;manual=false;docking={from,t:0,viewport:{w:innerWidth,h:innerHeight}};dockMetrics={last:0,intervals:[],resizes:+canvas.dataset.resizes||0,finishing:false};ui.dataset.moving='true';canvas.dataset.mode='docking';
  }
  function dockFrame(progress,viewport){if(!docking||dead)return;docking.t=Math.max(0,Math.min(1,progress));docking.viewport=viewport;applyDock();if(!suspended&&!document.hidden)render();}
  function finishDock(){if(!docking)return;applyDock();docking=null;if(dockMetrics)dockMetrics.finishing=true;ui.dataset.moving='false';}
  function applyDock(){if(!docking)return;const {from,t}=docking,to=overviewValues();for(const key of Object.keys(to))view[key]=from[key]+(to[key]-from[key])*t;}
  function enter(selection,id=0){const was=active;active=true;ui.hidden=false;document.body.classList.add('exploring');canvas.tabIndex=0;canvas.setAttribute('aria-label','可旋转的主板：方向键旋转，Shift加方向键平移，加减缩放，R定位所选引脚');canvas.dataset.mode='browse';if(docking){if(selection)afterDock={selection,id};}else if(selection)select(selection,id,!was);else if(!was)overview('top',true);else state.textContent='整板视图 · 在下方选择一个引脚';invalidate();}
  function exit(){active=false;stop();cancelAnimationFrame(raf);raf=0;ui.hidden=true;document.body.classList.remove('exploring');canvas.dataset.mode='tour';pointers.clear();drag=null;}
  function project(a){const p=new THREE.Vector3(...a).project(camera);return {x:(p.x*.5+.5)*innerWidth,y:(.5-p.y*.5)*innerHeight,z:p.z};}
  function occlusion(t,position=camera.position){const p=new THREE.Vector3(...t.anchor),delta=position.clone().sub(p);const back=t.side==='bottom'?delta.y>0:delta.y<0;if(back)return '背面';const length=delta.length();direction.copy(p).sub(position).normalize();ray.set(position,direction);const hit=new THREE.Vector3();for(const b of blockers){if(b.ref===t.ref&&t.kind!=='chip')continue;if(ray.intersectBox(b.box,hit)&&hit.distanceTo(position)<length-.035)return '被遮挡';}return '';}
  function updateCamera(){const {w,h}=size();camera.aspect=w/h;camera.clearViewOffset();if(docking)camera.setViewOffset(w,h,w*docking.from.offsetX*(1-docking.t),h*docking.from.offsetY*(1-docking.t),w,h);else if(target){camera.setViewOffset(w,h,w<620?w*.25:w*.12,w<620?-h*.13:-h*.04,w,h);}const outward=new THREE.Vector3(Math.sin(view.phi)*Math.sin(view.theta),Math.cos(view.phi),Math.sin(view.phi)*Math.cos(view.theta));camera.position.set(view.tx,view.ty,view.tz).addScaledVector(outward,view.radius);if(manual){for(const b of blockers){if(b.box.containsPoint(camera.position)){ray.set(camera.position,outward);const exit=ray.intersectBox(b.box,new THREE.Vector3());if(exit){view.radius+=camera.position.distanceTo(exit)+.04;camera.position.copy(exit).addScaledVector(outward,.04);}}}}camera.lookAt(view.tx,view.ty,view.tz);camera.updateMatrixWorld();canvas.dataset.view=[view.theta,view.phi,view.radius,view.tx,view.ty,view.tz].map(v=>v.toFixed(5)).join(',');}
  function updateLabel(){
    frames++;canvas.dataset.frames=String(frames);const now=performance.now(),moving=ui.dataset.moving==='true';if(lastFrame&&lastMoving&&moving)samples.push(now-lastFrame);if(samples.length>3600)samples.shift();lastFrame=now;lastMoving=moving;if(samples.length&&(!moving||frames%30===0)){const ordered=[...samples].sort((a,b)=>a-b),elapsed=samples.reduce((a,b)=>a+b,0);canvas.dataset.performance=JSON.stringify({frames:samples.length,seconds:+(elapsed/1000).toFixed(3),fps:+(samples.length*1000/elapsed).toFixed(1),p95ms:+ordered[Math.floor(ordered.length*.95)].toFixed(2)});}
    if(dockMetrics){if(dockMetrics.last)dockMetrics.intervals.push(now-dockMetrics.last);dockMetrics.last=now;if(dockMetrics.finishing){const ordered=dockMetrics.intervals.sort((a,b)=>a-b),elapsed=ordered.reduce((a,b)=>a+b,0);if(ordered.length)canvas.dataset.dockPerformance=JSON.stringify({frames:ordered.length,seconds:+(elapsed/1000).toFixed(3),fps:+(ordered.length*1000/elapsed).toFixed(1),p95ms:+ordered[Math.floor(ordered.length*.95)].toFixed(2),maxMs:+ordered.at(-1).toFixed(2),over50ms:ordered.filter(x=>x>50).length,bufferResizes:(+canvas.dataset.resizes||0)-dockMetrics.resizes});dockMetrics=null;}}
    if(!target){svg.hidden=true;return;}
    const {w,h}=size(),p=project(target.anchor),behind=p.z>1||p.z< -1;
    const outside=behind||p.x<12||p.x>w-12||p.y<50||p.y>h-56;
    let x=p.x,y=p.y;if(behind){x=w-x;y=h-y;}
    x=Math.max(12,Math.min(w-12,x));y=Math.max(52,Math.min(h-57,y));
    const occ=occlusion(target),message=outside?'画外 · 点击下方按钮重新定位':occ?occ+' · 虚线指示真实位置':'针位可见 · 白点对准实际接点';
    visibility.textContent=message;ui.dataset.visibility=outside?'offscreen':occ==='背面'?'back':occ?'occluded':'visible';
    if(p.x>w*.7)lastSide='left';else if(p.x<w*.45)lastSide='right';
    card.classList.remove('minimized');
    let cw=card.offsetWidth,ch=card.offsetHeight;const safe=12;
    const placements=()=>{const left=safe,right=Math.max(safe,w-cw-safe),top=52,bottom=Math.max(top,h-ch-55);return [{x:lastSide==='left'?left:right,y:Math.min(62,bottom)},{x:lastSide==='left'?right:left,y:top},{x:left,y:bottom},{x:right,y:bottom}];};
    const clear=pos=>x<pos.x-4||x>pos.x+cw+4||y<pos.y-4||y>pos.y+ch+4;
    let placement=placements().find(clear);
    if(!placement){card.classList.add('minimized');cw=card.offsetWidth;ch=card.offsetHeight;placement=placements().find(clear);}
    const {x:lx,y:ly}=placement||placements()[0];
    card.style.transform='translate('+lx+'px,'+ly+'px)';
    const ex=Math.max(lx+10,Math.min(lx+cw-10,x)),ey=y>ly+ch?ly+ch:y<ly?ly:Math.max(ly+12,Math.min(ly+ch-12,y));
    const path='M '+x.toFixed(2)+' '+y.toFixed(2)+' L '+x.toFixed(2)+' '+((y+ey)/2).toFixed(2)+' L '+ex.toFixed(2)+' '+ey.toFixed(2);
    line.setAttribute('d',path);shadow.setAttribute('d',path);line.setAttribute('stroke-dasharray',outside||occ?'4 4':'none');
    for(const el of [dot,halo]){el.setAttribute('cx',x);el.setAttribute('cy',y);}dot.style.fill=occ||outside?'#101820':'#fff';
    const heading=Math.atan2((behind?h-p.y:p.y)-h/2,(behind?w-p.x:p.x)-w/2),ux=Math.cos(heading),uy=Math.sin(heading);
    arrow.setAttribute('d',outside?'M '+(x-ux*9-uy*5)+' '+(y-uy*9+ux*5)+' L '+x+' '+y+' L '+(x-ux*9+uy*5)+' '+(y-uy*9-ux*5):'');
    ui.dataset.anchorX=p.x.toFixed(3);ui.dataset.anchorY=p.y.toFixed(3);ui.dataset.endpointX=x.toFixed(3);ui.dataset.endpointY=y.toFixed(3);
  }
  function resize(){const key=innerWidth+'x'+innerHeight;if(key===lastSize)return;lastSize=key;if(docking)applyDock();else if(active&&!manual){stop();if(target)Object.assign(view,desired(target));else overview(camera.position.y<0?'bottom':'top',true);}invalidate();}
  function takeOver(){stop();manual=true;state.textContent=selected?'自由观察 · '+selected.name:'自由观察 · 点“整板”复位';}
  function pan(dx,dy){const scale=view.radius*.0018,right=new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld,0),up=new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld,1);const d=right.multiplyScalar(-dx*scale).add(up.multiplyScalar(dy*scale));view.tx=Math.max(-10,Math.min(10,view.tx+d.x));view.ty=Math.max(-5,Math.min(5,view.ty+d.y));view.tz=Math.max(-8,Math.min(8,view.tz+d.z));}
  function zoom(amount){takeOver();view.radius=Math.max(.85,Math.min(42,view.radius*Math.exp(amount)));invalidate();}
  function chooseAt(x,y){const candidates=[];
    for(const r of records){for(const t of r.locations){const p=project(t.anchor);if(p.z< -1||p.z>1)continue;const distance=Math.hypot(p.x-x,p.y-y);if(distance<13&&!occlusion(t))candidates.push({name:r.name,target:t.id,t,p,distance});}}
    candidates.sort((a,b)=>a.distance-b.distance);const best=candidates[0],next=candidates[1];if(!best)return;
    if(next&&Math.hypot(next.p.x-best.p.x,next.p.y-best.p.y)<7){move({...desired(best.t),radius:Math.max(1,Math.min(view.radius*.55,radiusFor(.7)))});state.textContent='针位较密，已放大附近 · 请再点一次确认';return;}
    const selection={name:best.name,target:best.target};if(window.parent!==window)post('pick',selection);else select(selection);
  }
  listen(canvas,'contextmenu',e=>{if(active)e.preventDefault();});
  listen(canvas,'pointerdown',e=>{if(!active)return;takeOver();canvas.focus({preventScroll:true});canvas.setPointerCapture(e.pointerId);pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});drag={x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY,moved:false,pan:e.button===2||e.button===1||e.shiftKey};if(pointers.size===2){const p=[...pointers.values()];drag.distance=Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y);drag.moved=true;}e.preventDefault();});
  listen(canvas,'pointermove',e=>{if(!active||!drag||!pointers.has(e.pointerId))return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});if(Math.hypot(e.clientX-drag.startX,e.clientY-drag.startY)>5)drag.moved=true;
    if(pointers.size===2){const p=[...pointers.values()],distance=Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y);if(drag.distance)view.radius=Math.max(.85,Math.min(42,view.radius*drag.distance/Math.max(1,distance)));drag.distance=distance;pan(dx*.5,dy*.5);}
    else if(drag.pan)pan(dx,dy);else{view.theta-=dx*.008;view.phi=Math.max(.06,Math.min(Math.PI-.06,view.phi-dy*.008));}
    drag.x=e.clientX;drag.y=e.clientY;invalidate();});
  const release=e=>{if(!pointers.has(e.pointerId))return;const pick=drag&&!drag.moved&&e.type==='pointerup';pointers.delete(e.pointerId);if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId);if(pick)chooseAt(e.clientX,e.clientY);drag=null;if(pointers.size)pointers.clear();};
  listen(canvas,'pointerup',release);listen(canvas,'pointercancel',release);listen(canvas,'lostpointercapture',e=>{pointers.delete(e.pointerId);if(!pointers.size)drag=null;});
  listen(canvas,'wheel',e=>{if(!active)return;e.preventDefault();zoom(Math.max(-.3,Math.min(.3,e.deltaY*.001)));},{passive:false});
  listen(canvas,'keydown',e=>{if(!active)return;if(e.key==='+'||e.key==='=')zoom(-.15);else if(e.key==='-')zoom(.15);else if(e.key.toLowerCase()==='r'){if(selected)select({name:selected.name,target:target.id},requestId);else overview();}else if(e.key==='Home')overview();else if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)){takeOver();const x=e.key==='ArrowLeft'?-12:e.key==='ArrowRight'?12:0,y=e.key==='ArrowUp'?-12:e.key==='ArrowDown'?12:0;if(e.shiftKey)pan(x,y);else{view.theta-=x*.02;view.phi=Math.max(.06,Math.min(Math.PI-.06,view.phi-y*.02));}invalidate();}else return;e.preventDefault();});
  listen(ui,'click',e=>{const key=e.target.closest('[data-view]')?.dataset.view;if(!key)return;if(key==='in'||key==='out')zoom(key==='in'?-.2:.2);else if(key==='focus'){if(selected)select({name:selected.name,target:target.id},requestId);else overview();}else overview(key==='bottom'?'bottom':'top');});
  listen($('.pin-return'),'click',()=>select({name:selected.name,target:target.id},requestId));
  listen(selector,'change',()=>{const selection={name:selected.name,target:selector.value};select(selection,requestId);post('pick',selection);});
  return {get active(){return active;},dock,dockFrame,finishDock,enter,exit,select,resize,updateCamera,updateLabel,invalidate,setSuspended(value){suspended=value;lastMoving=false;lastFrame=0;if(value){tween?.pause();cancelAnimationFrame(raf);raf=0;}else{tween?.resume();invalidate();}},dispose(){exit();dead=true;ui.remove();}};
}
