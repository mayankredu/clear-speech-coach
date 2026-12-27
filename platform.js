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

  // Which AI writes the feedback. Each service has its own key, so a key never goes to another service.
  const OPENROUTER = 'https://openrouter.ai';
  const SERVICES = {
    openrouter: { url: OPENROUTER + '/api/v1', model: 'openai/gpt-chat-latest' },
    openai: { url: 'https://api.openai.com/v1', model: 'chat-latest' },
    anthropic: { model: 'claude-sonnet-5-6' },
    custom: { url: '', model: '' },
  };
  const read = (box, k) => { try { return JSON.parse(box.getItem(k)) || {}; } catch { return {}; } };
  const saved = read(localStorage, 'ai');
  const settings = { api: SERVICES[saved.api] ? saved.api : 'openrouter', url: saved.url || '', models: saved.models || {} };
  // Keys stay for this visit only, unless the person ticks "Remember". The OpenRouter key is never written to storage.
  const keys = { ...read(localStorage, 'keys'), ...read(sessionStorage, 'keys') };
  try { localStorage.removeItem('key'); localStorage.removeItem('settings'); sessionStorage.removeItem('key'); } catch {}
  const modelOf = api => settings.models[api] || SERVICES[api].model;
  const keyOf = api => keys[api] || '';
  function saveSettings({ api, url, model, key }, keep) {
    settings.api = api; settings.url = url; settings.models[api] = model;
    if (api !== 'openrouter') keys[api] = key;
    const { openrouter, ...rest } = keys;
    try {
      localStorage.setItem('ai', JSON.stringify(settings));
      sessionStorage.setItem('keys', JSON.stringify(rest));
      const kept = read(localStorage, 'keys');
      if (api !== 'openrouter') { if (keep) kept[api] = key; else delete kept[api]; localStorage.setItem('keys', JSON.stringify(kept)); }
    } catch {}
  }
  function forgetKeys() { for (const k in keys) delete keys[k]; try { localStorage.removeItem('keys'); sessionStorage.removeItem('keys'); } catch {} }

  // Sign in with OpenRouter (OAuth with PKCE). It needs no server and no app secret.
  const b64 = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const random = () => b64(crypto.getRandomValues(new Uint8Array(32)));
  async function signIn(resume) {
    const verifier = random(), state = random(), challenge = b64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
    sessionStorage.setItem('signin', JSON.stringify({ verifier, state, resume }));
    location.assign(OPENROUTER + '/auth?' + new URLSearchParams({ callback_url: location.origin + location.pathname, code_challenge: challenge, code_challenge_method: 'S256', state, key_label: 'Clear Speech Coach', limit: '5', expiration: '30-days' }));
  }
  // Runs once at load, when the person comes back from OpenRouter. Resolves null when there is no sign-in to finish.
  async function finishSignIn() {
    const q = new URLSearchParams(location.search), code = q.get('code'), was = read(sessionStorage, 'signin');
    try { sessionStorage.removeItem('signin'); } catch {}
    if (!code) return null;
    history.replaceState(null, '', location.pathname);
    if (!was.state || q.get('state') !== was.state) throw Error("That sign-in didn't start here. Try again.");
    const r = await fetch(OPENROUTER + '/api/v1/auth/keys', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code, code_verifier: was.verifier, code_challenge_method: 'S256' }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.key) throw Error("The sign-in didn't finish. Try again.");
    keys.openrouter = j.key; settings.api = 'openrouter';
    try { localStorage.setItem('ai', JSON.stringify(settings)); } catch {}
    return { resume: was.resume };
  }

  const parse = text => { const v = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)); if (!v || !v.next || !v.fix) throw Error('incomplete'); return v; };
  const self = { settings, modelOf, keyOf, saveSettings, forgetKeys, signIn, finishSignIn, parse, lastPrompt: '' };
  const sample = {
    async json(prompt) {
      self.lastPrompt = prompt;
      const { api } = settings, claude = api === 'anthropic', key = keyOf(api), model = modelOf(api), url = api === 'custom' ? settings.url : SERVICES[api].url;
      if (api === 'custom' ? !url || !model : !key) throw { code: 'no_key' };
      const messages = [{ role: 'user', content: prompt }];
      const r = await fetch(claude ? 'https://api.anthropic.com/v1/messages' : url.replace(/\/+$/, '') + '/chat/completions', {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(claude ? { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' } : key ? { authorization: 'Bearer ' + key } : {}) },
        body: JSON.stringify(claude ? { model, max_tokens: 4000, messages } : { model, messages }),
      }).catch(() => { throw { code: 'service', message: "The AI service couldn't be reached." }; });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw { code: 'service', message: j.error?.message || 'The AI service answered ' + r.status + '.' };
      return parse(claude ? j.content.filter(c => c.type === 'text').map(c => c.text).join('') : j.choices[0].message.content);
    },
  };
  self.use = async name => ({ db, sample, downloads })[name] ?? null;
  return self;
})();
