'use strict';
// Stable iframe: docking changes only its rectangle, never its document identity.
window.BoardIntro=(()=>{
 const prefix='launchpad-tour:';let active=null,preference=false,sequence=0;
 const isPins=()=>/^#pins(?:\/|$)/.test(location.hash),rootPins=()=>/^#pins\/?$/.test(location.hash);
 const reduced=()=>preference||window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
 const slot=()=>document.getElementById('board-model-slot');
 function send(e,type,extra={}){if(e&&!e.dead)e.frame.contentWindow?.postMessage({type:prefix+type,token:e.token,...extra},location.origin);}
 function lock(e){if(e.locked)return;e.locked=true;e.previousFocus=document.activeElement;e.app=document.getElementById('app');e.appInert=e.app?.inert;e.aria=e.app?.getAttribute('aria-hidden');e.htmlOverflow=document.documentElement.style.overflow;e.bodyOverflow=document.body.style.overflow;if(e.app){e.app.inert=true;e.app.setAttribute('aria-hidden','true');}document.documentElement.style.overflow=document.body.style.overflow='hidden';}
 function unlock(e){if(!e.locked)return;e.locked=false;if(e.app?.isConnected){e.app.inert=!!e.appInert;if(e.aria==null)e.app.removeAttribute('aria-hidden');else e.app.setAttribute('aria-hidden',e.aria);}document.documentElement.style.overflow=e.htmlOverflow;document.body.style.overflow=e.bodyOverflow;}
 function rectangle(){const r=slot()?.getBoundingClientRect();return r&&r.width>0?{left:r.left,top:r.top,width:r.width,height:r.height}:null;}
 function box(e,r){if(r)for(const k of ['left','top','width','height'])e.host.style[k]=r[k].toFixed(2)+'px';}
 function sync(){const e=active;if(!e||e.dead||e.mode!=='browse')return;const r=rectangle();if(!r)return;box(e,r);const visible=r.top+r.height>65&&r.top<innerHeight,suspended=document.hidden||!visible;if(e.suspended!==suspended){e.suspended=suspended;send(e,suspended?'pause':'resume');}e.host.style.visibility=visible?'visible':'hidden';}
 function scheduleSync(){const e=active;if(!e||e.syncRAF)return;e.syncRAF=requestAnimationFrame(()=>{e.syncRAF=0;sync();});}
 function status(e,text){e.status.textContent=text;e.status.hidden=!text;}
 function browse(e){if(e.dead)return;e.frame.style.width=e.frame.style.height='100%';e.frame.style.transform='';e.frame.style.willChange='';cancelAnimationFrame(e.dockRAF);e.dockRAF=0;e.mode='browse';e.host.dataset.mode='browse';e.host.removeAttribute('aria-modal');e.host.setAttribute('role','region');e.host.setAttribute('aria-label','LP-MSPM0G3507 三维引脚模型');e.skip.hidden=true;clearTimeout(e.watch);unlock(e);sync();send(e,'browse',{selection:e.selection,requestId:e.requestId,reduceMotion:reduced()});if(e.ready&&!e.host.dataset.failed)status(e,'');e.previousFocus?.isConnected&&e.previousFocus.focus?.({preventScroll:true});}
 function dock(e,duration=650){
  if(!e||e.dead||e.mode==='browse'||e.mode==='docking')return;
  e.mode='docking';e.host.dataset.mode='docking';e.skip.hidden=true;clearTimeout(e.watch);unlock(e);
  const from=e.host.getBoundingClientRect();e.dockElapsed=0;e.dockLast=performance.now();duration=reduced()?0:duration;
  // Keep the iframe viewport and WebGL buffer fixed throughout the transition.
  // Its display rectangle scales continuously; the camera compensates the aspect.
  e.frame.style.width=from.width+'px';e.frame.style.height=from.height+'px';e.frame.style.transformOrigin='0 0';e.frame.style.willChange='transform';
  send(e,'settle',{duration:duration/1000});
  const step=now=>{
   if(e.dead)return;const to=rectangle();if(!to){cancel();return;}
   e.dockElapsed+=document.hidden?0:Math.max(0,now-e.dockLast);e.dockLast=now;
   const t=duration?Math.min(1,e.dockElapsed/duration):1,u=t*t*(3-2*t);
   const current=Object.fromEntries(['left','top','width','height'].map(k=>[k,from[k]+(to[k]-from[k])*u]));
   box(e,current);e.frame.style.transform='scale('+current.width/from.width+','+current.height/from.height+')';e.host.style.borderRadius=18*u+'px';
   send(e,'dock-frame',{progress:u,viewport:{w:current.width,h:current.height}});
   if(t<1)e.dockRAF=requestAnimationFrame(step);else browse(e);
  };e.dockRAF=requestAnimationFrame(step);
 }
 function cancel(){const e=active;if(!e)return;send(e,'dispose');e.dead=true;clearTimeout(e.loading);clearTimeout(e.watch);cancelAnimationFrame(e.dockRAF);cancelAnimationFrame(e.syncRAF);e.resize?.disconnect();window.removeEventListener('message',e.onMessage);window.removeEventListener('scroll',scheduleSync,true);window.removeEventListener('resize',scheduleSync);document.removeEventListener('visibilitychange',e.onVisibility);document.removeEventListener('keydown',e.onKey,true);unlock(e);e.host.remove();active=null;}
 function enter({reduceMotion=false,force=false}={}){
  preference=!!reduceMotion;if(!isPins()||!slot())return false;if(active){sync();if(force)replay();return true;}
  const token=window.crypto?.randomUUID?.()||'board-'+Date.now()+'-'+Math.random();
  const host=document.createElement('section');host.className='board-intro-host';host.dataset.instance=token;
  const frame=document.createElement('iframe');frame.title='TI LP-MSPM0G3507 主板实物导览';frame.referrerPolicy='same-origin';
  const skip=document.createElement('button');skip.className='board-intro-host-skip';skip.textContent='跳过导览，查看引脚 →';skip.setAttribute('aria-label','跳过主板导览，进入引脚与限制页面');
  const info=document.createElement('div');info.className='board-intro-host-status';info.setAttribute('role','status');
  const tour=(rootPins()||force)&&!reduced();
  const e={host,frame,skip,status:info,token,mode:tour?'tour':'browse',ready:false,dead:false,locked:false,selection:null,requestId:0,dockRAF:0,syncRAF:0,remaining:25000,watchStart:null,childPaused:false};active=e;
  host.dataset.mode=e.mode;host.setAttribute('role',tour?'dialog':'region');host.setAttribute('aria-label','LP-MSPM0G3507 主板导览');if(tour)host.setAttribute('aria-modal','true');
  frame.src='/launchpad-tour.html?embed=1&token='+encodeURIComponent(token)+(tour?'':'&mode=browse')+(reduced()?'&reduceMotion=1':'');
  host.append(frame,skip,info);document.body.appendChild(host);status(e,'正在准备主板模型…');
  if(tour){box(e,{left:0,top:0,width:innerWidth,height:innerHeight});lock(e);skip.focus({preventScroll:true});}else{skip.hidden=true;sync();}
  const arm=()=>{clearTimeout(e.watch);if(!document.hidden&&!e.childPaused&&e.mode==='tour'){e.watchStart=performance.now();e.watch=setTimeout(()=>dock(e),e.remaining);}};
  e.onMessage=event=>{
   if(e.dead||event.source!==frame.contentWindow||event.origin!==location.origin||event.data?.token!==token)return;const d=event.data;
   if(d.type===prefix+'ready'){e.ready=true;clearTimeout(e.loading);status(e,'');host.dataset.ready='true';if(e.mode==='browse')browse(e);else arm();if(document.hidden)send(e,'pause');}
   if(d.type===prefix+'dock')dock(e,2000);
   if(d.type===prefix+'complete'&&e.mode==='tour')dock(e,400);
   if(d.type===prefix+'skip')dock(e);
   if(d.type===prefix+'error'){clearTimeout(e.loading);dock(e,0);host.dataset.failed='true';status(e,'三维暂不可用，仍可使用下方引脚表。');}
   if(d.type===prefix+'paused'){e.childPaused=true;clearTimeout(e.watch);if(e.watchStart!==null)e.remaining=Math.max(0,e.remaining-(performance.now()-e.watchStart));e.watchStart=null;}
   if(d.type===prefix+'playing'){e.childPaused=false;arm();}
   if(d.type===prefix+'pick'&&typeof d.name==='string')document.dispatchEvent(new CustomEvent('board-pin-pick',{detail:{name:d.name,target:d.target}}));
   if(d.type===prefix+'focused'&&d.requestId===e.requestId){host.dataset.selected=d.name;host.dataset.target=d.target;}
  };
  e.onVisibility=()=>{if(e.mode==='docking')e.dockLast=performance.now();if(document.hidden){send(e,'pause');clearTimeout(e.watch);if(e.watchStart!==null)e.remaining=Math.max(0,e.remaining-(performance.now()-e.watchStart));e.watchStart=null;}else{send(e,'resume');arm();sync();}};
  e.onKey=event=>{if(event.key==='Escape'&&e.mode==='tour'){event.preventDefault();dock(e);}if(event.key==='Tab'&&e.locked&&document.activeElement===skip){event.preventDefault();frame.focus();}};
  skip.addEventListener('click',()=>dock(e));frame.addEventListener('error',()=>{clearTimeout(e.loading);host.dataset.failed='true';dock(e,0);status(e,'模型加载失败，可继续使用下方引脚表。');});
  window.addEventListener('message',e.onMessage);window.addEventListener('scroll',scheduleSync,true);window.addEventListener('resize',scheduleSync);document.addEventListener('visibilitychange',e.onVisibility);document.addEventListener('keydown',e.onKey,true);
  if(typeof ResizeObserver==='function'){e.resize=new ResizeObserver(scheduleSync);e.resize.observe(slot());}
  e.loading=setTimeout(()=>{if(!e.ready&&!host.dataset.failed){dock(e,0);status(e,'模型仍在准备，可先使用下方引脚表。');}},6000);
  return true;
 }
 function select(name,{target=null,scroll=true}={}){const e=active;if(!e)return;e.selection={name,target};e.requestId=++sequence;if(scroll){const r=slot()?.getBoundingClientRect();if(r&&(r.top<60||r.bottom>innerHeight))slot().scrollIntoView({block:'start',behavior:reduced()?'instant':'smooth'});}if(e.mode==='tour')dock(e,400);else if(e.mode==='browse'&&e.ready)send(e,'select',{selection:e.selection,requestId:e.requestId,reduceMotion:reduced()});}
 function replay(){const e=active;if(!e)return enter({reduceMotion:preference,force:true});if(!e.ready)return false;cancelAnimationFrame(e.dockRAF);e.dockRAF=0;e.mode='tour';e.host.dataset.mode='tour';e.host.style.visibility='visible';e.host.style.borderRadius='0';box(e,{left:0,top:0,width:innerWidth,height:innerHeight});lock(e);e.host.setAttribute('role','dialog');e.host.setAttribute('aria-modal','true');e.skip.hidden=false;e.childPaused=false;e.remaining=25000;send(e,'replay');return true;}
 window.addEventListener('hashchange',()=>{if(!isPins())cancel();});window.addEventListener('pagehide',cancel);
 document.addEventListener('click',event=>{if(event.target.closest?.('[data-board-intro-replay]')){event.preventDefault();replay();}});
 return Object.freeze({enter,cancel,replay,select,sync:scheduleSync});
})();
