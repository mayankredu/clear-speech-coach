// For the workers: big files, downloaded once and kept in this browser.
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
