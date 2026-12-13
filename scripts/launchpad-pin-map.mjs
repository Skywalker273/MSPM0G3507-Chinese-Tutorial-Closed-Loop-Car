// Build spatial pin records from the same official pads used by the visible model.
// Never infer a closed jumper from a photo or merge power rails into GPIO paths.
import assert from 'node:assert/strict';
export function buildPinMap(scene, pins) {
  const components=new Map(scene.components.map(c=>[c.ref,c]));
  const byRef=new Map();
  for(const p of scene.pads){if(!byRef.has(p.ref))byRef.set(p.ref,[]);byRef.get(p.ref).push(p);}
  const mcu=components.get('MSP1'), edges=[];
  const rails=new Set(['173','174','175','140']);
  const headers=new Set(['J1/J3','J2/J4','J101','J12','J26','J27','J28']);
  const selectors=new Set(['J9','J10','J11','J14','J15','J19','J20','J21','J22']);
  for(const c of scene.components){
    const pp=byRef.get(c.ref)||[];
    if(/^R\d+$/.test(c.ref)&&/^RES, 0,/.test(c.description||'')&&pp.length===2){
      edges.push({a:pp[0].net,b:pp[1].net,ref:c.ref,condition:`经${c.ref}（0Ω，${c.fitted?'Rev A已装':'Rev A未焊，须确认装配'}）`,conditional:!c.fitted});
    }
    if(selectors.has(c.ref)&&pp.length===3){
      const center=pp.find(p=>p.pin==='2');
      for(const p of pp.filter(p=>p.pin!=='2'))edges.push({a:center.net,b:p.net,ref:c.ref,condition:`需确认${c.ref}的2–${p.pin}脚跳帽连接`,conditional:true});
    }
  }
  const label=p=>p.ref==='J1/J3'?`${Number(p.pin)<=10?'J1':'J3'}.${p.pin}`:p.ref==='J2/J4'?`${Number(p.pin)<=20?'J2':'J4'}.${p.pin}`:`${p.ref}.${p.pin}`;
  const world=(xy,h)=>[-xy[1]*.08,h*.08,-xy[0]*.08].map(v=>Number(v.toFixed(7)));
  const records=pins.map(pin=>{
    const pad=(byRef.get('MSP1')||[]).find(p=>Number(p.pin)===pin.number);assert(pad,`Missing MSP1.${pin.number}`);
    const delta=[pad.xy[0]-mcu.xy[0],pad.xy[1]-mcu.xy[1]];
    const n=Math.hypot(...delta),direction=[-delta[1]/n,.95,-delta[0]/n];
    const chip={id:`MSP1.${pad.pin}`,label:`芯片第${pad.pin}脚`,ref:'MSP1',pad:pad.pin,padId:pad.id,net:pad.net,xy:pad.xy,heightMm:.2,anchor:world(pad.xy,.2),side:'top',kind:'chip',direction,span:1.65,condition:'主控 MSP1 的真实封装脚位',path:[],conditional:false,source:'Rev A PCB / MSP1焊盘；芯片脚号对应现有64脚档案'};
    const reached=new Map([[pad.net,[]]]),queue=[pad.net];
    while(queue.length){const net=queue.shift(),path=reached.get(net);if(path.length>=2||rails.has(net))continue;
      for(const e of edges){const next=e.a===net?e.b:e.b===net?e.a:null;if(next===null||rails.has(next)||reached.has(next))continue;reached.set(next,[...path,e]);queue.push(next);}
    }
    const targets=[];
    for(const p of scene.pads){
      if(!headers.has(p.ref)||!reached.has(p.net))continue;
      const c=components.get(p.ref),path=reached.get(p.net),bottom=c.side==='BOTTOM'&&c.fitted;
      const h=bottom?-10.14:c.fitted?8.2:.1;
      const conditions=[...path.map(e=>e.condition),!c.fitted?'预留焊孔；Rev A未装排针':'',p.ref==='J101'?'调试器隔离接口，核对跳帽状态':''].filter(Boolean);
      targets.push({id:`${p.ref}:${p.pin}`,label:label(p),ref:p.ref,pad:p.pin,padId:p.id,net:p.net,xy:p.xy,heightMm:h,anchor:world(p.xy,h),side:bottom?'bottom':'top',kind:!c.fitted?'hole':'header',direction:[.28,bottom?-1.6:1.6,p.xy[0]<0?.6:-.6],span:3.1,condition:conditions.join('；')||'与芯片脚同一PCB网络；按实物核对接口',path,conditional:path.some(e=>e.conditional),fitted:!!c.fitted,source:'官方Rev A PCB焊盘与BOM；连接条件按沿途器件逐项保留'});
    }
    targets.sort((a,b)=>Number(a.conditional)-Number(b.conditional)||Number(!a.fitted)-Number(!b.fitted)||(a.ref==='J101'?1:0)-(b.ref==='J101'?1:0)||a.path.length-b.path.length||a.label.localeCompare(b.label,undefined,{numeric:true}));
    // A conditional outlet is inspectable but not the default electrical connection.
    const defaultTarget=targets.find(t=>!t.conditional)||chip;
    const locations=[...targets,chip];
    const note=pin.name==='VCORE'?'专用内核去耦节点，不作为外部供电输出。':pin.name==='PA21'?'保留VREF−与板载接地条件；不要将其他网络的焊孔当作默认直通。':pin.name==='PA23'?'保留VREF+去耦；经未焊电阻的出口不是默认直通。':pin.rules?.find(r=>!/已核对范围|电气范围|同脚复用|数字输入门限|速度也有条件/.test(r.label))?.text||'';
    return {name:pin.name,number:pin.number,type:pin.type,note,defaultTarget:defaultTarget.id,locations};
  });
  assert.equal(records.length,64);assert.equal(new Set(records.map(r=>r.number)).size,64);
  return {schema:1,revision:'MCU098A / Rev A',coordinateSystem:'[-CADy, height, -CADx] * 0.08',source:'资料/LP-MSPM0G3507/mesh-work/board-scene.json',records};
}
