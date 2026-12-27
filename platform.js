// Everything that touches the outside: storage on this device, saving files, and the AI service.
// To use another store or service, change this file only.
const platform = (() => {
  const wait = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const opened = wait(Object.assign(indexedDB.open('clear-speech-coach', 1), { onupgradeneeded(e) { e.target.result.createObjectStore('docs'); } }));
  opened.catch(() => {});
  const store = async mode => (await opened).transaction('docs', mode).objectStore('docs');
  const listeners = new Set();
  const sessions = async () => {
    const s = await store('readonly'), range = IDBKeyRange.bound('sessions/', 'sessions/\uffff');
    const [keys, values] = await Promise.all([wait(s.getAllKeys(range)), wait(s.getAll(range))]);
    return { docs: keys.map((k, i) => ({ id: k.slice(9), data: () => values[i] })).sort((a, b) => b.data().at.localeCompare(a.data().at)) };
  };
  const changed = async path => { if (path.startsWith('sessions/')) { const all = await sessions(); listeners.forEach(f => f(all)); } };
  const db = {
    doc: path => ({
      async get() { const v = await wait((await store('readonly')).get(path)); return { data: () => v }; },
      async set(v) { await wait((await store('readwrite')).put(v, path)); await changed(path); },
      async delete() { await wait((await store('readwrite')).delete(path)); await changed(path); },
    }),
    collection: () => ({ orderBy() { return this; }, limit() { return this; }, onSnapshot(next, error) { listeners.add(next); sessions().then(next, error); } }),
  };

  const downloads = { async save({ filename, data }) { const a = document.createElement('a'); a.href = URL.createObjectURL(data); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); } };

  // The key stays in this browser: for this visit only, unless the person ticks "Remember".
  const read = (box, k) => { try { return box.getItem(k); } catch { return null; } };
  const settings = { api: 'anthropic', url: '', model: 'claude-sonnet-5-6', key: '', ...JSON.parse(read(localStorage, 'settings') || '{}') };
  settings.key = read(sessionStorage, 'key') || read(localStorage, 'key') || '';
  function saveSettings(next, keep) {
    Object.assign(settings, next);
    const { key, ...rest } = settings;
    try { localStorage.setItem('settings', JSON.stringify(rest)); localStorage.removeItem('key'); sessionStorage.setItem('key', key); if (keep) localStorage.setItem('key', key); } catch {}
  }
  function forgetKey() { settings.key = ''; try { localStorage.removeItem('key'); sessionStorage.removeItem('key'); } catch {} }

  const self = { settings, saveSettings, forgetKey, lastPrompt: '' };
  const sample = {
    async json(prompt) {
      self.lastPrompt = prompt;
      const { api, url, model, key } = settings, claude = api === 'anthropic';
      if (claude ? !key : !url || !model) throw { code: 'no_key' };
      const messages = [{ role: 'user', content: prompt }];
      const r = await fetch(claude ? 'https://api.anthropic.com/v1/messages' : url.replace(/\/+$/, '') + '/chat/completions', {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(claude ? { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' } : key ? { authorization: 'Bearer ' + key } : {}) },
        body: JSON.stringify(claude ? { model, max_tokens: 4000, messages } : { model, messages }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw { code: 'service', message: j.error?.message || 'The AI service answered ' + r.status + '.' };
      const text = claude ? j.content.filter(c => c.type === 'text').map(c => c.text).join('') : j.choices[0].message.content;
      return JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
    },
  };
  self.use = async name => ({ db, sample, downloads })[name] ?? null;
  return self;
})();
