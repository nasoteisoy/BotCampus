
export class Sfx{
  constructor(muted){this.muted=muted;this.ctx=null;}
  unlock(){
    if(!this.ctx){const C=window.AudioContext||window.webkitAudioContext; if(!C)return;
      this.ctx=new C(); this.out=this.ctx.createGain(); this.out.gain.value=this.muted?0:.6; this.out.connect(this.ctx.destination);
      const len=this.ctx.sampleRate; this.buf=this.ctx.createBuffer(1,len,len); const d=this.buf.getChannelData(0); for(let i=0;i<len;i++)d[i]=Math.random()*2-1;
      this.ambience();}
    if(this.ctx.state==='suspended')this.ctx.resume().catch(()=>{});
  }
  setMuted(m){this.muted=m;if(this.out)this.out.gain.setTargetAtTime(m?0:.6,this.ctx.currentTime,.02);}
  ambience(){const c=this.ctx,s=c.createBufferSource(),f=c.createBiquadFilter(),g=c.createGain();s.buffer=this.buf;s.loop=true;f.type='bandpass';f.frequency.value=700;f.Q.value=.4;g.gain.value=.05;s.connect(f).connect(g).connect(this.out);s.start();}
  env(g,t,a,peak,d){g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(peak,t+a);g.gain.exponentialRampToValueAtTime(.0001,t+a+d);}
  tone(type,f0,f1,dur,vol,delay=0){const c=this.ctx,t=c.currentTime+delay,o=c.createOscillator(),g=c.createGain();o.type=type;o.frequency.setValueAtTime(f0,t);o.frequency.exponentialRampToValueAtTime(f1,t+dur);this.env(g,t,.008,vol,dur);o.connect(g).connect(this.out);o.start(t);o.stop(t+dur+.05);}
  hiss(type,f0,f1,dur,vol){const c=this.ctx,t=c.currentTime,s=c.createBufferSource(),f=c.createBiquadFilter(),g=c.createGain();s.buffer=this.buf;f.type=type;f.frequency.setValueAtTime(f0,t);f.frequency.exponentialRampToValueAtTime(f1,t+dur);this.env(g,t,.02,vol,dur);s.connect(f).connect(g).connect(this.out);s.start(t,Math.random()*.3);s.stop(t+dur+.05);}
  get ok(){return this.ctx&&!this.muted;}
  flap(){if(!this.ok)return;this.hiss('bandpass',500,1400,.14,.5);this.tone('sine',260,420,.09,.12);}
  score(n){if(!this.ok)return;const k=1+Math.min(n,24)%12*.02;this.tone('triangle',880*k,880*k,.18,.25);this.tone('triangle',1320*k,1320*k,.3,.22,.08);}
  hit(){if(!this.ok)return;this.tone('square',180,50,.25,.25);this.hiss('lowpass',2000,200,.25,.7);this.tone('sine',700,250,.35,.15,.12);}
  splash(){if(!this.ok)return;this.hiss('lowpass',3000,300,.6,.8);this.tone('sine',300,90,.2,.2);}
}
