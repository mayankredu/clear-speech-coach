// Where results live. On claude.ai: the page's own database. Anywhere else: IndexedDB on this device.
// People who share a device each have a profile. The first one keeps its data at the top level; others are under p/<id>/.
const profiles = (() => {
  const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
  const on = !window.claude?.use, list = on ? read('profiles', [{ id: '', name: 'Me' }]) : [{ id: '', name: 'Me' }], me = on ? read('profile', '') : '', now = list.find(p => p.id === me) || list[0];
  return { on, list, now, prefix: id => id ? `p/${id}/` : '', save() { write('profiles', list); }, use(id) { write('profile', id); location.reload(); }, add(name) { const p = { id: Date.now().toString(36), name }; list.push(p); write('profiles', list); return p; } };
})();
const store = (() => {
  const wait = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const cloud = window.claude?.use ? window.claude.use('db').catch(() => null) : Promise.resolve(null);
  let local; const open = () => local ??= wait(Object.assign(indexedDB.open('speakup', 1), { onupgradeneeded(e) { e.target.result.createObjectStore('docs'); } }));
  const mine = profiles.prefix(profiles.now.id);
  const box = async m => (await open()).transaction('docs', m).objectStore('docs');
  return {
    async set(path, v) { const db = await cloud; return db ? db.doc(path).set(v) : wait((await box('readwrite')).put(v, mine + path)); },
    async get(path) { const db = await cloud; return db ? (await db.doc(path).get()).data() : wait((await box('readonly')).get(mine + path)); },
    async drop(path) { const db = await cloud; return db ? db.doc(path).delete() : wait((await box('readwrite')).delete(mine + path)); },
    async all(col) { const db = await cloud; if (db) return (await db.collection(col).get()).docs.map(d => ({ ...d.data(), id: d.id }));
      const s = await box('readonly'), r = IDBKeyRange.bound(mine + col + '/', mine + col + '/\uffff'), [k, v] = await Promise.all([wait(s.getAllKeys(r)), wait(s.getAll(r))]); return v.map((x, i) => ({ ...x, id: k[i].slice(mine.length + col.length + 1) })); },
    // Everything one profile has on this device. The first profile's data has no prefix, so it is cleared by kind.
    async clear(id) { const s = await box('readwrite'), at = profiles.prefix(id); await Promise.all((at ? [''] : ['sessions/', 'audio/', 'ear/', 'settings/', 'voice/']).map(k => wait(s.delete(IDBKeyRange.bound(at + k, at + k + '\uffff'))))); },
  };
})();
