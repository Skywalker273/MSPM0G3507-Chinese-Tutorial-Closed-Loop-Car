/* Deterministic, isolated host tests. No browser, server, or formal study-data I/O. */
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const require = createRequire(path.join(root, '验证工具/界面核验/test.cjs'));
const {parseHTML} = require('linkedom');
const source = await fs.readFile(path.join(root, 'web/board-intro-host.js'), 'utf8');
const results = [];

function fixture(hash = '#pins', prefersReduced = false) {
  const {document, HTMLElement, Event} = parseHTML('<html><head></head><body><div id="app"><main id="main" tabindex="-1"><div class="page-head"><h1>引脚与限制</h1><button data-board-intro-replay>重播主板导览</button></div><div id="board-model-slot"></div><button id="previous-focus">原页面控件</button><a href="#pins" id="pins-nav">引脚与限制</a></main></div></body></html>');
  Object.defineProperty(document, 'activeElement', {value: null, writable: true, configurable: true});
  Object.defineProperty(document, 'hidden', {value: false, writable: true, configurable: true});
  HTMLElement.prototype.focus = function () { document.activeElement = this; };
  document.documentElement.style.overflow = 'clip';
  document.body.style.overflow = 'auto';
  const app = document.querySelector('#app');
  app.inert = false;
  app.setAttribute('aria-hidden', 'false');
  document.querySelector('#previous-focus').focus();
  const windowListeners = new Map(), documentListeners = new Map(), timers = new Map();
  const addDocument = document.addEventListener.bind(document), removeDocument = document.removeEventListener.bind(document);
  document.addEventListener = (name, fn, options) => {
    const set = documentListeners.get(name) || new Set(); set.add(fn); documentListeners.set(name, set);
    addDocument(name, fn, options);
  };
  document.removeEventListener = (name, fn, options) => {
    documentListeners.get(name)?.delete(fn); removeDocument(name, fn, options);
  };
  let id = 0, now = 0, nonce = 0, observed = false;
  HTMLElement.prototype.getBoundingClientRect = function(){const r=this.id==='board-model-slot'?{left:220,top:160,width:900,height:310}:{left:parseFloat(this.style.left)||0,top:parseFloat(this.style.top)||0,width:parseFloat(this.style.width)||1280,height:parseFloat(this.style.height)||720};return {...r,right:r.left+r.width,bottom:r.top+r.height};};
  HTMLElement.prototype.scrollIntoView=function(){};
  const forbidden = () => { throw new Error('Host must not use networking or learning/browser storage'); };
  const context = vm.createContext({
    document, console, innerWidth:1280,innerHeight:720, CustomEvent:Event, ResizeObserver:class {observe(){} disconnect(){}}, location: {hash, origin: 'http://127.0.0.1:4337'},
    performance: {now: () => now}, crypto: {randomUUID: () => 'nonce-' + (++nonce)},
    matchMedia: () => ({matches: prefersReduced}),
    MutationObserver: class { observe() { observed = true; } disconnect() { observed = false; } },
    setTimeout: (fn, delay) => { const key = ++id; timers.set(key, {fn, at: now + delay}); return key; },
    clearTimeout: key => timers.delete(key), requestAnimationFrame: fn=>{const key=++id;timers.set(key,{fn:()=>fn(now),at:now+16});return key;},cancelAnimationFrame:key=>timers.delete(key), queueMicrotask: fn => fn(),
    addEventListener(name, fn) { const set = windowListeners.get(name) || new Set(); set.add(fn); windowListeners.set(name, set); },
    removeEventListener(name, fn) { windowListeners.get(name)?.delete(fn); },
    fetch: forbidden, XMLHttpRequest: class { constructor() { forbidden(); } }
  });
  Object.defineProperty(context, 'localStorage', {get: forbidden});
  Object.defineProperty(context, 'sessionStorage', {get: forbidden});
  Object.defineProperty(context, 'indexedDB', {get: forbidden});
  context.window = context;
  vm.runInContext(source, context, {filename: 'board-intro-host.js'});
  const emitWindow = (name, event = {}) => { for (const fn of [...windowListeners.get(name) || []]) fn(event); };
  const advance = ms => {
    const until = now + ms;
    for (;;) {
      const ready = [...timers].filter(([, timer]) => timer.at <= until).sort((a, b) => a[1].at - b[1].at)[0];
      if (!ready) break;
      const [key, timer] = ready; timers.delete(key); now = timer.at; timer.fn();
    }
    now = until;
  };
  const attachFrame = () => {
    const frame = document.querySelector('iframe'); assert(frame);
    const sent = [], contentWindow = {postMessage(data, origin) { sent.push({data, origin}); }};
    Object.defineProperty(frame, 'contentWindow', {value: contentWindow, configurable: true});
    const token = new URL(frame.src, context.location.origin).searchParams.get('token');
    const message = (type, extra = {}) => emitWindow('message', {source: contentWindow, origin: context.location.origin, data: {type: 'launchpad-tour:' + type, token}, ...extra});
    return {frame, token, sent, message};
  };
  return {context, document, Event, advance, attachFrame, emitWindow, timers, windowListeners, documentListeners,
    get observed() { return observed; }, enter: options => context.BoardIntro.enter(options),
    go(hash) { context.location.hash = hash; emitWindow('hashchange'); },
    visibility(hidden) { document.hidden = hidden; document.dispatchEvent(new Event('visibilitychange')); }};
}

function check(name, test) {
  try { test(); results.push({name, pass: true}); console.log('✓ ' + name); }
  catch (error) { results.push({name, pass: false, error: error.stack}); console.log('✗ ' + name + ': ' + error.message); }
}
check('根路径创建一个模型，重复enter不新增实例',()=>{const f=fixture();assert(f.enter());const c=f.attachFrame();f.enter();assert.equal(f.document.querySelectorAll('iframe').length,1);c.message('ready');f.context.BoardIntro.cancel();assert.equal(f.timers.size,0);});
check('14秒收束保留同一个iframe，恢复主页面状态',()=>{const f=fixture(),app=f.document.querySelector('#app');f.enter();const c=f.attachFrame();c.message('ready');assert.equal(app.inert,true);c.message('dock');f.advance(2016);assert.equal(f.document.querySelector('iframe'),c.frame);assert.equal(f.document.querySelector('.board-intro-host').dataset.mode,'browse');assert.equal(app.inert,false);assert.equal(app.getAttribute('aria-hidden'),'false');assert.equal(f.document.body.style.overflow,'auto');assert(!c.sent.some(x=>x.data.type.endsWith(':dispose')));f.context.BoardIntro.cancel();assert.equal(f.timers.size,0);});
check('具体引脚和减少动画直接建立浏览模型',()=>{for(const [hash,reduce] of [['#pins/PA18',false],['#pins',true]]){const f=fixture(hash);f.enter({reduceMotion:reduce});const c=f.attachFrame();assert(c.frame.src.includes('mode=browse'));f.context.BoardIntro.select('PA18');c.message('ready');assert(c.sent.some(x=>x.data.type.endsWith(':browse')&&x.data.selection?.name==='PA18'));assert(!f.document.querySelector('#app').inert);f.context.BoardIntro.cancel();}});
check('模型未ready时只保留最后选脚，重播复用实例',()=>{const f=fixture('#pins/PA18');f.enter();const c=f.attachFrame();f.context.BoardIntro.select('PB13');f.context.BoardIntro.select('PA20');c.message('ready');assert.equal(c.sent.filter(x=>x.data.type.endsWith(':browse')).at(-1).data.selection.name,'PA20');f.context.BoardIntro.replay();assert.equal(f.document.querySelector('iframe'),c.frame);assert(c.sent.some(x=>x.data.type.endsWith(':replay')));c.message('dock');f.advance(2016);assert.equal(c.sent.filter(x=>x.data.type.endsWith(':browse')).at(-1).data.selection.name,'PA20');f.context.BoardIntro.cancel();});
check('跳过、Esc和子页错误均解除全屏并保留可用表格',()=>{for(const mode of ['button','escape','skip','error']){const f=fixture();f.enter();const c=f.attachFrame();c.message('ready');if(mode==='button')f.document.querySelector('.board-intro-host-skip').dispatchEvent(new f.Event('click'));else if(mode==='escape'){const e=new f.Event('keydown');e.key='Escape';f.document.dispatchEvent(e);}else c.message(mode);f.advance(1000);assert.equal(f.document.querySelector('.board-intro-host').dataset.mode,'browse',mode);assert.equal(f.document.querySelector('#app').inert,false);f.context.BoardIntro.cancel();}});
check('引脚内路由保留实例，离开后清理资源和监听器',()=>{const f=fixture();f.enter();const c=f.attachFrame();c.message('ready');f.go('#pins/PA19');assert.equal(f.document.querySelector('iframe'),c.frame);f.go('#home');assert.equal(f.document.querySelector('iframe'),null);assert(c.sent.some(x=>x.data.type.endsWith(':dispose')));assert.equal(f.timers.size,0);assert.equal(f.windowListeners.get('message').size,0);assert.equal(f.documentListeners.get('visibilitychange').size,0);assert.equal(f.documentListeners.get('keydown').size,0);});
check('消息同时校验origin、source、token',()=>{const f=fixture();f.enter();const c=f.attachFrame();for(const extra of [{origin:'https://bad.invalid'},{source:{}},{data:{type:'launchpad-tour:ready',token:'bad'}}])c.message('ready',extra);assert(!f.document.querySelector('.board-intro-host').dataset.ready);c.message('ready');assert.equal(f.document.querySelector('.board-intro-host').dataset.ready,'true');f.context.BoardIntro.cancel();});
check('超时可继续读表，延迟ready直接接入浏览',()=>{const f=fixture();f.enter();const c=f.attachFrame();f.advance(6032);assert.equal(f.document.querySelector('.board-intro-host').dataset.mode,'browse');assert.equal(f.document.querySelector('#app').inert,false);c.message('ready');assert.equal(f.document.querySelector('iframe'),c.frame);assert(c.sent.some(x=>x.data.type.endsWith(':browse')));f.context.BoardIntro.cancel();});
check('后台/用户暂停不被看门狗提前退出',()=>{const f=fixture();f.enter();const c=f.attachFrame();c.message('ready');f.advance(2000);f.visibility(true);f.advance(90000);assert.equal(f.document.querySelector('.board-intro-host').dataset.mode,'tour');f.visibility(false);c.message('paused');f.advance(90000);assert.equal(f.document.querySelector('.board-intro-host').dataset.mode,'tour');c.message('playing');f.advance(24000);f.advance(1000);assert.equal(f.document.querySelector('.board-intro-host').dataset.mode,'browse');f.context.BoardIntro.cancel();});
check('连续20次进入退出无模型、定时器和宿主消息监听累积',()=>{const f=fixture();for(let i=0;i<20;i++){f.go('#pins');f.enter();const c=f.attachFrame();c.message('ready');c.message('dock');f.advance(2016);assert.equal(f.document.querySelectorAll('iframe').length,1);f.go('#home');assert.equal(f.document.querySelectorAll('iframe').length,0);assert.equal(f.timers.size,0);assert.equal(f.windowListeners.get('message').size,0);}});
check('收束中切后台不会跳过剩余动画',()=>{const f=fixture();f.enter();const c=f.attachFrame();c.message('ready');c.message('dock');f.advance(500);f.visibility(true);f.advance(90000);f.visibility(false);f.advance(500);assert.equal(f.document.querySelector('.board-intro-host').dataset.mode,'docking');f.advance(1100);assert.equal(f.document.querySelector('.board-intro-host').dataset.mode,'browse');f.context.BoardIntro.cancel();});
check('失败状态不被加载计时器覆盖',()=>{const f=fixture();f.enter();const c=f.attachFrame();c.message('error');f.advance(10000);assert.match(f.document.querySelector('.board-intro-host-status').textContent,/三维暂不可用/);assert.equal(f.document.querySelector('#app').inert,false);f.context.BoardIntro.cancel();});
check('收束固定iframe尺寸，单一进度驱动相机，落稳后只解锁一次尺寸',()=>{const f=fixture();f.enter();const c=f.attachFrame();c.message('ready');c.message('dock');assert.equal(c.frame.style.width,'1280px');assert.equal(c.frame.style.height,'720px');f.advance(1000);assert.equal(c.frame.style.width,'1280px');assert.match(c.frame.style.transform,/scale\(/);const half=c.sent.filter(x=>x.data.type.endsWith(':dock-frame'));assert(half.length>40);assert(half.every((x,i)=>!i||x.data.progress>=half[i-1].data.progress));f.advance(1016);const last=c.sent.filter(x=>x.data.type.endsWith(':dock-frame')).at(-1).data;assert.equal(last.progress,1);assert.equal(last.viewport.w,900);assert.equal(last.viewport.h,310);assert.equal(c.frame.style.width,'100%');assert.equal(c.frame.style.transform,'');assert.equal(f.document.querySelector('iframe'),c.frame);f.context.BoardIntro.cancel();});
console.log(JSON.stringify({passed:results.filter(x=>x.pass).length,total:results.length,results},null,2));
await fs.mkdir(path.join(root,'验证/引脚三维20261106'),{recursive:true});await fs.writeFile(path.join(root,'验证/引脚三维20261106/宿主验收.json'),JSON.stringify(results,null,2));
if(results.some(x=>!x.pass))process.exitCode=1;

