
import * as THREE from 'three';
import {clamp,lerp,damp,rng,smooth} from './util.js';
import {lit,caster} from './gfx.js';
import {Geo,M4} from './geo.js';
const V3=(x,y,z)=>new THREE.Vector3(x,y,z);

// feather texture: left half = flight feather, right half = down tuft
function featherTex(){
  const c=document.createElement('canvas');c.width=512;c.height=256;const g=c.getContext('2d');const r=rng(4);
  // flight feather (tip at top)
  g.save();
  const shape=()=>{g.beginPath();g.moveTo(128,254);g.bezierCurveTo(40,220,30,60,128,4);g.bezierCurveTo(226,60,216,220,128,254);};
  shape();g.fillStyle='#fff';g.fill();g.clip();
  let gr=g.createLinearGradient(30,0,226,0);gr.addColorStop(0,'#cfcfcf');gr.addColorStop(.5,'#ffffff');gr.addColorStop(1,'#d6d6d6');g.fillStyle=gr;g.fillRect(0,0,256,256);
  gr=g.createLinearGradient(0,0,0,256);gr.addColorStop(0,'rgba(255,255,255,0)');gr.addColorStop(1,'rgba(90,90,90,.55)');g.fillStyle=gr;g.fillRect(0,0,256,256);
  g.lineWidth=1.5;for(let y=20;y<256;y+=5){g.strokeStyle='rgba(120,120,120,'+(.12+r()*.15)+')';g.beginPath();g.moveTo(128,y+30);g.lineTo(20,y-20);g.moveTo(128,y+30);g.lineTo(236,y-20);g.stroke();}
  g.strokeStyle='rgba(255,255,255,.9)';g.lineWidth=4;g.beginPath();g.moveTo(128,256);g.lineTo(128,20);g.stroke();
  g.restore();
  // down tuft
  g.lineCap='round';
  for(let i=0;i<160;i++){const a=(r()-.5)*1.5,L=120+r()*120,x0=384+(r()-.5)*50,y0=250;const v=200+r()*55|0;
    g.strokeStyle='rgb('+v+','+v+','+v+')';g.lineWidth=5+r()*6;g.beginPath();g.moveTo(x0,y0);
    const x1=384+Math.sin(a)*L*.75,y1=y0-Math.cos(a)*L;g.quadraticCurveTo(x0+Math.sin(a)*L*.2,y0-L*.6,clamp(x1,266,502),Math.max(8,y1));g.stroke();}
  g.fillStyle='#e8e8e8';g.beginPath();g.ellipse(384,200,60,55,0,0,7);g.fill();
  const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return t;
}
// tiling down/scallop texture for the body
function downTex(){
  const S=256,c=document.createElement('canvas');c.width=c.height=S;const g=c.getContext('2d');const r=rng(9);
  g.fillStyle='#d8d8d8';g.fillRect(0,0,S,S);
  const rows=10,cols=12;
  for(let j=rows;j>=-1;j--)for(let i=-1;i<=cols;i++){
    const x=(i+(j&1)*.5)*S/cols,y=j*S/rows,w=S/cols*.75,h=S/rows*1.5;
    const gr=g.createRadialGradient(x,y-h*.2,1,x,y,h);gr.addColorStop(0,'#ffffff');gr.addColorStop(.6,'#ececec');gr.addColorStop(1,'#b4b4b4');
    g.fillStyle=gr;g.beginPath();g.ellipse(x,y,w,h*.8,0,0,7);g.fill();
  }
  for(let i=0;i<2500;i++){const x=r()*S,y=r()*S;g.strokeStyle=r()<.5?'rgba(255,255,255,.35)':'rgba(110,110,110,.18)';g.lineWidth=1;g.beginPath();g.moveTo(x,y);g.lineTo(x+(r()-.5)*4,y+6+r()*6);g.stroke();}
  const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.colorSpace=THREE.SRGBColorSpace;return t;
}
const BODY=[1.0,.56,.02], LIGHT=[1.0,.70,.08], DEEP=[.85,.36,.01];
const mixc=(a,b,t)=>[lerp(a[0],b[0],t),lerp(a[1],b[1],t),lerp(a[2],b[2],t),1];

function feather(g,base,dir,side,len,wid,c0,c1,kind=0,curl=.1,segs=3){
  dir=dir.clone().normalize();
  const R=side.clone().addScaledVector(dir,-side.dot(dir)).normalize(), N=V3().crossVectors(dir,R).normalize();
  g.grid(2,segs,(u,v)=>{const x=u*2-1;
    const p=base.clone().addScaledVector(dir,v*len).addScaledVector(R,x*wid/2).addScaledVector(N,-curl*len*v*v-Math.abs(x)*wid*.12);
    const n=N.clone().addScaledVector(R,x*.4).normalize();
    return[[p.x,p.y,p.z],[n.x,n.y,n.z],[kind*.5+.02+u*.46,.01+v*.98],mixc(c0,c1,v)];});
}
function fluff(g,r,c,rad,n,len,skip){
  for(let i=0;i<n;i++){const y=1-(i+.5)/n*2,q=Math.sqrt(1-y*y),a=i*2.39996,d=V3(Math.cos(a)*q,y,Math.sin(a)*q);
    if(skip&&skip(d))continue;
    const p=V3(c.x+d.x*rad.x*.93,c.y+d.y*rad.y*.93,c.z+d.z*rad.z*.93);
    const flow=V3(0,-.5,1); const dir=d.clone().multiplyScalar(.32).add(flow.addScaledVector(d,-flow.dot(d)).multiplyScalar(1)).normalize();
    const side=V3().crossVectors(dir,d); if(side.lengthSq()<1e-4)continue;
    const col=d.y<-.3?LIGHT:BODY, k=.94+r()*.1;
    feather(g,p,dir,side,len*(.8+r()*.5),len*1.2,col.map(v=>v*.85*k),col.map(v=>v*1.05*k),1,.25,1);}
}

export class Bird{
  constructor(scene){
    const r=rng(21), ft=featherTex(), dt=downTex();
    const shade=`alb*=.72; wrap=.35; trans=.12; ao=1.;
      float rim=pow(1.-abs(dot(n,V)),2.5); emis=alb*vec3(.16,.14,.1)+alb*rim*.25;`;
    const after='sh=mix(.6,1.,sh);';
    const bodyM=lit({after,uniforms:{tD:{value:dt}},decl:'uniform sampler2D tD;',body:'alb=vC.rgb*texture2D(tD,vUv*vec2(2.,1.5)).rgb*1.15;'+shade});
    const feaM=lit({after,uniforms:{tF:{value:ft}},decl:'uniform sampler2D tF;',opts:{side:THREE.DoubleSide},
      body:'vec4 t=texture2D(tF,vUv); if(t.a<.5)discard; if(dot(n,V)<0.)n=-n; n=normalize(n+vec3(0,.5,0)); alb=vC.rgb*t.rgb*1.15;'+shade});
    const hardM=lit({body:'alb=vC.rgb; spec=vC.a; gloss=90.; float rim=pow(1.-max(dot(n,V),0.),3.); emis=vec3(.5,.7,1.)*rim*.25*vC.a+alb*.15;'});
    const glintM=new THREE.MeshBasicMaterial({color:new THREE.Color(3,3,3)});
    const sph=new THREE.SphereGeometry(1,28,20), sph2=new THREE.SphereGeometry(1,16,12);
    const mesh=(g,m,parent,cast=true)=>{const o=new THREE.Mesh(g.build(),m);if(cast)caster(o);parent.add(o);return o;};
    const grp=(parent,x=0,y=0,z=0)=>{const o=new THREE.Group();o.position.set(x,y,z);parent.add(o);return o;};

    this.root=new THREE.Group(); this.root.rotation.order='YXZ'; scene.add(this.root);
    this.body=grp(this.root);
    // torso
    const bc=V3(0,0,.05), br=V3(.46,.43,.52);
    let g=new Geo(); g.add(sph,M4(bc.x,bc.y,bc.z,br.x,br.y,br.z),p=>mixc(LIGHT,BODY,smooth(-.6,.1,p.y))); mesh(g,bodyM,this.body);
    g=new Geo(); fluff(g,r,bc,br,300,.15); mesh(g,feaM,this.body,false);
    // head
    this.head=grp(this.body,0,.26,-.26);
    const hc=V3(0,.1,-.06), hr=V3(.36,.34,.35);
    g=new Geo(); g.add(sph,M4(hc.x,hc.y,hc.z,hr.x,hr.y,hr.z),p=>mixc(LIGHT,BODY,smooth(-.7,0,p.y))); mesh(g,bodyM,this.head);
    const eyeD=s=>V3(s*.8,.25,-.55).normalize();
    g=new Geo(); fluff(g,r,hc,hr,200,.12,d=>d.dot(eyeD(1))>.86||d.dot(eyeD(-1))>.86||d.z<-.85);
    for(let i=-1;i<=1;i++)feather(g,V3(i*.03,.4,-.08),V3(i*.35,1,.5),V3(1,0,i*.3),.2-Math.abs(i)*.05,.1,BODY,LIGHT,0,.2);
    mesh(g,feaM,this.head,false);
    // beak
    g=new Geo(); const cone=new THREE.ConeGeometry(1,1,14); cone.rotateX(-Math.PI/2);
    g.add(cone,M4(0,.06,-.46,.1,.075,.2),[.95,.28,.02,.4]); g.add(cone,M4(0,.0,-.43,.075,.04,.13),[.7,.18,.02,.3]); mesh(g,hardM,this.head,false);
    // eyes
    this.eyes=[];this.lids=[];
    for(const s of [-1,1]){
      const d=eyeD(s), e=grp(this.head,hc.x+d.x*hr.x*.97,hc.y+d.y*hr.y*.97,hc.z+d.z*hr.z*.97);
            e.quaternion.setFromUnitVectors(V3(0,0,1),d);
      const ball=grp(e);
      g=new Geo(); g.add(sph2,M4(0,0,0,.105,.12,.06),[.95,.95,.92,.6]); g.add(sph2,M4(0,0,.035,.075,.088,.045),[.02,.012,.008,1.5]); mesh(g,hardM,ball,false);
      const gl=new THREE.Mesh(sph2,glintM); gl.scale.setScalar(.022); gl.position.set(.025,.035,.078); ball.add(gl);
      const lid=grp(e,0,0,0); g=new Geo(); g.add(sph2,M4(0,0,.01,.118,.132,.085),[...BODY,1]); mesh(g,bodyM,lid,false);
      lid.visible=false; this.eyes.push(ball); this.lids.push(lid);
    }
    // tail
    this.tail=grp(this.body,0,-.08,.46);
    g=new Geo();
    for(let i=-4;i<=4;i++){const a=i*.2;feather(g,V3(i*.02,(4-Math.abs(i))*.008,0),V3(Math.sin(a),-.05,Math.cos(a)),V3(Math.cos(a),0,-Math.sin(a)),.55-Math.abs(i)*.03,.19,DEEP,LIGHT,0,.12);}
    for(let i=-2;i<=2;i++)feather(g,V3(i*.04,.06,-.05),V3(i*.25,.05,1),V3(1,0,0),.3,.2,BODY,LIGHT,0,.15);
    mesh(g,feaM,this.tail);
    // feet
    g=new Geo(); for(const s of [-1,1])g.add(sph2,M4(s*.14,-.4,.12,.06,.05,.11),[.9,.3,.03,.2]); mesh(g,hardM,this.body,false);
    // wings
    this.wings=[];
    for(const s of [-1,1]){
      const mount=grp(this.body,s*.34,.12,-.05); mount.rotation.x=.5; const inner=grp(mount), outer=grp(inner,s*.5,0,0);
      const X=s;
      let b=new Geo(); b.add(sph2,M4(X*.25,0,.02,.32,.08,.17),[...BODY,1]); mesh(b,bodyM,inner);
      g=new Geo();
      for(let i=0;i<7;i++){const t=i/6;feather(g,V3(X*(.02+t*.5),-.01*i*.3,.02),V3(X*(.05+t*.3),0,1),V3(X,0,0),.5+t*.08,.2,DEEP,LIGHT,0,.08);}
      for(let i=0;i<7;i++){const t=i/6;feather(g,V3(X*(t*.5),.06,-.06),V3(X*.15,-.1,1),V3(X,0,0),.36,.2,BODY,LIGHT,0,.12);}
      for(let i=0;i<6;i++){const t=i/5;feather(g,V3(X*(t*.48),.085,-.1),V3(X*.2,-.05,1),V3(X,0,0),.22,.18,BODY,BODY,0,.1,2);}
      mesh(g,feaM,inner);
      b=new Geo(); b.add(sph2,M4(X*.15,0,0,.22,.055,.12),[...BODY,1]); mesh(b,bodyM,outer);
      g=new Geo();
      for(let i=0;i<8;i++){const t=i/7,a=lerp(1.25,.12,t); // angle from +x toward +z
        const dir=V3(X*Math.cos(a),0,Math.sin(a));
        feather(g,V3(X*(t*.28),i*.006,.02),dir,V3(-Math.sin(a)*X,0,Math.cos(a)),lerp(.55,.72,Math.sin(t*2.4)),.19,DEEP,i%2?LIGHT:[1,.68,.08],0,.1);}
      for(let i=0;i<6;i++){const t=i/5,a=lerp(1.2,.3,t);
        feather(g,V3(X*(t*.25),.06,-.04),V3(X*Math.cos(a),-.08,Math.sin(a)),V3(-Math.sin(a)*X,0,Math.cos(a)),.34,.18,BODY,LIGHT,0,.1,2);}
      mesh(g,feaM,outer);
      this.wings.push({s,inner,outer});
    }
    this.phase=0;this.power=0;this.blinkT=1.5;this.blink=0;this.look=0;this.lookT=2;this.lookTarget=0;this.amp=.3;
  }
  flap(){this.power=1;this.phase=Math.PI*.5;}
  update(dt,t,mode){
    this.power=Math.max(0,this.power-dt*2.2);
    const dead=mode==='dead', idle=mode==='idle';
    const rate=idle?11:this.power>0?20:7;
    this.phase+=dt*rate;
    this.amp=damp(this.amp,dead?0:idle?.5:.22+this.power*.6,12,dt);
    const sw=Math.sin(this.phase), lag=Math.sin(this.phase-1.1);
    for(const w of this.wings){
      const a=dead?-.5+Math.sin(t*3)*.05:.05+sw*this.amp;
      w.inner.rotation.z=w.s*a;
      w.outer.rotation.z=w.s*(dead?-.4:lag*this.amp*.8-.08);
      w.inner.rotation.y=-w.s*(dead?.5:.12+(1-this.amp)*.15);
      w.outer.rotation.y=-w.s*(.1+Math.max(0,Math.cos(this.phase))*this.amp*.4);
    }
    this.body.position.y=-sw*this.amp*.06;
    const st=this.power*.06; this.body.scale.set(1-st*.5,1+st,1-st*.5);
    this.tail.rotation.x=.45+lag*.15*this.amp+(dead?.3:0);
    this.tail.scale.x=1+this.power*.2;
    // blink
    this.blinkT-=dt; if(this.blinkT<0){this.blink=1;this.blinkT=2+Math.random()*2.5;}
    this.blink=Math.max(0,this.blink-dt*6);
    const closed=dead?1:Math.sin(this.blink*Math.PI);
    this.eyes.forEach((e,i)=>{e.scale.y=Math.max(.08,1-closed);this.lids[i].visible=closed>.55;});
    // head glances
    this.lookT-=dt; if(this.lookT<0){this.lookT=1.2+Math.random()*1.5;this.lookTarget=this.lookTarget?0:(Math.random()<.5?-1:1)*(idle?.5:1.0);}
    this.look=damp(this.look,dead?0:this.lookTarget,5,dt);
    this.head.rotation.y=this.look; this.head.rotation.x=-this.root.rotation.x*.5;
  }
}
