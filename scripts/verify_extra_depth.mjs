/* Source-backed depth checks for analog, clock, Flash and RTOS teaching scenes. */
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const read=async file=>fs.readFile(path.join(root,file),'utf8');
const courses=JSON.parse(await read('web/content/course.json'));
const projects=JSON.parse(await read('web/content/practice.json')).projects;
const ctx=vm.createContext({window:{}});vm.runInContext(await read('web/peripheral-scenes.js'),ctx);
const ids=['a04','a05','a06','d02','d05','r01','r02','r03'];
const c=id=>courses.find(c=>c.id===id),events=id=>ctx.window.PeripheralScenes.events(c(id),projects[c(id).practice]);
const source=id=>(projects[c(id).practice]?.files||[]).map(f=>f.code).join('\n')+'\n'+(c(id).sourceCode||'');
const hash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const formalBefore=hash(await read('数据/学习记录.json')),results=[];
function check(name,fn){try{fn();results.push({name,pass:true});console.log('✓ '+name);}catch(error){results.push({name,pass:false,error:error.stack});console.log('✗ '+name+': '+error.message);}}
check('8课每一步有执行者、四个可解释状态及明确路径类型',()=>{
 for(const id of ids){const ev=events(id);assert(ev.length>=6,id+' depth');for(const e of ev){assert.equal(Object.keys(e.signals).length,4,id);assert(Object.values(e.signals).every(v=>v===0||v===1),id);assert(e.code&&e.detail&&e.label,id);assert(['data','control','signal','derived','notification'].includes(e.flow.kind),id);assert(e.flow.labels[e.flow.from]&&e.flow.labels[e.flow.to],id);assert(e.flow.actor&&e.flow.why,id);assert(!/\bNaN\b|\bundefined\b/.test(JSON.stringify(e)),id);}}
});
check('DAC在SYSCFG已使能；目标DATA0写入前不冒称目标输出已建立',()=>{
 const ev=events('a04'),s=source('a04');assert(s.includes('DL_DAC12_FIFO_DISABLED'));assert(s.includes('DL_DAC12_DMA_TRIGGER_DISABLED'));
 assert(/SYSCFG_DL_DAC12_init\(void\)[\s\S]*?DL_DAC12_enable\(DAC0\)/.test(s));
 const write=ev.findIndex(e=>e.code.includes('DL_DAC12_output12'));assert(write>0);assert.equal(ev[write-1].signals.DAC已使能,1);assert.equal(ev[write].signals.目标码已写入,1);assert.equal(ev[write].signals.可观察目标输出,0);
 assert.equal(ev[write].flow.labels[ev[write].flow.to],'DAC码值DATA0');assert(ev[write].code.includes('DATA0'));assert(ev.some(e=>e.detail.includes('1638')));
});
check('比较器先有硬件边沿，再由IIDX/NVIC对应CPU处理；迟滞不伪装ADC值',()=>{
 const ev=events('a05'),s=source('a05');assert(s.includes('DL_COMP_REF_TERMINAL_SELECT_NEG'));assert(s.includes('DL_COMP_ENABLE_CHANNEL_POS'));assert(s.includes('DL_COMP_HYSTERESIS_20'));
 const pending=ev.find(e=>e.signals.比较输出高===1&&e.signals.外设事件待处理===1);assert(pending);assert.equal(pending.signals.CPU执行中断,0);assert.equal(pending.signals.LED输出为低,0);
 const isr=ev.find(e=>e.code.includes('DL_COMP_getPendingInterrupt'));assert(isr);assert.equal(isr.signals.外设事件待处理,0);assert.equal(isr.signals.CPU执行中断,1);assert.equal(isr.signals.LED输出为低,1);
 assert(ev.some(e=>e.code.includes('NVIC_EnableIRQ')&&e.code.includes('DL_SYSCTL_enableSleepOnExit')));assert(ev.some(e=>e.label.includes('迟滞')&&e.signals.比较输出高===1&&e.signals.CPU执行中断===0));
});
check('OPA反馈在使能前接好，正端输入与输出返回负端是两条不同通路',()=>{
 const ev=events('a06'),s=source('a06');assert(s.includes('SYSCFG_DL_OPA_0_init'));assert(s.includes('DL_OPA_MSEL_OPEN'));
 assert.equal(ev[0].signals.放大器使能,0);assert.equal(ev[0].signals.反馈已接通,1);
 const enable=ev.findIndex(e=>e.code.includes('DL_OPA_enable(OPA_0_INST)'));assert(enable>0);assert(ev.slice(0,enable).every(e=>e.signals.反馈已接通===1));
 assert(ev.some(e=>e.flow.kind==='signal'&&e.flow.from===0&&e.flow.to===1));assert(ev.some(e=>e.flow.kind==='signal'&&e.flow.from===2&&e.flow.to===3));assert(ev.some(e=>e.flow.kind==='signal'&&e.flow.from===3&&e.flow.to===1));
 assert(!ev.some(e=>e.code.includes('SYSCFG_DL_OPA_init(')));
});
check('PLL等待周期在切源前；MCLK80MHz与CLKOUT40MHz分开解释',()=>{
 const ev=events('d02'),s=source('d02');assert(s.includes('DL_SYSCTL_FLASH_WAIT_STATE_2'));assert(s.includes('.qDiv                   = 9'));assert(s.includes('#define CPUCLK_FREQ                                                     80000000'));
 const wait=ev.findIndex(e=>e.code.includes('DL_SYSCTL_setFlashWaitState')),switchAt=ev.findIndex(e=>e.code.includes('DL_SYSCTL_setMCLKSource'));assert(wait>=0&&wait<switchAt);
 const clkout=ev.find(e=>e.code.includes('DL_SYSCTL_enableExternalClock'));assert(clkout.detail.includes('40MHz'));assert(clkout.detail.includes('80MHz'));assert(ev.some(e=>e.detail.includes('1250')));assert(ev.some(e=>e.detail.includes('TIMA0')&&e.detail.includes('19530')));
});
check('Flash覆盖8/16/32/64位、逐次解锁、保护恢复及读回和自动比较的区别',()=>{
 const ev=events('d05'),s=source('d05');for(const width of [8,16,32,64]){assert(s.includes('programMemoryFromRAM'+width+'WithECCGenerated'));assert(ev.some(e=>e.code.includes('programMemoryFromRAM'+width+'WithECCGenerated')));}
 assert(ev.some(e=>e.detail.includes('CMDDATA0/1')));assert(ev.some(e=>e.detail.includes('00 EF CD AB 78 56 34 12')));assert(ev.some(e=>e.code.includes('ERROR_64BIT_W')));
 const erased=ev.find(e=>e.signals.擦除已完成===1);assert.equal(erased.signals.扇区允许写入,0);assert(erased.detail.includes('擦除态的直接读出不确定'));assert(erased.detail.includes('BLANKVERIFY'));
 assert(ev.some(e=>e.detail.includes('没有自动逐项比较')&&e.code.includes('__BKPT')));assert(ev.at(-1).code.includes('由调试器读内存'));assert.equal(ev.at(-1).flow.from,2);assert.equal(ev.at(-1).flow.to,3);
});
check('RTOS三课有不同重点，且每个运行状态不让Tx/Rx同时占CPU',()=>{
 const scenes=ids.filter(id=>id.startsWith('r')).map(events);assert.equal(new Set(scenes.map(ev=>ev.map(e=>e.label).join('|'))).size,3);
 for(const [i,ev] of scenes.entries()){const s=source('r0'+(i+1));assert(s.includes('mainQUEUE_LENGTH (1)'));assert(s.includes('sizeof(uint32_t)'));assert(s.includes('pdMS_TO_TICKS(50)'));for(const e of ev)assert(e.signals.Tx运行+e.signals.Rx运行<=1);}
 assert(scenes[0].some(e=>e.code.includes('xTaskCreate')));assert(scenes[0].some(e=>e.detail.includes('R4～R11')));
 assert(scenes[1].some(e=>e.detail.includes('64 00 00 00')));assert(scenes[1].some(e=>e.detail.includes('errQUEUE_FULL')));
 assert(scenes[2].some(e=>e.detail.includes('W+2P')));assert(scenes[2].some(e=>e.detail.includes('目标已过')));assert(scenes[2].some(e=>e.detail.includes('外部中断仍可提前唤醒')));
});
check('Rx短延时后Tx仍就绪，直到Tx再次阻塞才出现Idle可运行',()=>{
 const ev=events('r01'),delayRx=ev.findIndex(e=>e.code.includes('vTaskDelay(xShortBlock)'));assert(delayRx>0);assert.equal(ev[delayRx].signals.Tx运行,1);assert.equal(ev[delayRx].signals.Idle可运行,0);
 assert(ev[delayRx+1].code.includes('vTaskDelayUntil'));assert.equal(ev[delayRx+1].signals.Tx运行,0);assert.equal(ev[delayRx+1].signals.Idle可运行,1);
});
const formalAfter=hash(await read('数据/学习记录.json'));
check('深度检查没有写入正式学习档案',()=>assert.equal(formalAfter,formalBefore));
const report={at:new Date().toISOString(),scope:'源码与离线场景数据审查；不运行浏览器、不连接开发板、不修改固件',passed:results.filter(r=>r.pass).length,total:results.length,results,coverage:ids.map(id=>({id,title:c(id).title,eventCount:events(id).length,source:c(id).sourceFile||c(id).practice})),evidence:{local:['手敲工程/dac_voltage/ti_msp_dl_config.c','手敲工程/comparator/ti_msp_dl_config.c','手敲工程/opa_buffer/ti_msp_dl_config.c','手敲工程/clock_pll/ti_msp_dl_config.c','手敲工程/flash_write/empty.c','实验工程/rtos/kernel/blink_led/main-blinky.c','固件依赖/SDK/source/ti/driverlib/dl_dac12.h','固件依赖/SDK/source/ti/driverlib/dl_comp.h','固件依赖/SDK/source/ti/driverlib/dl_flashctl.c','资料/reference.pdf 第246～247页（PLL）、第594～597页（Flash保护与擦除态）'],officialKernelReference:['https://github.com/FreeRTOS/FreeRTOS-Kernel/blob/V10.5.1/queue.c','https://github.com/FreeRTOS/FreeRTOS-Kernel/blob/V10.5.1/portable/GCC/ARM_CM0/port.c','https://www.freertos.org/Documentation/02-Kernel/04-API-references/02-Task-control/03-xTaskDelayUntil','https://www.freertos.org/Documentation/02-Kernel/02-Kernel-features/07-Lower-power-support']},boundaries:['模拟环路是过程示意，未模拟真实运放/DAC建立时间与负载','PLL/Flash演示成功分支，失败原因与处理在步骤说明中解释','RTOS内核细节为官方通用Cortex-M0移植原理；完整工程的内核版本与FreeRTOSConfig需按SDK核对']};
await fs.writeFile(path.join(root,'验证/模拟时钟与RTOS深度核验.json'),JSON.stringify(report,null,2));console.log(`深度核验 ${report.passed}/${report.total}`);if(report.passed!==report.total)process.exitCode=1;
