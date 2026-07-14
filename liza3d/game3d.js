// =====================================================================
//  ЛИЗА 3D — большой низкополигональный мир (Three.js)
//  Карта ~10x, шпиц Джесси, мини-карта, активности (огород/лавка/враги),
//  мини-игры = пропуска: открывают регионы карты и активности.
// =====================================================================
import * as THREE from 'three';
import { Reflector } from './vendor/Reflector.js';

const canvas=document.getElementById('c');
// --- профиль качества: мобильные устройства грузятся и рисуются легче ---
const _forceLo = new URLSearchParams(location.search).has('lo');
const isMobile = _forceLo || (matchMedia&&matchMedia('(pointer:coarse)').matches) || /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
const Q = isMobile
  ? { pr:1.3, shadow:1024, sradius:2.5, reflector:false, decorN:150, flower2N:110, grassN:1000, fenceStep:0.08, fogFar:300, aa:false }
  : { pr:2,   shadow:2048, sradius:7,   reflector:true,  decorN:260, flower2N:220, grassN:2600, fenceStep:0.03, fogFar:420, aa:true };
// --- прогресс загрузки (полоса + статус) ---
const _lf=document.getElementById('lfill'), _lp=document.getElementById('lpct'), _ls=document.getElementById('lstat');
function setLoad(p,t){ if(_lf)_lf.style.width=p+'%'; if(_lp)_lp.textContent=Math.round(p)+'%'; if(t&&_ls)_ls.textContent=t; }
const load=(p,t)=>{ setLoad(p,t); return new Promise(r=>setTimeout(r,0)); };
const renderer=new THREE.WebGLRenderer({canvas, antialias:Q.aa, powerPreference:'high-performance'});
renderer.setPixelRatio(Math.min(devicePixelRatio,Q.pr));
renderer.shadowMap.enabled=true; renderer.shadowMap.type=THREE.PCFSoftShadowMap;
renderer.toneMapping=THREE.ACESFilmicToneMapping; renderer.toneMappingExposure=1.08;
renderer.outputColorSpace=THREE.SRGBColorSpace;

const scene=new THREE.Scene();
scene.background=new THREE.Color(0x9ad4f5);
scene.fog=new THREE.Fog(0xa8dcf2, 140, Q.fogFar);

const camera=new THREE.PerspectiveCamera(52, innerWidth/innerHeight, 0.1, 900);
const camOffset=new THREE.Vector3(0,30,38);

const hemi=new THREE.HemisphereLight(0xdcf0ff,0x6a8a4a,1.05); scene.add(hemi);
const sun=new THREE.DirectionalLight(0xfff0d4,1.9); sun.castShadow=true;
sun.shadow.mapSize.set(Q.shadow,Q.shadow); sun.shadow.camera.near=1; sun.shadow.camera.far=400;
const SH=95; sun.shadow.camera.left=-SH; sun.shadow.camera.right=SH; sun.shadow.camera.top=SH; sun.shadow.camera.bottom=-SH;
sun.shadow.bias=-0.0005; sun.shadow.radius=Q.sradius; scene.add(sun); scene.add(sun.target);

const rng=(s=>()=>(s=(s*1103515245+12345)&0x7fffffff)/0x7fffffff)(9876);
function mat(c,o={}){ const {rough,metal,...rest}=o; return new THREE.MeshStandardMaterial({color:c,flatShading:true,roughness:rough??0.95,metalness:metal??0,...rest}); }
function box(w,h,d,c,o){ const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat(c,o)); m.castShadow=true; m.receiveShadow=true; return m; }
function cyl(rt,rb,h,seg,c){ const m=new THREE.Mesh(new THREE.CylinderGeometry(rt,rb,h,seg),mat(c)); m.castShadow=true; m.receiveShadow=true; return m; }
function ico(r,d,c,o){ const m=new THREE.Mesh(new THREE.IcosahedronGeometry(r,d),mat(c,o)); m.castShadow=true; return m; }

// ---------- процедурные текстуры (без внешних файлов) ----------
function canvasTex(draw,size=256,rep=1){ const cv=document.createElement('canvas'); cv.width=cv.height=size; draw(cv.getContext('2d'),size);
  const t=new THREE.CanvasTexture(cv); t.wrapS=t.wrapT=THREE.RepeatWrapping; t.repeat.set(rep,rep); t.colorSpace=THREE.SRGBColorSpace; t.anisotropy=4; return t; }
const grassTex=canvasTex((c,s)=>{ c.fillStyle='#74c247'; c.fillRect(0,0,s,s);
  for(let i=0;i<2600;i++){ c.fillStyle=['#5aa832','#84cf52','#63b23a','#93d85f','#4f9a2e'][Math.floor(Math.random()*5)]; c.fillRect(Math.random()*s,Math.random()*s,1.6,3+Math.random()*3); } },256,70);
const woodTex=canvasTex((c,s)=>{ c.fillStyle='#c08a54'; c.fillRect(0,0,s,s);
  for(let i=0;i<s;i+=9){ c.fillStyle='rgba(90,60,30,.22)'; c.fillRect(0,i,s,2); }
  for(let i=0;i<420;i++){ c.fillStyle='rgba(120,80,45,.35)'; c.fillRect(Math.random()*s,Math.random()*s,Math.random()*34,1); } },128,3);
const roofTex=canvasTex((c,s)=>{ c.fillStyle='#8a4636'; c.fillRect(0,0,s,s);
  for(let y=0;y<s;y+=11){ for(let x=((y/11)%2)*11;x<s;x+=22){ c.fillStyle='rgba(0,0,0,.16)'; c.fillRect(x,y,10,10); } } },128,5);
// окружение — для отражений в воде
const envTex=canvasTex((c,s)=>{ const g=c.createLinearGradient(0,0,0,s); g.addColorStop(0,'#cfeeff'); g.addColorStop(.5,'#9ad4f5'); g.addColorStop(.56,'#cdeec2'); g.addColorStop(1,'#79b34a'); c.fillStyle=g; c.fillRect(0,0,s,s); },256,1);
envTex.mapping=THREE.EquirectangularReflectionMapping; // используется как явный envMap на воде/окнах (не как глобальный свет)

const world=new THREE.Group(); scene.add(world);
const ISLAND=300; // полу-размер (мир 600x600 ≈ в 9x больше прежнего)

// ---------- земляной блок с обрывами ----------
const dirt=new THREE.Mesh(new THREE.BoxGeometry(ISLAND*2,40,ISLAND*2),mat(0x9a6b3f,{rough:1}));
dirt.position.y=-20.5; dirt.receiveShadow=true; world.add(dirt);
for(let i=0;i<3;i++){ const s=new THREE.Mesh(new THREE.BoxGeometry(ISLAND*2+1-i*0.5,4,ISLAND*2+1-i*0.5),mat([0x8a5c34,0x7a4f2c,0x6e4626][i])); s.position.y=-4-i*7; world.add(s); }

// ---------- рельеф ----------
function heightAt(x,z){
  const d=Math.hypot(x,z);
  let h=Math.sin(x*0.015)*Math.cos(z*0.014)*2.6 + Math.sin(x*0.04+z*0.028)*1.1;
  const flat=Math.max(0,1-d/70); h*=(1-flat*0.92);
  const edge=Math.max(Math.abs(x),Math.abs(z));
  if(edge>ISLAND-24) h+=(edge-(ISLAND-24))*0.45;
  return h;
}
const gGeo=new THREE.PlaneGeometry(ISLAND*2,ISLAND*2,90,90); gGeo.rotateX(-Math.PI/2);
const gp=gGeo.attributes.position;
for(let i=0;i<gp.count;i++){ gp.setY(i, heightAt(gp.getX(i),gp.getZ(i))); }
gGeo.computeVertexNormals();
// лёгкая тень в низинах поверх текстуры травы
const colors=[]; const cLow=new THREE.Color(0xbfe0a0), cHigh=new THREE.Color(0xffffff);
for(let i=0;i<gp.count;i++){ const y=gp.getY(i); const t=Math.max(0,Math.min(1,(y+3)/12)); const c=cLow.clone().lerp(cHigh,t); colors.push(c.r,c.g,c.b); }
gGeo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
const ground=new THREE.Mesh(gGeo, new THREE.MeshStandardMaterial({vertexColors:true,map:grassTex,roughness:1}));
ground.receiveShadow=true; world.add(ground);

// ---------- тропинки ----------
const pathMat=new THREE.MeshStandardMaterial({color:0xd8b878,roughness:1,polygonOffset:true,polygonOffsetFactor:-4,polygonOffsetUnits:-4});
// лента-тропинка строится прямо в мире и повторяет рельеф (не проваливается и не наслаивается)
function pathStrip(x1,z1,x2,z2,w){ const dx=x2-x1,dz=z2-z1,len=Math.hypot(dx,dz)||1; const ux=dx/len,uz=dz/len, px=-uz,pz=ux;
  const N=Math.max(2,Math.floor(len/6)), pos=[],idx=[];
  for(let i=0;i<=N;i++){ const u=i/N, cx=x1+dx*u, cz=z1+dz*u, y=heightAt(cx,cz)+0.28;
    pos.push(cx+px*w/2,y,cz+pz*w/2, cx-px*w/2,y,cz-pz*w/2); }
  for(let i=0;i<N;i++){ const a=i*2; idx.push(a,a+1,a+2, a+1,a+3,a+2); }
  const geo=new THREE.BufferGeometry(); geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3)); geo.setIndex(idx); geo.computeVertexNormals();
  const m=new THREE.Mesh(geo,pathMat); m.receiveShadow=true; world.add(m); }
const plaza=new THREE.Mesh(new THREE.CircleGeometry(18,28),pathMat); plaza.rotateX(-Math.PI/2); plaza.position.y=0.28; plaza.receiveShadow=true; world.add(plaza);

// ---------- озеро: НАСТОЯЩЕЕ отражение (Reflector) ----------
let mirror;
if(Q.reflector){ // ПК: настоящее отражение с рябью
  mirror=new Reflector(new THREE.CircleGeometry(46,48), { color:0x5a8ab0, textureWidth:1024, textureHeight:1024, clipBias:0.004 });
  mirror.rotateX(-Math.PI/2); mirror.position.set(-150,0.45,-120); world.add(mirror);
  mirror.material.uniforms.uTime={value:0};
  mirror.material.fragmentShader=mirror.material.fragmentShader
    .replace('varying vec4 vUv;','varying vec4 vUv;\nuniform float uTime;')
    .replace('vec4 base = texture2DProj( tDiffuse, vUv );',
      'vec4 duv = vUv;\n\t\t\tduv.x += sin(vUv.y*30.0 + uTime*2.0)*0.009*vUv.w;\n\t\t\tduv.y += cos(vUv.x*26.0 + uTime*1.6)*0.009*vUv.w;\n\t\t\tvec4 base = texture2DProj( tDiffuse, duv );');
  mirror.material.needsUpdate=true;
} else { // мобильные: дешёвая «отражающая» вода без второго прохода рендера
  mirror=new THREE.Mesh(new THREE.CircleGeometry(46,40), new THREE.MeshStandardMaterial({color:0x3a86d6,roughness:0.08,metalness:0.9,envMap:envTex,envMapIntensity:1.0}));
  mirror.rotateX(-Math.PI/2); mirror.position.set(-150,0.45,-120); world.add(mirror);
}
// лёгкая рябь поверх зеркала
const rippleGeo=new THREE.CircleGeometry(46,40); rippleGeo.rotateX(-Math.PI/2);
const ripple=new THREE.Mesh(rippleGeo, new THREE.MeshStandardMaterial({color:0x4a86c0,transparent:true,opacity:0.26,roughness:0.1,metalness:0.6,envMap:envTex}));
ripple.position.set(-150,0.5,-120); world.add(ripple);
const wv=rippleGeo.attributes.position, wBase=wv.array.slice();
const shore=new THREE.Mesh(new THREE.RingGeometry(46,54,40),mat(0xe6d29a,{rough:1})); shore.rotateX(-Math.PI/2); shore.position.set(-150,0.3,-120); shore.receiveShadow=true; world.add(shore);
const fall=new THREE.Mesh(new THREE.PlaneGeometry(26,42),new THREE.MeshStandardMaterial({color:0x9fe0f5,transparent:true,opacity:0.8,roughness:0.15})); fall.position.set(-196,-18,-120); world.add(fall);
// звёзды и луна (для ночи)
const starGeo=new THREE.BufferGeometry(); { const sp=[]; for(let i=0;i<500;i++){ const th=rng()*6.28, ph=Math.acos(rng()*0.9+0.05), R=380; sp.push(Math.sin(ph)*Math.cos(th)*R, Math.cos(ph)*R*0.6+120, Math.sin(ph)*Math.sin(th)*R); } starGeo.setAttribute('position',new THREE.Float32BufferAttribute(sp,3)); }
const stars=new THREE.Points(starGeo,new THREE.PointsMaterial({color:0xffffff,size:2.4,sizeAttenuation:false,transparent:true,opacity:0})); scene.add(stars);
const moon=new THREE.Mesh(new THREE.SphereGeometry(10,20,16),new THREE.MeshBasicMaterial({color:0xf0f0d8})); moon.visible=false; scene.add(moon);

// ---------- костёр с дымом (светит ночью) ----------
const FIREPOS=[16,10]; const fy=heightAt(FIREPOS[0],FIREPOS[1]);
const campfire=new THREE.Group(); campfire.position.set(FIREPOS[0],fy,FIREPOS[1]); world.add(campfire);
for(let i=0;i<4;i++){ const log=new THREE.Mesh(new THREE.CylinderGeometry(0.4,0.4,4,7),mat(0x6a4a2a)); log.rotation.z=Math.PI/2; log.rotation.y=i*Math.PI/4; log.position.y=0.4; log.castShadow=true; campfire.add(log); }
for(let a=0;a<6;a++){ const s=new THREE.Mesh(new THREE.DodecahedronGeometry(0.55,0),mat(0x8a8a92)); s.position.set(Math.cos(a)*2.6,0.3,Math.sin(a)*2.6); s.castShadow=true; campfire.add(s); }
const flames=[]; for(let i=0;i<3;i++){ const f=new THREE.Mesh(new THREE.ConeGeometry(0.8-i*0.2,2.2-i*0.5,8),new THREE.MeshBasicMaterial({color:[0xff5a20,0xff9a30,0xffe060][i],transparent:true,opacity:0.9})); f.position.y=1.1; campfire.add(f); flames.push(f); }
const fireLight=new THREE.PointLight(0xff7a30,0,42,1.6); fireLight.position.set(FIREPOS[0],fy+3,FIREPOS[1]); world.add(fireLight);
const SMOKE=44, smokeGeo=new THREE.BufferGeometry(), smokePos=new Float32Array(SMOKE*3), smokeAge=new Float32Array(SMOKE);
for(let i=0;i<SMOKE;i++){ smokeAge[i]=rng(); smokePos[i*3]=FIREPOS[0]+(rng()-0.5); smokePos[i*3+1]=fy+2+smokeAge[i]*11; smokePos[i*3+2]=FIREPOS[1]+(rng()-0.5); }
smokeGeo.setAttribute('position',new THREE.Float32BufferAttribute(smokePos,3));
const smoke=new THREE.Points(smokeGeo,new THREE.PointsMaterial({color:0x9a9a9a,size:2.8,transparent:true,opacity:0.3,depthWrite:false})); scene.add(smoke);

// ---------- дождь ----------
const RAIN=1500, rainGeo=new THREE.BufferGeometry(), rainPos=new Float32Array(RAIN*3);
for(let i=0;i<RAIN;i++){ rainPos[i*3]=(rng()-0.5)*170; rainPos[i*3+1]=rng()*110; rainPos[i*3+2]=(rng()-0.5)*170; }
rainGeo.setAttribute('position',new THREE.Float32BufferAttribute(rainPos,3));
const rain=new THREE.Points(rainGeo,new THREE.PointsMaterial({color:0xbcd6e6,size:0.5,transparent:true,opacity:0.55})); rain.visible=false; scene.add(rain);
let weather='clear', weatherT=70+rng()*70, rainF=0;

// ---------- фонарик (предмет-квест) ----------
const flashlight=new THREE.PointLight(0xfff0c0,0,34,1.4); world.add(flashlight);

// ---------- деревья / камни / цветы (покачивание) ----------
const swayTrees=[];
function tree(x,z,s=1){ const g=new THREE.Group(); const tr=cyl(0.6*s,0.9*s,4*s,6,0x7a5230); tr.position.y=2*s; g.add(tr);
  const cols=[0x3f9a3f,0x4aa84a,0x5ab85a]; const crown=new THREE.Group();
  for(let i=0;i<3;i++){ const f=ico((3-i*0.6)*s,0,cols[i%3]); f.position.y=(4.4+i*1.8)*s; crown.add(f); }
  g.add(crown); g.position.set(x,heightAt(x,z),z); g.userData={crown,ph:rng()*6.28}; world.add(g); swayTrees.push(g); return g; }
function rock(x,z,s=1){ const r=new THREE.Mesh(new THREE.DodecahedronGeometry(s,0),mat(0x9a9aa2)); r.position.set(x,heightAt(x,z)+s*0.4,z); r.rotation.set(rng()*3,rng()*3,rng()*3); r.castShadow=true; r.receiveShadow=true; world.add(r); }
function flower(x,z){ const c=[0xff5a7a,0xffd34d,0x7a9aff,0xffffff,0xa06ad8][Math.floor(rng()*5)]; const f=ico(0.45,0,c,{rough:0.6}); f.position.set(x,heightAt(x,z)+0.4,z); world.add(f); }
const LAKE=[-150,-120,54];
function inLake(x,z){ return Math.hypot(x-LAKE[0],z-LAKE[1])<LAKE[2]; }
// заранее посчитаем позиции построек, чтобы декор не наслаивался на них и на тропинки
const HOUSE_XY=[]; for(let i=0;i<20;i++){ const a=i*2.3999632; let r=64+i*9.2,x=Math.cos(a)*r,z=Math.sin(a)*r;
  while(Math.hypot(x-LAKE[0],z-LAKE[1])<LAKE[2]+14){ r+=16; x=Math.cos(a)*r; z=Math.sin(a)*r; } HOUSE_XY.push([x,z]); }
const GARDEN_XY=[]; for(let r=0;r<2;r++) for(let c=0;c<4;c++) GARDEN_XY.push([62+c*9,-38+r*10]);
const SHOP_XY=[115,28];
function segDist(px,pz,ax,az,bx,bz){ const dx=bx-ax,dz=bz-az,L=dx*dx+dz*dz||1; let t=((px-ax)*dx+(pz-az)*dz)/L; t=Math.max(0,Math.min(1,t)); return Math.hypot(px-(ax+dx*t),pz-(az+dz*t)); }
function blocked(x,z){
  if(Math.hypot(x,z)<22) return true;
  for(const [hx,hz] of HOUSE_XY){ if(Math.hypot(x-hx,z-hz)<13) return true; if(segDist(x,z,0,0,hx*0.9,hz*0.9)<5) return true; }
  for(const [gx,gz] of GARDEN_XY){ if(Math.hypot(x-gx,z-gz)<8) return true; }
  if(Math.hypot(x-SHOP_XY[0],z-SHOP_XY[1])<15) return true;
  if(segDist(x,z,0,0,SHOP_XY[0]*0.9,SHOP_XY[1]*0.9)<5) return true;
  return false;
}
// на тропинке ли (для звука шагов)
function onPath(x,z){ if(Math.hypot(x,z)<19) return true;
  for(const [hx,hz] of HOUSE_XY) if(segDist(x,z,0,0,hx*0.9,hz*0.9)<2.6) return true;
  return false; }
await load(30,'🌳 Сажаем деревья и цветы…');
for(let i=0;i<Q.decorN;i++){ const x=(rng()*2-1)*(ISLAND-14), z=(rng()*2-1)*(ISLAND-14);
  if(!(inLake(x,z)||blocked(x,z))){ const r=rng(); if(r<0.5) tree(x,z,0.9+rng()*0.9); else if(r<0.68) rock(x,z,0.7+rng()*1.6); else flower(x,z); }
  if(i%50===49) await load(30+(i/Q.decorN)*14,'🌳 Сажаем деревья и цветы…'); }
for(let i=0;i<Q.flower2N;i++){ const x=(rng()*2-1)*(ISLAND-10), z=(rng()*2-1)*(ISLAND-10); if(!(inLake(x,z)||blocked(x,z))) flower(x,z); }

// ---------- трава (инстансы, покачивание в вершинном шейдере) ----------
const grassUniforms={uTime:{value:0}};
const blade1=new THREE.PlaneGeometry(0.32,1.5,1,3), blade2=new THREE.PlaneGeometry(0.32,1.5,1,3); blade2.rotateY(Math.PI/2);
const bladeGeo=(function(){ const g=new THREE.BufferGeometry();
  const p1=blade1.attributes.position.array, p2=blade2.attributes.position.array; const pos=new Float32Array(p1.length+p2.length); pos.set(p1); pos.set(p2,p1.length);
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3)); const i1=[...blade1.index.array], i2=[...blade2.index.array].map(v=>v+blade1.attributes.position.count); g.setIndex(i1.concat(i2)); return g; })();
bladeGeo.translate(0,0.75,0); bladeGeo.computeVertexNormals();
const grassMat=new THREE.MeshStandardMaterial({color:0x62b23a,side:THREE.DoubleSide,roughness:1});
grassMat.onBeforeCompile=sh=>{ sh.uniforms.uTime=grassUniforms.uTime;
  sh.vertexShader='uniform float uTime;\n'+sh.vertexShader.replace('#include <begin_vertex>',
    '#include <begin_vertex>\n float gph=instanceMatrix[3].x*0.5+instanceMatrix[3].z*0.5;\n float gy=transformed.y;\n transformed.x+=sin(uTime*1.6+gph)*0.22*gy;\n transformed.z+=cos(uTime*1.3+gph)*0.12*gy;'); };
await load(46,'🌱 Стелем траву…');
const GRASSN=Q.grassN, grass=new THREE.InstancedMesh(bladeGeo,grassMat,GRASSN); grass.receiveShadow=true;
{ const m=new THREE.Matrix4(), q=new THREE.Quaternion(), sc=new THREE.Vector3(), pos=new THREE.Vector3(); let n=0;
  for(let i=0;i<GRASSN*4 && n<GRASSN;i++){ const x=(rng()*2-1)*(ISLAND-16), z=(rng()*2-1)*(ISLAND-16); if(inLake(x,z)||blocked(x,z)) continue;
    q.setFromAxisAngle(new THREE.Vector3(0,1,0),rng()*6.28); const s=0.7+rng()*0.8; sc.set(s,0.8+rng()*0.8,s); pos.set(x,heightAt(x,z),z);
    m.compose(pos,q,sc); grass.setMatrixAt(n++,m); }
  grass.count=n; grass.instanceMatrix.needsUpdate=true; }
world.add(grass);

// ---------- домики-локации (8, разбросаны по большой карте) ----------
const HOUSE_COLORS=[0xd08a5a,0xc86a6a,0x6a8ac8,0x8ac86a,0xc8a86a,0xb06ad0,0x6ac8c8,0xd0c86a,0xd06a9a,0x7ac89a];
const LOC_NAMES=['Приезд на дачу','Кладовая варенья','Хитрая калитка','Гнев бабушки','Во дворе Волкодав','Побег от Волкодава','Банки тёти Гали','Оборона грядки','Погреб дяди Паши','Соленья тёти Гали','Сапоги дяди Паши','Ночной лабиринт','Брёвна дяди Паши','Тройная оборона','Сбор под градом','Ярость дяди Паши','Гонка по забору','Тёмные катакомбы','Последний рубеж','ФИНАЛ: Волкодав'];
const houses=[];
const roofCols=[0x8a4636,0x486a8a,0x487a44,0x8a6a2a,0x6a4a7a];
function house(x,z,color,idx){ const g=new THREE.Group(); const style=idx%5;
  const woodMat=new THREE.MeshStandardMaterial({map:woodTex,color,roughness:0.9});
  const roofMat=new THREE.MeshStandardMaterial({map:roofTex,color:roofCols[idx%5],roughness:0.9});
  const bw=8+(idx%3)*1.3, bd=8+((idx+1)%3)*1.3, bh=6+(style===3?4:style===2?2:0);
  const base=new THREE.Mesh(new THREE.BoxGeometry(bw,bh,bd),woodMat); base.position.y=bh/2; base.castShadow=base.receiveShadow=true; g.add(base);
  let topY=bh;
  if(style===2){ const slab=new THREE.Mesh(new THREE.BoxGeometry(bw+0.6,0.8,bd+0.6),roofMat); slab.position.y=bh+0.4; slab.castShadow=true; g.add(slab);
    const par=new THREE.Mesh(new THREE.BoxGeometry(bw+0.6,1.3,0.5),roofMat); par.position.set(0,bh+1.1,bd/2+0.3); g.add(par); topY=bh+1.6; }
  else if(style===1){ const roof=new THREE.Mesh(new THREE.ConeGeometry(bw*0.74,4.4,4),roofMat); roof.rotation.y=Math.PI/4; roof.scale.z=1.5; roof.position.y=bh+2.2; roof.castShadow=true; g.add(roof); topY=bh+4.4; }
  else { const roof=new THREE.Mesh(new THREE.ConeGeometry(bw*0.82,4.8,4),roofMat); roof.rotation.y=Math.PI/4; roof.position.y=bh+2.4; roof.castShadow=true; g.add(roof); topY=bh+4.8;
    if(style===3){ const ch=new THREE.Mesh(new THREE.BoxGeometry(1.3,3.4,1.3),woodMat); ch.position.set(bw*0.24,bh+3,-bd*0.2); ch.castShadow=true; g.add(ch); } }
  const door=new THREE.Mesh(new THREE.BoxGeometry(2.6,4.2,0.4),new THREE.MeshStandardMaterial({color:0x5a3a22,roughness:0.8})); door.position.set(0,2.1,bd/2+0.06); g.add(door);
  const winMat=new THREE.MeshStandardMaterial({color:0x9fd0f0,roughness:0.15,metalness:0.5,envMap:envTex,envMapIntensity:1});
  const wy=Math.min(bh-1.6,4.2), w1=new THREE.Mesh(new THREE.BoxGeometry(1.9,1.9,0.3),winMat); w1.position.set(-bw*0.28,wy,bd/2+0.06); g.add(w1); const w2=w1.clone(); w2.position.x=bw*0.28; g.add(w2);
  if(style===0||style===4){ const porch=new THREE.Mesh(new THREE.BoxGeometry(bw*0.72,0.4,3),roofMat); porch.position.set(0,bh*0.56,bd/2+1.6); porch.castShadow=true; g.add(porch);
    const p1=new THREE.Mesh(new THREE.CylinderGeometry(0.25,0.25,bh*0.56,6),woodMat); p1.position.set(-bw*0.28,bh*0.28,bd/2+2.9); g.add(p1); const p2=p1.clone(); p2.position.x=bw*0.28; g.add(p2); }
  // уличный фонарь у входа — зажигается ночью
  const lx=bw/2+1.5, lz=bd/2+0.4;
  const post=new THREE.Mesh(new THREE.CylinderGeometry(0.15,0.2,5.2,7),new THREE.MeshStandardMaterial({color:0x2c2c30,roughness:0.6})); post.position.set(lx,2.6,lz); post.castShadow=true; g.add(post);
  const shade=new THREE.Mesh(new THREE.ConeGeometry(0.72,0.6,8),new THREE.MeshStandardMaterial({color:0x33333a})); shade.position.set(lx,5.7,lz); g.add(shade);
  const bulb=new THREE.Mesh(new THREE.SphereGeometry(0.5,12,10),new THREE.MeshStandardMaterial({color:0xfff0b8,emissive:0xffca50,emissiveIntensity:0})); bulb.position.set(lx,5.15,lz); g.add(bulb);
  const ring=new THREE.Mesh(new THREE.TorusGeometry(1.6,0.24,8,20),new THREE.MeshStandardMaterial({color:0xffd34d,emissive:0xffa000,emissiveIntensity:0.6}));
  ring.position.y=topY+2.6; ring.rotation.x=Math.PI/2; g.add(ring);
  const gy=heightAt(x,z); g.position.set(x,gy,z); world.add(g);
  houses.push({group:g,ring,bulb,x,z,gy,idx,name:LOC_NAMES[idx],color,topY}); }
// 20 домиков — по заранее посчитанным позициям
await load(60,'🏡 Строим домики…');
for(let i=0;i<20;i++){ const [x,z]=HOUSE_XY[i]; house(x,z,HOUSE_COLORS[i%HOUSE_COLORS.length],i); pathStrip(0,0,x*0.9,z*0.9,4.2); if(i%5===4) await load(60+(i/20)*14,'🏡 Строим домики…'); }
// маяк-луч над текущей целью
const beacon=new THREE.Mesh(new THREE.CylinderGeometry(1.6,2.4,50,16,1,true), new THREE.MeshBasicMaterial({color:0xffe27a,transparent:true,opacity:0.22,side:THREE.DoubleSide,depthWrite:false}));
beacon.position.y=25; world.add(beacon);
// стрелка-подсказка над Лизой — показывает, куда бежать (остриём вниз-вперёд)
const guide=new THREE.Group(); const gmat=new THREE.MeshBasicMaterial({color:0xffd020});
const gInner=new THREE.Group();
const gShaft=new THREE.Mesh(new THREE.CylinderGeometry(0.3,0.3,2.2,8),gmat); gShaft.position.y=0.3; gInner.add(gShaft);
const gTip=new THREE.Mesh(new THREE.ConeGeometry(0.95,1.8,10),gmat); gTip.position.y=2.0; gInner.add(gTip);
gInner.rotation.x=Math.PI/2+0.55; guide.add(gInner);
guide.visible=false; world.add(guide);

// ---------- АКТИВНОСТИ ----------
// огород: грядки (вскопать -> посадить -> вырасти -> собрать)
const gardens=[];
function gardenBed(x,z){ const g=new THREE.Group();
  const soil=box(6,0.8,6,0x6a4a2a); soil.position.y=0.4; g.add(soil);
  const plants=new THREE.Group(); g.add(plants);
  g.position.set(x,heightAt(x,z),z); world.add(g);
  const bed={group:g,soil,plants,x,z,state:'wild',grow:0}; gardens.push(bed); return bed; }
// 8 грядок сеткой 2x4
let _gx=0,_gz=0; for(let r=0;r<2;r++) for(let c=0;c<4;c++){ const x=62+c*9, z=-38+r*10; gardenBed(x,z); _gx+=x; _gz+=z; }
const GCEN=[_gx/gardens.length, _gz/gardens.length];
const gardenSign=box(1,5,1,0x8a5a2c); { const sx=GCEN[0]-16, sz=GCEN[1]+2; gardenSign.position.set(sx,heightAt(sx,sz)+2.5,sz); world.add(gardenSign);
  const plate=box(7,2.4,0.4,0x6a4a2a); plate.position.set(sx,heightAt(sx,sz)+5,sz); world.add(plate);
  const fence=box(0.4,2,20,0x8a5a2c); fence.position.set(GCEN[0]-19,heightAt(GCEN[0]-19,GCEN[1])+1,GCEN[1]); world.add(fence); }
pathStrip(0,0,GCEN[0]*0.9,GCEN[1]*0.9,5);

// лавка (купить/продать)
let shopObj=null;
{ const x=115,z=28,g=new THREE.Group();
  const base=box(10,5,7,0xb06a4a); base.position.y=2.5; g.add(base);
  const roof=box(12,1,9,0x7a4030); roof.position.y=5.4; g.add(roof);
  for(let i=0;i<6;i++){ const c=box(2,3,0.5,i%2?0xffffff:0xd84a4a); c.position.set(-5+i*2,4,4.6); g.add(c); }
  const counter=box(11,1.4,1.6,0x8a5a34); counter.position.set(0,2.4,5); g.add(counter);
  g.position.set(x,heightAt(x,z),z); world.add(g);
  shopObj={group:g,x,z}; pathStrip(0,0,x*0.92,z*0.92,6); }

// враги — волки (органичная низкополигональная модель, не «квадратные»)
const enemies=[];
function makeWolf(x,z){ const g=new THREE.Group();
  const fur=0x8a8b93, fur2=0x6f7079;
  const sm=(geo,c,o={})=>{ const m=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color:c,roughness:o.rough??0.85,metalness:0})); m.castShadow=true; return m; };
  const body=sm(new THREE.CapsuleGeometry(1.05,2.4,6,12),fur); body.rotation.z=Math.PI/2; body.position.set(0,2.1,0); g.add(body);
  const chest=sm(new THREE.SphereGeometry(1.15,14,12),fur); chest.scale.set(1,1,0.95); chest.position.set(1.4,2.0,0); g.add(chest);
  const neck=sm(new THREE.CylinderGeometry(0.7,0.95,1.3,10),fur); neck.rotation.z=-0.7; neck.position.set(2.2,2.7,0); g.add(neck);
  const head=sm(new THREE.SphereGeometry(0.85,14,12),fur); head.scale.set(1.15,0.95,0.95); head.position.set(3.1,3.3,0); g.add(head);
  const snout=sm(new THREE.ConeGeometry(0.42,1.4,10),fur2); snout.rotation.z=-Math.PI/2; snout.position.set(4.0,3.05,0); g.add(snout);
  const nose=sm(new THREE.SphereGeometry(0.17,8,8),0x1c1c1c); nose.position.set(4.65,3.05,0); g.add(nose);
  const earL=sm(new THREE.ConeGeometry(0.34,0.95,5),fur2); earL.position.set(2.75,4.15,0.42); earL.rotation.x=-0.2; g.add(earL); const earR=earL.clone(); earR.position.z=-0.42; earR.rotation.x=0.2; g.add(earR);
  const eyeMat=new THREE.MeshStandardMaterial({color:0xffc23a,emissive:0xaa6600,emissiveIntensity:0.5});
  const eL=new THREE.Mesh(new THREE.SphereGeometry(0.14,8,8),eyeMat); eL.position.set(3.7,3.5,0.34); g.add(eL); const eR=eL.clone(); eR.position.z=-0.34; g.add(eR);
  const legs={};
  for(const [k,dx,dz] of [['fl',1.5,0.62],['fr',1.5,-0.62],['bl',-1.35,0.62],['br',-1.35,-0.62]]){ const leg=sm(new THREE.CapsuleGeometry(0.27,1.5,4,8),fur2); leg.position.set(dx,1.0,dz); g.add(leg); legs[k]=leg; }
  const tail=sm(new THREE.CapsuleGeometry(0.42,1.7,5,10),fur); tail.position.set(-2.5,2.7,0); tail.rotation.z=0.8; g.add(tail);
  g.scale.setScalar(0.9); g.position.set(x,heightAt(x,z),z); world.add(g);
  const w={group:g,x,z,cool:0,flee:0,growl:0,ph:rng()*6.28,seed:rng()*10,type:'wolf',legs,tail}; enemies.push(w); return w; }
const WOLF_POS=[[-95,-105],[-120,-80],[-80,-135],[-135,-120]];
WOLF_POS.forEach(p=>makeWolf(p[0],p[1]));

// заборчик по краю
await load(78,'🚧 Ставим забор…');
for(let a=0;a<Math.PI*2;a+=Q.fenceStep){ const x=Math.cos(a)*(ISLAND-6), z=Math.sin(a)*(ISLAND-6); const p=box(0.6,3,0.6,0xcaa06a); p.position.set(x,heightAt(x,z)+1.5,z); world.add(p); }
await load(86,'🧑 Зовём Лизу, Джесси и жителей…');

// ---------- персонаж Лиза ----------
function makeGirl(){
  const g=new THREE.Group();
  const skin=0xffd9b3, dressC=0xff5e9a, dress2=0xff8ab8, hairC=0x6e4321;
  const sm=(geo,c,o={})=>{ const m=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color:c,roughness:o.rough??0.78,metalness:0,flatShading:!!o.flat})); m.castShadow=true; return m; };
  // ботиночки
  const shoeL=sm(new THREE.SphereGeometry(0.42,10,8),0x8a2f4a); shoeL.scale.set(1,0.6,1.35); shoeL.position.set(-0.42,0.28,0.12); g.add(shoeL);
  const shoeR=shoeL.clone(); shoeR.position.x=0.42; g.add(shoeR);
  // ножки-носочки
  const legL=sm(new THREE.CylinderGeometry(0.27,0.31,1.3,10),0xfff2f4); legL.position.set(-0.42,1.1,0); g.add(legL);
  const legR=legL.clone(); legR.position.x=0.42; g.add(legR);
  // юбка + оборка
  const skirt=sm(new THREE.ConeGeometry(1.5,2.0,16,1,true),dressC); skirt.position.y=2.5; g.add(skirt);
  const trim=sm(new THREE.TorusGeometry(1.42,0.13,8,22),dress2); trim.rotation.x=Math.PI/2; trim.position.y=1.6; g.add(trim);
  // корсаж + воротничок
  const torso=sm(new THREE.CylinderGeometry(0.6,0.82,1.25,14),dressC); torso.position.y=3.2; g.add(torso);
  const collar=sm(new THREE.TorusGeometry(0.5,0.1,8,18),0xffffff); collar.rotation.x=Math.PI/2; collar.position.y=3.78; g.add(collar);
  // ручки с ладошками
  const armL=new THREE.Group(); const up=sm(new THREE.CylinderGeometry(0.19,0.22,1.3,8),dressC); up.position.y=-0.5; armL.add(up);
  const fore=sm(new THREE.CylinderGeometry(0.16,0.19,0.7,8),skin); fore.position.y=-1.25; armL.add(fore);
  const hand=sm(new THREE.SphereGeometry(0.24,10,8),skin); hand.position.y=-1.7; armL.add(hand);
  armL.position.set(-0.8,3.7,0); armL.rotation.z=0.22; g.add(armL);
  const armR=armL.clone(); armR.position.x=0.8; armR.rotation.z=-0.22; g.add(armR);
  // шея + голова
  const neck=sm(new THREE.CylinderGeometry(0.22,0.24,0.4,8),skin); neck.position.y=4.05; g.add(neck);
  const head=sm(new THREE.SphereGeometry(1.02,22,18),skin); head.scale.set(1,1.06,0.98); head.position.y=4.95; g.add(head);
  // румяна
  const blush=x=>{ const b=sm(new THREE.SphereGeometry(0.2,8,8),0xff9aa8); b.scale.set(1,0.55,0.4); b.position.set(x,4.72,0.84); g.add(b); };
  blush(-0.52); blush(0.52);
  // глаза (белок + зрачок + блик)
  const eyes=[];
  const eye=x=>{ const w=sm(new THREE.SphereGeometry(0.21,14,14),0xffffff); w.scale.set(0.72,1,0.55); w.position.set(x,4.98,0.86); w.userData.by=w.scale.y; g.add(w); eyes.push(w);
    const p=sm(new THREE.SphereGeometry(0.13,12,12),0x4a3326); p.scale.set(1,1,0.6); p.position.set(x,4.96,0.98); p.userData.by=p.scale.y; g.add(p); eyes.push(p);
    const hl=sm(new THREE.SphereGeometry(0.045,6,6),0xffffff); hl.position.set(x+0.05,5.05,1.02); g.add(hl); };
  eye(-0.37); eye(0.37);
  // бровки, носик, улыбка
  const brow=(x,s)=>{ const b=sm(new THREE.BoxGeometry(0.26,0.06,0.08),hairC); b.position.set(x,5.32,0.88); b.rotation.z=s*0.16; g.add(b); };
  brow(-0.37,1); brow(0.37,-1);
  const nose=sm(new THREE.SphereGeometry(0.07,6,6),0xffc7a0); nose.position.set(0,4.78,0.98); g.add(nose);
  const smile=sm(new THREE.TorusGeometry(0.22,0.038,8,16,Math.PI),0xc65a68); smile.rotation.z=Math.PI; smile.position.set(0,4.6,0.9); g.add(smile);
  // волосы: затылок (не закрывает лицо) + чёлка-корона + боковые пряди + хвостики
  const hair=sm(new THREE.SphereGeometry(1.12,18,16),hairC); hair.scale.set(1.05,1.02,0.9); hair.position.set(0,5.0,-0.22); g.add(hair);
  const bangs=sm(new THREE.SphereGeometry(1.07,18,12,0,Math.PI*2,0,Math.PI*0.55),hairC); bangs.position.set(0,5.2,0.02); g.add(bangs);
  const lockL=sm(new THREE.CapsuleGeometry(0.27,1.0,4,8),hairC); lockL.position.set(-0.92,4.55,0.32); g.add(lockL);
  const lockR=lockL.clone(); lockR.position.x=0.92; g.add(lockR);
  const pig=x=>{ const tie=sm(new THREE.TorusGeometry(0.24,0.1,8,16),0xff5e9a); tie.rotation.y=Math.PI/2; tie.position.set(x,5.15,-0.15); g.add(tie);
    const t1=sm(new THREE.SphereGeometry(0.5,12,10),hairC); t1.scale.set(0.85,1.3,0.85); t1.position.set(x*1.4,4.7,-0.2); g.add(t1);
    const t2=sm(new THREE.SphereGeometry(0.34,10,8),hairC); t2.position.set(x*1.55,3.95,-0.25); g.add(t2); };
  pig(-1.02); pig(1.02);
  g.userData={legL,legR,armL,armR,eyes}; return g;
}
// ---------- шпиц Джесси ----------
function makeSpitz(){ const g=new THREE.Group();
  const fur=0xf0e0c0, fur2=0xe8c088;
  const body=ico(1.5,1,fur); body.scale.set(1.3,1.05,1.1); body.position.y=1.5; g.add(body);
  const chest=ico(1.0,1,0xfff4e0); chest.position.set(1.0,1.4,0); g.add(chest);
  const head=ico(1.15,1,fur); head.position.set(1.7,2.5,0); g.add(head);
  const ruff=ico(1.35,0,0xfff4e0); ruff.scale.set(0.8,1,1); ruff.position.set(1.2,2.1,0); g.add(ruff); // пушистый воротник
  const snout=new THREE.Mesh(new THREE.ConeGeometry(0.5,0.9,8),mat(fur2)); snout.rotation.z=-Math.PI/2; snout.position.set(2.7,2.4,0); g.add(snout);
  const nose=ico(0.22,0,0x222); nose.position.set(3.15,2.4,0); g.add(nose);
  const earL=new THREE.Mesh(new THREE.ConeGeometry(0.5,1,6),mat(fur2)); earL.position.set(1.5,3.5,0.55); g.add(earL); const earR=earL.clone(); earR.position.z=-0.55; g.add(earR);
  const eL=ico(0.15,0,0x222); eL.position.set(2.35,2.7,0.45); g.add(eL); const eR=eL.clone(); eR.position.z=-0.45; g.add(eR);
  for(const [dx,dz] of [[0.9,0.6],[0.9,-0.6],[-0.7,0.6],[-0.7,-0.6]]){ const l=box(0.55,1.2,0.55,fur2); l.position.set(dx,0.6,dz); g.add(l); }
  const tail=ico(1.0,1,fur); tail.scale.set(0.7,1.1,0.7); tail.position.set(-1.5,2.6,0); g.add(tail); // пушистый закрученный хвост
  g.userData={tail,head}; return g; }
// ---------- взрослые жители (NPC-боты) — разные телосложения ----------
function makeAdult(p){ const g=new THREE.Group();
  const sm=(geo,c,o={})=>{ const m=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color:c,roughness:o.rough??0.82,metalness:0})); m.castShadow=true; return m; };
  const w=p.build==='big'?1.35:p.build==='plump'?1.12:0.92;
  const legL=new THREE.Group(); const llm=sm(new THREE.CylinderGeometry(0.33,0.4,2.0,8),p.pants); llm.position.y=-1.0; legL.add(llm); legL.position.set(-0.5*w,2.2,0); g.add(legL);
  const legR=new THREE.Group(); const lrm=llm.clone(); legR.add(lrm); legR.position.set(0.5*w,2.2,0); g.add(legR);
  const upper=new THREE.Group(); upper.position.y=2.2; if(p.hunch) upper.rotation.x=0.3; g.add(upper);
  const coat=sm(new THREE.CylinderGeometry(1.0*w,1.42*w,3.1,12),p.coat); coat.position.y=1.35; upper.add(coat);
  if(p.belly){ const b=sm(new THREE.SphereGeometry(1.0*w,14,12),p.coat); b.scale.set(1,0.9,0.85); b.position.set(0,0.85,0.5*w); upper.add(b); }
  if(p.apron){ const ap=sm(new THREE.BoxGeometry(1.35*w,1.9,0.2),p.apron); ap.position.set(0,1.0,0.86*w); upper.add(ap); }
  const armL=sm(new THREE.CylinderGeometry(0.25,0.29,2.3,8),p.coat); armL.position.set(-1.28*w,1.5,0); armL.rotation.z=0.15; upper.add(armL); const armR=armL.clone(); armR.position.x=1.28*w; armR.rotation.z=-0.15; upper.add(armR);
  const hL=sm(new THREE.SphereGeometry(0.28,10,8),p.skin); hL.position.set(-1.5*w,0.4,0); upper.add(hL); const hR=hL.clone(); hR.position.x=1.5*w; upper.add(hR);
  const head=sm(new THREE.SphereGeometry(0.9,20,16),p.skin); head.position.set(0,3.5,0); upper.add(head);
  const eM=new THREE.MeshStandardMaterial({color:0x2a2a2a}); const eL=new THREE.Mesh(new THREE.SphereGeometry(0.1,8,8),eM); eL.position.set(-0.3,3.55,0.78); upper.add(eL); const eR=eL.clone(); eR.position.x=0.3; upper.add(eR);
  if(p.head==='kerchief'){ const k=sm(new THREE.SphereGeometry(0.96,16,12,0,6.3,0,Math.PI*0.62),p.hair); k.position.y=3.62; upper.add(k); const kn=sm(new THREE.SphereGeometry(0.26,8,8),p.hair); kn.position.set(0,3.0,0.82); upper.add(kn); }
  else if(p.head==='cap'){ const c=sm(new THREE.SphereGeometry(0.96,16,10,0,6.3,0,Math.PI*0.52),p.hair); c.position.y=3.78; upper.add(c); const v=sm(new THREE.BoxGeometry(1.35,0.2,0.85),p.hair); v.position.set(0,3.68,0.8); upper.add(v); }
  else if(p.head==='bun'){ const c=sm(new THREE.SphereGeometry(0.96,16,10,0,6.3,0,Math.PI*0.55),p.hair); c.position.y=3.82; upper.add(c); const b=sm(new THREE.SphereGeometry(0.4,10,8),p.hair); b.position.set(0,4.45,-0.1); upper.add(b); }
  else if(p.head==='hat'){ const brim=sm(new THREE.CylinderGeometry(1.35,1.35,0.14,16),p.hair); brim.position.y=3.98; upper.add(brim); const top=sm(new THREE.CylinderGeometry(0.82,0.88,1.0,16),p.hair); top.position.y=4.5; upper.add(top); }
  else { const h=sm(new THREE.SphereGeometry(0.96,16,12,0,6.3,0,Math.PI*0.5),p.hair); h.position.y=3.88; upper.add(h); }
  if(p.beard){ const bd=sm(new THREE.SphereGeometry(0.68,12,10),p.hair); bd.scale.set(1,1.15,0.7); bd.position.set(0,3.02,0.52); upper.add(bd); }
  if(p.mustache){ const m=sm(new THREE.BoxGeometry(0.66,0.16,0.16),0x5a4030); m.position.set(0,3.24,0.8); upper.add(m); }
  if(p.bag){ const strap=sm(new THREE.TorusGeometry(1.0,0.08,6,16),0x6a4a2a); strap.rotation.set(Math.PI/2.3,0,0.4); strap.position.y=1.5; upper.add(strap); const bag=sm(new THREE.BoxGeometry(1.2,1.2,0.5),0xc08a40); bag.position.set(1.05*w,0.5,0.4); upper.add(bag); }
  if(p.cane){ const cane=sm(new THREE.CylinderGeometry(0.08,0.08,3.4,6),0x6a4a2a); cane.position.set(1.62*w,-0.6,0.3); upper.add(cane); }
  g.userData={legL,legR,upper}; return g; }

const liza=makeGirl(); liza.scale.setScalar(0.9); world.add(liza); liza.position.set(0,heightAt(0,0),16);
const dog=makeSpitz(); dog.scale.setScalar(0.55); world.add(dog); dog.position.set(-3,heightAt(-3,18),18);

// взрослые жители — анимация ног, квест-ЦЕПОЧКИ с наградами-предметами
const NPCS=[], stat={harvest:0, shoo:0};
function addNPC(name,x,z,sc,pal,lines,qs){ const g=makeAdult(pal); g.scale.setScalar(sc); g.position.set(x,heightAt(x,z),z); world.add(g);
  NPCS.push({group:g,name,x,z,hx:x,hz:z,t:rng()*6,ph:rng()*6,face:0,lines,li:0,qs,qi:0}); }
addNPC('Баба Зина', 34,24, 0.66, {pants:0x4a4a55,coat:0x8a9a6a,skin:0xf0d0b0,hair:0xc03a3a,head:'kerchief',build:'plump',apron:0xe0d8bc,hunch:true,cane:true},
  ['Ох, спина… спасибо, внучка.','Огурцы полей на грядке!'],
  [{text:'Собери 3 урожая 🌾',cnt:'harvest',goal:3,reward:{coins:30}},{text:'Собери 10 урожая 🌾',cnt:'harvest',goal:10,reward:{coins:40,item:'Соломенная шляпа'}}]);
addNPC('Тётя Галя', -28,38, 0.86, {pants:0x5a4a6a,coat:0xb46ad0,skin:0xf2d6b8,hair:0xffd34d,head:'bun',build:'plump',belly:true,apron:0xffffff},
  ['Заходи в лавку — куплю урожай!','Смородина нынче — загляденье!'],
  [{text:'Накопи 6 урожая 🌾',cnt:'harvest',goal:6,reward:{coins:15,seeds:3}},{text:'Накопи 15 урожая 🌾',cnt:'harvest',goal:15,reward:{coins:20,item:'Волшебные семена'}}]);
addNPC('Дядя Паша', 44,-28, 1.14, {pants:0x3a5f9a,coat:0x5a8ad0,skin:0xf0c8a0,hair:0x3a4a5a,head:'cap',mustache:true,build:'big',belly:true},
  ['Волки обнаглели! Гони их!','Крепким будешь — как я!'],
  [{text:'Прогони 3 волков 🐺',cnt:'shoo',goal:3,reward:{coins:25}},{text:'Прогони 8 волков 🐺',cnt:'shoo',goal:8,reward:{coins:30,item:'Сапоги-скороходы'}}]);
addNPC('Почтальон Федя', -44,-16, 0.94, {pants:0x3a4a5a,coat:0x4a7a9a,skin:0xf0d0b0,hair:0x6a4a2a,head:'cap',bag:true,build:'slim'},
  ['Тебе письмо! Ну… почти.','Карта в углу подскажет дорогу.'],
  [{text:'Пройди 1 мини-игру 🏆',cnt:'progress',goal:1,reward:{coins:15,seeds:2}},{text:'Пройди 3 мини-игры 🏆',cnt:'progress',goal:3,reward:{coins:25,item:'Фонарик'}}]);
addNPC('Дед Матвей', 8,-46, 0.9, {pants:0x5a4a3a,coat:0x7a6a5a,skin:0xe8c8a0,hair:0xdadada,head:'hat',beard:true,cane:true,hunch:true,build:'slim'},
  ['В лесу неспокойно, волки шастают…','Помоги старику — прогони зверьё.'],
  [{text:'Прогони 6 волков 🐺',cnt:'shoo',goal:6,reward:{coins:45}},{text:'Пройди 5 мини-игр 🏆',cnt:'progress',goal:5,reward:{coins:50,item:'Удочка'}}]);
// предметы и их эффекты
function curOf(c){ return c==='harvest'?stat.harvest : c==='shoo'?stat.shoo : progress; }
function addHat(){ if(liza.userData.hat) return; const hat=new THREE.Group();
  const brim=new THREE.Mesh(new THREE.CylinderGeometry(1.5,1.5,0.12,16),new THREE.MeshStandardMaterial({color:0xd8b060,roughness:0.85})); brim.position.y=5.9;
  const top=new THREE.Mesh(new THREE.CylinderGeometry(0.8,0.86,0.7,16),new THREE.MeshStandardMaterial({color:0xd8b060,roughness:0.85})); top.position.y=6.3;
  const band=new THREE.Mesh(new THREE.CylinderGeometry(0.82,0.88,0.2,16),new THREE.MeshStandardMaterial({color:0xc03a5a})); band.position.y=6.05;
  hat.add(brim); hat.add(top); hat.add(band); hat.castShadow=true; liza.add(hat); liza.userData.hat=hat; }
function giveItem(name){ items.add(name); if(name==='Соломенная шляпа') addHat(); }

// облака
for(let i=0;i<16;i++){ const cl=new THREE.Group(); for(let j=0;j<4;j++){ const b=ico(5+rng()*4,0,0xffffff,{rough:1}); b.position.set(j*5-7+rng()*3,rng()*3,rng()*5); cl.add(b);} cl.position.set((rng()*2-1)*ISLAND*1.4,70+rng()*30,(rng()*2-1)*ISLAND*1.4); world.add(cl); }

// ---------- ВВОД ----------
const keys={};
addEventListener('keydown',e=>{ keys[e.code]=true;
  if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(e.code)) e.preventDefault();
  if(mgActive){ if(e.code==='KeyE'||e.code==='Enter') mgAction(); if(e.code==='Space'||e.code==='ArrowUp') mgJump(); return; }
  if(e.code==='KeyE'||e.code==='Enter') tryInteract(); if(e.code==='Space') jump(); });
addEventListener('keyup',e=>keys[e.code]=false);
function keyVec(){ let x=0,z=0; if(keys['ArrowUp']||keys['KeyW'])z-=1; if(keys['ArrowDown']||keys['KeyS'])z+=1; if(keys['ArrowLeft']||keys['KeyA'])x-=1; if(keys['ArrowRight']||keys['KeyD'])x+=1; return {x,z}; }
const joy=document.getElementById('joy'), knob=document.getElementById('knob'); let joyId=null, joyVec={x:0,z:0};
joy.addEventListener('pointerdown',e=>{ joyId=e.pointerId; joy.setPointerCapture(joyId); jm(e); });
joy.addEventListener('pointermove',jm); joy.addEventListener('pointerup',je); joy.addEventListener('pointercancel',je);
function jm(e){ if(e.pointerId!==joyId) return; const r=joy.getBoundingClientRect(); let dx=e.clientX-(r.left+r.width/2), dy=e.clientY-(r.top+r.height/2); const max=r.width/2-14, d=Math.hypot(dx,dy); if(d>max){dx=dx/d*max;dy=dy/d*max;} knob.style.transform=`translate(${dx}px,${dy}px)`; joyVec.x=dx/max; joyVec.z=dy/max; }
function je(e){ if(e.pointerId!==joyId) return; joyId=null; knob.style.transform='translate(0,0)'; joyVec.x=0; joyVec.z=0; }
document.getElementById('actE').addEventListener('pointerdown',e=>{e.preventDefault(); if(mgActive){mgAction();return;} tryInteract();});
document.getElementById('actJump').addEventListener('pointerdown',e=>{e.preventDefault(); if(mgActive){mgJump();return;} jump();});
// ---------- ЗВУК: реалистичный (ветер, птицы, шаги, вода) — без чиптюна ----------
let sndOn=true, AC=null, masterG=null, windG=null, waterG=null, rainGain=null, noiseBuf=null, ambientOn=false;
function initAudio(){ if(AC) return; try{ AC=new (window.AudioContext||window.webkitAudioContext)(); }catch(e){ return; }
  masterG=AC.createGain(); masterG.gain.value=sndOn?0.9:0; masterG.connect(AC.destination);
  noiseBuf=AC.createBuffer(1,AC.sampleRate*2,AC.sampleRate); const d=noiseBuf.getChannelData(0); for(let i=0;i<d.length;i++) d[i]=Math.random()*2-1;
  startAmbient(); }
function startAmbient(){ if(ambientOn||!AC) return; ambientOn=true;
  const s=AC.createBufferSource(); s.buffer=noiseBuf; s.loop=true; const lp=AC.createBiquadFilter(); lp.type='lowpass'; lp.frequency.value=360;
  windG=AC.createGain(); windG.gain.value=0.05; s.connect(lp); lp.connect(windG); windG.connect(masterG); s.start();
  const lfo=AC.createOscillator(); lfo.frequency.value=0.08; const lg=AC.createGain(); lg.gain.value=0.03; lfo.connect(lg); lg.connect(windG.gain); lfo.start();
  const ws=AC.createBufferSource(); ws.buffer=noiseBuf; ws.loop=true; const bp=AC.createBiquadFilter(); bp.type='bandpass'; bp.frequency.value=850; bp.Q.value=0.6;
  waterG=AC.createGain(); waterG.gain.value=0; ws.connect(bp); bp.connect(waterG); waterG.connect(masterG); ws.start();
  // дождь (шум через полосовой фильтр)
  const rs=AC.createBufferSource(); rs.buffer=noiseBuf; rs.loop=true; const rf=AC.createBiquadFilter(); rf.type='highpass'; rf.frequency.value=1200;
  rainGain=AC.createGain(); rainGain.gain.value=0; rs.connect(rf); rf.connect(rainGain); rainGain.connect(masterG); rs.start();
  scheduleBird(); }
function scheduleBird(){ if(!AC) return; setTimeout(()=>{ if(sndOn) chirp(); scheduleBird(); }, 1400+Math.random()*4200); }
function chirp(){ const t=AC.currentTime, base=1700+Math.random()*1500, o=AC.createOscillator(), g=AC.createGain(); o.type='sine';
  o.frequency.setValueAtTime(base,t); o.frequency.exponentialRampToValueAtTime(base*1.4,t+0.05); o.frequency.exponentialRampToValueAtTime(base*0.85,t+0.13);
  g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(0.06,t+0.02); g.gain.exponentialRampToValueAtTime(0.0001,t+0.16); o.connect(g); g.connect(masterG); o.start(t); o.stop(t+0.2);
  if(Math.random()<0.6){ const b2=base*1.15, o2=AC.createOscillator(), g2=AC.createGain(); o2.type='sine';
    o2.frequency.setValueAtTime(b2,t+0.17); o2.frequency.exponentialRampToValueAtTime(b2*1.5,t+0.23);
    g2.gain.setValueAtTime(0.0001,t+0.17); g2.gain.exponentialRampToValueAtTime(0.045,t+0.19); g2.gain.exponentialRampToValueAtTime(0.0001,t+0.3); o2.connect(g2); g2.connect(masterG); o2.start(t+0.17); o2.stop(t+0.32); } }
function nburst(dur,freq,vol,type='lowpass',Q=0.7){ if(!AC||!sndOn) return; const t=AC.currentTime, s=AC.createBufferSource(); s.buffer=noiseBuf; s.playbackRate.value=0.8+Math.random()*0.4;
  const f=AC.createBiquadFilter(); f.type=type; f.frequency.value=freq; f.Q.value=Q; const g=AC.createGain(); g.gain.setValueAtTime(vol,t); g.gain.exponentialRampToValueAtTime(0.0001,t+dur);
  s.connect(f); f.connect(g); g.connect(masterG); s.start(t); s.stop(t+dur+0.05); }
function tone(freq,dur,vol,type='sine',bendTo){ if(!AC||!sndOn) return; const t=AC.currentTime, o=AC.createOscillator(), g=AC.createGain(); o.type=type; o.frequency.setValueAtTime(freq,t); if(bendTo) o.frequency.exponentialRampToValueAtTime(bendTo,t+dur);
  g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(vol,t+0.01); g.gain.exponentialRampToValueAtTime(0.0001,t+dur); o.connect(g); g.connect(masterG); o.start(t); o.stop(t+dur+0.03); }
const sfxStepGrass=()=>nburst(0.09,1900,0.05,'highpass');
const sfxStepDirt=()=>{ nburst(0.11,240,0.09); };
const sfxDig=()=>{ nburst(0.24,180,0.26); tone(110,0.18,0.1,'sine',70); };
const sfxPlant=()=>{ nburst(0.14,900,0.09,'highpass'); tone(520,0.12,0.07,'sine',700); };
const sfxHarvest=()=>nburst(0.22,1500,0.11,'highpass');
const sfxCoin=()=>{ tone(1050,0.09,0.1,'square'); setTimeout(()=>tone(1550,0.12,0.1,'square'),70); };
const sfxBark=()=>{ tone(430,0.09,0.18,'square',180); nburst(0.12,600,0.1); };
const sfxGrowl=()=>{ tone(95,0.4,0.14,'sawtooth',70); nburst(0.4,180,0.045); };
const sfxBite=()=>{ nburst(0.12,400,0.2); tone(160,0.14,0.12,'sawtooth',80); };
document.getElementById('snd').addEventListener('click',()=>{ sndOn=!sndOn; document.getElementById('snd').textContent=sndOn?'🔊':'🔇'; if(sndOn) initAudio(); if(masterG) masterG.gain.setTargetAtTime(sndOn?0.9:0,AC.currentTime,0.05); });
addEventListener('pointerdown',initAudio); addEventListener('keydown',initAudio);

// ---------- состояние / сохранение ----------
const save=JSON.parse(localStorage.getItem('liza3d')||'{}');
let progress=save.progress||0, coins=save.coins??0, seeds=save.seeds??5, crops=save.crops??0;
const completed=save.completed||[];
let items=new Set(save.items||[]);
function persist(){ localStorage.setItem('liza3d',JSON.stringify({progress,coins,seeds,crops,completed,
  stat:{harvest:stat.harvest,shoo:stat.shoo}, items:[...items], npcQ:NPCS.map(n=>n.qi)})); }
// применить сохранение к жителям/предметам (после того как save/items/NPCS готовы)
if(save.stat){ stat.harvest=save.stat.harvest||0; stat.shoo=save.stat.shoo||0; }
if(save.npcQ) NPCS.forEach((n,i)=>{ if(save.npcQ[i]!=null) n.qi=save.npcQ[i]; });
if(items.has('Соломенная шляпа')) addHat();
function updHUD(){ coinsEl.textContent=coins; seedsEl.textContent=seeds; cropsEl.textContent=crops; document.getElementById('loc').textContent=Math.min(progress,houses.length);
  const it=document.getElementById('items'); if(it){ it.textContent=items.size; it.parentElement.title=[...items].join(', ')||'предметов пока нет'; } }
const coinsEl=document.getElementById('coins'), seedsEl=document.getElementById('seeds'), cropsEl=document.getElementById('crops');
document.getElementById('loctot').textContent=houses.length; updHUD();

// разблокировки: активность открыта, если пройдено достаточно мини-игр
const GARDEN_UNLOCK=1, SHOP_UNLOCK=2, ENEMY_UNLOCK=3;

let velY=0, onGround=true, facing=0, walkPhase=0, nearThing=null, lastStep=0, blinkT=0, nextBlink=3;
let dayT=0.32, _freezeDay=false; const DAY_LEN=300, _sunDir=new THREE.Vector3(), _night=new THREE.Color(0x0c1430), _day=new THREE.Color(0x9ad4f5), _dusk=new THREE.Color(0xff9a5a);
const promptEl=document.getElementById('prompt'), objectiveEl=document.getElementById('objective');
function jump(){ if(onGround){ velY=0.42; onGround=false; } }
function toast(t){ const el=document.getElementById('toast'); el.textContent=t; el.style.display='block'; clearTimeout(el._t); el._t=setTimeout(()=>el.style.display='none',2600); }

// ---------- мини-игра оверлей ----------
const overlay=document.getElementById('overlay'), ovframe=document.getElementById('ovframe'); let inGame=false;
function enterLocation(h){ if(h.idx>progress){ toast('🔒 Пройди предыдущие локации'); return; } mgStart(h.idx); }
function exitLocation(){ inGame=false; overlay.style.display='none'; ovframe.src='about:blank'; }
document.getElementById('ovback').addEventListener('click',exitLocation);
addEventListener('message',ev=>{ const d=ev.data||{}; if(d.type==='minigame-done'){ if(d.win){ completed[d.level]=true; coins+=25; if(d.level+1>progress) progress=d.level+1; persist(); updHUD();
  let extra=''; if(progress===GARDEN_UNLOCK) extra=' 🌱 Открыт огород!'; if(progress===SHOP_UNLOCK) extra=' 🏪 Открыта лавка!'; if(progress===ENEMY_UNLOCK) extra=' 🐺 Осторожно: волки в лесу!';
  toast('🏆 Локация пройдена! +25 🪙 Открыт новый регион.'+extra); } exitLocation(); }});

// ---------- лавка ----------
const shopPanel=document.getElementById('shop'); let shopOpen=false;
function openShop(){ shopOpen=true; shopPanel.style.display='block'; refreshShop(); }
function closeShop(){ shopOpen=false; shopPanel.style.display='none'; }
function refreshShop(){ document.getElementById('shopinfo').textContent=`🪙 ${coins}   🌱 ${seeds}   🌾 ${crops}`; }
document.getElementById('shopclose').addEventListener('click',closeShop);
shopPanel.querySelectorAll('button[data-act]').forEach(b=>b.addEventListener('click',()=>{
  const a=b.dataset.act;
  if(a==='buySeeds'){ if(coins>=5){ coins-=5; seeds+=3; sfxCoin(); toast('Куплены семена 🌱'); } else toast('Не хватает монет 🪙'); }
  else if(a==='sellCrops'){ if(crops>0){ coins+=crops*4; sfxCoin(); toast('Продано на '+(crops*4)+' 🪙'); crops=0; } else toast('Нет урожая 🌾'); }
  persist(); updHUD(); refreshShop();
}));

// ---------- взаимодействие ----------
function findNear(){ const lx=liza.position.x, lz=liza.position.z; let best=null, bd=1e9;
  const consider=(x,z,rng,t)=>{ const d=Math.hypot(x-lx,z-lz); if(d<=rng && d<bd){ bd=d; best=t; } };
  for(const h of houses) consider(h.x,h.z,10,{type:'house',obj:h});
  if(progress>=GARDEN_UNLOCK) for(const g of gardens) consider(g.x,g.z,6,{type:'garden',obj:g});
  if(progress>=SHOP_UNLOCK) consider(shopObj.x,shopObj.z,10,{type:'shop',obj:shopObj});
  for(const n of NPCS) consider(n.x,n.z,9,{type:'npc',obj:n});
  for(const e of enemies) consider(e.x,e.z,10,{type:'enemy',obj:e});
  return best;
}
function tryInteract(){ if(shopOpen){ closeShop(); return; } const n=findNear(); nearThing=n; if(!n) return;
  if(n.type==='house') enterLocation(n.obj);
  else if(n.type==='shop') openShop();
  else if(n.type==='npc'){ const o=n.obj;
    if(o.qs && o.qi<o.qs.length){ const st=o.qs[o.qi], cur=curOf(st.cnt);
      if(cur>=st.goal){ const r=st.reward; coins+=r.coins||0; seeds+=r.seeds||0; if(r.item) giveItem(r.item); o.qi++; sfxCoin(); persist(); updHUD();
        toast('✅ '+o.name+': квест выполнен!  +'+(r.coins||0)+' 🪙'+(r.seeds?(' +'+r.seeds+' 🌱'):'')+(r.item?('  🎁 '+r.item):'')); }
      else toast('📜 '+o.name+': «'+st.text+'»  ('+cur+'/'+st.goal+')'); }
    else { toast('👤 '+o.name+': «'+o.lines[o.li%o.lines.length]+'»'); o.li++; } }
  else if(n.type==='enemy'){ n.obj.flee=200; n.obj.cool=60; n.obj.growl=0; stat.shoo++; sfxBark(); toast('Гав-гав! 🐕 Волк убегает!'); }
  else if(n.type==='garden'){ const g=n.obj;
    if(g.state==='wild'){ g.state='tilled'; renderBed(g); sfxDig(); toast('Грядка вскопана 🪏 — теперь посади (E)'); }
    else if(g.state==='tilled'){ if(seeds>0){ seeds--; g.state='planted'; g.grow=0; renderBed(g); persist(); updHUD(); sfxPlant(); toast('Посажено 🌱 — подожди, пока вырастет'); } else toast('Нет семян! Купи в лавке 🌱'); }
    else if(g.state==='ripe'){ crops+=2; stat.harvest+=2; g.state='wild'; renderBed(g); persist(); updHUD(); sfxHarvest(); toast('Собран урожай! +2 🌾'); }
    else toast('Ещё растёт… 🌱'); }
}
function renderBed(g){ while(g.plants.children.length){ g.plants.remove(g.plants.children[0]); }
  g.soil.material.color.set(g.state==='wild'?0x6a4a2a:0x4a3018);
  if(g.state==='planted'||g.state==='ripe'){ const ripe=g.state==='ripe'; for(let i=0;i<4;i++){ const sx=(i%2)*2-1, sz=(i<2?1:-1);
    const stem=cyl(0.15,0.2,ripe?2:1,5,0x3f9a3f); stem.position.set(sx,ripe?1:0.5,sz); g.plants.add(stem);
    if(ripe){ const fruit=ico(0.5,0,0xe0405a); fruit.position.set(sx,2,sz); g.plants.add(fruit); } } }
}
gardens.forEach(renderBed);

// ---------- мини-карта ----------
const mm=document.getElementById('minimap'), mctx=mm.getContext('2d'), MM=mm.width;
let mmOpen=false; const _mml=document.getElementById('mmlabel'), _mmt=document.getElementById('mmtoggle');
_mmt.addEventListener('click',()=>{ mmOpen=!mmOpen; mm.style.display=mmOpen?'block':'none'; _mml.style.display=mmOpen?'block':'none'; });
function w2m(x,z){ return [ (x/ISLAND*0.5+0.5)*MM, (z/ISLAND*0.5+0.5)*MM ]; }
function drawMinimap(){
  mctx.clearRect(0,0,MM,MM); mctx.fillStyle='#12200e'; mctx.fillRect(0,0,MM,MM);
  // открытые регионы: диски вокруг старта и пройденных/доступных локаций
  mctx.save();
  const reveal=(x,z,r,col)=>{ const [mx,my]=w2m(x,z); const g=mctx.createRadialGradient(mx,my,2,mx,my,r); g.addColorStop(0,col); g.addColorStop(1,'rgba(40,90,40,0)'); mctx.fillStyle=g; mctx.beginPath(); mctx.arc(mx,my,r,0,7); mctx.fill(); };
  reveal(0,0,42,'rgba(90,170,80,.95)');
  for(const h of houses){ if(h.idx<=progress) reveal(h.x,h.z,28,'rgba(80,150,70,.9)'); }
  if(progress>=GARDEN_UNLOCK) reveal(GCEN[0],GCEN[1],24,'rgba(120,150,60,.9)');
  if(progress>=SHOP_UNLOCK) reveal(shopObj.x,shopObj.z,22,'rgba(150,120,60,.9)');
  if(progress>=ENEMY_UNLOCK) reveal(-160,-140,34,'rgba(120,70,60,.85)');
  mctx.restore();
  // озеро
  { const [mx,my]=w2m(LAKE[0],LAKE[1]); mctx.fillStyle='rgba(60,140,210,.9)'; mctx.beginPath(); mctx.arc(mx,my,LAKE[2]/ISLAND*0.5*MM,0,7); mctx.fill(); }
  // домики
  for(const h of houses){ const [mx,my]=w2m(h.x,h.z); const done=completed[h.idx], unl=h.idx<=progress;
    mctx.fillStyle=done?'#57d06a':unl?'#ffd34d':'#666'; mctx.beginPath(); mctx.arc(mx,my,4,0,7); mctx.fill();
    mctx.strokeStyle='rgba(0,0,0,.5)'; mctx.stroke(); }
  // огород / лавка
  if(progress>=GARDEN_UNLOCK){ const [mx,my]=w2m(GCEN[0],GCEN[1]); mctx.fillStyle='#8fe08a'; mctx.fillText('🌱',mx-6,my+4); }
  if(progress>=SHOP_UNLOCK){ const [mx,my]=w2m(shopObj.x,shopObj.z); mctx.fillStyle='#ffd34d'; mctx.fillText('🏪',mx-7,my+5); }
  // жители
  for(const n of NPCS){ const [mx,my]=w2m(n.x,n.z); mctx.fillStyle='#6ad0ff'; mctx.beginPath(); mctx.arc(mx,my,3,0,7); mctx.fill(); }
  // враги (волки)
  for(const e of enemies){ const [mx,my]=w2m(e.x,e.z); mctx.fillStyle=e.flee>0?'#ffa04a':'#ff4a4a'; mctx.beginPath(); mctx.arc(mx,my,3,0,7); mctx.fill(); }
  // игрок (стрелка — смотрит туда, куда идёт)
  const [px,py]=w2m(liza.position.x,liza.position.z);
  mctx.save(); mctx.translate(px,py); mctx.rotate(Math.PI-facing);
  mctx.fillStyle='#fff'; mctx.strokeStyle='#e04f82'; mctx.lineWidth=2; mctx.beginPath(); mctx.moveTo(0,-7); mctx.lineTo(5,6); mctx.lineTo(0,3); mctx.lineTo(-5,6); mctx.closePath(); mctx.fill(); mctx.stroke(); mctx.restore();
  // рамка
  mctx.strokeStyle='rgba(255,255,255,.25)'; mctx.strokeRect(1,1,MM-2,MM-2);
}

// ==================== 3D МИНИ-ИГРЫ (в т.ч. математика) ====================
let mgActive=false, mgIdx=0, mgWon=false, mgFail=0, mgWalk=0, mgFacing=0, mgVelY=0, mgOnGround=true;
let mgScene=null, mgSun=null, mgLiza=null, mgDog=null, mgObjs=[], mgPads=[], mgState={};
const MG_MAP=['collect','add','shoo','count','run','compare','throw','series','add100','change','shoo','sub','shape','count','run','divide','throw','compare','series','shape'];
const MG_NAME={collect:'Собери ягоды',shoo:'Отгони птиц',run:'Убеги от волка',throw:'Закидай огурцами',add:'Реши пример',sub:'Реши пример',count:'Посчитай',divide:'Раздели поровну',change:'Найди сдачу',add100:'Сложи до 100',compare:'Сравни числа',series:'Продолжи ряд',shape:'Найди фигуру'};
const setMGQ=t=>{ const e=document.getElementById('mgq'); e.textContent=t; e.style.display='block'; };
const setMGInfo=t=>{ document.getElementById('mginfo').textContent=t; };
function ri(n){ return Math.floor(rng()*n); }
function numSprite(txt){ const c=document.createElement('canvas'); c.width=c.height=128; const x=c.getContext('2d');
  x.fillStyle='rgba(0,0,0,0)'; x.fillRect(0,0,128,128); x.fillStyle='#fff'; x.strokeStyle='#1c2634'; x.lineWidth=8; x.font='bold 96px Trebuchet MS'; x.textAlign='center'; x.textBaseline='middle';
  x.strokeText(txt,64,70); x.fillText(txt,64,70); const t=new THREE.CanvasTexture(c);
  const s=new THREE.Sprite(new THREE.SpriteMaterial({map:t,transparent:true})); s.scale.set(4.5,4.5,1); return s; }
function initMGScene(){ if(mgScene) return;
  mgScene=new THREE.Scene(); mgScene.background=new THREE.Color(0x8fd0ff); mgScene.fog=new THREE.Fog(0x9fd8f0,70,190);
  mgScene.add(new THREE.HemisphereLight(0xdcf0ff,0x6a8a4a,1.1));
  mgSun=new THREE.DirectionalLight(0xfff0d4,1.9); mgSun.position.set(30,55,20); mgSun.castShadow=true; mgSun.shadow.mapSize.set(Q.shadow,Q.shadow);
  mgSun.shadow.camera.left=-50; mgSun.shadow.camera.right=50; mgSun.shadow.camera.top=50; mgSun.shadow.camera.bottom=-50; mgSun.shadow.camera.far=180; mgSun.shadow.radius=Q.sradius;
  mgScene.add(mgSun); mgScene.add(mgSun.target);
  const g=new THREE.Mesh(new THREE.CircleGeometry(50,44), new THREE.MeshStandardMaterial({color:0x74c247,map:grassTex,roughness:1})); g.rotateX(-Math.PI/2); g.receiveShadow=true; mgScene.add(g);
  for(let a=0;a<6.283;a+=0.22){ const p=new THREE.Mesh(new THREE.BoxGeometry(0.6,3,0.6),new THREE.MeshStandardMaterial({color:0xcaa06a})); p.position.set(Math.cos(a)*48,1.5,Math.sin(a)*48); mgScene.add(p); }
  mgLiza=makeGirl(); mgLiza.scale.setScalar(0.95); mgScene.add(mgLiza);
  mgDog=makeSpitz(); mgDog.scale.setScalar(0.5); mgScene.add(mgDog);
}
function clearMG(){ for(const o of mgObjs) mgScene.remove(o); mgObjs=[]; mgPads=[]; mgState={}; }
function makePad(x,z,value,correct){ const cols=[0x6aa0e0,0xe08a6a,0x8ac86a,0xd06ad0]; const c=cols[ri(cols.length)];
  const g=new THREE.Group(); const b=new THREE.Mesh(new THREE.CylinderGeometry(4,4,1,20),new THREE.MeshStandardMaterial({color:c,roughness:0.7})); b.position.y=0.5; b.castShadow=b.receiveShadow=true; g.add(b);
  const s=numSprite(''+value); s.position.set(0,4.4,0); g.add(s);
  g.position.set(x,0,z); mgScene.add(g); mgObjs.push(g); const pad={box:b,value,correct,x,z,_c:c,cool:0}; mgPads.push(pad); return pad; }
function showItems(type,n){ const col=type==='apple'?0xe0402a:0x7a3ad0, cols=5;
  for(let i=0;i<n;i++){ const m=new THREE.Mesh(new THREE.IcosahedronGeometry(1.1,0),new THREE.MeshStandardMaterial({color:col,roughness:0.5}));
    m.position.set((i%cols)*3-(Math.min(n,cols)-1)*1.5, 1.3, -7-Math.floor(i/cols)*3); m.castShadow=true; mgScene.add(m); mgObjs.push(m);
    if(type==='apple'){ const l=new THREE.Mesh(new THREE.ConeGeometry(0.3,0.7,5),new THREE.MeshStandardMaterial({color:0x3a9a3a})); l.position.set(m.position.x,m.position.y+1.2,m.position.z); mgScene.add(l); mgObjs.push(l); } } }
function makeAnswers(ans){ const s=new Set([ans]); let g=0; while(s.size<3&&g++<40){ const d=ans+(1+ri(4))*(rng()<0.5?-1:1); if(d>=0) s.add(d); } let k=1; while(s.size<3){ s.add(ans+k++); }
  const a=[...s]; for(let i=a.length-1;i>0;i--){ const j=ri(i+1); [a[i],a[j]]=[a[j],a[i]]; } return a; }
function genMath(kind,lvl){ const L=Math.min(3,(lvl/6)|0);
  if(kind==='add'){ let a=1+ri(8+L*4), b=1+ri(8+L*4); if(a+b>20) b=Math.max(1,20-a); return {q:`${a} + ${b} = ?`, ans:a+b}; }
  if(kind==='sub'){ let a=3+ri(9+L*5), b=1+ri(a); return {q:`${a} − ${b} = ?`, ans:a-b}; }
  if(kind==='count'){ const n=3+ri(5+L*2); return {q:'Сколько яблок? 🍎  Иди на число', ans:n, show:{t:'apple',n}}; }
  if(kind==='divide'){ const k=2+ri(2), per=1+ri(3+L), n=k*per; return {q:`Раздели ${n} ягод на ${k} корзины поровну. Сколько в каждой?`, ans:per, show:{t:'berry',n}}; }
  return {q:`Пирожок стоит ${2+ri(6+L*2)} 🪙…`, ans:0}; }
function genChange(lvl){ const L=Math.min(3,(lvl/6)|0), cost=2+ri(6+L*2), paid=cost+1+ri(6); return {q:`Пирожок стоит ${cost} 🪙. Ты дал ${paid} 🪙. Сколько сдачи?`, ans:paid-cost}; }
function buildMath(kind,lvl){ const g=kind==='change'?genChange(lvl):genMath(kind,lvl); setMGQ(g.q); if(g.show) showItems(g.show.t,g.show.n);
  const ans=makeAnswers(g.ans), xs=[-14,0,14]; ans.forEach((v,i)=>makePad(xs[i],-20,v,v===g.ans)); mgState={kind:'math',ans:g.ans}; setMGInfo('Иди на верный ответ'); }
function updMath(dt){ for(const p of mgPads){ if(Math.abs(mgLiza.position.x-p.x)<3.7 && Math.abs(mgLiza.position.z-p.z)<3.7){
  if(p.correct){ mgWin(); } else if(!p.cool){ p.cool=1; p.box.material.color.set(0xff4a4a); mgFail++; setMGInfo('Ой, не то! Попробуй ещё'); mgLiza.position.z+=7; setTimeout(()=>{ if(p.box)p.box.material.color.set(p._c); p.cool=0; },700); } break; } } }
function buildAdd100(lvl){ let a=10+ri(80), b=10+ri(80); if(a+b>100) b=Math.max(1,100-a); setMGQ(`${a} + ${b} = ?`);
  const ans=makeAnswers(a+b), xs=[-14,0,14]; ans.forEach((v,i)=>makePad(xs[i],-20,v,v===a+b)); mgState={kind:'math'}; setMGInfo('Иди на верный ответ'); }
function buildCompare(lvl){ const cap=20+Math.min(80,lvl*5); let a=1+ri(cap), b=1+ri(cap); const cor=a>b?'>':(a<b?'<':'=');
  setMGQ(`Сравни:  ${a}  ⬜  ${b}`); const xs=[-14,0,14]; ['>','<','='].forEach((s,i)=>makePad(xs[i],-20,s,s===cor)); mgState={kind:'math'}; setMGInfo('Какой знак поставить?'); }
function buildSeries(lvl){ const step=[2,2,3,5,10,1][ri(6)], start=1+ri(6), seq=[]; for(let i=0;i<4;i++) seq.push(start+step*i); const next=start+step*4;
  setMGQ(`Продолжи ряд:  ${seq.join(', ')}, ?`); const s=new Set([next,next+step,Math.max(0,next-step)]); let k=1; while(s.size<3) s.add(next+step+k++);
  const arr=[...s]; for(let i=arr.length-1;i>0;i--){ const j=ri(i+1); [arr[i],arr[j]]=[arr[j],arr[i]]; } const xs=[-14,0,14];
  arr.forEach((v,i)=>makePad(xs[i],-20,v,v===next)); mgState={kind:'math'}; setMGInfo('Какое число следующее?'); }
function shapeMesh(name){ const cols={круг:0x4a86e0,квадрат:0xe04a4a,треугольник:0x4ab84a,прямоугольник:0xb06ad0}; const m=new THREE.MeshStandardMaterial({color:cols[name],roughness:0.5});
  if(name==='круг') return new THREE.Mesh(new THREE.CylinderGeometry(2,2,0.7,26),m);
  if(name==='квадрат') return new THREE.Mesh(new THREE.BoxGeometry(3.4,0.7,3.4),m);
  if(name==='треугольник') return new THREE.Mesh(new THREE.CylinderGeometry(2.3,2.3,0.7,3),m);
  return new THREE.Mesh(new THREE.BoxGeometry(4.6,0.7,2.4),m); }
function makeShapePad(x,z,name,correct){ const g=new THREE.Group();
  const b=new THREE.Mesh(new THREE.CylinderGeometry(4,4,1,20),new THREE.MeshStandardMaterial({color:0xeceff5,roughness:0.7})); b.position.y=0.5; b.castShadow=b.receiveShadow=true; g.add(b);
  const sh=shapeMesh(name); sh.position.y=1.55; sh.castShadow=true; g.add(sh); g.position.set(x,0,z); mgScene.add(g); mgObjs.push(g); mgPads.push({box:b,value:name,correct,x,z,_c:0xeceff5,cool:0}); }
function buildShapes(lvl){ const all=['круг','квадрат','треугольник','прямоугольник']; for(let i=all.length-1;i>0;i--){ const j=ri(i+1); [all[i],all[j]]=[all[j],all[i]]; }
  const three=all.slice(0,3), target=three[ri(3)], em={круг:'🔵',квадрат:'🟥',треугольник:'🔺',прямоугольник:'🟪'};
  setMGQ('Иди к фигуре:  '+target.toUpperCase()+'  '+em[target]); const xs=[-14,0,14]; three.forEach((nm,i)=>makeShapePad(xs[i],-20,nm,nm===target)); mgState={kind:'math'}; setMGInfo('Найди нужную фигуру'); }
function buildCollect(lvl){ const n=5+Math.min(8,lvl); mgState={kind:'collect',goal:n,got:0,items:[]};
  for(let i=0;i<n;i++){ const x=(rng()*2-1)*40,z=(rng()*2-1)*40; const m=new THREE.Mesh(new THREE.IcosahedronGeometry(1.2,0),new THREE.MeshStandardMaterial({color:0x7a3ad0,roughness:0.5})); m.position.set(x,1.3,z); m.castShadow=true; mgScene.add(m); mgObjs.push(m); mgState.items.push({m,x,z,got:false}); }
  setMGQ('Собери все ягоды! 🫐'); setMGInfo('0/'+n); }
function updCollect(dt){ const s=mgState; for(const it of s.items){ if(it.got) continue; it.m.rotation.y+=dt*2;
  if(Math.hypot(mgLiza.position.x-it.x,mgLiza.position.z-it.z)<2.8){ it.got=true; it.m.visible=false; s.got++; sfxCoin(); setMGInfo(s.got+'/'+s.goal); if(s.got>=s.goal) mgWin(); } } }
function makeBird(x,z){ const g=new THREE.Group(); const m=new THREE.MeshStandardMaterial({color:0x455}); const b=new THREE.Mesh(new THREE.SphereGeometry(0.9,12,10),m); b.scale.set(1.3,1,1); g.add(b);
  const h=new THREE.Mesh(new THREE.SphereGeometry(0.55,10,8),m); h.position.set(0.95,0.5,0); g.add(h); const bk=new THREE.Mesh(new THREE.ConeGeometry(0.22,0.55,6),new THREE.MeshStandardMaterial({color:0xe0a030})); bk.rotation.z=-Math.PI/2; bk.position.set(1.55,0.5,0); g.add(bk);
  const wL=new THREE.Mesh(new THREE.BoxGeometry(1,0.16,0.5),new THREE.MeshStandardMaterial({color:0x334})); wL.position.set(0,0.25,0.6); g.add(wL); const wR=wL.clone(); wR.position.z=-0.6; g.add(wR);
  g.position.set(x,1.3,z); mgScene.add(g); return {g,wL,wR,x,z,fly:0,dir:0,shooed:false}; }
function buildShoo(lvl){ const n=4+Math.min(6,lvl); mgState={kind:'shoo',goal:n,got:0,birds:[]}; for(let i=0;i<n;i++){ const b=makeBird((rng()*2-1)*38,(rng()*2-1)*34); mgState.birds.push(b); mgObjs.push(b.g); } setMGQ('Отгони всех птиц с грядки! 🐦'); setMGInfo('0/'+n); }
function updShoo(dt){ const s=mgState; for(const b of s.birds){ if(b.shooed){ b.fly+=dt; b.g.position.y=1.3+b.fly*16; b.g.position.x+=Math.cos(b.dir)*22*dt; b.g.position.z+=Math.sin(b.dir)*22*dt; b.wL.rotation.x=Math.sin(clock.elapsedTime*22)*0.9; b.wR.rotation.x=-b.wL.rotation.x; continue; }
  if(Math.hypot(mgLiza.position.x-b.x,mgLiza.position.z-b.z)<4.2){ b.shooed=true; b.dir=Math.atan2(b.z-mgLiza.position.z,b.x-mgLiza.position.x); s.got++; sfxBark(); setMGInfo(s.got+'/'+s.goal); if(s.got>=s.goal) mgWin(); } } }
function mgWolf(){ const g=new THREE.Group(), fur=0x8a8b93, m=new THREE.MeshStandardMaterial({color:fur}), m2=new THREE.MeshStandardMaterial({color:0x6f7079});
  const b=new THREE.Mesh(new THREE.CapsuleGeometry(1.1,2.6,4,8),m); b.rotation.z=Math.PI/2; b.position.y=2.2; g.add(b);
  const h=new THREE.Mesh(new THREE.SphereGeometry(0.9,10,8),m); h.position.set(2.7,2.9,0); g.add(h); const sn=new THREE.Mesh(new THREE.ConeGeometry(0.45,1.3,8),m2); sn.rotation.z=-Math.PI/2; sn.position.set(3.7,2.7,0); g.add(sn);
  for(const [dx,dz] of [[1.5,0.6],[1.5,-0.6],[-1.3,0.6],[-1.3,-0.6]]){ const l=new THREE.Mesh(new THREE.CylinderGeometry(0.28,0.28,1.6,6),m2); l.position.set(dx,1,dz); g.add(l); }
  g.castShadow=true; mgScene.add(g); mgObjs.push(g); return g; }
function buildRun(lvl){ mgState={kind:'run',wolfSpd:8.5+lvl*0.5,rocks:[]}; mgLiza.position.set(0,0,40);
  const fin=new THREE.Mesh(new THREE.BoxGeometry(96,0.4,5),new THREE.MeshStandardMaterial({color:0xffd34d,emissive:0x8a6a00,emissiveIntensity:0.3})); fin.position.set(0,0.35,-42); mgScene.add(fin); mgObjs.push(fin);
  for(let i=0;i<9+lvl;i++){ const r=new THREE.Mesh(new THREE.DodecahedronGeometry(2+rng()*1.6,0),new THREE.MeshStandardMaterial({color:0x9a9aa2})); const x=(rng()*2-1)*40, z=-32+rng()*64; r.position.set(x,1.5,z); r.castShadow=true; mgScene.add(r); mgObjs.push(r); mgState.rocks.push({x,z,rr:2.6}); }
  mgState.wolf=mgWolf(); mgState.wolf.position.set(0,0,52); setMGQ('Добеги до жёлтого финиша, не дай волку догнать! 🐺'); }
function updRun(dt){ const s=mgState;
  for(const r of s.rocks){ const dx=mgLiza.position.x-r.x, dz=mgLiza.position.z-r.z, d=Math.hypot(dx,dz)||1; if(d<r.rr+1.3){ mgLiza.position.x=r.x+dx/d*(r.rr+1.3); mgLiza.position.z=r.z+dz/d*(r.rr+1.3); } }
  const w=s.wolf, dx=mgLiza.position.x-w.position.x, dz=mgLiza.position.z-w.position.z, d=Math.hypot(dx,dz)||1;
  w.position.x+=dx/d*s.wolfSpd*dt; w.position.z+=dz/d*s.wolfSpd*dt; w.rotation.y=Math.atan2(dx,dz);
  if(d<3.4){ setMGInfo('Волк догнал! Сначала'); mgLiza.position.set(0,0,40); w.position.set(0,0,52); }
  else setMGInfo('До финиша: '+Math.max(0,Math.round(mgLiza.position.z+42))+' м');
  if(mgLiza.position.z<-40) mgWin(); }
function buildThrow(lvl){ const n=3+Math.min(5,lvl); mgState={kind:'throw',goal:n,got:0,targets:[],cukes:[]}; mgLiza.position.set(0,0,22);
  for(let i=0;i<n;i++){ const x=(rng()*2-1)*22, z=-10-rng()*24, b=makeBird(x,z); b.g.position.y=5+rng()*5; mgObjs.push(b.g); mgState.targets.push({g:b.g,x,z,hit:false,sway:rng()*6,wL:b.wL,wR:b.wR}); }
  setMGQ('Закидай птиц огурцами! Кнопка ✋'); setMGInfo('0/'+n); }
function mgThrow(){ if(mgState.kind!=='throw') return; let best=null,bd=1e9; for(const t of mgState.targets){ if(t.hit) continue; const d=Math.hypot(t.g.position.x-mgLiza.position.x,t.g.position.z-mgLiza.position.z); if(d<bd){bd=d;best=t;} }
  if(!best) return; const c=new THREE.Mesh(new THREE.CapsuleGeometry(0.5,1.3,4,8),new THREE.MeshStandardMaterial({color:0x5fae35})); c.position.set(mgLiza.position.x,3.5,mgLiza.position.z); mgScene.add(c); mgObjs.push(c);
  mgState.cukes.push({m:c,target:best,done:false}); sfxCoin(); }
function updThrow(dt){ const s=mgState;
  for(const t of s.targets){ if(!t.hit){ t.sway+=dt; t.g.position.x=t.x+Math.sin(t.sway)*4; t.wL.rotation.x=Math.sin(clock.elapsedTime*14)*0.7; t.wR.rotation.x=-t.wL.rotation.x; } }
  for(const c of s.cukes){ if(c.done) continue; const tg=c.target; c.m.rotation.x+=0.4;
    if(tg&&!tg.hit){ const dx=tg.g.position.x-c.m.position.x, dy=tg.g.position.y-c.m.position.y, dz=tg.g.position.z-c.m.position.z, d=Math.hypot(dx,dy,dz)||1, sp=40*dt;
      c.m.position.x+=dx/d*sp; c.m.position.y+=dy/d*sp; c.m.position.z+=dz/d*sp;
      if(d<2.6){ tg.hit=true; tg.g.visible=false; c.m.visible=false; c.done=true; s.got++; sfxBark(); setMGInfo(s.got+'/'+s.goal); if(s.got>=s.goal) mgWin(); } }
    else { c.done=true; c.m.visible=false; } } }
const MG_BUILD={ collect:buildCollect, shoo:buildShoo, run:buildRun, throw:buildThrow,
  add:l=>buildMath('add',l), sub:l=>buildMath('sub',l), count:l=>buildMath('count',l), divide:l=>buildMath('divide',l), change:l=>buildMath('change',l),
  add100:l=>buildAdd100(l), compare:l=>buildCompare(l), series:l=>buildSeries(l), shape:l=>buildShapes(l) };
const MG_UPD={ math:updMath, collect:updCollect, shoo:updShoo, run:updRun, throw:updThrow };
function mgStart(idx){ mgIdx=idx; mgActive=true; mgWon=false; mgFail=0; mgWalk=0; mgFacing=0;
  initMGScene(); clearMG(); mgLiza.position.set(0,0,16); mgLiza.rotation.y=0; mgDog.position.set(-3,0,20);
  const type=MG_MAP[idx%MG_MAP.length];
  document.getElementById('mgtitle').textContent='Мини-игра '+(idx+1)+'/20 · '+MG_NAME[type];
  document.getElementById('mgbanner').style.display='none';
  MG_BUILD[type](idx); showMGUI(); }
function mgMove(dt){ const k=keyVec(); let ix=k.x||joyVec.x, iz=k.z||joyVec.z; const mag=Math.hypot(ix,iz); if(mag>1){ix/=mag;iz/=mag;}
  const sp=items.has('Сапоги-скороходы')?24:19;
  if(mag>0.08){ mgLiza.position.x+=ix*sp*dt; mgLiza.position.z+=iz*sp*dt; mgFacing=Math.atan2(ix,iz); mgWalk+=dt*12; } else mgWalk*=0.9;
  const lim=46; mgLiza.position.x=Math.max(-lim,Math.min(lim,mgLiza.position.x)); mgLiza.position.z=Math.max(-lim,Math.min(lim,mgLiza.position.z));
  if(!mgOnGround){ mgVelY-=0.03; mgLiza.position.y+=mgVelY; if(mgLiza.position.y<=0){ mgLiza.position.y=0; mgOnGround=true; mgVelY=0; } } else mgLiza.position.y=0;
  mgLiza.rotation.y=mgFacing; const sw=Math.sin(mgWalk)*0.5; mgLiza.userData.legL.rotation.x=sw; mgLiza.userData.legR.rotation.x=-sw; mgLiza.userData.armL.rotation.x=-sw*0.7; mgLiza.userData.armR.rotation.x=sw*0.7;
  const dx=mgLiza.position.x-mgDog.position.x, dz=(mgLiza.position.z+3)-mgDog.position.z; if(Math.hypot(dx,dz)>3){ mgDog.position.x+=dx*Math.min(1,dt*3); mgDog.position.z+=dz*Math.min(1,dt*3); mgDog.rotation.y=Math.atan2(dx,dz); }
  mgDog.position.y=0;
  const des=new THREE.Vector3(mgLiza.position.x,26,mgLiza.position.z+30); camera.position.lerp(des,1-Math.pow(0.0015,dt)); camera.lookAt(mgLiza.position.x,2,mgLiza.position.z-4);
  mgSun.position.set(mgLiza.position.x+30,60,mgLiza.position.z+20); mgSun.target.position.copy(mgLiza.position); }
function mgStep(dt){ mgMove(dt); if(!mgWon){ const u=MG_UPD[mgState.kind]; if(u) u(dt); } }
function mgJump(){ if(mgActive&&mgOnGround){ mgVelY=0.42; mgOnGround=false; } }
function mgAction(){ if(mgActive&&mgState.kind==='throw') mgThrow(); }
function mgWin(){ if(mgWon) return; mgWon=true; const b=document.getElementById('mgbanner'); b.textContent=mgFail>2?'✅ Готово!':'🎉 Молодец!'; b.style.display='block'; sfxCoin(); setTimeout(()=>returnFromMG(true),1600); }
function showMGUI(){ document.getElementById('mgui').style.display='block'; ['hud','objective','minimap','mmlabel','mmtoggle','snd'].forEach(id=>{ const e=document.getElementById(id); if(e) e.style.display='none'; }); }
function hideMGUI(){ document.getElementById('mgui').style.display='none'; document.getElementById('mgq').style.display='none'; document.getElementById('mgbanner').style.display='none';
  ['hud','objective','mmtoggle','snd'].forEach(id=>{ const e=document.getElementById(id); if(e) e.style.display=''; });
  mm.style.display=mmOpen?'block':'none'; _mml.style.display=mmOpen?'block':'none'; }
function returnFromMG(win){ mgActive=false; hideMGUI();
  if(win){ completed[mgIdx]=true; coins+=25; if(mgIdx+1>progress) progress=mgIdx+1; persist(); updHUD();
    let x=''; if(progress===GARDEN_UNLOCK) x=' 🌱 Открыт огород!'; if(progress===SHOP_UNLOCK) x=' 🏪 Открыта лавка!'; if(progress===ENEMY_UNLOCK) x=' 🐺 Волки в лесу!';
    toast('🏆 Мини-игра пройдена! +25 🪙 Новый регион.'+x); } }
document.getElementById('mgexit').addEventListener('click',()=>returnFromMG(false));

// ---------- цикл ----------
const clock=new THREE.Clock();
let _cw=0,_ch=0;
function syncSize(){ const w=canvas.clientWidth||innerWidth||1280, h=canvas.clientHeight||innerHeight||720; if(w===_cw&&h===_ch) return; _cw=w;_ch=h; camera.aspect=w/h; camera.updateProjectionMatrix(); renderer.setSize(w,h,false); }
function animate(){ requestAnimationFrame(animate); syncSize(); const dt=Math.min(clock.getDelta(),0.05);
  if(mgActive){ mgStep(dt); renderer.render(mgScene,camera); }
  else { if(!shopOpen) step(dt); if(mmOpen) drawMinimap(); renderer.render(scene,camera); } }

function step(dt){
  const t=clock.elapsedTime;
  const k=keyVec(); let ix=k.x||joyVec.x, iz=k.z||joyVec.z; const mag=Math.hypot(ix,iz); if(mag>1){ix/=mag;iz/=mag;}
  const speed=items.has('Сапоги-скороходы')?30:22;
  if(mag>0.08){ liza.position.x+=ix*speed*dt; liza.position.z+=iz*speed*dt;
    const lim=ISLAND-8; liza.position.x=Math.max(-lim,Math.min(lim,liza.position.x)); liza.position.z=Math.max(-lim,Math.min(lim,liza.position.z));
    facing=Math.atan2(ix,iz); walkPhase+=dt*12*Math.min(1,mag+0.4); } else walkPhase*=0.9;
  // нельзя заходить в озеро — выталкиваем на берег
  if(inLake(liza.position.x,liza.position.z)){ const a=Math.atan2(liza.position.z-LAKE[1],liza.position.x-LAKE[0]); liza.position.x=LAKE[0]+Math.cos(a)*(LAKE[2]+1); liza.position.z=LAKE[1]+Math.sin(a)*(LAKE[2]+1); }
  liza.rotation.y=facing;
  const gy=heightAt(liza.position.x,liza.position.z);
  if(!onGround){ velY-=1.6*dt; liza.position.y+=velY*60*dt*0.5+velY; if(liza.position.y<=gy){ liza.position.y=gy; onGround=true; velY=0; } }
  else liza.position.y=gy;
  const sw=Math.sin(walkPhase)*0.5; liza.userData.legL.rotation.x=sw; liza.userData.legR.rotation.x=-sw; liza.userData.armL.rotation.x=-sw*0.7; liza.userData.armR.rotation.x=sw*0.7;
  // шаги — по-разному на траве и на тропинке
  if(mag>0.3 && onGround){ const si=Math.floor(walkPhase/Math.PI); if(si!==lastStep){ lastStep=si; onPath(liza.position.x,liza.position.z)?sfxStepDirt():sfxStepGrass(); } }
  // звук воды у озера
  if(waterG&&AC){ const dl=Math.hypot(liza.position.x-LAKE[0],liza.position.z-LAKE[1]); waterG.gain.setTargetAtTime(Math.max(0,1-Math.max(0,dl-LAKE[2])/60)*0.12, AC.currentTime, 0.2); }
  // Джесси
  const dx=liza.position.x-dog.position.x, dz=(liza.position.z+4)-dog.position.z, dd=Math.hypot(dx,dz);
  if(dd>4){ dog.position.x+=dx*Math.min(1,dt*3); dog.position.z+=dz*Math.min(1,dt*3); dog.rotation.y=Math.atan2(dx,dz); }
  dog.position.y=heightAt(dog.position.x,dog.position.z); dog.userData.tail.rotation.z=0.6+Math.sin(clock.elapsedTime*10)*0.3;
  // камера + тени за игроком
  const desired=new THREE.Vector3(liza.position.x+camOffset.x,liza.position.y+camOffset.y,liza.position.z+camOffset.z);
  camera.position.lerp(desired,1-Math.pow(0.0008,dt)); camera.lookAt(liza.position.x,liza.position.y+3,liza.position.z);
  // ---- смена дня и ночи ----
  if(!_freezeDay) dayT=(dayT+dt/DAY_LEN)%1;
  const sunEl=Math.sin((dayT-0.25)*Math.PI*2), sunAz=dayT*Math.PI*2;
  _sunDir.set(Math.cos(sunAz)*0.7, Math.max(-0.3,sunEl), Math.sin(sunAz)*0.7).normalize();
  sun.position.copy(liza.position).addScaledVector(_sunDir,160); sun.target.position.copy(liza.position);
  const dayF=Math.max(0,Math.min(1,(sunEl+0.12)/0.35)), warm=Math.max(0,1-Math.abs(sunEl)/0.32);
  sun.intensity=0.05+dayF*1.95; sun.color.setRGB(1,0.95-warm*0.28,0.86-warm*0.5);
  hemi.intensity=0.2+dayF*0.9;
  const sky=_night.clone().lerp(_day,dayF); if(warm>0) sky.lerp(_dusk, warm*0.45*(1-dayF*0.4));
  scene.background.copy(sky); scene.fog.color.copy(sky);
  stars.material.opacity=Math.max(0,1-dayF*1.4);
  moon.visible=sunEl<0.05; moon.position.copy(liza.position).addScaledVector(_sunDir,-190); if(moon.position.y<liza.position.y+30) moon.position.y=liza.position.y+30;
  const nightF=Math.max(0,1-dayF);
  // фонари домов
  for(const h of houses) h.bulb.material.emissiveIntensity=nightF*2.4;
  // костёр: мерцание, дым, свет ночью
  const flick=0.72+Math.sin(t*13)*0.16+Math.sin(t*27)*0.1;
  fireLight.intensity=(0.4+nightF*2.4)*flick;
  for(let i=0;i<flames.length;i++){ flames[i].scale.set(0.9+Math.sin(t*15+i)*0.12, flick*(1+Math.sin(t*10+i)*0.18), 0.9+Math.cos(t*17+i)*0.12); }
  for(let i=0;i<SMOKE;i++){ smokeAge[i]+=dt*0.11; if(smokeAge[i]>1) smokeAge[i]-=1; const a=smokeAge[i]; smokePos[i*3]=FIREPOS[0]+Math.sin(a*6+i)*a*1.7; smokePos[i*3+1]=fy+2+a*11; smokePos[i*3+2]=FIREPOS[1]+Math.cos(a*5+i)*a*1.3; }
  smokeGeo.attributes.position.needsUpdate=true; smoke.material.opacity=0.28*(0.6+nightF*0.4);
  // фонарик-предмет (светит ночью)
  flashlight.position.set(liza.position.x,liza.position.y+5,liza.position.z); flashlight.intensity=items.has('Фонарик')?nightF*1.8:0;
  // рябь отражения (только когда включён Reflector)
  if(mirror.material.uniforms&&mirror.material.uniforms.uTime) mirror.material.uniforms.uTime.value=t;
  // погода: дождь
  weatherT-=dt; if(weatherT<=0){ weather=weather==='clear'?'rain':'clear'; weatherT=(weather==='rain'?35+rng()*25:80+rng()*80); toast(weather==='rain'?'🌧️ Начинается дождь…':'⛅ Дождь закончился'); }
  rainF+=((weather==='rain'?1:0)-rainF)*Math.min(1,dt*0.6); rain.visible=rainF>0.02;
  if(rain.visible){ rain.position.set(liza.position.x,liza.position.y,liza.position.z);
    for(let i=0;i<RAIN;i++){ rainPos[i*3+1]-=(70+(i%7)*7)*dt; if(rainPos[i*3+1]<0){ rainPos[i*3+1]+=110; rainPos[i*3]=(rng()-0.5)*170; rainPos[i*3+2]=(rng()-0.5)*170; } }
    rainGeo.attributes.position.needsUpdate=true; rain.material.opacity=0.55*rainF; }
  if(rainGain&&AC) rainGain.gain.setTargetAtTime(rainF*0.16,AC.currentTime,0.3);
  if(rainF>0.01){ sun.intensity*=(1-rainF*0.5); const grey=new THREE.Color(0x6f7d88); scene.background.lerp(grey,rainF*0.55); scene.fog.color.copy(scene.background); }
  // вода
  for(let i=0;i<wv.count;i++){ const ox=wBase[i*3],oz=wBase[i*3+2]; wv.setY(i, Math.sin(t*1.4+ox*0.15)*0.3+Math.cos(t+oz*0.15)*0.25); } wv.needsUpdate=true;
  // покачивание деревьев + травы
  for(const tr of swayTrees){ tr.userData.crown.rotation.z=Math.sin(t*1.2+tr.userData.ph)*0.05; }
  grassUniforms.uTime.value=t;
  // моргание Лизы
  if(t>nextBlink && blinkT<=0){ blinkT=0.14; nextBlink=t+2+Math.random()*4; }
  if(blinkT>0) blinkT-=dt;
  const open=blinkT>0?Math.max(0.08,Math.abs(blinkT-0.07)/0.07):1;
  for(const e of liza.userData.eyes) e.scale.y=e.userData.by*open;
  // жители бродят (с анимацией ног и покачиванием)
  for(const n of NPCS){ n.t+=dt; const tx=n.hx+Math.cos(n.t*0.3+n.hx)*16, tz=n.hz+Math.sin(n.t*0.25+n.hz)*16, ndx=tx-n.x, ndz=tz-n.z, nd=Math.hypot(ndx,ndz)||1;
    const mv=nd>0.5?1:0; if(mv){ n.x+=ndx/nd*4*dt; n.z+=ndz/nd*4*dt; n.face=Math.atan2(ndx,ndz); n.ph+=dt*7; }
    const u=n.group.userData, sw=Math.sin(n.ph)*0.5*mv; u.legL.rotation.x=sw; u.legR.rotation.x=-sw; u.upper.position.y=2.2+Math.abs(Math.sin(n.ph))*0.14*mv;
    n.group.position.set(n.x,heightAt(n.x,n.z),n.z); n.group.rotation.y=n.face; }
  // сад: рост
  const growNeed=items.has('Волшебные семена')?4:14;
  for(const g of gardens){ if(g.state==='planted'){ g.grow+=dt; if(g.grow>growNeed){ g.state='ripe'; renderBed(g); } } }
  // враги — волки живут всегда
  for(const e of enemies) updateWolf(e,dt);
  // кольца домиков
  for(const h of houses){ h.ring.rotation.z=t*1.5; h.ring.position.y=13.6+Math.sin(t*2+h.idx)*0.3; const done=completed[h.idx], unl=h.idx<=progress;
    h.ring.material.color.set(done?0x57d06a:unl?0xffd34d:0x888888); h.ring.material.emissive.set(done?0x2a8a3a:unl?0xffa000:0x333333); }
  // цель + маяк
  const frontier = houses.find(h=>h.idx===progress);
  if(frontier){ beacon.visible=true; beacon.position.set(frontier.x, frontier.gy+25, frontier.z); beacon.rotation.y=t*0.5;
    const gdx=frontier.x-liza.position.x, gdz=frontier.z-liza.position.z, d=Math.round(Math.hypot(gdx,gdz));
    // стрелка-подсказка над Лизой указывает на цель (прячется вблизи)
    guide.visible=d>10; guide.position.set(liza.position.x, liza.position.y+8.5+Math.sin(t*3)*0.4, liza.position.z); guide.rotation.y=Math.atan2(gdx,gdz);
    objectiveEl.innerHTML=`🎯 Задание: домик №${frontier.idx+1} «${frontier.name}» — ${d>12?('беги за жёлтой стрелкой ➡️ ('+d+' м)'):'жми <b>E</b>, чтобы войти'}`;
  } else { beacon.visible=false; guide.visible=false; objectiveEl.innerHTML='🎉 Все 20 локаций пройдены! Гуляй, собирай урожай, торгуй.'; }
  // ближайшее взаимодействие
  nearThing=findNear();
  if(nearThing){ promptEl.style.display='block'; promptEl.innerHTML=promptText(nearThing); } else promptEl.style.display='none';
}
function promptText(n){
  if(n.type==='house'){ const done=completed[n.obj.idx], unl=n.obj.idx<=progress; return `${done?'✓ ':''}Локация ${n.obj.idx+1}: «${n.obj.name}»<small>${unl?'E / ✋ — войти в мини-игру':'🔒 заперто — пройди предыдущие'}</small>`; }
  if(n.type==='shop') return `🏪 Лавка тёти Гали<small>E / ✋ — купить / продать</small>`;
  if(n.type==='npc'){ const o=n.obj; const qt=(o.qs&&o.qi<o.qs.length)?`  📜 ${curOf(o.qs[o.qi].cnt)}/${o.qs[o.qi].goal}`:'  ✅'; return `👤 ${o.name}${qt}<small>E / ✋ — поговорить</small>`; }
  if(n.type==='enemy') return `🐺 Волк!<small>E / ✋ — отогнать (Джесси гавкнет)</small>`;
  if(n.type==='garden'){ const s=n.obj.state; const act=s==='wild'?'вскопать 🪏':s==='tilled'?(seeds>0?'посадить 🌱':'нужны семена 🌱'):s==='ripe'?'собрать урожай 🌾':'растёт…'; return `🌱 Грядка<small>E / ✋ — ${act}</small>`; }
  return '';
}
function updateWolf(e,dt){
  const g=e.group; if(e.cool>0) e.cool--;
  const dx=liza.position.x-e.x, dz=liza.position.z-e.z, d=Math.hypot(dx,dz)||1; let moving=0.4;
  if(e.flee>0){ e.flee--; e.x-=dx/d*30*dt; e.z-=dz/d*30*dt; moving=1; }
  else if(d<60){ // преследует
    e.x+=dx/d*16*dt; e.z+=dz/d*16*dt; moving=1;
    if(e.growl<=0){ sfxGrowl(); e.growl=100; } e.growl--;
    if(d<5 && e.cool<=0){ e.cool=110; const lost=Math.min(crops,1); crops-=lost; coins=Math.max(0,coins-3); persist(); updHUD(); sfxBite();
      toast(lost>0?'🐺 Волк утащил урожай! Прогони (E) или беги!':'🐺 Волк напал! −3 🪙 — прогони (E)!'); e.flee=55; } }
  else { e.x+=Math.cos(clock.elapsedTime*0.4+e.seed)*5*dt; e.z+=Math.sin(clock.elapsedTime*0.3+e.seed)*5*dt; e.growl=0; }
  e.x=Math.max(-ISLAND+8,Math.min(ISLAND-8,e.x)); e.z=Math.max(-ISLAND+8,Math.min(ISLAND-8,e.z));
  g.position.set(e.x,heightAt(e.x,e.z),e.z);
  g.rotation.y = e.flee>0 ? Math.atan2(-dx,-dz) : Math.atan2(dx,dz);
  e.ph+=dt*(moving?12:0); const s=Math.sin(e.ph)*0.6*moving;
  e.legs.fl.rotation.x=s; e.legs.br.rotation.x=s; e.legs.fr.rotation.x=-s; e.legs.bl.rotation.x=-s;
  e.tail.rotation.y=Math.sin(clock.elapsedTime*6+e.seed)*0.3;
}

renderer.setSize(innerWidth||1280,innerHeight||720,false);
camera.position.set(liza.position.x,liza.position.y+camOffset.y,liza.position.z+camOffset.z);
setLoad(100,'Готово!');
{ const _le=document.getElementById('loading'); if(_le){ _le.style.opacity='0'; setTimeout(()=>{ _le.style.display='none'; },450); } }
// подсказка при первом запуске
if(!localStorage.getItem('liza3d_seen')){ const hp=document.getElementById('help'); hp.style.display='block';
  document.getElementById('helpclose').addEventListener('click',()=>{ hp.style.display='none'; localStorage.setItem('liza3d_seen','1'); initAudio(); }); }
animate();

// хуки для тестов
window.LIZA3D={ get pos(){return liza.position.clone();}, tp:(x,z)=>{liza.position.set(x,heightAt(x,z),z);},
  setInput:(x,z)=>{joyVec.x=x;joyVec.z=z;}, clearInput:()=>{joyVec.x=0;joyVec.z=0;},
  get near(){return nearThing;}, interact:tryInteract, enter:enterLocation, openShop, houses, gardens, enemies, shopObj, npcs:NPCS,
  set progress(v){progress=v;persist();updHUD();}, get progress(){return progress;},
  set dayT(v){dayT=v;}, get dayT(){return dayT;}, freezeDay:(v)=>{_freezeDay=v;}, stat,
  _dbg:{sun,stars,moon,mirror,scene,get fireLight(){return fireLight;},get rain(){return rain;},get rainF(){return rainF;},get flashlight(){return flashlight;}}, _render:()=>renderer.render(scene,camera),
  setWeather:(w)=>{weather=w; weatherT=999;}, items, giveItem:(n)=>giveItem(n), npcs:NPCS,
  mgStart:(i)=>mgStart(i), get mgActive(){return mgActive;}, mgState:()=>mgState, mgPads:()=>mgPads, mgLizaPos:(x,z)=>{if(mgLiza)mgLiza.position.set(x,0,z);}, mgAction:()=>mgAction(), mgMap:MG_MAP, get mgWon(){return mgWon;},
  _mgTick:(n=1)=>{ for(let i=0;i<n;i++) if(mgActive) mgStep(0.05); },
  onPath:(x,z)=>onPath(x,z),
  state:()=>({progress,coins,seeds,crops,completed,inGame,shopOpen}), THREE };
