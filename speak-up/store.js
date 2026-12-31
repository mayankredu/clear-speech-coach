// Where results live. On claude.ai: the page's own database. Anywhere else: IndexedDB on this device.
const store = (() => {
  const wait = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const cloud = window.claude?.use ? window.claude.use('db').catch(() => null) : Promise.resolve(null);
  let local; const open = () => local ??= wait(Object.assign(indexedDB.open('speakup', 1), { onupgradeneeded(e) { e.target.result.createObjectStore('docs'); } }));
  const box = async m => (await open()).transaction('docs', m).objectStore('docs');
  return {
    async set(path, v) { const db = await cloud; return db ? db.doc(path).set(v) : wait((await box('readwrite')).put(v, path)); },
    async get(path) { const db = await cloud; return db ? (await db.doc(path).get()).data() : wait((await box('readonly')).get(path)); },
    async drop(path) { const db = await cloud; return db ? db.doc(path).delete() : wait((await box('readwrite')).delete(path)); },
    async all(col) { const db = await cloud; if (db) return (await db.collection(col).get()).docs.map(d => ({ ...d.data(), id: d.id }));
      const s = await box('readonly'), r = IDBKeyRange.bound(col + '/', col + '/\uffff'), [k, v] = await Promise.all([wait(s.getAllKeys(r)), wait(s.getAll(r))]); return v.map((x, i) => ({ ...x, id: k[i].slice(col.length + 1) })); },
  };
})();
