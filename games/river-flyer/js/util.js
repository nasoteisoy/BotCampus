
export const clamp=(x,a=0,b=1)=>x<a?a:x>b?b:x;
export const lerp=(a,b,t)=>a+(b-a)*t;
export const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t);};
export const damp=(a,b,k,dt)=>a+(b-a)*(1-Math.exp(-k*dt));
export function rng(seed){let s=seed>>>0;return()=>{s=(s+0x6D2B79F5)>>>0;let t=s;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>16,t|61);return((t^t>>>14)>>>0)/4294967296;};}
function h(x,y){let n=Math.imul(x|0,374761393)+Math.imul(y|0,668265263);n=Math.imul(n^n>>>13,1274126177);return((n^n>>>16)>>>0)/4294967296;}
export function noise(x,y,p=0){
  const xi=Math.floor(x),yi=Math.floor(y),xf=x-xi,yf=y-yi;
  const u=xf*xf*(3-2*xf),v=yf*yf*(3-2*yf);
  let y0=yi,y1=yi+1; if(p){y0=((y0%p)+p)%p;y1=((y1%p)+p)%p;}
  return lerp(lerp(h(xi,y0),h(xi+1,y0),u),lerp(h(xi,y1),h(xi+1,y1),u),v);
}
export function fbm(x,y,o=4,p=0){let a=0,w=.5,n=0;for(let i=0;i<o;i++){a+=noise(x,y,p)*w;n+=w;x=x*2+17;y*=2;p*=2;w*=.5;}return a/n;}
export function noise3(x,y,z){const zi=Math.floor(z),f=z-zi,w=f*f*(3-2*f);return lerp(noise(x+zi*31,y+zi*11),noise(x+(zi+1)*31,y+(zi+1)*11),w);}
