// Cenas: guardadas por preset, e a ordem que a Nano recebe ao trocar de cena.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Scenes, MAX_SCENES, sameScene, matchScene } from '../js/scenes.js';
import { NanoDemo } from '../js/nano.js';
import { MSG, fxBypass } from '../js/protocol.js';

function store() {
  const data = {};
  return { data, getItem: k => data[k] ?? null, setItem: (k, v) => { data[k] = String(v); } };
}

test('cenas: gravar, listar, renomear, regravar, mover e apagar', () => {
  const st = store(), s = new Scenes(st);
  assert.deepEqual(s.list(2, 'Crunch'), []);
  assert.equal(s.add(2, 'Crunch', [true, false, true, true, false]), 0);
  assert.equal(s.add(2, 'Crunch', [true, true, true, true, false]), 1);
  assert.deepEqual(s.list(2, 'Crunch').map(x => x.name), ['Cena 1', 'Cena 2']);
  assert.deepEqual(s.list(2, 'Crunch')[0].on, [1, 0, 1, 1, 0]);
  assert.ok(s.rename(2, 'Crunch', 1, '  Solo  '));
  assert.ok(!s.rename(2, 'Crunch', 1, '   '), 'nome vazio não vale');
  assert.ok(s.update(2, 'Crunch', 0, [false, false, false, false, false]));
  assert.ok(s.move(2, 'Crunch', 1, -1));
  const again = new Scenes(st); // o que ficou guardado
  assert.deepEqual(again.list(2, 'Crunch').map(x => x.name), ['Solo', 'Cena 1']);
  assert.deepEqual(again.list(2, 'Crunch')[1].on, [0, 0, 0, 0, 0]);
  assert.ok(again.remove(2, 'Crunch', 0));
  assert.equal(again.add(2, 'Crunch', [1, 1, 1, 1, 1]), 1);
  assert.equal(again.list(2, 'Crunch')[1].name, 'Cena 2');
  again.remove(2, 'Crunch', 0); again.remove(2, 'Crunch', 0);
  assert.equal(st.data.scenes, '{}');
});

test('cenas: preset trocado por outro (nome diferente) não herda as cenas; limite por preset', () => {
  const s = new Scenes(store());
  s.add(5, 'Clean', [1, 0, 0, 0, 0]);
  assert.deepEqual(s.list(5, 'Lead'), []);
  assert.equal(s.add(5, 'Lead', [0, 1, 0, 0, 0]), 0, 'as novas tomam o lugar');
  assert.deepEqual(s.list(5, 'Clean'), []);
  for (let i = 1; i < MAX_SCENES; i++) assert.equal(s.add(5, 'Lead', [i & 1, i & 2, i & 4, 0, 0]), i);
  assert.equal(s.add(5, 'Lead', [1, 1, 1, 1, 1]), -1);
});

test('cenas: o padrão do preset fica guardado junto das cenas dele', () => {
  const st = store(), s = new Scenes(st);
  assert.equal(s.base(3, 'Clean'), null);
  assert.ok(!s.setBase(3, 'Clean', [1, 0, 1, 0, 0]), 'preset sem cenas não guarda padrão');
  s.add(3, 'Clean', [1, 1, 1, 0, 0]);
  assert.ok(s.setBase(3, 'Clean', [true, false, true, false, false]));
  assert.ok(!s.setBase(3, 'Clean', [1, 0, 1, 0, 0]), 'igual ao guardado: não regrava');
  assert.deepEqual(new Scenes(st).base(3, 'Clean'), [1, 0, 1, 0, 0]);
  assert.equal(s.base(3, 'Outro'), null, 'preset trocado por outro: padrão antigo não vale');
  assert.ok(s.setBase(3, 'Clean', [0, 0, 1, 0, 0]), 'preset regravado na Nano de outro jeito');
  assert.deepEqual(s.list(3, 'Clean').length, 1);
});

test('Nano: aprende o padrão do preset quando o vê sem alteração; recarregar pede o mesmo preset', () => {
  const n = new NanoDemo(), sent = [];
  n.send = (type, payload) => sent.push([type, [...payload]]);
  n.status = 'synced'; n.state.namesLoaded = true;
  const state = (fx, dirty) => Uint8Array.from([0x68, 2, ...(dirty ? [0xc8, 2, 1] : []), 0xfa, 1, 5, ...fx.map(on => (on ? 0 : 1)), 0x80, 3, 27]);
  n.onMessage(MSG.StateResponse, state([true, false, true, false, false], false));
  assert.equal(n.state.preset, 3);
  assert.deepEqual(n.state.baseFx, [true, false, true, false, false]);
  n.onMessage(MSG.StateResponse, state([false, false, true, false, false], true)); // efeito desligado: alterado
  assert.deepEqual(n.state.baseFx, [true, false, true, false, false], 'alterado não muda o padrão');
  sent.length = 0;
  assert.ok(n.reloadPreset());
  assert.equal(sent[0][0], MSG.SetPresetSlots);
  assert.ok(n.fxStale, 'até a Nano responder, os efeitos na tela não valem');
  assert.deepEqual(n.state.baseFx, [true, false, true, false, false], 'mesmo preset: o padrão continua');
  clearTimeout(n.replyTimer);
  n.setPreset(7);
  assert.equal(n.state.baseFx, null, 'outro preset: padrão ainda desconhecido');
  clearTimeout(n.replyTimer);
});

test('cenas: guardado estragado vira lista vazia', () => {
  const st = store(); st.data.scenes = '{isso não é JSON';
  assert.deepEqual(new Scenes(st).list(1, 'x'), []);
});

test('cenas: comparar só as posições que têm efeito', () => {
  assert.ok(sameScene([1, 0, 1, 0, 0], [true, false, true, false, true], [27, 5001, 7022, 6004, 0]));
  assert.ok(!sameScene([1, 0, 1, 0, 0], [true, false, true, false, true], [27, 5001, 7022, 6004, 8003]));
  assert.ok(!sameScene([1, 0, 1, 0, 0], null));
  const list = [{ on: [1, 1, 0, 0, 0] }, { on: [0, 1, 1, 0, 0] }];
  assert.equal(matchScene(list, [false, true, true, false, false], null), 1);
  assert.equal(matchScene(list, [true, true, true, false, false], null), -1);
  assert.equal(matchScene(list, null), -1);
});

test('Nano: trocar de cena manda só o que muda, só em posições com efeito, e confere depois', () => {
  const n = new NanoDemo(), sent = [];
  n.send = (type, payload) => sent.push([type, [...payload]]);
  n.status = 'synced';
  n.state.fxOn = [true, false, true, true, false];
  n.state.fxType = [27, 5001, 0, 6004, 8003];
  assert.equal(n.setFx([false, false, false, true, true]), 2); // posição 3 (índice 2) está vazia: fica como está
  assert.deepEqual(sent.slice(0, 2), [[MSG.Bypass, fxBypass(0, false)], [MSG.Bypass, fxBypass(4, true)]]);
  assert.equal(sent[2][0], MSG.StateRequest);
  assert.equal(sent.length, 3);
  assert.deepEqual(n.state.fxOn, [false, false, true, true, true]);
  assert.equal(n.status, 'syncing', 'nada de SYNC antes de a Nano confirmar');
  clearTimeout(n.replyTimer);
  sent.length = 0;
  assert.equal(n.setFx([false, false, false, true, true]), 0);
  assert.equal(sent.length, 0, 'cena igual ao que já está: nada é enviado');
  n.fxStale = true; // preset acabou de mudar e os efeitos ainda não chegaram
  assert.equal(n.setFx([true, true, true, true, true]), 0);
  assert.equal(sent.length, 0);
});
