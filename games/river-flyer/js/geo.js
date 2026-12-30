
import * as THREE from 'three';
// Accumulates triangles into one BufferGeometry.
export class Geo{
  constructor(){this.p=[];this.n=[];this.uv=[];this.c=[];this.i=[];}
  get count(){return this.p.length/3;}
  v(x,y,z,nx,ny,nz,u,v,c=[1,1,1,1]){this.p.push(x,y,z);this.n.push(nx,ny,nz);this.uv.push(u,v);this.c.push(c[0],c[1],c[2],c[3]??1);return this.count-1;}
  quad(a,b,c,d){this.i.push(a,b,c,a,c,d);}
  grid(nu,nv,f){ // f(u,v)->[pos,nor,uv,col]
    const o=this.count;
    for(let j=0;j<=nv;j++)for(let i=0;i<=nu;i++){const r=f(i/nu,j/nv);this.v(...r[0],...(r[1]||[0,1,0]),...(r[2]||[i/nu,j/nv]),r[3]);}
    for(let j=0;j<nv;j++)for(let i=0;i<nu;i++){const a=o+j*(nu+1)+i;this.quad(a,a+1,a+nu+2,a+nu+1);}
    return o;
  }
  add(g,m,col=[1,1,1,1],uvf){
    const o=this.count,P=g.attributes.position,N=g.attributes.normal,T=g.attributes.uv,nm=new THREE.Matrix3().getNormalMatrix(m),a=new THREE.Vector3(),b=new THREE.Vector3();
    for(let i=0;i<P.count;i++){a.fromBufferAttribute(P,i);const c=typeof col==='function'?col(a,i):col;a.applyMatrix4(m);b.fromBufferAttribute(N,i).applyMatrix3(nm).normalize();
      let u=T?T.getX(i):0,v=T?T.getY(i):0;if(uvf)[u,v]=uvf(u,v);this.v(a.x,a.y,a.z,b.x,b.y,b.z,u,v,c);}
    if(g.index)for(let i=0;i<g.index.count;i++)this.i.push(o+g.index.getX(i));else for(let i=0;i<P.count;i++)this.i.push(o+i);
    return this;
  }
  build(recompute=false){
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(this.p,3));
    g.setAttribute('normal',new THREE.Float32BufferAttribute(this.n,3));
    g.setAttribute('uv',new THREE.Float32BufferAttribute(this.uv,2));
    g.setAttribute('aC',new THREE.Float32BufferAttribute(this.c,4));
    g.setIndex(this.i); if(recompute)g.computeVertexNormals(); g.computeBoundingSphere(); return g;
  }
}
export const M4=(x=0,y=0,z=0,sx=1,sy=sx,sz=sx,rx=0,ry=0,rz=0)=>new THREE.Matrix4().compose(new THREE.Vector3(x,y,z),new THREE.Quaternion().setFromEuler(new THREE.Euler(rx,ry,rz,'YXZ')),new THREE.Vector3(sx,sy,sz));
export function cellUV(k,u,v){const cx=k%4,cy=Math.floor(k/4);return[(cx+u)/4,1-(cy+1-v)/4];}
// foliage card. base = bottom centre, R = right half-vector, Up = full up vector
export function card(g,k,base,R,Up,nf,ao0=.6,ao1=1,sw0=0,sw1=1,segs=1,bend=null){
  g.grid(1,segs,(u,v)=>{
    const p=base.clone().addScaledVector(R,u*2-1).addScaledVector(Up,v);
    if(bend)p.addScaledVector(bend,v*v);
    const n=nf(p); const ao=ao0+(ao1-ao0)*v;
    return[[p.x,p.y,p.z],[n.x,n.y,n.z],cellUV(k,u,v),[ao,sw0+(sw1-sw0)*v,0,1]];
  });
}
export function tube(g,pts,rad,sides=6,col=[1,1,1,1],vscale=1){
  const curve=new THREE.CatmullRomCurve3(pts),segs=Math.max(2,pts.length*2),fr=curve.computeFrenetFrames(segs,false),len=curve.getLength();
  g.grid(sides,segs,(u,v)=>{const i=Math.round(v*segs),c=curve.getPointAt(v),a=u*Math.PI*2;
    const n=fr.normals[i].clone().multiplyScalar(Math.cos(a)).addScaledVector(fr.binormals[i],Math.sin(a));
    const r=typeof rad==='function'?rad(v):rad; c.addScaledVector(n,r);
    return[[c.x,c.y,c.z],[n.x,n.y,n.z],[u,v*len*vscale],typeof col==='function'?col(v):col];});
}
