// The ideal version: a cleaned-up talk, spoken in your own voice, one sentence at a time, to listen to and say back.
const sameWords = (want, got) => { // which of the wanted words were said, in order
  const a = want.split(/\s+/).filter(bare), x = a.map(bare), y = got.map(bare).filter(Boolean), L = Array.from({ length: x.length + 1 }, () => new Uint16Array(y.length + 1));
  const like = (p, q) => p === q || p.replace(/'/g, '') === q.replace(/'/g, '');
  for (let i = x.length; i--;) for (let j = y.length; j--;) L[i][j] = like(x[i], y[j]) ? 1 + L[i + 1][j + 1] : Math.max(L[i + 1][j], L[i][j + 1]);
  const ok = a.map(() => false); for (let i = 0, j = 0; i < x.length && j < y.length;) if (like(x[i], y[j])) { ok[i++] = true; j++; } else if (L[i + 1][j] >= L[i][j + 1]) i++; else j++;
  return { words: a, ok, share: a.length ? ok.filter(Boolean).length / a.length : 0 };
};
// No AI here: the talk as said, minus doubled words and fillers.
function tidy(s) {
  const w = s.words.map(x => x.w), b = w.map(bare);
  for (let i = 0; i < w.length; i++) for (let n = 4; n; n--) if (b[i] && i + 2 * n <= b.length && b.slice(i, i + n).every((v, k) => v && v === b[i + n + k]) && !(n === 1 && /^(very|so|really|that|had|no|yes|bye|long|many)$/.test(b[i]))) { w.splice(i, n); b.splice(i, n); i--; break; }
  let t = w.join(' ').replace(/,?\s*\b(you know|i mean|basically|actually|literally)\b,?/gi, '').replace(/,\s*like(?=,)/gi, '').replace(/(^|[.!?…]\s+)(so|yeah|okay|ok|well|and)\b,?\s+/gi, '$1').replace(/\s+([,.?!…])/g, '$1').replace(/([,.?!…])[,.…]+/g, '$1').replace(/\s+/g, ' ').trim();
  t = t.replace(/(^|[.!?…]\s+)(\p{Ll})/gu, (_, p, c) => p + c.toUpperCase()).replace(/\bi\b/g, 'I'); return t && !/[.!?…]$/.test(t) ? t.replace(/,$/, '') + '.' : t;
}
const MOST = 8;
function sentences(t) {
  const cut = x => { const w = x.split(' '); if (w.length <= 22) return [x]; const at = w.map((v, i) => /[,;:]$/.test(v) ? i + 1 : 0).filter(i => i > 4 && i < w.length - 4).sort((p, q) => Math.abs(p - w.length / 2) - Math.abs(q - w.length / 2))[0] || Math.ceil(w.length / 2); return [...cut(w.slice(0, at).join(' ')), ...cut(w.slice(at).join(' '))]; };
  return (t.replace(/\s+/g, ' ').trim().match(/.+?[.!?…]+["”’)]*(?=\s|$)|.+$/g) || []).map(x => x.trim()).filter(x => /\p{L}/u.test(x)).flatMap(cut);
}
// What to work on, from the numbers and the talks before this one.
function firstThing(s) {
  const ins = x => x.gaps.filter(g => g.inside).length / x.seconds * 60, M = [
    ['ums', rate, 3, v => `${v.toFixed(1)} ums a minute. When you feel one coming, close your mouth and let the pause be silent.`],
    ['pauses inside a phrase', ins, 4, v => `${v.toFixed(1)} pauses a minute fell inside a phrase. Decide the whole phrase first, say it in one breath, then stop.`],
    ['doubled words', x => x.repeats.length / x.seconds * 60, 1.5, () => `You said some words twice (${s.repeats.slice(0, 2).map(r => `“${r}”`).join(', ')}). Start the sentence a little slower, and carry on if you slip.`],
    ['speed', x => Math.max(0, wpm(x) - 165) / 10, 1, () => `${wpm(s)} words a minute is fast. Leave a full second after each sentence.`],
    ['slow pace', x => Math.max(0, 105 - wpm(x)) / 10, 1, () => `${wpm(s)} words a minute is slow. Say the talk once in your head before you record.`]];
  const size = (m, x) => m[1](x) / m[2], top = M.map(m => [size(m, s), m]).sort((a, b) => b[0] - a[0])[0], past = rows.filter(r => r.at < s.at).slice(0, 5);
  if (top[0] < .5) return ['Your numbers are good today: few ums, steady pace, clean pauses. Work on the words now: say your main point in the first sentence.'];
  const m = top[1], n = past.filter(r => M.every(o => size(o, r) <= size(m, r))).length, out = [m[3](m[1](s))];
  if (past.length > 1) { const avg = past.reduce((t, r) => t + m[1](r), 0) / past.length, now = m[1](s); if (n > 1) out.push(`This was also the biggest thing in ${n} of your last ${past.length} talks.`); if (avg > 0 && now < avg * .8) out.push('It is getting better, though: lower than your recent average.'); }
  return out;
}

{
  const ASK = 'This is my own voice, and I am happy for this app to copy it.', box = $('lines'), note = t => $('imsg2').textContent = t, player = new Audio(); let speak = null, run = 0, clip = null, url;
  const wav = (pcm, sr = 24000) => { const b = new DataView(new ArrayBuffer(44 + pcm.length * 2)), t = (o, s) => [...s].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0))); t(0, 'RIFF'); b.setUint32(4, 36 + pcm.length * 2, true); t(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, sr, true); b.setUint32(28, sr * 2, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); t(36, 'data'); b.setUint32(40, pcm.length * 2, true); pcm.forEach((v, i) => b.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v)) * 32767, true)); return new Blob([b], { type: 'audio/wav' }); };
  const play = (blob, slow) => new Promise(ok => { URL.revokeObjectURL(url); player.src = url = URL.createObjectURL(blob); player.playbackRate = slow ? .8 : 1; player.onended = player.onpause = player.onerror = ok; player.play().catch(ok); });
  const btn = (t, f) => el('button', { textContent: t, onclick: f });
  async function hearWords(a) { const m = measure(a); if (!m) return null; const r = await analyse(a, m); return { ...r, m }; }

  // ---- your voice: one sentence, kept on this device
  const ready2 = store.get('voice/me').catch(() => null).then(v => { clip = v || null; faces(); });
  function faces() { $('vask').hidden = !!clip; $('vgo').hidden = !clip; $('vdrop').hidden = !clip; $('vline').textContent = `“${ASK}”`; }
  $('vrec').onclick = async () => {
    const b = $('vrec'); if (rec) return rec.stop(); b.disabled = true; player.pause();
    try { await load(note); await record(got, 9); b.textContent = 'Stop'; note('Say the sentence, then tap Stop.'); } catch (e) { note(e.name ? micSays(e) : e.message); } b.disabled = false;
    async function got(blob) { b.textContent = 'Record my voice'; b.disabled = true; note('Checking the clip');
      try { const a = await decode(blob), h = await hearWords(a), hit = h && sameWords(ASK, h.words.map(w => w.w));
        if (!h || hit.share < .75) return note("I couldn't hear that sentence clearly. Try again in a quiet room, close to the phone.");
        if (h.m.seconds > 7.5) return note('That was a bit slow. Say it in one go, in under seven seconds.');
        const A = Math.max(0, h.m.A * 10 - 40) * 24, Z = (h.m.Z * 10 + 60) * 24, pcm = (await decode(blob, 24000)).slice(A, Z), q = Int8Array.from(new Uint8Array(Int16Array.from(pcm, v => Math.max(-1, Math.min(1, v)) * 32767).buffer));
        clip = { data: b64(q), text: ASK, at: new Date().toISOString() }; await store.set('voice/me', clip); faces(); note('Saved on this device. Now tap Say it in my voice.'); }
      catch (e) { console.error(e); note("That didn't work. Try again."); } finally { b.disabled = false; } }
  };
  $('vdrop').onclick = async () => { const b = $('vdrop'); if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Tap again to delete it'; setTimeout(() => { b.dataset.sure = ''; b.textContent = 'Delete my voice clip'; }, 3000); return; } run++; stop(); await store.drop('voice/me'); clip = null; box.replaceChildren(); faces(); note('Deleted.'); };

  // ---- speaking
  const stop = () => { speak?.stop(); speak = null; };
  async function start() {
    let n = 0; const show = () => note(n ? `Getting the voice ready, ${Math.min(99, Math.round(n / CONFIG.voice.bytes * 100))}%` : 'Getting the voice ready'), tick = setInterval(show, 300); show();
    try { speak = thread('voice.js', b => n += b); await speak('load', { home: document.baseURI, files: CONFIG.voice, version: 1 }); const q = unb64(clip.data); await speak('clip', { pcm: Float32Array.from(new Int16Array(q.buffer), v => v / 32768), text: clip.text }); } catch (e) { stop(); throw e; } finally { clearInterval(tick); }
  }
  // Says it, listens to itself, and tries once more if a word went wrong.
  async function voiced1(text) {
    let best; for (const [steps, seed] of [[3, 1], [4, 2]]) { const { pcm, ms } = await speak('say', { text, steps, seed }), blob = wav(pcm), h = await hearWords(await decode(blob)), r = sameWords(text, h ? h.words.map(w => w.w) : []); if (!best || r.share > best.share) best = { blob, share: r.share, seconds: h?.m.seconds || pcm.length / 24000, ms, missed: r.words.filter((_, i) => !r.ok[i]) }; if (r.share > .85) break; }
    return best;
  }
  $('vsay').onclick = async () => {
    const s = cur, me = ++run, text = $('itext').value.trim(); if (!s || !text) return; let all = sentences(text); const more = all.length > MOST; all = all.slice(0, MOST);
    if (s.ideal !== text) delete s.said; s.ideal = text; put(s); $('vsay').disabled = true; box.replaceChildren(); player.pause();
    const lines = all.map((t, i) => { const d = el('div', { className: 'line' }, el('p', { textContent: t }), el('p', { className: 'soft', textContent: 'Waiting' })); box.append(d); return { t, d, i }; });
    try { await load(note); if (!speak) await start();
      for (const l of lines) { if (me !== run) return; note(`Saying sentence ${l.i + 1} of ${lines.length}`); l.d.lastChild.textContent = 'Speaking'; const v = await voiced1(l.t); if (me !== run) return; line(s, l, v); }
      note((more ? `That is the first ${MOST} sentences. ` : '') + 'Listen first, then say each one back.'); $('vall').hidden = false; $('vall').onclick = async () => { const go = ++run; for (const l of lines) { if (go !== run) return; l.d.scrollIntoView({ block: 'nearest' }); await play(l.v.blob); } }; }
    catch (e) { console.error(e); if (me === run) note("The voice didn't start: " + (e.message || 'this device may be short of memory') + '. Close other tabs and try again.'); }
    finally { if (me === run) { stop(); $('vsay').disabled = false; } }
  };
  function line(s, l, v) {
    l.v = v; const out = el('p', { className: 'soft', textContent: v.share > .85 ? '' : `The copy may have slipped on “${v.missed.slice(0, 3).join(' ')}”.` }), mine = el('button', { textContent: 'Hear mine', hidden: true }), sayit = btn('Say it back', async () => {
      if (rec) return rec.stop(); run += $('vsay').disabled ? 0 : 1; player.pause(); sayit.disabled = true;
      try { await record(judge, Math.max(6, v.seconds * 2.5)); sayit.textContent = 'Stop'; out.textContent = 'Listening'; } catch (e) { out.textContent = micSays(e); } sayit.disabled = false; });
    async function judge(blob) { sayit.textContent = 'Say it back'; sayit.disabled = true; out.textContent = 'Listening back';
      try { const h = await hearWords(await decode(blob)); if (!h) { out.textContent = "I couldn't hear that. Try again, a little closer."; return; }
        const r = sameWords(l.t, h.words.map(w => w.w)), miss = r.ok.filter(x => !x).length; mine.hidden = false; mine.onclick = () => play(blob);
        l.d.firstChild.replaceChildren(...r.words.flatMap((w, i) => [r.ok[i] ? w : el('mark', { textContent: w }), ' ']));
        const k = h.m.seconds / v.seconds; out.textContent = [miss ? `${r.words.length - miss} of ${r.words.length} words came through. Listen again for the marked ${miss > 1 ? 'ones' : 'one'}.` : 'Every word came through.', h.ums.length && `${h.ums.length} um${h.ums.length > 1 ? 's' : ''}.`, k > 1.3 ? 'Slower than the example.' : k < .75 ? 'Faster than the example.' : 'Good pace.'].filter(Boolean).join(' ');
        (s.said ??= {})[l.i] = Math.max(s.said[l.i] || 0, Math.round(r.share * 100)); put(s); }
      catch (e) { console.error(e); out.textContent = "I couldn't read that. Try again."; } finally { sayit.disabled = false; } }
    l.d.replaceChildren(l.d.firstChild, el('div', { className: 'row' }, btn('Listen', () => play(v.blob)), btn('Slower', () => play(v.blob, true)), sayit, mine), out);
  }
  // Called each time a talk is shown.
  window.idealFor = s => { run++; stop(); $('ideal').hidden = s.words.length < 5; $('vsay').disabled = false; $('vall').hidden = true; box.replaceChildren(); $('itext').value = s.ideal || s.feedback?.tighter || tidy(s); $('ifrom').textContent = s.ideal ? 'Your last edit.' : s.feedback?.tighter ? 'From your written feedback. Change anything you like.' : 'Your own words, without the ums, doubled words and fillers. Change anything you like, or paste an AI reply above for a tighter one.'; note(''); ready2.then(faces); };
}
