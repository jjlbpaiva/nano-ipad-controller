// Morph: passagem gradual entre cenas. A conta (js/morph.js), os tempos guardados na cena e o que vai para a Nano.
import test from 'node:test';
import assert from 'node:assert/strict';
import { GLIDES, glideMs, glideCode, glidePlan, glideAt, laneValue, MAX_MS } from '../js/morph.js';
import { Scenes } from '../js/scenes.js';
import { NanoDemo } from '../js/nano.js';
import { MSG } from '../js/protocol.js';

const near = (a, b) => Math.abs(a - b) < 1e-6;
// Modelos da demonstração: 27 overdrive, 5001 compressor, 7022 chorus (índice 3 = lista "Mode"), 6004 delay, 8003 reverb.
const TYPES = [27, 5001, 7022, 6004, 8003];

test('tempo da passagem: segundos, compassos no BPM da Nano, e o que não vale', () => {
  assert.equal(glideMs('', 120), 0);
  assert.equal(glideMs('2s', 0), 2000);
  assert.equal(glideMs('1c', 120), 2000, 'um compasso de 4 tempos a 120 BPM');
  assert.equal(glideMs('2c', 90), 2 * 4 * 60000 / 90);
  assert.equal(glideMs('1c', 0), 2000, 'sem o tempo da Nano conta a 120 BPM');
  assert.equal(glideMs('4c', 20), MAX_MS, 'nunca mais que o limite');
  assert.equal(glideMs('3s', 120), 0, 'código fora da lista: na hora');
  assert.equal(glideMs(undefined, 120), 0);
  for (const [code] of GLIDES) assert.ok(code === '' || glideMs(code, 100) > 0);
});

test('qual tempo vale: o "chega" da cena de destino; para o padrão, o "sai" da cena em uso', () => {
  const list = [{ gin: '2s', gout: '1c' }, {}, { gin: '4c' }];
  assert.equal(glideCode(list, 0, 1), '2s');
  assert.equal(glideCode(list, 2, 1), '2s', 'de outra cena: o chega do destino');
  assert.equal(glideCode(list, 1, 0), '1c');
  assert.equal(glideCode(list, 2, 0), '', 'cena sem tempo de saída: na hora');
  assert.equal(glideCode(list, -1, 0), '', 'sem saber de onde sai, o padrão entra na hora');
  assert.equal(glideCode(list, 0, 2), '');
  assert.equal(glideCode(list, 1, 3), '4c');
});

test('plano: desliza só o contínuo; efeito que liga parte do gravado; o que desliga volta ao gravado', () => {
  const live = { '3:0': 0.2, '3:1': 0.3, '2:0': 0.5, '2:3': 0, '0:0': 0.4 };
  const plan = glidePlan({
    nowOn: [true, false, true, true, false], targetOn: [false, false, true, true, true], types: TYPES,
    targets: [
      { slot: 0, index: 0, value: 0.4, base: 0.6 },   // overdrive sai: volta ao gravado antes de desligar
      { slot: 2, index: 0, value: 0.5, base: 0.5 },   // igual: nada a deslizar
      { slot: 2, index: 3, value: 1, base: 0 },       // lista de opções: troca na chegada
      { slot: 3, index: 0, value: 0.6, base: 0.2 },   // delay Mix
      { slot: 3, index: 1, value: 0.9, base: 0.3 },   // delay Feedback
      { slot: 4, index: 0, value: 0.7, base: 0.25 },  // reverb liga: parte do gravado
      { slot: 4, index: 1, value: 0.8, base: undefined }, // gravado desconhecido: entra na chegada
      { slot: 1, index: 0, value: 0.9, base: 0.1 },   // desligado nas duas pontas: não se mexe
    ],
    fromOf: (slot, index) => live[slot + ':' + index],
    amp: [100, 120, 128, 128, 128], ampTargets: { 0: 160, 1: 120 },
  });
  assert.deepEqual(plan.first, [true, false, true, true, true], 'durante a passagem ficam ligados os das duas pontas');
  assert.deepEqual(plan.lanes, [
    { kind: 'fx', slot: 0, index: 0, from: 0.4, to: 0.6 },
    { kind: 'fx', slot: 3, index: 0, from: 0.2, to: 0.6 },
    { kind: 'fx', slot: 3, index: 1, from: 0.3, to: 0.9 },
    { kind: 'fx', slot: 4, index: 0, from: 0.25, to: 0.7 },
    { kind: 'amp', knob: 0, from: 100, to: 160 },
  ]);
  assert.ok(near(laneValue(plan.lanes[1], 0.5), 0.4));
  assert.equal(laneValue(plan.lanes[4], 0.5), 130);
  assert.equal(laneValue(plan.lanes[4], 2), 160, 'nunca passa da chegada');
});

test('plano: trocando a captura, os botões dela não deslizam; valor de partida desconhecido também não', () => {
  const plan = glidePlan({ nowOn: [0, 0, 0, 1, 0], targetOn: [0, 0, 0, 1, 0], types: TYPES, targets: [{ slot: 3, index: 0, value: 0.6, base: 0.2 }],
    fromOf: () => undefined, amp: [100, 120, 128, 128, 128], ampTargets: { 0: 160 }, blocksChange: true });
  assert.deepEqual(plan.lanes, []);
});

test('ponto a ponto: só sai o que andou, e a chegada fecha no valor exato', () => {
  const plan = { first: [], lanes: [{ kind: 'fx', slot: 3, index: 0, from: 0.2, to: 0.6 }, { kind: 'amp', knob: 0, from: 100, to: 102 }] };
  const last = [];
  assert.deepEqual(glideAt(plan, 0, last), { fx: [], amp: [] }, 'na partida nada mudou');
  let out = glideAt(plan, 0.25, last);
  assert.ok(near(out.fx[0].value, 0.3));
  assert.deepEqual(out.amp, [[0, 101]]);
  assert.deepEqual(glideAt(plan, 0.251, last), { fx: [], amp: [] }, 'quase o mesmo ponto: nada');
  out = glideAt(plan, 1, last);
  assert.ok(near(out.fx[0].value, 0.6));
  assert.deepEqual(out.amp, [[0, 102]]);
  // Pedal: não se sabe de onde parte, então o primeiro ponto vai inteiro, mesmo sendo o da partida.
  out = glideAt(plan, 0, [], true);
  assert.equal(out.fx.length, 1); assert.deepEqual(out.amp, [[0, 100]]);
});

test('cena guarda os tempos de passagem, e regravar a cena não os apaga', () => {
  const data = {}, st = { getItem: k => data[k] ?? null, setItem: (k, v) => { data[k] = String(v); } };
  const s = new Scenes(st);
  s.add(1, 'Clean', [1, 0, 1, 0, 0]);
  assert.ok(s.setGlide(1, 'Clean', 0, 'in', '2c'));
  assert.ok(s.setGlide(1, 'Clean', 0, 'out', '1s'));
  assert.ok(!s.setGlide(1, 'Clean', 0, 'in', 'já'), 'código estranho não entra');
  assert.ok(!s.setGlide(1, 'Clean', 5, 'in', '1s'));
  s.update(1, 'Clean', 0, [1, 1, 1, 0, 0]);
  const again = new Scenes(st).list(1, 'Clean')[0];
  assert.deepEqual([again.gin, again.gout], ['2c', '1s']);
  s.setGlide(1, 'Clean', 0, 'in', '');
  assert.equal(new Scenes(st).list(1, 'Clean')[0].gin, undefined, 'na hora = nada guardado');
});

test('Nano: um ponto da passagem manda só os valores, sem pedir o estado; efeito desligado não recebe valor', () => {
  const n = new NanoDemo(), sent = [];
  n.send = (type, payload) => sent.push([type, [...payload]]);
  n.status = 'synced'; n.state.namesLoaded = true; n.state.preset = 5;
  n.state.fxOn = [true, false, true, true, true]; n.state.fxType = [...TYPES]; n.state.amp = [100, 120, 128, 128, 128];
  assert.equal(n.backlog, 0);
  const count = n.glideStep([{ slot: 3, index: 0, value: 0.31 }, { slot: 1, index: 0, value: 0.5 }, { slot: 3, index: 1, value: 2 }], [[0, 110], [1, 120], [2, 999]]);
  assert.equal(count, 2, 'um valor de efeito e um botão: o desligado, o fora de faixa e o que não mudou ficam de fora');
  assert.deepEqual(sent.map(m => m[0]), [MSG.Value, MSG.FxValue], 'nenhum pedido de estado no meio da passagem');
  assert.equal(n.state.amp[0], 110);
  assert.ok(near(n.knownValue(3, 0), 0.31));
  assert.equal(n.state.dirty, true);
  sent.length = 0;
  assert.equal(n.glideStep([{ slot: 3, index: 0, value: 0.31 }], [[0, 110]]), 0, 'o mesmo ponto de novo: nada a mandar');
  assert.equal(sent.length, 0);
  n.valuesLost(); clearTimeout(n.replyTimer);
});
