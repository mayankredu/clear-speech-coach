// The um ear: a small network on top of TinyASR's encoder. The recognizer leaves ums out of its text, but its encoder
// still hears them. Input: 512 numbers for every 40 ms, and their average over 200 ms. Output: P(this is an um).
// `trial` retrains a copy on most of your corrections, mixed with sounds it already knows. The copy takes over only if it
// beats the original on the corrections it hasn't seen, with no more false alarms on known sounds. In tests with computer
// voices, retraining rarely helped, so it has to prove itself on yours.
const Ear = (() => {
  const D = 512, sig = z => 1 / (1 + Math.exp(-z));
  // ear.bin: 8 numbers (hidden, threshold high, low, shortest, replay frames, check frames), then the weights and the known sounds.
  function open(bytes) {
    const b = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), H = new Float32Array(b, 0, 8), h = H[0]; let o = 32;
    const f = n => { const v = new Float32Array(b, o, n); o += n * 4; return v; };
    const ear = { h, hi: H[1], lo: H[2], min: H[3], mu: f(D), sd: f(D), W: f(D * 2 * h), b: f(h), V: f(h), c: f(1) };
    const nr = H[4], nc = H[5], n = nr + nc; ear.kx = new Int8Array(b, o, n * D * 2); o += n * D * 2; ear.ky = new Uint8Array(b, o, n); ear.nr = nr; ear.nc = nc;
    return ear;
  }
  // Encoder frames -> what the network reads.
  function features(ear, enc) {
    const t = enc.length / D, F = new Float32Array(t * D * 2);
    for (let i = 0; i < t; i++) for (let k = 0; k < D; k++) F[i * 2 * D + k] = (enc[i * D + k] - ear.mu[k]) / ear.sd[k];
    for (let i = 0; i < t; i++) { const a = Math.max(0, i - 2), z = Math.min(t - 1, i + 2);
      for (let j = a; j <= z; j++) for (let k = 0; k < D; k++) F[i * 2 * D + D + k] += F[j * 2 * D + k] / (z - a + 1); }
    return F;
  }
  function run(ear, F, i, hid, scale = 1) {
    let z = ear.c[0]; const h = ear.h, at = i * 2 * D;
    for (let u = 0; u < h; u++) { let s = ear.b[u]; const w = u * 2 * D; for (let k = 0; k < 2 * D; k++) s += ear.W[w + k] * F[at + k] * scale; hid[u] = s > 0 ? s : 0; z += hid[u] * ear.V[u]; }
    return z;
  }
  const predict = (ear, F) => { const t = F.length / D / 2, h = new Float32Array(ear.h), p = new Float32Array(t); for (let i = 0; i < t; i++) p[i] = sig(run(ear, F, i, h)); return p; };
  // Runs of frames that sound like an um.
  function events(ear, p) {
    const out = [];
    for (let i = 0; i < p.length; i++) if (p[i] > ear.lo) { let j = i, top = 0; while (j < p.length && p[j] > ear.lo) top = Math.max(top, p[j++]); if (top > ear.hi && j - i >= ear.min) out.push({ from: i, to: j, p: top }); i = j; }
    return out;
  }
  const S = 1 / 25; // the known sounds are stored as whole numbers: value x 25
  function check(ear) { // on known sounds it never trains on, many of them hard: ums caught, and other sounds mistaken for ums
    const h = new Float32Array(ear.h), yes = [0, 0], n = [0, 0], cut = Math.log(ear.hi / (1 - ear.hi));
    for (let i = ear.nr; i < ear.nr + ear.nc; i++) { const y = ear.ky[i]; n[y]++; if (run(ear, ear.kx, i, h, S) > cut) yes[y]++; }
    return { found: yes[1] / n[1], wrong: yes[0] / n[0] };
  }
  // examples: [{F: features (n x 1024), y: 1 um / 0 not}]. Returns {ear, before, after, kept: how far it moved, 0 to 1}.
  function learn(base, examples, { steps = 300, rate = 1e-3, seed = 1, share = .3, slack = .002 } = {}) {
    const e = { ...base, W: base.W.slice(), b: base.b.slice(), V: base.V.slice(), c: base.c.slice() }, mine = [];
    for (const x of examples) for (let i = 0; i < x.F.length / D / 2; i++) mine.push([x.F, i, x.y]);
    if (!mine.length) return { ear: base, before: check(base), after: check(base), kept: 0 };
    let r = seed; const rnd = n => (r = (r * 1103515245 + 12345) & 0x7fffffff) % n;
    const h = new Float32Array(e.h), P = [e.W, e.b, e.V, e.c], G = P.map(p => new Float32Array(p.length)), m = P.map(p => new Float32Array(p.length)), v = P.map(p => new Float32Array(p.length));
    for (let t = 1; t <= steps; t++) {
      G.forEach(g => g.fill(0));
      const one = (F, i, y, s, w) => { const g = (sig(run(e, F, i, h, s)) - y) * w; G[3][0] += g; for (let u = 0; u < e.h; u++) if (h[u] > 0) { G[2][u] += g * h[u]; const d = g * e.V[u]; G[1][u] += d; const o = u * 2 * D, a = i * 2 * D; for (let k = 0; k < 2 * D; k++) G[0][o + k] += d * F[a + k] * s; } };
      for (let q = 0; q < 8; q++) { const [F, i, y] = mine[rnd(mine.length)]; one(F, i, y, 1, share / 8); }
      for (let q = 0; q < 56; q++) { const i = rnd(e.nr); one(e.kx, i, e.ky[i], S, (1 - share) / 56); }
      const lr = rate * (1 - t / steps);
      P.forEach((p, a) => { const g = G[a], M = m[a], V = v[a], B = [base.W, base.b, base.V, base.c][a]; for (let k = 0; k < p.length; k++) { const gk = g[k] + 1e-3 * (p[k] - B[k]); M[k] = .9 * M[k] + .1 * gk; V[k] = .999 * V[k] + .001 * gk * gk; p[k] -= lr * (M[k] / (1 - .9 ** t)) / (Math.sqrt(V[k] / (1 - .999 ** t)) + 1e-8); } });
    }
    const before = check(base);
    for (const far of [1, .75, .5, .35, .2]) {
      const mix = (p, q) => p.map((v, k) => v + far * (q[k] - v)), t = { ...base, W: mix(base.W, e.W), b: mix(base.b, e.b), V: mix(base.V, e.V), c: mix(base.c, e.c) }, after = check(t);
      if (after.wrong <= before.wrong + slack) return { ear: t, before, after, kept: far };
    }
    return { ear: base, before, after: before, kept: 0 };
  }
  const right = (ear, x) => { const p = predict(ear, x.F); let top = 0; for (const v of p) top = Math.max(top, v); return (top > ear.hi) === !!x.y; };
  // Every fourth correction is kept back for the test. {ear, n, test, was, now, took: whether the copy took over}
  function trial(base, examples, need = 20) {
    const back = examples.filter((x, i) => i % 4 === 3), rest = examples.filter((x, i) => i % 4 !== 3), n = examples.length;
    if (n < need) return { ear: base, n, need, took: false };
    const r = learn(base, rest), was = back.filter(x => right(base, x)).length, now = back.filter(x => right(r.ear, x)).length, took = r.kept > 0 && now > was;
    return { ear: took ? r.ear : base, n, need, test: back.length, was, now, took };
  }
  return { D, open, features, predict, events, learn, trial, check };
})();
if (typeof module !== 'undefined') module.exports = Ear;
