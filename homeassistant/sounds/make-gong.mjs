// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
// Erzeugt den Durchsage-Gong (23.11.): 2 s Stille, dann zwei Sinus-Schläge (E5 → C5) mit Obertönen, abklingend.
// Selbst erzeugt = keine Rechte-Fragen. Aufruf: node make-gong.mjs gong.wav && afconvert -f m4af -d aac gong.wav gong.m4a
import fs from 'fs';
const R=22050;
function tone(freqs,dur){const a=new Int16Array(Math.round(R*dur));for(let i=0;i<a.length;i++){const t=i/R,env=Math.exp(-t*2.6)*Math.min(1,t*200);let s=0;for(const[f,g]of freqs)s+=g*Math.sin(2*Math.PI*f*t);a[i]=s*env*9000;}return a}
const sil=s=>new Int16Array(Math.round(R*s));
const seq=[sil(2),tone([[659,1],[1318,.25],[1977,.1]],0.9),tone([[523,1],[1046,.25],[1569,.1]],1.5),sil(.3)];
const len=seq.reduce((a,x)=>a+x.length,0),pcm=new Int16Array(len);let k=0;for(const x of seq){pcm.set(x,k);k+=x.length;}
const h=Buffer.alloc(44);h.write('RIFF',0);h.writeUInt32LE(36+len*2,4);h.write('WAVEfmt ',8);h.writeUInt32LE(16,16);h.writeUInt16LE(1,20);h.writeUInt16LE(1,22);h.writeUInt32LE(R,24);h.writeUInt32LE(R*2,28);h.writeUInt16LE(2,32);h.writeUInt16LE(16,34);h.write('data',36);h.writeUInt32LE(len*2,40);
fs.writeFileSync(process.argv[2],Buffer.concat([h,Buffer.from(pcm.buffer)]));
