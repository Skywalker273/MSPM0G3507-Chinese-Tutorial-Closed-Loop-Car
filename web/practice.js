'use strict';
/* 与原学习档案共存。草稿存独立文件，不挤进进度JSON。 */
let practiceData=null,practiceDraftDirty=false;
let prPending=null,prTimer=null,prSave=Promise.resolve(),prEditor=null,prLoadVersion=0;
const LEGACY_SCENE_REVISION=2;
const legacySceneRevision=c=>['z01','f07'].includes(c?.id)?3:LEGACY_SCENE_REVISION;
let model=null,modelTimer=null;
const practiceFor=c=>practiceData?.projects?.[c.practice];
const practiceFileKey=(p,key)=>key===p.id+'__'+p.previousEntry?p.id+'__empty.c':key;
const currentChecks=c=>(node(c.id).checks||[]).filter(k=>c.steps.some(s=>s.key===k));
const isDone=c=>node(c.id).status==='done'&&(node(c.id).contentRevision||1)===c.revision;
const isLessonHandwrite=(c,f)=>['handwrite','shared_handwrite'].includes(f.role)&&!!c.handwritePlan?.new?.some(item=>item.file===f.name);
const fileRoleLabel=(c,f)=>f.role==='generated'?'自动生成':f.role==='syscfg'?'图形配置':isLessonHandwrite(c,f)?'本课手敲':'已提供 / 本课沿用';

function pinHero(c){
 const p=practiceFor(c),rows=c.pinPlan||[],check=node(c.id).preflight||[],audit=p?.audit;
 const extra=audit?Object.keys(audit.modes).filter(x=>!rows.some(r=>r.pin===x)):[];
 const reserved=c.reservedPinPlan?.length?`<details class="pin-variants" ${c.id==='car03'?'open':''}><summary>完整整车预留表 / 各阶段逐步启用</summary><p>上方主表才是当前工程的活动信号。此表冻结后续整车用途，防止再启用冲突的SPI1、MCAN等外设；不能提前给电机接VM。第1～3关仅UART，不承诺尚未初始化的控制脚被软件拉低。</p><div class="pin-table-wrap"><table class="pin-table"><thead><tr><th>预留信号</th><th>MCU脚</th><th>LaunchPad接点</th><th>最终模式</th><th>复用限制</th></tr></thead><tbody>${c.reservedPinPlan.map(r=>`<tr><td>${esc(r.signal)}</td><td><a href="#pins/${r.pin}">${esc(r.pin)}</a></td><td>${esc(r.header)}</td><td>${esc(r.mode)}</td><td>${esc(r.extra)}</td></tr>`).join('')}</tbody></table></div></details>`:'';
 return `<section class="pin-hero" id="pin-first"><div class="pin-hero-head"><div><span class="eyebrow">PIN CONFIGURATION / 先核对这一张表</span><h2>引脚在这里，接线先看这里。</h2><p>${p?'固定工程：<b>'+esc(c.practice)+'</b> · '+(p.compiled?'已通过ARM编译与链接':'源码有更新，需重新编译确认')+' · 等待你的实机验收':'本课阅读与核对；不因看完网页就改变实物引脚。'}</p></div><div class="actions"><button data-pr="jump" data-target="current-action">跳到本步 ↓</button>${p?(c.animation?'<button data-pr="jump" data-target="signal-lab">逐拍演示 ↓</button>':'')+'<button data-pr="jump" data-target="workbench">打开完整代码 ↓</button>':''}</div></div>${rows.length?`<div class="pin-table-wrap"><table class="pin-table"><thead><tr><th>信号</th><th>MCU脚 / 封装脚</th><th>LaunchPad接点</th><th>方向 / 电气模式</th><th>初值 · 空闲 · 有效</th><th>接到哪里 / 限制</th></tr></thead><tbody>${rows.map(r=>`<tr><td><b>${esc(r.signal)}</b></td><td><a class="big-pin" href="#pins/${r.pin}">${esc(r.pin)}</a><small>封装脚${r.package} / PINCM${r.pincm}</small></td><td>${esc(r.header)}</td><td>${esc(r.mode)}</td><td><b>初值 ${esc(r.initial)}</b><br>空闲：${esc(r.idle)}<br>有效：${esc(r.active)}</td><td>${esc(r.to)}${r.extra?'<small class="pin-caution">'+esc(r.extra)+'</small>':''}</td></tr>`).join('')}</tbody></table></div>`:'<div class="pin-no-wire"><b>本关不需要外部数据线。</b>保留供电、GND参考和SWD；实际GPIO初始化仍须审查。</div>'}<div class="pin-baseline"><span>适用：LP-MSPM0G3507 / LQFP64</span><a href="/docs/launchpad.pdf#page=20" target="_blank" rel="noopener">官方排针原理图 · 第20页 ↗</a><span>PA12＝J4.32　PA13＝J4.31</span></div>${c.resources?.length?`<div class="resource-strip"><strong>本工程资源</strong>${c.resources.map(r=>'<span>'+esc(r)+'</span>').join('')}</div>`:''}${audit?.unused.length?`<details class="config-alert"><summary>还会驱动 ${audit.unused.length} 个“未用”脚：运行前必须查看</summary><p>官方配置实际把以下引脚初始化为输出。它们并不等于“什么也不做”；先取下连接的小车、模块及其他输出源。</p><div class="pin-cloud">${audit.unused.map(x=>`<a href="#pins/${x}">${x}</a>`).join('')}</div><p>配置中发现的其他活动脚：${extra.map(x=>esc(x+' '+audit.modes[x]+' / 初值'+(audit.levels[x]||'由外设控制'))).join('；')||'已在主表列出'}。</p></details>`:extra.length?`<details class="config-alert"><summary>其他初始化脚也要看：${esc(extra.join('、'))}</summary>${extra.map(x=>'<p>'+esc(x+'：'+audit.modes[x]+'，初值'+(audit.levels[x]||'由外设/上下拉决定'))+'</p>').join('')}</details>`:''}${reserved}${c.additionalSources?.length?'<details class="pin-variants"><summary>本关官方依据与适用范围</summary>'+c.additionalSources.map(x=>sourceLine(x.id,x.page)).join('')+'<p>应用笔记只借鉴闭环原理；其他MCU的引脚、驱动功率级和电流采样不自动适用于本车。</p></details>':''}${c.variants?.length?`<details class="pin-variants"><summary>替代引脚方案与改动范围</summary>${c.variants.map(x=>'<p>'+esc(x)+'</p>').join('')}<p>先使用默认方案通过。替代方案需要同时更改GPIO位、PINCM、外设功能选择、板上跳线和实际接线，再重新验收。</p></details>`:''}${c.preflight?.length?`<details class="preflight"><summary>上电前逐项核对 <span id="preflight-count">${check.length} / ${c.preflight.length}</span></summary>${c.preflight.map((x,i)=>`<label><input type="checkbox" data-preflight="${i}" data-lesson="${c.id}" ${check.includes(i)?'checked':''}><span>${esc(x)}</span></label>`).join('')}<p>勾选与学习记录一起写入本机；这表示你自己的实物核对结果。</p></details>`:''}</section>`;
}
const TOKEN_LABEL={irq:'中断入口 / 中断号',instance:'外设实例',chan:'DMA 通道',pin:'引脚 / PINCM',port:'端口基地址',value:'生成常数'};
function tokenTable(tokens){
 return `<details class="plan-fold token-table"><summary>生成标识符读表 · ${tokens.length} 个名字，认得即可，不背</summary><p class="plan-fold-note">这些名字全部来自 <code>ti_msp_dl_config.h</code>。在 .syscfg 里改实例名或信号名，它们就跟着改；不要在 C 文件里另起同义宏，也不要凭记忆拼。</p><div class="plan-table-wrap"><table class="plan-table plan-table--tokens"><thead><tr><th>名字</th><th>类型</th><th>本课用</th><th>说明</th></tr></thead><tbody>${tokens.map(t=>`<tr><td data-th="名字"><code>${esc(t.name)}</code></td><td data-th="类型">${esc(TOKEN_LABEL[t.kind]||t.kind)}</td><td data-th="本课用">${t.hits} 处</td><td data-th="说明">${esc(t.note)}</td></tr>`).join('')}</tbody></table></div></details>`;
}
function pinMapTable(pinmap){
 return `<details class="plan-fold pin-map-extra" open><summary>引脚宏 · 查表结果，不是记忆题</summary><p class="plan-fold-note">${esc(pinmap.note)}</p><div class="plan-table-wrap"><table class="plan-table plan-table--pins"><thead><tr><th>宏名</th><th>引脚</th><th>PINCM</th><th>板载接点</th></tr></thead><tbody>${pinmap.rows.map(r=>`<tr><td data-th="宏名"><code>${esc(r[0])}</code></td><td data-th="引脚">${esc(r[1])}</td><td data-th="PINCM">${esc(r[2])}</td><td data-th="板载接点">${esc(r[3])}</td></tr>`).join('')}</tbody></table></div></details>`;
}
function practiceWorkbench(c){
 const p=practiceFor(c);if(!p)return '';
 const plan=c.handwritePlan||{new:[],copy:[],read:[],tokens:[],pinmap:null,license:null,supplied:[],linked:[],syscfg:[],generated:[],special:'',workflow:''};
 plan.copy=plan.copy||[];plan.read=plan.read||[];plan.tokens=plan.tokens||[];plan.linked=plan.linked||[];
 const first=plan.new.length?p.files.find(x=>x.name===plan.new[0].file):null;
 const f=p.files.find(x=>x.key===practiceFileKey(p,node(c.id).codeFile))||first||(c.id.startsWith('car')?p.files.find(x=>x.name.endsWith('/car_app.c')):null)||p.files[0];
 const jump=(key,from,to,label,cls,sym)=>{const f=Number(from)||0,t=Number(to)||f;return `<button type="button" class="plan-jump${cls?' '+cls:''}" data-pr="spot" data-lesson="${esc(c.id)}" data-key="${esc(key||'')}" data-from="${f}" data-to="${t}"${sym?' data-symbol="'+esc(sym)+'"':''}${f?'':' disabled'} aria-label="跳到${sym?' '+esc(sym)+' ':''}第 ${f}${t!==f?' 到 '+t:''} 行">${esc(label)}</button>`;};
 const anno=item=>{const rows=item.annotated||[];if(!rows.length)return item.targets&&item.targets.length?'<p class="plan-ano-gap">这一项是整段手敲，篇幅较大，不另做逐行注释：请对照右侧完整参考区里源码自带的注释逐行读。</p>':'';const hit=rows.filter(r=>r.anchor).length;return `<details class="plan-annotated"><summary>逐行注释版 · 真实源码行<span>${rows.length} 行，其中 ${hit} 行是你要写的</span></summary><ol class="ano-list">${rows.map(r=>`<li class="ano-row${r.anchor?' is-anchor':''}"><span class="ano-no">${r.line}</span><code class="ano-code">${esc(r.code)}</code><p class="ano-note">${esc(r.note)}</p></li>`).join('')}</ol></details>`;};
 const taskRows=plan.new.length?plan.new.map(item=>{const file=p.files.find(x=>x.name===item.file),key=file?file.key:'';const badge=item.scope==='measure'?'<em class="plan-badge">填写实测值</em>':item.scope==='core'?'<em class="plan-badge">只写锚点</em>':'<em class="plan-badge">整段手敲</em>';const chips=(item.targets&&item.targets.length?item.targets:item.symbols.map(s=>({symbol:s,line:0,end:0}))).map(t=>jump(key,t.line,t.end||t.line,t.symbol,'plan-symbol',t.symbol)).join('')||'<span class="plan-measure">本课只填写数值</span>';const anchors=item.anchors&&item.anchors.length?`<ul class="plan-anchors">${item.anchors.map(a=>`<li>${a.line?jump(key,a.line,a.line,'第 '+a.line+' 行','plan-line'):`<span class="plan-line">第 ${a.line} 行</span>`}<code>${esc(a.code)}</code>${a.label?`<em>${esc(a.label)}</em>`:''}</li>`).join('')}</ul>`:'';return `<li>${badge}<p class="plan-file">${esc(item.file)}</p><p class="plan-syms"><span class="plan-syms-label">手敲</span>${chips}</p><p class="plan-instruction">${esc(item.instruction)}</p>${anchors}${anno(item)}</li>`;}).join(''):'<li><strong>本课没有新增手敲代码。</strong>使用完整工程，按本课步骤观察、测量和记录。</li>';
 const copyHtml=plan.copy.length?`<section class="plan-col plan-col-copy"><h4>照抄生成 · 不考默写<small>${plan.copy.reduce((a,x)=>a+(x.count||0),0)} 行</small></h4><ul>${plan.copy.map(x=>`<li><b>${esc(x.label)}</b><small>${esc(x.file)} ${(()=>{const cf=p.files.find(y=>y.name===x.file),[a1,b1]=String(x.lines).split('-');return jump(cf?cf.key:'',a1,b1||a1,'第 '+x.lines+' 行','plan-line');})()}</small><p>等价于 <code>${esc(x.equivalent)}</code>。${esc(x.note)}</p></li>`).join('')}</ul></section>`:'';
 const readHtml=plan.read.length?`<section class="plan-col plan-col-read"><h4>只读懂 · 认得即可<small>${plan.read.length} 项</small></h4><ul>${plan.read.map(x=>`<li><b>${esc(x.label)}</b><small>${esc(x.file)} ${(()=>{const file=p.files.find(f=>f.name===x.file),[from,to]=String(x.lines).split('-');return jump(file?.key,from,to||from,'第 '+x.lines+' 行','plan-line');})()}</small><p>${esc(x.note)}</p></li>`).join('')}</ul></section>`:'';
 const supplied=plan.supplied.length?`<details class="provided-list"><summary>本课先沿用的代码（${plan.supplied.length} 处）</summary><ul>${plan.supplied.map(item=>`<li><b>${esc(item.file)}</b>${item.symbols.length?'：'+item.symbols.map(esc).join('、'):'：完整文件保持原样'}</li>`).join('')}</ul></details>`:'';
 const config=plan.syscfg.length?`<p><b>图形配置：</b>${plan.syscfg.map(esc).join('、')}。在 CCS/SysConfig 中设置并重新生成，不逐行手敲 .syscfg。</p>`:'';
 const generated=plan.generated.length?`<p><b>自动生成：</b>${plan.generated.map(esc).join('、')}。只核对生成宏、引脚和初始化。</p>`:'';
 return `<section class="workbench" id="workbench"><div class="workbench-head"><div><span class="eyebrow">TYPE IT / TRACE IT / BUILD IT</span><h2>本课到底敲什么，先看清单。</h2><p>清单逐文件写明本课新写的定义和函数；其他完整代码作为底稿保留。</p></div><a class="primary" href="/practice/${c.practice}-源代码.zip" download>下载本工程源代码 ↓</a></div><div class="handwrite-plan"><h3>本课新敲 / 按顺序</h3><ol>${taskRows}</ol>${plan.tokens.length?tokenTable(plan.tokens):''}${plan.pinmap?pinMapTable(plan.pinmap):''}${(copyHtml||readHtml)?`<div class="plan-columns">${copyHtml}${readHtml}</div>`:''}${config}${generated}${plan.special?`<p class="plan-special">${esc(plan.special)}</p>`:''}${supplied}${plan.linked.length?`<p class="plan-linked"><b>构建自动链接：</b>${plan.linked.map(x=>`<code>${esc(x.file)}</code>`).join('、')}。${esc(plan.linked[0].reason)}</p>`:''}<p class="plan-workflow">${esc(plan.workflow)}</p></div><ol class="code-guide">${(c.codeGuide||[]).map(x=>'<li>'+esc(x)+'</li>').join('')}</ol><div class="file-tabs" role="tablist" aria-label="工程文件">${p.files.map(x=>`<button role="tab" aria-selected="${x.key===f.key}" data-pr="file" data-key="${esc(x.key)}" data-lesson="${c.id}">${esc(x.name.replace(c.practice+'/',''))}<small>${fileRoleLabel(c,x)}</small></button>`).join('')}</div><div class="code-grid"><div class="reference-pane"><div class="pane-heading"><strong>完整参考 / <span id="reference-name"></span><small id="file-origin"></small></strong><button data-pr="copy">复制全文</button></div><p class="file-role-note" id="file-role-note"></p><p class="spot-hint" id="spot-status" role="status" aria-live="polite"></p><div class="reference-code" id="reference-code" tabindex="0" aria-label="完整参考源码"></div><p class="code-foot">显示真实文件行号；复制和下载保留版权声明。教学C代码与TI官方原始源码有明确区分。</p></div><div class="draft-pane"><div class="pane-heading"><strong>你的手敲区<small id="draft-origin"></small></strong><span id="draft-status" role="status">正在读取本机草稿…</span></div><p class="file-role-note" id="draft-role-note"></p><p class="readonly-file-note" id="readonly-file-note" hidden></p><div class="draft-editor" id="draft-editor"><pre class="draft-highlight" id="draft-highlight" aria-hidden="true"></pre><textarea id="code-draft" spellcheck="false" autocomplete="off" autocapitalize="off" autocorrect="off" aria-label="代码手敲草稿" placeholder="先载入完整底稿，再按上方清单逐个重写；不要用单个函数覆盖整个C文件。" disabled></textarea><ul class="draft-suggest" id="draft-suggest" role="listbox" aria-label="代码补全候选" hidden></ul></div><div class="draft-tools"><button data-pr="save">保存草稿</button><button data-pr="download">下载当前草稿</button><button data-pr="seed">载入完整文件底稿</button></div><p class="code-foot" id="handwrite-file-foot">${esc('本地工程：手敲工程/'+c.practice+'/编译本工程.cmd')}<br>先载入完整底稿，再在草稿里重写本课清单中的函数。下载得到的是整份文件；检查许可证、包含文件、其他函数都还在，才替换本地同名文件并编译、加载新 ELF、Resume。</p><p class="code-foot" id="reference-file-foot" hidden>此文件本课只核对或沿用。修改 .syscfg 后须先在 CCS/SysConfig 重新生成；“编译本工程.cmd”只编译当前已保存的生成快照。</p></div></div><div class="project-proof"><span class="tag ${p.compiled?'green':'yellow'}">${p.compiled?'✓ 本版本ARM编译与链接通过':'源码更新 · 待重新编译'}</span><span class="tag">实物运行：等待你的验收</span><a href="/practice/${c.practice}/跟做说明.md" target="_blank" rel="noopener">本工程逐步跟做说明 ↗</a></div>${c.practice.startsWith('car')?'<div class="notice">已知实物：MG310霍尔版。额定电压、模块VCC/线序、CPR和轮径尚待核对/标定。car_config.h默认保持待机；验证目录中的测试参数固件不得下载上板。</div>':''}<details class="engineering"><summary>工程文件关系、官方函数实现与构建说明</summary><p>empty.c是入口；公共/board.c展开GPIO、UART、计时和PWM配置；启动文件由TI官方快照提供；链接文件只定义应用Flash/SRAM，不写NONMAIN。复杂外设使用的TI函数实现也已离线保存：</p><div class="actions">${['dl_gpio.h','dl_uart.h','dl_i2c.h','dl_spi.h','dl_dma.h','dl_timer.c','dl_wwdt.h'].map(name=>`<a class="tag" href="/sdk/ti/driverlib/${name}" target="_blank" rel="noopener">${name} ↗</a>`).join('')}</div><p>完整源代码包使用当前教程根目录中的固件依赖、验证工具、runtime。单独ZIP不重复附带大型工具链；请按跟做说明放回原目录，或使用自己配置的官方开发环境。</p>${p.modifications.length?'<p>相对官方示例的教学改动：'+esc(p.modifications.join('；'))+'</p>':''}</details></section>`;
}

function paintLine(line){
 const comment=/^\s*(\/\/|\/\*|\*)/.test(line);
 if(comment)return `<span class="syntax-comment">${esc(line)}</span>`;
 return line.split(/(\/\/.*$|"(?:\\.|[^"\\])*"|\b(?:if|else|for|while|return|void|int|bool|static|volatile|const|uint32_t|uint8_t|int32_t|true|false|unsigned|float|sizeof)\b|\b(?:0x[\da-fA-F]+|\d+(?:U|UL|f)?)\b)/g).map(token=>/^\/\//.test(token)?`<span class="syntax-comment">${esc(token)}</span>`:/^"/.test(token)?`<span class="syntax-string">${esc(token)}</span>`:/^(if|else|for|while|return|void|int|bool|static|volatile|const|uint32_t|uint8_t|int32_t|true|false|unsigned|float|sizeof)$/.test(token)?`<span class="syntax-keyword">${token}</span>`:/^(0x[\da-fA-F]+|\d+(U|UL|f)?)$/.test(token)?`<span class="syntax-number">${esc(token)}</span>`:esc(token)).join('');
}
function paintCode(code){
 return code.split('\n').map((line,i)=>`<div class="code-line" data-line="${i+1}"><span class="line-number">${i+1}</span><span>${paintLine(line)||' '}</span></div>`).join('');
}
function paintInline(code){
 // 每一行 = 一个 sticky 行号格子 + 代码。行号列由高亮层负责画，
 // textarea 只负责光标，靠 padding-left 让出同样的宽度。
 return code.split('\n').map((line,i)=>`<span class="ano-gutter" aria-hidden="true">${i+1}</span>${paintLine(line)}`).join('\n');
}
async function prepareWorkbench(c,key){
 const p=practiceFor(c);if(!p||!$('#reference-code'))return;
 endSpot();
 const version=++prLoadVersion;
 await flushPracticeDraft();
 if(!$('#reference-code')||currentLesson?.id!==c.id)return;
 const f=p.files.find(x=>x.key===practiceFileKey(p,key||node(c.id).codeFile))||(c.handwritePlan?.new?.length?p.files.find(x=>x.name===c.handwritePlan.new[0].file):null)||(c.id.startsWith('car')?p.files.find(x=>x.name.endsWith('/car_app.c')):null)||p.files[0];
 prEditor={lesson:c.id,file:f,revision:0,handwrite:isLessonHandwrite(c,f)};$('#reference-name').textContent=f.name;$('#reference-code').innerHTML=paintCode(f.code);
 const handwrite=isLessonHandwrite(c,f);
 const originLine=fileRoleLabel(c,f)+' · '+f.origin;
 $('#file-origin').textContent=originLine;
 if($('#draft-origin'))$('#draft-origin').textContent='本课手敲区 · 只重写清单点名的那几段';
 const roleLine=handwrite?'本课只重写上方清单列出的定义或函数。先载入完整文件底稿，保留其他内容；生成宏从头文件直接使用。':f.roleNote;
 $('#file-role-note').textContent=roleLine;
 // 手敲区放同一段文字：文字相同 -> 换行数相同 -> 代码区顶部起点必然相同
 if($('#draft-role-note'))$('#draft-role-note').textContent=roleLine;
 $('#readonly-file-note').hidden=handwrite;
 $('#readonly-file-note').textContent=f.roleNote+' 若你以前在此文件留过草稿，它仍保存在本机，只读显示并允许下载。';
 $('#handwrite-file-foot').hidden=!handwrite;$('#reference-file-foot').hidden=handwrite;
 $$('.draft-tools [data-pr="save"],.draft-tools [data-pr="seed"]').forEach(b=>b.hidden=!handwrite);
 $$('.file-tabs button').forEach(b=>b.setAttribute('aria-selected',String(b.dataset.key===f.key)));
 const input=$('#code-draft');input.disabled=true;input.hidden=false;$('#draft-status').textContent='正在读取本机草稿…';
 // scroll 事件不冒泡，直接挂在 textarea 上最可靠；每次渲染都是新节点，所以只绑一次。
 if(input&&!input.__scrollBound){input.__scrollBound=true;input.addEventListener('scroll',syncDraftScroll);}
 try{
  const r=await api('/api/draft?lesson='+c.id+'&file='+encodeURIComponent(f.key));
  if(version!==prLoadVersion||!$('#code-draft'))return;
  prEditor.revision=r.draft.revision;input.value=r.draft.text??'';input.disabled=!handwrite;syncDraftHighlight();
  input.hidden=!handwrite&&!input.value;
  $('.draft-tools').hidden=!handwrite&&!input.value;
  $('#draft-status').textContent=handwrite?(r.draft.updatedAt?'已从本机恢复 · '+time(r.draft.updatedAt):'尚无草稿 · 可以开始手敲'):(input.value?'历史草稿已保留 · 只读':'此文件由工具生成或提供 · 无需手敲');
 }catch(e){if(version===prLoadVersion&&$('#draft-status'))$('#draft-status').textContent='读取失败：'+e.message;}
}
let spotRestore=null,spotKeydown=null,spotOutside=null,spotScroll=null;
function endSpot(){
 const drop=spotRestore;spotRestore=null;
 document.removeEventListener('keydown',spotKeydown,true);
 document.removeEventListener('pointerdown',spotOutside,true);
 $$('#reference-code .code-line.code-spot').forEach(el=>el.classList.remove('code-spot'));
 $('#reference-code')?.classList.remove('code-spotting');
 const status=$('#spot-status');if(status)status.textContent='';
 // 同步解除旧锁，避免连续跳转把旧 readOnly 状态带进新定位。退出按键由监听器阻止输入。
 // 只摘颜色。滚动位置一律不碰：落点在哪就停在哪，不许退回点击前的位置。
 if(drop)drop();
}
async function spotCode(c,key,from,to,label){
 if(!(from>0))return;
 endSpot();
 if(!$('#reference-code'))return;
 if(!prEditor||prEditor.file.key!==key){await mutate(n=>{freshNode(c.id,n).codeFile=key;});await prepareWorkbench(c,key);}
 const hits=$$('#reference-code .code-line').filter(el=>{const n=Number(el.dataset.line);return n>=from&&n<=to;});
 if(!hits.length){toast('没有在该文件里找到第 '+from+' 行。');return;}
 hits.forEach(el=>el.classList.add('code-spot'));
 $('#reference-code').classList.add('code-spotting');
 hits[0].scrollIntoView({behavior:state.profile.reduceMotion?'instant':'smooth',block:'center'});
 const input=$('#code-draft');
 // 落点之后的页面位置才是要守住的基准：之后 focus/选中都不许把页面带走。
 const pageLanded=typeof window.scrollY==='number'?window.scrollY:0;
 spotScroll={pageY:pageLanded};
 let draftLocated=false;
 if(prEditor?.handwrite&&input&&!input.disabled){
  const src=prEditor.file.code.split('\n'),before=input.value,wasReadOnly=input.readOnly;
  const selectedSource=src.slice(from-1,to).join('\n');
  const start=before.indexOf(selectedSource);
  const originalStart=input.selectionStart,originalEnd=input.selectionEnd;
  // 参考定位期间统一保护草稿；只有唯一匹配才选择文本，不能凭行号猜草稿位置。
  input.readOnly=true;
  spotRestore=()=>{
   input.readOnly=wasReadOnly;
   const keepTop=input.scrollTop;
   const a=draftLocated?start:originalStart,b=draftLocated?start:originalEnd;
   try{input.setSelectionRange(a,b);}catch(e){}
   input.scrollTop=keepTop;
  };
  if(selectedSource&&start>=0&&before.indexOf(selectedSource,start+1)<0){
   draftLocated=true;
   const end=start+selectedSource.length;
   try{input.focus({preventScroll:true});}catch(e){}
   const keepTop=input.scrollTop;
   try{input.setSelectionRange(start,Math.min(end,before.length));}catch(e){}
   input.scrollTop=keepTop;
   if(typeof window.scrollTo==='function'&&typeof window.scrollY==='number'&&window.scrollY!==pageLanded)window.scrollTo(0,pageLanded);
  }
 }
 const status=$('#spot-status');
 if(status)status.textContent='已定位参考源码 '+(label?label+' ':'')+'第 '+from+(to!==from?'–'+to:'')+' 行；按任意键或点别处退出。'+(draftLocated?'草稿对应片段已锁定，退出前不会被打字覆盖。':prEditor?.handwrite?'草稿暂时只读；未找到唯一对应片段，不选择猜测位置，请按函数名核对。':'本文件只读核对。');
 spotKeydown=e=>{if(spotRestore)e.preventDefault();endSpot();};
 spotOutside=e=>{if(e.target.closest('#reference-code'))return;endSpot();};
 document.addEventListener('keydown',spotKeydown,true);
 document.addEventListener('pointerdown',spotOutside,true);
}
const C_WORDS=['if','else','for','while','do','return','void','int','bool','static','volatile','const','unsigned','signed','float','double','char','sizeof','switch','case','break','default','typedef','struct','enum','uint8_t','uint16_t','uint32_t','uint64_t','int8_t','int16_t','int32_t','int64_t','true','false','NULL'];
let draftRaf=0,suggestState=null,suggestPool=null,suggestPoolFor=null,caretCtx=null,caretCtxTried=false;
function syncDraftScroll(){
 const input=$('#code-draft'),pre=$('#draft-highlight');
 if(!input||!pre)return;
 pre.scrollTop=input.scrollTop;pre.scrollLeft=input.scrollLeft;
}
let draftFallbackWarned=false;
// 高亮层每一行 = 行号 span + 该行代码。剥掉行号要按行做：
// pre.textContent 是 "1代码一\n2代码二"，不是 "12" + "代码一\n代码二"。
function draftBodyText(pre){
 const rows=pre.textContent.split('\n');
 const marks=[...pre.querySelectorAll('.ano-gutter')].map(g=>g.textContent);
 return rows.map((row,i)=>marks[i]&&row.startsWith(marks[i])?row.slice(marks[i].length):row).join('\n');
}
function syncDraftHighlight(){
 const input=$('#code-draft'),pre=$('#draft-highlight'),box=$('#draft-editor');
 if(!input||!pre)return;
 pre.innerHTML=paintInline(input.value);
 if(box)box.classList.toggle('is-plain',!input.value);
 // 自检：高亮层必须逐字符等于 textarea。不一致说明叠层不可信，
 // 立刻退回普通可见文字——宁可没有颜色，也不能让用户看不见自己的代码。
 const ok=input.value===''||draftBodyText(pre)===input.value;
 if(box)box.classList.toggle('is-plain-fallback',!ok);
 if(!ok&&!draftFallbackWarned){
  draftFallbackWarned=true;
  console.warn('[draft-highlight] 高亮层与草稿文字不一致，已退回普通显示。运行 __draftHighlightReport() 查看详情。');
 }
 syncDraftScroll();
}
window.__draftHighlightReport=function(){
 const input=$('#code-draft'),pre=$('#draft-highlight'),box=$('#draft-editor');
 const pick=(el,props)=>{if(!el||typeof getComputedStyle!=='function')return null;const cs=getComputedStyle(el);const out={};for(const p of props)out[p]=cs[p];return out;};
 const report={
  editorExists:!!box,
  overlayExists:!!pre,
  overlayInDom:!!(pre&&document.body&&document.body.contains(pre)),
  textareaInDom:!!(input&&document.body&&document.body.contains(input)),
  overlayTextLength:pre?pre.textContent.length:null,
  overlayBodyMatches:!!(pre&&input&&draftBodyText(pre)===input.value),
  textareaLength:input?input.value.length:null,
  textEqual:!!(pre&&input&&pre.textContent===input.value),
  syntaxSpans:pre?pre.querySelectorAll('[class^="syntax-"]').length:null,
  classes:box?box.className:null,
  textareaStyle:pick(input,['backgroundColor','color','caretColor','font','lineHeight','padding','whiteSpace','position','zIndex','height','width']),
  overlayStyle:pick(pre,['backgroundColor','color','font','lineHeight','padding','whiteSpace','position','zIndex','height','width']),
  textareaRect:input&&input.getBoundingClientRect?{w:Math.round(input.getBoundingClientRect().width),h:Math.round(input.getBoundingClientRect().height)}:null,
  overlayRect:pre&&pre.getBoundingClientRect?{w:Math.round(pre.getBoundingClientRect().width),h:Math.round(pre.getBoundingClientRect().height)}:null
 };
 console.table?console.table(report):0;
 return report;
};
function scheduleDraftHighlight(){
 if(draftRaf)return;
 draftRaf=requestAnimationFrame(()=>{draftRaf=0;syncDraftHighlight();});
}
function buildPool(c){
 const p=practiceFor(c);if(!p)return [];
 const map=new Map();
 const add=(name,kind,fn)=>{if(!name||name.length<2||map.has(name))return;map.set(name,{name,kind,fn:!!fn});};
 for(const f of p.files){
  for(const m of f.code.matchAll(/#\s*define\s+([A-Za-z_]\w*)/g))add(m[1],'宏',false);
  for(const m of f.code.matchAll(/\b([A-Za-z_]\w*)\s*\(/g)){if(/^(if|for|while|switch|return|sizeof|do|else)$/.test(m[1]))continue;add(m[1],/^DL_/.test(m[1])?'DriverLib':'函数',true);}
 }
 const plan=c.handwritePlan||{};
 for(const item of plan.new||[]){
  for(const t of item.targets||[])add(t.symbol,'本课要写',t.kind==='function');
  for(const s of item.symbols)add(s,'本课要写',false);
 }
 for(const t of plan.tokens||[])add(t.name,'配置生成',false);
 for(const k of C_WORDS)add(k,'关键字',false);
 return [...map.values()].sort((a,b)=>a.name.length-b.name.length||a.name.localeCompare(b.name));
}
function caretPoint(input){
 try{
  if(typeof getComputedStyle!=='function')return null;
  if(!caretCtxTried){caretCtxTried=true;const c=document.createElement('canvas');caretCtx=c&&c.getContext?c.getContext('2d'):null;}
  if(!caretCtx)return null;
  const cs=getComputedStyle(input);
  caretCtx.font=cs.font&&cs.font!==''?cs.font:(cs.fontSize+' '+cs.fontFamily);
  const head=input.value.slice(0,input.selectionStart).split('\n');
  const last=(head[head.length-1]||'').replace(/\t/g,'    ');
  const lh=parseFloat(cs.lineHeight)||(parseFloat(cs.fontSize)||12)*1.9;
  const padL=parseFloat(cs.paddingLeft)||17,padT=parseFloat(cs.paddingTop)||17;
  return {x:padL+caretCtx.measureText(last).width-input.scrollLeft,y:padT+(head.length-1)*lh-input.scrollTop,lh};
 }catch(e){return null;}
}
function hideSuggest(){
 suggestState=null;
 const box=$('#draft-suggest');if(box){box.hidden=true;box.innerHTML='';}
 const input=$('#code-draft');if(input)input.removeAttribute('aria-expanded');
}
function paintSuggest(){
 const box=$('#draft-suggest');if(!box||!suggestState)return;
 box.innerHTML=suggestState.items.map((it,i)=>`<li role="option" id="draft-sug-${i}" aria-selected="${i===suggestState.index}" data-i="${i}"><span>${esc(it.name)}${it.fn?'()':''}</span><small>${esc(it.kind)}</small></li>`).join('');
 box.hidden=false;
 const input=$('#code-draft');
 if(input){input.setAttribute('aria-expanded','true');input.setAttribute('aria-activedescendant','draft-sug-'+suggestState.index);}
 const active=box.querySelector('[aria-selected="true"]');if(active&&active.scrollIntoView)active.scrollIntoView({block:'nearest'});
}
function moveSuggest(step){
 if(!suggestState)return;
 const n=suggestState.items.length;
 suggestState.index=(suggestState.index+step+n)%n;
 paintSuggest();
}
function showSuggest(force){
 const input=$('#code-draft');
 if(!input||input.disabled||input.readOnly||!currentLesson)return hideSuggest();
 const caret=input.selectionStart;
 if(caret!==input.selectionEnd)return hideSuggest();
 const before=input.value.slice(0,caret),m=/([A-Za-z_]\w*)$/.exec(before),word=m?m[1]:'';
 if(!force&&word.length<2)return hideSuggest();
 if(suggestPoolFor!==currentLesson.id){suggestPool=buildPool(currentLesson);suggestPoolFor=currentLesson.id;}
 const low=word.toLowerCase();
 const items=(suggestPool||[]).filter(x=>x.name.toLowerCase().startsWith(low)).slice(0,40);
 if(!items.length)return hideSuggest();
 suggestState={start:caret-word.length,end:caret,items,index:0,word};
 const box=$('#draft-suggest');
 const pt=caretPoint(input),boxW=$('#draft-editor')?$('#draft-editor').clientWidth:0;
 let left=pt?pt.x:0,top=pt?pt.y+(pt.lh||22):0;
 if(pt&&boxW){left=Math.max(0,Math.min(left,boxW-170));}
 if(box){box.style.left=Math.max(0,left)+'px';box.style.top=Math.max(0,top)+'px';}
 paintSuggest();
}
function acceptSuggest(){
 if(!suggestState)return false;
 const input=$('#code-draft'),st=suggestState,item=st.items[st.index];
 hideSuggest();
 if(!input||!item)return false;
 const insert=item.name+(item.fn?'()':'');
 input.focus({preventScroll:true});
 input.setRangeText(insert,st.start,st.end,'end');
 if(item.fn){const pos=st.start+item.name.length+1;input.setSelectionRange(pos,pos);}
 schedulePracticeDraft(input.value);scheduleDraftHighlight();
 return true;
}
function schedulePracticeDraft(text){
 if(!prEditor?.handwrite)return;prPending={lesson:prEditor.lesson,file:prEditor.file.key,text,baseRevision:prEditor.revision};practiceDraftDirty=true;
 if($('#draft-status'))$('#draft-status').textContent='手敲内容待保存…';
 clearTimeout(prTimer);prTimer=setTimeout(()=>flushPracticeDraft().catch(()=>{}),800);
}
async function flushPracticeDraft(){
 clearTimeout(prTimer);if(!prPending)return prSave;
 const pending=prPending;prPending=null;
 const operation=prSave.then(async()=>{
  /* 如果同一文件在上一次保存过程中继续输入，使用刚确认的新revision。 */
  if(prEditor?.lesson===pending.lesson&&prEditor?.file.key===pending.file)pending.baseRevision=prEditor.revision;
  const r=await api('/api/draft',{method:'PUT',headers:{'Content-Type':'application/json','X-Learning-Token':token},body:JSON.stringify(pending)});
  if(prEditor?.lesson===pending.lesson&&prEditor?.file.key===pending.file){prEditor.revision=r.draft.revision;if($('#draft-status'))$('#draft-status').textContent='✓ 已写入本机 · '+new Date(r.draft.updatedAt).toLocaleTimeString('zh-CN',{hour12:false});}
  practiceDraftDirty=!!prPending;return r;
 });
 prSave=operation.catch(e=>{prPending??=pending;practiceDraftDirty=true;if($('#draft-status'))$('#draft-status').textContent='保存失败 · 当前输入保留';toast(e.message);});
 return operation;
}
function downloadText(name,text){const url=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}

function practiceIndex(carOnly=false){
 const selected=course.filter(c=>carOnly?c.id.startsWith('car'):!!c.practice);
 const groups=carOnly?['小车实战']:['寄存器与GPIO','UART / 串口','I²C / 两线总线','SPI / 同步移位','CAN / 仲裁总线','DMA与系统','模拟与时间','小车实战'];
 const grouping=c=>c.id.startsWith('car')?'小车实战':c.animation==='uart'||['f08','c01','c02','u04'].includes(c.id)?'UART / 串口':c.animation==='i2c'?'I²C / 两线总线':c.animation==='spi'?'SPI / 同步移位':c.animation==='can'?'CAN / 仲裁总线':c.id.startsWith('d')||c.id.startsWith('w')?'DMA与系统':c.id==='z01'||c.id==='f07'||c.id==='g01'?'寄存器与GPIO':'模拟与时间';
 page(head(carOnly?'TB6612 × MG310 / 16 CHECKPOINTS':'BUILD IT FROM THE BITS',carOnly?'让两只轮子，听懂你的代码。':'一条分支，拆到每一位。',carOnly?'你的硬件：LaunchPad、绿色TB6612板、MG310霍尔编码器电机。从断电核对走到双轮闭环；每关都有完整工程。':'先看引脚，再看波形，接着逐行手敲，最后用真实结果验收。所有参考源码、原文和进度都留在本机。')+`<div class="practice-overview"><div><span class="eyebrow">${carOnly?'HARDWARE BASELINE':'LOCAL ENGINEERING EDITION'}</span><h2>${carOnly?'先认准实物，再让电机转。':'原理 → 寄存器 → 实物 → 你自己的驱动'}</h2><p>${carOnly?'霍尔版已确认。模块VCC/电机额定电压、连接器线序、CPR和轮径仍待核对。用10圈标定法得到实际每圈计数；默认固件保持STBY低。':'每个工程都包含完整C与配置、启动文件、链接文件和本地构建入口。ARM编译通过与实物跑通分别标注。'}</p></div><div class="practice-metrics"><strong>${carOnly?16:Object.keys(practiceData.projects).length}</strong><span>${carOnly?'小车关卡':'完整工程'}</span><a href="/practice/${encodeURIComponent('全部手敲工程-源代码.zip')}" download>源代码全集 ↓</a></div></div>${groups.map(group=>{const list=selected.filter(c=>carOnly||grouping(c)===group);if(!list.length)return '';return `<section class="practice-group"><div class="section-head"><h2>${group}</h2><span>${list.length}课 · ${list.reduce((a,c)=>a+c.steps.length,0)}步</span></div><div class="card-grid">${list.map(c=>`<a class="card practice-card" href="${lessonUrl(c)}"><span class="card-number">${esc(c.practice)} / ${c.steps.length} STEPS</span><h3>${esc(c.title)}</h3><p>${esc(c.subtitle)}</p><div class="pin-preview">${(c.pinPlan||[]).slice(0,5).map(p=>'<span>'+esc(p.pin)+'</span>').join('')}${c.pinPlan?.length>5?'<span>+'+(c.pinPlan.length-5)+'</span>':''}</div><div class="card-footer">${statusTag(c.id)}<span>${practiceFor(c)?.compiled?'ARM构建 ✓':'待编译'}</span></div></a>`).join('')}</div></section>`;}).join('')}`);
}

function animationPanel(c){
 if(window.SignalEngine?.supports(c))return SignalEngine.render(c);
 const extra=window.PeripheralScenes?.family(c);if((!practiceFor(c)&&!extra)||(!c.animation&&!extra))return '';
 const family=extra||(c.id==='c02'?'dma':c.animation);
 return `<section class="signal-lab" id="signal-lab"><div class="signal-heading"><div><span class="eyebrow">SLOW IT DOWN / 看清每一拍</span><h2>${({uart:'一个字节，怎样走过这根线',i2c:'谁在拉低，谁在松手',spi:'把时钟、数据和采样对在一起',can:'显性与隐性，怎样完成仲裁',dma:'地址在走，数据在搬',wwdt:'先看窗口，再写喂狗口令',encoder:'两位状态，怎么变成方向和距离',pwm:'周期相同，高电平时长不同',pi:'让误差回到控制器',power:'睡眠改变哪些时钟',gpio:'一位寄存器，怎样改变引脚',adc:'12次逐次逼近，电压变成数字',timer:'一拍一拍计数，到零产生事件',capture:'把三个边沿，换成周期与占空比',dac:'码值经参考，变成可测电压',comparator:'阈值、迟滞和两种边沿',opa:'模拟反馈，怎样形成跟随',clock:'时钟来源、稳定与受控切换',flash:'地址先归属，再擦除与编程',rtos:'队列与节拍，怎样切换任务',irq:'引脚变化，怎样抵达中断函数'})[family]||'把过程放慢，逐步看清'}</h2></div><span class="tag">可暂停 · 可单步 · 教学模型</span></div><div class="model-controls"><button data-pr="model-play" id="model-play">▶ 播放</button><button data-pr="model-prev">← 回退</button><button data-pr="model-next">下一拍 →</button><label>速度<select id="model-speed"><option value="0.5">0.5×</option><option value="1" selected>1×</option><option value="2">2×</option><option value="3">3×</option></select></label><button data-pr="model-reset">↺ 重来</button>${family==='uart'?'<label>数据 <input id="model-byte" type="text" value="0x55" aria-label="演示数据字节，0到255"></label>':''}${family==='adc'?'<label>输入电压 / 参考电压 <input id="model-adc" type="range" min="0" max="100" value="50"><output id="model-adc-value">50%</output></label>':''}${family==='i2c'?'<label><input id="model-ack" type="checkbox" checked>目标响应地址（ACK）</label>':''}${family==='spi'?'<span class="tag">本课固定 Mode0</span>':''}${family==='wwdt'?'<label>允许程序报平安的时刻 <input id="model-feed" type="range" min="0" max="700" step="25" value="'+(c.id==='w01'?50:c.id==='w02'?700:300)+'"><output id="model-feed-value">'+(c.id==='w01'?50:c.id==='w02'?700:300)+'ms</output></label>':''}${family==='can'&&c.id==='c08'?'<label><input type="checkbox" id="model-can-ack" checked>假设有正确接收并应答的对端</label>':''}${family==='encoder'&&['g06','car08','car09'].includes(c.id)?'<button data-pr="encoder-reverse">切换方向</button>'+(c.id==='g06'?'':'<button data-pr="encoder-invalid">模拟漏掉一次状态变化</button>')+'':''}${family==='pi'&&['car13','car14'].includes(c.id)?'<label>P：按当前误差调整 <input id="model-kp" type="range" min="0" max="100" value="30"></label><label>I：补偿累积误差 <input id="model-ki" type="range" min="0" max="50" value="'+(c.id==='car13'?0:5)+'" '+(c.id==='car13'?'disabled':'')+'></label><label>右轮负载 <input id="model-load" type="range" min="0" max="8" value="2"></label>':''}</div>${['car13','car14'].includes(c.id)?'<label>推进方式<select id="model-cycle"><option value="action">按动作</option><option value="cycle">按控制周期</option></select></label><label>示例目标 计数/10ms<input id="model-target" type="number" min="-10" max="20" value="10"></label>':''}${c.id==='car12'?'<label>日志提交条件<select id="model-log"><option value="ready">队列非空、UART可写</option><option value="empty">队列空</option><option value="full">队列非空、UART满</option></select></label>':''}${['car06','car07'].includes(c.id)?'<label>换向路径<select id="model-motor-branch"><option value="normal">正常：s停止→v→重新启动</option><option value="reverse">保护条件：非零旧符号反号</option></select></label>':''}${c.id==='c08'?'<label>按键数据示例<select id="model-can-payload"><option value="0">首次按键：OFF / 0</option><option value="1">再次按键：ON / 1</option></select></label>':''}${legacyFacts(c)}<div class="legacy-process" id="legacy-process"></div><div class="model-canvas" id="model-canvas"></div><div class="model-explanation"><div><span id="model-stage" class="eyebrow"></span><h3 id="model-caption"></h3><p id="model-detail"></p></div><pre><code id="model-code"></code></pre></div><details class="legacy-predict"><summary>预测下一步：谁执行，数据会去哪里？</summary><p>先说出下一步的执行者、数据位置及状态变化原因，再单步对照代码与波形。</p><button data-pr="model-next">运行一步，检验预测 →</button></details><p class="model-disclaimer">模型按官方原理重绘，用于理解信号与代码的对应关系。它不连接开发板、不验证接线或实际波特率；模式/数值调整仅作用于演示。</p></section>`;
}
function stopLessonAnimation(){window.SignalEngine?.stop();if(model){legacyResume={id:model.lesson,data:legacyData(),revision:state.revision};const pending=legacyResume;Promise.resolve().then(()=>{if(legacyResume===pending)legacyResume=null;});}legacyPersist();clearInterval(modelTimer);clearTimeout(modelTimer);cancelAnimationFrame(legacyRaf);modelTimer=null;legacyRaf=0;model=null;}
function startLessonAnimation(c){
 stopLessonAnimation();if(window.SignalEngine?.supports(c)){SignalEngine.mount(c);return;}if(!$('#model-canvas'))return;
 model={family:window.PeripheralScenes?.family(c)||(c.id==='c02'?'dma':c.animation),lesson:c.id,index:0,byte:c.animation==='spi'?0x9f:0x55,ack:true,spiMode:0,spiReady:false,canAck:true,direction:1,encoderObservedDirection:1,directionPreview:false,justDirectionChanged:false,hasEncoderEdge:false,count:0,invalid:0,left:0,right:0,integral:[0,0],travel:[0,0],output:[0,0],history:[]};
 const entered=Number($('#model-byte')?.value);
 if(Number.isInteger(entered)&&entered>=0&&entered<=255)model.byte=entered;
 model.ack=$('#model-ack')?.checked??true;model.i2cMatched=$('#model-i2c-target')?.checked??true;model.logScenario=$('#model-log')?.value||'ready';model.motorBranch=$('#model-motor-branch')?.value||'normal';
 model.spiMode=legacyNumber('model-mode',0,0,3);model.spiReady=$('#model-spi-ready')?.checked??false;model.canAck=$('#model-can-ack')?.checked??true;model.canPayload=legacyNumber('model-can-payload',0,0,1);
 if($('#model-byte'))$('#model-byte').value='0x'+model.byte.toString(16).toUpperCase();
 const resume=(legacyResume?.id===c.id&&legacyResume.revision===state.revision?legacyResume.data:null)||node(c.id).legacyAnimation;legacyResume=null;const sceneRevision=legacySceneRevision(c);if(resume?.sceneRevision===sceneRevision&&resume?.model&&resume.model.family===model.family){Object.assign(model,resume.model);legacyControls(resume.controls);}legacyUndo=resume?.sceneRevision===sceneRevision?resume.undo||[]:[];legacyFraction=resume?.sceneRevision===sceneRevision?resume.fraction||0:0;if(resume&&resume.sceneRevision!==sceneRevision)toast('动画步骤已更新，已暂停回到安全起点；完成记录、笔记和草稿保留，请复看。');
 if(model.family==='encoder'&&resume?.model&&!('encoderObservedDirection' in resume.model))model.encoderObservedDirection=model.direction;
 if(model.family==='encoder'&&resume?.model&&!('hasEncoderEdge' in resume.model))model.hasEncoderEdge=!!(model.count||model.index);
 model.index=Math.max(0,Math.floor(Number(model.index)||0));model.byte=Math.max(0,Math.min(255,Math.floor(Number(model.byte)||0)));model.spiMode=Math.max(0,Math.min(3,Math.floor(Number(model.spiMode)||0)));
 if(c.id==='car13'){model.integral=[0,0];model.right=0;model.output=[model.output?.[0]||0,0];model.history=(model.history||[]).map(x=>[x[0],0]);if($('#model-ki'))$('#model-ki').value='0';}
 if($('#model-play'))$('#model-play').textContent='▶ 播放';
 drawModel();
}
/* These events distinguish a data copy from a control action or a signal edge. */

/* Per-lesson sequences describe actual firmware operations; numeric examples are labelled. */
function lessonSpecificEvents(c,m){
 const out=[],car=c.id.startsWith('car');let labels=car?['硬件输入 / 编码器','CPU变量与计算','GPIO / 定时器输出','电机 / 日志 / 验证']:['CPU配置','硬件执行','结果与事件','CPU读取与验证'];
 const add=(label,code,detail,from=0,to=0,actor='CPU',data='配置',kind='control',signals={})=>out.push({label,code,detail,signals:{CPU执行动作:actor.includes('CPU')?1:0,硬件信号变化:kind==='signal'||actor.includes('硬件')?1:0,软件取得数据:kind==='data'&&(to===1||to===3)?1:0,...(c.id==='car05'?{PWMA:0,PWMB:0}:{}),...signals},flow:{labels,from,to,actor,data,kind,why:detail}});
 if(['car05','car06','car07'].includes(c.id)){
  add('先让STBY低，桥输出保持待机','motor_init();','STBY是驱动器的待机控制脚PB12。公共初始化先把它拉低，再配置方向和PWM。后面的波形不表示默认允许电机转；CAR_HARDWARE_CONFIRMED仍为0。',1,2,'CPU设置安全输出','STBY低','signal',{CPU执行动作:1});
  add('一只TIMG0产生两路20kHz','pwm_init();','32MHz时钟不再分频，period=1600，每50μs一周期。PA12接CCP0/PWMA，PA13接CCP1/PWMB；计数器共享，两路比较值各自独立。',1,2,'CPU配置TIMG0','1600','control',{CPU执行动作:1});
  if(c.id==='car05'){
   add('分别提交左25%、右50%','pwm_write(0,250);\npwm_write(1,500);','这里参数单位是千分比：250是25%，500是50%。向下计数：左比较值1200，右800。新比较值按ZERO边界生效；不是CPU每50μs去拉一次引脚。',1,2,'CPU写比较值','1200/800','data',{CPU执行动作:1});
   const points=[1599,1200,1199,800,799,0];
   for(const cnt of points)add('计数 '+cnt+'：看两路各自何时变低','/* TIMG0硬件向下计数，LOAD事件置高，下降比较事件置低 */','计数从1599递减。左路先到1200变低，右路到800才变低；下一次重装再一起变高。STBY仍低，本关只用示波器核对PA12/PA13，不接VM做转动验收。',2,2,'TIMG0比较与输出硬件',String(cnt),'signal',{硬件信号变化:1,PWMA:cnt>1200?1:0,PWMB:cnt>800?1:0});
   add('用两条波形验收，不把波形当电机转动','/* 示波器测量：PA12=25%，PA13=50%，周期均约50μs */','测的是引脚电压。VM、电机额定电压、模块VCC、线序和STBY条件仍需核对；这节不会因为播放结束自动确认。',2,3,'学习者测量','50μs','control',{PWMA:null,PWMB:null});
  }else{
   add('运行许可来自核对与按键，默认不会自启','if(CAR_HARDWARE_CONFIRMED /* 闭环关卡还需标定 */) { /* 按键触发启动 */ }','以下是满足条件后的演示分支。固件默认硬件确认标志为0，电机继续待机。实物必须先架空，核对电压和线序，再按跟做说明启用；动画不修改确认标志。',0,1,'CPU检查启动条件','条件分支');
   add(c.id==='car06'?'单轮小指令：左轮150，右轮不驱动':'两轮独立命令，共用待机控制','motor_set(0,output[0]);'+(c.id==='car07'?'\nmotor_set(1,output[1]);':''),'默认开环指令150即15%，不是150V。wheel_mask可选轮；第6关只驱动一轮，第7关才允许两轮。motor_set先把命令限到±300，再决定方向与PWM。',1,2,'CPU电机驱动封装','15%');
   add('先写方向，再交给PWM输出','gpio_write(GPIOB,in1[wheel],physical>0);\ngpio_write(GPIOB,in2[wheel],physical<0);\npwm_write(wheel,(uint16_t)(command>0?command:-command));','左轮方向PB6/PB7，右轮PB8/PB9。逻辑前进由MOTOR_SIGN校准，不能仅凭两电机安装镜像猜接线。PWM=15%时比较值1360，持续波形由TIMG0自己产生。',1,2,'CPU配置方向与比较值','方向+PWM');
   add('所有输出准备好，才请求使能桥','motor_enable();','首次从待机使能前，代码等待60μs，随后仅在CAR_HARDWARE_CONFIRMED为真时把PB12拉高。PWM电平不是电机电压，桥按PWM开关VM供电。',2,3,'CPU / 驱动器','条件使能','signal',{硬件信号变化:1});
   if(m.motorBranch==='reverse')add('保护分支：非零旧方向且新命令反号','if(previous_sign[wheel]&&sign!=previous_sign[wheel]){motor_standby();delay_ms(1);}','仅此条件执行1ms保护一次；同号、旧符号为0、command=0均不进入。本动作让整片驱动及两轮待机；1ms不证明机械停稳，首次使能的60μs另算。',1,2,'CPU条件换向保护','保护1ms');
   else {
    add('正常反向先发s停止整车','motor_standby();','STBY低，两路输出安全，previous_sign[0/1]都归0。',1,2,'CPU停止整片驱动','s停止','signal');
    add('学习者目视确认轮子停稳','/* 人工观察机械停稳，不是delay_ms(1)保证 */','等待轮子实际停稳，不能只凭STBY低就认为转速为0。',3,1,'学习者目视观察','停稳确认');
    add('停止状态下v只选择下次方向','if(command==\'v\'&&!running) { /* 选择方向 */ }','停止后旧符号为0，下一次正常启动不经过1ms换向分支。实物许可仍需核对。',1,1,'CPU处理方向选择','v选择');
    add('重新按键启动：方向与PWM准备好再使能','motor_set(0,output[0]);\nmotor_enable();','先设置方向和PWM；从待机准备使能的60μs是代码间隔，不保证机械已停稳。',1,2,'CPU按启动条件执行','按键重启');
   }
   add('三种停机一：待机','motor_standby();','STBY低，桥输出高阻；本工程同时把PWM和方向脚清到安全状态。串口s走这条路。高阻表示桥不主动推高或拉低电机端。',2,3,'CPU / TB6612','待机','signal');
   add('三种停机二：短路制动','motor_brake(0);\nmotor_brake(1);\nmotor_enable();','本实现方向两脚都高，PWM强制低；在驱动器已使能的条件下，两电机端被置为同电位形成制动。不会把机械速度立刻变成0。',2,3,'CPU / TB6612','制动','signal');
   add('三种停机三：滑行','motor_coast(0);\nmotor_coast(1);\nmotor_enable();','本实现方向两脚都低、PWM强制高；在驱动器使能时进入高阻滑行。它和STBY低都不主动驱动电机，但寄存器与待机条件不同。',2,3,'CPU / TB6612','滑行','signal');
  }
  return out;
 }
 if(['car10','car11','car12'].includes(c.id)){
  add('一份GPIO读数同时取两轮AB','uint32_t pins=GPIOB->DIN31_0;','左轮A/B是PB14/PB15，右轮PB16/PB17。CPU在GPIO中断里一次读DIN，再分别提取两轮状态；不是两套硬件QEI。本组课程沿用GPIO查表解码。',0,1,'CPU / GPIO中断','同次读数','data',{硬件信号变化:1});
  add('每轮各存自己的前一状态','int step=delta[(old<<2)|now]*(wheel?ENCODER_SIGN_RIGHT:ENCODER_SIGN_LEFT);\nraw_count[wheel]+=(uint32_t)step;\nprevious[wheel]=now;','查表步长通常为+1、−1或0。raw_count用无符号数保存累计值，反向减法按32位回绕；后续差值再转有符号数。非法双位跳变记bad、不猜方向。',1,1,'CPU查表与累加','两轮独立','derived');
  if(c.id==='car10'){
   add('推车向前，分别观察符号','/* 当前ENCODER_SIGN_LEFT=1，ENCODER_SIGN_RIGHT=1；并未自动校准 */','轮子装在两边，实际线序和朝向可能令原始计数方向不同。把整车缓慢向前推：目标是两轮都得到正的计数变化；先记录现象。',0,1,'学习者 / 编码器','方向核对');
   add('必要时只改对应轮符号，重新编译','int step=delta[(old<<2)|now]*(wheel?ENCODER_SIGN_RIGHT:ENCODER_SIGN_LEFT);','若测试发现右轮向前为负，才把ENCODER_SIGN_RIGHT改为−1并复测；左轮也独立核对。改变电机MOTOR_SIGN与改变编码器ENCODER_SIGN是两件事，不能混着用来掩盖反馈反号。',1,1,'CPU使用已核对的符号','符号统一','derived');
   add('最后才标记实物方向已核对','/* car_config.h：ENCODER_DIRECTION_CONFIRMED默认仍为0 */','在两轮前进计数都正确之前，保持闭环禁用。切换动画方向不会修改固件配置，也不会替你确认这项实物事实。',1,3,'学习者实机验收','分别记录');
  }else{
   add('暂停中断，取得一致的两轮快照','uint32_t saved=__get_PRIMASK();\n__disable_irq();\n/* 复制raw_count[0/1]和bad[0/1] */\n__set_PRIMASK(saved);','只在短暂复制时暂停中断，复制后恢复原先开关状态。否则可能读到左轮是这一刻、右轮是下一刻的数据。快照不清累计计数。',0,1,'CPU / encoder_snapshot','快照','data');
   if(c.id==='car11'){
    add('断开电机动力，记录输出轮起点','EncoderSnapshot sample=encoder_snapshot();','本关标的是减速后输出轮。先画轮上标记并记录起点N0；手动同方向转整整10圈，读终点N1。固件只提供计数和日志，不会自动知道你转了几圈。',0,1,'学习者读取两次快照','N0、N1','data');
    add('每圈计数来自测量，不猜MG310参数','/* 手工计算：CPR = abs((int32_t)(N1-N0)) / 10 */','仅举算术例子：10圈变化10000次，就得到1000次/输出轮圈。1000是示例，不能直接填给你的MG310；线序、电压、减速比和编码器规格仍待核对。',1,1,'学习者 / 计算','示例CPR=1000','derived');
    add('轮径单独测量，距离才有单位','/* 距离mm = 计数变化 × π × 轮径mm / CPR */','CPR把计数换成圈数，π×轮径把圈数换成毫米。左右轮分别填实际CPR和有效轮径；原地手转和落地滚动距离还需交叉验证。car_config.h的默认值都为0。',1,3,'学习者标定与实测','毫米','derived');
   }else{
    labels=['编码器 / GPIO输入','CPU快照与测速','TIMG6节拍','SRAM日志queue[256]','CPU读取tail / STAT','UART TXDATA写入口','UART发送缓存 / 发送电路','PA10 / TX线路','UART STAT状态'];
    add('TIMG6每10ms只累加节拍','if(DL_TimerG_getPendingInterrupt(TIMG6)==DL_TIMER_IIDX_ZERO) control_ticks++;','32MHz经过32分频得到1MHz，LOAD=9999，10000拍是10ms。ISR只加control_ticks；测速、控制和日志处理放在主循环，避免在中断里长时间打印。',0,1,'TIMG6硬件 / CPU短中断','10ms','notification');
    add('主循环发现新节拍，先检查有没有落后','if(now-handled>1U&&running){fault=true;running=false;motor_standby();}\nhandled=now;','control_ticks是到达了多少个节拍，handled是已处理到哪里。运行时若一次落后超过1拍，就先停机；不能把旧数据反复处理并称为多个准时周期。',1,2,'CPU主循环','落后检查');
    add('用两次快照作差，得到本10ms增量','delta[i]=(int32_t)(sample.raw[i]-last.raw[i]);\nlast.raw[i]=sample.raw[i];','例如前次100、本次109，本周期增量为9。它的单位是“计数/10ms”；已知本轮CPR、轮径后才能换成mm/s。本关日志实际发的是delta，代码没有替你捏造物理速度。',1,1,'CPU做差','Δ=9','derived');
    add('每10个节拍准备一帧日志，也就是100ms','if(now%10U==0) log_frame(l,r,invalid,status,output[0],output[1]);','日志依次是左增量、右增量、非法总数、状态、左输出、右输出。它记录当前10ms增量，不是把最近10次增量相加；因此不要把字段误当100ms总计数。',1,3,'CPU格式化软件数据','六个字段','data');
    add('先排入软件队列；满了整帧放弃','if(255U-((head-tail)&255U)<n) return;','软件日志队列是256格环形缓冲，最多占255格。装不下一整帧就整帧丢弃，当前实现没有丢弃计数器；不能在动画里画出并不存在的寄存器或计数变量。',1,3,'CPU / logger软件队列','整帧取舍');
    const scenario=m.logScenario||'ready',tail=m.logTail??255,head=scenario==='empty'?tail:0;
    const entry=out.length;
    add('log_pump先判断队列是否为空','if(tail!=head) { /* 才尝试提交 */ }','本次tail='+tail+'、head='+head+'。队列空时不读UART、不写TXDATA、tail不动。',3,4,'CPU检查软件队列',scenario==='empty'?'队列空':'队列非空');
    Object.assign(out.at(-1),{logger:{scenario,tail,head,writes:0}});
    if(scenario!=='empty'){
     add('CPU取当前tail位置的日志字节','uart_try_put(queue[tail]);','从SRAM软件队列取得当前字节，tail暂不前进；下一步读取STAT决定是否可提交。',3,4,'CPU读取软件队列','queue[tail]','data');
     add('取queue[tail]到CPU，再检查TXFF','if(UART0->STAT&UART_STAT_TXFF_MASK)return false;','STAT返回的是状态，不是日志字节写入STAT。TXFF='+Number(scenario==='full')+'；满了就下次再来，控制不能等待整行日志。',8,4,'CPU读取UART状态','TXFF='+Number(scenario==='full'),'control');
     Object.assign(out.at(-1),{logger:{scenario,tail,head,writes:0}});
     if(scenario!=='full'){
      add('只提交当前一个字节到TXDATA','UART0->TXDATA=value;','日志只进入UART发送通路，没有任何字节箭头进入GPIO、定时器或编码器。',4,5,'CPU写发送入口','queue[tail]','data');Object.assign(out.at(-1),{logger:{scenario,tail,head,writes:1}});
      add('成功返回以后才推进tail','if(tail!=head&&uart_try_put(queue[tail]))tail=(tail+1U)&255U;','真实环形规则：(255+1)&255=0。只推进一格，旧队列内存值可以保留。',4,3,'CPU更新软件指针','tail='+((tail+1)&255));Object.assign(out.at(-1),{logger:{scenario,tail:(tail+1)&255,head,writes:1}});
      add('发送缓存交给内部发送电路','/* UART硬件取字节；TXFE可以为1，BUSY仍为1 */','提交成功早于线路发完。UART自主串行发送，主循环可以继续处理10ms控制。',5,6,'UART发送硬件','一个字节','data');
      add('从PA10逐位输出，之后才本机帧结束','/* UART输出起始位、D0..D7、停止位 */','本支路按动作说明，逐位波形参见UART课。对端是否收到仍需接收端证据；100ms日志字段仍是当前10ms增量。',6,7,'UART串行硬件','TX帧','signal');
     }
    }
    let previous={scenario,tail,head,writes:0};for(const e of out.slice(entry)){previous=e.logger||previous;e.logger={...previous};}

   }
  }
  return out;
 }
 if(['car15','car16'].includes(c.id)){
  add('先检查允许闭环的真实条件','return CAR_HARDWARE_CONFIRMED&&ENCODER_DIRECTION_CONFIRMED&&\nCOUNTS_PER_WHEEL_REV_LEFT>0&&COUNTS_PER_WHEEL_REV_RIGHT>0&&\nWHEEL_DIAMETER_MM_LEFT>0&&WHEEL_DIAMETER_MM_RIGHT>0;','默认确认标志和标定值为0，按启动键仍不允许运行。以下只演示已实测并正确填好这些条件后的分支；不会替你确认MG310电压、线序或CPR。',1,1,'CPU / calibration_ready','默认禁用');
  add('先松开再按下，才从停止进入运行','if(pressed&&button_released&&!running&&!fault){ /* 核对后启动 */ }','启动不是按住按键就不断重启。成功启动时清两轮距离、积分和上次输出，并记录起始节拍、命令时刻；新一轮从一致的状态开始。',0,1,'CPU主循环','启动条件');
  add('每10ms取快照，求两轮计数差','delta[i]=(int32_t)(sample.raw[i]-last.raw[i]);\nlast.raw[i]=sample.raw[i];','GPIO中断在累计原始计数；主循环每10ms拍一次快照并作差。先统一前进符号，再谈控制，否则负反馈可能变成越错越加速。',0,1,'CPU快照与计算','本周期Δ','data');
  add('先把目标速度换成每10ms目标计数','float step_mm=TARGET_SPEED_MM_S*CONTROL_PERIOD_S;\nfloat target[2]={step_mm*cpr[0]/circumference[0],step_mm*cpr[1]/circumference[1]};','实际默认目标20mm/s，10ms应走0.2mm。每轮用各自CPR和周长换成目标计数；不是直接拿20和本周期计数比较。',1,1,'CPU单位换算','0.2mm/周期','derived');
  add('用各轮本周期位移累加已走距离','distance[i]+=(float)delta[i]*3.14159265f*diameter[i]/cpr[i];','即使本周期两轮速度相同，过去已经多走的一侧仍可能领先。distance保留从这次启动起的累计差，这正是只做双轮速度PI还不够的原因。',1,1,'CPU累计距离','累计毫米','derived');
  add('距离外环：领先的一侧少给一点目标','float correction=(distance[0]-distance[1])*STRAIGHT_GAIN;\nfloat max_correction=step_mm*0.2f;','STRAIGHT_GAIN=0.02；修正最多为本周期目标位移的20%，本课是±0.04mm。左侧累计走得更远时correction为正，给左减、给右加；不是把计数搬进另一轮寄存器。',1,1,'CPU外环与限幅','±0.04mm','derived');
  add('把距离修正也换成两轮目标计数','target[0]-=correction*cpr[0]/circumference[0];\ntarget[1]+=correction*cpr[1]/circumference[1];','例如左侧领先，下一周期左轮目标小一点、右轮大一点。这里只改速度内环的目标；不会直接跳过PI把距离差当PWM。',1,1,'CPU外环输出到内环','两轮目标','derived');
  add('速度内环：当前误差与累积误差一起算','float error=target-measured;\nfloat proposed=integral?s->integral+KI*CONTROL_PERIOD_S*error:0;\nfloat raw=KP*error+proposed;','measured就是本10ms计数增量。P看当前差多少，I每10ms积累尚未补掉的差；KP=30、KI=5是固件当前值，还须按实物验收。',1,1,'CPU / pi_update','P+I','derived');
  add('先防积分越积越大，再限幅和限变化速度','if(!((raw>PWM_LIMIT&&error>0)||(raw<0&&error<0))) s->integral=proposed;\n/* integral与output限制0..300；每周期输出最多变10 */','PWM_LIMIT=300是30%，PWM_SLEW=10是每10ms最多改变1个百分点。输出已顶住且误差还想继续顶时，暂停朝该方向积分；不是简单把最后数字裁小就算抗饱和。',1,1,'CPU限制控制输出','0..300，±10','derived');
  add('把两轮命令交给电机驱动，再使能','motor_set(i,output[i]);\nmotor_enable();','motor_set落实到方向脚、TIMG0比较值与安全换向。此后电机和负载决定实际运动，新的AB边沿回到下一次计数；网页不模拟真实摩擦、电池压降或机械惯性。',1,2,'CPU / PWM硬件 / 驱动器','两轮命令');
  if(c.id==='car16'){
   add('每周期都检查公共停机条件','if(running&&(now-start>=RUN_LIMIT_TICKS||now-last_command>=COMMAND_TIMEOUT_TICKS||\nsample.invalid[0]+sample.invalid[1]-invalid_baseline>10U||edges>MAX_TOTAL_EDGE_RATE/100U)){\n running=false;fault=true;motor_standby();\n}','本工程运行上限200拍=2s，命令超时100拍=1s，非法变化增加超过10，或两轮绝对边沿总数在10ms超过120，都锁定故障并待机。g命令只刷新命令时刻，不自动开始运行。',0,2,'CPU故障判定','先停机');
   add('堵转示例：输出不小，却连续没有边沿','if(output[i]>=100&&delta[i]==0) no_edge_ticks[i]++;\nelse no_edge_ticks[i]=0;','只有该轮输出至少10%且本10ms增量为0，才连续累计。任一周期条件不满足就清0；不是一发现速度0就立刻认定故障。下面假设条件连续成立。',0,1,'CPU监测每轮反馈','连续计数','derived');
   add('连续50拍无边沿，约500ms后故障待机','if(no_edge_ticks[i]>=50U){running=false;fault=true;motor_standby();output[0]=output[1]=0;}','先把PB12/STBY拉低，再让输出归零。这是本课的软件无边沿保护，不能证明是机械堵转：断线、电平不兼容或编码器配置错也会导致同样现象。',1,2,'CPU故障停机','锁定','signal');
   add('故障会留下来；c只清故障，不自动重启','if(command==\'c\'&&!running){fault=false;pi[0]=(PIState){0,0};pi[1]=(PIState){0,0};\n EncoderSnapshot s=encoder_snapshot();invalid_baseline=s.invalid[0]+s.invalid[1];}','排查原因后，停止状态下发c，清积分和上次输出，更新非法变化基线。编码器累计raw不被清零；再次启动还需松开并重新按键，且标定许可仍要通过。',1,1,'CPU恢复准备','等待重新启动');
  }else add('回到下一周期，看修正有没有减小偏差','/* 下一次TIMG6节拍 → 新快照 → 距离外环 → 两轮速度PI */','距离差外环修正的是两轮沿轮子的累计行程差；打滑、轮胎变形和地面差异仍可能让车身偏。它不等于有航向传感器或保证绝对直线。',3,0,'机械运动反馈到编码器','下一周期','signal');
  return out;
 }
 return null;
}

function auditedLegacyEvents(c,m){
 if(!c||!m)return null;const specific=lessonSpecificEvents(c,m);if(specific)return specific;const events=[];
 const add=(label,signals,code,detail,labels,from,to,actor,data,kind='control')=>events.push({label,signals,code,detail,flow:{labels,from,to,actor,data,kind,why:detail}});

 if(m.family==='dma'){
  const labels=['Flash的gSrcData','DMA通道0读写','SRAM的gDstData','CPU配置 / 验证'],sig=(busy,irq,verify)=>({DMA正在搬运:busy,CPU处理中断:irq,CPU比较结果:verify});
  add('先装源、目标地址，按32位对齐',sig(0,0,0),'DL_DMA_setSrcAddr(DMA,DMA_CH0_CHAN_ID,(uint32_t)&gSrcData[0]);\nDL_DMA_setDestAddr(DMA,DMA_CH0_CHAN_ID,(uint32_t)&gDstData[0]);','源是链接到Flash的const数组，目标是SRAM数组。CPU只是把两个地址交给DMA，此刻没有复制数组内容；CH0是说明名称，真实代码宏为DMA_CH0_CHAN_ID。',labels,3,1,'CPU配置地址','地址');
  add('数量16是16个32位元素，不是16字节',sig(0,0,0),'DL_DMA_setTransferSize(DMA,DMA_CH0_CHAN_ID,sizeof(gSrcData)/sizeof(uint32_t));','本课源、目标宽度均为32位，一项4字节；16项共64字节。两侧地址递增，因此每成功写完一项，下一次分别前进4字节。',labels,3,1,'CPU配置宽度 / 数量','16×4');
  add('允许通道工作，再发软件触发',sig(0,0,0),'DL_DMA_enableChannel(DMA,DMA_CH0_CHAN_ID);\ngChannel0InterruptTaken=false;\nDL_DMA_startTransfer(DMA,DMA_CH0_CHAN_ID);','通道使能是允许；startTransfer才发起本课软件触发。以后由DMA访问总线，CPU可以WFE等待，不会为每个元素执行一次赋值。',labels,3,1,'CPU发DMA请求','开始');
  for(let i=0;i<16;i++){
   const word='0x'+(i*0x10101010).toString(16).toUpperCase().padStart(8,'0');
   add('读第'+i+'项：'+word,sig(1,0,0),'/* DMA硬件：从gSrcData['+i+']读32位；CPU不执行逐项读语句 */','本课实际数组第'+i+'项是'+word+'。源偏移'+i*4+'字节，先由DMA读到当前传输的数据；目标此刻还没有完成这一项写入。',labels,0,1,'DMA通道0读总线',word,'data');Object.assign(events.at(-1),{dmaDone:i,wordIndex:i});
   add('写第'+i+'项，剩余'+(15-i)+'项',sig(1,0,0),'/* DMA硬件：把刚读的32位写入gDstData['+i+']，再前进地址并减少剩余项 */','写入值仍是'+word+'。这是同一个元素从Flash到SRAM；不会经过其他外设的数据寄存器。写完后源、目标下一地址都增加4字节。',labels,1,2,'DMA通道0写总线',word,'data');Object.assign(events.at(-1),{dmaDone:i+1,wordIndex:i});
  }
  add('最后一项写完，DMA发完成通知',sig(0,0,0),'/* DMA通道0完成事件 → DMA中断请求 */','剩余数量到0后才是这个块搬完。完成通知不是第17个数据，也不是CPU已经比较了所有元素。',labels,1,3,'DMA完成事件','完成','notification');Object.assign(events.at(-1),{dmaDone:16,wordIndex:15});
  add('CPU中断只设置共享完成标志',sig(0,1,0),'case DL_DMA_EVENT_IIDX_DMACH0:\n    gChannel0InterruptTaken=true;','读取中断来源后，ISR把软件布尔量标为true，主循环醒来后仍检查该量。不要把收到中断画成数据从SRAM倒流回DMA。',labels,3,3,'CPU / DMA_IRQHandler','true');Object.assign(events.at(-1),{dmaDone:16,wordIndex:15});
  add('主循环逐项比对两个数组',sig(0,0,1),'gVerifyResult=true;\nfor(int i=0;i<DMA_TRANSFER_SIZE_WORDS;i++)\n    gVerifyResult &= gSrcData[i]==gDstData[i];','本课确实比较16项，结果写入gVerifyResult。后面亮灯并非单独的成功证明，调试时还要检查这个变量为true。',labels,2,3,'CPU读取并逐项比较','校验','data');Object.assign(events.at(-1),{dmaDone:16,wordIndex:15});
  add('在调试断点看验证结果',sig(0,0,0),'__BKPT(0);','在调试器查看gVerifyResult、gSrcData和gDstData。源码只执行一次块传输；动画循环是为了复习，不表示实际固件会自动再次搬运。',labels,3,3,'CPU / 调试器','查看');Object.assign(events.at(-1),{dmaDone:16,wordIndex:15});
  return events;
 }
 if(m.family==='timer'){
  const sys=c.id==='g03',labels=sys?['CPU配置SysTick','内核24位递减计数','SysTick异常请求','CPU中断 / PA0']:['CPU配置TIMG0','BUSCLK分频与计数','TIMG0零事件 / NVIC','CPU中断 / PA0'];
  const sig=(run,irq,cpu)=>({计数器运行:run,中断请求:irq,CPU执行ISR:cpu});
  add(sys?'配置内核SysTick，也同时开始计数':'先算时钟，再配置TIMG0',sig(sys?1:0,0,0),sys?'DL_SYSTICK_config(16000000);':'/* BUSCLK=32MHz，divideRatio=1，prescale=255；LOAD=62499 */\nDL_TimerG_initTimerMode(TIMER_0_INST,(DL_TimerG_TimerConfig*)&gTIMER_0TimerConfig);',sys?'这个函数是CMSIS SysTick_Config：LOAD=16000000−1，VAL清0，CTRL开启内核时钟、计数和中断。16000000/32MHz=500ms；它不是TIMG0，也不占TIMG0的IRQ。':'32MHz/(255+1)=125kHz，每拍8μs；从62499数到0共62500拍，约500ms。预分频不是把62499当毫秒。',labels,0,1,'CPU配置计数资源','500ms');
  if(!sys)add('开启CPU入口，然后启动外设计数',sig(1,0,0),'NVIC_EnableIRQ(TIMER_0_INST_INT_IRQN);\nDL_SYSCTL_enableSleepOnExit();\nDL_TimerG_startCounter(TIMER_0_INST);','外设零事件的通知开关在SYSCFG已配置；CPU还要允许TIMG0中断。startCounter之后硬件自己每8μs减1，CPU不用每拍执行减法。',labels,0,1,'CPU使能IRQ并启动','开始');
  if(sys)add('初始化时设置SleepOnExit策略',sig(1,0,0),'DL_SYSCTL_enableSleepOnExit();','SYSCFG内已启动SysTick；这里设置异常返回后继续睡眠的规则，不添加外设NVIC_EnableIRQ或第二次启动。',labels,0,0,'CPU配置睡眠策略','策略');
  add('CPU等待；计数硬件仍继续',sig(1,0,0),'__WFI();','WFI的意思是等待中断，暂停普通代码执行。本课的睡眠策略允许这个计数资源继续工作；等待并不等于清零LOAD，也不保证其他低功耗策略下同样运行。',labels,1,1,sys?'内核SysTick':'TIMG0硬件','递减');
  add('经过计数时钟，还没有到零',sig(1,0,0),'/* 计数硬件递减；这里没有逐拍执行的C语句 */','时间先在硬件里累积，到零前不必反复进入ISR。图中按事件抽样，并未画出实际的1600万拍或62500拍。',labels,1,1,'计数硬件','等待');
  add('到零：产生通知，同时继续周期计数',sig(1,1,0),sys?'/* SysTick数到0，置COUNTFLAG并请求SysTick异常；随后按LOAD重装 */':'/* TIMG0 ZERO事件置标志，按IMASK向NVIC请求中断；周期模式会继续重装 */','先由硬件检测到零，再由CPU响应。即使CPU稍晚进入中断，零事件也已经发生；中断到达时间不能当作完全没有延迟的计时边沿。',labels,1,2,sys?'SysTick内核硬件':'TIMG0事件逻辑','到零','notification');
  add('CPU进入本课中断，再翻转灯',sig(1,0,1),sys?'void SysTick_Handler(void) {\n DL_GPIO_togglePins(GPIO_LEDS_PORT,GPIO_LEDS_USER_LED_1_PIN|GPIO_LEDS_USER_TEST_PIN);\n}':'switch(DL_TimerG_getPendingInterrupt(TIMER_0_INST)) {\n case DL_TIMER_IIDX_ZERO:\n  DL_GPIO_togglePins(GPIO_LEDS_PORT,GPIO_LEDS_USER_LED_1_PIN|GPIO_LEDS_USER_TEST_PIN);\n  break;\n}','这时才执行C代码改变PA0锁存；PA0是开漏条件，置高表示释放，由板上电路建立高电平。每500ms翻一次，所以同一电平重复的完整方波周期约1s。'+(sys?'SysTick异常入口不读取TIMG0的IIDX。':'读取TIMG0的IIDX确认并清除本次最高优先事件。'),labels,2,3,'CPU执行ISR','翻转','signal');
  add('中断返回后继续等下一次',sig(1,0,0),'/* 异常返回：CPU根据初始化时已设置的SleepOnExit策略继续睡眠；无再次配置调用 */','本课启用退出中断后继续睡眠，普通主循环不会每次都忙着执行。硬件仍周期计数，下一次零事件再唤醒CPU；这不是主循环里delay_ms(500)。',labels,3,1,'CPU / 计数硬件','下一周期');
  const repeated=events.slice(events.findIndex(e=>e.label==='经过计数时钟，还没有到零'));for(let cycle=2;cycle<=3;cycle++)for(const e of repeated)events.push({...e,label:e.label+' / 第'+cycle+'次中断'});
  return events;
 }
 if(m.family==='power'){
  const labels=['SYSCTL策略 / 时钟','TIMG0使用MFCLK','TIMG8使用BUSCLK','CPU等待与处理中断'];
  const sig=(stop,cpu)=>({STOP0策略:stop,CPU执行代码:cpu,MFCLK仍驱动TIMG0:1});
  add('配置两条独立的时钟路径',sig(0,1),'DL_TimerG_startCounter(TIMER_0_INST);\nDL_TimerG_startCounter(TIMER_1_INST);','TIMER_0是TIMG0：MFCLK 4MHz/256，LOAD=7812，约500ms。TIMER_1是TIMG8：BUSCLK/256，LOAD=31249，SLEEP0时约250ms。不能把一个计数值搬给另一个定时器。',labels,0,1,'CPU启动两定时器','独立计时');
  add('SLEEP0等待：CPU休息，外设继续',sig(0,0),'while(false==gTogglePolicy) __WFE();','WFE等待事件，不是CPU一直跑空循环。TIMG0每约500ms通知一次，TIMG8每约250ms通知一次；中断到来时CPU短暂起来执行各自ISR。',labels,1,3,'定时器事件唤醒CPU','等待','notification');
  add('TIMG0数到10次，才请求切换策略',sig(0,1),'if(count==1){gTogglePolicy=true;count=10;}else{count--;}','TIMG0的ISR每500ms减少一次软件count；10次约5s后设置gTogglePolicy。不是每播放一帧就真的过去5s，也不是每次中断都切换低功耗模式。',labels,1,3,'CPU / TIMG0 ISR','约5s');
  add('主循环选择STOP0，此刻仍在执行代码',sig(1,1),'gTogglePolicy=false;\nDL_SYSCTL_setPowerPolicySTOP0();','这句选择下一次等待时采用STOP0策略；调用函数不等于CPU已睡下。随后再执行WFE，才进入该策略规定的等待状态。',labels,3,0,'CPU写低功耗策略','STOP0');
  add('STOP0等待：两定时器节奏不同',sig(1,0),'while(false==gTogglePolicy) __WFE();','本例STOP0中TIMG0按MFCLK仍约500ms，TIMG8所用BUSCLK降到约4MHz，因此同样的LOAD变为约2s。CPU也会被事件唤醒；不是所有时钟和外设一齐关闭。',labels,0,2,'时钟策略 / 定时器硬件','500ms / 2s');
  add('TIMG0又累积10次，CPU改回SLEEP0策略',sig(0,1),'gTogglePolicy=false;\nDL_SYSCTL_setPowerPolicyRUN0SLEEP0();','TIMG0提供相对稳定的约5s策略切换节奏。恢复策略后再WFE，TIMG8又约250ms。实际电流需要按官方测量接法实测，本动画不推算省电百分比。',labels,3,0,'CPU恢复策略','RUN0/SLEEP0');
  return events;
 }


 if(m.family==='adc'){
  const timed=c.id==='a03',internal=c.id==='a02',labels=['PA25 / ADC通道2','ADC0采样与转换','ADCMEM0..3','CPU变量与调试'];
  const push=(label,code,detail,slot,phase,steps=0,from=1,to=1,kind='control',actor='ADC0硬件')=>{
   add(label,{ADC转换中:phase==='sample'||phase==='sar'?1:0,结果已保存:['store','notify','read','inspect','rearm'].includes(phase)?1:0,CPU读取结果:phase==='read'?1:0},code,detail,labels,from,to,actor,phase==='sar'?'试b'+(12-steps):phase==='store'?'MEM'+slot:phase==='read'?'读MEM'+slot:label.slice(0,3),kind);
   events.at(-1).adc={slot,phase,steps};
  };
  if(internal)push('先等内部2.5V参考稳定','while(DL_VREF_CTL1_READY_NOTRDY==DL_VREF_getStatus(VREF));','参考电压是ADC换算用的尺子。本课内部参考配置为2.5V，未就绪前不启动采样。滑块50%表示Vin是参考的一半；它不代表把输入电压自动接成了1.25V。',0,'reference',0,3,1,'control','CPU检查VREF');
  if(timed){
   push('先启动一次性定时器，不是CPU立即触发ADC','DL_TimerG_startCounter(TIMER_0_INST);','TIMG0使用32768Hz的LFCLK、9分频、LOAD=4095，约1.125s到零。本课ONE_SHOT只产生这一轮序列；网页重复播放只是复习，不代表固件不断采样。',0,'trigger',0,3,1,'control','CPU启动TIMG0');
   push('TIMG0到零，经事件通道1通知ADC','/* TIMG0发布ZERO事件，ADC0订阅通道1；无需先执行Timer ISR */','事件通道像芯片内部连线：TIMG0发布1号通道事件，ADC0收到就开始。数据还没有被转换，传过去的是“开始工作”的通知，不是模拟电压或计数值。',0,'trigger',0,1,1,'notification','TIMG0 / 事件通道');
  }else push('CPU发软件触发，才开始本次转换','DL_ADC12_startConversion(ADC12_0_INST);','SYSCFG已配置并允许转换；这句只请求开始。结果还没出来，主循环会等gCheckADC；WFE醒来仍需再检查完成标志。',0,'trigger',0,3,1,'control','CPU启动ADC');
  for(let slot=0;slot<(timed?4:1);slot++){
   const sampling=timed?(slot%2?'SCOMP1=50':'SCOMP0=100'):'SCOMP0=500';
   push('MEM'+slot+'这次先采样：'+sampling,'/* ADC0通道2采样，暂时保持这一刻的输入电压 */','实物输入PA25对应ADC0通道2。'+(timed?'4个序列槽都选择同一个通道2，采样时间配置100、50交替；每个槽重新采样并转换，不是把同一个数字复制4份。':'采样不是瞬间无限精确；电源、参考、输入源阻抗和采样时间都会影响结果。')+'为便于比较，动画假设本轮输入保持不变。',slot,'sample',0,0,1,'signal');
   for(let bit=11;bit>=0;bit--)push('内部试探b'+bit+'：'+(12-bit)+' / 12','/* 仅解释SAR硬件的伪代码，CPU不执行这段 */\ntrial=code|(1U<<bit);\nif(Vin>=trial*Vref/4096) code=trial;','SAR是逐次逼近：先试最高位，判断够不够，再试下一位。参考相当于刻度尺。12次判断说明12位结果如何形成，不表示总共只需12个硬件时钟，也没有软件可逐拍读出的中间结果寄存器。',slot,'sar',12-bit,1,1,'derived');
   push('本次转换结束，硬件保存到MEM'+slot,'/* ADC硬件把本次通道2转换结果存入ADCMEM'+slot+' */','这是第'+(slot+1)+'次真实独立的采样结果。ADCMEM'+slot+'是结果存放位置，通道号2是模拟输入选择，二者不能混同。'+(timed&&slot<3?'AUTO_NEXT使硬件继续下一槽，CPU尚未读数组。':''),slot,'store',12,1,2,'data');
  }
  push('完整结果就绪，ISR只设置共享标志',timed?'case DL_ADC12_IIDX_MEM3_RESULT_LOADED:\n gCheckADC=true;':'case DL_ADC12_IIDX_MEM0_RESULT_LOADED:\n gCheckADC=true;','ADC硬件先写结果，再按本课启用的完成事件请求中断。CPU读IIDX确认来源并让gCheckADC为true；这个布尔量不是ADC测得的数字。',timed?3:0,'notify',12,2,3,'notification','CPU / ADC0中断');
  for(let slot=0;slot<(timed?4:1);slot++)push('主循环读取MEM'+slot+'到对应C变量',timed?'gADCResult['+slot+']=DL_ADC12_getMemResult(ADC12_0_INST,DL_ADC12_MEM_IDX_'+slot+');':(internal?'adcResult':'gAdcResult')+'=DL_ADC12_getMemResult(ADC12_0_INST,DL_ADC12_MEM_IDX_0);','此刻才发生CPU读数据。结果寄存器是芯片存放转换值的位置，gADCResult等是程序变量；读MEM'+slot+'不会同时从别的输入采样。',slot,'read',12,2,3,'data','CPU主循环');
  if(timed)push('在断点查看4个结果；本工程没有自动再启动','__BKPT(0);','检查gADCResult[0..3]，同时核对PA25输入和VDDA参考。本课定时器一次性触发、ADC不重复；断点后是等待循环。动画循环只帮助重看。',3,'inspect',12,3,3,'control','CPU / 调试器');
  else push('比较结果，再重新允许下一轮转换','if('+(internal?'adcResult':'gAdcResult')+'>0x7ff){ /* LED低有效 */ }\ngCheckADC=false;\nDL_ADC12_enableConversions(ADC12_0_INST);','结果大于半量程时改变本课LED状态，随后清软件完成标志并重新允许转换，下一次主循环再发软件触发。内部参考课换的是尺子，不会改变同一个外接Vin本身。',0,'rearm',12,3,1,'control','CPU主循环');
  return events;
 }

 if(c.id==='g04'){
  const labels=['CPU配置PWM','TIMG0计数 / 比较','CCP0 / CCP1输出','PA12 / PA13实测'],sig=(running,a,b)=>({TIMG0运行:running,PA12_CCP0:a,PA13_CCP1:b});
  const push=(label,code,detail,count,started,from,to,kind='control')=>{add(label,sig(started?1:0,started&&count>500?1:0,started&&count>1000?1:0),code,detail,labels,from,to,started?'TIMG0硬件':'CPU配置',started?String(count):'配置',kind);events.at(-1).pwm={count,started};};
  push('先算每个计数拍是8μs','/* BUSCLK32MHz / (255+1) = 125kHz，divideRatio=1 */','TIMG0每8μs减1。period=2000，所以一周期16ms、62.5Hz；不是把2000当2000Hz。这里和小车20kHz是两份真实配置。',1999,false,0,1);
  push('同一计数器，两路不同的比较值','DL_TimerG_setCaptureCompareValue(PWM_0_INST,500,DL_TIMER_CC_0_INDEX);\nDL_TimerG_setCaptureCompareValue(PWM_0_INST,1000,DL_TIMER_CC_1_INDEX);','官方edge-align初始化LOAD=1999，装载事件置输出高，向下比较事件置输出低。CCP0高电平约75%，CCP1约50%；两路不是轮流各跑一个定时器。',1999,false,0,1,'data');
  push('比较值更新规则是IMMEDIATE','DL_TimerG_setCaptCompUpdateMethod(PWM_0_INST,DL_TIMER_CC_UPDATE_METHOD_IMMEDIATE,DL_TIMERG_CAPTURE_COMPARE_0_INDEX);','本工程停止计数时先写好比较值，更新方式为立即生效。它不同于小车ZERO_EVT的边界更新；运行中改比较值可能改变当周期边沿，不能保证总等到下周期。',1999,false,0,1);
  push('开复用和输出通道，再启动计数','DL_TimerG_startCounter(PWM_0_INST);','SYSCFG先配置PA12/PA13的TIMG0 CCP复用、输出方向与初始低。startCounter后，装载事件把输出置高；此后由硬件计数和比较，主循环WFI，不逐位产生PWM。',1999,true,1,2,'signal');
  for(const count of [1500,1000,999,500,499,0])push('向下数到'+count+'，两路独立比较','/* TIMG0：LOAD事件置高；向下匹配各自CC值时置低 */','CCP1在比较1000处变低，CCP0在500处变低；CPU不需在每次边沿进ISR。图中抽样了关键计数，下面波形为连续周期，教学步骤不等宽代表真实时间。',count,true,1,3,'signal');
  push('下一装载事件，两路重新置高','/* 周期模式重装LOAD=1999，硬件再次置CCP0/CCP1高 */','输出重新开始一周期，两路频率相同而高电平时长不同。实际用示波器分别测PA12和PA13，再检查模式、分频、比较值和连线。',1999,true,1,3,'signal');
  return events;
 }
 if(m.family==='capture'){
  const labels=['输入信号边沿','捕获时保存计数','捕获寄存器CC0/CC1','CPU稍后读取'],flags=(edge,captured,irq)=>({输入高:edge,已保存边沿计数:captured,CPU处理中断:irq});
  add('先让捕获计数器运行',flags(0,0,0),'DL_TimerG_startCounter(CAPTURE_0_INST);\nDL_TimerG_startCounter(PWM_0_INST);','本课TIMG7从PB15输出125Hz、50%示例PWM，跳线接PA12/TIMG0捕获输入。两侧计数时钟都为125kHz，每拍8μs；TIMG0向下计数，实际LOAD为65535。为看清顺序，下面用同一组示例计数：65535、65035、64535；它们不是板上实测值。',labels,0,0,'CPU启动TIMG0','开始');
  add('第一个上升沿：硬件立即记下计数',flags(1,1,0),'/* 硬件上升沿把计数保存到CC1；CPU还未进入ISR */','先发生边沿，再保存计数，CPU可以晚一点才响应。捕获寄存器保存的是边沿发生时的值，不是CPU到场时的值。',labels,0,2,'TIMG0捕获硬件','CC1', 'data');
  add('第一次中断只同步，再按勘误手动重装',flags(1,1,1),'gSynced = true;\nDL_TimerG_setTimerCount(CAPTURE_0_INST, gLoadValue);','本课第一次上升沿不计算完整周期。CPU把计数器重新装成65535，这是TIMER_ERR_01勘误处理；重装发生在中断中，与边沿时刻分开。',labels,3,1,'CPU / 捕获中断','重装');
  add('下降沿：硬件把示例65035保存到CC0',flags(0,1,0),'/* 下降沿：CC0保存计数，本课不为此边沿单独执行ISR */','输入从高变低。硬件自己保存高电平结束时的计数，CPU不用赶在这一瞬间执行。',labels,0,2,'TIMG0捕获硬件','CC0', 'data');
  add('下一上升沿：CC1保存示例64535',flags(1,1,0),'/* 下一上升沿：CC1更新为本次边沿计数，并请求中断 */','第二个上升沿到来，CC1保存新的计数。即使CPU响应稍晚，这个已保存的值仍代表边沿时刻。',labels,0,2,'TIMG0捕获硬件','CC1', 'data');
  add('CPU读取已经保存的值',flags(1,1,1),'gCaptureCnt = DL_TimerG_getCaptureCompareValue(CAPTURE_0_INST, DL_TIMER_CC_1_INDEX);\ngCheckCaptures = true;\nDL_TimerG_setTimerCount(CAPTURE_0_INST, gLoadValue);','这一步才把CC1的值读进软件变量gCaptureCnt；随后手动重装计数器。不要把“读变量”画成又捕获了一次边沿。',labels,2,3,'CPU / 捕获中断','64535', 'data');
  add('主循环算周期和高电平占比',flags(1,1,0),'pwmPeriod = gLoadValue - gCaptureCnt;\npwmDuty = ((gLoadValue - DL_TimerG_getCaptureCompareValue(CAPTURE_0_INST, DL_TIMER_CC_0_INDEX)) * 100) / pwmPeriod;','本示例周期=65535−64535=1000拍，高电平=65535−65035=500拍，所以占空比50%；每拍8μs，对应周期8ms、高电平4ms。本课使用向下计数公式；真实精度还受手动重装和勘误条件影响。',labels,3,3,'CPU主循环计算','50%', 'derived');
  return events;
 }
 if(m.family==='wwdt'){
  const feed=legacyNumber('model-feed',c.id==='w01'?50:c.id==='w02'?700:300,0,700),labels=['看门狗独立计时','当前允许服务吗','CPU写服务口令','重启计数或复位'];
  const flags=(open,service,restart,reset)=>({窗口允许服务:open,CPU写服务值:service,计数重新开始:restart,整个MCU复位:reset});
  add('从0开始独立计时',flags(0,0,0,0),'/* WWDT按本课LFCLK配置独立计时 */','看门狗相当于按时检查程序是否还活着的计时器。CPU进入等待，并不让它自动停止。',labels,0,1,'WWDT硬件','0ms');
  if(feed<125){
   add('还在禁止服务的前125ms',flags(0,0,0,0),'/* 闭窗：此时不能写服务口令 */',`你选择约${feed}ms，仍处在前25%的闭窗。太早“报平安”也说明执行时序异常。`,labels,0,1,'WWDT窗口判断',feed+'ms');
   add('CPU过早写服务口令',flags(0,1,0,0),'WWDT0_INST->WWDTCNTRST = 0x000000A7U;','程序确实写了服务口令，但时间不对。写入动作与被硬件接受是两回事。',labels,2,1,'CPU / 定时器中断','0xA7');
   add('违反窗口条件，整个MCU复位',flags(0,0,0,1),'/* WWDT窗口违规导致复位；启动后检查复位原因 */','这次不是仅把看门狗计数清零，而是重新启动整个芯片。随后要用复位原因和板端现象确认，动画不代替实测。',labels,1,3,'WWDT复位逻辑','复位');
  }else if(feed>=500){
   add('125ms以后进入允许服务的窗口',flags(1,0,0,0),'/* 开窗：程序应在超时前完成合法服务 */','窗口已打开，程序应在约500ms超时之前报平安。',labels,0,1,'WWDT硬件','开窗');
   add('约500ms仍未服务，先发生超时复位',flags(0,0,0,1),'/* 到达超时条件：先触发MCU复位 */',`你选择约${feed}ms，但程序还没等到这个时刻，芯片就已超时复位。不能画成700ms时CPU仍成功写入0xA7。`,labels,0,3,'WWDT复位逻辑','超时');
   add('原定的迟到服务不会在原程序中执行',flags(0,0,0,1),'/* 原先的迟到服务分支未执行；CPU已从复位入口重新开始 */','先复位的是整个MCU，原来的等待状态已经消失。排查时看复位原因，不把重新开始运行误当成服务成功。',labels,3,3,'复位后的CPU','重新启动');
  }else if(feed===125){
   add('正好卡在窗口边界，需要核对真实计数条件',flags(0,0,0,0),'/* 边界附近按WWDT计数门限与时钟误差核对，不能据教学图验收 */','不要把服务安排在窗口刚打开的边界。实际时钟有误差，先移到窗口中间并测量验证；本图不替这次边界操作判定成功。',labels,1,1,'边界待核对','125ms');
  }else{
   add('125ms后窗口打开',flags(1,0,0,0),'/* 开窗：允许服务，但不能拖到超时 */','现在允许程序报平安。时间选在窗口中间，比贴着边界更容易留出余量。',labels,0,1,'WWDT硬件','开窗');
   add('CPU在允许窗口写服务口令',flags(1,1,0,0),'WWDT0_INST->WWDTCNTRST = 0x000000A7U;',`约${feed}ms写入32位口令0xA7。这个特殊写入口只表示“请求重新计时”，不是存放普通传输数据的寄存器。`,labels,2,1,'CPU / 定时器中断','服务');
   add('硬件接受服务，只重新开始看门狗计数',flags(0,0,1,0),'/* WWDT计数重新开始；不是MCU复位 */','程序继续正常运行，整个芯片没有重启。接下来又从闭窗开始，下一次服务也要遵守窗口。',labels,1,3,'WWDT硬件','继续运行');
  }
  return events;
 }
 if(m.family==='gpio'){
  const labels=['CPU发出配置','输出锁存DOUT','引脚用途PINCM / DOE','实际PB22与蓝灯'];
  if(m.lesson==='f07'){
   add('本课按官方RGB初始化顺序看PB22',{端口可访问:1,初值已写入:0,输出已使能:0},'SYSCFG_DL_init();','这张图只放大板载蓝灯PB22这一条通路；红灯和绿灯的引脚要按上方表核对。官方RGB工程与手写GPIO课都先把蓝灯初值设低，此时灯灭。',labels,0,0,'CPU初始化','准备');
   add('先把PB22选择为数字输出功能',{端口可访问:1,初值已写入:0,输出已使能:0},'DL_GPIO_initDigitalOutput(GPIO_LEDS_LED_BLUE_IOMUX);','按本课生成的配置，先选择引脚功能，再预装输出初值。PINCM是用途选择，不是另一个接收灯数据的寄存器。',labels,0,2,'CPU配置引脚用途','GPIO');
   add('官方RGB工程预装低电平初值',{端口可访问:1,初值已写入:1,输出已使能:0},'DL_GPIO_clearPins(GPIO_LEDS_PORT, GPIO_LEDS_LED_BLUE_PIN | GPIO_LEDS_LED_RGB_RED_PIN | GPIO_LEDS_LED_RGB_GREEN_PIN | GPIO_LEDS_TEST_OUTPUT_PIN);','本课把三个RGB及PB16测试脚输出锁存位清低。是否通过DOUTCLR还是勘误兼容的DOUTTGL实现，要继续查看附带DriverLib；不要把函数名当成另一个数据目的地。',labels,0,1,'CPU / DriverLib设置锁存','低','data');
   add('打开输出，PB22低电平使蓝灯灭',{端口可访问:1,初值已写入:1,输出已使能:1},'DL_GPIO_enableOutput(GPIO_LEDS_PORT, GPIO_LEDS_LED_BLUE_PIN | GPIO_LEDS_LED_RGB_RED_PIN | GPIO_LEDS_LED_RGB_GREEN_PIN | GPIO_LEDS_TEST_OUTPUT_PIN);','输出驱动现在生效。板载RGB三色灯共阴极接GND，PB22低电平时蓝灯灭；PA0独立红灯的接法不同。',labels,2,3,'GPIO输出驱动','低','signal');
   events.at(-1).gpio={pb22:0,ledOn:false};
   add('main先清LED2，再置高LED1、LED3和测试脚',{端口可访问:1,初值已写入:1,输出已使能:1},'DL_GPIO_clearPins(GPIO_LEDS_PORT, GPIO_LEDS_LED_RGB_RED_PIN);\nDL_GPIO_setPins(GPIO_LEDS_PORT, GPIO_LEDS_LED_BLUE_PIN | GPIO_LEDS_LED_RGB_GREEN_PIN | GPIO_LEDS_TEST_OUTPUT_PIN);','初始化后main把PB22置高，蓝灯亮；PB26红灯保持低而灭，PB27绿灯置高而亮。PB16测试脚也会被实际驱动。',labels,0,1,'CPU执行main初始输出','高','signal');events.at(-1).gpio={pb22:1,ledOn:true};
   const toggle='DL_GPIO_togglePins(GPIO_LEDS_PORT, GPIO_LEDS_LED_BLUE_PIN | GPIO_LEDS_LED_RGB_RED_PIN | GPIO_LEDS_LED_RGB_GREEN_PIN | GPIO_LEDS_TEST_OUTPUT_PIN);';
   for(let flip=0;flip<2;flip++){
    add('先延时约500ms，PB22保持'+(flip?'低':'高'),{端口可访问:1,初值已写入:1,输出已使能:1},'delay_cycles(DELAY);','DELAY=16000000，按32MHz约500ms；这是相邻翻转间隔，完整亮灭周期约1s。',labels,0,0,'CPU等待','500ms');events.at(-1).gpio={pb22:flip?0:1,ledOn:!flip};
    add((flip?'第二次toggle：低→高，蓝灯亮':'第一次toggle：高→低，蓝灯灭'),{端口可访问:1,初值已写入:1,输出已使能:1},toggle,'toggle根据原值翻转；回退直接恢复事件状态，不再执行一次有副作用的toggle。',labels,1,3,'CPU / GPIO输出',flip?'高':'低','signal');events.at(-1).gpio={pb22:flip?1:0,ledOn:!!flip};
   }
   return events;
  }
  add('先把PB22写成只选择一位的掩码',{端口可访问:0,初值已写入:0,输出已使能:0},'#define BIT(n) (UINT32_C(1) << (n))\n/* BIT(22) = 0x00400000 */','32位数字从第0位开始编号，把1左移22位，只留下第22位为1。这个数是在选择PB22，不是在宣告PB22已经输出高；后面还要区分DOUT值、引脚用途与DOE开关。',labels,0,0,'CPU计算位掩码','0x00400000','derived');
  add('先让端口可以访问',{端口可访问:1,初值已写入:0,输出已使能:0},'/* board_init(); 端口复位、供电及等待 */','先给GPIO端口打开访问条件。下面把PB22输出过程拆开看，其他RGB通道要按本课完整配置分别核对。',labels,0,0,'CPU初始化','准备');
  add('暂时关闭输出驱动',{端口可访问:1,初值已写入:0,输出已使能:0},'GPIOB->DOECLR31_0 = BIT(22);','DOE是“允许引脚主动输出”的开关。先关掉，配置途中PB22就不会被本程序强行拉高或拉低；实际电平仍可能受外部电路影响。',labels,0,2,'CPU关输出开关','高阻');
  add('先把以后要输出的初值设为低',{端口可访问:1,初值已写入:1,输出已使能:0},'gpio_write(port, pin, high); /* 本次high为false */\n/* 内部读取DOUT，再仅翻转和目标值不同的位 */\nport->DOUTTGL31_0 = high ? ((~current) & pin) : (current & pin);','DOUT保存希望输出的电平。这里先写成低，但输出开关还没打开。本课公共代码实际采用读取DOUT后写DOUTTGL的勘误兼容路线，不能给它替换成没有实际执行的DOUTCLR语句。',labels,0,1,'CPU写输出锁存','低', 'data');
  add('选择这根脚由GPIO使用',{端口可访问:1,初值已写入:1,输出已使能:0},'/* gpio_output中配置IOMUX_PINCM50，选择PB22的GPIO功能 */','PINCM负责选引脚用途。它选择“谁来用这根脚”，并不是接收PB22输出数据的另一个仓库。',labels,0,2,'CPU选择引脚用途','GPIO');
  add('打开输出驱动，PB22先保持低，蓝灯灭',{端口可访问:1,初值已写入:1,输出已使能:1},'GPIOB->DOESET31_0 = LED_BLUE_PIN;','现在锁存的低电平通过输出电路作用到PB22。板载RGB蓝灯高电平才亮，因此此时灯灭。',labels,2,3,'GPIO输出电路','低', 'signal');events.at(-1).gpio={pb22:0,ledOn:false};
  add('CPU改为输出高，蓝灯亮',{端口可访问:1,初值已写入:1,输出已使能:1},'gpio_write(LED_BLUE_PORT, LED_BLUE_PIN, true);','代码把输出锁存改为高；PB22向板载RGB蓝灯供电流，蓝灯亮。这是电平变化，不是把一个字节送进LED。',labels,1,3,'CPU写锁存 / GPIO驱动','高', 'signal');events.at(-1).gpio={pb22:1,ledOn:true};
  add('CPU改为输出低，蓝灯灭',{端口可访问:1,初值已写入:1,输出已使能:1},'gpio_write(LED_BLUE_PORT, LED_BLUE_PIN, false);','输出锁存变低，PB22也随之变低，蓝灯灭。PA0/PA1有开漏条件，不能照搬PB22的推挽结论。',labels,1,3,'CPU写锁存 / GPIO驱动','低', 'signal');events.at(-1).gpio={pb22:0,ledOn:false};
  return events;
 }
 return null;
}
/* pi_update is traced in firmware order. Plant response is explicitly hypothetical. */
function piTrace(previous,integral,target,measured,kp,ki,useIntegral){
 const f=Math.fround;target=f(target);measured=f(measured);kp=f(kp);ki=f(ki);integral=f(integral);
 if(target<=0)return {target,measured,error:0,proposed:0,raw:0,integral:0,clipped:0,output:0,previous:0,reset:true};
 const error=f(target-measured),proposed=useIntegral?f(integral+f(f(ki*f(.01))*error)):0,raw=f(f(kp*error)+proposed);
 let next=useIntegral?integral:0;if(!((raw>300&&error>0)||(raw<0&&error<0)))next=proposed;next=Math.max(0,Math.min(300,next));
 const clipped=Math.trunc(Math.max(0,Math.min(300,f(f(kp*error)+next)))),output=Math.max(previous-10,Math.min(previous+10,clipped));
 return {target,measured,error,proposed,raw,integral:next,clipped,output,previous:output,reset:false};
}
function piEvents(c,m){
 const single=c.id==='car13',kp=legacyNumber('model-kp',30,0,100),ki=single?0:legacyNumber('model-ki',5,0,50),target=legacyNumber('model-target',10,-10,20);
 if(!m.piPlan){m.cycles??=0;m.piPlan={before:[m.left,m.right],load:legacyNumber('model-load',2,0,8),traces:[0,1].map(i=>piTrace(m.output[i],m.integral[i],i===1&&single?0:target,Math.round(i?m.right:m.left),kp,ki,!single)),kp,ki,target};}
 const plan=m.piPlan,t=plan.traces,labels=['编码器 / 计数快照','CPU / 计算与限幅','motor_set驱动封装','TIMG0比较与引脚','假想电机响应','下一周期AB反馈'],out=[];
 const values=key=>t.slice(0,single?1:2).map((x,i)=>(i?'右':'左')+'='+Number(x[key]).toFixed(3)).join('，');
 const add=(label,code,detail,from,to,kind='derived')=>out.push({label,code,detail,signals:{CPU计算:from===1||to===1?1:0,PWM命令已生成:out.length>=7?1:0,新反馈已产生:out.length===12?1:0},flow:{labels,from,to,actor:out.length<10?'CPU / 10ms控制任务':out.length===10?'TIMG0硬件':out.length===11?'假想电机与负载':'假想编码器反馈',data:kind==='data'?'计数快照':kind==='signal'?'电平/运动':'计算',kind,why:detail},pi:{phase:out.length,cycle:m.cycles,traces:t}});
 add('本周期先采计数快照','EncoderSnapshot sample=encoder_snapshot();','当前周期='+m.cycles+'，10ms只代表整轮控制间隔；下面多个CPU动作不各占10ms。测量快照本周期固定，下一反馈不会倒改它。',0,1,'data');
 add('求本10ms增量delta','delta[i]=(int32_t)(sample.raw[i]-last.raw[i]);\nlast.raw[i]=sample.raw[i];','本次测量 '+values('measured')+' 计数/10ms。曲线是平均趋势，参与算法的示例计数取整。',1,1);
 add('目标先统一成计数/10ms','float step_mm=TARGET_SPEED_MM_S*CONTROL_PERIOD_S;\n/* 每轮target=step_mm*cpr/circumference */','固件按20mm/s×0.01s，再用各轮CPR和轮径换算。本页示例目标='+plan.target+'，不是实物标定；默认标定0仍禁止运行。',1,1);
 add('CPU求误差；目标≤0先归零返回','if(target<=0){s->integral=0;s->previous=0;return 0;}\nfloat error=target-measured;','误差 '+values('error')+'；目标≤0走提前返回分支，不继续积分。'+(single?'单轮P右轮不驱动，I恒为0。':'左右PI状态独立。'),1,1);
 add('算P与候选积分','float proposed=integral?s->integral+KI*CONTROL_PERIOD_S*error:0;\nfloat raw=KP*error+proposed;','动画Kp='+plan.kp+'、Ki='+plan.ki+'；候选I '+values('proposed')+'；限幅前raw '+values('raw')+'。这是计算新值，不是复制原始计数。',1,1);
 add('条件抗饱和，再限制积分','if(!((raw>PWM_LIMIT&&error>0)||(raw<0&&error<0)))s->integral=proposed;\ns->integral=clip(s->integral,0,PWM_LIMIT);','输出已经顶住且误差还朝同方向时不接受候选积分；本周期实际I '+values('integral')+'。',1,1);
 add('重新算输出，并限到0～300','int16_t output=(int16_t)clip(KP*error+s->integral,0,PWM_LIMIT);','用实际I重新计算，截断成整数；变化限制前 '+values('clipped')+' 千分比。300代表30%。',1,1);
 add('每周期变化限±10，再保存previous','if(output>s->previous+PWM_SLEW)output=s->previous+PWM_SLEW;\nif(output<s->previous-PWM_SLEW)output=s->previous-PWM_SLEW;\ns->previous=output;return output;','最终输出 '+values('output')+' 千分比。P、Kp=30、目标10、测量0、previous=0时，先300，首周期只输出10。目标≤0时按源码直接归0。',1,1);
 add('把算好的命令交给motor_set','output[i]=pi_update(&pi[i],target[i],(float)delta[i],'+(!single)+');\nmotor_set(i,output[i]);','CPU产生新PWM命令后才交给驱动封装；car13仅左轮。动画不改变实物确认和固件参数。',1,2,'data');
 add('命令换成比较值','pwm_write(wheel,(uint16_t)(command>0?command:-command));','输出单位是千分比；20kHz周期1600拍，比较值按1600×(1000−命令)/1000换算，ZERO边界更新。',2,3,'control');
 add('定时器自主形成引脚波形','/* TIMG0计数与比较；方向/PWM准备好后motor_enable */','CPU不逐沿翻GPIO。已许可分支下PWM经驱动作用于电机；未知电压、线序和STBY条件仍待实物核对。',3,4,'signal');
 add('假想电机响应，更新平均计数趋势','/* 教学一阶模型；不是MG310辨识参数，也不是固件计算 */','反馈曲线只帮助观察控制关系，不表示实测转速。新运动发生在本周期命令之后。',4,5,'signal');
 add('反馈供下一周期使用','/* 新AB边沿 → 下一次10ms计数快照 */','这一轮结束，下一轮才采新的测量。按控制周期推进一次走完本轮；回退恢复同一份代码、积分、输出和曲线。',5,0,'signal');
 return out;
}
function advancePi(){
 const m=model,events=piEvents(currentLesson,m);m.index++;
 if(m.index>=events.length){m.cycles++;m.index=0;m.piPlan=null;piEvents(currentLesson,m);return;}
 const t=m.piPlan.traces;
 if(m.index===3)for(let i=0;i<2;i++)if(t[i].reset){m.integral[i]=0;m.output[i]=0;}
 if(m.index===5)m.integral=t.map(x=>x.integral);
 if(m.index===7)m.output=t.map(x=>x.output);
 if(m.index===11){for(let i=0;i<2;i++){const before=m.piPlan.before[i],value=m.lesson==='car13'&&i===1?0:Math.max(0,before+.1*(m.output[i]/15-before-(i?m.piPlan.load:0)));if(i)m.right=value;else m.left=value;}m.history.push([m.left,m.right]);if(m.history.length>70)m.history.shift();}
}
function buildLegacyEvents(){
 const c=currentLesson;
 if(['car13','car14'].includes(c.id))return piEvents(c,model);
 if(window.PeripheralScenes?.supports(currentLesson))return PeripheralScenes.events(currentLesson,practiceFor(currentLesson));
 const corrected=auditedLegacyEvents(currentLesson,model);if(corrected)return corrected;
 const m=model,events=[];const add=(label,signals,code,detail,flow=null)=>events.push({label,signals,code,detail,...(flow?{flow}: {})});
 if(m.family==='uart'){
  add('空闲高',{TX:1},'gpio_write(GPIOA, BIT(10), true);','UART没有单独时钟线，空闲线为高。');
  add('起始位',{TX:0},'gpio_write(GPIOA, BIT(10), false);\nbit_delay();','从高到低告诉接收方一帧开始。');
  for(let i=0;i<8;i++)add('D'+i+' / 第'+(i+1)+'个数据位',{TX:(m.byte>>i)&1},'bit = (value >> '+i+') & 1U;\n/* UART最低位先发 */','接收器在每个数据位中心采样，允许误差由收发时钟与帧长共同决定。');
  add('停止位',{TX:1},'gpio_write(GPIOA, BIT(10), true);','8N1一帧为1起始+8数据+1停止，共10个位。');
  add('恢复空闲',{TX:1},'/* 等待下一帧 */','9600bps理论每位约104.17μs；本图按格表示时间。');
 }else if(m.family==='spi'){
  const hardware=['c05','c06'].includes(m.lesson),labels=['CPU与SPI实现','PB6片选、PB9时钟、PB8发送','W25Q64模块','PB7接收与CPU变量'];
  const flow=(from,to,actor,data,kind='data')=>({labels,from,to,actor,data,kind});
  const sig=(cs,clock,mosi,miso)=>({CS:cs,SCLK:clock,MOSI:mosi,MISO:miso});
  const scope=hardware?'本课由SPI1硬件产生时钟和移位；PB6由CPU手动控制片选。':'本课由CPU逐位操作GPIO；时钟模式固定Mode0。';
  add('总线空闲，PB6片选为高',sig(1,0,0,null),'SPI_End();',scope+' W25Q64未被选中，DO/MISO可能不驱动，图中问号表示未知。',flow(0,1,'CPU准备片选','CS高','control'));
  events.at(-1).spi={phase:'idle',cs:1,sclk:0,mosi:null,miso:null};
  add('拉低PB6，开始读ID事务',sig(0,0,0,null),'SPI_Begin();','从这里到三个ID字节读完，PB6必须一直保持低；不能每发送一个字节就抬高。',flow(0,1,'CPU拉低片选','CS低','signal'));
  events.at(-1).spi={phase:'cs-low',cs:0,sclk:0,mosi:null,miso:null};
  const command=0x9f;
  for(let bit=7;bit>=0;bit--){
   const value=(command>>bit)&1;
   add('0x9F 命令 D'+bit+'：准备',sig(0,0,value,null),hardware?'/* SPI1硬件准备当前发送位 */':'/* SoftSPI_TransferByte：CPU设置MOSI */','MOSI先稳定为'+value+'。这里只展开读ID命令字节的波形，尚未读取ID。',flow(0,1,hardware?'SPI1发送逻辑':'CPU软件SPI','D'+bit,'signal'));
   events.at(-1).spi={phase:'prepare',byte:'cmd',bit,value,cs:0,sclk:0,mosi:value,miso:null,sample:false};
   add('0x9F 命令 D'+bit+'：采样沿',sig(0,1,value,null),hardware?'/* SPI1自动产生SCLK上升沿 */':'/* CPU拉高SCLK并采样PB7 */','Mode0在上升沿采样；命令阶段MISO的值不作为芯片ID。网页时序是教学示意，实际频率依本课代码与测量。',flow(1,2,hardware?'SPI1移位硬件':'CPU软件SPI','D'+bit,'signal'));
   events.at(-1).spi={phase:'sample',byte:'cmd',bit,value,cs:0,sclk:1,mosi:value,miso:null,sample:true,edge:'rise'};
   add('0x9F 命令 D'+bit+'：回到低电平',sig(0,0,value,null),hardware?'/* SPI1完成当前位 */':'/* CPU拉低SCLK */','这一位结束，片选仍为低，继续下一位。',flow(1,1,hardware?'SPI1时钟硬件':'CPU软件SPI','下一位','control'));
   events.at(-1).spi={phase:'low',byte:'cmd',bit,value,cs:0,sclk:0,mosi:value,miso:null,sample:false};
  }
  add('0x9F已送出，片选仍低',sig(0,0,1,null),'SPI_TransferByte(0x9FU);','W25Q64接收完命令后，主控还必须继续提供时钟，芯片才会依次输出三个ID字节。',flow(1,2,'W25Q64识别命令','0x9F','data'));
  events.at(-1).spi={phase:'cmd-done',cs:0,sclk:0};
  for(let index=0;index<3;index++){add('发送占位字节，接收ID第'+(index+1)+'字节',sig(0,0,0,null),'id['+index+']=SPI_TransferByte(0x00U);','主控发送0x00只是提供8个时钟；MISO上的具体值取决于实际芯片，不在动画里预填。整个过程PB6仍低。',flow(2,3,hardware?'SPI1与W25Q64移位':'CPU软件SPI与W25Q64','ID['+index+']','data'));events.at(-1).spi={phase:'read',index,cs:0,sclk:0,mosi:0,miso:null,unknown:true};}
  add('三个ID字节完成，释放片选',sig(1,0,0,null),'SPI_End();','这时才结束0x9F读ID事务。用实际串口日志或调试变量记录三个字节，不能把动画当作实测。',flow(3,0,'CPU拉高PB6','CS高','signal'));
  events.at(-1).spi={phase:'done',cs:1,sclk:0};
  if(m.lesson==='c06'){
   const later=[
    ['选定并核对测试扇区','/* 先核对测试地址及整个扇区的内容 */','擦除会清除整个扇区。确认地址不与其他数据或程序重叠，再执行后续命令。'],
    ['单独发写使能命令','W25Q64_WriteEnable();','写使能0x06是一笔独立片选事务，结束后才能开始擦除。'],
    ['单独发扇区擦除命令','W25Q64_EraseSector(test_address);','擦除命令带测试扇区地址；不是只清除准备写入的几个字节。'],
    ['等待忙位清零','W25Q64_WaitReady();','擦除期间轮询状态寄存器忙位，必须有超时处理。'],
    ['再次写使能并页编程','W25Q64_PageProgram(test_address, data, length);','页编程前再次写使能；写入不能越过本次页边界。'],
    ['再次等待并读回比较','W25Q64_Read(test_address, readback, length);','等待编程完成后逐字节比较，掉电重启后还要再读一次验证持久性。']
   ];
   for(const [label,code,detail] of later){add(label,sig(null,null,null,null),code,detail+' 这段仅在检查测试扇区后手动将ENABLE_FLASH_WRITE_DEMO改为1、重新编译下载时执行；默认固件只读。此步是独立事务或检查，未展开所有SCLK边沿。',flow(0,3,'CPU与W25Q64',label,'control'));events.at(-1).spi={phase:'later',cs:null,sclk:null};}
  }
 }else if(m.family==='i2c'){
  const hardware=['c03','c04'].includes(m.lesson),probe=m.lesson==='i01',burst=m.lesson==='c04';
  const labels=['MSPM0程序或I²C外设','PB2/SCL、PB3/SDA与3.3V上拉','GY-521 / MPU6050','CPU取得的结果'];
  const flow=(from,to,actor,data,kind='signal')=>({labels,from,to,actor,data,kind});
  const sig=(scl,sda,controller,target)=>({SCL:scl,SDA:sda,控制机拉低SDA:controller,目标机拉低SDA:target});
  const hidden=()=>sig(null,null,null,null);
  const method=hardware?'HardI2C_ReadRegs':'SoftI2C_ReadRegs';
  const actor=hardware?'I²C1硬件':'CPU软件I²C';
  add('总线空闲：SCL、SDA都应为高',sig(1,1,0,0),hardware?'/* I2C1检查总线空闲 */':'SoftI2C_Init();','本图固定展示GY-521的AD0为低、7位地址0x68。若AD0为高，实际地址改为0x69。高电平由上拉形成，不由GPIO推挽驱高。',flow(1,1,'MSPM0检查实际电平','两线高'));
  events.at(-1).i2c={kind:'idle'};
  const start=(repeated=false)=>{
   if(repeated){
    add('重复起始准备：SCL低时释放SDA',sig(0,1,0,0),hardware?'/* 硬件保持总线，准备重复起始 */':'/* 软件I²C在SCL低时释放SDA */','前一段没有STOP。先让SDA回高，再释放SCL。',flow(1,1,actor,'准备'));
    events.at(-1).i2c={kind:'rs-prepare'};
    add('重复起始准备：释放SCL并确认高',sig(1,1,0,0),hardware?'/* I2C1等待SCL实际回高 */':'/* 软件I²C读回SCL实际电平 */','开漏总线应确认实际上升；被拉住时要超时退出。',flow(1,1,actor,'SCL高'));
    events.at(-1).i2c={kind:'rs-prepare'};
   }
   add(repeated?'重复起始：SDA在SCL高时下降':'起始：SDA在SCL高时下降',sig(1,0,1,0),hardware?'/* hard_i2c.c 调用 DL_I2C_startControllerTransferAdvanced；此处只展开总线START。 */':'/* CPU拉低SDA产生START */','GY-521看到这一变化后准备接收地址；硬件课由I²C1产生边沿，CPU不逐位翻GPIO。',flow(1,2,actor,'START'));
   events.at(-1).i2c={kind:'start',repeated};
  };
  const send=(value,label,reading=false,ack=true)=>{
   for(let bit=7;bit>=0;bit--){
    const high=(value>>bit)&1,ctl=reading?0:1-high,target=reading?1-high:0;
    add(label+' D'+bit+'：准备',sig(0,high,ctl,target),hardware?'/* I2C1移位硬件准备当前位 */':reading?'/* 软件控制机释放SDA，GY-521准备当前位 */':high?'/* 软件控制机释放SDA */':'/* 软件控制机拉低SDA */','SCL低时改变或释放SDA；发送方是'+(reading?'GY-521':'MSPM0')+'。',flow(reading?2:1,1,reading?'GY-521':'MSPM0','D'+bit));
    events.at(-1).i2c={kind:'bit',byte:label,bit,reading,value};
    add(label+' D'+bit+'：采样',sig(1,high,ctl,target),hardware?'/* I2C1硬件在SCL高期间采样 */':'/* 软件I²C确认SCL高后读取SDA */','SCL高时读取这一位。0表示线路被拉低，1表示双方释放后由上拉形成高电平。',flow(1,reading?0:2,reading?actor:'GY-521','位'+high,'data'));
    events.at(-1).i2c={kind:'bit',byte:label,bit,reading,value};
   }
   const ctl=reading&&ack?1:0,target=!reading&&ack?1:0;
   add(label+(ack?'：第九拍ACK':'：第九拍NACK'),sig(1,ack?0:1,ctl,target),hardware?'/* I2C1处理第九拍应答 */':'/* 发送方释放SDA，接收方决定应答 */',reading?(ack?'控制机拉低SDA表示还要继续读。':'控制机释放SDA表示最后一个字节读完；这是正常结束。'):(ack?'GY-521拉低SDA表示收到本字节。':'GY-521没有应答；应检查供电、接线、AD0和地址，不继续当作读数成功。'),flow(reading?0:2,reading?2:0,reading?'MSPM0':'GY-521',ack?'ACK':'NACK','notification'));
   events.at(-1).i2c={kind:'ack',byte:label,ack,reading};
  };
  const stop=()=>{
   add('STOP准备：SCL低且SDA低',sig(0,0,1,0),hardware?'/* I2C1准备STOP */':'/* CPU在SCL低时拉低SDA */','停止之前先准备SDA低。',flow(1,1,actor,'准备'));
   events.at(-1).i2c={kind:'stop-prepare'};
   add('STOP：SCL高时释放SDA',sig(1,1,0,0),hardware?'/* I2C1产生STOP */':'/* CPU释放SCL、确认高后释放SDA */','SDA在SCL高期间由低变高才是停止。事务结束后仍要检查错误与收到的数据。',flow(1,0,actor,'STOP'));
   events.at(-1).i2c={kind:'stop'};
  };
  start();send(0xd0,'地址0x68写',false,m.ack);
  if(!m.ack){stop();return events;}
  if(probe){add('探测结束：已经看到地址ACK',hidden(),'SoftI2C_Probe(0x68U);','这一课只证明GY-521对地址应答；下课才读寄存器和六轴原始值。',flow(2,3,'CPU记录应答','ACK','data'));
  events.at(-1).i2c={kind:'probe'};stop();return events;}
  const register=burst?0x3b:0x75;
  send(register,'寄存器地址0x'+register.toString(16).toUpperCase());
  add('寄存器编号已送出',hidden(),method+'(0x68U, 0x'+register.toString(16).toUpperCase()+'U, buffer, '+(burst?'14':'1')+'U);','刚才发送的是内部寄存器编号，尚未从GY-521得到该寄存器的内容。',flow(0,2,actor,'寄存器编号','control'));
  events.at(-1).i2c={kind:'reg',reg:register};
  start(true);send(0xd1,'地址0x68读');
  if(burst){
   add('GY-521连续返回14字节',hidden(),'MPU6050_ReadRaw(&raw);','从0x3B起连续读14字节：加速度6字节、温度2字节、角速度6字节。具体位值取决于模块姿态，本图不预填假数据；前13字节由控制机ACK。',flow(2,3,'GY-521发送 / MSPM0接收','14字节','data'));
   events.at(-1).i2c={kind:'burst',bytes:14};
   add('第14字节后控制机发NACK',sig(1,1,0,0),'/* 读最后一字节后，控制机释放SDA产生NACK */','这是正常结束，不表示GY-521拒绝通信。六轴由相邻两个字节组成有符号16位数。',flow(0,2,actor,'NACK','notification'));
   events.at(-1).i2c={kind:'nack',afterBytes:14};
  }else{
   send(0x68,'WHO_AM_I典型值0x68',true,false);
   add('检查实读WHO_AM_I',hidden(),'MPU6050_ReadID(&id);','真正的MPU6050通常读回0x68；动画展示手册的典型值，是否读到要看实物。WHO_AM_I不随AD0改成0x69。',flow(2,3,'CPU保存真实读数','ID','data'));
   events.at(-1).i2c={kind:'whoami',value:0x68};
   if(!hardware){add('继续读取六轴原始量',hidden(),'MPU6050_ReadRaw(&raw);','软件I²C随后读取14字节原始数据，前13字节ACK，最后NACK；这里将其余字节折叠，实际值以实物为准。',flow(2,3,'CPU保存真实读数','原始量','data'));events.at(-1).i2c={kind:'raw',bytes:14};}
  }
  stop();

 }else if(m.family==='irq'){
  const labels=['PB21按键输入','GPIO事件与组通知','NVIC / CPU中断','PA0开漏输出与LED'],flow=(from,to,actor,data,kind='control')=>({labels,from,to,actor,data,kind});
  const sig=(pin,group,cpu,led)=>({PB21:pin,分组通知pending:group,CPU执行ISR:cpu,PA0输出锁存:led});
  add('先配置输入、沿和通知开关',sig(1,0,0,1),'DL_GPIO_setUpperPinsPolarity(GPIO_SWITCHES_PORT,DL_GPIO_PIN_21_EDGE_RISE_FALL);\nDL_GPIO_clearInterruptStatus(GPIO_SWITCHES_PORT,GPIO_SWITCHES_USER_SWITCH_1_PIN);\nDL_GPIO_enableInterrupt(GPIO_SWITCHES_PORT,GPIO_SWITCHES_USER_SWITCH_1_PIN);','PB21打开输入与上拉，未按为高、按下为低。本课上升和下降沿都启用。配置时先清旧事件再开GPIO通知；方向、沿选择、事件标志和通知许可是不同事情。',flow(2,1,'CPU配置GPIO','沿+许可'));
  add('再允许CPU接收这组中断',sig(1,0,0,1),'NVIC_EnableIRQ(GPIO_SWITCHES_INT_IRQN);\n__WFI();','NVIC是CPU的中断请求管理员。GPIO允许发送通知后，CPU入口也要允许；WFI是在等待，不会不停读取按键。',flow(1,2,'CPU允许分组IRQ','等待'));
  add('按下：输入先变低，硬件记下事件',sig(0,1,0,1),'/* 外部按键改变PB21，GPIO边沿检测产生通知 */','按键通过实物电路改变输入电平。GPIO看到下降沿，留下事件并产生分组通知；CPU这时还没有执行ISR，也没有把输入位复制进NVIC。',flow(0,1,'按键 / GPIO边沿硬件','下降沿','notification'));
  add('CPU响应，再读分组来源和当前电平',sig(0,0,1,1),'DL_Interrupt_getPendingGroup(DL_INTERRUPT_GROUP_1);\nDL_GPIO_readPins(GPIO_SWITCHES_PORT,GPIO_SWITCHES_USER_SWITCH_1_PIN);','先读分组IIDX确定来自GPIOB，再读DIN确认PB21当前低。图上pending指CPUSS分组通知；不把“读DIN”解释为清GPIO标志。本课原始ISR没有另写GPIO ICLR，不能在动画里编造一条。',flow(1,2,'CPU / GROUP1_IRQHandler','来源+输入','data'));
  add('ISR直接把LED输出置低，灯亮',sig(0,0,1,0),'DL_GPIO_clearPins(GPIO_LEDS_PORT,GPIO_LEDS_USER_LED_1_PIN);','本课LED脚为PA0，低有效且有开漏限制。写低让PA0主动拉低，板上LED亮；这里执行者是CPU，电平经GPIO输出电路改变。',flow(2,3,'CPU写锁存 / GPIO驱动','低','signal'));
  add('中断返回，主循环继续等待',sig(0,0,0,0),'__WFI();','本课直接在ISR改灯，没有让主循环处理一个虚构的共享按键标志。按键还按住时，电平保持低不会一直生成新的边沿；机械抖动仍可能产生多次变化。',flow(2,2,'CPU等待下一次中断','等待'));
  add('松开：上拉让输入高，产生上升沿',sig(1,1,0,0),'/* PB21上升沿，GPIO再次产生事件与分组通知 */','CPU没有推挽输出PB21高，松手后是上拉让输入回高。因为本课也启用了上升沿，所以会再通知CPU。',flow(0,1,'按键释放 / GPIO硬件','上升沿','notification'));
  add('第二次ISR读取高，并释放PA0，灯灭',sig(1,0,1,1),'if(DL_GPIO_readPins(GPIO_SWITCHES_PORT,GPIO_SWITCHES_USER_SWITCH_1_PIN))\n DL_GPIO_setPins(GPIO_LEDS_PORT,GPIO_LEDS_USER_LED_1_PIN);','当前DIN为高，进入if分支。PA0置高在开漏条件下表示停止拉低，由板上上拉/LED电路决定实际高电平；不能说PA0主动推高。',flow(2,3,'CPU中断 / 开漏GPIO','释放','signal'));
 }else if(m.family==='can'&&m.lesson==='c07'){
  const labels=['CPU软件txMsg','MCAN TX消息RAM / buffer1','MCAN内部发送逻辑','芯片内部回环 / 过滤','MCAN RX消息RAM / buffer0','CPU软件rxMsg'];
  const routes=[[0,1,'data'],[0,2,'control'],[2,3,'signal'],[3,4,'data'],[4,5,'notification'],[4,5,'data']];
  const push=(label,signals,code,detail)=>{const [from,to,kind]=routes[events.length];add(label,signals,code,detail,{labels,from,to,kind,actor:kind==='signal'?'MCAN内部硬件':'CPU / MCAN',data:kind==='data'?'00 34 56 78':'控制/通知',why:detail});};
  push('CPU结构字段写到独立TX消息RAM',{TX请求:0,内部回环:0,RX就绪:0,CPU执行ISR:0},'DL_MCAN_writeMsgRam(MCAN0_INST, DL_MCAN_MEM_TYPE_BUF, 1U, &txMsg);','本课标准ID=4，DLC=4，首帧数据00 34 56 78。CPU按字段组织写入TX buffer 1，不是DMA，也不假定C结构原始布局就是消息RAM布局；本课启用内部回环。');
  push('CPU提交TX请求',{TX请求:1,内部回环:0,RX就绪:0,CPU执行ISR:0},'DL_MCAN_TXBufTransIntrEnable(MCAN0_INST, 1U, 1U);\nDL_MCAN_TXBufAddReq(MCAN0_INST, 1U);','请求之后由MCAN处理完整帧；不是CPU逐位翻转GPIO。');
  push('MCAN内部回环',{TX请求:1,内部回环:1,RX就绪:0,CPU执行ISR:0},'/* SYSCFG中已选择DL_MCAN_LPBK_MODE_INTERNAL */','发送路径在控制器内部接回接收路径。没有经过外部收发器、CANH/CANL和真实对端，不能证明外部仲裁或ACK。');
  push('过滤后进入RX缓冲',{TX请求:0,内部回环:0,RX就绪:1,CPU执行ISR:0},'/* 标准ID过滤项sfid1=4，接收至本课配置的RX buffer */','匹配本课过滤与消息RAM布局后记录接收新数据。内部接收结果不代替对端过滤配置。');
  push('MCAN完成事件进入IRQ',{TX请求:0,内部回环:0,RX就绪:1,CPU执行ISR:1},'DL_MCAN_getPendingInterrupt(MCAN0_INST);\nDL_MCAN_clearIntrStatus(MCAN0_INST, intrStatus, DL_MCAN_INTR_SRC_MCAN_LINE_1);','MCAN先在内部完成收发和接收保存，再由LINE1通知CPU。ISR读MCAN总中断来源与内部状态、清对应事件，满足预期状态组合才置gCheckRXMessage。它不把payload从一个寄存器推到另一个寄存器。');
  push('CPU读取并比较payload',{TX请求:0,内部回环:0,RX就绪:0,CPU执行ISR:0},'DL_MCAN_readMsgRam(MCAN0_INST, DL_MCAN_MEM_TYPE_BUF, 0U, DL_MCAN_RX_FIFO_NUM_1, &rxMsg);\nDL_MCAN_clearNewDataStatus(MCAN0_INST, &newData);','主循环读取RX buffer 0，对比四字节payload并清新数据标志。下面时序表示软件事件，不是外部CAN帧位时序。');
 }else if(m.family==='can'){
  const payload=m.canPayload||0;const a=0x004,b=0x006,labels=['CPU软件txMsg','MCAN发送逻辑','收发器 / CAN总线','对端硬件接收','MCAN TX消息RAM / buffer0'],flow=(from,to,actor,data,kind='control')=>({labels,from,to,actor,data,kind});
  add('准备本课真正要发的消息',{节点A:1,节点B:1,总线:1,收到ACK:0},'txMsg.id = ((uint32_t)0x4) << 18U;\ntxMsg.dlc = 1U;\ntxMsg.data[0] = '+(payload?'LED_STATUS_ON':'LED_STATUS_OFF')+';','本课实际标准ID为4、CAN FD、DLC=1，也就是1字节。原始注释写4字节但赋值为1，以代码为准。首次按键把初始ON切成OFF，发送0；后续按键交替。',flow(0,0,'CPU准备软件结构',String(payload)+' / 1字节'));
  add('把软件结构复制到消息RAM',{节点A:1,节点B:1,总线:1,收到ACK:0},'DL_MCAN_writeMsgRam(MCAN0_INST, DL_MCAN_MEM_TYPE_BUF, 0U, &txMsg);','CPU先把消息放进MCAN专用的消息存储区。这里只是排好要发什么，还没有证明外部线路发完。',flow(0,4,'CPU按字段写消息RAM','ID4 / '+payload,'data'));
  add('CPU发出发送请求',{节点A:1,节点B:1,总线:1,收到ACK:0},'DL_MCAN_TXBufAddReq(MCAN0_INST, 0U);','请求交给MCAN硬件。MCU上的TX/RX是到收发器的逻辑线；收发器再连CANH/CANL，不能把MCU引脚直接当成CAN总线。',flow(0,1,'CPU提交请求','TX请求'));
  add('MCAN读取排好的TX消息RAM',{节点A:1,节点B:1,总线:1,收到ACK:0},'/* MCAN硬件从TX buffer0取已提交的消息；无CPU逐字节C语句 */','CPU已先写RAM并提交请求，硬件现在读取独立工作区，再进行总线发送。C结构体不等于消息RAM原始布局；这里没有DMA。',flow(4,1,'MCAN发送硬件','ID4 / '+payload,'data'));
  add('总线空闲',{节点A:1,节点B:1,总线:1,收到ACK:0},'/* 本图逻辑1=隐性，逻辑0=显性；不是CANH/CANL电压值 */',m.canAck?'为说明争用，本图假设B使用ID=6、与A格式相同，并能正确接收和应答；不表示实物已接好。':'无应答情景：只有A发送；B轨迹保持释放，表示这里没有一个已确认能正确接收的节点。',flow(2,2,'外部总线','空闲','signal'));let lost=false;
  for(let i=10;i>=0;i--){const x=(a>>i)&1,y=m.canAck?(b>>i)&1:1,wire=x&(lost?1:y),lostNow=m.canAck&&!lost&&y===1&&wire===0;if(lostNow)lost=true;
   add('ID第'+i+'位'+(lost?' / B已退出争用':''),{节点A:x,节点B:lost?1:y,总线:wire,收到ACK:0},lostNow?'/* B发送隐性1却读到显性0，硬件停止本次争用并转为接收 */':lost?'/* A继续发送；B不再争用，但仍能接收合法帧 */':'/* 两个MCAN同时观察实际总线，显性0覆盖隐性1 */',lostNow?'B想发1却在总线上读到0，知道别人优先，于是让出本次发送。它没有把数据移到A的寄存器，只是停止驱动争用位。':'这里仅展开同格式标准ID的仲裁。帧起始、填充位等没有按真实帧位完整铺开，横轴是教学步骤。',flow(1,2,'MCAN硬件 / 收发器',String(wire),'signal'));
  }
  add('A继续发送1字节内容',{节点A:0,节点B:1,总线:0,收到ACK:0},'/* MCAN硬件继续发送当前CAN FD帧：DLC=1，示例payload='+payload+' */',m.canAck?'赢得仲裁后，A继续发这一帧；B转为接收。消息经过收发器和线路到对端，不是由CPU逐位翻GPIO。':'A把帧送到外部总线，但没有已确认可接收的对端；不能把字节画成已经进入对端接收寄存器。',flow(1,m.canAck?3:2,'MCAN硬件经收发器发送','0x0'+payload,'data'));
  if(m.canAck)add('接收硬件检查帧是否合法',{节点A:1,节点B:1,总线:1,收到ACK:0},'/* 接收控制器检查格式与CRC，软件过滤条件是另一层 */','CRC是检查传输有没有出错的校验。正常工作的接收节点收到合法帧后可以应答，即使这条ID被它的软件接收过滤丢弃，也不能据此说一定没有ACK。',flow(3,3,'对端CAN硬件','检查'));
  if(m.canAck){
   add('ACK时隙：接收方把总线拉成显性0',{节点A:1,节点B:0,总线:0,收到ACK:0},'/* 发送方释放ACK位；合法接收节点发送显性ACK */','此处明确假设有连接正确、时序匹配且不处于只听模式的接收节点。应答方向是对端经总线回到A，不能画成A自己证明自己接收成功。',flow(3,2,'对端接收控制器 / 收发器','ACK','signal'));
   add('A观察到ACK，完整帧结束',{节点A:1,节点B:1,总线:1,收到ACK:1},'/* MCAN观察到有效ACK，随后完成帧尾和发送状态更新 */','ACK说明至少一个节点确认帧合法，不等于对端应用程序已执行你的命令。是否控制了LED，还要看对端过滤、软件处理和实物结果。',flow(2,1,'A的MCAN硬件','ACK','notification'));
   add('区分硬件完成与本课软件实际做了什么',{节点A:1,节点B:1,总线:1,收到ACK:1},'/* 本课源代码只提交TX请求，没有发送完成ISR或逐次错误检查 */','刚才是MCAN硬件行为。本课主程序收到按键后写消息RAM并请求发送，随后继续等按键；它没有因为这幅动画而新增发送成功变量。实机需观察MCAN状态/错误、对端与总线波形。',flow(1,0,'CPU主程序继续等待','核对状态'));
  }else{
   add('没有对端应答，ACK位仍为隐性1',{节点A:1,节点B:1,总线:1,收到ACK:0},'/* ACK错误：控制器按配置处理错误、计数与重发 */','如果没有正确接收节点，A发出请求也不能算发送成功。先核对收发器、电气连接、位时序和对端模式；不要靠内部回环验收外部总线。',flow(2,1,'A的MCAN检测到未应答','无ACK','notification'));
  }
 }

 return events;
}
function modelEvents(){
 const events=buildLegacyEvents();return events.map((e,i)=>({...e,id:currentLesson.id+':'+i,actionType:e.flow?.kind||'signal',executor:e.flow?.actor||'见本步说明',project:currentLesson.practice||currentLesson.sourceFile,teachingOnly:true,timeBasis:['car13','car14'].includes(currentLesson.id)?'同一10ms周期内的动作；非每动作10ms':'动作顺序示意，非实测耗时'}));
}
function svgStart(h=220){return `<svg viewBox="0 0 900 ${h}" role="img" aria-label="当前信号状态示意"><defs><linearGradient id="trace-gradient"><stop stop-color="#ff2856"/><stop offset="1" stop-color="#ff738e"/></linearGradient></defs><rect width="900" height="${h}" rx="14" fill="#111015"/>`;}
function traceSVG(events,index){
 const names=[...new Set(events.flatMap(e=>Object.keys(e.signals)))],units=s=>[...String(s)].reduce((n,ch)=>n+(ch.charCodeAt(0)>0x2ff?1:.6),0),start=Math.max(115,Math.min(255,Math.ceil(Math.max(...names.map(units))*14+36))),width=875-start,step=width/events.length;
 let s=svgStart(65+names.length*64);
 for(let n=0;n<names.length;n++){const name=names[n],y=45+n*64;let previous=null;s+=`<text x="20" y="${y+20}" fill="#c6c0d0" font-size="13">${esc(name)}</text><path d="M${start} ${y+30} H875" stroke="#2f2b36"/>`;
  events.forEach((e,i)=>{const unknown=e.signals[name]===null||e.signals[name]===undefined,yy=y+(unknown?15:e.signals[name]?0:30),x=start+i*step,color=n%2?'#6ed9dc':'#ff6d8e';s+=`<path d="${previous===null?'M'+x+' '+yy:'M'+x+' '+previous+' V'+yy} H${x+step}" fill="none" stroke="${color}" stroke-width="2.2" ${unknown?'stroke-dasharray="3 3"':''}/>`;if(unknown&&(i===index||i===0))s+=`<text x="${x+step/2}" y="${yy-5}" text-anchor="middle" fill="#a99bb5" font-size="11">?</text>`;previous=yy;});
 }
 const x=start+(index+.5)*step;s+=`<rect x="${start+index*step}" y="25" width="${Math.max(step,2)}" height="${names.length*64}" fill="#ff355a" opacity=".10"/><path d="M${x} 20 V${names.length*64+25}" stroke="#ffedf1" stroke-dasharray="4 4"/><text x="20" y="${names.length*64+50}" fill="#8d859a" font-size="11">步骤顺序 → · 竖线=当前步骤；每格不代表相同真实时间；中线问号=电平未确定或本步未展开。</text></svg>`;return s;
}
function modelText(stage,caption,detail,code){$('#model-stage').textContent=stage;$('#model-caption').textContent=caption;$('#model-detail').textContent=detail;$('#model-code').textContent=code;}
function drawLegacyModel(){
 if(!model||!$('#model-canvas'))return;
 const m=model,events=modelEvents();
 if(events.length&&((!['dma','adc','pi'].includes(m.family)&&m.lesson!=='g04')||['car15','car16'].includes(m.lesson))){m.index=Math.min(m.index,events.length-1);const e=events[m.index];$('#model-canvas').innerHTML=traceSVG(events,m.index);modelText('EVENT '+(m.index+1)+' / '+events.length,e.label,e.detail,e.code);return;}
 if(m.family==='dma'){
  m.index=Math.min(m.index,events.length-1);const e=events[m.index],done=e.dmaDone||0,current=e.wordIndex??0;let svg=svgStart(255);
  for(let bank=0;bank<2;bank++){svg+=`<text x="25" y="${40+bank*85}" fill="#c9c2d1" font-size="15">${bank?'SRAM目标':'Flash源'}</text>`;for(let i=0;i<16;i++){const x=150+i*44,y=18+bank*85,filled=bank===0||i<done,value=(i*0x10101010).toString(16).toUpperCase().padStart(8,'0');svg+=`<g><title>元素${i}，值${filled?'0x'+value:'尚未由DMA写入'}</title><rect x="${x}" y="${y}" width="38" height="48" rx="5" fill="${filled?'#44222f':'#211e28'}" stroke="${i===current?'#ff486c':'#49313d'}"/><text x="${x+19}" y="${y+28}" fill="${filled?'#fff':'#82758a'}" text-anchor="middle" font-size="12">${filled?i:'—'}</text></g>`;}}
  const word='0x'+(current*0x10101010).toString(16).toUpperCase().padStart(8,'0');svg+=`<text x="25" y="205" fill="#ff7995" font-size="15">当前元素${current} = ${word} · 本项偏移${current*4}字节</text><text x="25" y="234" fill="#b19dbd" font-size="13">格内为数组下标；已写入${done}/16项，剩余${16-done}项；每项32位。悬停格子看真实值。</text></svg>`;$('#model-canvas').innerHTML=svg;
  modelText('DMA / '+(m.index+1)+' / '+events.length,e.label,e.detail,e.code);return;
 }
 if(m.family==='wwdt'){
  const feed=Number($('#model-feed')?.value||300),valid=feed>125&&feed<500,x=70+Math.min(feed,700)/700*760;
  $('#model-canvas').innerHTML=svgStart(190)+`<rect x="70" y="55" width="136" height="45" fill="#6c2036"/><rect x="206" y="55" width="407" height="45" fill="#15433e"/><rect x="613" y="55" width="217" height="45" fill="#482036"/><text x="80" y="82" fill="#fff" font-size="14">闭窗：禁止喂</text><text x="310" y="82" fill="#b2ffdf" font-size="14">开窗：允许服务</text><text x="680" y="82" fill="#ffb1c2" font-size="14">已超时</text><path d="M${x} 35 V120" stroke="#fff" stroke-width="2"/><text x="70" y="140" fill="#9d93aa" font-size="13">0ms　　　　　　　　125ms　　　　　　　　　　　　　　500ms　　　　700ms</text></svg>`;
  modelText('WWDT / '+feed+'ms',valid?'允许：重启看门狗计数':feed<=125?'过早：仍在闭窗':'太晚：已超时','总周期500ms，前25%为125ms闭窗。边界附近受时钟误差影响，实际服务留裕量；健康版约300ms。','WWDT0->WWDTCNTRST = 0x000000A7U;\n/* 32位写；这不是MCU复位 */');return;
 }
 if(m.family==='encoder'){
  const seq=[0,1,3,2],q=((m.index%4)+4)%4,ab=seq[q];let s=svgStart(240);
  seq.forEach((v,i)=>{const a=i*Math.PI/2-Math.PI/2,x=440+150*Math.cos(a),y=118+80*Math.sin(a);s+=`<circle cx="${x}" cy="${y}" r="30" fill="${i===q?'#8a2342':'#29232f'}" stroke="${i===q?'#ff738f':'#514056'}"/><text x="${x}" y="${y+6}" text-anchor="middle" fill="#fff" font-size="22" font-family="monospace">${v.toString(2).padStart(2,'0')}</text>`;});s+=`<text x="30" y="70" fill="#ff6b8d" font-size="22">${m.lesson==='g06'?'概念计数':'计数'} ${m.count}</text><text x="30" y="105" fill="#a99bb6" font-size="15">${m.lesson==='g06'?'硬件QEI演示':'非法 '+m.invalid}</text><text x="30" y="140" fill="#a99bb6" font-size="15">${m.direction>0?'00→01→11→10':'00→10→11→01'}</text><text x="30" y="205" fill="#a99bb6" font-size="13">当前A=${ab>>1}，B=${ab&1}；四状态是AB电气循环；软件四倍频可记4次，不能当输出轮一圈。</text></svg>`;$('#model-canvas').innerHTML=s;
  const old=seq[(q-m.direction+4)%4],transition=old.toString(2).padStart(2,'0')+' → '+ab.toString(2).padStart(2,'0');
  if(m.directionPreview){modelText('方向选择 / 尚无新边沿','下一次将反向；现在的AB和计数不变','这个按钮只改变接下来模拟输入的方向。还没有出现新的AB边沿，因此不能说硬件方向中断已发生，也不能凭按钮点击增加或减少计数。按“下一拍”后再观察。','/* 仅选择下一次模拟输入方向；不执行板上寄存器操作 */');return;}
  if(!m.hasEncoderEdge&&m.count===0&&m.index===0){modelText('AB起始状态','当前AB=00，还没有发生一次计数','先记住起始电平，再等下一次有一根线改变。方向必须从前后两次状态比较得出；不能只凭看到00就断定正转或反转。','/* 起始状态：尚无新AB边沿 */');return;}
  if(m.lastInvalid){modelText('GPIO解码 / 非法变化','两位一起跳变：只记问题，不增加计数','刚才从'+m.lastInvalid.old.toString(2).padStart(2,'0')+'跳到'+m.lastInvalid.next.toString(2).padStart(2,'0')+'，中间状态可能漏掉了。本工程bad计数加1，查表步长为0，所以总计数不变；随后previous记录新状态，作为下一次比较起点。','if ((old ^ now) == 3U) bad[wheel]++;\nint step = delta[(old << 2) | now]; /* 非法项为0 */\nprevious[wheel] = now;');return;}
  if(m.lesson==='g06'){if(m.justDirectionChanged)modelText('硬件QEI / 方向变化事件','新边沿表明反转，才通知CPU检查方向','刚才的反向AB边沿让QEI硬件检测到方向改变，产生DIR_CHANGE事件，CPU才进入本课ISR读取方向。上图计数是概念示意，不是实际寄存器读数。','case DL_TIMER_IIDX_DIR_CHANGE:\n    DL_TimerG_getQEIDirection(QEI_0_INST);');else modelText('硬件QEI / 正常AB边沿','硬件继续解码，CPU不用每一拍都进中断','当前AB变化为'+transition+'。QEI硬件自己判断状态和方向；同方向的普通边沿不等于DIR_CHANGE中断。本课ISR只在方向改变时读取方向；上图累计数为概念示意。','/* 当前是普通AB边沿，由QEI硬件处理；没有逐沿执行的C语句 */');}
  else modelText('QUADRATURE / '+m.count,'AB相 '+transition+'：本次 '+(m.direction>0?'+1':'−1'),'本帧是完成一次GPIO中断后的结果：先清本次pending，再一次读DIN，取当前AB并与previous比较。查表项'+((old<<2)|ab)+'决定步长，再乘本轮符号、累加raw_count并更新previous；按日志的有符号方式显示。两位一起跳记bad，但bad=0也不能证明从未漏掉整周期；CPR仍需实测。','uint8_t now=state_of(pins,wheel),old=previous[wheel];\nint step=delta[(old<<2)|now]*(wheel?ENCODER_SIGN_RIGHT:ENCODER_SIGN_LEFT);\nraw_count[wheel]+=(uint32_t)step;\nprevious[wheel]=now;');return;
 }
 if(m.family==='pi'){
  const single=m.lesson==='car13',target=10;let s=svgStart(230);const hist=m.history,points=(which)=>hist.map((h,i)=>(80+i*740/Math.max(50,hist.length-1))+','+(185-Math.min(20,h[which])*7)).join(' ');
  s+=`<path d="M80 115 H840" stroke="#aaa0b1" stroke-dasharray="6 5"/><polyline points="${points(0)}" fill="none" stroke="#ff3868" stroke-width="2.5"/>${single?'':'<polyline points="'+points(1)+'" fill="none" stroke="#61d7db" stroke-width="2.5"/>'}<text x="25" y="32" fill="#ded4e5" font-size="14">示例目标=${target}次/10ms　左=${m.left.toFixed(2)}　右=${m.right.toFixed(2)}</text><text x="25" y="215" fill="#94859f" font-size="12">仅用于观察反馈关系的一阶假想模型，电机参数不代表MG310实测特性；曲线为平均计数趋势。</text></svg>`;$('#model-canvas').innerHTML=s;
  const e=events[m.index];modelText((single?'单轮P':'双轮PI')+' / 周期'+(m.cycles||0)+' / 动作'+(m.index+1)+'/'+events.length,e.label,e.detail,e.code);return;
 }
 if(m.family==='pwm'){
  m.index=Math.min(m.index,events.length-1);const e=events[m.index],v=e.pwm,period=2000,count=v.count,phase=(period-count)/period,x=80+phase*760;let svg=svgStart(330);
  svg+='<text x="30" y="28" fill="#cbbfd5" font-size="14">TIMG0 / 62.5Hz · LOAD=1999 · CCP0=500(75%) · CCP1=1000(50%)</text><path d="M80 55 L840 125" fill="none" stroke="#61d7db" stroke-width="2"/>';
  for(const [cmp,color] of [[500,'#ff6b8d'],[1000,'#b1a0db']])svg+=`<path d="M80 ${125-cmp/period*70} H840" stroke="${color}" stroke-dasharray="5 4"/>`;
  svg+=`<circle cx="${x}" cy="${125-count/period*70}" r="6" fill="#61d7db"/><text x="80" y="147" fill="#b8a1c4" font-size="13">${v.started?'当前CNT='+count+'；输出由匹配条件决定':'尚在配置，输出初始低；未开始PWM'}</text>`;
  for(const [cmp,name,y,color] of [[500,'PA12',175,'#ff6b8d'],[1000,'PA13',235,'#b1a0db']]){let wave='';for(let i=0;i<4;i++){const left=80+i*190;wave+=(i?' L':'M')+left+' '+y+' H'+(left+190*(period-cmp)/period)+' V'+(y+30)+' H'+(left+190)+' V'+y;}svg+=`<text x="20" y="${y+17}" fill="${color}" font-size="12">${name}</text><path d="${wave}" fill="none" stroke="${color}" stroke-width="2.5" opacity="${v.started?1:.3}"/>`;}
  svg+=`<path d="M${80+phase*190} 165 V275" stroke="#fff" stroke-dasharray="3 4"/><text x="30" y="310" fill="#96859f" font-size="12">上：当前周期计数；下：两路各四个连续周期。游标对齐下方第一个周期。</text></svg>`;$('#model-canvas').innerHTML=svg;modelText('PWM / '+(m.index+1)+' / '+events.length,e.label,e.detail,e.code);return;
 }
 if(m.family==='adc'){
  m.index=Math.min(m.index,events.length-1);const e=events[m.index],v=e.adc,ratio=legacyNumber('model-adc',50,0,100)/100,steps=v.steps,slot=v.slot;let code=0;
  for(let i=0;i<steps;i++){const trial=code|(1<<(11-i));if(ratio>=trial/4096)code=trial;}
  let svg=svgStart(250);for(let i=0;i<12;i++){const x=40+i*69,done=i<steps;svg+=`<rect x="${x}" y="55" width="59" height="55" rx="7" fill="${done?'#57223b':'#29212f'}"/><text x="${x+29}" y="88" fill="#fff" text-anchor="middle" font-size="23">${done?(code>>(11-i))&1:'?'}</text><text x="${x+29}" y="130" fill="#a28aaf" text-anchor="middle" font-size="12">b${11-i}</text>`;}
  svg+=`<text x="35" y="30" fill="#cfbdd8" font-size="15">PA25 / ADC0通道2 · 输入/参考=${Math.round(ratio*100)}% · 概念码=${code}</text>`;
  const n=m.lesson==='a03'?4:1,complete=['store','notify','read','inspect','rearm'].includes(v.phase);
  for(let i=0;i<n;i++){const stored=i<slot||(i===slot&&complete)||['notify','read','inspect'].includes(v.phase),x=40+i*205;svg+=`<rect x="${x}" y="155" width="185" height="38" rx="6" fill="${i===slot?'#492333':'#25202c'}"/><text x="${x+12}" y="179" fill="#d5c4df" font-size="13">MEM${i}：${stored?'本次结果已保存':'等待本次结果'}</text>`;}
  svg+='<text x="35" y="226" fill="#a997b5" font-size="12">位格表示硬件内部功能示意；CPU不能逐拍读取这些中间试探值。</text></svg>';$('#model-canvas').innerHTML=svg;modelText('ADC / '+(m.index+1)+' / '+events.length,e.label,e.detail,e.code);return;
 }
 if(m.family==='timer'){
  const systick=m.lesson==='g03',count=7-m.index%8;$('#model-canvas').innerHTML=svgStart(170)+`<text x="40" y="50" fill="#e8d7ef" font-size="22">${systick?'SysTick内核计数器':'TIMG0外设计数器'} · 缩放LOAD=7　当前计数=${count}</text><rect x="40" y="78" width="800" height="25" rx="7" fill="#2e2236"/><rect x="40" y="78" width="${count/7*800}" height="25" rx="7" fill="#ff3c70"/><text x="40" y="140" fill="#b69bc3" font-size="15">${count===0?'零事件：置标志 / 触发中断，然后按周期模式继续':'等待下一个计数时钟'}</text></svg>`;modelText(systick?'CPU内核 / SysTick':'外设 / TIMG0','数到0，再产生一次通知',systick?'这节是CPU内核里的SysTick，不是TIMG0。本课配置DL_SYSTICK_config(16000000)，在32MHz下约500ms；函数内部LOAD=15999999。图中缩成8个状态便于看清，真实配置可在上方展开。':'这节是独立外设TIMG0。时钟经分频后推动计数，数到0产生事件，再通知CPU进入中断。图中缩成8个状态说明LOAD+1；本课真实LOAD=62499、约500ms，查看上方实际配置。',systick?(count===0?'void SysTick_Handler(void) { /* 翻转本课LED */ }':'DL_SYSTICK_config(16000000);'):(count===0?'case DL_TIMERG_IIDX_ZERO: /* 处理TIMG0零事件 */':'DL_TimerG_startCounter(TIMER_0_INST);')); return;
 }
 if(m.family==='capture'){
  $('#model-canvas').innerHTML=svgStart(190)+`<path d="M50 120 H180 V50 H420 V120 H660 V50 H840" stroke="#ff4c78" fill="none" stroke-width="3"/><text x="145" y="150" fill="#c1a3ce" font-size="14">上升10</text><text x="385" y="150" fill="#c1a3ce" font-size="14">下降25</text><text x="625" y="150" fill="#c1a3ce" font-size="14">上升40</text></svg>`;modelText('CAPTURE','周期30拍，高电平15拍，占空比50%','图中是向上时间戳。实际向下计数或跨回绕时按本工程模式计算模差；不能把CPU进入ISR的时刻当作硬件捕获边沿时刻。','period = rise2 - rise1; /* 40-10 */\nhigh = fall1 - rise1;   /* 25-10 */');return;
 }
 if(m.family==='power'){
  const stop=m.index%2;$('#model-canvas').innerHTML=svgStart(180)+`<text x="40" y="50" fill="#fff" font-size="25">${stop?'STOP0':'SLEEP0'}</text><rect x="40" y="75" width="370" height="45" fill="#442536"/><text x="55" y="104" fill="#ff9bb4" font-size="16">BUSCLK路径：本例约${stop?'2秒':'250毫秒'}</text><rect x="450" y="75" width="400" height="45" fill="#203b40"/><text x="465" y="104" fill="#9bdddf" font-size="16">MFCLK路径：约500毫秒</text></svg>`;modelText('CLOCK POLICY','CPU休息时，外设不一定一起停工','CPU执行WFE等待事件，TIMG0仍按MFCLK约500ms触发；TIMG8使用BUSCLK，切换策略后节奏改变。两条时钟路径分别工作，不是把一个计数值搬到另一计时器。此图不计算电流，实际功耗另测。','/* TIMG0用MFCLK，TIMG8用BUSCLK；策略由主循环切换 */\n__WFE();');return;
 }
 const stages=['端口复位并上电','关闭DOE输出','预装DOUT初值','配置PINCM复用','开启DOE输出','写低，LED亮','写高，LED灭'];const i=m.index%stages.length;
 $('#model-canvas').innerHTML=svgStart(170)+stages.slice(0,5).map((s,j)=>`<rect x="${25+j*175}" y="45" width="160" height="55" rx="8" fill="${i===j?'#6a203b':'#28212f'}" stroke="#5c3448"/><text x="${105+j*175}" y="78" text-anchor="middle" fill="#fff" font-size="13">${s}</text>`).join('')+'</svg>';
  modelText('REGISTER / '+(i+1),stages[i],'把电源、复用、输出锁存和输出使能分开理解。PB22板载RGB蓝灯高有效；PA0独立红灯低有效且有开漏限制。','GPIOB->DOECLR31_0 = BIT(22);\n/* 先初值，再PINCM，最后DOESET */');
}
function advanceLegacyState(){
 if(!model)return;const m=model;if(lessonSpecificEvents(currentLesson,m)){m.index=(m.index+1)%modelEvents().length;return;}
 if(m.lesson==='car13'){m.integral=[0,0];m.right=0;}
 if(m.family==='encoder'){m.justDirectionChanged=m.direction!==(m.encoderObservedDirection??1);m.encoderObservedDirection=m.direction;m.directionPreview=false;m.hasEncoderEdge=true;m.lastInvalid=null;m.index=(m.index+m.direction+4)%4;m.count+=m.direction;}
 else if(m.family==='pi'){advancePi();
 }else{const events=modelEvents();if(events.length)m.index=(m.index+1)%events.length;else if(m.family==='dma')m.index=(m.index+1)%34;else m.index++;}
}

document.addEventListener('click',async event=>{const b=event.target.closest('[data-pr]');if(!b)return;try{
 const a=b.dataset.pr;
 if(a==='jump')$('#'+b.dataset.target)?.scrollIntoView({behavior:state.profile.reduceMotion?'instant':'smooth',block:'start'});
 if(a==='file'){const c=course.find(x=>x.id===b.dataset.lesson);await flushPracticeDraft();await mutate(n=>{freshNode(c.id,n).codeFile=b.dataset.key;});await prepareWorkbench(c,b.dataset.key);}
 if(a==='spot'){const c=course.find(x=>x.id===b.dataset.lesson);if(c){await flushPracticeDraft();await spotCode(c,b.dataset.key||'',Number(b.dataset.from),Number(b.dataset.to),b.textContent.trim());}}
 if(a==='copy'&&prEditor){await navigator.clipboard.writeText(prEditor.file.code);toast('已复制完整源文件，包含注释和版权。');}
 if(a==='save'&&prEditor?.handwrite){await flushPracticeDraft();toast('草稿已写入本机。');}
 if(a==='download'&&prEditor&&(prEditor.handwrite||$('#code-draft')?.value)){const value=$('#code-draft').value;if(!value.trim()){toast('草稿为空。先载入完整文件底稿，再重写本课清单内容。');return;}if(prEditor.handwrite&&value.length<prEditor.file.code.length/2){toast('草稿像是片段，不能直接替换整个源文件；请先载入完整底稿。');return;}downloadText(prEditor.file.name.split('/').at(-1),value);}
 if(a==='seed'&&prEditor?.handwrite){if($('#code-draft').value.trim()&&!await confirmAction('载入完整文件底稿？','这会替换当前手敲区内容。需要保留时请先下载当前草稿。','填入'))return;$('#code-draft').value=prEditor.file.code;syncDraftHighlight();schedulePracticeDraft(prEditor.file.code);await flushPracticeDraft();}
 if(a==='model-next'){if(modelTimer)legacyPlay();if(['car13','car14'].includes(model?.lesson)&&$('#model-cycle')?.value==='cycle'){const cycle=model.cycles||0;do{advanceModel();}while((model.cycles||0)===cycle);}else advanceModel();}
 if(a==='model-play')legacyPlay();
 if(a==='model-prev')legacyBack();
 if(a==='legacy-source')legacySource();
 if(a==='model-reset'&&currentLesson){const id=currentLesson.id;await mutate(n=>{delete freshNode(id,n).legacyAnimation;});model=null;clearInterval(modelTimer);clearTimeout(modelTimer);modelTimer=null;startLessonAnimation(currentLesson);legacyFraction=0;drawModel();legacyPersist();}
 if(a==='encoder-reverse'&&model){if(modelTimer)legacyPlay();legacyUndo.push(legacySnapshot());model.direction*=-1;model.directionPreview=model.direction!==(model.encoderObservedDirection??1);model.justDirectionChanged=false;model.lastInvalid=null;drawModel();legacySchedule();}
 if(a==='encoder-invalid'&&model&&model.lesson!=='g06'){if(modelTimer)legacyPlay();legacyUndo.push(legacySnapshot());const seq=[0,1,3,2],old=seq[model.index%4],next=old^3;model.index=seq.indexOf(next);model.lastInvalid={old,next};model.invalid++;drawModel();legacySchedule();}

 }catch(e){toast(e.message);}});
document.addEventListener('input',e=>{
 if(e.target.id==='code-draft'){schedulePracticeDraft(e.target.value);scheduleDraftHighlight();showSuggest();}
 if(!model)return;
 if(e.target.id==='model-byte'){const v=Number(e.target.value);if(Number.isInteger(v)&&v>=0&&v<=255){if(modelTimer)legacyPlay();model.byte=v;model.index=0;legacyUndo=[];legacyFraction=0;drawModel();}}
 if(e.target.id==='model-feed'){if(modelTimer)legacyPlay();model.index=0;legacyUndo=[];legacyFraction=0;const out=$('#model-feed-value');if(out)out.textContent=e.target.value+'ms';drawModel();}
 if(e.target.id==='model-adc'){if(modelTimer)legacyPlay();model.index=0;legacyUndo=[];legacyFraction=0;$('#model-adc-value').textContent=e.target.value+'%';drawModel();}
 if(['model-kp','model-ki','model-load','model-target'].includes(e.target.id)){if(modelTimer)legacyPlay();model.index=0;model.piPlan=null;legacyUndo=[];legacyFraction=0;drawModel();}
});
document.addEventListener('change',async e=>{
 if(['model-log','model-motor-branch'].includes(e.target.id)&&model){if(modelTimer)legacyPlay();model[e.target.id==='model-log'?'logScenario':'motorBranch']=e.target.value;model.index=0;legacyUndo=[];legacyFraction=0;drawModel();}
 if(e.target.id==='model-speed'&&model){const playing=!!modelTimer;if(playing)legacyPlay();legacySchedule();if(playing)legacyPlay();}
 if(e.target.hasAttribute('data-preflight')){const id=e.target.dataset.lesson,index=Number(e.target.dataset.preflight),checked=e.target.checked;try{await mutate(s=>{const n=freshNode(id,s);n.preflight=(n.preflight||[]).filter(x=>x!==index);if(checked)n.preflight.push(index);});const c=course.find(x=>x.id===id);if($('#preflight-count'))$('#preflight-count').textContent=(node(id).preflight||[]).length+' / '+c.preflight.length;}catch{}}
 if(e.target.id==='model-i2c-target'&&model){if(modelTimer)legacyPlay();model.i2cMatched=e.target.checked;model.index=0;legacyUndo=[];legacyFraction=0;drawModel();}
 if(e.target.id==='model-ack'&&model){if(modelTimer)legacyPlay();model.ack=e.target.checked;model.index=0;legacyUndo=[];legacyFraction=0;drawModel();}
 if(e.target.id==='model-can-payload'&&model){if(modelTimer)legacyPlay();model.canPayload=Number(e.target.value);model.index=0;legacyUndo=[];legacyFraction=0;drawModel();}
 if(e.target.id==='model-can-ack'&&model){if(modelTimer)legacyPlay();model.canAck=e.target.checked;model.index=0;legacyUndo=[];legacyFraction=0;drawModel();}
 if(e.target.id==='model-spi-ready'&&model){if(modelTimer)legacyPlay();model.spiReady=e.target.checked;model.index=0;legacyUndo=[];legacyFraction=0;drawModel();}
 if(e.target.id==='model-mode'&&model){if(modelTimer)legacyPlay();model.spiMode=Number(e.target.value);model.index=0;legacyUndo=[];legacyFraction=0;drawModel();}
});
document.addEventListener('pointerdown',e=>{if(suggestState&&!(e.target.closest&&e.target.closest('#draft-suggest')))hideSuggest();},true);
document.addEventListener('keydown',e=>{
 if(e.target.id!=='code-draft'||!suggestState)return;
 if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();moveSuggest(e.key==='ArrowDown'?1:-1);e.stopImmediatePropagation();return;}
 if(e.key==='Enter'||e.key==='Tab'){e.preventDefault();acceptSuggest();e.stopImmediatePropagation();return;}
 if(e.key==='Escape'){e.preventDefault();hideSuggest();e.stopImmediatePropagation();return;}
});
document.addEventListener('click',e=>{const li=e.target.closest&&e.target.closest('#draft-suggest>li');if(!li||!suggestState)return;e.preventDefault();suggestState.index=Number(li.dataset.i)||0;acceptSuggest();});
document.addEventListener('keydown',e=>{
 if(e.target.id==='code-draft'&&e.key==='Tab'){e.preventDefault();const t=e.target,a=t.selectionStart,b=t.selectionEnd;t.setRangeText('    ',a,b,'end');schedulePracticeDraft(t.value);scheduleDraftHighlight();}
 if(e.target.id==='code-draft'&&(e.ctrlKey||e.metaKey)&&e.key===' '){e.preventDefault();showSuggest(true);}
});

/* Shared motion layer for the original peripheral teaching models. */
let legacyRaf=0,legacyFraction=0,legacyStart=0,legacyUndo=[],legacySaveTimer=0,legacyFlowState=null,legacyResume=null,legacyDirty=false,legacyVersion=0,legacySavedVersion=0;
const legacyControlIds=['model-byte','model-ack','model-mode','model-spi-ready','model-can-ack','model-feed','model-adc','model-kp','model-ki','model-load','model-speed','model-log','model-motor-branch','model-target','model-cycle','model-i2c-target','model-can-payload'];
function legacyControls(saved){
 const values={};for(const id of legacyControlIds){const e=$('#'+id);if(!e)continue;if(saved&&id in saved){if(e.type==='checkbox')e.checked=!!saved[id];else e.value=String(saved[id]);}values[id]=e.type==='checkbox'?e.checked:e.value;}
 if($('#model-feed-value')&&$('#model-feed'))$('#model-feed-value').textContent=$('#model-feed').value+'ms';if($('#model-adc-value')&&$('#model-adc'))$('#model-adc-value').textContent=$('#model-adc').value+'%';
 return values;
}
function legacyData(){return {schema:2,sceneRevision:legacySceneRevision(currentLesson),model:structuredClone(model),undo:structuredClone(legacyUndo.slice(-60)),controls:legacyControls(),fraction:legacyFraction,paused:true};}
function legacyPersist(){
 clearTimeout(legacySaveTimer);if(!model||!state||!model.lesson)return typeof saveChain!=='undefined'?saveChain:Promise.resolve();
 const data=legacyData(),version=++legacyVersion;legacyDirty=true;
 return mutate(n=>{freshNode(data.model.lesson,n).legacyAnimation=data;}).then(()=>{legacySavedVersion=Math.max(legacySavedVersion,version);legacyDirty=legacySavedVersion<legacyVersion;}).catch(()=>{legacyDirty=true;});
}
function legacySchedule(){legacyDirty=true;clearTimeout(legacySaveTimer);legacySaveTimer=setTimeout(legacyPersist,450);}
function legacySnapshot(){if(!model)return null;const data=structuredClone(model);data._controls=legacyControls();return data;}
function legacyNumber(id,fallback,min=-Infinity,max=Infinity){const el=$('#'+id),raw=el?.value,n=raw===undefined||raw===''?fallback:Number(raw);return Math.max(min,Math.min(max,Number.isFinite(n)?n:fallback));}
function legacyDuration(){return 1100/legacyNumber('model-speed',1,.5,3);}
function legacyMotion(now){if(!modelTimer||!model)return;legacyFraction=Math.min(.999,Math.max(0,(now-legacyStart)/legacyDuration()));const flow=legacyFlowState,p=legacyFraction*legacyFraction*(3-2*legacyFraction);if(flow){$('#legacy-token')?.setAttribute('transform','translate('+legacyPosition(flow,p).join(' ')+')');if(flow.secondary)$('#legacy-token-secondary')?.setAttribute('transform','translate('+legacyPosition(flow,p,true).join(' ')+')');}legacyRaf=requestAnimationFrame(legacyMotion);}
function legacyPlay(){
 if(modelTimer){clearTimeout(modelTimer);modelTimer=null;cancelAnimationFrame(legacyRaf);legacyPersist();}
 else {legacyStart=performance.now()-legacyFraction*legacyDuration();const step=()=>{if(!modelTimer||!model)return;advanceModel();legacyStart=performance.now();modelTimer=setTimeout(step,legacyDuration());};modelTimer=setTimeout(step,Math.max(1,(1-legacyFraction)*legacyDuration()));if(!state.profile.reduceMotion&&!matchMedia('(prefers-reduced-motion: reduce)').matches)legacyRaf=requestAnimationFrame(legacyMotion);}
 if($('#model-play'))$('#model-play').textContent=modelTimer?'Ⅱ 暂停':'▶ 播放';
}
function advanceModel(){if(!model)return;legacyUndo.push(legacySnapshot());if(legacyUndo.length>60)legacyUndo.shift();advanceLegacyState();legacyFraction=0;drawModel();legacySchedule();}
function legacyBack(){
 if(!model)return;if(modelTimer)legacyPlay();const prev=legacyUndo.pop();
 if(prev){if(prev._controls){legacyControls(prev._controls);delete prev._controls;}model=prev;}
 else if(model.index===0)return;
 else if(model.family==='pi'){toast('已到当前保留的回退范围；重置可从第一个控制周期观察。');return;}
 else if(model.family==='encoder'){toast('已到当前保留的回退范围；重置可从AB起始状态观察。');return;}
 else model.index=Math.max(0,model.index-1);
 legacyFraction=0;drawModel();legacySchedule();
}
function legacyFacts(c){
 const p=practiceFor(c);if(!p)return '';const rows=[];
 for(const f of p.files){if(!/\.[ch]$/.test(f.name))continue;for(const m of f.code.matchAll(/^#define\s+(CPUCLK_FREQ|[A-Z0-9_]*(?:LOAD_VALUE|BAUD_RATE|PACKET_SIZE|CAPACITY))\s+(.+)$/gm)){rows.push([m[1],m[2].split('/*')[0].trim(),f.name]);}}
 if(!rows.length)return '';return '<details class="legacy-config"><summary>本课真实配置值 · 与归一化示意分开核对</summary><table><thead><tr><th>源码宏</th><th>配置值</th><th>文件</th></tr></thead><tbody>'+rows.slice(0,12).map(r=>'<tr>'+r.map(x=>'<td>'+esc(x)+'</td>').join('')+'</tr>').join('')+'</tbody></table><p>宏值来自本工程完整源码。动画中的抽样计数或时间缩放不改写这些配置。</p></details>';
}
function legacySource(){
 if(!model||!currentLesson)return;const p=practiceFor(currentLesson);if(!p){const scope=$('#section-practice')||document;const source=[...scope.querySelectorAll('details.engineering')].find(e=>e.textContent.includes('展开主程序源码'));if(source){source.open=true;let parent=source.parentElement;while(parent){if(parent.tagName==='DETAILS')parent.open=true;parent=parent.parentElement;}const nested=[...source.querySelectorAll('details')].find(e=>e.querySelector('pre code'));if(nested)nested.open=true;(nested||source).scrollIntoView({block:'start',behavior:state.profile.reduceMotion?'instant':'smooth'});}else $('#section-practice')?.scrollIntoView({block:'start',behavior:state.profile.reduceMotion?'instant':'smooth'});return;}const text=$('#model-code')?.textContent||'',related=/对端([A-Za-z_]+)\/([A-Za-z_]+\.c)/.exec(text);if(related){const other=practiceData?.projects?.[related[1]]?.files?.find(f=>f.name.endsWith('/'+related[2]));if(other){let panel=$('#legacy-related-source');if(!panel){panel=document.createElement('details');panel.id='legacy-related-source';panel.className='engineering';$('#legacy-process').appendChild(panel);}panel.innerHTML='<summary>对端真实源码 · '+esc(other.name)+'（只读）</summary><div class="reference-code">'+paintCode(other.code)+'</div>';panel.open=true;panel.scrollIntoView({block:'start',behavior:state.profile.reduceMotion?'instant':'smooth'});return;}}const names=text.match(/\b(?:DL_[A-Za-z0-9_]+|gpio_[A-Za-z0-9_]+|pwm_[A-Za-z0-9_]+|motor_[A-Za-z0-9_]+|encoder_[A-Za-z0-9_]+|pi_update|log_[A-Za-z0-9_]+|GPIO[A-Z]|WWDT0|PINCM|delta|error|period)\b/g)||[];
 for(const name of names){const matches=p.files.flatMap(f=>f.code.split('\n').map((line,index)=>({f,line,index}))).filter(x=>x.line.includes(name));const hit=matches.find(x=>!/^\s*(?:static\s+)?(?:void|int|bool|uint\d+_t|float)\s+\w+\s*\(/.test(x.line))||matches[0];if(hit){prepareWorkbench(currentLesson,hit.f.key).then(()=>{const lines=[...document.querySelectorAll('#reference-code .code-line')];lines.forEach(x=>x.classList.remove('ss-source-highlight'));const el=lines[hit.index];el?.classList.add('ss-source-highlight');el?.scrollIntoView({block:'center',behavior:state.profile.reduceMotion?'instant':'smooth'});toast(hit.f.name+' 第'+(hit.index+1)+'行；请同时核对调用上下文。');});return;}}
 $('#workbench')?.scrollIntoView({block:'start',behavior:state.profile.reduceMotion?'instant':'smooth'});
}
function legacyFlow(){
 const m=model,points=[84,322,560,798],events=modelEvents(),event=events[Math.min(m.index,events.length-1)],label=event?.label||'',signals=event?.signals||{};
 if(event?.flow)return legacyFlowResult({...event.flow,why:event.flow.why||event.detail},m.family);
 const routes={gpio:['CPU / 位掩码','DOUT / PINCM','DOE使能','实际引脚'],irq:['外部输入','GPIO事件 / IMASK','NVIC请求','CPU / ISR'],timer:['时钟 / 分频','计数器 / LOAD','零事件','CPU / ISR'],pwm:['时钟 / 计数','比较条件','输出逻辑','PWM引脚'],capture:['输入边沿','硬件捕获计数','CC寄存器','CPU读取'],i2c:['控制机发送与接收','上拉 / 实际线电平','目标机发送与接收','CPU读事务状态'],spi:['发送数据 / TX FIFO','时钟沿 / 发送移位','对端同时移位','双方接收数据'],can:['MCAN消息RAM','收发器 / 仲裁','对端过滤','ACK / 完成'],dma:['Flash源数组','DMA读取动作','SRAM目标数组','CPU检查完成与数据'],adc:['模拟输入 / 采样','逐次逼近 / 比较','结果寄存器','CPU读取'],encoder:['AB输入变化','前后状态检查','方向查表','累计计数'],pi:['计数差 / 速度','CPU计算PI / 限幅','PWM / 电机','运动反馈'],wwdt:['时钟 / 计数','窗口判断','CPU服务 / 违规','重启计数 / 复位'],power:['时钟来源','分频 / 运行策略','CPU等待事件','外设继续 / 停止']};
 let labels=routes[m.family]||routes.gpio,from=0,to=0,actor='等待',data='',kind=null,why=event?.detail||$('#model-detail')?.textContent||'';
 if(m.family==='irq'){
  const stages=[[0,0,'外部器件','高'],[0,1,'外部边沿检测','沿'],[1,2,'GPIO / NVIC','IRQ'],[2,3,'CPU进入ISR','IIDX'],[3,3,'CPU主循环','返回']];[from,to,actor,data]=stages[Math.min(m.index,4)];
 }else if(m.family==='spi'){
  if(label==='未选中'){from=to=0;actor='片选等待';data='CS高';}
  else if(label==='选中目标'){from=0;to=1;actor=['c05','c06'].includes(m.lesson)?'CPU提交 / SPI硬件':'CPU软件SPI';data='CS低';}
  else if(label.startsWith('准备')){from=0;to=1;actor=['c05','c06'].includes(m.lesson)?'两端SPI硬件':'CPU';data='D'+label.match(/D(\d)/)[1];}
  else if(label.startsWith('采样')){from=2;to=3;actor='双方按采样沿锁存';data='采样';}
  else if(label==='释放片选'){from=3;to=3;actor='CPU读取完整接收项';data='字节';}
  else{from=1;to=2;actor='SPI时钟沿 / 移位';data='移位';}
 }else if(m.family==='i2c'){
  const reading=/^目标/.test(label),answer=/ACK|NACK/.test(label),hardware=['c03','c04'].includes(m.lesson);
  if(/空闲/.test(label)){from=to=1;actor='双方释放，上拉电阻建立高电平';data='释放';}
  else if(answer&&/准备/.test(label)){from=reading?0:2;to=1;actor=reading?'控制机准备读后答复':'目标机准备写后答复';data=signals.SDA?'释放':'拉低';}
  else if(answer){from=1;to=reading?2:0;actor=reading?'目标观察控制机的ACK/NACK':'控制机观察目标的ACK/NACK';data=signals.SDA?'NACK':'ACK';}
  else if(/采样/.test(label)){from=1;to=reading?0:2;actor=hardware?'接收方I²C硬件保存当前位':reading?'本机CPU采样输入':'目标机采样输入';data=String(signals.SDA);}
  else if(/START|STOP/.test(label)){from=0;to=1;actor=hardware?'I²C硬件控制总线状态':'CPU控制拉低或释放';data=/STOP/.test(label)?'STOP':'START';}
  else{from=reading?2:0;to=1;actor=reading?'目标机推出一位，控制机释放':'控制机推出一位，目标机释放';data=signals.SDA?'释放':'拉低';}
 }else if(m.family==='can'){
  if(m.lesson==='c07'){
   labels=['CPU / 消息RAM','MCAN内部回环','过滤 / RX buffer','CPU / IRQ'];
   kind=['data','control','data','data','notification','data'][Math.min(m.index,5)];const stages=[[0,0,'CPU写TX buffer','4字节'],[0,1,'CPU提交TX请求','TXreq'],[1,2,'MCAN内部回环','帧'],[2,2,'MCAN过滤并写RX','ID=4'],[2,3,'MCAN请求 / CPU中断','IRQ'],[2,3,'CPU读RAM并比较','payload']];[from,to,actor,data]=stages[Math.min(m.index,5)];
  }else{from=to=1;actor=/空闲/.test(label)?'外部总线空闲':'两节点MCAN / 收发器';data=/空闲/.test(label)?'1':String(signals.总线);why+=' 此段只展开仲裁位，未把CPU写消息RAM、接收过滤或ACK画成同一个动作。';}
 }else if(m.family==='dma'){
  if(m.index>=32){from=2;to=3;actor=m.index===32?'DMA完成事件':'CPU逐项比较';data=m.index===32?'IRQ':'验证';}
  else{from=m.index%2?1:0;to=m.index%2?2:1;actor='DMA CH0';data='32位';}
 }else if(m.family==='encoder'){
  if(m.directionPreview){from=to=0;actor='学习者选择下一次模拟方向';data='准备反向';kind='control';}
  else if(!m.hasEncoderEdge&&m.count===0&&m.index===0){from=to=0;actor='等待新AB边沿';data='起始00';kind='control';}
  else if(m.lesson==='g06'){labels=['AB相输入','QEI硬件解码','硬件方向状态','CPU读取方向'];from=m.justDirectionChanged?2:0;to=m.justDirectionChanged?3:2;actor=m.justDirectionChanged?'CPU处理DIR_CHANGE方向通知':'QEI硬件处理普通边沿';data=m.justDirectionChanged?'方向通知':m.direction>0?'正向':'反向';kind=m.justDirectionChanged?'notification':'signal';}
  else{from=1;to=3;actor=m.lastInvalid?'GPIO中断检查非法变化':'GPIO中断查表计算';data=m.lastInvalid?'不计数':(m.direction>0?'+1':'−1');kind='derived';}
 }else if(m.family==='pwm'){
  const basic=m.lesson==='g04',period=basic?2000:1600,cmp=basic?500:1200,p=m.index%17,cnt=p===16?0:period-1-Math.floor(p*period/16);
  from=p===16?0:1;to=p===16?1:3;actor=p===16?'TIMG0 ZERO / 重装':'TIMG0比较与输出硬件';data=p===16?'ZERO':cnt>cmp?'高':'低';
 }else if(m.family==='timer'){from=(m.index%8===7)?1:0;to=(m.index%8===7)?2:1;actor='所选计数器硬件';data=m.index%8===7?'ZERO':String(7-m.index%8);}
 else if(m.family==='adc'){const step=m.index%16;from=step===0?0:step>=14?2:1;to=step===0?1:step===13?2:step>=14?3:1;actor=step===14?'ADC事件 / CPU中断':step===15?'CPU读取MEM结果':'ADC采样/转换硬件';data=step===0?'采样':step===13?'结果':step===14?'通知':step===15?'MEM读出':'试探';kind=step===0?'signal':step===13||step===15?'data':step===14?'notification':'derived';}
 else if(m.family==='capture'){from=0;to=2;actor='边沿触发硬件锁存';data='时间戳';}
 else if(m.family==='pi'){from=0;to=2;actor='CPU按10ms周期计算';data='PWM';why+=' 当前曲线是完整控制周期的归一化反馈，不是任意阶段依次点亮。';}
 else if(m.family==='wwdt'){const feed=Number($('#model-feed')?.value||300);from=1;to=3;actor=feed>125&&feed<500?'CPU服务被窗口接受':'WWDT违规/超时处理';data=feed>125&&feed<500?'计数重启':'复位';}
 else if(m.family==='power'){from=1;to=3;actor='SYSCTL策略 / 外设时钟域';data=m.index%2?'STOP0':'SLEEP0';}
 else{const stage=m.index%7;[from,to,actor,data]=[[0,0,'CPU初始化','复位'],[0,2,'CPU清DOE','高阻'],[0,1,'CPU预装DOUT','初值'],[0,1,'CPU配置PINCM','复用'],[2,3,'CPU开DOE','驱动'],[1,3,'CPU写输出锁存','低'],[1,3,'CPU写输出锁存','高']][stage];}
 return legacyFlowResult({labels,from,to,actor,data,why,kind},m.family);
}
function legacyFlowResult(flow,family){
 const kind=flow.kind||({dma:'data',encoder:'derived',adc:'derived',pi:'derived',irq:'notification',pwm:'signal',capture:'data',spi:'data',i2c:'signal',can:'signal',timer:'control',power:'control',wwdt:'control'}[family]||'control');
 const from=flow.from??0,to=flow.to??0,points=flow.labels.map((_,i)=>[84+(i%4)*238,110+Math.floor(i/4)*150]);
 for(const index of [from,to,flow.secondary?.from,flow.secondary?.to].filter(x=>x!==undefined))if(!Number.isInteger(index)||!points[index])throw new Error('动画路径端点不存在：'+family+':'+index);
 return {...flow,kind,from,to,points,fromNodeId:family+':'+(flow.nodeIds?.[from]||'node:'+from),toNodeId:family+':'+(flow.nodeIds?.[to]||'node:'+to),fromX:points[from][0],toX:points[to][0],fromY:points[from][1],toY:points[to][1]};
}
function legacyPosition(flow,fraction=0,secondary=false){
 const from=secondary?flow.secondary.from:flow.from,to=secondary?flow.secondary.to:flow.to,a=flow.points[from],b=flow.points[to];
 return [a[0]+(b[0]-a[0])*fraction,a[1]+(b[1]-a[1])*fraction];
}
function legacyLabelLines(text,maxUnits=11.3){const lines=[];let line='',used=0;for(const ch of String(text)){const width=ch.charCodeAt(0)>0x2ff?1:.58;if(used+width>maxUnits&&line){lines.push(line);line='';used=0;}line+=ch;used+=width;}if(line)lines.push(line);return lines;}
function legacyTokenWidth(value){return Math.max(34,Math.min(160,14+[...String(value)].reduce((n,ch)=>n+(ch.charCodeAt(0)>0x2ff?9:5.5),0)));}
function drawModel(){
 drawLegacyModel();if(!model||!$('#legacy-process'))return;
 const flow=legacyFlowState=legacyFlow(),reduced=state.profile.reduceMotion||matchMedia('(prefers-reduced-motion: reduce)').matches,p=reduced?1:legacyFraction*legacyFraction*(3-2*legacyFraction),pos=legacyPosition(flow,p),pinsText=(currentLesson?.pinPlan||[]).map(p=>p.signal+' '+p.pin).slice(0,5).join(' · '),code=$('#model-code')?.textContent||'',kindText={data:'搬运数据',control:'发出控制动作',signal:'信号或电平变化',derived:'根据输入计算新结果',notification:'发送事件通知'}[flow.kind];
 const marker=(id,value,point,color)=>'<g id="'+id+'" transform="translate('+point.join(' ')+')"><rect x="'+(-legacyTokenWidth(value)/2)+'" y="-17" width="'+legacyTokenWidth(value)+'" height="34" rx="'+(flow.kind==='control'?4:17)+'" fill="'+color+'"/><text y="4" text-anchor="middle" fill="#23111b" font-size="9">'+esc(value)+'</text></g>';
 const line=(a,b,color)=>'<path d="M'+a.join(' ')+' L'+b.join(' ')+'" stroke="'+color+'" stroke-width="3" '+(['control','notification'].includes(flow.kind)?'stroke-dasharray="5 4"':'')+'/>';
 const nodes=flow.labels.map((label,i)=>{const lines=legacyLabelLines(label),point=flow.points[i],y=point[1]-90,first=y+35-(lines.length-1)*8;return '<g tabindex="0" role="button" data-legacy-node="'+i+'" aria-label="查看'+esc(label)+'"><title>'+esc(label+'；'+flow.why+'；对应代码：'+code)+'</title><rect x="'+(point[0]-76)+'" y="'+y+'" width="152" height="70" rx="9" fill="'+([flow.from,flow.to,flow.secondary?.from,flow.secondary?.to].includes(i)?'#492333':'#201b25')+'" stroke="'+(i===flow.to?'#ff6088':'#574050')+'"/>'+lines.map((t,n)=>'<text x="'+point[0]+'" y="'+(first+n*16)+'" text-anchor="middle" fill="#e1cbdc" font-size="12">'+esc(t)+'</text>').join('')+'</g>';}).join('');
 const event=modelEvents()[model.index],memory=event?.i2c?.fifo?'<p>FIFO占用：'+event.i2c.fifo.length+'；累计消费 '+event.i2c.readCount+'；累计保存 '+event.i2c.writeCount+'；数组：'+event.i2c.array.map((v,i)=>'['+i+']=0x'+v.toString(16).toUpperCase()).join('，')+'</p>':event?.gpio?'<p>PB22='+event.gpio.pb22+'；蓝灯'+(event.gpio.ledOn?'亮':'灭')+'</p>':event?.spi?.tx!=null?'<p>SCLK='+event.spi.clock+'；tx=0x'+event.spi.tx.toString(16).toUpperCase()+'；rx=0x'+event.spi.rx.toString(16).toUpperCase()+'</p>':event?.logger?'<p>tail='+event.logger.tail+'；head='+event.logger.head+'；本次累计TXDATA写入='+event.logger.writes+'</p>':'';
 const second=flow.secondary?line(flow.points[flow.secondary.from],flow.points[flow.secondary.to],'#75d3d6')+marker('legacy-token-secondary',flow.secondary.data,legacyPosition(flow,p,true),'#75d3d6'):'';
 $('#legacy-process').innerHTML='<div class="legacy-context"><span>'+esc(pinsText||'本课内部资源')+'</span>'+(!practiceFor(currentLesson)&&currentLesson?.sourceFile?'<a class="tag" href="/examples/'+esc(currentLesson.sourceFile)+'" target="_blank" rel="noopener">查看本课完整官方源码 ↗</a>':'<button data-pr="legacy-source">定位本课对应源码 ↗</button>')+'</div><p class="muted">'+esc(kindText)+' · 执行者：'+esc(flow.actor)+'<br>当前：'+esc(flow.labels[flow.from])+' → '+esc(flow.labels[flow.to])+'</p><svg viewBox="0 0 900 '+(Math.ceil(flow.labels.length/4)*150)+'" role="img" aria-label="'+esc(kindText+'；'+flow.actor+'；'+flow.why)+'">'+line(flow.points[flow.from],flow.points[flow.to],'#ff6088')+nodes+marker('legacy-token',flow.data,pos,'#ff668b')+second+'</svg><div id="legacy-inspect" class="ss-inspect" aria-live="polite">悬停、聚焦或点选节点查看解释。</div>'+memory+'<p class="muted" style="font-size:11px">控制、通知、电平、计算和搬运分别标注。状态是当前操作后的结果；移动标记回放本步流向。网页节奏不代表CPU、DMA或模拟电路的真实耗时。</p>';
}
function inspectLegacy(target){const el=target.closest?.('[data-legacy-node]');if(!el||!legacyFlowState)return;const f=legacyFlowState,i=Number(el.dataset.legacyNode);$('#legacy-inspect').textContent=f.labels[i]+'。本步'+(i===f.from?'从这里出发':i===f.to?'到达这里':'未操作此节点')+'；'+f.why;}
document.addEventListener('pointerover',e=>inspectLegacy(e.target));
document.addEventListener('focusin',e=>inspectLegacy(e.target));
document.addEventListener('click',e=>inspectLegacy(e.target));
document.addEventListener('keydown',e=>{if(['Enter',' '].includes(e.key)&&e.target.matches?.('[data-legacy-node]')){e.preventDefault();inspectLegacy(e.target);}});
document.addEventListener('change',e=>{if(!model||!legacyControlIds.includes(e.target.id))return;if(e.target.id==='model-speed'&&modelTimer){legacyPlay();legacyPlay();}legacySchedule();});
document.addEventListener('input',e=>{if(model&&legacyControlIds.includes(e.target.id))legacySchedule();});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&model){if(modelTimer)legacyPlay();else legacyPersist();}});

window.LegacyAnimationTest={snapshot:()=>model?structuredClone(model):null,events:()=>model?structuredClone(modelEvents()):[],flow:()=>model?structuredClone(legacyFlow()):null,isPlaying:()=>!!modelTimer,controls:()=>legacyControls(),step:()=>advanceModel(),back:()=>legacyBack(),start:c=>startLessonAnimation(c),stop:()=>stopLessonAnimation()};
