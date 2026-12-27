// Run with: node --test tests/speech.test.js
const test = require('node:test'), assert = require('node:assert');
const { measure, parts, UM, OTHER } = require('../speech.js');
const tone = (hz, s) => Float32Array.from({ length: s * 16000 }, (_, i) => 0.3 * Math.sin(2 * Math.PI * hz * i / 16000));
const join = (...a) => { const o = new Float32Array(a.reduce((n, x) => n + x.length, 0)); let p = 0; for (const x of a) { o.set(x, p); p += x.length; } return o; };
const quiet = s => new Float32Array(s * 16000);

test('measures a pause', () => {
  const m = measure(join(quiet(0.5), tone(140, 2), quiet(1.2), tone(180, 2), quiet(0.5)));
  assert.equal(m.pauses, 1);
  assert.ok(Math.abs(m.longest - 1.2) < 0.1, String(m.longest));
  assert.ok(Math.abs(m.seconds - 5.2) < 0.15, String(m.seconds));
});
test('silence gives no result', () => assert.equal(measure(quiet(3)), null));
test('long talks are cut into parts of 14 seconds at most', () => {
  const m = measure(join(...Array.from({ length: 5 }, () => [tone(150, 6), quiet(0.8)]).flat()));
  assert.ok(parts(m).every(([a, z]) => z - a <= 1400));
});
test('finds fillers and leaves real words alone', () => {
  assert.equal('Um, so uh the umbrella, hmm, is human'.match(UM).length, 3);
  assert.deepEqual('you know, I like it, like, basically'.match(OTHER).length, 3);
});
test('all page files carry one version, so a phone never mixes old and new ones', () => {
  const html = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'index.html'), 'utf8');
  const found = [...html.matchAll(/(?:style\.css|plan\.js|speech\.js|platform\.js|app\.js)\?v=(\d+)/g)].map(m => m[1]);
  assert.equal(found.length, 5);
  assert.equal(new Set(found).size, 1);
});
