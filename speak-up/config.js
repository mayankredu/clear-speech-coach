// What differs between the places this app runs in.
const CONFIG = {
  start: null,            // 'YYYY-MM-DD' of day 1; null: the first day the app is opened
  words: '',              // names and terms you often say, one a line
  base64: false,          // the big files are base64 text in parts (hosts that serve text only)
  files: { engine: ['data/engine.wasm'], model: ['data/en-es-it-pt.tzf.gz'], ear: ['data/ear.bin'] },
  bytes: 36500000,
  // the speaking voice, downloaded only when first asked for
  voice: { ort: 'ort/', say: 'data/voice/phonemizer.js', tokens: 'data/voice/tokens.json', encoder: ['data/voice/encoder.onnx'], decoder: ['data/voice/decoder.onnx'], vocoder: ['data/voice/vocoder.onnx'], bytes: 100557391 },
};
