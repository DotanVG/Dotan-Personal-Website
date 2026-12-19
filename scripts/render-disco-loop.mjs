// Original synthesized disco loop. No samples, external downloads or dependencies.
import { writeFileSync } from "node:fs";
const rate = 24000, beat = .5, length = 16, samples = new Float32Array(rate * length);
let seed = 53109;
const noise = () => { seed = (Math.imul(seed,1664525)+1013904223)>>>0; return seed/2147483648-1; };
const sine = (phase) => Math.sin(2*Math.PI*phase);
const hz = (note) => 440 * 2 ** ((note-69)/12);
function add(at,duration, voice) {
  const start=Math.round(at*rate), n=Math.round(duration*rate);
  for(let i=0;i<n;i++){
    const t=i/rate, index=(start+i)%samples.length;
    samples[index]+=voice(t)*Math.min(1,t*900,(duration-t)*500);
  }
}
const progression = [
 [45,[57,60,64,67,71]], [45,[57,60,64,67,71]],
 [41,[57,60,64,67,72]], [43,[55,59,62,65,69]],
 [45,[57,60,64,67,71]], [48,[55,59,64,67,74]],
 [41,[57,60,64,67,72]], [40,[56,59,62,65,71]],
];
for(let bar=0;bar<8;bar++){
 const [root,chord]=progression[bar];
 for(let b=0;b<4;b++){
   const at=(bar*4+b)*beat;
   add(at,.23,t=>.52*sine(49*t+1.3*(1-Math.exp(-t*75)))*Math.exp(-t*24));
   if(b%2) add(at,.18,t=>.15*noise()*(Math.exp(-t*32)+.6*Math.exp(-Math.abs(t-.012)*260))+.07*sine(179*t)*Math.exp(-t*45));
   let last=0;
   add(at+.25,.16,t=>{const n=noise(), air=n-last;last=n;return .044*air*Math.exp(-t*37);});
   if(b%2===0) add(at+.375,.07,t=>.024*noise()*Math.exp(-t*65));
   for(const [sub,interval] of [[0,0],[.375,b===3?7:12]]){
     let f=hz(root-12+interval);
     add(at+sub,sub===0?.20:.11,t=>.22*(sine(f*t)+.31*sine(f*t*2)+.18*sine(f*t*3))*Math.exp(-t*9));
   }
   if(b!==2 || bar%2){
     add(at+.25,b===3?.18:.13,t=>.025*chord.reduce((a,n)=>{
       const p=hz(n)*t;return a+(sine(p)+.32*sine(p*2)+.21*sine(p*3));
     },0)*Math.exp(-t*15));
   }
 }
 const riff=[[],[[1.13,76],[1.5,74],[1.75,72]],[],[[1.25,71],[1.62,74]],[],[[1,76],[1.375,79],[1.75,76]],[[1.25,72]],[[.88,71],[1.25,68],[1.625,71]]][bar];
 for(const [position,note] of riff){
   const f=hz(note);
   add(bar*2+position,.18,t=>.082*sine(f*t+.23*sine(f*t*2))*Math.exp(-t*11));
 }
}
const wave=Buffer.alloc(44+samples.length*2);
wave.write("RIFF",0);wave.writeUInt32LE(wave.length-8,4);wave.write("WAVEfmt ",8);
wave.writeUInt32LE(16,16);wave.writeUInt16LE(1,20);wave.writeUInt16LE(1,22);
wave.writeUInt32LE(rate,24);wave.writeUInt32LE(rate*2,28);wave.writeUInt16LE(2,32);wave.writeUInt16LE(16,34);
wave.write("data",36);wave.writeUInt32LE(samples.length*2,40);
for(let i=0;i<samples.length;i++) wave.writeInt16LE(Math.round(Math.tanh(samples[i]*.95)*32767),44+i*2);
writeFileSync(process.argv[2] ?? "man-cave-disco.wav",wave);
