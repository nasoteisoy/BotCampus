
import * as THREE from 'three';
import {lit,caster} from './gfx.js';
import {Geo} from './geo.js';
export const GATE_R=1.15;
const SC=1.18;
// Pipe with its mouth at y=0, extending downward.
function pipeGeo(){
  const g=new Geo(), prof=[];
  const add=(r,y,c,ny=0)=>prof.push([r,y,c,ny]);
  const G=[.03,.40,.04], L=[.08,.58,.06], D=[.02,.14,.02], K=[.02,.22,.02];
  add(0,-1.6,[0,.02,0]);add(.78,-1.6,[.005,.05,.005]);add(.8,-.05,D);add(.86,0,L);add(1.12,0,L);add(1.18,-.06,L);add(1.18,-.62,L);add(1.12,-.7,K);add(.95,-.72,K);
  for(let y=-.8;y>-22;){
    const seg=2.6; add(.95,y,G); add(.97,y-seg*.5,G); add(.95,y-seg+.12,G); add(1.0,y-seg+.06,[.14,.5,.08]); add(1.0,y-seg,[.08,.38,.05]); y-=seg; add(.95,y-.06,K);
  }
  const N=22;
  for(let j=0;j<prof.length;j++){
    const [r,y,c]=prof[j], a=prof[Math.max(0,j-1)], b=prof[Math.min(prof.length-1,j+1)];
    let dr=b[0]-a[0],dy=b[1]-a[1]; const l=Math.hypot(dr,dy)||1; const nr=-dy/l, ny=dr/l;
    for(let i=0;i<=N;i++){const t=i/N*Math.PI*2,cs=Math.cos(t),sn=Math.sin(t);g.v(cs*r,y,sn*r,cs*nr,ny,sn*nr,i/N,y,[...c,j<3?0:1]);}
  }
  for(let j=0;j<prof.length-1;j++)for(let i=0;i<N;i++){const a=j*(N+1)+i;g.quad(a,a+1,a+N+2,a+N+1);}
  return g.build();
}
export class Gates{
  constructor(scene,max=10){
    this.max=max;
    const m=lit({opts:{side:THREE.DoubleSide},vdecl:'attribute vec4 aI; varying vec3 vL;',vbody:'vL=position; vC=vec4(aC.rgb*mix(vec3(1.),vec3(1.3,1.15,.8),aI.y),aI.x+aC.a*10.);',decl:'varying vec3 vL;',
      body:`
        float outer=step(5.,vC.a); float fade=vC.a-outer*10.;
        if(fade<.999){float dith=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))); if(dith>fade)discard;}
        if(!gl_FrontFacing) n=-n;
        float st=texture2D(uNoise,vec2(vUv.x*3.,vUv.y*.04)).b;
        alb=vC.rgb*(.85+.3*st);
        wrap=.3; spec=1.2*outer; gloss=70.;
        float fr=pow(1.-max(dot(n,V),0.),3.);
        vec3 R=reflect(-V,n);
        emis=outer*(mix(vec3(.05,.12,.04),uSkyCol*.9,smoothstep(-.1,.5,R.y))*(.06+fr*.6)+alb*.12);
        // soft key stripe so the silhouette reads from any angle
        emis+=outer*vec3(.6,.8,.6)*pow(max(dot(n,normalize(V+vec3(-.7,.3,0.))),0.),30.)*.4;
        ao=mix(.5,1.,outer);
      `});
    const geo=pipeGeo(); geo.setAttribute('aI',new THREE.InstancedBufferAttribute(new Float32Array(max*8),4));
    this.mesh=caster(new THREE.InstancedMesh(geo,m,max*2)); this.mesh.frustumCulled=false; this.mesh.count=0; scene.add(this.mesh);
    this.m4=new THREE.Matrix4(); this.tmp=new THREE.Vector3(); this.sc=new THREE.Vector3(SC,1,SC); this.flip=new THREE.Matrix4().makeRotationX(Math.PI);
  }
  draw(list){
    const A=this.mesh.geometry.attributes.aI; let n=0;
    for(const g of list){ if(n>=this.max*2)break;
      // passed pipes shrink away toward their axis instead of a screen-door dither (which read as a green haze over the scene)
      const k=g.done?Math.max(.001,g.fade*g.fade*g.fade):1, sxz=this.sc.x*k;
      this.m4.makeTranslation(g.x,g.y-g.gap/2,-g.s).scale(this.tmp.set(sxz,1,sxz)); this.mesh.setMatrixAt(n,this.m4); A.setXYZW(n++,g.done?1:g.fade,g.glow,0,0);
      this.m4.makeTranslation(g.x,g.y+g.gap/2,-g.s).multiply(this.flip).scale(this.tmp.set(sxz,1,sxz)); this.mesh.setMatrixAt(n,this.m4); A.setXYZW(n++,g.done?1:g.fade,g.glow,0,0);
    }
    this.mesh.count=n; this.mesh.instanceMatrix.needsUpdate=true; A.needsUpdate=true;
  }
}
