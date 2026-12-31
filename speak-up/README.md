# Speak Up

A daily speaking coach that listens on your device. It extends [Clear Speech Coach](https://github.com/mayankredu/clear-speech-coach) with Telegram's TinyASR.

Run it: `python3 -m http.server 8000` in this folder, then open http://localhost:8000. Any static HTTPS host works too; on a phone, use Add to Home screen. The first use downloads about 37 MB, and after that it works offline.

| File | What is in it |
|---|---|
| `engine.js` | Web Worker that runs TinyASR (WebAssembly) |
| `ear.js` | The um ear: a small network on TinyASR's encoder output, and its trial on your corrections |
| `measure.js` | Pauses, pace, pitch, repeats, words with times |
| `drill.js` | Sound pairs, scored by the recognizer's own probabilities |
| `inside.js` | The network, stage by stage |
| `store.js`, `app.js`, `plan.js`, `config.js` | Storage and on-device profiles, the main screen, the 28 talks, settings |

## Privacy

There is no server, account or tracking, and the page asks no other site for anything. Recordings, results, words and corrections stay in this browser, split by profile. Profiles are not locked with a password. Save my data / Load a saved file moves results between devices.

## More files

| File | What is in it |
|---|---|
| `engine-src/` | The Rust module added to TinyASR at commit c2e03f2, and the patch that wires it in |

## How well it works (computer voices, held out of training)

| Test | Result |
|---|---|
| Ums found, 120 clips with 79 ums | Ear (balanced) 62, 4 false alarms. Moonshine tiny 30, none false. TinyASR's text alone 1. |
| Sound pairs, 400 clips, 25 pairs kept of 30 tried | 96% right |
| Retraining the ear on corrections | No reliable gain, so a retrained copy must beat the original on your own kept-back corrections before it is used |

None of this was tested on real people's ums yet.

## Rebuild the engine

Clone https://github.com/dkaraush/tinyasr at c2e03f2, copy `coach.rs` to `src/model/`, apply the patch, then build `web/wasm` for `wasm32-unknown-unknown` with `-C target-feature=+simd128`.

## Third parties

Font: Outfit, SIL Open Font License (`data/outfit-LICENSE.txt`). TinyASR code and language pack: Apache 2.0, Telegram and contributors, modified as above (`engine-src/LICENSE-tinyasr`). Its models were trained mainly on YODAS v3 (Creative Commons Attribution). `measure.js` and `plan.js` include code from Clear Speech Coach (MIT). The ear was trained on synthetic speech from Piper voices made with LibriTTS-R and VCTK (both CC BY 4.0), with sentences from the Brown corpus.
