// Web Worker: runs TinyASR (Rust, compiled to WebAssembly) and hands back what the coach needs from inside it.
// In: {id, op, ...}. Out: {id, ...result}, or {progress} while the model downloads.
importScripts('ear.js');
let x, M, ear, base;
const mem = () => new Uint8Array(x.memory.buffer);
const put = b => { const p = x.tinyasr_alloc(b.length || 1); mem().set(b, p); return p; };
const str = s => new TextEncoder().encode(s);

// The files stay in this browser after the first download.
const idb = new Promise(ok => { try { const r = indexedDB.open('speakup-files', 1); r.onupgradeneeded = () => r.result.createObjectStore('f'); r.onsuccess = () => ok(r.result); r.onerror = () => ok(null); } catch { ok(null); } });
const ask = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
async function file(base, parts, b64, key) {
  const db = await idb;
  try { const had = db && await ask(db.transaction('f').objectStore('f').get(key)); if (had) return had; } catch {}
  const out = [];
  for (const p of parts) {
    const r = await fetch(new URL(p, base));
    if (!r.ok) throw Error(`${p}: ${r.status}`);
    const rd = r.body.getReader(), c = [];
    for (;;) { const { done, value } = await rd.read(); if (done) break; c.push(value); postMessage({ progress: value.length }); }
    let n = 0; const t = new Uint8Array(c.reduce((a, v) => a + v.length, 0)); for (const v of c) { t.set(v, n); n += v.length; }
    out.push(b64 ? unbase(t) : t);
  }
  const all = new Uint8Array(out.reduce((a, v) => a + v.length, 0)); let n = 0; for (const v of out) { all.set(v, n); n += v.length; }
  try { if (db) await ask(db.transaction('f', 'readwrite').objectStore('f').put(all, key)); } catch {}
  return all;
}
function unbase(t) {
  let e = t.length; while (e && t[e - 1] <= 32) e--; t = t.subarray(0, e);
  const D = new TextDecoder(), o = new Uint8Array(e / 4 * 3 - (t[e - 1] === 61) - (t[e - 2] === 61)); let p = 0;
  for (let i = 0; i < e; i += 1 << 18) { const b = atob(D.decode(t.subarray(i, i + (1 << 18)))); for (let j = 0; j < b.length; j++) o[p++] = b.charCodeAt(j); }
  return o;
}
const gunzip = async b => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());

const ops = {
  async load({ home, files, base64, version }) {
    const wasm = await file(home, files.engine, base64, 'engine-' + version);
    x = (await WebAssembly.instantiate(wasm, { env: { now: () => performance.now() / 1000 } })).instance.exports;
    base = ear = Ear.open(await file(home, files.ear, base64, 'ear-' + version));
    const raw = await gunzip(await file(home, files.model, base64, 'model-en-es-it-pt-1'));
    const p = put(raw); M = x.coach_load(p, raw.length); x.tinyasr_dealloc(p, raw.length);
    if (!M) throw Error('The model file is damaged.');
    return {};
  },
  // pcm: 16 kHz mono. xray: also what each stage of the network did.
  hear({ pcm, words = '', xray = false }) {
    const p = put(new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength)), w = str(words), wp = put(w), len = x.tinyasr_alloc(4);
    const h = x.coach_hear(M, p, pcm.length, 0, 4, xray ? 1 : 0, wp, w.length);
    const get = (what, json) => { const a = x.coach_get(h, what, len), n = new Uint32Array(x.memory.buffer, len, 1)[0]; return json ? JSON.parse(new TextDecoder().decode(mem().slice(a, a + n))) : new Float32Array(x.memory.buffer.slice(a, a + n * 4)); };
    const r = get(0, true);
    r.F = Ear.features(ear, get(2)); r.um = Ear.predict(ear, r.F); r.ums = Ear.events(ear, r.um);
    if (xray) { r.mel = get(1); r.stacks = [0, 1, 2, 3, 4, 5].map(k => get(10 + k)); }
    x.coach_drop(h); x.tinyasr_dealloc(p, pcm.byteLength); x.tinyasr_dealloc(wp, w.length || 1); x.tinyasr_dealloc(len, 4);
    return r;
  },
  // How likely each text is, given the sound: log-probabilities.
  score({ pcm, texts }) {
    const p = put(new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength));
    const h = x.coach_hear(M, p, pcm.length, 0, 1, 0, 0, 0);
    const out = texts.map(t => { const b = str(t), q = put(b), l = x.coach_score(M, h, q, b.length, 0); x.tinyasr_dealloc(q, b.length); return l; });
    x.coach_drop(h); x.tinyasr_dealloc(p, pcm.byteLength);
    return { logp: out };
  },
  // strict: how sure it must be before it calls something an um. examples: [{q: Int8Array (frames x 1024, value x 25), y}]
  tune({ strict, examples }) {
    base.hi = strict; base.lo = Math.min(.2, strict * .6);
    const { ear: e, ...r } = Ear.trial(base, examples.map(x => ({ F: Float32Array.from(x.q, v => v / 25), y: x.y })));
    ear = e; return r;
  },
};
onmessage = async ({ data }) => { try { postMessage({ id: data.id, ...await ops[data.op](data) }); } catch (e) { postMessage({ id: data.id, error: String(e?.message || e) }); } };
