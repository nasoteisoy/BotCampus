// Roman Battle 3D - game logic, input and UI
import * as THREE from 'three';
import { UNITS, ORDERS, SCENARIOS, ICONS } from './data.js';
import { initAudio, setMuted, isMuted, sfx } from './audio.js';
import { loadAssets, makeSoldier, Particles, Banner, buildField, makeSky } from './world.js';

for (const k in UNITS) UNITS[k].id = k;
const $ = (id)=>document.getElementById(id);
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({canvas, antialias:true, powerPreference:'high-performance'});
renderer.setPixelRatio(Math.min(window.devicePixelRatio||1, 2));
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xcfdcec);
scene.fog = new THREE.Fog(0xe6dcc4, 110, 330);
const camera = new THREE.PerspectiveCamera(45, 1, 0.5, 900);
scene.add(makeSky());
scene.add(new THREE.HemisphereLight(0xcfe3ff, 0x8a7448, 1.05));
const sun = new THREE.DirectionalLight(0xfff0d2, 3.0); sun.position.set(-40, 70, 36); sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048); const sc = sun.shadow.camera; sc.left=-60; sc.right=60; sc.top=60; sc.bottom=-60; sc.near=10; sc.far=220; sun.shadow.bias=-0.0006; sun.shadow.normalBias=0.04;
scene.add(sun); scene.add(sun.target);
const dust = new Particles(scene, 700, false), sparks = new Particles(scene, 500, true);

let A = null;                 // loaded assets
let field = null;             // current battlefield group
let state = 'loading';        // loading | title | battle | result
let paused = false, time = 0, scnIndex = 0, scn = null;
let cohorts = [], projectiles = [], selected = null, markers = [], resultTimer = 0, ended = false;
let shake = 0, lastThud = 0;
const cam = { y:0, x:0, z:14, yaw:0, pitch:0.93, dist:58 };
const unlocked = () => Math.min(SCENARIOS.length-1, +(localStorage.getItem('rb3d-unlocked')||0));

// ---------- helpers ----------
const rnd = (a,b)=>a+Math.random()*(b-a);
const dist2 = (a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const clamp = (v,a,b)=>Math.max(a,Math.min(b,v));
function angDiff(a,b){ let d=b-a; while(d>Math.PI)d-=2*Math.PI; while(d<-Math.PI)d+=2*Math.PI; return d; }
function toast(msg){ const t=$('toast'); t.textContent=msg; t.classList.add('show'); clearTimeout(toast._t); toast._t=setTimeout(()=>t.classList.remove('show'),1800); }
const foesOf = (c)=>cohorts.filter(o=>o.side!==c.side && !o.gone && o.hp>0);
const alive = (c)=>!c.gone && c.hp>0;
function inWater(x,z){ const r=scn&&scn.river; return !!r && Math.abs(z-r.z)<r.half && Math.abs(x-r.bridgeX)>r.bridgeHalf; }
function contact(a,b){ return (a.def.radius+b.def.radius)*0.82; }
function nearestFoe(c, maxD=1e9, filter){ let best=null,bd=maxD; for(const o of foesOf(c)){ if(filter&&!filter(o)) continue; const d=dist2(c,o); if(d<bd){bd=d;best=o;} } return best; }

// ---------- cohort creation ----------
function makeRing(r,color){ const m=new THREE.Mesh(new THREE.RingGeometry(r-0.16,r,56),new THREE.MeshBasicMaterial({color,transparent:true,opacity:.4,side:THREE.DoubleSide,depthWrite:false})); m.rotation.x=-Math.PI/2; m.position.y=0.07; m.renderOrder=2; scene.add(m); return m; }
function createCohort(key,x,z,side,idx){
  const def=UNITS[key]; const facing = side==='rome'? Math.PI : 0;     // rome starts at +z facing -z
  const c={ key, def, side, x, z, facing, hp:def.max, max:def.max, morale:100, soldiers:[], target:null, moveTo:null, testudo:false, charging:0, routing:0, gone:false, moving:false, engaged:false,
    cd:{volley:0,charge:0,rally:0}, kb:{x:0,z:0}, fireT:rnd(0,1), clashT:0, flankedT:0, think:rnd(0,.7), delay: side==='enemy'? rnd(2.5,6):0, idx, aliveN:def.n, shellT:rnd(1,3), dustT:0, lastHp:def.max, spread:1 };
  const tint = def.tint||'rome';
  for(let i=0;i<def.n;i++){ const s=makeSoldier(A,def,tint); const sl=slot(c,i); s.root.position.set(x+sl.x,0,z+sl.z); s.root.rotation.y=facing; scene.add(s.root); c.soldiers.push(s); }
  if(key==='onager'){ c.soldiers[0].root.visible=false; const o=A.catapult.scene.clone(true); const b=new THREE.Box3().setFromObject(o); const k=2.9/Math.max(b.getSize(new THREE.Vector3()).x,b.getSize(new THREE.Vector3()).z); const w=new THREE.Group(); const inner=new THREE.Group(); inner.add(o); o.scale.setScalar(k); const b2=new THREE.Box3().setFromObject(o); o.position.set(-(b2.min.x+b2.max.x)/2,-b2.min.y,-(b2.min.z+b2.max.z)/2); o.traverse(m=>{if(m.isMesh){m.castShadow=true;m.material=m.material.clone();m.material.color.multiplyScalar(1.1);}}); w.add(inner); w.rotation.y=facing; w.position.set(x,0,z); scene.add(w); c.machine=w; c.machineInner=inner; }
  const rcol = side==='rome'?0x3b8cff:0xd23a3a;
  c.ring=makeRing(def.radius+0.6,rcol); c.ring.position.set(x,0.07,z); c.rcol=rcol;
  const bn = side==='rome'? new Banner('#a31d25','#2c6fd8','#e3b23c') : new Banner({warband:'#4a3524',raiders:'#2f4a38',riders:'#2d3036',hunters:'#5a4a2a',rivals:'#2d2248'}[key]||'#333','#a32424','#d9d2c0');
  c.banner=bn; scene.add(bn.group);
  return c;
}
function slot(c,i){ const d=c.def; const cols=d.cols, rows=Math.ceil(d.n/cols); const col=i%cols, row=Math.floor(i/cols); const sp=d.sp*(c.testudo?0.68:1)*c.spread;
  const lx=(col-(cols-1)/2)*sp + (d.kind==='inf'&&d.side==='enemy'? Math.sin(i*7.3)*0.35:0); let lz=((rows-1)/2-row)*sp; if(c.engaged&&row===0&&d.kind!=='arc') lz+=0.7; if(c.testudo) lz+=0;
  const f=c.facing; const fx=Math.sin(f), fz=Math.cos(f), rx=Math.cos(f), rz=-Math.sin(f);
  return {x:rx*lx+fx*lz, z:rz*lx+fz*lz}; }

// ---------- battle setup ----------
function clearBattle(){
  for(const c of cohorts){ for(const s of c.soldiers) scene.remove(s.root); scene.remove(c.ring); scene.remove(c.banner.group); if(c.machine) scene.remove(c.machine); }
  for(const p of projectiles) scene.remove(p.mesh); for(const m of markers) scene.remove(m.mesh);
  cohorts=[]; projectiles=[]; markers=[]; selected=null; if(field){ scene.remove(field.group); for(const b of field.banners) scene.remove(b.group); field=null; }
}
function startBattle(i){
  initAudio(); clearBattle(); scnIndex=i; scn=SCENARIOS[i]; ended=false; paused=false; time=0; resultTimer=0;
  field=buildField(scene,A,scn);
  scn.you.forEach(([k,x,z],n)=>cohorts.push(createCohort(k,x,z,'rome',n)));
  scn.foe.forEach(([k,x,z],n)=>cohorts.push(createCohort(k,x,z,'enemy',n)));
  const portrait = innerHeight>innerWidth; Object.assign(cam,{x:0,z:portrait?7:3,yaw:0,pitch:0.9,dist:portrait?60:42});
  state='battle'; ['title','result','info'].forEach(id=>$(id).classList.add('hidden')); $('hud').classList.remove('hidden');
  buildCards(); selectCohort(cohorts.find(c=>c.side==='rome')); refreshHud(true);
  setTimeout(()=>{ sfx.horn(); toast(scn.name); }, 200);
  setPauseIcon();
}

// ---------- damage & effects ----------
function emitDust(x,z,n=3,power=1,col=0xb59a6a){ for(let i=0;i<n;i++) dust.emit(x+rnd(-.6,.6),rnd(.1,.4),z+rnd(-.6,.6),rnd(-1,1)*power,rnd(.4,1.4)*power,rnd(-1,1)*power,rnd(.7,1.4),rnd(.7,1.1),rnd(2.2,3.6),col,0); }
function emitSparks(x,y,z,n=5,power=1){ for(let i=0;i<n;i++) sparks.emit(x,y,z,rnd(-4,4)*power,rnd(1.5,5)*power,rnd(-4,4)*power,rnd(.18,.5),.28,.04,Math.random()<.5?0xffe08a:0xfff6d0,14); }
function addShake(v){ shake=Math.max(shake,v); }
function setCount(c){ // kill soldiers from the rear to match strength
  const want = c.hp<=0?0:Math.ceil(c.def.n*c.hp/c.max); 
  while(c.aliveN>want){ const s=[...c.soldiers].reverse().find(s=>!s.dead); if(!s)break; s.die(); c.aliveN--; emitDust(s.root.position.x,s.root.position.z,3,1.2); if(performance.now()-lastThud>140){ sfx.thud(0.22); lastThud=performance.now(); } }
  if(c.def.id==='onager'&&c.hp<=0&&c.machine){ emitDust(c.x,c.z,12,2.5,0x6b5a40); c.machine.visible=false; sfx.boom(); }
}
function flankMult(att,tgt){ const dx=att.x-tgt.x, dz=att.z-tgt.z; const l=Math.hypot(dx,dz)||1; const dot=(dx/l)*Math.sin(tgt.facing)+(dz/l)*Math.cos(tgt.facing); return dot<-0.5?1.7:Math.abs(dot)<0.45?1.3:1; }
function hurt(tgt,amount,kind,att){
  if(!alive(tgt)) return; let m=1; 
  if(kind==='ranged'){ m=tgt.def.rdef*(tgt.testudo?0.3:1); } else if(kind==='impact'){ m=tgt.testudo?0.45:1; if(tgt.def.antiCav&&att&&att.def.kind==='cav') m*=1.5; } else { m=tgt.def.melee*(tgt.testudo?0.75:1); }
  const d=amount*m; tgt.hp=Math.max(0,tgt.hp-d); tgt.morale=Math.max(0,tgt.morale-d*0.45*(att&&kind==='melee'&&flankMult(att,tgt)>1.25?1.7:1));
  setCount(tgt);
  if(tgt.hp<=0){ tgt.gone=false; tgt.ring.visible=false; tgt.banner.group.visible=false; if(tgt===selected) autoSelect(); refreshHud(true); }
  else if(tgt.morale<=8 && !tgt.routing){ tgt.routing=9; tgt.target=null; tgt.moveTo=null; tgt.testudo=false; if(tgt.side==='rome') toast('A cohort is routing! Use Rally'); }
}
function melee(c,t,dt){
  const frac=0.4+0.6*c.hp/c.max; let d=c.def.atk*frac*0.3*dt;
  const fm=flankMult(c,t); d*=fm; if(c.def.antiCav&&t.def.kind==='cav') d*=c.def.antiCav; if(c.testudo) d*=0.6; if(c.def.kind==='arc'||c.def.kind==='art') d*=0.7;
  if(fm>1.6&&t.side==='rome'&&!t.flankedT){ t.flankedT=4; toast('Flanked! A cohort is hit from behind'); }
  hurt(t,d,'melee',c);
  c.clashT-=dt; if(c.clashT<=0){ c.clashT=rnd(.28,.5); const mx=(c.x+t.x)/2+rnd(-1.5,1.5), mz=(c.z+t.z)/2+rnd(-1.5,1.5); emitSparks(mx,rnd(.8,1.8),mz,4,1); sfx.clang(); if(Math.random()<.35) addShake(0.12); }
}
function fireProjectile(c,t,kind,dmg,delay=0){
  const from=c.soldiers.filter(s=>!s.dead); const sf=from.length?from[(Math.random()*from.length)|0].root.position:{x:c.x,z:c.z};
  let tx=t.x+rnd(-2,2), tz=t.z+rnd(-2,2);
  const isShell=kind==='shell'; const mesh=new THREE.Mesh(isShell?new THREE.SphereGeometry(0.5,10,8):new THREE.BoxGeometry(0.06,0.06,kind==='pilum'?1.7:1.0),new THREE.MeshStandardMaterial({color:isShell?0x6a6a6a:kind==='pilum'?0x4a3a2a:0x8a6a3a,roughness:.8}));
  mesh.castShadow=true; scene.add(mesh); const d=Math.hypot(tx-sf.x,tz-sf.z); const dur=isShell?clamp(d/16,1.0,2.4):clamp(d/(kind==='pilum'?15:26),.35,1.4);
  projectiles.push({mesh,sx:sf.x,sz:sf.z,sy:isShell?1.2:1.7,tx,tz,t:-delay,dur,arc:isShell?9+d*0.15:2+d*0.1,kind,dmg,att:c,tgt:t});
  mesh.visible=delay<=0;
}
function landProjectile(p){
  const x=p.tx,z=p.tz;
  if(p.kind==='shell'){ emitDust(x,z,16,3.2,0x8a7650); emitSparks(x,1,z,10,1.4); sfx.boom(); addShake(0.45);
    for(const o of foesOf(p.att)){ const d=Math.hypot(o.x-x,o.z-z); if(d<UNITS.onager.splash+o.def.radius*0.5) hurt(o,p.dmg*(1-clamp(d/(UNITS.onager.splash+o.def.radius),0,0.7)),'ranged',p.att); } }
  else { emitDust(x,z,1,0.6); if(p.tgt&&alive(p.tgt)) hurt(p.tgt,p.dmg,'ranged',p.att); }
}
function marker(x,z,r,color,life=1.2){ const m=new THREE.Mesh(new THREE.RingGeometry(r-0.2,r,40),new THREE.MeshBasicMaterial({color,transparent:true,opacity:.9,side:THREE.DoubleSide,depthWrite:false})); m.rotation.x=-Math.PI/2; m.position.set(x,0.1,z); scene.add(m); markers.push({mesh:m,t:0,life,r}); }

// ---------- simulation ----------
function stepCohort(c,dt){
  if(c.gone||c.hp<=0) return;
  for(const k in c.cd) c.cd[k]=Math.max(0,c.cd[k]-dt); c.flankedT=Math.max(0,c.flankedT-dt);
  if(c.delay>0){ c.delay-=dt; } 
  // knockback
  if(Math.abs(c.kb.x)+Math.abs(c.kb.z)>0.01){ c.x+=c.kb.x*dt*4; c.z+=c.kb.z*dt*4; c.kb.x*=1-Math.min(1,dt*5); c.kb.z*=1-Math.min(1,dt*5); }
  if(c.target&&(!alive(c.target))) c.target=null;
  c.engaged=false; c.moving=false;
  let speed=c.def.speed;
  if(c.routing>0){ c.routing-=dt; const e=nearestFoe(c); let dx=c.x-(e?e.x:c.x), dz=c.z-(e?e.z:c.z+ (c.side==='rome'?-1:1)); if(!e) dz=c.side==='rome'?1:-1; const l=Math.hypot(dx,dz)||1; c.x+=dx/l*speed*1.25*dt; c.z+=dz/l*speed*1.25*dt; c.facing=Math.atan2(dx,dz); c.moving=true; c.morale+=dt*0.5;
    if(c.routing<=0){ if(c.morale<14) c.morale=14; if(Math.abs(c.x)>46||Math.abs(c.z)>46){ c.gone=true; hideCohort(c); } else c.routing=0.001; }
    if(c.routing<=0.0011&&c.morale>=14){ c.routing=0; } return; }
  if(c.delay>0) return;
  c.morale=Math.min(100,c.morale+dt*(c.engaged?0:1.5));
  // acquire
  if(!c.target&&!c.moveTo){ const acq=c.side==='enemy'?1e9:(c.def.ranged?c.def.range:contact(c,c)+3); const e=nearestFoe(c,acq); if(e) c.target=e; }
  let tx=null,tz=null;
  if(c.moveTo){ tx=c.moveTo.x; tz=c.moveTo.z; if(Math.hypot(tx-c.x,tz-c.z)<1.2){ c.moveTo=null; tx=null; } }
  else if(c.target){ const t=c.target; const d=dist2(c,t); const want=c.def.ranged?c.def.range*0.92:contact(c,t)-0.1;
    if(d>want){ tx=t.x; tz=t.z; } else { c.engaged=true; c.facing+=angDiff(c.facing,Math.atan2(t.x-c.x,t.z-c.z))*Math.min(1,dt*6); } }
  if(c.testudo) speed*=0.5; if(c.charging>0){ speed*=2.3; c.charging-=dt; } if(inWater(c.x,c.z)) speed*=0.45;
  if(tx!=null){ const dx=tx-c.x,dz=tz-c.z,l=Math.hypot(dx,dz)||1; const st=Math.min(l,speed*dt); c.x+=dx/l*st; c.z+=dz/l*st; c.moving=st>0.02; const want=Math.atan2(dx,dz); c.facing+=angDiff(c.facing,want)*Math.min(1,dt*(c.charging>0?3:4)); c.speedNow=speed; }
  // separation
  for(const o of cohorts){ if(o===c||!alive(o)||o.routing) continue; const d=dist2(c,o); const m=(c.def.radius+o.def.radius)*0.68; if(d<m&&d>0.001){ const push=(m-d)*0.5*Math.min(1,dt*8); const ux=(c.x-o.x)/d,uz=(c.z-o.z)/d; c.x+=ux*push; c.z+=uz*push; if(o.side===c.side||true){ o.x-=ux*push; o.z-=uz*push; } } }
  c.x=clamp(c.x,-50,50); c.z=clamp(c.z,-52,52);
  // combat
  const t=c.target;
  if(t&&alive(t)){ const d=dist2(c,t);
    if(c.def.ranged){ 
      if(d<=c.def.range+0.5&&!c.moving){ c.engaged=true; c.facing+=angDiff(c.facing,Math.atan2(t.x-c.x,t.z-c.z))*Math.min(1,dt*6);
        if(c.def.id==='onager'){ c.shellT-=dt; if(c.shellT<=0){ c.shellT=c.def.shellEvery; fireProjectile(c,t,'shell',c.def.shell,0); sfx.thud(0.5); addShake(0.15); c.recoil=0.5; } }
        else { c.fireT-=dt; if(c.fireT<=0){ c.fireT=0.6; const dmg=c.def.rdps*(0.4+0.6*c.hp/c.max)*0.6/2; fireProjectile(c,t,'arrow',dmg,0); fireProjectile(c,t,'arrow',dmg,0.12); if(Math.random()<.4) sfx.whoosh(); } } }
      if(d<=contact(c,t)){ melee(c,t,dt); } }
    else if(d<=contact(c,t)+0.4){ c.engaged=true; 
      if(c.charging>0){ c.charging=0; const imp=(c.def.chargeDmg||16)*(0.5+0.5*c.hp/c.max); hurt(t,imp,'impact',c); const ux=(t.x-c.x)/(d||1),uz=(t.z-c.z)/(d||1); t.kb.x+=ux*1.6; t.kb.z+=uz*1.6; emitSparks((c.x+t.x)/2,1.2,(c.z+t.z)/2,26,2); emitDust((c.x+t.x)/2,(c.z+t.z)/2,12,3); sfx.thud(0.7); sfx.clang(); addShake(0.7); if(t.testudo&&c.side==='rome') {} }
      melee(c,t,dt); } }
  // dust when marching
  if(c.moving){ c.dustT-=dt; if(c.dustT<=0){ c.dustT=c.charging>0?0.05:0.16; const s=c.soldiers[(Math.random()*c.soldiers.length)|0]; emitDust(s.root.position.x,s.root.position.z,1,c.charging>0?1.6:0.7); } }
}
function hideCohort(c){ for(const s of c.soldiers) s.root.visible=false; c.ring.visible=false; c.banner.group.visible=false; if(c.machine)c.machine.visible=false; if(c===selected) autoSelect(); refreshHud(true); }
function enemyAI(c,dt){
  if(!alive(c)||c.routing||c.delay>0) return; c.think-=dt; if(c.think>0) return; c.think=rnd(.6,1.1);
  if(!c.target||Math.random()<.15){ let t=null; const kinds=c.def.kind==='cav'?['arc','art']:null; if(kinds) t=nearestFoe(c,1e9,o=>kinds.includes(o.def.kind)&&!o.routing); if(!t) t=nearestFoe(c,1e9,o=>!o.routing); if(t) c.target=t; }
  const t=c.target; if(t&&c.def.canCharge&&!c.charging&&c.cd.charge<=0){ const d=dist2(c,t); if(d>9&&d<24){ c.charging=3; c.cd.charge=18; if(Math.random()<.6) sfx.horn(); } }
  if(c.def.id==='hunters'&&t&&dist2(c,t)<8&&Math.random()<.4){ c.moveTo={x:c.x+rnd(-4,4),z:c.z-6}; }
}
function updateCohorts(dt){
  for(const c of cohorts){ if(c.side==='enemy') enemyAI(c,dt); stepCohort(c,dt); }
}
function updateProjectiles(dt){
  for(let i=projectiles.length-1;i>=0;i--){ const p=projectiles[i]; p.t+=dt; if(p.t<0) continue; p.mesh.visible=true; const u=clamp(p.t/p.dur,0,1);
    const x=p.sx+(p.tx-p.sx)*u, z=p.sz+(p.tz-p.sz)*u, y=p.sy*(1-u)+0.4*u+Math.sin(u*Math.PI)*p.arc; p.mesh.position.set(x,y,z);
    const u2=clamp(u+0.04,0,1); const x2=p.sx+(p.tx-p.sx)*u2, z2=p.sz+(p.tz-p.sz)*u2, y2=p.sy*(1-u2)+0.4*u2+Math.sin(u2*Math.PI)*p.arc; if(p.kind!=='shell') p.mesh.lookAt(x2,y2,z2);
    if(p.kind==='shell'&&Math.random()<.5) dust.emit(x,y,z,0,0,0,.5,.5,1.4,0x777777,0);
    if(u>=1){ landProjectile(p); scene.remove(p.mesh); projectiles.splice(i,1); } }
}

// ---------- visuals sync ----------
function syncVisuals(dt){
  for(const c of cohorts){
    if(c.gone) continue; const def=c.def;
    for(let i=0;i<c.soldiers.length;i++){ const s=c.soldiers[i]; const r=s.root;
      if(s.dead){ s.deadT+=dt; if(s.deadT>9) r.position.y=-Math.min(2,(s.deadT-9)*0.7); if(s.deadT>12) r.visible=false; s.update(dt); continue; }
      if(def.id==='onager') continue;
      const sl=slot(c,i); const wob=c.moving?Math.sin(time*5+i)*0.08:0; let tx=c.x+sl.x+wob, tz=c.z+sl.z;
      const dx=tx-r.position.x, dz=tz-r.position.z, d=Math.hypot(dx,dz); const sp=Math.max((c.speedNow||def.speed)*1.35,3.2)*dt; const st=Math.min(d,sp);
      if(d>0.001){ r.position.x+=dx/d*st; r.position.z+=dz/d*st; }
      const mv=d>0.35||c.moving; const dir=(c.engaged&&c.target)?c.facing:(d>0.6?Math.atan2(dx,dz):c.facing);
      r.rotation.y+=angDiff(r.rotation.y,dir)*Math.min(1,dt*8); r.position.y=0;
      const fast=c.charging>0||c.routing>0||(def.horse&&mv&&(c.speedNow||0)>6);
      s.set(c.routing>0?'run':c.engaged&&!c.moving?'attack':mv?(fast?'run':'walk'):'idle');
      s.update(dt*(s.state==='walk'?clamp((c.speedNow||4)/4,.7,1.4):1)); }
    if(def.id==='onager'&&c.machine){ c.machine.position.set(c.x,0,c.z); c.machine.rotation.y+=angDiff(c.machine.rotation.y,c.facing)*Math.min(1,dt*3); c.recoil=Math.max(0,(c.recoil||0)-dt*2.5); c.machineInner.position.z=-Math.sin(c.recoil*3)*0.5; }
    // rings, banner
    const sel=c===selected; const t=time;
    c.ring.position.set(c.x,0.07,c.z); c.ring.material.color.setHex(c.rcol);
    c.ring.material.opacity = c.side==='rome'? (sel?0.75+Math.sin(t*5)*0.2:0.28) : 0.22+0.4*(c.hp/c.max);
    c.ring.scale.setScalar(sel?1+Math.sin(t*5)*0.03:1);
    const f=c.facing; c.banner.group.position.set(c.x-Math.sin(f)*(def.radius*0.9),0,c.z-Math.cos(f)*(def.radius*0.9)); c.banner.group.rotation.y=f+Math.PI/2*0; c.banner.update(t);
  }
  if(field) for(const b of field.banners) b.update(time);
  for(let i=markers.length-1;i>=0;i--){ const m=markers[i]; m.t+=dt; const u=m.t/m.life; m.mesh.scale.setScalar(1+u*0.4); m.mesh.material.opacity=Math.max(0,.9*(1-u)); if(u>=1){ scene.remove(m.mesh); markers.splice(i,1);} }
  // target ring on selected cohort target
  if(selected&&selected.target&&alive(selected.target)){ if(!targetRing){ targetRing=makeRing(3.4,0xe8b53a); targetRing.material.opacity=.95; } targetRing.visible=true; targetRing.position.set(selected.target.x,0.12,selected.target.z); targetRing.scale.setScalar(selected.target.def.radius/2.8+Math.sin(time*6)*0.04); }
  else if(targetRing) targetRing.visible=false;
}
let targetRing=null;

// ---------- orders ----------
function selectCohort(c){ if(!c||c.side!=='rome'||!alive(c)) return; selected=c; refreshHud(true); }
function autoSelect(){ const n=cohorts.find(c=>c.side==='rome'&&alive(c)); selected=n||null; }
function canDo(c,o){ const k=c.def.kind; if(o==='testudo') return k==='inf'||k==='arc'; if(o==='charge') return k==='inf'||k==='cav'; if(o==='volley') return k!=='art'; return true; }
function doOrder(o){
  const c=selected; if(!c||!alive(c)||state!=='battle'||paused) return; if(c.routing&&o!=='rally'){ toast('Routing! Rally it first'); return; }
  if(!canDo(c,o)){ toast(ORDERS[o].name+' is not for '+c.def.short); return; }
  sfx.tap();
  if(o==='attack'){ const t=(c.target&&alive(c.target))?c.target:nearestFoe(c); if(!t){return;} c.target=t; c.moveTo=null; c.testudo=false; toast('Advancing on '+t.def.short); marker(t.x,t.z,t.def.radius+1,0xe8b53a); }
  else if(o==='testudo'){ c.testudo=!c.testudo; if(c.testudo){ c.charging=0; } toast(c.testudo?'Testudo! Shields up':'Testudo off'); sfx.clang(); }
  else if(o==='volley'){ if(c.testudo){ toast('Drop Testudo first'); return; } if(c.cd.volley>0){ toast('Volley reloading'); return; }
    const rng=c.def.volleyRange||13; let t=(c.target&&alive(c.target)&&dist2(c,c.target)<=rng)?c.target:nearestFoe(c,rng); if(!t){ toast('No enemy in range'); return; }
    c.cd.volley=c.def.kind==='arc'?7:10; c.target=t; c.facing=Math.atan2(t.x-c.x,t.z-c.z); const total=c.def.volley||(c.def.kind==='cav'?7:13); const kind=c.def.kind==='arc'?'arrow':'pilum'; const n=c.def.kind==='arc'?18:9;
    for(let i=0;i<n;i++) fireProjectile(c,t,kind,total/n*(0.4+0.6*c.hp/c.max)*1.15,i*0.07); sfx.volley(); toast(kind==='arrow'?'Arrows away!':'Pilum volley!'); marker(t.x,t.z,t.def.radius+1,0xe8b53a); }
  else if(o==='charge'){ if(c.cd.charge>0){ toast('Charge recovering'); return; } const t=(c.target&&alive(c.target))?c.target:nearestFoe(c,34); if(!t||dist2(c,t)>36){ toast('No enemy to charge'); return; }
    c.cd.charge=16; c.charging=3.4; c.target=t; c.moveTo=null; c.testudo=false; sfx.charge(); toast('Charge!'); marker(t.x,t.z,t.def.radius+1,0xe8b53a); }
  else if(o==='rally'){ if(c.cd.rally>0){ toast('Rally recharging'); return; } c.cd.rally=22; c.hp=Math.min(c.max,c.hp+c.max*0.2); c.morale=Math.min(100,c.morale+45); c.routing=0; 
    for(let i=0;i<40;i++){ const a=Math.random()*6.28,r=rnd(0,c.def.radius+1.5); dust.emit(c.x+Math.cos(a)*r,rnd(.2,2.6),c.z+Math.sin(a)*r,0,rnd(.8,2),0,rnd(.9,1.6),.5,.15,0x3fe07a,0); }
    sparks.mat; marker(c.x,c.z,c.def.radius+0.8,0x3fbf6a,1.1); sfx.rally(); toast('Rally! Strength and morale restored'); }
  refreshHud(true);
}
function onGroundTap(x,z){
  if(state!=='battle') return;
  // nearest cohort within radius
  let best=null,bd=1e9; for(const c of cohorts){ if(!alive(c)) continue; const d=Math.hypot(c.x-x,c.z-z); if(d<c.def.radius+1.2&&d<bd){bd=d;best=c;} }
  if(best&&best.side==='rome'){ if(best===selected&&selected){ openInfo(best.def.id); } else { selectCohort(best); sfx.tap(); } return; }
  if(best&&best.side==='enemy'){ if(selected&&alive(selected)&&!paused){ const c=selected; if(c.routing){toast('Routing! Rally it first');return;} c.target=best; c.moveTo=null; c.testudo=false; toast('Attacking '+best.def.short); marker(best.x,best.z,best.def.radius+1,0xe8b53a); sfx.tap(); } else openInfo(best.def.id); return; }
  if(selected&&alive(selected)&&!paused){ if(selected.routing){toast('Routing! Rally it first');return;} selected.moveTo={x:clamp(x,-48,48),z:clamp(z,-50,50)}; selected.target=null; marker(x,z,1.4,0xe8b53a,0.9); sfx.tap(); }
}

// ---------- camera & input ----------
const ray=new THREE.Raycaster(), plane=new THREE.Plane(new THREE.Vector3(0,1,0),0);
function groundAt(px,py){ const v=new THREE.Vector2(px/innerWidth*2-1,-(py/innerHeight)*2+1); ray.setFromCamera(v,camera); const p=new THREE.Vector3(); return ray.ray.intersectPlane(plane,p)?p:null; }
const ptrs=new Map(); let tapStart=null, pinch=null;
canvas.addEventListener('pointerdown',e=>{ canvas.setPointerCapture(e.pointerId); ptrs.set(e.pointerId,{x:e.clientX,y:e.clientY,sx:e.clientX,sy:e.clientY,btn:e.button}); if(ptrs.size===1) tapStart={t:performance.now(),x:e.clientX,y:e.clientY,moved:false}; else { tapStart=null; pinch=pinchState(); } });
canvas.addEventListener('pointermove',e=>{ const p=ptrs.get(e.pointerId); if(!p) return; const dx=e.clientX-p.x, dy=e.clientY-p.y; p.x=e.clientX; p.y=e.clientY;
  if(ptrs.size===1){ if(tapStart&&Math.hypot(e.clientX-tapStart.x,e.clientY-tapStart.y)>8) tapStart.moved=true; if(tapStart&&tapStart.moved){ if(p.btn===2||e.ctrlKey){ cam.yaw-=dx*0.006; } else panCam(dx,dy); } }
  else if(ptrs.size===2&&pinch){ const s=pinchState(); cam.dist=clamp(cam.dist*pinch.d/Math.max(10,s.d),16,110); cam.yaw+=angDiff(s.a,pinch.a)*-1; const mdx=s.cx-pinch.cx, mdy=s.cy-pinch.cy; panCam(mdx,mdy); pinch=s; } });
function pinchState(){ const [a,b]=[...ptrs.values()]; return {d:Math.hypot(a.x-b.x,a.y-b.y),a:Math.atan2(b.y-a.y,b.x-a.x),cx:(a.x+b.x)/2,cy:(a.y+b.y)/2}; }
function endPtr(e){ if(!ptrs.has(e.pointerId)) return; const was=ptrs.size; ptrs.delete(e.pointerId); if(was===1&&tapStart&&!tapStart.moved&&performance.now()-tapStart.t<450&&e.type==='pointerup'){ const g=groundAt(e.clientX,e.clientY); if(g) onGroundTap(g.x,g.z); } if(ptrs.size<2) pinch=null; if(ptrs.size===0) tapStart=null; }
canvas.addEventListener('pointerup',endPtr); canvas.addEventListener('pointercancel',endPtr); canvas.addEventListener('contextmenu',e=>e.preventDefault());
canvas.addEventListener('wheel',e=>{ e.preventDefault(); cam.dist=clamp(cam.dist*(1+Math.sign(e.deltaY)*0.09),16,110); },{passive:false});
function panCam(dx,dy){ const k=cam.dist*0.0019; const rx=Math.cos(cam.yaw), rz=-Math.sin(cam.yaw), fx=-Math.sin(cam.yaw), fz=-Math.cos(cam.yaw); cam.x-=dx*k*rx - dy*k*fx*1.1; cam.z-=dx*k*rz - dy*k*fz*1.1; cam.x=clamp(cam.x,-50,50); cam.z=clamp(cam.z,-50,60); }
const keys={}; addEventListener('keydown',e=>{ keys[e.key.toLowerCase()]=true; if(state!=='battle')return; const k=e.key.toLowerCase(); if(k===' '){ e.preventDefault(); togglePause(); } const m={'1':'attack','2':'testudo','3':'volley','4':'charge','5':'rally'}[k]; if(m) doOrder(m); });
addEventListener('keyup',e=>{ keys[e.key.toLowerCase()]=false; });
function updateCamera(dt){
  if(keys['q']) cam.yaw+=dt*1.2; if(keys['e']) cam.yaw-=dt*1.2; const sp=dt*cam.dist*0.6; if(keys['a']||keys['arrowleft']){cam.x-=Math.cos(cam.yaw)*sp;cam.z+=Math.sin(cam.yaw)*sp;} if(keys['d']||keys['arrowright']){cam.x+=Math.cos(cam.yaw)*sp;cam.z-=Math.sin(cam.yaw)*sp;} if(keys['w']||keys['arrowup']){cam.x-=Math.sin(cam.yaw)*sp;cam.z-=Math.cos(cam.yaw)*sp;} if(keys['s']||keys['arrowdown']){cam.x+=Math.sin(cam.yaw)*sp;cam.z+=Math.cos(cam.yaw)*sp;}
  const cp=Math.cos(cam.pitch), sp2=Math.sin(cam.pitch); const px=cam.x+Math.sin(cam.yaw)*cp*cam.dist, py=sp2*cam.dist+cam.y, pz=cam.z+Math.cos(cam.yaw)*cp*cam.dist;
  shake=Math.max(0,shake-dt*1.8); camera.position.set(px+rnd(-1,1)*shake,py+rnd(-1,1)*shake,pz+rnd(-1,1)*shake); camera.lookAt(cam.x,cam.y,cam.z);
  sun.target.position.set(cam.x,0,cam.z); sun.position.set(cam.x-40,70,cam.z+36);
}
function resize(){ const w=innerWidth,h=innerHeight; renderer.setSize(w,h,false); camera.aspect=w/h; camera.fov=h>w?58:45; camera.updateProjectionMatrix(); }
addEventListener('resize',resize); resize();

// ---------- HUD ----------
function svgInto(el,key){ el.innerHTML=ICONS[key]||''; }
const ORDER_KEYS=['attack','testudo','volley','charge','rally'];
function buildOrders(){ const box=$('orders'); box.innerHTML=''; for(const o of ORDER_KEYS){ const b=document.createElement('button'); b.className='ob'; b.dataset.o=o; b.innerHTML='<span class="ic"></span><em>'+ORDERS[o].name+'</em><span class="cdf"></span>'; svgInto(b.querySelector('.ic'),o); pressable(b,()=>doOrder(o),()=>openInfo('order:'+o)); box.appendChild(b); } }
function pressable(el,onTap,onLong){ let t=null,fired=false; el.addEventListener('pointerdown',e=>{ fired=false; clearTimeout(t); t=setTimeout(()=>{ fired=true; onLong&&onLong(); },520); });
  const up=(e)=>{ clearTimeout(t); if(e.type==='pointerup'&&!fired) onTap(); }; el.addEventListener('pointerup',up); el.addEventListener('pointerleave',()=>clearTimeout(t)); el.addEventListener('pointercancel',()=>clearTimeout(t)); el.addEventListener('contextmenu',e=>e.preventDefault()); }
function buildCards(){ const box=$('cards'); box.innerHTML=''; for(const c of cohorts.filter(c=>c.side==='rome')){ const b=document.createElement('button'); b.className='cc'; b.innerHTML='<span class="ic"></span><span>'+c.def.short+'</span><span class="hp"><b></b></span>'; svgInto(b.querySelector('.ic'),c.def.id); c.card=b; pressable(b,()=>{ if(c===selected) openInfo(c.def.id); else { selectCohort(c); sfx.tap(); } },()=>openInfo(c.def.id)); box.appendChild(b); } }
let hudT=0;
function refreshHud(force){
  hudT-=0.016; if(!force&&hudT>0) return; hudT=0.15;
  let you=0,youMax=0,foe=0,foeMax=0; for(const c of cohorts){ const v=alive(c)?c.hp:0; if(c.side==='rome'){you+=v;youMax+=c.max;} else {foe+=v;foeMax+=c.max;} }
  $('barYou').style.width=(youMax?you/youMax*100:0)+'%'; $('barFoe').style.width=(foeMax?foe/foeMax*100:0)+'%';
  for(const c of cohorts){ if(!c.card) continue; c.card.classList.toggle('sel',c===selected); c.card.classList.toggle('dead',!alive(c)); c.card.querySelector('.hp b').style.width=(alive(c)?c.hp/c.max*100:0)+'%'; c.card.querySelector('.hp b').style.background=c.routing>0?'#d23a3a':'#3fbf6a'; }
  document.querySelectorAll('.ob').forEach(b=>{ const o=b.dataset.o; const c=selected; const ok=c&&alive(c)&&canDo(c,o); b.classList.toggle('dis',!ok); const cd=c?(o==='volley'?c.cd.volley:o==='charge'?c.cd.charge:o==='rally'?c.cd.rally:0):0; const mx=o==='volley'?(c&&c.def.kind==='arc'?7:10):o==='charge'?16:22; b.classList.toggle('cd',cd>0); b.querySelector('.cdf').style.height=(cd>0?cd/mx*100:0)+'%'; b.classList.toggle('on',o==='testudo'&&!!c&&c.testudo); });
}
function setPauseIcon(){ const b=$('bPause'); svgInto(b.querySelector('.ic'),paused?'play':'pause'); b.querySelector('em').textContent=paused?'Resume':'Pause'; svgInto($('bMute').querySelector('.ic'),isMuted()?'mute':'sound'); $('bMute').querySelector('em').textContent=isMuted()?'Muted':'Sound'; svgInto($('bView').querySelector('.ic'),'view'); svgInto($('bInfo').querySelector('.ic'),'info'); }
function togglePause(){ if(state!=='battle')return; paused=!paused; setPauseIcon(); toast(paused?'Paused':'Go!'); }
$('bPause').onclick=togglePause;
$('bMute').onclick=()=>{ initAudio(); setMuted(!isMuted()); setPauseIcon(); };
$('bView').onclick=()=>{ const you=cohorts.filter(c=>c.side==='rome'&&alive(c)); const foe=cohorts.filter(c=>c.side==='enemy'&&alive(c)); const all=[...you,...foe]; if(!all.length)return; const cx=all.reduce((s,c)=>s+c.x,0)/all.length, cz=all.reduce((s,c)=>s+c.z,0)/all.length; Object.assign(cam,{x:cx,z:cz,yaw:0,pitch:0.9,dist:innerHeight>innerWidth?48:40}); };
$('bInfo').onclick=()=>{ openInfo(selected?selected.def.id:'hastati'); };

// ---------- info cards ----------
const INFO_KEYS=[...Object.keys(UNITS), ...Object.keys(ORDERS).map(o=>'order:'+o)]; let infoIdx=0; let wasPaused=false;
function infoData(key){ if(key.startsWith('order:')){ const o=ORDERS[key.slice(6)]; return {icon:key.slice(6),name:o.name,tag:'Order',cls:'order',desc:o.desc,pro:o.pro,con:o.con}; } const u=UNITS[key]; return {icon:key,name:u.name,tag:u.side==='rome'?'Your unit':'Enemy unit',cls:u.side==='rome'?'':'enemy',desc:u.desc,pro:u.pro,con:u.con}; }
function openInfo(key){ infoIdx=Math.max(0,INFO_KEYS.indexOf(key)); renderInfo(); wasPaused=paused; if(state==='battle'&&!paused){ paused=true; } $('info').classList.remove('hidden'); sfx.tap(); }
function renderInfo(){ const d=infoData(INFO_KEYS[infoIdx]); $('infoPic').innerHTML=ICONS[d.icon]; $('infoTag').textContent=d.tag; $('infoTag').className='tag '+d.cls; $('infoName').textContent=d.name; $('infoDesc').textContent=d.desc; $('infoPro').textContent=d.pro; $('infoCon').textContent=d.con; stopSpeech(); }
function stopSpeech(){ try{ window.speechSynthesis&&speechSynthesis.cancel(); }catch(e){} }
$('iRead').onclick=()=>{ const d=infoData(INFO_KEYS[infoIdx]); try{ if(!window.speechSynthesis){ toast('Read aloud not supported here'); return; } stopSpeech(); const u=new SpeechSynthesisUtterance(d.name+'. '+d.desc+' For you: '+d.pro+' Against you: '+d.con); u.rate=1; speechSynthesis.speak(u); }catch(e){ toast('Read aloud not available'); } };
$('iPrev').onclick=()=>{ infoIdx=(infoIdx+INFO_KEYS.length-1)%INFO_KEYS.length; renderInfo(); };
$('iNext').onclick=()=>{ infoIdx=(infoIdx+1)%INFO_KEYS.length; renderInfo(); };
$('iClose').onclick=()=>{ stopSpeech(); $('info').classList.add('hidden'); paused=wasPaused; setPauseIcon(); };
svgInto($('iRead').querySelector('.ic'),'speaker');

// ---------- title / result ----------
function buildTitle(){ const box=$('battles'); box.innerHTML=''; const u=unlocked(); SCENARIOS.forEach((s,i)=>{ const b=document.createElement('button'); b.className='bt'+(i>u?' lock':''); b.innerHTML='<span class="n">'+(i+1)+'</span><span>'+s.name+'<small>'+(i>u?'Locked. Win the last battle first.':s.blurb)+'</small></span>'; b.onclick=()=>{ if(i<=u) startBattle(i); }; box.appendChild(b); }); }
function showResult(win){
  state='result'; $('hud').classList.add('hidden'); $('result').classList.remove('hidden'); const last=scnIndex>=SCENARIOS.length-1;
  $('resTitle').textContent=win?(last?'Rome Triumphant!':'Victory!'):'Defeat'; $('resTitle').style.color=win?'#ffe3a0':'#ff8a8a';
  const yl=cohorts.filter(c=>c.side==='rome'&&alive(c)).length, yt=cohorts.filter(c=>c.side==='rome').length;
  $('resText').textContent=win?('The field is yours. '+yl+' of '+yt+' cohorts still stand.'):'Your legion was broken. Try new orders: flank, Testudo, and Rally.';
  $('bNext').classList.toggle('hidden',!win||last); if(win&&scnIndex<SCENARIOS.length-1) localStorage.setItem('rb3d-unlocked',Math.max(unlocked(),scnIndex+1)); sfx[win?'win':'lose']();
}
$('bNext').onclick=()=>startBattle(scnIndex+1); $('bReplay').onclick=()=>startBattle(scnIndex);
$('bMenu').onclick=()=>{ clearBattle(); state='title'; $('result').classList.add('hidden'); $('title').classList.remove('hidden'); $('hud').classList.add('hidden'); buildTitle(); };

// ---------- main loop ----------
let last=performance.now();
function frame(now){
  requestAnimationFrame(frame); let dt=Math.min(0.05,(now-last)/1000); last=now;
  if(state==='battle'||state==='result'){ if(!paused){ simulate(dt); } else syncPaused(); }
  else if(state==='title'&&field){ time+=dt; }
  updateCamera(dt);
  const scale=renderer.domElement.height/(2*Math.tan(THREE.MathUtils.degToRad(camera.fov/2)));
  dust.update(paused?0:dt,scale); sparks.update(paused?0:dt,scale);
  renderer.render(scene,camera);
}
function simulate(dt){ time+=dt; if(state==='battle'){ updateCohorts(dt); updateProjectiles(dt); }
  syncVisuals(dt); refreshHud(false);
  if(state==='battle'&&!ended){ const y=cohorts.filter(c=>c.side==='rome'&&alive(c)).length, f=cohorts.filter(c=>c.side==='enemy'&&alive(c)).length; if(!y||!f){ ended=true; resultTimer=2.2; endWin=y>0; } }
  if(ended&&state==='battle'){ resultTimer-=dt; if(resultTimer<=0) showResult(endWin); } }
let endWin=false;
function syncPaused(){}
window.__rb={ start:startBattle, advance(sec){ const n=Math.round(sec/0.05); for(let i=0;i<n;i++) simulate(0.05); }, cam:(o)=>Object.assign(cam,o), hud(v){ $('hud').classList.toggle('hidden',!v); }, get cohorts(){return cohorts;}, select:(i)=>selectCohort(cohorts[i]), order:doOrder, state:()=>({state,time,y:cohorts.filter(c=>c.side==='rome'&&alive(c)).length,f:cohorts.filter(c=>c.side==='enemy'&&alive(c)).length}) };

// ---------- boot ----------
(async function boot(){
  try{ A=await loadAssets(p=>{ $('loadfill').style.width=(p*100|0)+'%'; $('loadtxt').textContent='Loading legions... '+(p*100|0)+'%'; }); }
  catch(e){ $('loadtxt').textContent='Could not load models. Check your connection and reload.'; console.error(e); return; }
  buildOrders(); setPauseIcon(); $('loadwrap').classList.add('hidden'); $('battles').classList.remove('hidden'); buildTitle(); state='title';
  // title backdrop: empty field
  field=buildField(scene,A,{}); Object.assign(cam,{x:0,z:20,yaw:0.5,pitch:0.45,dist:60});
  const spin=()=>{ if(state==='title'){ cam.yaw+=0.0015; } requestAnimationFrame(spin); }; spin();
  if(new URLSearchParams(location.search).get('auto')){ startBattle(+new URLSearchParams(location.search).get('auto')-1); }
})();
requestAnimationFrame(frame);
