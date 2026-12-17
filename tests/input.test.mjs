import test from 'node:test';
import assert from 'node:assert/strict';
import { parseBleMidi } from '../js/blemidi.js';
import { Footswitches } from '../js/footswitch.js';

test('BLE MIDI: CC, running status, nota e SysEx', () => {
  assert.deepEqual(parseBleMidi([0x80, 0x80, 0xb0, 20, 127]), [[0xb0, 20, 127]]);
  assert.deepEqual(parseBleMidi([0x80, 0x80, 0xb0, 20, 127, 21, 0]), [[0xb0, 20, 127], [0xb0, 21, 0]]);
  assert.deepEqual(parseBleMidi([0x80, 0x81, 0xb0, 20, 0, 0x82, 0x90, 60, 100]), [[0xb0, 20, 0], [0x90, 60, 100]]);
  assert.deepEqual(parseBleMidi([0x80, 0x80, 0xf0, 1, 2, 0x80, 0xf7, 0x81, 0xc0, 5]), [[0xc0, 5]]);
  assert.deepEqual(parseBleMidi([0x80, 0x80, 0xc0, 3]), [[0xc0, 3]]);
  assert.deepEqual(parseBleMidi([0x00, 0x80, 0xb0]), []);
});

function rig() {
  let t = 0; const timers = [];
  const f = new Footswitches({ holdMs: 600, guardMs: 60, now: () => t,
    setTimer: (fn, ms) => { const h = { at: t + ms, fn }; timers.push(h); return h; },
    clearTimer: h => { h.fn = null; } });
  const advance = ms => { t += ms; timers.filter(h => h.fn && h.at <= t).forEach(h => { const fn = h.fn; h.fn = null; fn(); }); };
  return { f, advance };
}

test('curto age ao soltar; segurar suprime o curto', () => {
  const { f, advance } = rig(); const log = [];
  f.actions = () => ({ press: () => log.push('press'), hold: () => log.push('hold') });
  f.press(0); advance(200); f.release(0);
  assert.deepEqual(log, ['press']);
  advance(500); f.press(0); advance(650); f.release(0);
  assert.deepEqual(log, ['press', 'hold']);
});

test('sem segurar: age ao pisar; repetição involuntária ignorada', () => {
  const { f, advance } = rig(); const log = [];
  f.actions = () => ({ press: () => log.push('p') });
  f.press(1); assert.deepEqual(log, ['p']);
  f.press(1); // ainda pisado
  advance(10); f.release(1); advance(20); f.press(1); // 20 ms depois de soltar
  assert.deepEqual(log, ['p']);
  f.release(1); advance(100); f.press(1);
  assert.deepEqual(log, ['p', 'p']);
});

test('cancelar não dispara nada', () => {
  const { f, advance } = rig(); const log = [];
  f.actions = () => ({ press: () => log.push('p'), hold: () => log.push('h') });
  f.press(2); f.cancelAll(); advance(1000); f.release(2);
  assert.deepEqual(log, []);
});

test('Chocolate: CC 20-23 viram pisar/soltar; aprender; expressão', async () => {
  const store = {};
  globalThis.localStorage = { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } };
  const { Chocolate } = await import('../js/chocolate.js');
  const c = new Chocolate(); const log = [];
  c.on('press', i => log.push('p' + i)).on('release', i => log.push('r' + i)).on('exp', v => log.push('e' + v));
  c.midi([0xb0, 22, 127]); c.midi([0xb0, 22, 0]);
  c.midi([0xb3, 11, 64]); c.midi([0xb3, 11, 90]);  // pedal de expressão
  c.midi([0xc0, 5]);                               // PC sem mapa: nada
  assert.deepEqual(log, ['p2', 'r2', 'e64', 'e90']);
  c.learn();
  for (const n of [60, 61, 62, 63]) { c.midi([0x91, n, 100]); c.midi([0x81, n, 0]); }
  assert.equal(c.learning, -1);
  log.length = 0;
  c.midi([0x91, 61, 100]); c.midi([0x81, 61, 0]); c.midi([0x92, 61, 100]);
  assert.deepEqual(log, ['p1', 'r1'], 'canal aprendido vale');
  assert.equal(JSON.parse(store['choc.map'])[3].num, 63);
});
