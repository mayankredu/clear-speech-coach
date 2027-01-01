// Pauses, pace and pitch, measured from the sound itself, and the words lined up with them.
async function decode(blob, rate = 16000) { const c = new (window.AudioContext || webkitAudioContext)(); const b = await c.decodeAudioData(await blob.arrayBuffer()); c.close();
  const o = new OfflineAudioContext(1, Math.ceil(b.duration * rate), rate), s = o.createBufferSource(); s.buffer = b; s.connect(o.destination); s.start(); return (await o.startRendering()).getChannelData(0); }
// The share of a stretch that carries a voice's pitch.
function voiced(a,s,e){let n=0,v=0;for(let i=s;i<e;i++){const p=i*160;if(p+870>a.length)break;n++;let e0=0,best=0;for(let j=0;j<640;j+=2)e0+=a[p+j]**2;for(let L=40;L<230;L++){let c=0,k=0;for(let j=0;j<640;j+=2){c+=a[p+j]*a[p+j+L];k+=a[p+j+L]**2}best=Math.max(best,c/(Math.sqrt(e0*k)||1))}if(best>.7)v++}return n?v/n:0}
// The method of the Speaking recorder: 10 ms steps, times in steps.
function measure(a){const H=160,N=Math.floor(a.length/H)-2,db=new Float32Array(Math.max(N,0));
 for(let i=0;i<N;i++){let s=0;for(let j=i*H;j<i*H+320;j++)s+=a[j]*a[j];db[i]=10*Math.log10(s/320+1e-10)}
 const q=Float32Array.from(db).sort(),lo=Math.max(q[Math.floor(N*.05)],-75),hi=q[Math.floor(N*.95)];if(!N||hi<-55||hi-lo<8)return null;
 const th=Math.max(lo+(hi-lo)*.35,hi-32),runs=[];let st=0;for(let i=1;i<=N;i++)if(i===N||(db[i]>th)!==(db[st]>th)){runs.push([db[st]>th,st,i]);st=i}
 const loud=[];for(const[v,s,e]of runs)if(v&&e-s>=6){const l=loud.at(-1);l&&s-l[1]<25?l[1]=e:loud.push([s,e])}
 // The tap on Stop, or the phone being picked up, is a quiet burst with no voice in it: speech starts and ends inside those.
 const tap=([s,e])=>{let top=-99;for(let i=s;i<e;i++)top=Math.max(top,db[i]);return(top<hi-5||e-s<25)&&voiced(a,s,e)<.1};while(loud.length>1&&tap(loud[0]))loud.shift();while(loud.length>1&&tap(loud.at(-1)))loud.pop();
 if(!loud.length)return null;const A=loud[0][0],Z=loud.at(-1)[1],gaps=[];for(let i=1;i<loud.length;i++)gaps.push([loud[i-1][1],loud[i][0],(loud[i][0]-loud[i-1][1])/100]);
 const f=[];for(let i=A;i<Z;i+=3){if(db[i]<th+4)continue;const p=i*H,n=640;if(p+n+230>a.length)break;let e0=0;for(let j=0;j<n;j++)e0+=a[p+j]**2;let best=0,bl=0;const cs=[];for(let L=40;L<=229;L++){let c=0,e=0;for(let j=0;j<n;j+=2){c+=a[p+j]*a[p+j+L];e+=a[p+j+L]**2}c=2*c/(Math.sqrt(e0*e*2)||1);c/=Math.SQRT2;cs[L]=c;if(c>best){best=c;bl=L}}
  if(best<.6)continue;for(let L=41;L<bl;L++)if(cs[L]>best*.9&&cs[L]>=cs[L-1]&&cs[L]>=(cs[L+1]??0)){bl=L;break}f.push(12*Math.log2(16000/bl/100))}
 f.sort((x,y)=>x-y);const k=f.slice(Math.floor(f.length*.05),Math.ceil(f.length*.95)),mu=k.reduce((s,x)=>s+x,0)/(k.length||1),sd=Math.sqrt(k.reduce((s,x)=>s+(x-mu)**2,0)/(k.length||1));
 return{A,Z,gaps,seconds:(Z-A)/100,longest:Math.max(0,...gaps.map(g=>g[2])),pitch:k.length>30?sd:null}}
// Parts of 14 s at most, cut in pauses.
function parts(m,A=m.A,Z=m.Z){const inner=m.gaps.filter(g=>g[0]>A&&g[1]<Z);if(Z-A<=1400)return[[A,Z]];const g=inner.filter(g=>g[0]-A>300&&g[0]-A<1400).sort((x,y)=>y[2]-x[2])[0];return g?[[A,g[0]],...parts(m,g[1],Z)]:[[A,A+1400],...parts(m,A+1400,Z)]}

// Tokens [frame, piece, log-probability] -> words with times and how sure the model was. t0: seconds where frame 0 is.
function toWords(tokens, t0) {
  const out = [];
  for (const [f, piece, lp] of tokens) {
    const t = t0 + f * .04, s = piece.replace('▁', '');
    if (piece.startsWith('▁') || !out.length) out.push({ w: s, t, te: t, lp: [] }); else { const l = out.at(-1); l.w += s; if (/[\p{L}\p{N}]/u.test(s)) l.te = t; }
    if (/[\p{L}\p{N}]/u.test(s)) out.at(-1).lp.push(lp);
  }
  return out.filter(w => w.w).map(({ lp, ...w }) => ({ ...w, t: +w.t.toFixed(2), te: +w.te.toFixed(2), p: lp.length ? +Math.exp(Math.min(...lp)).toFixed(2) : 1 }));
}
const FILLER = /^(u+m+|u+h+m*|e+r+m*|h+m+|m{2,})[,.?!…]*$/i;
const PHRASES = /\b(you know|i mean|sort of|kind of|basically|actually|literally)\b|(?<=[,.] )like(?=,)/gi;
const bare = w => w.toLowerCase().replace(/[^\p{L}\p{N}']/gu, '');
// A stretch of 1 to 4 words said again at once: "I have a, I have a".
function repeats(ws) {
  const b = ws.map(w => bare(w.w)), out = [];
  for (let i = 0; i < b.length; i++) for (let n = 4; n; n--) if (b[i] && i + 2 * n <= b.length && b.slice(i, i + n).every((w, k) => w && w === b[i + n + k])) { if (n > 1 || !/^(very|so|really|that|had|no|yes|bye|long|many)$/.test(b[i])) { out.push(ws.slice(i, i + 2 * n).map(w => w.w).join(' ')); i += 2 * n - 1; } break; }
  return out;
}
// Pauses of half a second or more: after a comma or full stop they help; inside a phrase they sound like searching.
function pauses(m, ws) {
  return m.gaps.filter(g => g[2] >= .5).map(([a, z, s]) => { const mid = (a + z) / 200, before = ws.filter(w => w.te < mid + .1).at(-1); return { at: a / 100, s: +s.toFixed(1), inside: !!before && !/[,.?!…:;]$/.test(before.w) && !!ws.find(w => w.t > mid) }; });
}
if (typeof module !== 'undefined') module.exports = { measure, parts, toWords, repeats, pauses, FILLER, PHRASES };
