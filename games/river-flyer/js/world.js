
import * as THREE from 'three';
import {clamp,lerp,smooth,rng,fbm,noise,noise3} from './util.js';
import {U,lit,mat,caster} from './gfx.js';
import {Geo,M4,card,tube} from './geo.js';

export const LOOP=480, CH=40, NCH=LOOP/CH;
const TAU=Math.PI*2, V3=(x,y,z)=>new THREE.Vector3(x,y,z);
const wrap=s=>((s%LOOP)+LOOP)%LOOP;
export const cx=s=>{const a=s/LOOP*TAU;return 11*Math.sin(a*2)+4.5*Math.sin(a*4+.8);};
export const slope=s=>(cx(s+1)-cx(s-1))/2;
const pn=(x,s,f,o=3)=>fbm(x,s/f,o,LOOP/f); // periodic noise, f must divide LOOP

// Biome keys every 40m: [leftCliff, rightCliff, width, forest]
const KEYS=[[.75,.1,9.5,.6],[1,.7,9,.8],[.85,1,9,.8],[1,.9,9.5,.7],[.3,.7,10,.5],[0,.1,11,.35],[0,0,12,.3],[.1,0,11,.45],[.6,.2,10,.8],[.8,.5,9,1],[.4,.9,9,1],[.7,.3,9.5,.8]];
function key(s,i){const f=wrap(s)/40,a=Math.floor(f),t=smooth(0,1,f-a);return lerp(KEYS[a%12][i],KEYS[(a+1)%12][i],t);}
const width=s=>key(s,2)+(pn(3.1,s,24,2)-.5)*2;
const cliff=(side,s)=>clamp(key(s,side<0?0:1)+(pn(side*7.7,s,30,2)-.5)*.5);
const forest=s=>key(s,3);
const wallAt=(side,s)=>4.5+(pn(side*13.3,s,20,2)-.5)*3;
const cliffH=(side,s)=>{const c=smooth(.25,.75,cliff(side,s));return c*(11+9*pn(side*5.1,s,48,2));};

// height of ground at e metres beyond the water edge (negative = in river)
function ground(side,s,e){
  const o=side*40;
  if(e<0) return -Math.min(2.6,-e*.55)-.0;
  const n=pn(e/6+o,s,6,3)-.5, big=pn(e/24+o,s,24,3);
  let h=1.5*(1-Math.exp(-e*.35))+n*.9*smooth(0,3,e)+Math.max(0,e-8)*(.10+.25*big);
  const H=cliffH(side,s);
  if(H>.01){
    const w=wallAt(side,s), t=smooth(w,w+3.2,e);
    const ledge=t+Math.sin(t*TAU*2)*.05;
    h+=H*ledge+n*2.2*t+Math.max(0,e-w-3)*.12*smooth(0,6,H);
  }
  return h;
}
const gx=(side,s,e)=>cx(s)+side*(width(s)+e);

// ---------------- materials ----------------
function rockMat(T,terr){
  const TR='tR', TN='tN';
  return lit({
    uniforms:{tR:{value:T.rock},tR2:{value:T.rock2},tN:{value:T.rock_n},tN2:{value:T.rock2_n},tG:{value:T.grass},tP:{value:T.pebbles}},
    vdecl:'attribute vec4 aI; varying vec3 vL;',
    vbody:terr?'vL=position;':'vL=w.xyz-M[3].xyz+aI.w*13.; vC=aI;',
    decl:'uniform sampler2D tR,tR2,tN,tN2,tG,tP; varying vec3 vL;',
    body:`
      vec3 bw=pow(abs(n),vec3(4.)); bw/=bw.x+bw.y+bw.z;
      vec3 q=vL*${terr?'.09':'.16'};
      vec4 nz=texture2D(uNoise,vL.xz*.021+vL.y*.013);
      vec4 nz2=texture2D(uNoise,vec2(vL.x+vL.z,vL.y+vL.x*.3)*.09);
      vec3 rock=vec3(0.), pert=vec3(0.);
      if(bw.x>.02){vec2 uv=q.zy; rock+=texture2D(${TR},uv).rgb*bw.x; vec2 m=texture2D(${TN},uv).xy*2.-1.; pert+=vec3(0.,m.y,m.x)*bw.x;}
      if(bw.z>.02){vec2 uv=q.xy; rock+=texture2D(${TR},uv).rgb*bw.z; vec2 m=texture2D(${TN},uv).xy*2.-1.; pert+=vec3(m.x,m.y,0.)*bw.z;}
      if(bw.y>.02){vec2 uv=q.xz; rock+=texture2D(${TR},uv).rgb*bw.y; vec2 m=texture2D(${TN},uv).xy*2.-1.; pert+=vec3(m.x,0.,m.y)*bw.y;}
      float rl=dot(rock,vec3(.33));
      rock*=.65+.7*nz.r;
      rock*=mix(vec3(1.06,.98,.9),vec3(.92,.97,1.05),nz.a);
      vec3 gr=texture2D(tG,vL.xz*.22+vec2(0.,vL.y*.1)).rgb;
      gr*=mix(vec3(1.2,1.1,.7),vec3(.7,.95,.8),nz.g)*(.75+.5*nz.a);
      float up=n.y+(nz2.g-.5)*.7+(rl-.25)*1.2;
      float moss=smoothstep(${terr?'.5,.66':'.55,.75'},up)*vC.g;
      ${terr?'moss=max(moss,smoothstep(.55,.7,nz.g+(nz2.r-.5)*.5+(rl-.2))*.9*vC.b);':''}
      ${terr?'':'rock*=vC.r;'}
      alb=mix(rock,gr,moss);
      ${terr?`
      float peb=1.-smoothstep(.2,.7,vW.y+(nz2.r-.5)*.8);
      if(peb>.01) alb=mix(alb,texture2D(tP,vL.xz*.3).rgb*.9,peb);
      ao=vC.r;
      `:'ao=mix(.4,1.,smoothstep(-.7,.5,n.y));'}
      n=normalize(n+pert*1.4*(1.-moss*.7));
      float wet=1.-smoothstep(.0,.9,vW.y+nz2.b*.3);
      alb*=1.-wet*.45; spec=wet*.3+.03*(1.-moss); gloss=40.;
    `
  });
}
function leafMat(T){
  return lit({
    uniforms:{tA:{value:T.foliage}},
    opts:{side:THREE.DoubleSide},
    vdecl:'attribute vec4 aI;',
    vbody:`
      vec3 o=M[3].xyz; float ph=o.x*.37+o.z*.21;
      float sw=aC.g*aI.a;
      w.x+=sin(uTime*1.7+ph+position.y*.5)*.09*sw; w.z+=cos(uTime*1.3+ph*1.3+position.x)*.06*sw;
      w.y+=sin(uTime*4.+position.x*3.+ph)*.015*sw;
      vC=vec4(aI.rgb,aC.r);
    `,
    decl:'uniform sampler2D tA;',
    body:`
      vec4 t=texture2D(tA,vUv,-.4);
      float d=length(vW-cameraPosition);
      if(t.a*(1.+clamp(d/120.,0.,.6))<.45) discard;
      alb=t.rgb*vC.rgb;
      ao=vC.a; sh=mix(.25,1.,vC.a);
      wrap=.35; trans=.3;
    `
  });
}
function barkMat(T){
  return lit({uniforms:{tB:{value:T.bark}},vdecl:'attribute vec4 aI;',decl:'uniform sampler2D tB;',
    body:'alb=texture2D(tB,vUv).rgb*1.1; ao=vC.r; sh=vC.r;'});
}

// ---------------- geometry ----------------
function rockGeo(seed,detail,boxy){
  const g=new THREE.IcosahedronGeometry(1,detail); g.deleteAttribute('normal'); g.deleteAttribute('uv');
  // merge
  const P=g.attributes.position, map=new Map(), pos=[], idx=[];
  const r=rng(seed), cuts=[];
  for(let i=0;i<9;i++){cuts.push([V3(r()*2-1,r()*1.6-.6,r()*2-1).normalize(),.62+r()*.25]);}
  for(let i=0;i<P.count;i++){
    const k=[P.getX(i),P.getY(i),P.getZ(i)].map(v=>v.toFixed(3)).join();
    if(!map.has(k)){
      map.set(k,pos.length/3);
      let v=V3(P.getX(i),P.getY(i),P.getZ(i)).normalize();
      if(boxy){const m=Math.max(Math.abs(v.x),Math.abs(v.y),Math.abs(v.z));v.lerp(v.clone().divideScalar(m*.95),boxy);}
      for(const [c,d] of cuts){const e=v.dot(c)-d;if(e>0)v.addScaledVector(c,-e*.9);}
      const f=noise3(v.x*2+seed*9,v.y*2,v.z*2)-.5, f2=noise3(v.x*5+seed,v.y*5,v.z*5)-.5;
      v.multiplyScalar(1+f*.35+f2*.12);
      pos.push(v.x,v.y,v.z);
    }
    idx.push(map.get(k));
  }
  const o=new THREE.BufferGeometry(); o.setAttribute('position',new THREE.Float32BufferAttribute(pos,3)); o.setIndex(idx); o.computeVertexNormals();
  return o;
}

const upN=k=>p=>V3(p.x*k,1,p.z*k).normalize();
function tuft(k,w,h,n=3,ao=.45){
  const g=new Geo();
  for(let i=0;i<n;i++){const a=i/n*Math.PI+.3;card(g,k,V3(0,-.05,0),V3(Math.cos(a)*w/2,0,Math.sin(a)*w/2),V3(0,h,0),upN(.8),ao,1.05,0,1,2,V3(-Math.sin(a)*.15,0,Math.cos(a)*.15));}
  return g.build();
}
function rosette(k,n=6){
  const g=new Geo(),r=rng(k*11);
  for(let i=0;i<n;i++){const a=i/n*TAU+r()*.4,d=V3(Math.cos(a),0,Math.sin(a)),R=V3(-d.z,0,d.x).multiplyScalar(.6);
    card(g,k,V3(0,0,0),R,d.clone().multiplyScalar(.7).setY(.9+r()*.3),upN(1),.4,1.05,0,1,3,d.clone().multiplyScalar(.6).setY(-.5));}
  return g.build();
}
function blob(g,r,c,rad,n,size,cells,flat=1){
  for(let i=0;i<n;i++){
    const y=1-(i+.5)/n*1.7, a=i*2.399+r(), q=Math.sqrt(Math.max(0,1-y*y));
    const d=V3(Math.cos(a)*q,y,Math.sin(a)*q);
    const p=c.clone().add(V3(d.x*rad,d.y*rad*flat,d.z*rad).multiplyScalar(.55+r()*.35));
    const f=d.clone().add(V3(r()-.5,r()-.5,r()-.5).multiplyScalar(1.3)).normalize();
    const R=V3().crossVectors(f,Math.abs(f.y)>.9?V3(1,0,0):V3(0,1,0)).normalize(), Up=V3().crossVectors(R,f).normalize();
    const s=size*(.8+r()*.4);
    const nf=pp=>pp.clone().sub(c).normalize().add(V3(0,.35,0)).normalize();
    const ao=clamp(.55+d.y*.45,.3,1.05);
    card(g,cells[i%cells.length],p.addScaledVector(Up,-s/2),R.multiplyScalar(s/2),Up.multiplyScalar(s),nf,ao*.85,ao,.6,1);
  }
}
function treeGeo(seed,cells){
  const r=rng(seed),L=new Geo(),B=new Geo(),S=new Geo();
  const lean=V3((r()-.5)*1.5,0,(r()-.5)*1.5);
  const top=V3(lean.x,5,lean.z);
  tube(B,[V3(0,-.5,0),V3(lean.x*.3,2,lean.z*.3),top,V3(lean.x*1.2,7,lean.z*1.2)],v=>.42*(1-v*.7)+.25*Math.exp(-v*12),6,v=>[1-v*.6,1,1,1],.5);
  const lobes=[[top.clone().add(V3(0,3.2,0)),2.6]];
  for(let i=0;i<5;i++){const a=i/5*TAU+r();const e=top.clone().add(V3(Math.cos(a)*2.6,.6+r()*1.8,Math.sin(a)*2.6));
    tube(B,[top.clone().add(V3(0,-1.2,0)),top.clone().lerp(e,.5),e],v=>.2*(1-v*.7),4,[.6,1,1,1],.5);lobes.push([e,1.9+r()*.5]);}
  for(const [c,rad] of lobes){blob(L,r,c,rad,18,2.9,cells,.8);S.add(new THREE.IcosahedronGeometry(rad*.95,1),M4(c.x,c.y,c.z,1,.8,1));}
  return {leaf:L.build(),bark:B.build(),shadow:S.build()};
}
function willowGeo(seed){
  const r=rng(seed),L=new Geo(),B=new Geo(),S=new Geo();
  const top=V3(.6,5.5,0);
  tube(B,[V3(0,-.5,0),V3(.1,2.5,.2),top],v=>.5*(1-v*.5)+.3*Math.exp(-v*10),7,v=>[1-v*.6,1,1,1],.5);
  for(let i=0;i<5;i++){const a=i/5*TAU;tube(B,[top.clone().add(V3(0,-.5,0)),top.clone().add(V3(Math.cos(a)*1.5,1.5,Math.sin(a)*1.5)),top.clone().add(V3(Math.cos(a)*2.8,1.2,Math.sin(a)*2.8))],v=>.22*(1-v*.7),5,[.6,1,1,1],.5);}
  const c=top.clone().add(V3(0,1.6,0));
  blob(L,r,c,2.8,22,2.8,[0],.6);
  S.add(new THREE.IcosahedronGeometry(3,1),M4(c.x,c.y-.5,c.z,1,.8,1));
  for(let ring=0;ring<2;ring++){const n=ring?10:16,R0=ring?2.2:3.3;
    for(let i=0;i<n;i++){const a=(i+ring*.5)/n*TAU,d=V3(Math.cos(a),0,Math.sin(a)),R=V3(-d.z,0,d.x).multiplyScalar(1.25);
      const len=4.2+r()*2.2, base=c.clone().addScaledVector(d,R0).add(V3(0,.6-len-ring*.5,0));
      // willow cell hangs from top: top of card at crown
      card(L,4,base,R,V3(0,len,0),p=>V3(p.x-c.x,1.2,p.z-c.z).normalize(),ring?.6:.95,ring?.45:.8,1.6,0,3,d.clone().multiplyScalar(-.9));
    }}
  return {leaf:L.build(),bark:B.build(),shadow:S.build()};
}
function hangGeo(k){ // hangs down from origin, faces +z
  const g=new Geo();
  for(const a of [-.35,.35]) card(g,k,V3(a*.2,-1,.1),V3(Math.cos(a)*.5,0,Math.sin(a)*.5),V3(0,1,-.12),()=>V3(0,.7,1).normalize(),.9,.65,1,0,2);
  return g.build();
}
function bushGeo(seed,cells){const g=new Geo(),r=rng(seed);blob(g,r,V3(0,.55,0),.9,12,1.3,cells,.8);return g.build();}

// ---------------- instancing pools ----------------
class Pool{
  constructor(scene,geo,material,{max=4000,far=5,cast=false,refl=true,shadowGeo=null}={}){
    this.max=max;this.far=far;this.refl=refl;this.lists=Array.from({length:NCH},()=>[]);
    const mk=g=>{g.setAttribute('aI',new THREE.InstancedBufferAttribute(new Float32Array(max*4),4));const m=new THREE.InstancedMesh(g,material,max);m.count=0;m.frustumCulled=false;scene.add(m);return m;};
    this.mesh=mk(geo); if(cast)caster(this.mesh);
    if(shadowGeo){this.sh=new THREE.InstancedMesh(shadowGeo,new THREE.MeshBasicMaterial(),max);this.sh.instanceMatrix=this.mesh.instanceMatrix;this.sh.layers.set(1);this.sh.frustumCulled=false;this.sh.count=0;scene.add(this.sh);}
  }
  add(ch,m,c=[1,1,1,1]){this.lists[ch].push([...m.elements,...c]);}
  finish(){const r=rng(this.max);for(const l of this.lists)for(let i=l.length-1;i>0;i--){const j=Math.floor(r()*(i+1));[l[i],l[j]]=[l[j],l[i]];}}
  fill(first,count,density){
    const A=this.mesh.instanceMatrix.array,C=this.mesh.geometry.attributes.aI.array;let n=0;
    for(let k=0;k<Math.min(count,this.far);k++){
      const ci=first+k,ch=((ci%NCH)+NCH)%NCH,off=-(Math.floor(ci/NCH))*LOOP,l=this.lists[ch],m=Math.ceil(l.length*density);
      for(let i=0;i<m&&n<this.max;i++,n++){const e=l[i];for(let j=0;j<16;j++)A[n*16+j]=e[j];A[n*16+14]+=off;for(let j=0;j<4;j++)C[n*4+j]=e[16+j];}
    }
    this.mesh.count=n;this.mesh.instanceMatrix.needsUpdate=true;this.mesh.geometry.attributes.aI.needsUpdate=true;
    if(this.sh)this.sh.count=n;
  }
}

// ---------------- terrain ----------------
function terrainGeo(ch){
  const g=new Geo(), rows=28;
  const es=[-14,-6,-3,-1.2,0,1,2,3,3.8,4.4,5,5.6,6.2,6.8,7.4,8,8.7,9.5,10.5,12,14,17,21,26,33,42,56,75,100];
  for(const side of [-1,1]){
    const o=g.count;
    for(let j=0;j<=rows;j++){
      const s=ch*CH+j/rows*CH, H=cliffH(side,s), w=wallAt(side,s);
      for(const e of es){
        let h=ground(side,s,e), ee=e;
        const onWall=H>1?smooth(w-.5,w+.5,e)*(1-smooth(w+3,w+4,e)):0;
        ee-=onWall*(pn(h/5+side*9,s,5,2)-.35)*2.6;
        let ao=1; if(H>1)ao=lerp(.55,1,Math.max(smooth(w+1,w+3,e),1-smooth(w-4,w,e)));
        ao*=lerp(1,.8,smooth(.6,1,forest(s))*smooth(4,10,e));
        const moss=1;
        g.v(gx(side,s,ee),h,-s,0,1,0,0,0,[ao,moss,smooth(0,2,e),1]);
      }
    }
    const n=es.length;
    for(let j=0;j<rows;j++)for(let i=0;i<n-1;i++){const a=o+j*n+i;if(side>0)g.quad(a,a+1,a+n+1,a+n);else g.quad(a,a+n,a+n+1,a+1);}
  }
  return g.build(true);
}

// ---------------- sky & backdrop ----------------
const SKY=`
uniform sampler2D tSky;
vec3 skyCol(vec3 d){
  float u=atan(d.x,-d.z)/6.28318+.5+.18;
  float el=asin(clamp(d.y,0.,1.));
  float v=(el/1.5708*2048.+128.)/2176.;
  vec3 c=textureLod(tSky,vec2(u,v),0.).rgb;
  c=pow(c,vec3(1.25))*1.7;
  float hz=1.-smoothstep(0.,.16,d.y);
  return mix(c,fogColor(d),hz*.8);
}`;
function makeSky(T){
  const m=mat('void main(){vW=position;vec4 p=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.);gl_Position=p.xyww;}',
    SKY+'void main(){gl_FragColor=vec4(skyCol(normalize(vW)),1.);}',{tSky:{value:T.sky}},{side:THREE.BackSide,depthWrite:false});
  const s=new THREE.Mesh(new THREE.SphereGeometry(500,32,16),m);s.frustumCulled=false;s.renderOrder=-10;return s;
}
function makeMountains(){
  const grp=new THREE.Group();
  const layer=(R,H,seed,snow,haze,col)=>{
    const g=new Geo(),N=360,M=18;
    for(let i=0;i<=N;i++){const a=i/N*TAU,ca=Math.cos(a),sa=Math.sin(a);
      const ridge=x=>1-Math.abs(fbm(ca*x+seed,sa*x+seed*.7,4)*2-1);
      const pk=Math.pow(clamp(ridge(2.2)*1.05),2.2)*.8+fbm(ca*5+seed,sa*5,3)*.5;
      for(let j=0;j<=M;j++){const t=j/M, prof=Math.sin(t*Math.PI*.62);
        const det=(fbm(ca*22+t*3+seed,sa*22+t*2,3)-.5);
        const y=H*(pk*prof+det*.35*prof)-30;
        const rr=R+t*260+det*60;
        g.v(ca*rr,y,sa*rr,0,1,0,i/N,t,[y/H,0,0,1]);}}
    for(let i=0;i<N;i++)for(let j=0;j<M;j++){const a=i*(M+1)+j;g.quad(a,a+M+1,a+M+2,a+1);}
    const geo=g.build(true);
    const m=mat('void main(){vW=position;vN=normal;vUv=uv;vC=aC;vec4 w=modelMatrix*vec4(position,1.);gl_Position=projectionMatrix*viewMatrix*w;}'.replace('void main','attribute vec4 aC;void main'),`
      uniform vec3 uCol; uniform float uSnow,uHaze;
      void main(){
        vec3 n=normalize(vN); if(dot(n.xz,-vW.xz)<0.) n=-n;
        vec2 q=vec2(vUv.x*40.,vUv.y*1.5);
        vec4 a=texture2D(uNoise,q), b=texture2D(uNoise,q*vec2(3.,2.)+a.rg*.1);
        n=normalize(n+vec3(a.r-.5,b.g-.5,a.g-.5)*1.6+(b.rgb-.5)*.8);
        vec3 L=normalize(vec3(uSun.x,.5,.6));
        float dif=max(dot(n,L),0.);
        float sn=uSnow*smoothstep(.42,.55,vC.r+(a.g-.5)*.35+(b.b-.5)*.15+n.y*.1);
        vec3 alb=mix(uCol*(.7+.6*b.r),vec3(.95,.97,1.),sn);
        vec3 c=alb*(ambient(n)*1.1+uSunCol*dif*.8);
        vec3 d=normalize(vW);
        float hz=clamp(uHaze+(1.-smoothstep(-.02,.12,d.y))*.6,0.,1.);
        gl_FragColor=vec4(mix(c,fogColor(d),hz),1.);
      }`,{uCol:{value:new THREE.Color(...col)},uSnow:{value:snow},uHaze:{value:haze}},{side:THREE.DoubleSide});
    const mesh=new THREE.Mesh(geo,m);mesh.frustumCulled=false;grp.add(mesh);
  };
  layer(900,420,3.3,1,.22,[.17,.19,.25]);
  layer(620,130,8.1,0,.4,[.08,.16,.08]);
  layer(420,75,1.7,0,.5,[.07,.15,.06]);
  return grp;
}

// ---------------- water ----------------
function waterGeo(ch){
  const g=new Geo(),rows=20,cols=16;
  for(let j=0;j<=rows;j++){const s=ch*CH+j/rows*CH,w=width(s);
    for(let i=0;i<=cols;i++){const u=i/cols*2-1,x=u*(w+2.5),e=Math.abs(x)-w;
      g.v(cx(s)+x,0,-s,0,1,0,x,s,[-Math.min(0,ground(u<0?-1:1,s,e)),e,0,1]);}}
  for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){const a=j*(cols+1)+i;g.quad(a,a+1,a+cols+2,a+cols+1);}
  return g.build();
}
export const WU={tRefl:{value:null},uReflM:{value:new THREE.Matrix4()},uReflOn:{value:0},uGates:{value:Array.from({length:6},()=>new THREE.Vector4(0,0,0,0))}};
function waterMat(T){
  return mat('attribute vec4 aC;void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;vUv=uv;vC=aC;gl_Position=projectionMatrix*viewMatrix*w;}',
  SKY+`
  uniform sampler2D tWN,tRefl,tP; uniform mat4 uReflM; uniform float uReflOn; uniform vec4 uGates[6];
  void main(){
    vec3 toC=cameraPosition-vW; float dist=length(toC); vec3 V=toC/dist;
    vec2 p=vUv; float t=uTime;
    vec2 a=texture2D(tWN,p*vec2(.11,.08)+vec2(.01,t*.07)).xy*2.-1.;
    vec2 b=texture2D(tWN,p*vec2(.23,.17)+vec2(-.02,t*.12)).xy*2.-1.;
    vec2 c2=texture2D(tWN,p*.031+vec2(0.,t*.025)).xy*2.-1.;
    vec2 sl=(a+b*.6+c2*.9)*mix(.2,.08,smoothstep(20.,120.,dist));
    // rings around gates
    float ring=0.;
    for(int i=0;i<6;i++){vec4 G=uGates[i]; if(G.w<=0.)continue; vec2 d=vW.xz-G.xy; float r=length(d)-G.z;
      if(r<5.){float k=exp(-max(r,0.)*1.1); ring+=k; sl+=d/max(length(d),.01)*sin(r*7.-t*6.)*.35*k;}}
    vec3 n=normalize(vec3(sl.x,1.,sl.y));
    float depth=vC.r;
    // bed
    vec2 bp=p*.28+sl*.6;
    vec3 bed=texture2D(tP,bp).rgb;
    float caus=texture2D(uNoise,p*.18+a*.08+t*.03).b*texture2D(uNoise,p*.23-b*.08-t*.02).b;
    float sh=shadowAt(vW);
    vec3 light=uSkyCol*.9+uSunCol*.55*mix(.55,1.,sh);
    bed*=light*(.8+caus*2.2*sh);
    vec3 deep=vec3(.01,.28,.30), shallow=vec3(.08,.60,.50);
    vec3 absorb=exp(-depth*vec3(1.5,.42,.45));
    vec3 body=mix(shallow,deep,smoothstep(.2,2.4,depth))*light*.75;
    vec3 col=bed*absorb*vec3(.75,1.,.95)+body*(1.-absorb.g*.8);
    // reflection
    vec3 R=reflect(-V,n); R.y=abs(R.y);
    vec3 refl;
    if(uReflOn>.5){vec4 rc=uReflM*vec4(vW,1.); vec2 ru=rc.xy/rc.w+sl*vec2(.05,.09); refl=texture2D(tRefl,clamp(ru,.002,.998)).rgb;}
    else refl=mix(vec3(.08,.16,.07)*light*.6,skyCol(R),smoothstep(.12,.45,R.y+texture2D(uNoise,p*.02).r*.2));
    float fr=.04+.96*pow(1.-max(dot(n,V),0.),5.);
    fr=clamp(fr*1.3+.12,0.,.9);
    col=mix(col,refl,fr);
    vec3 H=normalize(uSun+V);
    col+=uSunCol*pow(max(dot(n,H),0.),400.)*6.*sh;
    // foam
    float fn=texture2D(uNoise,p*vec2(.35,.2)+vec2(0.,t*.12)).b+texture2D(uNoise,p*.9+vec2(t*.02,t*.2)).g*.5;
    float shore=1.-smoothstep(.0,.35,depth);
    float streak=smoothstep(.66,.85,texture2D(uNoise,vec2(p.x*.12,p.y*.012+t*.02)).g)*.3;
    float foam=smoothstep(.85,1.1,fn*.6+shore*.6+ring*.6+streak*.6);
    col=mix(col,vec3(.95,1.,1.)*(uSkyCol+uSunCol*.45*sh),foam*.85);
    gl_FragColor=vec4(applyFog(col,vW),1.);
  }`,{...WU,tSky:{value:T.sky},tWN:{value:T.water_n},tP:{value:T.pebbles}});
}
function fallMat(){
  return mat('attribute vec4 aC;void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;vUv=uv;vC=aC;gl_Position=projectionMatrix*viewMatrix*w;}',`
  void main(){
    if(vW.y<uClip) discard;
    float x=vUv.x, y=vUv.y;
    float a=texture2D(uNoise,vec2(x*1.6+vC.r,y*.035-uTime*.4)).g;
    float b=texture2D(uNoise,vec2(x*3.1,y*.07-uTime*.7)).b;
    float c=texture2D(uNoise,vec2(x*.5+3.1,y*.03-uTime*.3)).r;
    float edge=smoothstep(0.,.3,min(x,1.-x)*1.2+(c-.5)*.5);
    float s=a*.6+b*.6;
    float al=edge*smoothstep(.38,.7,s+.1+vC.g*.25);
    vec3 col=mix(vec3(.25,.5,.55),vec3(1.1,1.12,1.1),smoothstep(.5,.85,s+vC.g*.2))*(uSkyCol*.7+uSunCol*.35);
    gl_FragColor=vec4(applyFog(col,vW),al*.95);
  }`,{},{transparent:true,depthWrite:false,side:THREE.DoubleSide});
}
// soft sprites: mist, rainbow, light shafts. aC = (kind, seed, alpha, 0)
function spriteMat(){
  return mat(`attribute vec4 aC; attribute vec3 aO;
  void main(){vec3 o=(modelMatrix*vec4(position,1.)).xyz; vUv=uv; vC=aC;
    vec3 right=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]), up=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]);
    if(aC.x>.5&&aC.x<1.5){right=normalize(vec3(right.x,0.,right.z));up=vec3(0,1,0);}
    if(aC.x<.5){o.y+=sin(uTime*.5+aC.y*20.)*.4;o.x+=cos(uTime*.3+aC.y*9.)*.8;}
    vec3 w=o+right*aO.x+up*aO.y; vW=w; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}`,`
  vec3 hue(float h){return clamp(abs(mod(h*6.+vec3(0,4,2),6.)-3.)-1.,0.,1.);}
  void main(){
    vec2 q=vUv*2.-1.; float d=length(vW-cameraPosition);
    float fade=smoothstep(3.,14.,d)*(1.-smoothstep(120.,190.,d));
    if(vC.x<.5){
      float n=texture2D(uNoise,vUv*.35+vC.y*7.+vec2(uTime*.01,-uTime*.02)).r;
      float a=smoothstep(1.,.1,length(q))*smoothstep(.2,.8,n+.2)*vC.z*fade;
      a*=smoothstep(-.5,1.5,vW.y);
      gl_FragColor=vec4(vec3(1.,1.,.97)*(uSkyCol*.8+uSunCol*.28)*a,a);
    } else if(vC.x<1.5){
      vec2 r=vec2(q.x,vUv.y); float l=length(r); float k=(l-.78)/.16;
      float a=smoothstep(0.,.3,k)*smoothstep(1.,.7,k)*smoothstep(0.,.35,vUv.y)*vC.z*fade;
      gl_FragColor=vec4(hue((1.-k)*.78)*a,0.);
    } else {
      float a=smoothstep(1.,0.,abs(q.x+q.y*.4))*smoothstep(1.,.2,abs(q.y))*vC.z*fade*(.6+.4*sin(uTime*.7+vC.y*30.));
      gl_FragColor=vec4(vec3(1.,.85,.55)*a,0.);
    }
  }`,{},{transparent:true,depthWrite:false,blending:THREE.CustomBlending,blendSrc:THREE.OneFactor,blendDst:THREE.OneMinusSrcAlphaFactor,premultipliedAlpha:true});
}

class Sprites{
  constructor(){this.p=[];this.o=[];this.uv=[];this.c=[];this.i=[];}
  add(x,y,z,w,h,kind,seed,a){const o=this.p.length/3;for(const [u,v] of [[0,0],[1,0],[1,1],[0,1]]){this.p.push(x,y,z);this.o.push((u-.5)*w,(v-.5)*h,0);this.uv.push(u,v);this.c.push(kind,seed,a,0);}this.i.push(o,o+1,o+2,o,o+2,o+3);}
  build(){const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(this.p,3));g.setAttribute('aO',new THREE.Float32BufferAttribute(this.o,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(this.uv,2));g.setAttribute('aC',new THREE.Float32BufferAttribute(this.c,4));g.setIndex(this.i);g.computeBoundingSphere();g.boundingSphere.radius+=20;return g;}
}

export class World{
  constructor(scene,T){
    this.scene=scene;
    this.sky=makeSky(T); scene.add(this.sky);
    this.mountains=makeMountains(); scene.add(this.mountains);
    const tm=rockMat(T,true), rm=rockMat(T,false), lm=leafMat(T), bm=barkMat(T), wm=waterMat(T), fm=fallMat(), sm=spriteMat();
    this.pools={};
    const P=(k,g,m,o)=>this.pools[k]=new Pool(scene,g,m,o);
    P('rock',rockGeo(1,2,.2),rm,{max:900,cast:true,far:5});
    P('block',rockGeo(4,3,.45),rm,{max:900,cast:true,far:5});
    // phone tiers use a lighter cliff block (180 tris instead of 320); High keeps the full one
    {const full=this.pools.block.mesh.geometry, lite=rockGeo(4,2,.45);
     lite.setAttribute('aI',full.attributes.aI); this.blockGeo={full,lite};}
    P('pebble',rockGeo(2,1,.1),rm,{max:1500,far:3,refl:false});
    const tree=(k,t,o={})=>{P(k,t.leaf,lm,{max:500,far:5,shadowGeo:t.shadow,...o});P(k+'B',t.bark,bm,{max:500,far:5,cast:true,...o});};
    tree('treeA',treeGeo(3,[0,0,1])); tree('treeB',treeGeo(8,[1,0])); tree('willow',willowGeo(5));
    P('bush',bushGeo(2,[0,1]),lm,{max:900,far:4});
    P('fbush',bushGeo(6,[14,1]),lm,{max:400,far:4});
    P('grass',tuft(2,1.8,1.1),lm,{max:5000,far:3,refl:false});
    P('fern',rosette(3,5),lm,{max:1200,far:3,refl:false});
    P('tropic',rosette(6,5),lm,{max:800,far:3,refl:false});
    P('reed',tuft(10,1.4,2.2),lm,{max:800,far:3,refl:false});
    [7,8,9].forEach((k,i)=>P('fl'+i,tuft(k,1.7,1.15,3,.6),lm,{max:2500,far:3,refl:false}));
    P('ivy',hangGeo(5),lm,{max:900,far:4});
    P('drape',hangGeo(4),lm,{max:600,far:4});
    P('farTree',tuft(11,11,11,2,.7),lm,{max:1500,far:6});
    P('cling',bushGeo(9,[0,1,0]),lm,{max:1200,far:4});
    P('farTree2',tuft(12,12,11,2,.7),lm,{max:1500,far:6});
    P('farBush',tuft(13,4,3.4,2,.6),lm,{max:1500,far:6});

    // waterfalls: [side, s, width]
    this.falls=[[-1,62,5],[1,98,6],[-1,128,4],[1,138,3.5],[-1,372,5],[1,414,6]];
    this.chunks=[];
    for(let ch=0;ch<NCH;ch++){
      const grp=new THREE.Group();
      const t=caster(new THREE.Mesh(terrainGeo(ch),tm)); grp.add(t);
      const w=new THREE.Mesh(waterGeo(ch),wm); grp.add(w);
      const fg=new Geo(), sp=new Sprites();
      this.populate(ch,fg,sp);
      if(fg.count){const f=new THREE.Mesh(fg.build(),fm);f.renderOrder=2;grp.add(f);}
      let spr=null; if(sp.i.length){spr=new THREE.Mesh(sp.build(),sm);spr.renderOrder=3;grp.add(spr);}
      scene.add(grp); this.chunks.push({grp,w,spr});
    }
    for(const k in this.pools)this.pools[k].finish();
    // keep trunks and crowns paired under density reduction
    for(const k of ['treeA','treeB','willow']){const a=this.pools[k],b=this.pools[k+'B'];b.lists=a.lists.map(l=>l.map(e=>e.slice()));}
    this.cur=null; this.density=1; this.view=6;
  }
  populate(ch,fg,sp){
    const r=rng(1000+ch*77), R=(a,b)=>a+(b-a)*r(), s0=ch*CH, pl=this.pools;
    const at=(side,s,e,dy=0)=>[gx(side,s,e),ground(side,s,e)+dy,-s];
    const tint=(k=1)=>[R(.85,1.15)*k,R(.92,1.08)*k,R(.8,1.05)*k,1];
    const nearFall=(side,s,m)=>this.falls.some(f=>f[0]===side&&Math.abs(f[1]-s)<f[2]/2+m);
    const put=(k,side,s,e,sc,c,dy=0,sy=sc)=>pl[k].add(ch,M4(...at(side,s,e,dy),sc,sy,sc,0,r()*TAU,0),c);
    const tree=(k,side,s,e,sc,c)=>{const m=M4(...at(side,s,e,-.2),sc,sc,sc,0,r()*TAU,0);pl[k].add(ch,m,c);pl[k+'B'].add(ch,m,c);};

    for(const [side,s,fw] of this.falls){
      if(s<s0||s>=s0+CH)continue;
      const H=cliffH(side,s), w=wallAt(side,s), top=ground(side,s,w+4);
      fg.grid(6,16,(u,v)=>{const ss=s+(u-.5)*fw*(1+v*.25);
        const e=v<.12?lerp(w+6,w+2.6,v/.12):w+2.6-4.2*Math.sqrt((v-.12)/.88)-.3-Math.sin(u*Math.PI)*.4;
        const y=v<.12?top+.25:lerp(top+.25,-.3,Math.pow((v-.12)/.88,1.3));
        return[[gx(side,ss,e),y,-ss],[0,1,0],[u,v*H],[s*.1,v,0,1]];});
      const bx=gx(side,s,w-1.6);
      for(let i=0;i<8;i++)sp.add(bx-side*R(0,3),R(1,3.5),-s+R(-fw*.7,fw*.7),R(6,10),R(5,8),0,r(),R(.16,.28));
      sp.add(gx(side,s,-2),6,-s-1,20,20,1,r(),.22);
      for(const d of [-1,1])for(let i=0;i<3;i++){const ss=s+d*(fw/2+1.5+i*.6),sc=R(1.6,2.6);
        pl.block.add(ch,M4(gx(side,ss,w+.5),top*(.2+i*.35),-ss,sc,sc*1.3,sc,0,r()*TAU,0),[.9,1,0,r()]);}
    }
    for(const side of [-1,1]){
      const face=side<0?Math.PI/2:-Math.PI/2;
      for(let i=0;i<CH;i+=1){
        const s=s0+i+r(), H=cliffH(side,s), w=wallAt(side,s), F=forest(s);
        const fl=pn(side*21+5,s,16,2);
        // shoreline pebbles & rocks
        for(let k=0;k<3;k++){const sc=R(.15,.5);put('pebble',side,s+r(),R(-1.5,1.2),sc,[R(.8,1.2),.3,0,r()],0,sc*.7);}
        if(r()<.28&&!nearFall(side,s,1)){const sc=R(.6,1.7);put('rock',side,s,R(-2.2,1.5),sc,[R(.85,1.15),.8,0,r()],-sc*.2,sc*.75);}
        // bank plants
        const bank=H>3?w-.3:14;
        for(let k=0;k<7;k++){const e=R(.7,Math.max(1.2,bank)),ss=s+r();
          const patch=pn(e/8+side*30,ss,8,2);
          if(H<3&&patch>.5&&e>1.5){const kind=Math.floor(pn(side*50+e/20,ss,30,1)*7)%3;put('fl'+kind,side,ss,e,R(.8,1.3),[1,1,1,1]);}
          else if(r()<.07)put('fl'+Math.floor(r()*3),side,ss,e,R(.8,1.2),[1,1,1,1]);
          else put('grass',side,ss,e,R(.7,1.4),tint());}
        if(r()<.5)put(r()<.6?'fern':'tropic',side,s,R(1,Math.max(1.5,bank)),R(.9,1.6),tint());
        if(H<3&&fl>.55&&r()<.8)put('reed',side,s,R(-.6,.6),R(.7,1.2),tint(),-.1);
        if(r()<.35)put(r()<.25?'fbush':'bush',side,s,H>3?R(1.5,w):R(3,18),R(.8,1.7),tint(),-.2);
        if(H>3){
          if(!nearFall(side,s,1.5)){
            if(i%3===0){const n=Math.ceil(H/6);for(let k=0;k<n;k++){const sc=R(2.6,4),y=(k+.3)/n*H;
              pl.block.add(ch,M4(gx(side,s,w+2.4+k*.6+R(0,.8)),y,-s,sc*.8,sc*1.3,sc*1.1,R(-.15,.15),R(-.5,.5),0),[R(.85,1.1),1,0,r()]);}}
            const top=ground(side,s,w+4);
            if(r()<.4){const sc=R(3,5.5);
              pl[r()<.8?'ivy':'drape'].add(ch,M4(gx(side,s,w-R(.2,.8)),top+R(-.5,.8),-s,sc,sc*R(1,1.5),sc,0,face+R(-.3,.3),0),tint(.9));}
            for(let k=0;k<2;k++)if(r()<.75){const f=R(.1,1),sc=R(1.4,2.8);
              pl.cling.add(ch,M4(gx(side,s+r(),w-.3+f*2.2),top*f-1,-s,sc*.8,sc,sc,0,r()*TAU,0),tint(.95));}
            if(r()<.9)put(r()<.15?'fbush':'bush',side,s,w+R(3,7),R(1.5,2.6),tint(),-.3);
            if(r()<.3)put('rock',side,s,w-.5,R(1,2),[.9,.8,0,r()]);
          }
          if(r()<.45&&!nearFall(side,s,3))tree(r()<.5?'treeA':'treeB',side,s,w+R(5,16),R(.9,1.4),tint());
        } else {
          const dens=.06+F*.45;
          if(r()<dens)tree(r()<.5?'treeA':'treeB',side,s,R(F>.6?5:10,26),R(.9,1.5),tint());
          if(i%16===5&&r()<.8)tree('willow',side,s,R(2.5,4.5),R(.9,1.2),[1.1,1.05,.9,1]);
          if(r()<.5)put('farBush',side,s,R(12,30),R(.8,1.5),tint(),-.4);
        }
        for(let k=0;k<2;k++)if(r()<.35+F*.6)put(r()<.5?'farTree':'farTree2',side,s+r(),R(H>3?16:24,80),R(.9,1.6),tint(.9),-1);
      }
      for(let i=0;i<2;i++){const s=s0+R(0,CH);sp.add(gx(side,s,R(-3,1)),R(1,2.5),-s,R(10,16),R(3,5),0,r(),.16);}
      if(forest(s0+20)>.7)for(let i=0;i<2;i++){const s=s0+R(0,CH);sp.add(gx(side,s,R(-4,2)),10,-s,7,24,2,r(),.06);}
    }
  }
  setQuality(density,view,liteBlocks=false){this.density=density;this.view=view;this.cur=null;
    const m=this.pools.block.mesh, g=liteBlocks?this.blockGeo.lite:this.blockGeo.full; if(m.geometry!==g)m.geometry=g;}
  update(s,cam,back=1){
    this.mountains.position.set(cam.position.x,-10,cam.position.z);
    const first=Math.floor(s/CH)-back, key=first+':'+back;
    if(key===this.cur)return; this.cur=key;
    const count=this.view+back;
    for(const c of this.chunks)c.grp.visible=false;
    for(let k=0;k<count;k++){const ci=first+k,c=this.chunks[((ci%NCH)+NCH)%NCH];c.grp.visible=true;c.grp.position.z=-Math.floor(ci/NCH)*LOOP;}
    for(const k in this.pools){const p=this.pools[k],f=p.far;p.far=f+back;const solid=k==='rock'||k==='block';p.fill(first,count,solid?1:this.density);p.far=f;}
  }
  setReflect(on,full=true){for(const c of this.chunks){c.w.visible=!on;if(c.spr)c.spr.visible=!on;}const lite=['block','rock','bush','fbush','cling','ivy','drape','farBush'];for(const k in this.pools){const p=this.pools[k];p.mesh.visible=!(on&&(!p.refl||(!full&&lite.includes(k))));}}
}
