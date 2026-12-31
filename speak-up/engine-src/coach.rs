//! What a speaking coach needs from the recognizer and the plain API does not give: the encoder's output, what each
//! encoder stack does, how sure the model is of every token, and the score of words it is told to expect.
//! C API, one language per call: `coach_*`. RNN-T packs only for `coach_score` (no duration head).
#![allow(unsafe_code)]
use super::*;
use alloc::format;
use core::cell::RefCell;

/// Channel groups a stack's activity is averaged into.
const GROUPS: usize = 24;
std::thread_local! { static TAP: RefCell<Option<Vec<(usize, Vec<f32>)>>> = const { RefCell::new(None) }; }

/// Called by `Model::encode` after each stack: keeps the mean size of the activations per channel group.
pub(super) fn tap(x: &[f32], t: usize, d: usize) {
    TAP.with(|c| if let Some(v) = c.borrow_mut().as_mut() {
        let mut o = vec![0.0f32; t * GROUPS];
        for i in 0..t { for g in 0..GROUPS {
            let (a, b) = (g * d / GROUPS, (g + 1) * d / GROUPS);
            o[i * GROUPS + g] = x[i * d + a..i * d + b].iter().map(|v| v.abs()).sum::<f32>() / (b - a) as f32;
        } }
        v.push((t, o));
    });
}

pub struct Heard { mel: Vec<f32>, stacks: Vec<(usize, Vec<f32>)>, enc: Vec<f32>, te: usize, json: Vec<u8> }

fn esc(s: &str) -> String { s.replace('\\', "\\\\").replace('"', "\\\"") }

impl Model {
    /// log-probabilities of the language's tokens at an encoder frame after a decoder state.
    fn logps(&self, ep: &[f32], i: usize, d: &[f32], lang: usize) -> Vec<f32> {
        let jd = self.joiner.enc.n();
        let h: Vec<f32> = ep[i * jd..(i + 1) * jd].iter().zip(d).map(|(e, o)| tanh(e + o)).collect();
        let mut l = self.joiner.out[lang].0.apply(&h, 1);
        let m = l.iter().fold(f32::MIN, |a, &b| a.max(b));
        let z = crate::kernels::log_sum_exp(&l, m);
        l.iter_mut().for_each(|v| *v -= z);
        l
    }

    pub fn hear(&self, audio: &[f32], lang: usize, beam: usize, xray: bool, mine: &[&str]) -> Heard {
        let t = Fbank::num_frames(audio.len());
        if t < 16 { return Heard { mel: Vec::new(), stacks: Vec::new(), enc: Vec::new(), te: 0, json: b"{\"tokens\":[],\"frames\":[]}".to_vec() }; }
        let mel = Fbank::new().frames(audio, 0, t);
        if xray { TAP.with(|c| *c.borrow_mut() = Some(Vec::new())); }
        let (enc, te) = self.encode_full(&mel, t, lang);
        let stacks = TAP.with(|c| c.borrow_mut().take()).unwrap_or_default();
        let cg = if mine.is_empty() { None } else { self.build_context_phrases(lang, mine, 0.0) };
        let toks = self.search(&enc, te, lang, beam, true, cg.as_ref());
        let mut j = String::from("{\"tokens\":[");
        for (k, x) in toks.iter().enumerate() {
            j += &format!("{}[{},\"{}\",{:.3}]", if k > 0 { "," } else { "" }, x.frame, esc(&self.pieces[x.id as usize]), x.logp);
        }
        j += "],\"frames\":[";
        if xray {
            // the decision at every 40 ms step, following the text that was written: P(write nothing), best 3 pieces
            let ep = self.joiner.enc.apply(&enc, te);
            let ids = &self.joiner.out[lang].1;
            let (mut dec, mut k) = (Decoding::new(self, lang), 0);
            for i in 0..te {
                let l = self.logps(&ep, i, &dec.out, lang);
                let mut o: Vec<usize> = (0..l.len()).filter(|&a| ids[a] != 0).collect();
                o.select_nth_unstable_by(3, |&a, &b| l[b].total_cmp(&l[a]));
                o.truncate(3);
                o.sort_by(|&a, &b| l[b].total_cmp(&l[a]));
                let blank = (0..l.len()).find(|&a| ids[a] == 0).map_or(0.0, |a| exp(l[a]));
                j += &format!("{}[{:.3}", if i > 0 { "," } else { "" }, blank);
                for a in o { j += &format!(",\"{}\",{:.3}", esc(&self.pieces[ids[a] as usize]), exp(l[a])); }
                j.push(']');
                while k < toks.len() && toks[k].frame as usize <= i { self.advance(&mut dec, toks[k].id); k += 1; }
            }
        }
        j += "]}";
        Heard { mel, stacks, enc, te, json: j.into_bytes() }
    }

    /// A word -> the ways the language's pieces can spell it: the shortest, and those one or two pieces longer (at most 8).
    fn spellings(&self, word: &str, map: &BTreeMap<&str, u32>) -> Vec<Vec<u32>> {
        let s: Vec<char> = core::iter::once('▁').chain(word.chars()).collect();
        let n = s.len();
        let mut min = vec![usize::MAX; n + 1]; // fewest pieces from here to the end
        min[n] = 0;
        let id = |i: usize, e: usize| { let p: String = s[i..e].iter().collect(); map.get(p.as_str()).copied() };
        for i in (0..n).rev() { for e in i + 1..=n { if min[e] != usize::MAX && id(i, e).is_some() { min[i] = min[i].min(min[e] + 1); } } }
        let mut out: Vec<Vec<u32>> = Vec::new();
        if min[0] == usize::MAX { return out; }
        for cap in min[0]..=min[0] + 2 {
            let mut st: Vec<(usize, Vec<u32>)> = vec![(0, Vec::new())];
            while let Some((i, ids)) = st.pop() {
                if out.len() >= 8 { break; }
                if i == n { if ids.len() == cap { out.push(ids); } continue; }
                for e in i + 1..=n { if min[e] != usize::MAX && ids.len() + 1 + min[e] <= cap { if let Some(k) = id(i, e) { let mut v = ids.clone(); v.push(k); st.push((e, v)); } } }
            }
        }
        out
    }

    /// log P(text | sound), summed over the ways to spell each word in pieces (one word at a time off the shortest).
    pub fn score(&self, enc: &[f32], te: usize, text: &str, lang: usize) -> Option<f32> {
        let map: BTreeMap<&str, u32> = self.joiner.out[lang].1.iter().map(|&i| (self.pieces[i as usize].as_str(), i)).collect();
        let ws: Vec<Vec<Vec<u32>>> = text.split_whitespace().map(|w| self.spellings(w, &map)).collect();
        if ws.is_empty() || ws.iter().any(|w| w.is_empty()) { return None; }
        // each word's most likely spelling, the others at their shortest, then the sum over the spellings of the last word tried
        let mut pick = vec![0usize; ws.len()];
        let join = |p: &[usize]| -> Vec<u32> { ws.iter().zip(p).flat_map(|(w, &k)| w[k].iter().copied()).collect() };
        let mut total = self.score_ids(enc, te, &join(&pick), lang)?;
        let mut best = total;
        for w in 0..ws.len() {
            for k in 1..ws[w].len() {
                let mut p = pick.clone();
                p[w] = k;
                let l = self.score_ids(enc, te, &join(&p), lang)?;
                let m = total.max(l);
                total = m + ln(1.0 + exp(-(total - l).abs()));
                if l > best { best = l; pick = p; }
            }
        }
        Some(total)
    }

    /// log P(pieces | sound), over every way to place them in time.
    fn score_ids(&self, enc: &[f32], te: usize, y: &[u32], lang: usize) -> Option<f32> {
        if self.dur.is_some() || te == 0 { return None; }
        let ids = &self.joiner.out[lang].1;
        let at = |id: u32| ids.iter().position(|&i| i == id);
        let blank = at(0)?;
        let ep = self.joiner.enc.apply(enc, te);
        let mut dec = Decoding::new(self, lang);
        let la = |a: f32, b: f32| { let m = a.max(b); if m == f32::NEG_INFINITY { m } else { m + ln(1.0 + exp(-(a - b).abs())) } };
        let mut into = vec![f32::NEG_INFINITY; te]; // reaching this text position at frame i by writing its last piece
        into[0] = 0.0;
        for u in 0..=y.len() {
            let next = if u < y.len() { at(y[u]) } else { None };
            let (mut a, mut out) = (f32::NEG_INFINITY, vec![f32::NEG_INFINITY; te]);
            for i in 0..te {
                a = la(a, into[i]);
                if a < -1e4 { continue; }
                let l = self.logps(&ep, i, &dec.out, lang);
                if let Some(k) = next { out[i] = a + l[k]; }
                a += l[blank];
            }
            if u == y.len() { return Some(a); }
            into = out;
            self.advance(&mut dec, y[u]);
        }
        None
    }
}

unsafe fn text<'a>(p: *const u8, n: usize) -> &'a str { unsafe { core::str::from_utf8(core::slice::from_raw_parts(p, n)).unwrap_or("") } }
/// The recognizer alone, from the bytes of a .tzf. NULL: not one.
/// # Safety: p points to n bytes.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn coach_load(p: *const u8, n: usize) -> *mut Model {
    match Model::from_bytes(unsafe { core::slice::from_raw_parts(p, n) }) { Ok(m) => alloc::boxed::Box::into_raw(alloc::boxed::Box::new(m)), Err(_) => core::ptr::null_mut() }
}
/// words: the speaker's own names and terms, one a line (wn bytes, may be 0): the search favours them.
/// # Safety: m from coach_load; pcm: n floats, 16 kHz mono; words: wn bytes of UTF-8.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn coach_hear(m: *const Model, pcm: *const f32, n: usize, lang: u32, beam: u32, xray: u32, words: *const u8, wn: usize) -> *mut Heard {
    let (m, a) = unsafe { (&*m, core::slice::from_raw_parts(pcm, n)) };
    let mine: Vec<&str> = if wn == 0 { Vec::new() } else { unsafe { text(words, wn) }.lines().filter(|l| !l.trim().is_empty()).collect() };
    let h = m.hear(a, lang as usize, beam as usize, xray != 0, &mine);
    crate::pool::clear();
    alloc::boxed::Box::into_raw(alloc::boxed::Box::new(h))
}
/// what: 0 JSON (len in bytes), 1 mel (floats, 80 a row, 100 rows/s), 2 encoder (512 a row, 25 rows/s), 10+k stack k (24 a row, 50 rows/s). Its length goes to len.
/// # Safety: h from coach_hear, len writable.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn coach_get(h: *const Heard, what: u32, len: *mut u32) -> *const u8 {
    let h = unsafe { &*h };
    let (p, n) = match what {
        0 => (h.json.as_ptr(), h.json.len()), 1 => (h.mel.as_ptr() as *const u8, h.mel.len()), 2 => (h.enc.as_ptr() as *const u8, h.enc.len()),
        k => h.stacks.get(k as usize - 10).map_or((core::ptr::null(), 0), |s| (s.1.as_ptr() as *const u8, s.1.len())),
    };
    unsafe { *len = n as u32 };
    p
}
/// log P(text | sound); -1e9 when the pack can't score it.
/// # Safety: as above; text: n bytes of UTF-8.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn coach_score(m: *const Model, h: *const Heard, p: *const u8, n: usize, lang: u32) -> f32 {
    let (m, h) = unsafe { (&*m, &*h) };
    m.score(&h.enc, h.te, unsafe { text(p, n) }, lang as usize).unwrap_or(-1e9)
}
/// # Safety: h from coach_hear, once.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn coach_drop(h: *mut Heard) { drop(unsafe { alloc::boxed::Box::from_raw(h) }) }
