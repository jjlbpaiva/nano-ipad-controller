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
