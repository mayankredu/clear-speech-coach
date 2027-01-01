// Web Worker: runs TinyASR (Rust, compiled to WebAssembly) and hands back what the coach needs from inside it.
// In: {id, op, ...}. Out: {id, ...result}, or {progress} while the model downloads.
importScripts('files.js', 'ear.js');
let x, M, ear, base;
const mem = () => new Uint8Array(x.memory.buffer);
const put = b => { const p = x.tinyasr_alloc(b.length || 1); mem().set(b, p); return p; };
const str = s => new TextEncoder().encode(s);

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
