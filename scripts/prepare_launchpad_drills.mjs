import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {fileURLToPath, pathToFileURL} from 'node:url';

const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
export function sampleHole(h) {
  const r=h.d/2, length=h.type===2&&h.width>h.d?h.width-h.d:0;
  const angle=(h.rotation||0)*Math.PI/180, c=Math.cos(angle), s=Math.sin(angle), points=[];
  // 与渲染器使用相同24角点，避免轮廓采样差异成为三角化误差。
  for(let k=0;k<24;k++) {
    const a=k/24*Math.PI*2, dx=Math.cos(a)*r+(Math.cos(a)>=0?length/2:-length/2),dy=Math.sin(a)*r;
    points.push([h.xy[0]+dx*c-dy*s,h.xy[1]+dx*s+dy*c]);
  }
  return points;
}
export function polygonArea(points) {
  let a=0;for(let i=0;i<points.length;i++){const p=points[i],q=points[(i+1)%points.length];a+=p[0]*q[1]-q[0]*p[1];}
  return Math.abs(a)/2;
}
export function pointInPolygon([x,y],points) {
  let inside=false;
  for(let i=0,j=points.length-1;i<points.length;j=i++) {
    const a=points[i],b=points[j];
    if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])inside=!inside;
  }
  return inside;
}
const cross=(a,b)=>a[0]*b[1]-a[1]*b[0];
function intersectionParameter(a,b,c,d) {
  const r=[b[0]-a[0],b[1]-a[1]],s=[d[0]-c[0],d[1]-c[1]],den=cross(r,s);
  if(Math.abs(den)<1e-12)return null;
  const q=[c[0]-a[0],c[1]-a[1]],t=cross(q,s)/den,u=cross(q,r)/den;
  return t>=-1e-10&&t<=1+1e-10&&u>=-1e-10&&u<=1+1e-10?Math.max(0,Math.min(1,t)):null;
}
// 小规模精确边段布尔并集：切开所有交点，去掉被别的多边形覆盖的边，再缝合外环。
export function unionIntersectingPolygons(polygons) {
  const edges=[];
  polygons.forEach((points,pi)=>points.forEach((a,i)=>{
    const b=points[(i+1)%points.length],parameters=[0,1];
    polygons.forEach((other,qi)=>{
      if(qi===pi)return;
      other.forEach((c,j)=>{const d=other[(j+1)%other.length],t=intersectionParameter(a,b,c,d);if(t!==null)parameters.push(t);});
    });
    const ts=[...new Set(parameters.map(t=>+t.toFixed(12)))].sort((a,b)=>a-b);
    for(let j=0;j<ts.length-1;j++) {
      const t0=ts[j],t1=ts[j+1];if(t1-t0<1e-10)continue;
      const mid=a.map((v,k)=>v+(b[k]-v)*(t0+t1)/2);
      if(polygons.some((other,qi)=>qi!==pi&&pointInPolygon(mid,other)))continue;
      edges.push([a.map((v,k)=>v+(b[k]-v)*t0),a.map((v,k)=>v+(b[k]-v)*t1)]);
    }
  }));
  const key=p=>p.map(v=>v.toFixed(8)).join(','),adjacency=new Map();
  edges.forEach(([a],i)=>{const k=key(a);if(!adjacency.has(k))adjacency.set(k,[]);adjacency.get(k).push(i);});
  assert.ok([...adjacency.values()].every(es=>es.length===1),'Thermal slot union has ambiguous outgoing edge');
  const ring=[],used=new Set(),first=key(edges[0][0]);let current=0;
  while(!used.has(current)) {
    used.add(current);const [a,b]=edges[current];ring.push(a);
    if(key(b)===first)break;
    assert.ok(adjacency.has(key(b)),'Cannot stitch thermal slot union');current=adjacency.get(key(b))[0];
  }
  assert.equal(used.size,edges.length,'Thermal slot union has disconnected boundary');
  return ring;
}

export async function prepareDrillContours() {
  const input=path.join(ROOT,'资料','LP-MSPM0G3507','reference-upgrade','render-parts.json');
  const bytes=await fs.readFile(input),parts=JSON.parse(bytes),holes=parts.holes;
  const thermal=holes.map((h,i)=>({h,i})).filter(({h})=>h.type===2&&!h.plated);
  assert.equal(holes.length,407);assert.equal(thermal.length,3);
  const originals=thermal.map(({h})=>sampleHole(h)),ring=unionIntersectingPolygons(originals),ids=new Set(thermal.map(({i})=>i));
  const contours=holes.flatMap((h,i)=>ids.has(i)?[]:[{
    points:sampleHole(h),plated:h.plated,sourceHoleIndices:[i],sourcePadIds:h.sourcePadId===undefined?[]:[h.sourcePadId],
    kind:h.type===2?'slot':'round',ref:h.ref??null,pin:h.pin??null,areaMm2:polygonArea(sampleHole(h))
  }]);
  contours.push({points:ring,plated:false,sourceHoleIndices:[...ids].sort((a,b)=>a-b),sourcePadIds:thermal.map(({h})=>h.sourcePadId),kind:'thermal-isolation-union-slot',ref:'RT1-isolation',pin:null,areaMm2:polygonArea(ring)});
  const xs=originals.flatMap(p=>p.map(q=>q[0])),ys=originals.flatMap(p=>p.map(q=>q[1]));
  const xmin=Math.min(...xs),xmax=Math.max(...xs),ymin=Math.min(...ys),ymax=Math.max(...ys);let mismatches=0;
  for(let i=0;i<181;i++)for(let j=0;j<181;j++){
    const q=[xmin+(xmax-xmin)*(i+.317)/181,ymin+(ymax-ymin)*(j+.719)/181];
    if(pointInPolygon(q,ring)!==originals.some(p=>pointInPolygon(q,p)))mismatches++;
  }
  assert.equal(mismatches,0,'Thermal union changes drilled occupancy');assert.equal(contours.length,405);
  const allIndices=contours.flatMap(c=>c.sourceHoleIndices).sort((a,b)=>a-b);
  assert.deepEqual(allIndices,holes.map((_,i)=>i));
  const result={
    schema:1,units:'mm',sourceHoleCount:407,sourceSlottedHoleCount:5,independentContourCount:405,
    sampling:'Same24 angular samples and capsule formula as launchpad-relief.js holePoints. Global slot rotation includes pad placement.',
    operation:'Union3 overlapping thermal isolation capsules by segment splitting and outer-boundary stitching; remaining404 contours unchanged.',
    generator:'scripts/prepare_launchpad_drills.mjs',sourceRenderPartsSha256:crypto.createHash('sha256').update(bytes).digest('hex'),contours,
    validation:{thermalUnionVertices:ring.length,thermalSourceAreaSumMm2:originals.reduce((s,p)=>s+polygonArea(p),0),thermalUnionAreaMm2:polygonArea(ring),removedOverlapAreaMm2:originals.reduce((s,p)=>s+polygonArea(p),0)-polygonArea(ring),occupancyComparisonPoints:32761,occupancyMismatches:mismatches,allSourceHoleIndicesCoveredOnce:true}
  };
  const output=path.join(path.dirname(input),'drill-contours.json');await fs.writeFile(output,JSON.stringify(result));
  return {output,source:407,independentContours:405,unionVertices:ring.length,removedOverlapAreaMm2:result.validation.removedOverlapAreaMm2,occupancyMismatches:mismatches};
}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url)console.log(JSON.stringify(await prepareDrillContours()));
