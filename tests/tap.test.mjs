// Tap: o tempo medido pelas pisadas e o que vai para a Nano.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TapTempo, bpmText } from '../js/tap.js';
import { NanoDemo } from '../js/nano.js';
import { MSG, tempoScreen, METRO_DEFAULT } from '../js/protocol.js';

const wait = ms => new Promise(r => setTimeout(r, ms));

test('pisadas: média dos últimos intervalos, uma casa decimal, 40 a 240 BPM', () => {
  const t = new TapTempo();
  assert.equal(t.tap(0), null, 'a primeira pisada só marca o começo');
  assert.equal(t.tap(500), 120);
  assert.equal(t.tap(1000), 120);
  assert.equal(t.tap(1520), 118.4, 'média de 500, 500 e 520 ms');
  assert.equal(t.tap(4000), null, 'pausa de mais de 2 s: começa de novo');
  assert.equal(t.tap(4615), 97.6);
  const fast = new TapTempo(); fast.tap(0);
  assert.equal(fast.tap(200), null, '300 BPM: fora da faixa');
  const slow = new TapTempo(); slow.tap(0);
  assert.equal(slow.tap(1900), null, '31,6 BPM: fora da faixa');
  const many = new TapTempo();
  for (let i = 0; i < 8; i++) many.tap(i * 1000);       // 60 BPM
  assert.equal(many.tap(7000 + 500), 66.7, 'só as 6 últimas pisadas contam: 4 × 1000 + 500 ms');
  assert.equal(bpmText(120), '120'); assert.equal(bpmText(97.5), '97.5'); assert.equal(bpmText(119.96), '120');
});

function rig(firmware = '2.3.0+abc') {
  const n = new NanoDemo(), sent = [];
  n.send = (type, payload) => sent.push([type, [...payload]]);
  Object.assign(n.ms, { confirm: 20, echo: 10 });
  n.status = 'synced'; n.state.namesLoaded = true; n.state.preset = 1; n.state.firmware = firmware; n.state.tempo = 120;
  const stop = () => { n.tempoLost(); clearTimeout(n.replyTimer); };
  return { n, sent, stop };
}
// estado com o tempo no campo 56 (e 55 = global)
const state = (bpm, global = false) => { const b = new Uint8Array(4); new DataView(b.buffer).setFloat32(0, bpm, true); return Uint8Array.from([...(global ? [0xb8, 0x03, 0x01] : []), 0xc5, 0x03, ...b, 0xfa, 1, 5, 0, 0, 0, 0, 0]); };

test('Nano: o tempo novo vai na mensagem inteira, aparece na hora e o estado relido confirma', async () => {
  const { n, sent, stop } = rig();
  assert.equal(n.setTempo(97.5), '');
  assert.deepEqual(sent, [[MSG.TempoScreen, tempoScreen({ active: true, global: false, tempo: 97.5, extClock: false, ...METRO_DEFAULT })]]);
  assert.deepEqual([n.state.tempo, n.state.tempoPending, n.state.dirty], [97.5, true, true], 'tempo do preset: o preset fica alterado');
  n.onMessage(MSG.StateResponse, state(120)); // um estado que já estava a caminho: o valor local é o mais novo
  assert.equal(n.state.tempo, 97.5);
  await wait(40);
  assert.equal(sent[1][0], MSG.StateRequest, 'sem pisar mais: relê para confirmar');
  n.onMessage(MSG.StateResponse, state(97.5));
  assert.deepEqual([n.state.tempo, n.state.tempoPending], [97.5, false]);
  sent.length = 0;
  n.closeTempo();
  assert.deepEqual(sent[0], [MSG.TempoScreen, [0x18, 0x00]], 'ao sair, fecha a tela de tempo que abriu');
  n.closeTempo();
  assert.equal(sent.filter(m => m[0] === MSG.TempoScreen).length, 1, 'só uma vez');
  stop();
});

test('Nano: sem Tap, sair não manda nada; firmware antigo e clock externo não mandam', () => {
  const { n, sent, stop } = rig();
  n.closeTempo();
  assert.equal(sent.length, 0);
  n.state.extClock = true;
  assert.equal(n.setTempo(100), 'clock');
  n.state.extClock = false;
  assert.equal(n.setTempo(300), 'range');
  n.status = 'error';
  assert.equal(n.setTempo(100), 'offline');
  assert.equal(sent.length, 0);
  stop();
  const old = rig('2.2.1+abc');
  assert.equal(old.n.setTempo(100), 'firmware');
  assert.equal(rig('').n.setTempo(100), 'firmware', 'versão desconhecida: não manda');
  assert.equal(old.sent.length, 0);
});

test('Nano: tempo global não marca o preset; o metrônomo que a Nano informou vai de volta igual', () => {
  const { n, sent, stop } = rig();
  n.onMessage(MSG.StateResponse, state(110, true));
  assert.deepEqual([n.state.tempo, n.state.tempoGlobal], [110, true]);
  // a Nano abriu a tela de tempo dela e contou o metrônomo: ligado, −6.5 dB, 6/8 (13), 1/8T (2), Digital (1)
  const hers = { active: true, global: true, tempo: 112, extClock: false, muted: false, volumeDb: -6.5, timeSig: 13, noteLen: 2, sound: 1 };
  n.onMessage(MSG.TempoScreen, Uint8Array.from(tempoScreen(hers)));
  assert.equal(n.state.tempo, 112);
  n.state.dirty = false; sent.length = 0;
  assert.equal(n.setTempo(90), '');
  assert.deepEqual(sent[0][1], tempoScreen({ ...hers, tempo: 90 }));
  assert.equal(n.state.dirty, false);
  stop();
});
