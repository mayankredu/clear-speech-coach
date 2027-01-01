# Speak Up

A daily speaking coach that listens on your device. It extends [Clear Speech Coach](https://github.com/mayankredu/clear-speech-coach) with Telegram's TinyASR.

Run it: `python3 -m http.server 8000` in this folder, then open http://localhost:8000. Any static HTTPS host works too; on a phone, use Add to Home screen. The first use downloads about 37 MB, and after that it works offline.

| File | What is in it |
|---|---|
| `engine.js` | Web Worker that runs TinyASR (WebAssembly) |
| `ear.js` | The um ear: a small network on TinyASR's encoder output, and its trial on your corrections |
| `measure.js` | Pauses, pace, pitch, repeats, words with times |
| `ideal.js` | The ideal version of a talk, listen and say back, the voice clip, the on-device first tip |
| `voice.js` | Web Worker that speaks in the voice of a short clip (ZipVoice, 4-bit, on ONNX Runtime Web) |
| `files.js` | Downloads the big files once and keeps them |
| `drill.js` | Sound pairs, scored by the recognizer's own probabilities |
| `inside.js` | The network, stage by stage |
| `store.js`, `app.js`, `plan.js`, `config.js` | Storage and on-device profiles, the main screen, the 28 talks, settings |

## The ideal version

After a talk, the app shows a better version: the one from your written feedback if there is one, otherwise your own words without ums, doubled words and fillers. It speaks that in your voice, then TinyASR checks each spoken sentence and tries once more if a word went wrong. You say each sentence back and see which words came through.

The voice needs one recorded sentence, which is also your permission to copy it. The clip stays in this browser and is not part of the saved file. Record only yourself. The speaking files are another 112 MB, downloaded when first used. On a small 2-core computer a 4-second sentence took about 8 seconds to make. It has not been timed on a phone.

Sentences are short by design: 8 at most per talk. The service worker adds two headers (COOP and COEP) so the voice can use several cores.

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

Speaking voice: ZipVoice-Distill by k2-fsa (code and weights Apache 2.0; trained on Emilia, a dataset released for non-commercial use, so check that before any commercial use), from the sherpa-onnx release, shrunk to 4 bits. Vocos vocoder by gemelo-ai (MIT), shrunk to 8 bits. `ort/` is ONNX Runtime Web 1.20.1 (MIT), the same files as in `../model`. `data/voice/phonemizer.js` is phonemizer 1.2.1 by xenova (Apache 2.0), which contains espeak-ng, licensed GPL 3.0; its source is at https://github.com/espeak-ng/espeak-ng and https://github.com/xenova/phonemizer.js.

Font: Outfit, SIL Open Font License (`data/outfit-LICENSE.txt`). TinyASR code and language pack: Apache 2.0, Telegram and contributors, modified as above (`engine-src/LICENSE-tinyasr`). Its models were trained mainly on YODAS v3 (Creative Commons Attribution). `measure.js` and `plan.js` include code from Clear Speech Coach (MIT). The ear was trained on synthetic speech from Piper voices made with LibriTTS-R and VCTK (both CC BY 4.0), with sentences from the Brown corpus.
