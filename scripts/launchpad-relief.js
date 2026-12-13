/* 实物质感层：参考 C:/板子模型，但不显示缺失STEP的占位块。
 * 颜色与丝印来自TI原图；几何使用官方PCB数据和标明来源的封装名义尺寸。
 * 光学参数为外观匹配，不能当作实测BRDF或精密扫描数据。
 */
function buildLaunchpadRelief({THREE, renderer, scene, data, resource, topTexture, bottomTexture}) {
  const parts=data.relief, S=data.scale, {widthMm:w,heightMm:h,thicknessMm:t}=data.board;
  const root=new THREE.Group();root.name='source-backed-pbr-board';scene.add(root);
  const matrix=new THREE.Matrix4().set(0,-S,0,0,0,0,S,0,-S,0,0,0,0,0,0,1);
  const world=(x,y,z)=>new THREE.Vector3(-y*S,z*S,-x*S);
  const audit={nativeBodies:parts.bodies.length,holes:parts.holes.length,slottedHoles:parts.holes.filter(h=>h.type===2).length,qfpLeads:0,connectorContacts:0,excludedStepEnvelopes:61,closedHoleContours:parts.drillContours.contours.length};
  const sampler=document.createElement('canvas');sampler.width=2000;sampler.height=1334;
  const sampleContext=sampler.getContext('2d',{willReadFrequently:true});sampleContext.drawImage(topTexture.image,0,0);
  const pixels=sampleContext.getImageData(0,0,2000,1334).data;
  function uvPixel(x,y,bottom=false){
    const c=data.photos[bottom?'bottom':'top'].calibration, X=x+w/2,Y=y+h/2;
    return [c.px[0]+c.px[1]*X+c.px[2]*Y,c.py[0]+c.py[1]*X+c.py[2]*Y];
  }
  function sample(x,y){const [u,v]=uvPixel(x,y),i=(Math.max(0,Math.min(1333,Math.round(v)))*2000+Math.max(0,Math.min(1999,Math.round(u))))*4;return[pixels[i],pixels[i+1],pixels[i+2]];}
  function texture(cv,colorSpace=THREE.NoColorSpace){const tx=resource(new THREE.CanvasTexture(cv));tx.colorSpace=colorSpace;tx.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());return tx;}
  // 独立金属度/粗糙度：锡焊盘、哑光红阻焊、白色丝印分别响应光照。
  function surfaceMaps(bottom){
    const cv=document.createElement('canvas');cv.width=2000;cv.height=1334;
    const g=cv.getContext('2d');g.fillStyle='rgb(0,174,0)';g.fillRect(0,0,2000,1334);
    const [o]=[uvPixel(0,0,bottom)], ax=uvPixel(1,0,bottom),ay=uvPixel(0,1,bottom);
    g.setTransform(ax[0]-o[0],ax[1]-o[1],ay[0]-o[0],ay[1]-o[1],o[0],o[1]);
    for(const p of parts.pads){
      if(p.size[0]<=0||p.size[1]<=0||!(p.layer==='MULTILAYER'||p.layer===(bottom?'BOTTOM':'TOP')))continue;
      g.save();g.translate(...p.xy);g.rotate(p.rotation*Math.PI/180);g.fillStyle='rgb(0,69,227)';g.beginPath();
      if(p.shape==='ROUND')g.ellipse(0,0,p.size[0]/2,p.size[1]/2,0,0,Math.PI*2);
      else if(g.roundRect)g.roundRect(-p.size[0]/2,-p.size[1]/2,p.size[0],p.size[1],Math.min(p.size[0],p.size[1])*.12);
      else g.rect(-p.size[0]/2,-p.size[1]/2,p.size[0],p.size[1]);
      g.fill();g.restore();
    }
    g.resetTransform();
    const image=g.getImageData(0,0,2000,1334),a=image.data;
    const bump=document.createElement('canvas');bump.width=2000;bump.height=1334;
    const bg=bump.getContext('2d'),grain=bg.createImageData(2000,1334);let seed=3507;
    for(let i=0;i<a.length;i+=4){
      seed=(1664525*seed+1013904223)>>>0;const n=((seed>>>24)/255-.5);
      a[i+1]=Math.max(0,Math.min(255,a[i+1]+n*9));
      const v=128+n*34;grain.data[i]=grain.data[i+1]=grain.data[i+2]=v;grain.data[i+3]=255;
    }
    g.putImageData(image,0,0);bg.putImageData(grain,0,0);
    return {orm:texture(cv),grain:texture(bump)};
  }
  const topMaps=surfaceMaps(false),bottomMaps=surfaceMaps(true);
  const photoMat=(map,maps)=>resource(new THREE.MeshPhysicalMaterial({map,color:0xe3e3e3,metalness:1,metalnessMap:maps.orm,roughness:1,roughnessMap:maps.orm,bumpMap:maps.grain,bumpScale:.00032,clearcoat:.035,clearcoatRoughness:.56,envMapIntensity:.45}));
  const topMat=photoMat(topTexture,topMaps),bottomMat=photoMat(bottomTexture,bottomMaps);
  const material=(settings)=>resource(new THREE.MeshPhysicalMaterial(settings));
  const plastic=material({color:0x202428,roughness:.53,metalness:0,clearcoat:.06,envMapIntensity:.7,bumpMap:topMaps.grain,bumpScale:.0002});
  const ceramic=material({color:0x82674d,roughness:.7,metalness:0,envMapIntensity:.4});
  const silver=material({color:0xc9ced2,metalness:.94,roughness:.23,envMapIntensity:1.1});
  const brush=document.createElement('canvas');brush.width=512;brush.height=256;
  const brushContext=brush.getContext('2d'),brushPixels=brushContext.createImageData(512,256);let brushSeed=432;
  for(let y=0;y<256;y++){brushSeed=(1664525*brushSeed+1013904223)>>>0;const line=(brushSeed>>>24)/255;
    for(let x=0;x<512;x++){const i=(y*512+x)*4;brushSeed=(1664525*brushSeed+1013904223)>>>0;const v=121+line*12+(brushSeed>>>24)/42;brushPixels.data[i]=brushPixels.data[i+1]=brushPixels.data[i+2]=v;brushPixels.data[i+3]=255;}}
  brushContext.putImageData(brushPixels,0,0);const brushTexture=texture(brush);brushTexture.wrapS=brushTexture.wrapT=THREE.RepeatWrapping;brushTexture.repeat.set(8,4);
  const steel=material({color:0xb9c0c5,metalness:.98,roughness:.29,envMapIntensity:1.15,bumpMap:brushTexture,bumpScale:.00006,anisotropy:.35});
  const photoSteel=material({map:topTexture,color:0xffffff,metalness:.94,roughness:.28,envMapIntensity:1.1,bumpMap:brushTexture,bumpScale:.00006,anisotropy:.35});
  const white=material({color:0xdcdad4,roughness:.67,metalness:0,envMapIntensity:.55});
  const dark=material({color:0x030405,roughness:.95,metalness:0});
  const edge=material({color:0x67533c,roughness:.84,metalness:0,bumpMap:topMaps.grain,bumpScale:.0006,envMapIntensity:.35});
  const buckets=new Map();
  function bucket(geometry,materials){
    const g=geometry.index?geometry.toNonIndexed():geometry,groups=g.groups.length?g.groups:[{start:0,count:g.attributes.position.count,materialIndex:0}];
    for(const group of groups){
      const m=Array.isArray(materials)?materials[group.materialIndex]:materials;
      if(!m)continue;
      let b=buckets.get(m);if(!b){b={positions:[],normals:[],uvs:[]};buckets.set(m,b);}
      for(let i=group.start;i<group.start+group.count;i++){
        b.positions.push(g.attributes.position.getX(i),g.attributes.position.getY(i),g.attributes.position.getZ(i));
        b.normals.push(g.attributes.normal.getX(i),g.attributes.normal.getY(i),g.attributes.normal.getZ(i));
        b.uvs.push(g.attributes.uv?.getX(i)||0,g.attributes.uv?.getY(i)||0);
      }
    }
    if(g!==geometry)g.dispose();geometry.dispose();
  }
  function prepare(g,bottom=false){
    const pos=g.attributes.position,uvs=new Float32Array(pos.count*2);
    for(let i=0;i<pos.count;i++){const [u,v]=uvPixel(pos.getX(i),pos.getY(i),bottom);uvs[i*2]=u/2000;uvs[i*2+1]=1-v/1334;}
    g.setAttribute('uv',new THREE.BufferAttribute(uvs,2));g.applyMatrix4(matrix);return g;
  }
  function polygon(points,holes=[]){const sh=new THREE.Shape(points.map(p=>new THREE.Vector2(...p)));for(const pts of holes)if(pts.length>=3)sh.holes.push(new THREE.Path(pts.map(p=>new THREE.Vector2(...p))));return sh;}
  function extrude(shape,z0,z1,cap=topMat,side=plastic,bottom=false,bevel=0){
    const g=new THREE.ExtrudeGeometry(shape,{depth:z1-z0,bevelEnabled:bevel>0,bevelSize:bevel,bevelThickness:bevel,bevelSegments:2,curveSegments:8,steps:1});
    g.translate(0,0,z0);prepare(g,bottom);bucket(g,[cap,side]);
  }
  function box(x,y,z0,dx,dy,dz,mat=plastic){const g=new THREE.BoxGeometry(dx,dy,dz);g.translate(x,y,z0+dz/2);prepare(g);bucket(g,mat);}
  function rect(x,y,dx,dy){return [[x-dx/2,y-dy/2],[x+dx/2,y-dy/2],[x+dx/2,y+dy/2],[x-dx/2,y+dy/2]];}
  function holePoints(hd){
    const r=hd.d/2,slot=hd.type===2&&hd.width>hd.d,length=slot?hd.width-hd.d:0,pts=[];
    const angle=(hd.rotation||0)*Math.PI/180;
    for(let k=0;k<24;k++){const a=k/24*Math.PI*2,dx=Math.cos(a)*r+(Math.cos(a)>=0?length/2:-length/2),dy=Math.sin(a)*r;pts.push([hd.xy[0]+dx*Math.cos(angle)-dy*Math.sin(angle),hd.xy[1]+dx*Math.sin(angle)+dy*Math.cos(angle)]);}
    return pts;
  }
  // 相交的3条热敏隔离槽先做精确二维并集；407源孔对应405个互不相交的洞环。
  const holePolygons=parts.drillContours.contours.map(c=>({hd:{plated:c.plated},points:c.points}));
  // 真正切穿的钻孔/长槽，并保留孔内镀层；不使用黑圆冒充孔。
  const pcbShape=polygon(data.board.outline,holePolygons.map(hp=>hp.points));
  extrude(pcbShape,-t/2,0,topMat,edge);extrude(pcbShape,-t,-t/2,bottomMat,edge,true);
  for(const {hd,points} of holePolygons){
    const positions=[],normals=[],uv=[];
    for(let i=0;i<points.length;i++){
      const p=points[i],q=points[(i+1)%points.length];
      for(const v of [[p[0],p[1],0],[q[0],q[1],0],[p[0],p[1],-t],[p[0],p[1],-t],[q[0],q[1],0],[q[0],q[1],-t]])positions.push(...v);
    }
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));g.computeVertexNormals();prepare(g);bucket(g,hd.plated?steel:edge);
  }
  // 可靠原生低矮器件：丝印与顶面激光字仍从实物照片取样，侧面具有真实体积和接触阴影。
  for(const b of parts.bodies){
    const side=b.category==='capacitor'?ceramic:b.z1-b.z0<.22?silver:plastic;
    extrude(polygon(b.contour,b.holes),Math.max(.015,b.z0),Math.max(.03,b.z1),topMat,side);
  }
  // PM0064A / PDT0128A：封装名义尺寸、0.5/0.4mm节距，真实64+128根鸥翼引脚。
  function qfp(ref,bodySize,bodyHeight,pitch,perSide,span){
    const c=parts.components.find(c=>c.ref===ref),half=bodySize/2,cut=.3,standoff=.1;
    const outline=[[-half,-half],[half,-half],[half,half],[-half+cut,half],[-half,half-cut]];
    const placement=new THREE.Matrix4().makeRotationZ(c.rotation*Math.PI/180);placement.setPosition(c.xy[0],c.xy[1],0);
    const g=new THREE.ExtrudeGeometry(polygon(outline),{depth:bodyHeight,bevelEnabled:true,bevelSize:.035,bevelThickness:.035,bevelSegments:2,steps:1});
    g.translate(0,0,standoff);g.applyMatrix4(placement);prepare(g);bucket(g,[topMat,plastic]);
    const profile=[[half-.12,.29],[half+.2,.29],[span/2-.64,.055],[span/2,.055],[span/2,.17],[span/2-.59,.17],[half+.24,.42],[half-.12,.42]];
    const leadShape=polygon(profile),leadWidth=ref==='MSP1'?.22:.18;
    for(let side=0;side<4;side++)for(let i=0;i<perSide;i++){
      const lead=new THREE.ExtrudeGeometry(leadShape,{depth:leadWidth,bevelEnabled:false,steps:1});
      // 截面(u,height)沿切向宽度拉伸，再旋转到四个边。
      lead.translate(0,0,-leadWidth/2);lead.applyMatrix4(new THREE.Matrix4().set(1,0,0,0,0,0,-1,0,0,1,0,0,0,0,0,1));
      lead.translate(0,(i-(perSide-1)/2)*pitch,0);lead.applyMatrix4(new THREE.Matrix4().makeRotationZ(side*Math.PI/2));lead.applyMatrix4(placement);prepare(lead);bucket(lead,silver);audit.qfpLeads++;
    }
  }
  qfp('MSP1',10,1.4,.5,16,12);qfp('XDS1',14,1,.4,32,16);
  // Micro-B：中空金属屏蔽壳、黑色舌片、5个触点。包络只定位外轮廓，不当作整个灰块。
  const usb=parts.components.find(c=>c.ref==='USB2'),[ux,uy]=usb.bodyCenterMm;
  const front=usb.bboxMm[4],depth=usb.bboxMm[4]-usb.bboxMm[1];
  const outer=[[-3.65,.04],[-3.65,1.8],[-3.12,2.45],[3.12,2.45],[3.65,1.8],[3.65,.04]];
  const inner=[[-3.29,.27],[3.29,.27],[3.29,1.65],[2.92,2.15],[-2.92,2.15],[-3.29,1.65]];
  const shell=new THREE.ExtrudeGeometry(polygon(outer,[inner]),{depth,bevelEnabled:true,bevelSize:.035,bevelThickness:.025,bevelSegments:2,steps:1});
  shell.applyMatrix4(new THREE.Matrix4().set(1,0,0,ux,0,0,-1,front,0,1,0,0,0,0,0,1));prepare(shell);
  const shellFaces=shell.index?shell.toNonIndexed():shell;shellFaces.clearGroups();
  for(let i=0;i<shellFaces.attributes.position.count;i+=3)shellFaces.addGroup(i,3,shellFaces.attributes.normal.getY(i)>.7?0:1);
  bucket(shellFaces,[photoSteel,steel]);if(shellFaces!==shell)shell.dispose();
  box(ux,front-2,.64,5.85,2.75,.44,plastic);box(ux,front-depth+.12,.25,6.5,.2,1.75,dark);
  for(let i=0;i<5;i++){box(ux+(i-2)*.65,front-1.15,1.08,.24,1.55,.065,silver);audit.connectorContacts++;}
  for(const sx of [-1,1])box(ux+sx*3.85,uy,.04,.46,1.35,.14,silver);
  // 所有接插件针位来自真实焊盘，2.54mm与1.27mm间距均保持原样。
  for(const c of parts.connectors){
    const pads=c.pins.filter(p=>p.xy),body=parts.components.find(p=>p.ref===c.ref);if(!pads.length)continue;
    if(c.side==='BOTTOM'){
      const bb=body.bboxMm,shape=polygon(rect((bb[0]+bb[3])/2,(bb[1]+bb[4])/2,bb[3]-bb[0],bb[4]-bb[1]));
      for(const p of pads)shape.holes.push(new THREE.Path(rect(p.xy[0],p.xy[1],.95,.95).map(v=>new THREE.Vector2(...v))));
      extrude(shape,-t-8.51,-t-.05,plastic,plastic,true,.07);
      for(const p of pads){box(p.xy[0],p.xy[1],-t-1.5,.7,.7,.3,dark);for(const dx of [-.31,.31])box(p.xy[0]+dx,p.xy[1],-t-8.15,.12,.5,6.3,silver);audit.connectorContacts++;}
      continue;
    }
    const minX=Math.min(...pads.map(p=>p.xy[0])),maxX=Math.max(...pads.map(p=>p.xy[0])),minY=Math.min(...pads.map(p=>p.xy[1])),maxY=Math.max(...pads.map(p=>p.xy[1]));
    const tiny=/FTSH/.test(c.part),base=tiny?1.4:2.45,pinWidth=tiny?.4:.64,pinHeight=tiny?3.3:c.ref==='J101'?8.15:8.1;
    box((minX+maxX)/2,(minY+maxY)/2,.04,maxX-minX+(tiny?1.3:2.45),maxY-minY+(tiny?1.3:2.45),base,plastic);
    for(const p of pads){box(p.xy[0],p.xy[1],.02,pinWidth,pinWidth,pinHeight,silver);audit.connectorContacts++;}
    if(tiny){
      // 真实5×2细间距调试座，护墙与防呆缺口。
      for(const x of [minX-1,maxX+1])box(x,(minY+maxY)/2,1.4,.35,maxY-minY+2,2.3,plastic);
    }else if(c.ref==='J101'){
      const columns=new Map();for(const p of pads){const key=p.xy[0].toFixed(2);if(!columns.has(key))columns.set(key,[]);columns.get(key).push(p);}
      for(const pp of columns.values())if(pp.length===2){const cx=pp[0].xy[0],cy=(pp[0].xy[1]+pp[1].xy[1])/2,cap=polygon(rect(cx,cy,2.28,4.85));
        for(const p of pp)cap.holes.push(new THREE.Path(rect(p.xy[0],p.xy[1],.75,.75).map(v=>new THREE.Vector2(...v))));
        extrude(cap,2.5,7.65,plastic,plastic);
      }
    }else if(pads.length===2||pads.length===3){
      // 用实物针头亮度决定是否补跳帽，避免把本应裸露的针头全部盖住。
      const ordered=[...pads].sort((a,b)=>a.xy[0]-b.xy[0]||a.xy[1]-b.xy[1]);
      let pair=ordered.slice(0,2);if(pads.length===3){const brightness=p=>sample(...p.xy).reduce((a,b)=>a+b,0);if(brightness(ordered[0])>brightness(ordered[2]))pair=ordered.slice(1);}
      const darkHeads=pair.filter(p=>{const c=sample(...p.xy);return c[0]+c[1]+c[2]<240;}).length;
      if(darkHeads){const cx=(pair[0].xy[0]+pair[1].xy[0])/2,cy=(pair[0].xy[1]+pair[1].xy[1])/2;
        const dx=Math.abs(pair[0].xy[0]-pair[1].xy[0])+2.2,dy=Math.abs(pair[0].xy[1]-pair[1].xy[1])+2.2;
        extrude(polygon(rect(cx,cy,dx,dy)),2.5,7.5,plastic,plastic);
      }
    }
  }
  // 侧向轻触开关：保留源轮廓和照片顶面，外侧白色执行头按照片/原壳体边界细化。
  for(const b of parts.switchBodies){
    extrude(polygon(b.contour,b.holes),.05,3.5,topMat,steel);
    const c=parts.components.find(c=>c.ref===b.ref),bb=c.bboxMm,dx=bb[3]-bb[0],dy=bb[4]-bb[1];
    if(dx<dy){const x=c.xy[0]<0?bb[0]-.2:bb[3]+.2;box(x,c.bodyCenterMm[1],.75,.9,4.3,1.5,white);}
    else{box(c.bodyCenterMm[0],bb[4]+.15,.75,4.3,.9,1.5,white);}
  }
  // 按材质合批，保持大量真实细节的同时控制draw call。
  for(const [mat,b] of buckets){
    const g=resource(new THREE.BufferGeometry());g.setAttribute('position',new THREE.Float32BufferAttribute(b.positions,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(b.normals,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(b.uvs,2));g.computeBoundingSphere();
    const mesh=new THREE.Mesh(g,mat);mesh.castShadow=true;mesh.receiveShadow=true;root.add(mesh);
  }
  // 宽柔光箱环境只影响物理材质反射，不替代真实丝印和器件纹理。
  const envCanvas=document.createElement('canvas');envCanvas.width=1024;envCanvas.height=512;const eg=envCanvas.getContext('2d');
  const gradient=eg.createLinearGradient(0,0,0,512);gradient.addColorStop(0,'#90979b');gradient.addColorStop(.45,'#45494c');gradient.addColorStop(.6,'#15191c');gradient.addColorStop(1,'#090b0d');eg.fillStyle=gradient;eg.fillRect(0,0,1024,512);
  for(const [x,y,r,a] of [[140,130,125,.85],[700,90,150,.7],[850,320,60,.25]]){const gr=eg.createRadialGradient(x,y,0,x,y,r);gr.addColorStop(0,`rgba(255,255,255,${a})`);gr.addColorStop(1,'rgba(255,255,255,0)');eg.fillStyle=gr;eg.fillRect(x-r,y-r,r*2,r*2);}
  const env=texture(envCanvas,THREE.SRGBColorSpace);env.mapping=THREE.EquirectangularReflectionMapping;
  const pmrem=new THREE.PMREMGenerator(renderer),target=resource(pmrem.fromEquirectangular(env));scene.environment=target.texture;pmrem.dispose();
  root.userData={mode:'source-backed-photo-pbr-relief',...audit,materialBatches:buckets.size};
  return root;
}
