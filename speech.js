// The speech model runs in this page. The sound is never uploaded to be transcribed.
let model=null,got=0;const MODEL_BYTES=39427000;
async function bytes(url){const r=await fetch(url);if(!r.ok)throw Error('model '+r.status);const rd=r.body.getReader(),c=[];let n=0;for(;;){const{done,value}=await rd.read();if(done)break;c.push(value);n+=value.length;got+=value.length}const o=new Uint8Array(n);let p=0;for(const x of c){o.set(x,p);p+=x.length}return o}
const load=()=>model??=(async()=>{const[w,e,d,v]=await Promise.all([bytes('model/ort-wasm-simd-threaded.wasm'),bytes('model/encoder.onnx'),bytes('model/decoder.onnx'),fetch('model/vocab.json').then(r=>r.json())]);
 ort.env.wasm.numThreads=1;ort.env.wasm.wasmBinary=w.buffer;ort.env.wasm.wasmPaths={mjs:new URL('model/ort-wasm-simd-threaded.mjs',document.baseURI).href};
 const o={executionProviders:['wasm']};return{e:await ort.InferenceSession.create(e,o),d:await ort.InferenceSession.create(d,o),v}})().catch(x=>{model=null;throw x});
async function hear(m,a){
 const h=(await m.e.run({input_values:new ort.Tensor('float32',a,[1,a.length])}));const hs=h[m.e.outputNames[0]],names=m.d.inputNames.filter(n=>n.startsWith('past')),past={};
 for(const n of names)past[n]=new ort.Tensor('float32',new Float32Array(0),[0,8,1,36]);
 const ids=[];let last=1;const max=Math.ceil(a.length/16000*6.5)+4;
 for(let i=0;i<max;i++){const r=await m.d.run({input_ids:new ort.Tensor('int64',BigInt64Array.from([BigInt(last)]),[1,1]),encoder_hidden_states:hs,use_cache_branch:new ort.Tensor('bool',Uint8Array.from([i>0?1:0]),[1]),...past});
  const l=r[m.d.outputNames[0]].data,V=l.length;let b=0;for(let k=1;k<V;k++)if(l[k]>l[b])b=k;if(b===2)break;ids.push(b);last=b;
  names.forEach((n,k)=>{if(i===0||n.includes('decoder'))past[n]=r[m.d.outputNames[k+1]]})}
 const out=[],enc=new TextEncoder();for(const i of ids){const t=m.v[i]||'',x=/^<0x([0-9A-F]{2})>$/.exec(t);x?out.push(parseInt(x[1],16)):out.push(...enc.encode(t.replaceAll('▁',' ')))}
 return new TextDecoder().decode(Uint8Array.from(out)).trim()}


// Pauses, pace and pitch, measured from the sound itself.
async function decode(blob){const c=new(window.AudioContext||webkitAudioContext)();const b=await c.decodeAudioData(await blob.arrayBuffer());c.close();
 const o=new OfflineAudioContext(1,Math.ceil(b.duration*16000),16000),s=o.createBufferSource();s.buffer=b;s.connect(o.destination);s.start();return(await o.startRendering()).getChannelData(0)}
function measure(a){const H=160,N=Math.floor(a.length/H)-2,db=new Float32Array(Math.max(N,0));
 for(let i=0;i<N;i++){let s=0;for(let j=i*H;j<i*H+320;j++)s+=a[j]*a[j];db[i]=10*Math.log10(s/320+1e-10)}
 const q=Float32Array.from(db).sort(),lo=Math.max(q[Math.floor(N*.05)],-75),hi=q[Math.floor(N*.95)];if(!N||hi<-55||hi-lo<8)return null;
 const th=Math.max(lo+(hi-lo)*.35,hi-32),runs=[];let st=0;for(let i=1;i<=N;i++)if(i===N||(db[i]>th)!==(db[st]>th)){runs.push([db[st]>th,st,i]);st=i}
 const loud=runs.filter(r=>r[0]&&r[2]-r[1]>=6);if(!loud.length)return null;const A=loud[0][1],Z=loud.at(-1)[2],gaps=[];for(let i=1;i<loud.length;i++){const g=(loud[i][1]-loud[i-1][2])/100;if(g>=.25)gaps.push([loud[i-1][2],loud[i][1],g])}
 const f=[];for(let i=A;i<Z;i+=3){if(db[i]<th+4)continue;const p=i*H,n=640;if(p+n+230>a.length)break;let e0=0;for(let j=0;j<n;j++)e0+=a[p+j]**2;let best=0,bl=0;const cs=[];for(let L=40;L<=229;L++){let c=0,e=0;for(let j=0;j<n;j+=2){c+=a[p+j]*a[p+j+L];e+=a[p+j+L]**2}c=2*c/(Math.sqrt(e0*e*2)||1);c/=Math.SQRT2;cs[L]=c;if(c>best){best=c;bl=L}}
  if(best<.6)continue;for(let L=41;L<bl;L++)if(cs[L]>best*.9&&cs[L]>=cs[L-1]&&cs[L]>=(cs[L+1]??0)){bl=L;break}f.push(12*Math.log2(16000/bl/100))}
 f.sort((x,y)=>x-y);const k=f.slice(Math.floor(f.length*.05),Math.ceil(f.length*.95)),mu=k.reduce((s,x)=>s+x,0)/(k.length||1),sd=Math.sqrt(k.reduce((s,x)=>s+(x-mu)**2,0)/(k.length||1));
 return{A,Z,gaps,seconds:(Z-A)/100,pauses:gaps.filter(g=>g[2]>=.5).length,longest:Math.max(0,...gaps.map(g=>g[2])),pitch:k.length>30?sd:null}}
// Parts of 14 s at most, cut in pauses and trimmed: the model gives up on a part that opens with silence.
function parts(m,A=m.A,Z=m.Z){const inner=m.gaps.filter(g=>g[0]>A&&g[1]<Z);if(Z-A<=1400)return[[A,Z]];const g=inner.filter(g=>g[0]-A>300&&g[0]-A<1400).sort((x,y)=>y[2]-x[2])[0];return g?[[A,g[0]],...parts(m,g[1],Z)]:[[A,A+1400],...parts(m,A+1400,Z)]}
async function words(md,a,m,A,Z){const t=await hear(md,a.slice(Math.max(0,A-15)*160,Math.min(a.length,(Z+20)*160))),gaps=m.gaps.filter(g=>g[0]>A+50&&g[1]<Z-50),voiced=(Z-A)/100-gaps.reduce((s,g)=>s+g[2],0);
 if(voiced<2||t.split(/\s+/).length>=voiced||!gaps.length)return t;const g=gaps.sort((x,y)=>y[2]-x[2])[0],two=await words(md,a,m,A,g[0])+' '+await words(md,a,m,g[1],Z);return two.length>t.length?two:t}
const UM=/\b(u+m+|u+h+m*|e+r+m*|h+m+|m{2,})\b/gi,OTHER=/\b(you know|i mean|sort of|kind of|basically|actually|literally)\b|(?<=[,.] )like(?=,)/gi;
if(typeof module!=="undefined")module.exports={measure,parts,UM,OTHER};
