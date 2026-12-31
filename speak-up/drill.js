// Sound pairs. Each pair passed a test on 16 clips by 8 computer voices with at least 14 right.
const PAIRS = [
  ['V and W', 'For V, your top teeth touch your lower lip. For W, your lips make a small circle and no teeth touch.', [['vest', 'west'], ['vine', 'wine'], ['vet', 'wet'], ['verse', 'worse']]],
  ['TH and T', 'For TH, the tip of your tongue shows between your teeth and air flows. For T, it taps behind your teeth.', [['thin', 'tin'], ['three', 'tree'], ['thank', 'tank'], ['they', 'day']]],
  ['S and SH', 'For S, your tongue is forward and your lips are flat. For SH, pull the tongue back and round your lips.', [['sip', 'ship'], ['seat', 'sheet'], ['sue', 'shoe']]],
  ['Short I and long EE', 'EE is long, with a smile. Short I is quick and loose.', [['ship', 'sheep'], ['live', 'leave'], ['fill', 'feel']]],
  ['E and A', 'Drop your jaw further for the A in “pan” than for the E in “pen”.', [['pen', 'pan'], ['bed', 'bad'], ['men', 'man']]],
  ['One vowel or a glide', 'In “coat”, “taste” and “snake” the vowel moves. In “cot”, “test” and “snack” it stays still.', [['cot', 'coat'], ['test', 'taste'], ['snack', 'snake'], ['want', 'won’t']]],
  ['Voice on or off', 'Hold your throat. It buzzes for V and Z, and not for F and S.', [['fan', 'van'], ['price', 'prize']]],
  ['Long vowels', 'Listen to the length and the shape of the vowel.', [['walk', 'work'], ['hot', 'heart']]],
];
{
  let set = 0, turn = 0, word, twin, stats = {};
  const deck = () => PAIRS[set][2].flatMap(p => [p, [p[1], p[0]]]), key = (a, b) => `${a}|${b}`;
  PAIRS.forEach((p, i) => $('dset').append(el('option', { value: i, textContent: p[0] })));
  function next() { const d = deck(); [word, twin] = d[(turn * 3 + 1) % d.length]; if (d.length % 3 === 0) [word, twin] = d[(turn * 5 + 1) % d.length]; turn++; $('dword').textContent = `“I said ${word}.”`; $('dtip').textContent = PAIRS[set][1]; $('dres').hidden = true; $('dmsg').textContent = `Not “${twin}”. Tap, say the sentence, and stop.`; }
  function list() { const k = Object.keys(stats); $('dnone').hidden = k.length > 0; $('dlist').replaceChildren(...k.sort((a, b) => stats[a].ok / stats[a].n - stats[b].ok / stats[b].n).map(p => { const s = stats[p], [a, b] = p.split('|'), i = el('i', {}, el('b')); i.firstChild.style.width = s.ok / s.n * 100 + '%'; return el('div', { className: 'bar' }, el('span', { textContent: a }), i, el('span', { textContent: `${s.ok}/${s.n}`, title: `not ${b}` })); })); }
  $('dset').onchange = () => { set = +$('dset').value; turn = 0; next(); }; $('dnext').onclick = () => { next(); scrollTo({ top: 0 }); }; next();
  store.get('settings/drill').then(s => { stats = { ...s }; list(); }, () => {});
  window.speechSynthesis?.getVoices(); // some browsers fill the list only after a first ask
  $('dhear').onclick = () => { if (!window.speechSynthesis) return $('dmsg').textContent = "This browser can't speak."; const u = new SpeechSynthesisUtterance(`I said ${word}.`); const v = speechSynthesis.getVoices().filter(v => v.localService && /^en/i.test(v.lang)); if (!v.length) return $('dmsg').textContent = 'This device has no offline English voice.'; u.voice = v.find(v => /en.IN/i.test(v.lang)) || v.find(v => /en.GB/i.test(v.lang)) || v[0]; u.rate = .85; speechSynthesis.cancel(); speechSynthesis.speak(u); };
  $('dgo').onclick = async () => {
    if (rec) return rec.stop(); $('dgo').disabled = true; $('dres').hidden = true;
    try { await load(t => $('dmsg').textContent = t); await record(judge, 3); $('dgo').className = 'go on'; $('dgo').textContent = 'Stop'; $('dmsg').textContent = `Say: I said ${word}.`; } catch (e) { $('dmsg').textContent = e.name ? micSays(e) : e.message; } $('dgo').disabled = false;
  };
  async function judge(blob) { $('dgo').className = 'go'; $('dgo').textContent = 'Say it'; $('dgo').disabled = true; $('dmsg').textContent = 'Listening back'; const [a0, b0] = [word, twin];
    try { const a = await decode(blob), r = await compareWords(a, a0, b0); if (!r) return $('dmsg').textContent = `I couldn't hear “I said ${a0}” in that. Try again, a little closer.`;
      const pc = Math.round(r * 100), ok = r > .5, k = key(a0, b0), s = stats[k] ??= { ok: 0, n: 0 }; s.n++; if (ok) s.ok++; store.set('settings/drill', { ...stats }).catch(console.error); list();
      $('dhead').textContent = r > .8 ? `Clear. That was “${a0}”.` : ok ? `Just about “${a0}”.` : `That sounded more like “${b0}”.`;
      $('dbars').replaceChildren(...[[a0, pc], [b0, 100 - pc]].map(([w, v]) => { const i = el('i', {}, el('b')); i.firstChild.style.width = v + '%'; return el('div', { className: 'bar' }, el('span', { textContent: w }), i, el('span', { textContent: v + '%' })); })); $('dres').hidden = false; $('dmsg').textContent = ok ? 'Tap to say it again.' : PAIRS[set][1]; }
    catch (e) { console.error(e); $('dmsg').textContent = "I couldn't read that. Try again."; } finally { $('dgo').disabled = false; } }
}
// P(the word meant), of the two. The difference is halved, since the raw numbers are far too sure of themselves.
async function compareWords(a, word, twin) {
  const m = measure(a); if (!m) return null; const pcm = a.slice(Math.max(0, m.A - 25) * 160, Math.min(a.length, (m.Z + 40) * 160)), pad = new Float32Array(pcm.length + 9600); pad.set(pcm, 3200);
  const of = w => [`I said ${w}.`, `I said ${w}`].map(t => t.replace('’', "'")), { logp } = await call('score', { pcm: pad, texts: [...of(word), ...of(twin)] }), x = Math.max(logp[0], logp[1]), y = Math.max(logp[2], logp[3]);
  return Math.max(x, y) < -40 ? null : 1 / (1 + Math.exp((y - x) / 2));
}
