// Bytes esperados gerados com o nano_state.c original (DrD85, commit 7e19f2a) compilado em C.
import test from 'node:test';
import assert from 'node:assert/strict';
import { frame, Reassembler, parseState, parseTuner, presetChange, fxBypass, tunerMode, fullStateRequest,
  currentStateRequest, parsePresetChange, MSG, AMP, ampKnob, fxParam, fxParamsRequest, parseFxParams,
  tempoScreen, parseTempo, METRO_DEFAULT } from '../js/protocol.js';

const hex = a => Buffer.from(Uint8Array.from(a)).toString('hex');
const SLOTS = [0, 5, 12, 40];

test('pedidos iguais aos do C de referência', () => {
  assert.equal(hex(presetChange(13, SLOTS)), '1800200c28ffffffffffffffffff0130ffffffffffffffffff0138ffffffffffffffffff0140ffffffffffffffffff014802');
  assert.equal(hex(presetChange(64, SLOTS)), '1800203f28ffffffffffffffffff0130ffffffffffffffffff0138ffffffffffffffffff0140ffffffffffffffffff014804');
  assert.equal(hex(fxBypass(2, true)), '080118062000');
  assert.equal(hex(fxBypass(4, false)), '080118082001');
  assert.equal(hex(tunerMode(true, 440, false)), '20012d0000dc4330013800');
  assert.equal(hex(tunerMode(false)), '2000');
  assert.equal(hex(fullStateRequest()), '0803');
  assert.equal(hex(currentStateRequest()), '0803180120012801');
});

test('quadro e remontagem em vários pacotes', () => {
  const f = frame(MSG.StateRequest, [8, 3]);
  assert.equal(hex(f), '06c0080301000000');
  const r = new Reassembler();
  const msg = r.push(f);
  assert.equal(msg.type, 1); assert.equal(hex(msg.payload), '0803');
  // mensagem longa em 3 pacotes: 0x40 no primeiro, 0x80 no último
  const body = [...Array(300).keys()].map(i => i & 0x7f);
  const full = [...body, 2, 0, 0, 0];
  assert.equal(r.push(Uint8Array.from([0, 0x40, ...full.slice(0, 100)])), null);
  assert.equal(r.push(Uint8Array.from([0, 0x00, ...full.slice(100, 200)])), null);
  const m = r.push(Uint8Array.from([0, 0x80, ...full.slice(200)]));
  assert.equal(m.type, 2); assert.equal(m.payload.length, 300);
  assert.equal(r.push(Uint8Array.from([0, 0x00, 1, 2])), null, 'pacote do meio sem começo é ignorado');
});

test('estado: preset, efeitos, modelos, nomes, alterado', () => {
  const enc = s => [...new TextEncoder().encode(s)];
  const tag = (field, wire) => { const v = (field << 3) | wire; return v > 127 ? [(v & 0x7f) | 0x80, v >> 7] : [v]; };
  const sub = (field, inner, s) => [...tag(field, 2), enc(s).length + 2, (inner << 3) | 2, enc(s).length, ...enc(s)];
  const p = [
    13 << 3, 12,                       // preset 13
    ...tag(41, 0), 1,                      // alterado
    ...tag(24, 2), 14, ...enc('2.3.0+05c36621'),
    ...tag(31, 2), 5, 0, 1, 0, 0, 1,   // 0 = ligado
    ...tag(48, 0), 27,                   // campo 48 (Pre 1) = Green 808
    ...tag(50, 0), 0xfe, 0x36,            // campo 50 (Post 1) = 7038? (varint)
    ...sub(32, 2, 'Plexi'), ...sub(33, 2, 'V30 4x12'),
    ...sub(18, 1, 'Clean'), ...sub(18, 1, 'Lead'),
  ];
  const s = parseState(Uint8Array.from(p));
  assert.ok(s.complete);
  assert.equal(s.preset, 13);
  assert.equal(s.dirty, true);
  assert.equal(s.firmware, '2.3.0+05c36621');
  assert.deepEqual(s.fxOn, [true, false, true, true, false]);
  assert.equal(s.fxType[0], 27);
  assert.equal(s.fxType[2], 0x7e | (0x36 << 7));
  assert.equal(s.capture, 'Plexi'); assert.equal(s.cab, 'V30 4x12');
  assert.equal(s.names.length, 64); assert.equal(s.names[1], 'Lead'); assert.equal(s.names[2], '');
  assert.equal(parseState(Uint8Array.from(p.slice(0, -3))).complete, false, 'cortado = incompleto');
  assert.equal(parseState(Uint8Array.from([])).preset, 1, 'preset 1 vem sem o campo 13');
});

test('troca feita no pedal e afinador', () => {
  const c = parsePresetChange(Uint8Array.from([0x18, 0, 0x20, 7, 0x28, 0, 0x30, 5, 0x38, 12, 0x40, 40, 0x48, 4]));
  assert.equal(c.preset, 8); assert.deepEqual(c.slots, SLOTS);
  const b = new Uint8Array(4); new DataView(b.buffer).setFloat32(0, -12.5, true);
  const t = parseTuner(Uint8Array.from([0x22, 2, 0x41, 0x23, 0x2d, ...b, 0x38, 0]));
  assert.equal(t.note, 'A#'); assert.equal(t.cents, -12.5); assert.equal(t.valid, true);
});

test('Nano simulada gera um estado que a leitura entende', async () => {
  const { NanoDemo } = await import('../js/nano.js');
  const d = new NanoDemo();
  d.fake.preset = 21;
  const s = parseState(Uint8Array.from(d.encodeState(true)));
  assert.ok(s.complete);
  assert.equal(s.preset, 21);
  assert.deepEqual(s.fxType, [27, 5001, 7022, 6004, 8003]);
  assert.equal(s.names[0], 'Clean Strat');
  assert.equal(s.firmware, '2.3.0+DEMO');
});

test('atualização: versões iguais no app e no sw.js, e todo arquivo js está na relação baixada', async () => {
  const { readFile, readdir } = await import('node:fs/promises');
  const at = f => new URL('../' + f, import.meta.url);
  const app = await readFile(at('js/app.js'), 'utf8'), sw = await readFile(at('sw.js'), 'utf8');
  assert.equal(sw.match(/nano-stage-v(\d+)/)[1], app.match(/const VERSION = (\d+)/)[1]);
  const files = [...sw.match(/FILES = \[([\s\S]*?)\]/)[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
  for (const f of await readdir(at('js'))) assert.ok(files.includes('js/' + f), f);
});

test('Edição Rápida: mensagens de valor iguais às do C de referência', () => {
  assert.equal(hex(ampKnob(AMP.gain, 128)), '18002080012800');
  assert.equal(hex(ampKnob(AMP.level, 255)), '180120ff012800');
  assert.equal(hex(ampKnob(AMP.level, 0)), '180120002800');
  assert.equal(hex(ampKnob(AMP.level, 999)), '180120ff012800', 'nunca passa de 255');
  assert.equal(hex(fxParam(3, 0, 0.25)), '0801180320002d0000803e');
  assert.equal(hex(fxParam(4, 5, 0.2238)), '0801180420052dd42b653e');
  assert.equal(hex(fxParamsRequest(2)), '08031802');
  assert.equal(MSG.FxParamsRequest, 137); assert.equal(MSG.FxParamsResponse, 138);
});

test('Edição Rápida: Gain/Level do estado (campos 3-7) e valores de um efeito (138)', () => {
  const s = parseState(Uint8Array.from([0x18, 0x80, 0x01, 0x20, 0xff, 0x01, 0x28, 0x07, 0x68, 0x02])); // mesmo quadro dado ao C: 128 255 7
  assert.deepEqual(s.amp, [128, 255, 7, 0, 0]);
  assert.equal(s.preset, 3);
  assert.deepEqual(parseState(Uint8Array.from([0x68, 0x02])).amp, [0, 0, 0, 0, 0], 'campo que vale 0 não vem');
  const b = new Uint8Array(12); const v = new DataView(b.buffer);
  v.setFloat32(0, 0.25, true); v.setFloat32(4, 1, true); v.setFloat32(8, 0, true);
  assert.deepEqual(parseFxParams(Uint8Array.from([0x08, 6, 0x22, 12, ...b])), [0.25, 1, 0]);
  assert.deepEqual(parseFxParams(Uint8Array.from([0x08, 6])), []);
});

test('Tap: mensagem de tempo (145) igual à do C de referência', () => {
  assert.equal(MSG.TempoScreen, 145);
  const base = { active: true, global: false, tempo: 120, extClock: false, ...METRO_DEFAULT };
  assert.equal(hex(tempoScreen(base)), '180120002d0000f04230003d000000004001480250005800', 'abrir com 120 BPM, metrônomo como o aplicativo começa');
  assert.equal(hex(tempoScreen({ ...base, tempo: 97.5, global: true })), '180120012d0000c34230003d000000004001480250005800');
  const metro = { ...base, tempo: 240, global: true, muted: false, volumeDb: -6.5, timeSig: 13, noteLen: 2, sound: 1 };
  assert.equal(hex(tempoScreen(metro)), '180120012d0000704330003d0000d0c04000480d50025801');
  assert.equal(hex(tempoScreen({ active: false })), '1800', 'fechar manda só { 3: false }');
  // a mesma mensagem lida de volta, como o C a lê
  assert.deepEqual(parseTempo(Uint8Array.from(tempoScreen(metro))),
    { active: true, hasScreen: true, global: true, tempo: 240, extClock: false, volumeDb: -6.5, hasVolume: true, muted: false, timeSig: 13, noteLen: 2, sound: 1 });
  assert.equal(parseTempo(Uint8Array.from([0x18, 0x00])).hasVolume, false);
});

test('Tap: tempo, global e clock externo no estado (campos 56, 55, 61)', () => {
  // mesmo quadro dado ao C: tempo 97.5, global 1, clock 1
  const s = parseState(Uint8Array.from([0xb8, 0x03, 0x01, 0xc5, 0x03, 0x00, 0x00, 0xc3, 0x42, 0xe8, 0x03, 0x01, 0x68, 0x02]));
  assert.deepEqual([s.tempo, s.tempoGlobal, s.extClock, s.preset], [97.5, true, true, 3]);
  const none = parseState(Uint8Array.from([0x68, 0x02]));
  assert.deepEqual([none.tempo, none.tempoGlobal, none.extClock], [null, false, false], 'sem o campo, a página não inventa um tempo');
  const b = new Uint8Array(4); new DataView(b.buffer).setFloat32(0, 5, true);
  assert.equal(parseState(Uint8Array.from([0xc5, 0x03, ...b])).tempo, null, 'fora de 20-400 não vale, como no C');
});
