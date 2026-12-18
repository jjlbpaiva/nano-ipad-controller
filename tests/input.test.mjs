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
  const advance = ms => { // cada temporizador dispara na sua hora, também os criados por outro no caminho
    const end = t + ms;
    for (;;) {
      const next = timers.filter(h => h.fn && h.at <= end).sort((x, y) => x.at - y.at)[0];
      if (!next) break;
      t = next.at; const fn = next.fn; next.fn = null; fn();
    }
    t = end;
  };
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

test('soltar faz a função de quando o pé pisou, mesmo se a tela mudou no meio', () => {
  const { f, advance } = rig(); const log = [];
  let screen = 'A';
  f.actions = () => { const now = screen; return { press: () => log.push('curto ' + now), hold: () => log.push('segurar ' + now) }; };
  f.press(0); advance(200); screen = 'B'; f.release(0);
  assert.deepEqual(log, ['curto A']);
  advance(500); f.press(0); advance(200); f.release(0);
  assert.deepEqual(log, ['curto A', 'curto B']);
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

test('segurar 2×: armado no primeiro tempo, segurar ao soltar, 2× no dobro do tempo', () => {
  const { f, advance } = rig(); const log = [], seen = [];
  f.actions = () => ({ press: () => log.push('press'), hold: () => log.push('hold'), extra: () => log.push('extra') });
  f.onVisual = (i, s) => seen.push(s);
  f.press(0); advance(200); f.release(0);                 // curto
  assert.deepEqual(log, ['press']);
  advance(500); f.press(0); advance(650);                 // passou do primeiro tempo: nada ainda, só armado
  assert.deepEqual(log, ['press']);
  assert.equal(seen.at(-1), 'armed');
  advance(400); f.release(0);                             // soltou antes do dobro: segurar
  assert.deepEqual(log, ['press', 'hold']);
  advance(500); f.press(0); advance(1250);                // dobro do tempo: 2× na hora, ainda pisado
  assert.deepEqual(log, ['press', 'hold', 'extra']);
  assert.equal(seen.at(-1), 'extra');
  advance(2000); f.release(0);                            // soltar depois não faz mais nada
  assert.deepEqual(log, ['press', 'hold', 'extra']);
});

test('só 2×, sem segurar: soltar entre os dois tempos não vira curto', () => {
  const { f, advance } = rig(); const log = [];
  f.actions = () => ({ press: () => log.push('press'), extra: () => log.push('extra') });
  f.press(0); advance(100); f.release(0);
  assert.deepEqual(log, ['press'], 'curto age ao soltar');
  advance(500); f.press(0); advance(900); f.release(0);
  assert.deepEqual(log, ['press'], 'nem curto nem 2×');
  advance(500); f.press(0); advance(1200);
  assert.deepEqual(log, ['press', 'extra']);
  f.release(0);
});

test('o tempo do 2× acompanha o de segurar; cancelar armado não dispara', () => {
  const { f, advance } = rig(); const log = [];
  f.holdMs = 400;
  f.actions = () => ({ hold: () => log.push('hold'), extra: () => log.push('extra') });
  f.press(3); advance(790); assert.deepEqual(log, []);
  advance(20); assert.deepEqual(log, ['extra']);
  f.release(3); advance(500);
  f.press(3); advance(500); f.cancelAll(); advance(2000); f.release(3);
  assert.deepEqual(log, ['extra']);
});

test('botão de valor: age ao pisar e repete enquanto fica pisado', () => {
  const { f, advance } = rig(); let n = 0;
  f.actions = () => ({ press: () => n++, repeat: true });
  f.press(2); assert.equal(n, 1, 'na hora');
  advance(590); assert.equal(n, 1, 'antes do tempo de segurar, só o primeiro');
  advance(10); assert.equal(n, 2);
  advance(360); assert.equal(n, 5, 'um passo a cada 120 ms');
  f.release(2); advance(1000); assert.equal(n, 5, 'soltou: para');
  f.press(2); f.release(2); assert.equal(n, 6);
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
