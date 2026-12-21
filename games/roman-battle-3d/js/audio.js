// Tiny synthesized Web Audio sound kit (no audio files)
let ctx=null, master=null, muted=false, noiseBuf=null, lastClang=0;
export function initAudio(){ if(ctx) { if(ctx.state==='suspended') ctx.resume(); return; }
  try{ ctx=new (window.AudioContext||window.webkitAudioContext)(); master=ctx.createGain(); master.gain.value=muted?0:0.55; master.connect(ctx.destination);
    noiseBuf=ctx.createBuffer(1,ctx.sampleRate*1,ctx.sampleRate); const d=noiseBuf.getChannelData(0); for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1; }catch(e){ctx=null} }
export function setMuted(m){ muted=m; if(master) master.gain.value=m?0:0.55; }
export function isMuted(){ return muted; }
function env(g,t,a,d,v){ g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(v,t+a); g.gain.exponentialRampToValueAtTime(0.0001,t+a+d); }
function noise(t,dur,f0,f1,v,type='bandpass',q=1){ if(!ctx)return; const s=ctx.createBufferSource(); s.buffer=noiseBuf; const f=ctx.createBiquadFilter(); f.type=type; f.Q.value=q; f.frequency.setValueAtTime(f0,t); f.frequency.exponentialRampToValueAtTime(f1,t+dur); const g=ctx.createGain(); env(g,t,0.01,dur,v); s.connect(f); f.connect(g); g.connect(master); s.start(t,Math.random()*0.5); s.stop(t+dur+0.1); }
function tone(t,f0,f1,dur,v,type='sine'){ if(!ctx)return; const o=ctx.createOscillator(); o.type=type; o.frequency.setValueAtTime(f0,t); o.frequency.exponentialRampToValueAtTime(f1,t+dur); const g=ctx.createGain(); env(g,t,0.01,dur,v); o.connect(g); g.connect(master); o.start(t); o.stop(t+dur+0.05); }
export const sfx={
  horn(){ if(!ctx)return; const t=ctx.currentTime; for(const [f,v] of [[110,.22],[165,.14],[220,.1]]){ const o=ctx.createOscillator(); o.type='sawtooth'; o.frequency.setValueAtTime(f*0.9,t); o.frequency.linearRampToValueAtTime(f,t+0.35); o.frequency.setValueAtTime(f,t+1.0); const lp=ctx.createBiquadFilter(); lp.type='lowpass'; lp.frequency.value=700; const g=ctx.createGain(); g.gain.setValueAtTime(0.0001,t); g.gain.linearRampToValueAtTime(v,t+0.25); g.gain.setValueAtTime(v,t+0.9); g.gain.exponentialRampToValueAtTime(0.0001,t+1.5); o.connect(lp); lp.connect(g); g.connect(master); o.start(t); o.stop(t+1.6);} },
  clang(){ if(!ctx)return; const t=ctx.currentTime; if(t-lastClang<0.09)return; lastClang=t; const b=1500+Math.random()*1800; tone(t,b,b*0.96,0.22,0.09,'triangle'); tone(t,b*1.51,b*1.5,0.12,0.05,'sine'); noise(t,0.06,5000,2500,0.12,'highpass'); },
  thud(v=0.4){ if(!ctx)return; const t=ctx.currentTime; tone(t,120,40,0.28,v,'sine'); noise(t,0.12,500,120,v*0.5,'lowpass'); },
  whoosh(){ if(!ctx)return; const t=ctx.currentTime; noise(t,0.5,500,3000,0.14,'bandpass',0.8); },
  volley(){ if(!ctx)return; const t=ctx.currentTime; for(let i=0;i<4;i++) noise(t+i*0.07,0.4,700+i*200,3200,0.09,'bandpass',0.9); },
  charge(){ this.horn(); this.thud(0.2); },
  rally(){ if(!ctx)return; const t=ctx.currentTime; tone(t,392,392,0.25,0.12,'triangle'); tone(t+0.15,523,523,0.3,0.12,'triangle'); tone(t+0.32,659,659,0.45,0.12,'triangle'); },
  boom(){ if(!ctx)return; const t=ctx.currentTime; tone(t,90,28,0.5,0.55,'sine'); noise(t,0.45,900,80,0.35,'lowpass'); },
  win(){ if(!ctx)return; const t=ctx.currentTime; [392,523,659,784].forEach((f,i)=>tone(t+i*0.16,f,f,0.5,0.14,'triangle')); },
  lose(){ if(!ctx)return; const t=ctx.currentTime; [330,262,196,131].forEach((f,i)=>tone(t+i*0.25,f,f*0.98,0.6,0.14,'sawtooth')); },
  tap(){ if(!ctx)return; tone(ctx.currentTime,660,880,0.07,0.07,'triangle'); }
};
