// Scene, terrain, props, soldier factory and particles for Roman Battle 3D
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as skClone } from 'three/addons/utils/SkeletonUtils.js';

export const ASSETS = {
  legion:'legionary', helmet1:'helmet1', helmet2:'helmet2', helmet3:'helmet3', gladius:'gladius', spear:'spear', bow:'bow', axe:'axe',
  sword_big:'sword_big', shield_celtic:'shield_celtic', horse:'horse', rock1:'rock1', rock2:'rock2', pine:'pine', bush:'bush',
  tower:'tower', wall:'wall', column:'column', column_round:'column_round', roman_arch:'roman_arch', roman_pillar:'roman_pillar',
  catapult:'catapult', temple:'temple', coliseum:'coliseum'
};
export async function loadAssets(onProgress){
  const loader=new GLTFLoader(); const keys=Object.keys(ASSETS); const out={}; let done=0;
  await Promise.all(keys.map(async k=>{ const g=await loader.loadAsync('assets/'+ASSETS[k]+'.glb'); out[k]=g; done++; onProgress&&onProgress(done/keys.length); }));
  return out;
}

const SOLDIER_H = 2.0, RAW_H = 5.4, SS = SOLDIER_H/RAW_H;   // soldier model is ~5.4 raw units tall -> 2.0 world units
export const TINTS = {
  rome:{tunic:0xa31d25, skirt:0x7a1418}, warband:{tunic:0x5a4128, fur:0x3a2a1a}, raiders:{tunic:0x35523c}, riders:{tunic:0x3a3f46, horse:[0x2e2b2b,0x45403f,0x151313]},
  hunters:{tunic:0x6b5530}, rivals:{tunic:0x2d2248}
};
const matCache = {};
function teamMats(model, tintKey){
  const key=tintKey; if(!matCache[key]) matCache[key]={};
  model.traverse(o=>{ if(!o.isMesh) return; const list=Array.isArray(o.material)?o.material:[o.material];
    const out=list.map(m=>{ const id=m.name+'|'+key; if(!matCache[key][id]){ const c=m.clone(); c.roughness=0.78; c.metalness=0.05;
        if(m.name==='Armor'&&TINTS[tintKey]) c.color.setHex(TINTS[tintKey].tunic);
        if(m.name==='Boots') c.color.setHex(0x3a2616);
        const h=TINTS[tintKey]&&TINTS[tintKey].horse;
        if(h){ if(m.name==='Main') c.color.setHex(h[0]); if(m.name==='Main_Light') c.color.setHex(h[1]); if(m.name==='Hair'||m.name==='Main_Dark') c.color.setHex(h[2]); }
        matCache[key][id]=c; } return matCache[key][id]; });
    o.material=Array.isArray(o.material)?out:out[0]; o.castShadow=true; o.receiveShadow=false; o.frustumCulled=false; });
}

let scutumMats=null;
function scutumMesh(colors){
  const g=new THREE.Group();
  const gold=new THREE.MeshStandardMaterial({color:0xe3b23c,roughness:.4,metalness:.5,side:THREE.DoubleSide});
  const red=new THREE.MeshStandardMaterial({color:colors.face,roughness:.7,side:THREE.DoubleSide});
  const rim=new THREE.Mesh(new THREE.CylinderGeometry(1.25,1.25,3.0,18,1,true,-0.95,1.9),gold);
  const face=new THREE.Mesh(new THREE.CylinderGeometry(1.27,1.27,2.7,18,1,true,-0.84,1.68),red);
  const boss=new THREE.Mesh(new THREE.SphereGeometry(0.28,10,8),gold); boss.position.set(0,0,1.3);
  const bolt=new THREE.Mesh(new THREE.BoxGeometry(0.12,1.6,0.06),gold); bolt.position.set(0,0,1.285);
  for(const m of [rim,face,boss,bolt]){ m.castShadow=true; g.add(m); }
  g.position.z=-1.25;  // cylinder axis through origin, convex side toward +Z
  const o=new THREE.Group(); o.add(g); return o;
}

export function attachTo(bone, obj, pos, rot, scale){
  bone.add(obj); const ws=new THREE.Vector3(); bone.getWorldScale(ws); const w=Math.max(0.0001,ws.x);
  obj.position.set(pos[0]/w,pos[1]/w,pos[2]/w); obj.rotation.set(rot[0],rot[1],rot[2]); obj.scale.setScalar(scale/w);
}
export const TUNE = {
  weapon:{pos:[0,0.2,0],rot:[Math.PI-0.6,Math.PI/2,0],bone:'PalmR'},
  shield:{pos:[0,0.6,0],rot:[0,Math.PI*0.75,0],bone:'LowerArmL'},
  helm:{pos:[0,0.9,0],rot:[0,0,0],bone:'Head'}
};

{ const q=new URLSearchParams(location.search).get('tune'); if(q){ try{ const o=JSON.parse(q); for(const k in o) Object.assign(TUNE[k],o[k]); }catch(e){} } }
function makeAnimator(clips, root){
  const mixer=new THREE.AnimationMixer(root); const acts={};
  for(const c of clips){ const n=c.name.split('|').pop(); acts[n]=mixer.clipAction(c); }
  return {mixer, acts, cur:null,
    play(n,ts=1,fade=0.2,once=false){ const a=acts[n]; if(!a) return; if(this.cur===a){ a.timeScale=ts; return; }
      a.reset(); a.setLoop(once?THREE.LoopOnce:THREE.LoopRepeat,Infinity); a.clampWhenFinished=once; a.timeScale=ts; a.enabled=true; a.setEffectiveWeight(1);
      if(this.cur){ a.crossFadeFrom(this.cur,fade,false);} a.play(); this.cur=a; mixer.update(Math.random()*0.5); }};
}

function humanRig(A, def, tintKey){
  const model=skClone(A.legion.scene); teamMats(model,tintKey);
  model.updateMatrixWorld(true);
  const bone=n=>model.getObjectByName(n);
  const t=TINTS[tintKey]||TINTS.rome;
  // helmet
  const hn=def.helm&&A[def.helm]; if(hn&&bone('Head')){ const h=hn.scene.clone(true); h.traverse(o=>{if(o.isMesh){o.castShadow=true; o.material=o.material.clone(); if(def.side==='enemy') o.material.color.multiplyScalar(0.85); else { if(o.material.name==='Grey'||o.material.name==='DarkGrey') o.material.color.setHex(o.material.name==='Grey'?0xc79a45:0x8a6a2c); o.material.metalness=.5; }}});
    const w=new THREE.Group(); w.add(h); const hb=new THREE.Box3().setFromObject(h); const hs=hb.getSize(new THREE.Vector3()); const k=1.75/Math.max(hs.x,hs.z); h.scale.setScalar(k);
    const hb2=new THREE.Box3().setFromObject(h); h.position.set(-(hb2.min.x+hb2.max.x)/2,-hb2.min.y,-(hb2.min.z+hb2.max.z)/2); 
    if(def.crest){ const cm=new THREE.Mesh(new THREE.BoxGeometry(0.22,0.75,1.8),new THREE.MeshStandardMaterial({color:t.tunic===TINTS.rome.tunic?0xc2202a:0x15101c,roughness:.8})); cm.position.set(0,(hb2.max.y-hb2.min.y)+0.3,0); cm.castShadow=true; w.add(cm); }
    if(def.horns){ for(const sx of [-1,1]){ const hm=new THREE.Mesh(new THREE.ConeGeometry(0.22,1.1,8),new THREE.MeshStandardMaterial({color:0xe7dcc0,roughness:.6})); hm.position.set(sx*0.95,(hb2.max.y-hb2.min.y)*0.75,0); hm.rotation.z=-sx*0.7; w.add(hm); } }
    attachTo(bone('Head'),w,TUNE.helm.pos,TUNE.helm.rot,1); }
  // weapon
  const wk=def.weapon, wsc={gladius:0.78,spear:0.85,bow:0.8,axe:0.75,sword_big:0.62}[wk]||0.7;
  if(wk&&A[wk]&&bone('PalmR')){ const wm=A[wk].scene.clone(true); wm.traverse(o=>{if(o.isMesh)o.castShadow=true;});
    const g=new THREE.Group(); g.add(wm); wm.scale.setScalar(wsc);
    attachTo(bone('PalmR'),g,TUNE.weapon.pos,TUNE.weapon.rot,1); g.userData.weapon=true; }
  // shield
  if(def.shield&&bone('LowerArmL')){ let s;
    if(def.shield==='scutum') s=scutumMesh({face:def.tint==='rivals'?0x3a2a62:(def.id==='triarii'?0x8a1b22:0xa8202a)});
    else { s=new THREE.Group(); const sm=A.shield_celtic.scene.clone(true); sm.traverse(o=>{if(o.isMesh)o.castShadow=true;}); sm.scale.setScalar(0.55); s.add(sm); }
    attachTo(bone('LowerArmL'),s,TUNE.shield.pos,TUNE.shield.rot,1); s.userData.shield=true; }
  // roman tunic skirt (pteruges)
  if(def.side==='rome'&&bone('Hips')){ const sk=new THREE.Mesh(new THREE.CylinderGeometry(0.95,1.25,0.95,14,1,true),new THREE.MeshStandardMaterial({color:t.skirt||0x7a1418,roughness:.8,side:THREE.DoubleSide})); sk.castShadow=true; sk.position.set(0,0.0,0); attachTo(bone('Hips'),sk,[0,-0.35,0],[0,0,0],1); }
  return model;
}

export function makeSoldier(A, def, tintKey){
  const root=new THREE.Group(); const inner=new THREE.Group(); root.add(inner); inner.scale.setScalar(SS);
  const anims=[]; let rider=null;
  if(def.horse){
    const horse=skClone(A.horse.scene); teamMats(horse,tintKey==='rome'?'romehorse':tintKey); inner.add(horse);
    const ha=makeAnimator(A.horse.animations,horse); ha.play('Idle'); anims.push(ha);
    const tk=def.side==='rome'?'rome':tintKey; rider=humanRig(A,def,tk); rider.position.set(0,2.15,-0.3); inner.add(rider);
    const ra=makeAnimator(A.legion.animations,rider); ra.play('Idle_swordRight'); anims.push(ra);
    root.userData.horse=ha; root.userData.rider=ra;
  } else {
    const m=humanRig(A,def,def.side==='rome'?'rome':tintKey); inner.add(m);
    const a=makeAnimator(A.legion.animations,m); a.play('Idle'); anims.push(a); root.userData.body=a;
  }
  return {root, anims, def, dead:false, deadT:0, state:'idle', attackPhase:Math.random()*2,
    set(state){ if(this.dead||state===this.state) return; this.state=state; const h=root.userData.horse, b=root.userData.body, r=root.userData.rider;
      const ts=0.85+Math.random()*0.3;
      if(h){ if(state==='idle'){h.play('Idle'); r.play('Idle_swordRight');} else if(state==='walk'){h.play('Walk',1.1); r.play('Idle_swordRight');} else if(state==='run'){h.play('Gallop',1.1); r.play('Idle_swordRight');} else if(state==='attack'){h.play('Attack_Kick',1); r.play('Run_swordAttack',0.9);} }
      else { if(state==='idle')b.play('Idle',ts); else if(state==='walk')b.play('Walking',ts*1.05); else if(state==='run')b.play('Run',ts); else if(state==='attack')b.play(def.kind==='arc'?'Idle_swordRight':'Run_swordAttack',ts); } },
    die(){ if(this.dead) return; this.dead=true; this.deadT=0; const h=root.userData.horse, b=root.userData.body, r=root.userData.rider; if(h){h.play('Death',1,0.1,true); r.play('Death',1,0.1,true);} else b.play('Death',1,0.1,true); },
    update(dt){ for(const a of anims) a.mixer.update(dt); }
  };
}

// ---- particles ----
export class Particles {
  constructor(scene,n,additive){
    this.n=n; this.i=0; this.pos=new Float32Array(n*3); this.col=new Float32Array(n*3); this.size=new Float32Array(n); this.alpha=new Float32Array(n);
    this.vel=new Float32Array(n*3); this.life=new Float32Array(n); this.max=new Float32Array(n).fill(1); this.s0=new Float32Array(n); this.s1=new Float32Array(n); this.grav=new Float32Array(n);
    const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.BufferAttribute(this.pos,3)); g.setAttribute('color',new THREE.BufferAttribute(this.col,3)); g.setAttribute('aSize',new THREE.BufferAttribute(this.size,1)); g.setAttribute('aAlpha',new THREE.BufferAttribute(this.alpha,1));
    this.mat=new THREE.ShaderMaterial({transparent:true,depthWrite:false,blending:additive?THREE.AdditiveBlending:THREE.NormalBlending,uniforms:{uScale:{value:500}},
      vertexShader:'attribute float aSize;attribute float aAlpha;varying float vA;varying vec3 vC;uniform float uScale;void main(){vA=aAlpha;vC=color;vec4 mv=modelViewMatrix*vec4(position,1.);gl_PointSize=aSize*uScale/max(0.5,-mv.z);gl_Position=projectionMatrix*mv;}',
      fragmentShader:'varying float vA;varying vec3 vC;void main(){vec2 d=gl_PointCoord-0.5;float r=length(d)*2.;if(r>1.)discard;float a=vA*(1.-r*r);gl_FragColor=vec4(vC,a);}', vertexColors:true});
    this.points=new THREE.Points(g,this.mat); this.points.frustumCulled=false; scene.add(this.points); this.g=g;
  }
  emit(x,y,z,vx,vy,vz,life,s0,s1,color,grav=0){ const k=this.i; this.i=(this.i+1)%this.n; const p=k*3;
    this.pos[p]=x;this.pos[p+1]=y;this.pos[p+2]=z; this.vel[p]=vx;this.vel[p+1]=vy;this.vel[p+2]=vz; this.life[k]=life; this.max[k]=life; this.s0[k]=s0; this.s1[k]=s1; this.grav[k]=grav;
    const c=color; this.col[p]=((c>>16)&255)/255; this.col[p+1]=((c>>8)&255)/255; this.col[p+2]=(c&255)/255; }
  update(dt,scale){ this.mat.uniforms.uScale.value=scale;
    for(let k=0;k<this.n;k++){ const p=k*3; if(this.life[k]<=0){ this.alpha[k]=0; this.size[k]=0; continue; }
      this.life[k]-=dt; const t=1-this.life[k]/this.max[k];
      this.vel[p+1]-=this.grav[k]*dt; this.pos[p]+=this.vel[p]*dt; this.pos[p+1]+=this.vel[p+1]*dt; this.pos[p+2]+=this.vel[p+2]*dt;
      if(this.pos[p+1]<0.03&&this.grav[k]>0){this.pos[p+1]=0.03;this.vel[p+1]*=-0.3;this.vel[p]*=0.6;this.vel[p+2]*=0.6;}
      this.size[k]=this.s0[k]+(this.s1[k]-this.s0[k])*t; this.alpha[k]=Math.max(0,(1-t))*(this.grav[k]>0?1:0.55); }
    this.g.attributes.position.needsUpdate=true; this.g.attributes.color.needsUpdate=true; this.g.attributes.aSize.needsUpdate=true; this.g.attributes.aAlpha.needsUpdate=true; }
}

// ---- terrain & props ----
function groundTexture(){
  const c=document.createElement('canvas'); c.width=c.height=512; const x=c.getContext('2d');
  x.fillStyle='#7d8a45'; x.fillRect(0,0,512,512);
  for(let i=0;i<1400;i++){ const r=4+Math.random()*26; const v=Math.random(); x.fillStyle=v<.4?'rgba(150,140,70,.20)':v<.7?'rgba(88,110,50,.22)':'rgba(170,150,95,.18)'; x.beginPath(); x.arc(Math.random()*512,Math.random()*512,r,0,7); x.fill(); }
  for(let i=0;i<5000;i++){ x.fillStyle=Math.random()<.5?'rgba(60,80,30,.35)':'rgba(190,175,110,.3)'; x.fillRect(Math.random()*512,Math.random()*512,1.5,3); }
  const t=new THREE.CanvasTexture(c); t.wrapS=t.wrapT=THREE.RepeatWrapping; t.repeat.set(14,14); t.colorSpace=THREE.SRGBColorSpace; t.anisotropy=4; return t;
}
function dirtTexture(){
  const c=document.createElement('canvas'); c.width=c.height=256; const x=c.getContext('2d'); const g=x.createRadialGradient(128,128,10,128,128,128);
  g.addColorStop(0,'rgba(150,118,72,.9)'); g.addColorStop(.6,'rgba(150,118,72,.55)'); g.addColorStop(1,'rgba(150,118,72,0)'); x.fillStyle=g; x.fillRect(0,0,256,256);
  for(let i=0;i<500;i++){ x.fillStyle='rgba(90,66,38,.12)'; x.fillRect(Math.random()*256,Math.random()*256,3,3);} const t=new THREE.CanvasTexture(c); t.colorSpace=THREE.SRGBColorSpace; return t;
}
export function bannerTexture(base,trim,emblem){
  const c=document.createElement('canvas'); c.width=128; c.height=160; const x=c.getContext('2d');
  x.fillStyle=base; x.fillRect(0,0,128,160); x.fillStyle=trim; x.fillRect(0,128,128,32); x.fillStyle=emblem; x.fillRect(0,0,128,8); x.fillRect(0,120,128,8);
  x.beginPath(); x.arc(64,62,26,0,7); x.fill(); x.fillStyle=base; x.beginPath(); x.arc(64,62,18,0,7); x.fill(); x.fillStyle=emblem; x.beginPath(); x.moveTo(64,38);x.lineTo(74,62);x.lineTo(64,86);x.lineTo(54,62);x.fill();
  for(let i=0;i<8;i++){ x.fillRect(i*16+3,150,10,10);} 
  const t=new THREE.CanvasTexture(c); t.colorSpace=THREE.SRGBColorSpace; return t;
}
export class Banner {
  constructor(base,trim,emblem){
    this.group=new THREE.Group();
    const pole=new THREE.Mesh(new THREE.CylinderGeometry(0.05,0.06,4.6,6),new THREE.MeshStandardMaterial({color:0x6b4a2a,roughness:.8})); pole.position.y=2.3; pole.castShadow=true; this.group.add(pole);
    const top=new THREE.Mesh(new THREE.SphereGeometry(0.14,8,6),new THREE.MeshStandardMaterial({color:0xe3b23c,metalness:.6,roughness:.35})); top.position.y=4.65; this.group.add(top);
    this.geo=new THREE.PlaneGeometry(1.25,1.55,6,6); const mat=new THREE.MeshStandardMaterial({map:bannerTexture(base,trim,emblem),side:THREE.DoubleSide,roughness:.9});
    this.cloth=new THREE.Mesh(this.geo,mat); this.cloth.position.set(0.66,3.75,0); this.cloth.castShadow=true; this.group.add(this.cloth);
    this.base=this.geo.attributes.position.array.slice(); this.ph=Math.random()*6;
  }
  update(t){ const p=this.geo.attributes.position.array,b=this.base; for(let i=0;i<p.length;i+=3){ const u=(b[i]+0.625)/1.25; p[i+2]=Math.sin(t*4+this.ph+u*5)*0.12*u; } this.geo.attributes.position.needsUpdate=true; }
}

function instanced(gltf, mats, parent){
  gltf.scene.updateMatrixWorld(true); const metas=[];
  gltf.scene.traverse(o=>{ if(o.isMesh) metas.push(o); });
  const root=gltf.scene.matrixWorld.clone().invert();
  return metas.map(o=>{ const rel=root.clone().multiply(o.matrixWorld); return {geo:o.geometry,mat:o.material,rel}; });
}
function scatter(scene,gltf,items,opts={}){ // items: [{x,z,s,r}]
  const meta=instanced(gltf); const box=new THREE.Box3().setFromObject(gltf.scene); const h=box.getSize(new THREE.Vector3()).y||1; const out=[];
  for(const m of meta){ const im=new THREE.InstancedMesh(m.geo,m.mat,items.length); im.castShadow=!!opts.shadow; im.receiveShadow=true; im.frustumCulled=false; const d=new THREE.Matrix4(),q=new THREE.Quaternion(),e=new THREE.Euler(),s=new THREE.Vector3(),p=new THREE.Vector3();
    items.forEach((it,i)=>{ const k=(it.s||1)*(opts.height?opts.height/h:1); e.set(it.tilt||0,it.r||0,0); q.setFromEuler(e); s.set(k*(it.sx||1),k*(it.sy||1),k); p.set(it.x,it.y||0,it.z); d.compose(p,q,s); im.setMatrixAt(i,d.multiply(m.rel)); });
    scene.add(im); out.push(im); }
  return out;
}
function placeModel(scene,gltf,{x,z,h,r=0,tilt=0,tint,y=0}){
  const o=gltf.scene.clone(true); const wrap=new THREE.Group(); wrap.add(o); const b=new THREE.Box3().setFromObject(o); const s=b.getSize(new THREE.Vector3()); const k=h/s.y; o.scale.setScalar(k);
  const b2=new THREE.Box3().setFromObject(o); o.position.set(-(b2.min.x+b2.max.x)/2,-b2.min.y,-(b2.min.z+b2.max.z)/2);
  o.traverse(c=>{ if(c.isMesh){ c.castShadow=true; c.receiveShadow=true; if(tint!=null){ c.material=c.material.clone(); c.material.color.setHex(tint); } } });
  wrap.position.set(x,y,z); wrap.rotation.set(tilt,r,0); scene.add(wrap); return wrap;
}
export function buildField(scene, A, scn){
  const g=new THREE.Group(); scene.add(g);
  const rnd=(a,b)=>a+Math.random()*(b-a);
  const ground=new THREE.Mesh(new THREE.PlaneGeometry(420,420),new THREE.MeshStandardMaterial({map:groundTexture(),roughness:1})); ground.rotation.x=-Math.PI/2; ground.receiveShadow=true; g.add(ground);
  const dirt=new THREE.Mesh(new THREE.PlaneGeometry(110,92),new THREE.MeshBasicMaterial({map:dirtTexture(),transparent:true,depthWrite:false})); dirt.rotation.x=-Math.PI/2; dirt.position.y=0.02; g.add(dirt);
  // scattered nature outside / edges
  const pines=[],rocks=[],bushes=[];
  for(let i=0;i<70;i++){ const a=Math.random()*6.28,r=rnd(52,150); pines.push({x:Math.cos(a)*r*1.1,z:Math.sin(a)*r,s:rnd(.8,1.5),r:Math.random()*6}); }
  for(let i=0;i<46;i++){ const x=rnd(-60,60),z=rnd(-52,52); if(Math.abs(x)<38&&Math.abs(z)<38&&Math.random()<.8) continue; rocks.push({x,z,s:rnd(.7,1.8),r:Math.random()*6,sx:1,sy:rnd(.7,1.2)}); }
  for(let i=0;i<110;i++){ const x=rnd(-80,80),z=rnd(-70,70); if(Math.abs(x)<44&&Math.abs(z)<44) continue; bushes.push({x,z,s:rnd(.7,1.3),r:Math.random()*6}); }
  scatter(g,A.pine,pines,{height:11,shadow:true}); scatter(g,A.rock1,rocks.slice(0,23),{height:2.8,shadow:true}); scatter(g,A.rock2,rocks.slice(23),{height:2.2,shadow:true}); scatter(g,A.bush,bushes,{height:1.4});
  // Roman ruins: marble colonnades along the sides, arches, temple, forts, coliseum backdrop
  const marble=0xece6d6;
  for(let side of [-1,1]){ for(let i=0;i<7;i++){ const z=-42+i*14+rnd(-1,1); const x=side*(46+rnd(0,1.5)); const broken=Math.random()<.35; placeModel(g,A.roman_pillar,{x,z,h:broken?rnd(3.5,5.5):8.2,r:Math.random()*6,tilt:broken?rnd(-.12,.12):0}); } }
  for(let i=0;i<9;i++){ const x=rnd(-70,70),z=rnd(-60,60); if(Math.abs(x)<44&&Math.abs(z)<44) continue; placeModel(g,A.column,{x,z,h:rnd(2.5,6),r:Math.random()*6,tilt:rnd(-.25,.25),tint:marble}); }
  placeModel(g,A.roman_arch,{x:-34,z:-46,h:14,r:0}); placeModel(g,A.roman_arch,{x:34,z:-46,h:14,r:0}); placeModel(g,A.roman_arch,{x:0,z:-58,h:17,r:0});
  placeModel(g,A.temple,{x:-62,z:-70,h:16,r:.4}); placeModel(g,A.coliseum,{x:48,z:-120,h:34,r:-.4});
  placeModel(g,A.coliseum,{x:-90,z:-140,h:40,r:.8});
  placeModel(g,A.tower,{x:-46,z:44,h:10,r:.3}); placeModel(g,A.tower,{x:46,z:44,h:10,r:-.3});
  for(let i=0;i<6;i++){ placeModel(g,A.wall,{x:-34+i*2.6+(i>2?1:0),z:48,h:2.4,r:0}); }
  // banners at the player edge
  const banners=[]; 
  for(const x of [-30,30]){ const b=new Banner('#a31d25','#2c6fd8','#e3b23c'); b.group.position.set(x,0,36); g.add(b.group); banners.push(b); }
  // river & bridge
  if(scn.river){ const rv=scn.river; const water=new THREE.Mesh(new THREE.PlaneGeometry(200,rv.half*2),new THREE.MeshStandardMaterial({color:0x3f7fa8,roughness:.25,metalness:.2,transparent:true,opacity:.9})); water.rotation.x=-Math.PI/2; water.position.set(0,0.06,rv.z); g.add(water);
    const bank=new THREE.Mesh(new THREE.PlaneGeometry(200,rv.half*2+2.2),new THREE.MeshStandardMaterial({color:0x6a5636,roughness:1})); bank.rotation.x=-Math.PI/2; bank.position.set(0,0.03,rv.z); g.add(bank);
    const stone=new THREE.MeshStandardMaterial({color:0xcfc6ae,roughness:.8});
    const deck=new THREE.Mesh(new THREE.BoxGeometry(rv.bridgeHalf*2,0.45,rv.half*2+2.6),stone); deck.position.set(rv.bridgeX,0.28,rv.z); deck.castShadow=deck.receiveShadow=true; g.add(deck);
    for(const sx of [-1,1]){ const rail=new THREE.Mesh(new THREE.BoxGeometry(0.5,0.9,rv.half*2+2.6),stone); rail.position.set(rv.bridgeX+sx*(rv.bridgeHalf-0.25),0.9,rv.z); rail.castShadow=true; g.add(rail);
      for(const sz of [-1,1]) placeModel(g,A.column_round,{x:rv.bridgeX+sx*(rv.bridgeHalf-0.25),z:rv.z+sz*(rv.half+1),h:2.6,tint:marble,y:0.5}); }
  }
  return {group:g,banners};
}

export function makeSky(){
  const geo=new THREE.SphereGeometry(500,24,16); const cols=[]; const p=geo.attributes.position; const top=new THREE.Color(0x4f8fe0), mid=new THREE.Color(0xa7c8ee), hor=new THREE.Color(0xf6e6c4);
  for(let i=0;i<p.count;i++){ const y=p.getY(i)/500; const c=y<0.05?hor.clone():y<0.35?hor.clone().lerp(mid,(y-0.05)/0.3):mid.clone().lerp(top,Math.min(1,(y-0.35)/0.5)); cols.push(c.r,c.g,c.b); }
  geo.setAttribute('color',new THREE.Float32BufferAttribute(cols,3));
  const m=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.BackSide,fog:false,depthWrite:false})); return m;
}
