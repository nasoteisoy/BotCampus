
import * as THREE from 'three';
export const U={
  uTime:{value:0},
  uSun:{value:new THREE.Vector3(-.5,.78,.25).normalize()},
  uSunCol:{value:new THREE.Color(2.9,2.6,2.15)},
  uSkyCol:{value:new THREE.Color(.50,.62,.80)},
  uGndCol:{value:new THREE.Color(.24,.27,.14)},
  uFogCol:{value:new THREE.Color(.55,.74,.90)},
  uFogSun:{value:new THREE.Color(1.25,1.08,.82)},
  uFogD:{value:.0042},
  uNoise:{value:null},
  uShadow:{value:null},
  uShadowM:{value:new THREE.Matrix4()},
  uShadowOn:{value:1},
  uShadowTexel:{value:1/1024},
  uClip:{value:-1e5},
};
export const COMMON=`
uniform float uTime,uFogD,uShadowOn,uShadowTexel,uClip;
uniform vec3 uSun,uSunCol,uSkyCol,uGndCol,uFogCol,uFogSun;
uniform sampler2D uNoise,uShadow; uniform mat4 uShadowM;
float shadowAt(vec3 p){
  if(uShadowOn<.5) return 1.;
  vec3 c=(uShadowM*vec4(p,1.)).xyz;
  if(c.x<.01||c.x>.99||c.y<.01||c.y>.99||c.z>.999) return 1.;
  float z=c.z-.0015, t=uShadowTexel*1.2;
  float s=step(z,texture2D(uShadow,c.xy+vec2(-t,-t*.4)).r)+step(z,texture2D(uShadow,c.xy+vec2(t*.4,-t)).r)
         +step(z,texture2D(uShadow,c.xy+vec2(t,t*.4)).r)+step(z,texture2D(uShadow,c.xy+vec2(-t*.4,t)).r);
  vec2 e=min(c.xy,1.-c.xy); return mix(1.,s*.25,smoothstep(.01,.1,min(e.x,e.y)));
}
vec3 ambient(vec3 n){return mix(uGndCol,uSkyCol,n.y*.5+.5);}
vec3 fogColor(vec3 v){float s=pow(max(dot(v,uSun),0.),5.);return mix(uFogCol,uFogSun,s*.7);}
float fogAmt(vec3 p){
  float L=length(p-cameraPosition);
  float f=1.-exp(-max(L-14.,0.)*uFogD);
  f=max(f,smoothstep(150.,215.,L));
  float low=exp(-max(p.y,0.)*.35)*(1.-exp(-max(L-10.,0.)*.01))*.18;
  return clamp(f+low*(1.-f),0.,1.);
}
vec3 applyFog(vec3 c,vec3 p){return mix(c,fogColor(normalize(p-cameraPosition)),fogAmt(p));}
`;
export const VHEAD=`
varying vec3 vW; varying vec3 vN; varying vec2 vUv; varying vec4 vC;
uniform float uTime;
mat4 modelM(){
#ifdef USE_INSTANCING
  return modelMatrix*instanceMatrix;
#else
  return modelMatrix;
#endif
}
`;
export const FHEAD=COMMON+`
varying vec3 vW; varying vec3 vN; varying vec2 vUv; varying vec4 vC;
`;
export function mat(vs,fs,uniforms={},opts={}){
  return new THREE.ShaderMaterial({uniforms:{...U,...uniforms},vertexShader:VHEAD+vs,fragmentShader:FHEAD+fs,...opts});
}
export function lit({decl='',vdecl='',vbody='',body,uniforms={},opts={},fog=true,after=''}){
  const vs=vdecl+`
  attribute vec4 aC;
  void main(){
    mat4 M=modelM(); vec4 w=M*vec4(position,1.); vN=normalize(mat3(M)*normal); vUv=uv; vC=aC;
    ${vbody}
    vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w;
  }`;
  const fs=decl+`
  void main(){
    if(vW.y<uClip) discard;
    vec3 V=normalize(cameraPosition-vW);
    vec3 n=normalize(vN); vec3 alb=vec3(.5); float ao=1.,spec=0.,gloss=32.,wrap=0.,trans=0.; vec3 emis=vec3(0.); float sh=1.;
    ${body}
    sh*=shadowAt(vW+n*.15);
    ${after}
    float nl=dot(n,uSun);
    float dif=max((nl+wrap)/(1.+wrap),0.);
    vec3 c=alb*(ambient(n)*ao+uSunCol*dif*sh);
    c+=alb*uSunCol*trans*(.12+pow(max(dot(-V,uSun),0.),3.))*(.2+.8*sh);
    if(spec>0.){vec3 H=normalize(uSun+V); c+=uSunCol*spec*pow(max(dot(n,H),0.),gloss)*sh;}
    c+=emis;
    ${fog?'c=applyFog(c,vW);':''}
    gl_FragColor=vec4(c,1.);
  }`;
  return mat(vs,fs,uniforms,opts);
}
export function caster(o){o.layers.enable(1);return o;}

export class Shadows{
  constructor(renderer,size=1024){
    this.r=renderer; this.range=40;
    this.cam=new THREE.OrthographicCamera(-this.range,this.range,this.range,-this.range,1,240);
    this.cam.layers.set(1);
    this.depth=new THREE.MeshBasicMaterial({colorWrite:false,side:THREE.DoubleSide});
    this.p=new THREE.Vector3();
    this.setSize(size);
  }
  setSize(size){
    if(this.size===size) return;
    this.rt?.depthTexture.dispose(); this.rt?.dispose();
    const dt=new THREE.DepthTexture(size,size); dt.type=THREE.UnsignedIntType;
    this.rt=new THREE.WebGLRenderTarget(size,size,{depthTexture:dt,depthBuffer:true});
    this.size=size; U.uShadow.value=dt; U.uShadowTexel.value=1/size;
  }
  render(scene,center){
    const c=this.cam, t=this.range*2/this.size*4, p=this.p;
    p.set(Math.round(center.x/t)*t,0,Math.round(center.z/t)*t);
    c.position.copy(p).addScaledVector(U.uSun.value,120); c.lookAt(p); c.updateMatrixWorld();
    U.uShadowM.value.set(.5,0,0,.5,0,.5,0,.5,0,0,.5,.5,0,0,0,1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    scene.overrideMaterial=this.depth;
    this.r.setRenderTarget(this.rt); this.r.render(scene,c);
    scene.overrideMaterial=null;
  }
}

const QV='varying vec2 vUv; void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
export class Post{
  constructor(renderer){
    this.r=renderer;
    this.hdr=renderer.extensions.has('EXT_color_buffer_float')||renderer.extensions.has('EXT_color_buffer_half_float');
    this.type=this.hdr?THREE.HalfFloatType:THREE.UnsignedByteType;
    this.scene=new THREE.Scene(); this.cam=new THREE.Camera();
    this.quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2)); this.quad.frustumCulled=false; this.scene.add(this.quad);
    const mk=(fs,u)=>new THREE.ShaderMaterial({vertexShader:QV,fragmentShader:'varying vec2 vUv;'+fs,uniforms:u,depthTest:false,depthWrite:false});
    this.down=mk(`uniform sampler2D t; uniform vec2 px; uniform float thr;
      void main(){vec3 c=texture2D(t,vUv).rgb*.4;
        c+=(texture2D(t,vUv+px*vec2(1,1)).rgb+texture2D(t,vUv+px*vec2(-1,1)).rgb+texture2D(t,vUv+px*vec2(1,-1)).rgb+texture2D(t,vUv+px*vec2(-1,-1)).rgb)*.15;
        c=min(c,vec3(10.)); if(thr>0.){float l=max(c.r,max(c.g,c.b)); c*=smoothstep(thr,thr*2.2,l);} gl_FragColor=vec4(c,1.);}`,{t:{value:null},px:{value:new THREE.Vector2()},thr:{value:0}});
    this.up=mk(`uniform sampler2D t,b; uniform vec2 px;
      void main(){vec3 c=vec3(0.);
        for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){float w=(2.-abs(float(i)))*(2.-abs(float(j)));c+=texture2D(t,vUv+px*vec2(i,j)).rgb*w;}
        gl_FragColor=vec4(c/16.+texture2D(b,vUv).rgb,1.);}`,{t:{value:null},b:{value:null},px:{value:new THREE.Vector2()}});
    this.comp=mk(`uniform sampler2D t,b; uniform vec2 px; uniform float bloom,expo,flash,fxaa,aspect;
      vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
      float L(vec3 c){c=c/(1.+c);return dot(c,vec3(.3,.59,.11));}
      void main(){
        vec3 c=texture2D(t,vUv).rgb;
        if(fxaa>.5){
          float la=L(texture2D(t,vUv+px*vec2(-1,-1)).rgb),lb=L(texture2D(t,vUv+px*vec2(1,-1)).rgb),ld=L(texture2D(t,vUv+px*vec2(-1,1)).rgb),le=L(texture2D(t,vUv+px*vec2(1,1)).rgb),lc=L(c);
          float mn=min(lc,min(min(la,lb),min(ld,le))),mx=max(lc,max(max(la,lb),max(ld,le)));
          if(mx-mn>.06){vec2 dir=vec2(-((la+lb)-(ld+le)),(la+ld)-(lb+le));
            float red=max((la+lb+ld+le)*.03,.008); dir=clamp(dir/(min(abs(dir.x),abs(dir.y))+red),-6.,6.)*px;
            vec3 A=.5*(texture2D(t,vUv-dir*.17).rgb+texture2D(t,vUv+dir*.17).rgb);
            vec3 B=A*.5+.25*(texture2D(t,vUv-dir*.5).rgb+texture2D(t,vUv+dir*.5).rgb);
            float lB=L(B); c=(lB<mn||lB>mx)?A:B;}
        }
        c+=texture2D(b,vUv).rgb*bloom;
        c*=expo*vec3(1.06,1.0,.93);
        c=aces(c);
        float l=dot(c,vec3(.2126,.7152,.0722));
        c=clamp(mix(vec3(l),c,1.15),0.,1.);
        c+=vec3(0.,.004,.01)*(1.-l)*(1.-l);
        c*=mix(vec3(1.),vec3(1.04,1.0,.94),smoothstep(.4,1.,l));
        vec2 q=(vUv-.5)*vec2(clamp(aspect,.8,1.4),1.); c*=1.-.35*smoothstep(.4,1.05,length(q)*1.2);
        c=clamp(mix(c,vec3(1.,.95,.85),flash),0.,1.);
        c=mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c));
        c=mix(c,c*c*(3.-2.*c),.15);
        gl_FragColor=vec4(c,1.);
      }`,{t:{value:null},b:{value:null},px:{value:new THREE.Vector2()},bloom:{value:.12},expo:{value:.8},flash:{value:0},fxaa:{value:1},aspect:{value:1}});
    this.levels=[]; this.ups=[];
  }
  target(w,h,o={}){return new THREE.WebGLRenderTarget(Math.max(2,w|0),Math.max(2,h|0),{type:this.type,depthBuffer:false,...o});}
  resize(w,h,q){
    this.rt?.dispose(); this.levels.forEach(l=>l.dispose()); this.ups.forEach(l=>l.dispose());
    this.rt=this.target(w,h,{depthBuffer:true,samples:q.msaa});
    this.levels=[];this.ups=[];
    let bw=w/q.bloomDiv,bh=h/q.bloomDiv;
    for(let i=0;i<q.bloomLevels;i++){this.levels.push(this.target(bw,bh));this.ups.push(this.target(bw,bh));bw/=2;bh/=2;}
    const u=this.comp.uniforms; u.t.value=this.rt.texture; u.px.value.set(1/w,1/h); u.aspect.value=w/h; u.fxaa.value=q.msaa?0:1;
    u.bloom.value=.6/q.bloomLevels;
  }
  pass(m,target){this.quad.material=m;this.r.setRenderTarget(target);this.r.render(this.scene,this.cam);}
  render(){
    let src=this.rt;
    this.levels.forEach((l,i)=>{const u=this.down.uniforms;u.t.value=src.texture;u.px.value.set(1/src.width,1/src.height);u.thr.value=i?0:(this.hdr?1.1:.7);this.pass(this.down,l);src=l;});
    for(let i=this.levels.length-2;i>=0;i--){const u=this.up.uniforms;u.t.value=src.texture;u.b.value=this.levels[i].texture;u.px.value.set(1/src.width,1/src.height);this.pass(this.up,this.ups[i]);src=this.ups[i];}
    this.comp.uniforms.b.value=src.texture; this.pass(this.comp,null);
  }
}
