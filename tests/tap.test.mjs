// Tap: o tempo medido pelas pisadas e o que vai para a Nano.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TapTempo } from '../js/tap.js';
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

// ---- a Nano abre o afinador e a tela de tempo pelo próprio pedal (pedido do Jota, 18/12/2026) ----
test('Nano: tela de tempo aberta no pedal avisa a página, e fechada lá avisa de novo; nada vai para a Nano', () => {
  const { n, sent, stop } = rig();
  const seen = []; n.on('tempoScreen', on => seen.push(on));
  const hers = { active: true, global: false, tempo: 104, extClock: false, ...METRO_DEFAULT };
  n.onMessage(MSG.TempoScreen, Uint8Array.from(tempoScreen(hers)));
  assert.deepEqual(seen, [true]);
  assert.equal(n.state.tempo, 104);
  n.onMessage(MSG.TempoScreen, Uint8Array.from(tempoScreen({ ...hers, tempo: 98 }))); // tap no pedal: só o tempo muda
  assert.deepEqual(seen, [true], 'não avisa duas vezes');
  assert.equal(n.state.tempo, 98);
  n.onMessage(MSG.TempoScreen, Uint8Array.from(tempoScreen({ active: false })));
  assert.deepEqual(seen, [true, false]);
  n.closeTempo();
  assert.equal(sent.filter(m => m[0] === MSG.TempoScreen).length, 0, 'ela abriu e fechou sozinha: daqui não vai mensagem de tempo');
  stop();
});

test('Nano: ao sair da tela de tempo no pedal ela não escreve o campo 3 (falso): a 145 sem ele também fecha', () => {
  const { n, stop } = rig();
  const seen = []; n.on('tempoScreen', on => seen.push(on));
  const b = new Uint8Array(4); new DataView(b.buffer).setFloat32(0, 96, true);
  n.onMessage(MSG.TempoScreen, Uint8Array.from([0x2d, ...b])); // sem a tela aberta por ela: não é abrir nem fechar
  assert.deepEqual(seen, []);
  n.onMessage(MSG.TempoScreen, Uint8Array.from(tempoScreen({ active: true, global: false, tempo: 104, extClock: false, ...METRO_DEFAULT })));
  n.onMessage(MSG.TempoScreen, Uint8Array.from([0x2d, ...b])); // só o tempo, sem o campo 3
  assert.deepEqual(seen, [true, false]);
  assert.equal(n.state.tempo, 96);
  n.onMessage(MSG.TempoScreen, Uint8Array.from(tempoScreen({ active: true, global: false, tempo: 104, extClock: false, ...METRO_DEFAULT })));
  n.onMessage(MSG.TempoScreen, new Uint8Array(0)); // vazia
  assert.deepEqual(seen, [true, false, true, false]);
  // Tap aberto daqui: a mesma mensagem não fecha nada na página
  assert.equal(n.setTempo(110), '');
  n.onMessage(MSG.TempoScreen, new Uint8Array(0));
  assert.deepEqual(seen, [true, false, true, false]);
  assert.equal(n.tempoOpen, true);
  stop();
});

test('Nano: sair do Tap fecha a tela de tempo que o pedal abriu; a que foi aberta daqui não vira "aberta no pedal"', async () => {
  const { n, sent, stop } = rig();
  const seen = []; n.on('tempoScreen', on => seen.push(on));
  const hers = { active: true, global: false, tempo: 104, extClock: false, ...METRO_DEFAULT };
  n.onMessage(MSG.TempoScreen, Uint8Array.from(tempoScreen(hers)));
  assert.equal(n.setTempo(110), '');
  assert.equal(n.tempoIdle, null, 'aberta no pedal: não fecha sozinha depois de 5 s sem pisadas');
  sent.length = 0;
  n.closeTempo();
  assert.deepEqual(sent[0], [MSG.TempoScreen, [0x18, 0x00]]);
  n.onMessage(MSG.TempoScreen, Uint8Array.from([0x18, 0x00])); // a resposta dela ao fechar
  assert.deepEqual(seen, [true], 'fechada daqui: a página já saiu do Tap, não há o que avisar');
  // Tap aberto daqui: o aviso dela com a tela ativa é só a resposta, e o fechar dela não tira a página do Tap
  await wait(15);
  assert.equal(n.setTempo(120), '');
  await wait(15);
  n.onMessage(MSG.TempoScreen, Uint8Array.from(tempoScreen({ ...hers, tempo: 120 })));
  n.onMessage(MSG.TempoScreen, Uint8Array.from([0x18, 0x00]));
  assert.deepEqual(seen, [true]);
  // a ligação cai com a tela dela aberta: a página volta
  n.onMessage(MSG.TempoScreen, Uint8Array.from(tempoScreen(hers)));
  n.tempoLost();
  assert.deepEqual(seen, [true, true, false]);
  stop();
});

test('Nano: afinador aberto no pedal abre a tela (sem mandar nada) e as leituras passam; fechado lá, fecha', async () => {
  const { n, sent, stop } = rig();
  const seen = []; n.on('tunerOpen', () => seen.push('abre')); n.on('tuner', r => seen.push(r ? r.note : 'fecha'));
  const reading = Uint8Array.from([0x22, 1, 0x45, 0x2d, 0, 0, 0, 0, 0x38, 1]);
  n.onMessage(MSG.TunerMetering, reading);
  assert.deepEqual(seen, [], 'afinador fechado: leitura ignorada');
  n.onMessage(MSG.TunerMode, Uint8Array.from([0x20, 1, 0x38, 1])); // ligado, com mudo
  n.onMessage(MSG.TunerMode, Uint8Array.from([0x20, 1, 0x38, 1])); // repetido: nada
  assert.deepEqual(seen, ['abre']);
  assert.equal(n.state.tunerMuted, true);
  n.onMessage(MSG.TunerMetering, reading);
  assert.deepEqual(seen, ['abre', 'E']);
  assert.equal(sent.length, 0);
  n.onMessage(MSG.TunerMode, Uint8Array.from([0x20, 0]));
  assert.deepEqual(seen, ['abre', 'E', 'fecha']);
  // fechado daqui: um aviso de "ligado" que chega logo em seguida é atraso, não abre de novo
  n.onMessage(MSG.TunerMode, Uint8Array.from([0x20, 1]));
  n.tuner(false);
  assert.deepEqual(sent[0], [MSG.TunerMode, [0x20, 0]]);
  n.onMessage(MSG.TunerMode, Uint8Array.from([0x20, 1]));
  assert.equal(n.tunerOn, false);
  await wait(15);
  n.onMessage(MSG.TunerMode, Uint8Array.from([0x20, 1]));
  assert.equal(n.tunerOn, true, 'passado o tempo do eco, vale');
  stop();
});
