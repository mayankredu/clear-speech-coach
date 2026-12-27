# Clear Speech Coach

Record a short talk every day, hear yourself back, and get clearer in 28 days. Free, open source, and it runs in your browser.

**Try it:** https://mayankredu.github.io/clear-speech-coach/

## What it does

- Gives you one short talk a day for four weeks: **notice** your ums, **structure** your point, **articulate**, then **present**.
- Transcribes your talk on your own device and highlights ums, uhs and other fillers.
- Measures your pace, your pauses and, roughly, how much your pitch moves.
- Keeps every attempt as a version, so you can compare version 1 with version 2.
- Optional: written feedback, a tighter version of your talk and a next exercise from an AI service that you choose.

## Use it

1. Open the link in Chrome on your phone or computer.
2. Tap **Record** and allow the microphone. The first recording downloads about 40 MB, so use Wi-Fi.
3. Play it back and correct the um count. Noticing them yourself is the exercise.
4. Tap **Record another version** and try again.

On a phone, use the browser menu and **Add to Home screen**.

### Written feedback

Everything but the written feedback works with no account. For feedback, choose one:

| Way | What you need | Who pays |
|---|---|---|
| **Your own AI chat** | A normal ChatGPT, Claude or other account. The app copies the prompt, and you paste the reply back. | Your usual plan |
| **Sign in with OpenRouter** | An OpenRouter account. It offers ChatGPT and Claude models. | You, per reply. The app asks for a 30-day key with a 5 USD limit. |
| **An API key** | A key from OpenAI or Anthropic. This is billed apart from ChatGPT Plus or Claude Pro. | You, per reply |
| **Another service** | The address of an OpenAI-compatible service, or of a local model that accepts requests from the page. | Depends |

New to API keys? In **Settings**, choose OpenAI or Anthropic and tap **Copy the key help prompt**. Paste it into any AI chat for step-by-step help. Never paste the key itself into a chat.

**Why no "Sign in with ChatGPT"?** OpenAI has one, but [hosted websites need its approval](https://developers.openai.com/siwc/request-client-id), and [the open source route](https://developers.openai.com/siwc/token-sharing-open-source/sign-in) returns only to an app that runs on your own computer. A desktop version could use it.

## Privacy

- Recordings, transcripts and results stay in your browser's storage. There is no server and no tracking.
- The sound is never uploaded. If you turn on AI feedback, the transcript and numbers go to the service that you chose.
- An API key is kept for the visit only, unless you tick **Remember the key**. Don't do that on a shared device. The OpenRouter key is never saved, so you sign in again after you close or reload the page.
- The page loads its font from Google Fonts.
- Clearing your browser data deletes your recordings. Use **Save to phone** for the ones you want to keep.

## Limits

- The transcript can mishear words and miss ums. In a test with a synthetic voice, it caught all four ums on one run and two of four on another. It has not been tested across many accents yet.
- It does not judge pronunciation. Pitch movement is a rough guide.
- English only. It is a practice tool, not speech therapy.

## Run it yourself

No build step:

```sh
git clone https://github.com/mayankredu/clear-speech-coach.git
cd clear-speech-coach
python3 -m http.server 8000
```

Open http://localhost:8000. To run the tests: `node --test tests/speech.test.js`

| File | What is in it |
|---|---|
| `plan.js` | The 28 talks. The easiest thing to change. |
| `speech.js` | Transcription, um counting, pauses, pace, pitch |
| `platform.js` | Storage, saving files, AI services |
| `app.js` | The screen, recording, versions, and the coaching prompt |
| `model/` | The speech model and the runtime |

## Ideas to build next

- Adapt the next task to your weakest habit, and keep the drills that help.
- Mark your own ums before the app shows its count.
- Rate your confidence before and after a talk.
- Spot pauses that fall in the middle of a phrase.
- Test um detection on more voices and accents.
- A desktop version with Sign in with ChatGPT.
- More languages and more plans.

See [CONTRIBUTING.md](CONTRIBUTING.md).

## Research behind it

- [Awareness training](https://pubmed.ncbi.nlm.nih.gov/27766654/) reduced filler words for all four speakers in a small 2017 study, with booster sessions.
- [Immediate feedback](https://ecommons.udayton.edu/bcca/vol23/iss1/6) cut filler words by more than half in students' early speeches.
- [AI and teacher feedback](https://scholarspace.manoa.hawaii.edu/items/c0cdf1cd-9ca8-4d62-8a75-4b8cacd609d6) improved presentations similarly in a 2026 study of 30 students.

These studies tested the ideas, not this app.

## Licence

MIT. See [LICENSE](LICENSE), and [THIRD_PARTY.md](THIRD_PARTY.md) for the speech model and runtime. Built with Claude.
