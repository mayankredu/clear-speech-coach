// Web Worker: speaks a sentence in the voice of a short clip. ZipVoice-Distill (4-bit) makes the sound picture, Vocos turns it into sound.
// In: {id, op, ...}. Out: {id, ...result}, or {progress} while the files download. Same message shape as engine.js.
importScripts('files.js');
const SR = 24000, N = 1024, H = 256, M = 100, SCALE = .1, RMS = .1;
let enc, dec, voc, TOK, phon, ref;

// ---- sound to picture and back
const WIN = Float32Array.from({ length: N }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / N)), COS = new Float64Array(N / 2), SIN = new Float64Array(N / 2);
for (let i = 0; i < N / 2; i++) { COS[i] = Math.cos(2 * Math.PI * i / N); SIN[i] = Math.sin(2 * Math.PI * i / N); }
function fft(re, im) {
  for (let i = 1, j = 0; i < N; i++) { let b = N >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let n = 2; n <= N; n <<= 1) for (let i = 0, s = N / n; i < N; i += n) for (let k = 0; k < n / 2; k++) { const c = COS[k * s], d = -SIN[k * s], a = i + k, b = a + n / 2, x = re[b] * c - im[b] * d, y = re[b] * d + im[b] * c; re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y; }
}
const BANK = (() => { const top = 2595 * Math.log10(1 + SR / 2 / 700), p = Array.from({ length: M + 2 }, (_, i) => 700 * (10 ** (top * i / (M + 1) / 2595) - 1));
  return Array.from({ length: M }, (_, m) => { const o = []; for (let k = 0; k <= N / 2; k++) { const f = k * SR / N, v = Math.min((f - p[m]) / (p[m + 1] - p[m]), (p[m + 2] - f) / (p[m + 2] - p[m + 1])); if (v > 0) o.push([k, v]); } return o; }); })();
function mel(y, n) { // n frames x 100, log
  const out = new Float32Array(n * M), re = new Float64Array(N), im = new Float64Array(N), L = y.length;
  for (let t = 0; t < n; t++) { im.fill(0); for (let i = 0; i < N; i++) { let j = Math.abs(t * H + i - N / 2); if (j >= L) j = 2 * L - 2 - j; re[i] = y[j] * WIN[i]; } fft(re, im); BANK.forEach((b, m) => { let s = 0; for (const [k, v] of b) s += v * Math.hypot(re[k], im[k]); out[t * M + m] = Math.log(Math.max(s, 1e-7)); }); }
  return out;
}
function sound(mag, c, s, n) { // spectra (513 x n) to samples
  const y = new Float32Array(n * H + N), w = new Float32Array(n * H + N), re = new Float64Array(N), im = new Float64Array(N);
  for (let t = 0; t < n; t++) {
    for (let k = 0; k <= N / 2; k++) { const i = k * n + t; re[k] = mag[i] * c[i]; im[k] = -mag[i] * s[i]; if (k && k < N / 2) { re[N - k] = re[k]; im[N - k] = -im[k]; } }
    fft(re, im); for (let i = 0; i < N; i++) { y[t * H + i] += re[i] / N * WIN[i]; w[t * H + i] += WIN[i] ** 2; }
  }
  for (let i = 0; i < y.length; i++) y[i] /= Math.max(w[i], 1e-3);
  return y.slice(N / 2, N / 2 + (n - 1) * H);
}

// ---- text to sounds of speech. espeak drops the punctuation, and the model uses it for rhythm, so it is put back.
async function tokens(text) {
  text = text.replace(/[‘’]/g, "'").replace(/\b(\d{1,2})\.(\d\d)(?=\s*[ap]\.?m)/gi, '$1:$2').replace(/[“”"()*_]/g, '').replace(/\s*[–—]\s*/g, ', ').replace(/\s+/g, ' ').trim(); if (!/[.?!…]$/.test(text)) text = text.replace(/[,;:]+$/, '') + '.';
  let out = ''; for (const p of text.split(/([,.;:!?…]+(?=\s|$))/)) out += /^[,.;:!?…]/.test(p) ? p[0] + ' ' : p.trim() ? (await phon(p.trim(), 'en-us')).join(' ') : '';
  return [...out.trim()].map(c => TOK[c]).filter(t => t !== undefined);
}
const T = (type, data, dims) => new ort.Tensor(type, data, dims), one = v => T('float32', Float32Array.of(v), []), ids = a => T('int64', BigInt64Array.from(a, BigInt), [1, a.length]);
function gauss(n, seed) { let a = seed * 2654435761 >>> 0; const u = () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; return Float32Array.from({ length: n }, () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u())); }

const ops = {
  async load({ home, files, version }) {
    const at = p => new URL(p, home).href, get = async k => file(home, files[k], false, `voice-${k}-${version}`);
    importScripts(at(files.ort + 'ort.wasm.min.js')); 
    ort.env.wasm.wasmPaths = at(files.ort); ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
    const box = { exports: {} }; Function('module', 'exports', await (await fetch(at(files.say))).text())(box, box.exports); phon = box.exports.phonemize;
    TOK = await (await fetch(at(files.tokens))).json();
    const open = async k => ort.InferenceSession.create(await get(k), { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
    enc = await open('encoder'); voc = await open('vocoder'); dec = await open('decoder');
    return { threads: ort.env.wasm.numThreads };
  },
  // The clip to copy: 24 kHz, trimmed, with the words said in it.
  async clip({ pcm, text }) {
    let e = 0; for (const v of pcm) e += v * v; const g = RMS / Math.sqrt(e / pcm.length), y = new Float32Array(pcm.length + SR / 5); for (let i = 0; i < pcm.length; i++) y[i] = pcm[i] * g;
    const n = Math.floor(y.length / H); ref = { n, mel: mel(y, n).map(v => v * SCALE), ids: await tokens(text) }; return { frames: n };
  },
  async say({ text, steps = 4, speed = 1, seed = 1 }) {
    const t0 = performance.now(), { text_condition: c } = await enc.run({ tokens: ids(await tokens(text)), prompt_tokens: ids(ref.ids), prompt_features_len: T('int64', BigInt64Array.of(BigInt(ref.n)), []), speed: one(speed) }), n = c.dims[1];
    const x = gauss(n * M, seed), cond = new Float32Array(n * M); cond.set(ref.mel); const at = i => { const t = i / steps; return .5 * t / (1 - .5 * t); };
    for (let i = 0; i < steps; i++) { const { v } = await dec.run({ t: one(at(i)), x: T('float32', x, [1, n, M]), text_condition: c, speech_condition: T('float32', cond, [1, n, M]), guidance_scale: one(3) }), d = at(i + 1) - at(i), s = v.data; for (let j = 0; j < x.length; j++) x[j] += s[j] * d; }
    const k = n - ref.n, m = new Float32Array(k * M); for (let t = 0; t < k; t++) for (let j = 0; j < M; j++) m[j * k + t] = x[(t + ref.n) * M + j] / SCALE;
    const o = await voc.run({ mels: T('float32', m, [1, M, k]) }), pcm = sound(o.mag.data, o.x.data, o.y.data, k); let top = 0; for (const v of pcm) top = Math.max(top, Math.abs(v)); if (top > .97) for (let i = 0; i < pcm.length; i++) pcm[i] *= .97 / top;
    return { pcm, ms: performance.now() - t0 };
  },
};
let line = Promise.resolve(); // one job at a time
onmessage = ({ data }) => { line = line.then(async () => { try { postMessage({ id: data.id, ...await ops[data.op](data) }); } catch (e) { postMessage({ id: data.id, error: String(e?.message || e) }); } }); };
