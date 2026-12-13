/* Prepare source-backed render details without modifying the reference project.
 * Run: node scripts/prepare_launchpad_materials.mjs
 * All contours are already board-global CAD XY millimetres: never rotate them a second time.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';

const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const REF=String.raw`C:\板子模型\data\board.json`;
const CAD=path.join(ROOT,'资料','LP-MSPM0G3507','mesh-work','board-scene.json');
const OUT=path.join(ROOT,'资料','LP-MSPM0G3507','reference-upgrade','render-parts.json');
const [referenceBytes,cadBytes]=await Promise.all([fs.readFile(REF),fs.readFile(CAD)]);
const reference=JSON.parse(referenceBytes),source=JSON.parse(cadBytes);
const sha256=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const excludedRefs=new Set(['MSP1','XDS1','USB2','J101','J1/J3','J2/J4','J1','J2','J3','J4','S1','S2','S3']);
const componentByRef=new Map(source.components.map(c=>[c.ref,c]));
const fitted=source.components.filter(c=>c.fitted);
const exclusionCounts={missingStepEnvelope:0,dedicatedPart:0,notFitted:0,notTopSurface:0,unreliableOrTallComponent:0,oversizeOrDegenerate:0};
const finitePoint=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite);
function bounds(contour){
  return [Math.min(...contour.map(p=>p[0])),Math.min(...contour.map(p=>p[1])),Math.max(...contour.map(p=>p[0])),Math.max(...contour.map(p=>p[1]))];
}
function area(contour){let a=0;for(let i=0;i<contour.length;i++){const p=contour[i],q=contour[(i+1)%contour.length];a+=p[0]*q[1]-p[1]*q[0];}return Math.abs(a/2);}
const bodies=[];
for(const b of source.componentBodies){
  if(b.isStepEnvelope){exclusionCounts.missingStepEnvelope++;continue;}
  if(excludedRefs.has(b.ref)){exclusionCounts.dedicatedPart++;continue;}
  const c=componentByRef.get(b.ref);
  if(!c?.fitted){exclusionCounts.notFitted++;continue;}
  // This export intentionally contains only above-board low-profile parts. A connector's
  // lower plastic slice is not passed off as a complete connector when its tall pins were excluded.
  if(b.side!=='TOP'||b.minZMm<-.00001||b.maxZMm>3.5+.00001||b.maxZMm-b.minZMm<.015){exclusionCounts.notTopSurface++;continue;}
  if(c.heightMm>3.5+.00001){exclusionCounts.unreliableOrTallComponent++;continue;}
  const contour=b.contour;
  if(!Array.isArray(contour)||contour.length<3||!contour.every(finitePoint))throw Error('Invalid source contour: '+b.ref);
  const bb=bounds(contour),w=bb[2]-bb[0],h=bb[3]-bb[1];
  if(w>6||h>6||area(contour)<.000001){exclusionCounts.oversizeOrDegenerate++;continue;}
  bodies.push({ref:b.ref,componentId:b.componentId,sourceIndex:b.sourceIndex,side:b.side,
    contour,holes:b.holes||[],z0:b.minZMm,z1:b.maxZMm,color:b.color,opacity:b.opacity,
    boundsXY:bb,sourceModelType:b.modelType,isStepEnvelope:false,
    package:c.bom?.package||null,part:c.bom?.partNumber||null,
    category:/^R\d/.test(b.ref)?'resistor':/^C\d/.test(b.ref)?'capacitor':/^L\d/.test(b.ref)?'inductor':/^LED/.test(b.ref)?'led':'other-small-native',
    positionReliability:'official-global-native-contour',heightReliability:'explicit-native-extrusion-range'});
}
const mod360=angle=>((angle%360)+360)%360;
const holes=source.board.holes.map(h=>{
  const output={xy:h.xy,d:h.diameterMm,width:h.widthMm,type:h.type,
    rotation:h.rotation,plated:h.plated,ref:h.ref,pin:h.pin,source:h.source};
  if(h.type===2){
    // board.holes.rotation was exported from the local HOLE rotation only. A slotted
    // pad also carries a board-global pad rotation, which must be composed once.
    const matches=source.pads.filter(p=>p.holeType===h.type&&
      Math.abs(p.xy[0]-h.xy[0])<.00001&&Math.abs(p.xy[1]-h.xy[1])<.00001&&
      Math.abs(p.holeDiameterMm-h.diameterMm)<.00001&&Math.abs(p.holeWidthMm-h.widthMm)<.00001);
    assert.equal(matches.length,1,'Each slot must match exactly one source pad');
    const pad=matches[0];
    output.sourceHoleRotation=pad.holeRotation||0;
    output.sourcePadRotation=pad.rotation||0;
    output.sourceBoardHoleRotation=h.rotation;
    output.sourcePadId=pad.id;
    output.rotation=mod360(output.sourcePadRotation+output.sourceHoleRotation);
    output.rotationBasis='Board-global slot angle = (source pad.rotation + pad.holeRotation) modulo 360; board.holes.rotation alone omits the pad placement angle.';
  }
  return output;
});
const pads=source.pads.map(p=>({id:p.id,ref:p.ref,pin:p.pin,layer:p.layer,xy:p.xy,size:p.sizeMm,
  shape:p.shape,topShape:p.topShape,bottomShape:p.bottomShape,rotation:p.rotation,rot:p.rotation,
  rr:p.roundRectCornerPercent,hole:p.holeDiameterMm,holeWidth:p.holeWidthMm,
  holeType:p.holeType,holeRotation:p.holeRotation,plated:p.plated,net:p.net}));
const components=fitted.map(c=>({id:c.id,ref:c.ref,sourceRef:c.sourceRef,side:c.side,xy:c.xy,
  rotation:c.rotation,height:c.heightMm,heightMm:c.heightMm,footprint:c.footprint,
  part:c.bom?.partNumber||null,package:c.bom?.package||null,manufacturer:c.bom?.manufacturer||null,
  description:c.bom?.description||c.description||'',value:c.bom?.value??null,
  bboxMm:c.bboxMm,bodyCenterMm:c.bodyCenterMm,hasMissingStep:!!c.hasMissingStep,
  declaredHeightStatus:c.heightMm>0?'PCB-library-height-unverified-against-manufacturer':'zero-or-missing-not-a-physical-height'}));
// Keep the original switch source geometry separate from the conservative small-body set.
// These are native PCB-library extrusions, but presently only one four-point prism per switch.
// Their native status does not imply separately modeled actuator, shell, contacts or undercuts.
const switchBodies=source.componentBodies.filter(b=>['S1','S2','S3'].includes(b.ref)&&!b.isStepEnvelope).map(b=>{
  const c=componentByRef.get(b.ref);
  return {ref:b.ref,componentId:b.componentId,sourceIndex:b.sourceIndex,side:b.side,
    contour:b.contour,holes:b.holes||[],z0:b.minZMm,z1:b.maxZMm,color:b.color,opacity:b.opacity,
    boundsXY:bounds(b.contour),sourceModelType:b.modelType,sourceModelName:b.sourceModelName,
    isStepEnvelope:false,projection:b.projection,part:c?.bom?.partNumber||null,
    package:c?.bom?.package||null,footprint:c?.footprint||null,
    positionReliability:'official-global-native-contour',heightReliability:'explicit-native-extrusion-range-not-detail-certified',
    geometryLimitation:'Single native rectangular prism only; no independently modeled metal shell, white actuator, contact pins or mechanical recesses. Retain original contour and cross-board height as source reference, not complete switch detail.'};
});
const connectors=fitted.filter(c=>/^J/.test(c.ref)).map(c=>{
  const cp=pads.filter(p=>p.ref===c.ref);
  return {ref:c.ref,part:c.bom?.partNumber||null,package:c.bom?.package||null,
    manufacturer:c.bom?.manufacturer||null,footprint:c.footprint,side:c.side,xy:c.xy,rotation:c.rotation,
    heightMm:c.heightMm,padCount:cp.length,throughHolePadCount:cp.filter(p=>p.hole>0).length,
    pins:cp.map(p=>({pin:p.pin,xy:p.xy,layer:p.layer,net:p.net})),hasMissingStep:!!c.hasMissingStep};
});
assert.equal(holes.length,407);assert.equal(pads.length,808);
assert.deepEqual(holes.filter(h=>h.type===2).map(h=>h.rotation),[270,270,180,270,270]);
assert.equal(reference.holes.length,holes.length);assert.equal(reference.pads.length,pads.length);
for(const h of holes)assert.ok(reference.holes.some(r=>Math.abs(r.xy[0]-h.xy[0])<.00011&&Math.abs(r.xy[1]-h.xy[1])<.00011&&Math.abs(r.d-h.d)<.00011),'Hole disagrees with local reference');
for(const b of bodies){assert.equal(b.isStepEnvelope,false);assert.ok(!excludedRefs.has(b.ref));assert.ok(b.z0>=-.00001&&b.z1<=3.50001);}
assert.equal(switchBodies.length,3);assert.deepEqual(new Set(switchBodies.map(b=>b.ref)),new Set(['S1','S2','S3']));
for(const b of switchBodies){assert.equal(b.isStepEnvelope,false);assert.ok(b.contour.every(finitePoint));}
const output={
  schema:1,units:'mm',coordinateSystem:{points:'Official board-global centered CAD XY',height:'Board top 0; board bottom -1.6',currentTourWorld:'[-CADy, height, -CADx] * 0.08',warning:'Contours already contain placement and rotation. Apply only one global coordinate conversion.'},
  meta:{product:reference.meta.product,designRevision:source.designRevision,boardName:source.boardName,
    dimensionsMm:[58.42,106.553,1.6],substrate:source.board.substrate,solderMask:source.board.solderMask,
    referenceColors:reference.meta.colors,
    sources:[{file:REF,sha256:sha256(referenceBytes),role:'User-supplied local reference model; independent geometry/quantity cross-check'},
      {file:CAD,sha256:sha256(cadBytes),role:'Canonical unrounded official PCB extraction'}],
    official:reference.meta.source},
  policy:{
    included:'All official drilled holes and pads; all fitted component metadata; only non-STEP native small top-side extrusions with explicit height interval 0..3.5 mm and each XY extent <=6 mm. Tall connector components excluded in full.',
    excludedRefs:[...excludedRefs],excludedBodyCounts:exclusionCounts,
    missingStepLimitation:'61 fitted component bodies have only STEP references/envelopes; those external STEP payloads are absent. No STEP envelope is exported as visible solid geometry. Component height/bbox metadata may contain placeholder or cross-board ranges and must not be treated as verified mechanical geometry.',
    materialLimitation:'Reference sampled colors are appearance references, not measured PBR optical constants. Do not infer metalness of missing-STEP envelopes from their grey display color.',
    holeNotes:'type=2 records are slots. Positions, diameter and width retain official values. Their board-global rotation is corrected by matching the unique source pad (XY/type/diameter/width) and composing pad.rotation + pad.holeRotation modulo 360. board.holes.rotation alone omitted pad placement. Original hole/pad angles are retained as sourceHoleRotation/sourcePadRotation/sourceBoardHoleRotation. Expected five angles: 270,270,180,270,270 degrees.',
    switchBodyNotes:'switchBodies are a separate unmodified export of the S1/S2/S3 non-STEP native source bodies. Each is only one four-point grey prism, spanning -0.700001..3.500001 mm. No detailed metal/white actuator subgeometry is present. The conservative bodies filter is unchanged.',
  },
  holes,pads,components,bodies,switchBodies,connectors,
  counts:{holes:holes.length,slottedHoles:holes.filter(h=>h.type===2).length,pads:pads.length,fittedComponents:components.length,nativeSmallBodies:bodies.length,nativeSmallRefs:new Set(bodies.map(b=>b.ref)).size,excludedBodyCount:source.componentBodies.length-bodies.length,missingStepSourceCount:source.missingSTEP.length,switchBodies:switchBodies.length,fittedConnectors:connectors.length}
};
await fs.mkdir(path.dirname(OUT),{recursive:true});
await fs.writeFile(OUT,JSON.stringify(output));
console.log(JSON.stringify({file:OUT,bytes:Buffer.byteLength(JSON.stringify(output)),counts:output.counts,exclusionCounts},null,2));
