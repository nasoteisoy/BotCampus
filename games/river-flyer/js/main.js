
import * as THREE from 'three';
import {clamp,lerp,damp,smooth} from './util.js';
import {U,Post,Shadows} from './gfx.js';
import {World,WU,cx,slope} from './world.js';
import {Bird} from './bird.js';
import {Gates,GATE_R} from './gates.js';
import {Sfx} from './audio.js';

const $=id=>document.getElementById(id);
const store={get(k,d){try{const v=localStorage.getItem('riverflyer.'+k);return v===null?d:JSON.parse(v);}catch{return d;}},set(k,v){try{localStorage.setItem('riverflyer.'+k,JSON.stringify(v));}catch{}}};

// ---------- tuning ----------
const TUNE={gravity:21,flapV:7.4,maxFall:13,spacing:24,first:42,ceil:14.5,floor:.4,hitR:.38,birdScale:1.25};
const ramp=n=>{const t=clamp(n/40);return{speed:lerp(10,14,t),gap:lerp(4.8,3.7,t),step:lerp(2.2,4.2,clamp(n/30))};};

const QUALITY={
  low:{label:'Low',dpr:1,maxPx:6e5,shadow:0,refl:0,msaa:0,bloomDiv:4,bloomLevels:2,density:.45,view:5},
  med:{label:'Med',dpr:1.25,maxPx:1.1e6,shadow:1024,shadowEvery:2,refl:.3,reflEvery:2,msaa:0,bloomDiv:3,bloomLevels:3,density:.6,view:5},
  high:{label:'High',dpr:2,maxPx:2.6e6,shadow:2048,shadowEvery:1,refl:.5,reflEvery:1,reflFull:true,msaa:4,bloomDiv:2,bloomLevels:5,density:1,view:6},
};
const ORDER=['low','med','high'];

const canvas=$('c');
let renderer;
try{renderer=new THREE.WebGLRenderer({canvas,antialias:false,stencil:false,powerPreference:'high-performance'});}
catch(e){$('loadtxt').textContent='This device cannot run 3D graphics.';throw e;}
renderer.toneMapping=THREE.NoToneMapping; renderer.outputColorSpace=THREE.LinearSRGBColorSpace; renderer.info.autoReset=false;

function detectQuality(){
  let gpu='';try{const gl=renderer.getContext(),x=gl.getExtension('WEBGL_debug_renderer_info');gpu=String(gl.getParameter(x?x.UNMASKED_RENDERER_WEBGL:gl.RENDERER));}catch{}
  const mobile=matchMedia('(pointer:coarse)').matches||/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
  const mem=navigator.deviceMemory||8, cores=navigator.hardwareConcurrency||8;
  if(/swiftshader|llvmpipe|software|basic render/i.test(gpu))return 'low';
  if(mobile)return(mem<=3||cores<=4||/Mali-G5|Mali-G3|Mali-T|Adreno.*[3-5]\d\d|PowerVR/i.test(gpu))?'low':'med';
  if(/Intel|UHD|Iris/i.test(gpu)||cores<=4)return 'med';
  return 'high';
}
let qName=store.get('quality',null), userQ=!!QUALITY[qName];
if(!userQ)qName=detectQuality();

// ---------- load ----------
const TEX={rock:1,rock2:1,rock_n:0,rock2_n:0,grass:1,pebbles:1,bark:1,sky:1,water_n:0,foliage:1,noise:0};
const T={}; let loaded=0; const loader=new THREE.TextureLoader();
try{
  await Promise.all(Object.entries(TEX).map(async([k,srgb])=>{
    const t=await loader.loadAsync('./tex/'+k+(k==='noise'?'.png':'.webp'));
    if(srgb)t.colorSpace=THREE.SRGBColorSpace;
    t.wrapS=t.wrapT=THREE.RepeatWrapping;
    if(k==='sky')t.wrapT=THREE.ClampToEdgeWrapping;
    if(k==='foliage'){t.wrapS=t.wrapT=THREE.ClampToEdgeWrapping;}
    t.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());
    T[k]=t; $('barfill').style.width=(++loaded/12*100)+'%';
  }));
}catch(e){$('loadtxt').textContent='Loading failed. Please reload.';throw e;}
U.uNoise.value=T.noise;
await new Promise(r=>setTimeout(r,20));

const scene=new THREE.Scene();
const cam=new THREE.PerspectiveCamera(55,1,.2,2500);
const world=new World(scene,T), bird=new Bird(scene), gateView=new Gates(scene,10);
const post=new Post(renderer), shadows=new Shadows(renderer,1024);

// particles: feathers + droplets
const NP=70, parts=[];
const pMesh=new THREE.InstancedMesh(new THREE.OctahedronGeometry(1,0),new THREE.MeshBasicMaterial({color:0xffffff}),NP);
pMesh.frustumCulled=false; pMesh.count=0; scene.add(pMesh);
const dummy=new THREE.Object3D(), pcol=new THREE.Color();
function burst(p,kind,n=40){
  for(let i=0;i<n;i++){if(parts.length>=NP)parts.shift();
    const a=Math.random()*6.28,s=1+Math.random()*3;
    parts.push({kind,p:p.clone(),v:kind==='drop'?new THREE.Vector3(Math.cos(a)*s*.7,3+Math.random()*5,Math.sin(a)*s*.7):new THREE.Vector3(Math.cos(a)*s,Math.random()*3,Math.sin(a)*s),life:1+Math.random()*.8,r:Math.random()*6});}
}
function updateParts(dt){
  for(let i=parts.length-1;i>=0;i--){const q=parts[i];q.life-=dt;
    if(q.kind==='drop'){q.v.y-=14*dt;if(q.p.y<0)q.life=0;}else{q.v.multiplyScalar(Math.exp(-dt*3));q.v.y-=1.5*dt;}
    q.p.addScaledVector(q.v,dt);q.r+=dt*5;if(q.life<=0)parts.splice(i,1);}
  parts.forEach((q,i)=>{const k=Math.min(1,q.life*2);dummy.position.copy(q.p);dummy.rotation.set(q.r,q.r*.7,0);
    if(q.kind==='drop'){dummy.scale.setScalar(.06*k);pcol.setRGB(1.6,1.9,2);}else if(q.kind==='spark'){dummy.scale.setScalar(.07*k);pcol.setRGB(4,3,1);}else{dummy.scale.set(.12*k,.02,.06*k);pcol.setRGB(1.8,1.2,.15);}
    dummy.updateMatrix();pMesh.setMatrixAt(i,dummy.matrix);pMesh.setColorAt(i,pcol);});
  pMesh.count=parts.length;pMesh.instanceMatrix.needsUpdate=true;if(pMesh.instanceColor)pMesh.instanceColor.needsUpdate=true;
}

// drifting leaves and petals around the camera
const NL=70, leafGeo=new THREE.PlaneGeometry(.16,.09);
const lA=new Float32Array(NL*4); for(let i=0;i<NL;i++){lA.set([Math.random(),Math.random(),Math.random(),Math.random()],i*4);}
leafGeo.setAttribute('aR',new THREE.InstancedBufferAttribute(lA,4));
const leafMat=new THREE.ShaderMaterial({uniforms:{uTime:U.uTime,uBox:{value:new THREE.Vector3()},uSunCol:U.uSunCol,uSkyCol:U.uSkyCol},side:THREE.DoubleSide,
  vertexShader:`attribute vec4 aR; uniform float uTime; uniform vec3 uBox; varying vec2 vUv; varying float vK; varying vec4 vR;
  void main(){vUv=uv;vR=aR;vec3 S=vec3(16.,9.,26.);
    vec3 p=vec3(aR.x,aR.y,aR.z)*S+vec3(sin(uTime*.7+aR.w*20.)*1.2,-uTime*(.25+aR.w*.3),uTime*.4*aR.w);
    p=mod(p-uBox+S*.5,S)+uBox-S*.5;
    float a=uTime*(1.+aR.w*2.)+aR.x*30.; mat3 r=mat3(cos(a),sin(a),0.,-sin(a),cos(a),0.,0.,0.,1.)*mat3(1.,0.,0.,0.,cos(a*.7),sin(a*.7),0.,-sin(a*.7),cos(a*.7));
    vec4 w=vec4(p+r*position*(1.+aR.y),1.); vK=1.-smoothstep(8.,13.,length(p-cameraPosition));
    gl_Position=projectionMatrix*viewMatrix*w;}`,
  fragmentShader:`uniform vec3 uSunCol,uSkyCol; varying vec2 vUv; varying float vK; varying vec4 vR;
  void main(){vec2 q=vUv*2.-1.; if(abs(q.y)>1.-q.x*q.x) discard; if(vK<.02)discard;
    vec3 c=vR.w<.75?mix(vec3(.18,.42,.05),vec3(.5,.6,.08),vR.x):(vR.w<.9?vec3(1.,.82,.2):vec3(1.,.4,.45));
    c*=uSkyCol*.8+uSunCol*.45; c*=.85+.3*vUv.x;
    gl_FragColor=vec4(c,1.);}`});
const leaves=new THREE.InstancedMesh(leafGeo,leafMat,NL); leaves.frustumCulled=false;
for(let i=0;i<NL;i++)leaves.setMatrixAt(i,new THREE.Matrix4()); scene.add(leaves);

// ---------- reflection ----------
const reflRT=post.target(256,256,{depthBuffer:true}), rcam=new THREE.PerspectiveCamera();
WU.tRefl.value=reflRT.texture;
const tmpA=new THREE.Vector3(),tmpB=new THREE.Vector3();
function renderReflection(){
  rcam.position.set(cam.position.x,-cam.position.y,cam.position.z);
  cam.getWorldDirection(tmpA); tmpB.copy(cam.position).add(tmpA); tmpB.y=-tmpB.y;
  rcam.up.set(0,1,0).applyQuaternion(cam.quaternion); rcam.up.y*=-1;
  rcam.lookAt(tmpB); rcam.updateMatrixWorld();
  rcam.projectionMatrix.copy(cam.projectionMatrix); rcam.projectionMatrixInverse.copy(cam.projectionMatrixInverse);
  WU.uReflM.value.set(.5,0,0,.5,0,.5,0,.5,0,0,.5,.5,0,0,0,1).multiply(rcam.projectionMatrix).multiply(rcam.matrixWorldInverse);
  world.setReflect(true,!!Q.reflFull); leaves.visible=false; U.uClip.value=-.05; WU.tRefl.value=null;
  renderer.setRenderTarget(reflRT); renderer.render(scene,rcam);
  world.setReflect(false); leaves.visible=true; U.uClip.value=-1e5; WU.tRefl.value=reflRT.texture;
}

// ---------- sizing / quality ----------
let Q=QUALITY[qName], frameN=0, forceRefresh=true;
function resize(){
  const w=Math.max(1,innerWidth),h=Math.max(1,innerHeight);
  let pr=Math.min(devicePixelRatio||1,Q.dpr); pr=Math.min(pr,Math.sqrt(Q.maxPx/(w*h)));
  renderer.setPixelRatio(pr); renderer.setSize(w,h,false);
  const W=canvas.width,H=canvas.height; post.resize(W,H,Q);
  if(Q.refl)reflRT.setSize(Math.max(64,W*Q.refl|0),Math.max(64,H*Q.refl|0));
  cam.aspect=w/h; cam.updateProjectionMatrix(); forceRefresh=true;
}
function setQuality(n){
  qName=n;Q=QUALITY[n];
  U.uShadowOn.value=Q.shadow?1:0; if(Q.shadow)shadows.setSize(Q.shadow);
  WU.uReflOn.value=Q.refl?1:0;
  world.setQuality(Q.density,Q.view,n!=='high');
  $('quality').querySelector('span').textContent=Q.label;
  [...$('quality').querySelectorAll('rect')].forEach((r,i)=>r.setAttribute('opacity',i<=ORDER.indexOf(n)?1:.3));
  resize(); perf.t=0; perf.n=0;
}
const perf={t:0,n:0,fps:0};

// ---------- game state ----------
const sfx=new Sfx(!!store.get('muted',false));
const G={state:'ready',t:0,s:0,y:5.5,v:0,speed:6,score:0,best:+store.get('best',0)||0,gates:[],n:0,lastY:5.5,nextS:0,dead:0,wet:false,cause:'',pitch:0,roll:0,shake:0,flash:0,camY:5.5,camK:0,flaps:0,lookY:5.5};

function showMute(){const b=$('mute');b.querySelector('.w').style.display=sfx.muted?'none':'';b.querySelector('.x').style.display=sfx.muted?'':'none';b.querySelector('span').textContent=sfx.muted?'Muted':'Sound';b.setAttribute('aria-pressed',sfx.muted);}
function ui(){
  $('start').classList.toggle('on',G.state==='ready');
  $('over').classList.toggle('on',G.state==='dead'&&G.dead>.8);
  $('score').classList.toggle('on',G.state==='play'||(G.state==='dead'&&G.dead<=.8));
  $('best0').textContent=G.best?'Best '+G.best:'';
}
function addGate(){
  const R=ramp(G.n); let y=5.5;
  if(G.n>0){const d=(.35+Math.random()*.65)*R.step; let dir=Math.random()<.5?-1:1;
    if(G.lastY+dir*d>9.5||G.lastY+dir*d<3.4)dir=-dir; y=clamp(G.lastY+dir*d,3.4,9.5);}
  G.gates.push({s:G.nextS,x:cx(G.nextS),y,gap:R.gap,done:false,fade:1,glow:0});
  G.lastY=y;G.n++;G.nextS+=TUNE.spacing;
}
function start(){
  Object.assign(G,{state:'play',v:0,score:0,gates:[],n:0,lastY:5.5,nextS:G.s+TUNE.first,dead:0,wet:false,cause:'',speed:Math.max(G.speed,8)});
  G.y=clamp(G.y,4,7); parts.length=0;
  while(G.gates.length<8)addGate();
  $('score').textContent='0'; ui(); flap();
}
function flap(){G.v=TUNE.flapV;G.flaps++;bird.flap();sfx.flap();}
function die(cause){
  G.state='dead';G.dead=0;G.cause=cause;G.shake=1;G.flash=.35;
  const nb=G.score>G.best; if(nb){G.best=G.score;store.set('best',G.best);}
  $('final').textContent=G.score;$('best').textContent=G.best;$('newbest').hidden=!nb;
  $('why').textContent={water:'Splash!',gate:'Bonk!',ceil:'Too high!'}[cause];
  const p=bird.root.position;
  if(cause==='water'){G.wet=true;G.v=0;sfx.splash();burst(tmpA.set(p.x,.1,p.z),'drop',50);}
  else{sfx.hit();burst(p,'feather',30);G.v=cause==='ceil'?-2:3;}
  ui();
}
function press(){
  sfx.unlock();
  if(G.state==='ready')start();
  else if(G.state==='play')flap();
  else if(G.state==='dead'&&G.dead>1.1)start();
}
addEventListener('pointerdown',e=>{if(e.target.closest('button'))return;if(e.pointerType==='mouse'&&e.button!==0)return;e.preventDefault();press();},{passive:false});
addEventListener('keydown',e=>{
  if(!['Space','ArrowUp','KeyW','Enter'].includes(e.code))return;
  e.preventDefault(); if(e.repeat)return;
  if(G.state==='dead'&&G.dead>.8){sfx.unlock();start();}else press();
});
for(const ev of ['touchmove','gesturestart','dblclick','contextmenu'])document.addEventListener(ev,e=>e.preventDefault(),{passive:false});
const click=(id,f)=>$(id).addEventListener('click',e=>{e.currentTarget.blur();sfx.unlock();f();});
click('again',()=>{if(G.state==='dead')start();});
click('mute',()=>{sfx.setMuted(!sfx.muted);store.set('muted',sfx.muted);showMute();});
click('quality',()=>{userQ=true;const n=ORDER[(ORDER.indexOf(qName)+1)%3];store.set('quality',n);setQuality(n);});

const nextGate=()=>G.gates.find(g=>!g.done);
function sim(dt){
  if(G.state==='ready'){G.speed=damp(G.speed,6,2,dt);G.s+=G.speed*dt;G.y=damp(G.y,5.5+Math.sin(G.t*2)*.2,3,dt);return;}
  if(G.state==='play'){
    G.speed=damp(G.speed,ramp(G.score).speed,1.5,dt); G.s+=G.speed*dt;
    G.v=Math.max(-TUNE.maxFall,G.v-TUNE.gravity*dt); G.y+=G.v*dt;
    if(G.y<TUNE.floor)return die('water');
    if(G.y>TUNE.ceil){G.y=TUNE.ceil;return die('ceil');}
    for(const g of G.gates){
      const d=Math.abs(g.s-G.s);
      if(d<GATE_R+.3){const slack=Math.max(0,d-GATE_R)*.8;
        if(G.y-TUNE.hitR+slack<g.y-g.gap/2||G.y+TUNE.hitR-slack>g.y+g.gap/2)return die('gate');}
      if(!g.done&&G.s>g.s){g.done=true;G.score++;g.glow=1;sfx.score(G.score);
        const el=$('score');el.textContent=G.score;el.classList.remove('pop');void el.offsetWidth;el.classList.add('pop');
        burst(bird.root.position,'spark',16);}
    }
    if(G.gates[0].s<G.s-12){G.gates.shift();addGate();}
    return;
  }
  const before=G.dead; G.dead+=dt; if(before<=.8&&G.dead>.8)ui();
  G.speed*=Math.exp(-dt*4); G.s+=G.speed*dt*(G.cause==='gate'?-.3:.5);
  if(!G.wet){G.v-=20*dt;G.y+=G.v*dt;if(G.y<.25){G.wet=true;sfx.splash();burst(tmpA.set(cx(G.s),.1,-G.s),'drop',40);}}
  else G.y=damp(G.y,.2+Math.sin(G.t*2.5)*.05,6,dt);
}

// ---------- camera ----------
const look=new THREE.Vector3();
function place(dt){
  const x=cx(G.s), head=Math.atan(slope(G.s));
  const play=G.state!=='ready';
  G.camK=clamp(G.camK+(play?dt*1.4:-dt));
  const k=smooth(0,1,G.camK);
  const port=clamp((1.2-cam.aspect)/.7); // 0 landscape .. 1 portrait
  const fov=lerp(54,70,port);
  if(Math.abs(cam.fov-fov)>.01){cam.fov=fov;cam.updateProjectionMatrix();}
  const tanH=Math.tan(fov*Math.PI/360);

  // bird pose
  const pitch=G.state==='dead'?(G.wet?.3:-1.1):G.state==='play'?clamp(G.v*.06,-.7,.4):0;
  G.pitch=damp(G.pitch,pitch,G.v>0?14:6,dt);
  G.roll=damp(G.roll,G.state==='dead'&&!G.wet?1.8:-(slope(G.s+8)-slope(G.s))*2.5,4,dt);
  bird.root.position.set(x,G.y,-G.s);
  bird.root.rotation.set(G.pitch,-head+lerp(2.5,0,k),G.roll);
  bird.root.scale.setScalar(TUNE.birdScale);
  bird.update(dt,G.t,G.state==='dead'?'dead':G.state==='play'?'play':'idle');

  // follow height: smoothed, but never lagging far
  const ng=nextGate();
  const ty=G.state==='dead'?Math.max(G.y,3):G.y;
  G.camY=damp(G.camY,ty,7,dt); G.camY=clamp(G.camY,ty-.9,ty+.9);
  G.lookY=damp(G.lookY,ng&&G.state==='play'?ng.y:G.camY,2.5,dt);
  const dist=lerp(lerp(5,7,port),lerp(5.5,8.4,port),k);
  // sit higher when the next gap is below, so it peeks over the bird
  const lift=lerp(.5,2.3+clamp((G.camY-G.lookY)*.3,-.6,1.),k);
  const az=lerp(.35,0,k)-head;
  const cy=Math.max(1.2,G.camY+lift);
  cam.position.set(x+Math.sin(az)*dist,cy,-G.s+Math.cos(az)*dist);
  // aim so the bird sits in the lower-centre of the frame
  const ahead=lerp(0,16,k);
  const ax=lerp(x,cx(G.s+ahead),.6);
  const birdAng=Math.atan2(cy-G.camY,dist);           // angle below horizontal
  const want=Math.atan(lerp(.12,lerp(.42,.40,port),k)*tanH); // desired angle below centre
  const down=birdAng-want;
  const hd=dist+ahead;
  look.set(ax,cy-Math.tan(down)*hd,-G.s-ahead*Math.cos(head));
  if(k<1){look.x=lerp(x,look.x,k);look.z=lerp(-G.s,look.z,k);}
  if(G.shake>.01){G.shake*=Math.exp(-dt*6);cam.position.x+=Math.sin(G.t*70)*.2*G.shake;cam.position.y+=Math.sin(G.t*53)*.2*G.shake;}
  cam.up.set(Math.sin(clamp(G.roll,-.5,.5)*.25),1,0);
  cam.lookAt(look); cam.updateMatrixWorld();

  // gates dissolve once passed so they never block the view
  let wi=0; for(const u of WU.uGates.value)u.w=0;
  for(const g of G.gates){
    g.glow=Math.max(0,g.glow-dt*3);
    g.fade=g.done?1-smooth(.6,2.6,G.s-g.s):G.state==='dead'&&G.cause==='gate'&&Math.abs(g.s-G.s)<3?lerp(1,.35,smooth(.3,1,G.dead)):1;
    if(wi<6&&g.s<G.s+90)WU.uGates.value[wi++].set(g.x,-g.s,GATE_R,1);
  }
  gateView.draw(G.gates.filter(g=>g.fade>.01));
}

function update(dt){
  G.t+=dt; U.uTime.value=G.t;
  for(let r=dt;r>1e-6;){const h=Math.min(r,1/120);sim(h);r-=h;}
  G.flash=Math.max(0,G.flash-dt*1.5);
  place(dt); updateParts(dt);
  leafMat.uniforms.uBox.value.set(cam.position.x,cam.position.y,cam.position.z-9);
  world.update(G.s,cam,1);
}
const shadowC=new THREE.Vector3();
function render(){
  frameN++; renderer.info.reset();
  if(Q.shadow&&(forceRefresh||frameN%Q.shadowEvery===0))shadows.render(scene,shadowC.set(cx(G.s+18),0,-(G.s+18)));
  if(Q.refl&&(forceRefresh||frameN%Q.reflEvery===0))renderReflection();
  forceRefresh=false;
  renderer.setRenderTarget(post.rt); renderer.render(scene,cam);
  post.comp.uniforms.flash.value=G.flash; post.render();
}

let fpsEl=null; if(new URLSearchParams(location.search).has('fps')){fpsEl=document.createElement('div');fpsEl.id='fps';document.body.appendChild(fpsEl);}
let last=performance.now(), slow=0;
function frame(now){
  const raw=(now-last)/1000; last=now;
  if(document.hidden)return;
  update(clamp(raw,0,.05)); render();
  if(raw<.5){perf.t+=raw;perf.n++;}
  if(perf.t>2){perf.fps=perf.n/perf.t;perf.t=perf.n=0;
    if(fpsEl)fpsEl.textContent=perf.fps.toFixed(0)+' fps · '+qName+' · '+renderer.info.render.calls+' calls';
    // step down automatically if the detected tier struggles
    if(!userQ&&qName!=='low'&&G.t>4){slow=perf.fps<40?slow+1:0;if(slow>=2){slow=0;setQuality(ORDER[ORDER.indexOf(qName)-1]);}}
  }
}
setQuality(qName); showMute(); ui();
addEventListener('resize',resize);
update(.016); render();
$('load').classList.remove('on');
renderer.setAnimationLoop(frame);

// ---------- test / capture hooks: only with ?test, never active in normal play ----------
{
  const qs=new URLSearchParams(location.search);
  if(qs.has('test')){
    if(qs.has('seed')){let a=(+qs.get('seed')||1)>>>0;Math.random=()=>{a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
    const T=window.__t={G,TUNE,cam,renderer,bird,world,U,post,QUALITY,nextGate,flap,WU,reflRT,rcam,scene,start,die,setQuality,
      auto:false, frozen:false, hook(){const t=this;const tick=()=>{if(t.auto)t.pilot();requestAnimationFrame(tick);};tick();},
      get q(){return qName},
      pilot(){const g=nextGate(); if(G.state==='play'&&g){const lead=g.s-G.s; const tgt=g.y-.75; if(G.y<tgt&&G.v<0.5)flap();}},
      freeze(f=true){this.frozen=f;renderer.setAnimationLoop(f?null:frame);},
      step(sec,dt=1/60){for(let i=0;i<Math.round(sec/dt);i++){if(this.auto)this.pilot();update(dt);}},
      draw(){forceRefresh=true;render();renderer.getContext().finish();return {calls:renderer.info.render.calls,tris:renderer.info.render.triangles};},
      passes(){const R=renderer,orig=R.render.bind(R),log=[];R.render=(s,c)=>{const b4=R.info.render.triangles;orig(s,c);log.push(R.info.render.triangles-b4);};
        forceRefresh=true;render();R.render=orig;R.getContext().finish();return log;},
      screen(x,y,z){const v=new THREE.Vector3(x,y,z).project(cam);return[(v.x+1)/2,(1-v.y)/2];},
    };
    if(qs.has('auto'))T.auto=true;
  }
}
