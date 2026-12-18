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
  for (const bad of ['7', '"texto"', '[1,2]', 'null', 'true']) { // JSON válido, mas não uma relação de presets
    st.data.scenes = bad;
    const s = new Scenes(st);
    assert.deepEqual(s.list(1, 'x'), []);
    assert.equal(s.add(1, 'x', [true, false, true, false, false]), 0, 'e dá para gravar por cima');
    assert.equal(new Scenes(st).list(1, 'x').length, 1);
  }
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

// Defeito visto pelo Jota na Nano (18/12/2026): as cenas trocavam na tela e nada chegava ao pedal. A Nano responde
// o estado pedido logo depois de um liga/desliga ainda com "sem alteração" (o aviso 115 vem depois; docs/09 do
// projeto anterior), e a página tomava esse estado, já mexido, como o padrão do preset.
test('Nano: estado lido logo depois de mexer num efeito vem "sem alteração" e não vira o padrão do preset', () => {
  const n = new NanoDemo(), sent = [];
  n.send = (type, payload) => sent.push([type, [...payload]]);
  n.status = 'synced'; n.state.namesLoaded = true;
  const state = (on, dirty) => Uint8Array.from([0x68, 2, ...(dirty ? [0xc8, 2, 1] : []), 0xfa, 1, 5, on ? 0 : 1, 1, 1, 1, 1, 0x80, 3, 27]);
  const base = [true, false, false, false, false], scene = [false, false, false, false, false];
  n.onMessage(MSG.StateResponse, state(true, false));
  assert.deepEqual(n.state.baseFx, base, 'ao conectar, sem alteração: é o padrão');
  // cena: desliga o efeito; a Nano confirma o efeito desligado, ainda sem a marca de alterado
  assert.equal(n.setFx(scene), 1);
  n.onMessage(MSG.StateResponse, state(false, false));
  assert.deepEqual(n.state.baseFx, base, 'o padrão continua o do preset gravado');
  n.onMessage(MSG.DirtyChanged, Uint8Array.from([0x18, 1]));
  assert.ok(n.state.dirty);
  // de volta ao padrão: tem de sair o comando
  sent.length = 0;
  assert.equal(n.setFx(n.state.baseFx), 1);
  assert.deepEqual(sent[0], [MSG.Bypass, fxBypass(0, true)]);
  n.onMessage(MSG.StateResponse, state(true, true)); // a marca também demora a sair
  n.onMessage(MSG.DirtyChanged, new Uint8Array());
  assert.ok(!n.state.dirty);
  // e de novo para a cena
  sent.length = 0;
  assert.equal(n.setFx(scene), 1);
  assert.deepEqual(sent[0], [MSG.Bypass, fxBypass(0, false)]);
  n.onMessage(MSG.StateResponse, state(false, false));
  assert.deepEqual(n.state.baseFx, base);
  // efeito mexido no próprio pedal: a mesma coisa
  n.onMessage(MSG.Bypass, Uint8Array.from(fxBypass(0, true)));
  n.onMessage(MSG.Bypass, Uint8Array.from(fxBypass(0, false)));
  n.onMessage(MSG.StateResponse, state(false, false));
  assert.deepEqual(n.state.baseFx, base);
  clearTimeout(n.replyTimer);
});

test('Nano: preset carregado de novo é o padrão, diga o que disser a marca de alterado; gravar também', () => {
  const n = new NanoDemo(), sent = [];
  n.send = (type, payload) => sent.push([type, [...payload]]);
  n.status = 'synced'; n.state.namesLoaded = true;
  const state = (on, dirty) => Uint8Array.from([0x68, 2, ...(dirty ? [0xc8, 2, 1] : []), 0xfa, 1, 5, on ? 0 : 1, 1, 1, 1, 1, 0x80, 3, 27]);
  n.onMessage(MSG.StateResponse, state(false, true)); // a página abriu com o preset já alterado
  assert.equal(n.state.baseFx, null, 'alterado: não se sabe o padrão');
  assert.ok(n.reloadPreset());
  n.onMessage(MSG.StateResponse, state(false, true)); // resposta de um pedido anterior, que chega antes do aceite
  assert.equal(n.state.baseFx, null, 'antes de a Nano aceitar a carga, nada se aprende');
  n.onMessage(MSG.SetPresetSlotsResponse, Uint8Array.from([0x20, 1]));
  n.onMessage(MSG.StateResponse, state(true, true));
  assert.deepEqual(n.state.baseFx, [true, false, false, false, false], 'depois da carga: é o que está gravado');
  // mexido e gravado: o gravado passa a ser o padrão
  n.toggleFx(0);
  n.onMessage(MSG.StateResponse, state(false, false));
  assert.deepEqual(n.state.baseFx, [true, false, false, false, false]);
  n.onMessage(MSG.DirtyChanged, Uint8Array.from([0x18, 1]));
  clearTimeout(n.replyTimer); n.replyTimer = null; n.status = 'synced';
  assert.equal(n.savePreset(), '');
  n.onMessage(MSG.DirtyChanged, new Uint8Array());
  assert.deepEqual(n.state.baseFx, [false, false, false, false, false]);
  // preset trocado no pedal: o estado seguinte é o padrão do novo
  n.onMessage(MSG.SetPresetSlots, Uint8Array.from([0x20, 2]));
  n.onMessage(MSG.StateResponse, state(true, false));
  assert.deepEqual(n.state.baseFx, [true, false, false, false, false]);
  clearTimeout(n.replyTimer); clearTimeout(n.saveTimer); clearTimeout(n.saveRead);
});

test('cenas: os padrões guardados podem ser esquecidos de uma vez (os aprendidos errado antes da correção)', () => {
  const st = store(), s = new Scenes(st);
  s.add(3, 'Clean', [1, 1, 1, 0, 0]); s.setBase(3, 'Clean', [1, 1, 1, 0, 0]);
  s.add(9, 'Lead', [0, 1, 0, 0, 0]);
  assert.equal(s.dropBases(), 1);
  assert.equal(new Scenes(st).base(3, 'Clean'), null);
  assert.equal(new Scenes(st).list(3, 'Clean').length, 1, 'as cenas ficam');
  assert.equal(s.dropBases(), 0);
});

// ---------- cenas com valores de efeito (pedido do Jota, 18/12/2026) ----------
import { sameFx, countFx, sceneTargets, baseComplete } from '../js/scenes.js';
import { fxParam, fxParamsRequest } from '../js/protocol.js';
import { FX_PARAMS } from '../js/fx-params.js';

test('cenas: guardam os valores mexidos, por modelo, e o valor gravado de cada um', () => {
  const st = store(), s = new Scenes(st);
  const fx = { 3: { t: 6004, v: { 0: 0.6, 2: 0.25 } }, 4: { t: 8003, v: {} }, 9: { t: 1, v: { 0: 0.5 } }, 1: { t: 5, v: { 0: 7, x: 0.1 } } };
  assert.equal(s.add(2, 'Crunch', [1, 0, 0, 1, 0], '', fx), 0);
  assert.deepEqual(s.list(2, 'Crunch')[0].fx, { 3: { t: 6004, v: { 0: 0.6, 2: 0.25 } } }, 'só o que é válido fica');
  assert.equal(s.add(2, 'Crunch', [1, 1, 0, 1, 0]), 1);
  assert.equal(s.list(2, 'Crunch')[1].fx, undefined);
  assert.ok(s.setBaseValues(2, 'Crunch', 3, 6004, { 0: 0.4 }));
  assert.ok(!s.setBaseValues(2, 'Crunch', 3, 6004, { 0: 0.4 }), 'igual: não regrava');
  assert.ok(!s.setBaseValues(2, 'Outro', 3, 6004, { 0: 0.4 }));
  const again = new Scenes(st);
  assert.deepEqual(again.baseValues(2, 'Crunch'), { 3: { t: 6004, v: { 0: 0.4 } } });
  assert.deepEqual(again.baseValues(2, 'Outro'), {});
  assert.ok(again.setBaseValues(2, 'Crunch', 3, 7022, { 1: 0.9 }), 'outro modelo na posição');
  assert.deepEqual(again.baseValues(2, 'Crunch'), { 3: { t: 7022, v: { 1: 0.9 } } }, 'os valores do modelo antigo saem');
  assert.ok(again.update(2, 'Crunch', 0, [1, 0, 0, 1, 0], null));
  assert.equal(again.list(2, 'Crunch')[0].fx, undefined, 'regravada sem valores');
  assert.equal(countFx(fx), 5); assert.equal(countFx(fx, [0, 5, 0, 6004, 0]), 4); assert.equal(countFx(null), 0);
});

test('cenas: o que mandar para cada posição da volta, com valores', () => {
  const types = [27, 0, 0, 6004, 8003];
  const list = [
    { on: [1, 0, 0, 1, 0], fx: { 3: { t: 6004, v: { 0: 0.6 } } } },
    { on: [1, 0, 0, 1, 1], fx: { 3: { t: 6004, v: { 2: 0.25 } }, 4: { t: 8003, v: { 1: 0.8 } }, 0: { t: 99, v: { 0: 0.1 } } } },
  ];
  const base = { 3: { t: 6004, v: { 0: 0.4, 2: 0.5 } }, 4: { t: 8003, v: { 1: 0.3 } } };
  assert.deepEqual(sceneTargets(list, base, list[0].fx, types), [
    { slot: 3, index: 0, value: 0.6, base: 0.4 }, { slot: 3, index: 2, value: 0.5, base: 0.5 }, { slot: 4, index: 1, value: 0.3, base: 0.3 }]);
  assert.deepEqual(sceneTargets(list, base, null, types).map(x => x.value), [0.4, 0.5, 0.3], 'padrão: tudo volta ao gravado');
  assert.deepEqual(sceneTargets(list, base, list[1].fx, types).map(x => x.value), [0.4, 0.25, 0.8], 'valor de outro modelo fica de fora');
  assert.ok(baseComplete(list, base, types));
  assert.ok(!baseComplete(list, { 3: { t: 6004, v: { 0: 0.4 } } }, types), 'falta o gravado de um valor: o padrão pede recarga');
  assert.deepEqual(sceneTargets(list, { 3: { t: 6004, v: { 0: 0.4 } } }, null, types), [{ slot: 3, index: 0, value: 0.4, base: 0.4 }]);
  assert.ok(sameFx(list[0].fx, { 3: { t: 6004, v: { 0: 0.6000001 } } }, types));
  assert.ok(!sameFx(list[0].fx, null, types)); assert.ok(sameFx(null, undefined, types));
  assert.ok(sameFx({ 0: { t: 99, v: { 0: 0.1 } } }, null, types), 'valores de um modelo que o preset não tem mais não contam');
});

function valuesRig() {
  const n = new NanoDemo(), sent = [];
  n.send = (type, payload) => sent.push([type, [...payload]]);
  Object.assign(n.ms, { loading: 0, switchedOn: 0, reply: 40, confirm: 20, echo: 10 });
  n.status = 'synced'; n.state.namesLoaded = true;
  const TAPE = 6004, count = FX_PARAMS[TAPE].length;
  // estado: preset 3, posições 1 e 4 com efeito (27 e Tape Delay); a 4 ligada ou não
  const state = (on0, on3, dirty) => Uint8Array.from([0x68, 2, ...(dirty ? [0xc8, 2, 1] : []), 0xfa, 1, 5, on0 ? 0 : 1, 1, 1, on3 ? 0 : 1, 1, 0x80, 3, 27, 0x98, 3, 0xf4, 0x2e]);
  const values = (over = {}) => { const b = new Uint8Array(count * 4); for (let i = 0; i < count; i++) new DataView(b.buffer).setFloat32(4 * i, over[i] ?? (i + 1) / 20, true); return Uint8Array.from([0x08, 6, 0x22, b.length, ...b]); };
  const f32 = x => new Float32Array([x])[0];
  const stop = () => { n.valuesLost(); clearTimeout(n.replyTimer); };
  return { n, sent, state, values, f32, stop, TAPE };
}

test('Nano: valor lido sem ter sido mexido é o gravado; a cena captura só o que mudou, só de efeito ligado', () => {
  const { n, sent, state, values, f32, stop, TAPE } = valuesRig();
  n.onMessage(MSG.StateResponse, state(true, true, false));
  assert.deepEqual(n.state.fxType, [27, 0, 0, TAPE, 0]);
  assert.ok(n.storedKnown);
  assert.deepEqual(n.sceneCapture(), {}, 'nada mexido: nada a guardar');
  n.watchParams([3]);
  assert.deepEqual(sent.at(-1), [MSG.FxParamsRequest, fxParamsRequest(3)]);
  n.onMessage(MSG.FxParamsResponse, values());
  assert.equal(n.state.storedParams[3][0], f32(0.05));
  assert.ok(n.setParam(3, 0, 0.6)); assert.ok(n.setParam(3, 2, 0.25)); assert.ok(n.setParam(3, 2, f32(0.15)), 'de volta ao gravado');
  assert.deepEqual(n.sceneCapture(), { 3: { t: TAPE, v: { 0: 0.6 }, b: { 0: f32(0.05), 2: f32(0.15) } } });
  // relido depois de mexido: o gravado do índice 0 continua o de antes
  n.forgetValues(3); n.watchParams([]); n.watchParams([3]);
  n.onMessage(MSG.FxParamsResponse, values({ 0: 0.6 }));
  assert.equal(n.state.storedParams[3][0], f32(0.05));
  // efeito desligado: os valores dele não entram na cena
  n.toggleFx(3);
  assert.deepEqual(n.sceneCapture(), {});
  stop();
});

test('Nano: página aberta com o preset já editado não sabe o gravado; depois de recarregar, sabe', () => {
  const { n, state, values, f32, stop, TAPE } = valuesRig();
  n.onMessage(MSG.StateResponse, state(true, true, true));
  assert.ok(!n.storedKnown);
  n.watchParams([3]);
  n.onMessage(MSG.FxParamsResponse, values({ 0: 0.9 }));
  assert.equal(n.state.storedParams[3], null, 'pode ser um valor já mexido: não vale como gravado');
  n.setParam(3, 0, 0.7);
  assert.deepEqual(n.sceneCapture(), { 3: { t: TAPE, v: { 0: 0.7 }, b: {} } }, 'guarda o valor, sem o gravado');
  n.reloadPreset();
  n.onMessage(MSG.SetPresetSlotsResponse, Uint8Array.from([0x20, 1]));
  n.onMessage(MSG.StateResponse, state(true, true, false));
  assert.ok(n.storedKnown);
  assert.deepEqual(n.sceneCapture(), {});
  n.status = 'synced'; n.quietUntil = 0; n.watchParams([]); n.watchParams([3]);
  n.onMessage(MSG.FxParamsResponse, values());
  assert.equal(n.state.storedParams[3][0], f32(0.05));
  stop();
});

test('Nano: aplicar cena com valores: só o que difere, nunca em efeito desligado, e o gravado volta antes de desligar', () => {
  const { n, sent, state, stop } = valuesRig();
  n.onMessage(MSG.StateResponse, state(true, false, false)); // Tape Delay desligado no preset gravado
  const base = [true, false, false, false, false], scene = [true, false, false, true, false];
  const list = [{ slot: 3, index: 0, value: 0.6, base: 0.05 }, { slot: 3, index: 2, value: 0.15, base: 0.15 }];
  const types = () => sent.map(x => x[0]);
  sent.length = 0;
  // padrão → cena: liga o delay e só depois manda o valor (os dois, porque a página nunca leu os valores dele)
  assert.equal(n.applyScene(scene, list), 3);
  assert.deepEqual(sent, [[MSG.Bypass, fxBypass(3, true)], [MSG.StateRequest, sent[1][1]], [MSG.FxValue, fxParam(3, 0, 0.6)], [MSG.FxValue, fxParam(3, 2, 0.15)]]);
  assert.ok(n.state.dirty);
  n.onMessage(MSG.StateResponse, state(true, true, false));
  // a mesma cena de novo: nada
  sent.length = 0;
  assert.equal(n.applyScene(scene, list), 0);
  assert.deepEqual(sent, []);
  // cena → padrão: primeiro o valor gravado volta, depois o delay desliga
  const back = [{ slot: 3, index: 0, value: 0.05, base: 0.05 }, { slot: 3, index: 2, value: 0.15, base: 0.15 }];
  assert.equal(n.applyScene(base, back), 2);
  assert.deepEqual(types(), [MSG.FxValue, MSG.Bypass, MSG.StateRequest]);
  assert.deepEqual(sent[0], [MSG.FxValue, fxParam(3, 0, 0.05)]);
  n.onMessage(MSG.StateResponse, state(true, false, true));
  // padrão de novo, com o delay desligado: nenhum valor é mandado
  sent.length = 0;
  assert.equal(n.applyScene(base, back), 0);
  // de volta à cena: liga e manda só o que difere do que a Nano tem (o índice 2 já está no valor certo)
  assert.equal(n.applyScene(scene, list), 2);
  assert.deepEqual(types(), [MSG.Bypass, MSG.StateRequest, MSG.FxValue]);
  assert.deepEqual(sent[2], [MSG.FxValue, fxParam(3, 0, 0.6)]);
  // a cena capturada agora traz o valor aplicado, mesmo sem a tela ter lido os valores do efeito
  n.onMessage(MSG.StateResponse, state(true, true, false));
  assert.deepEqual(n.sceneCapture()[3], { t: 6004, v: { 0: 0.6, 2: 0.15 }, b: {} }, 'sem o gravado: a página compara com o que tem guardado');
  stop();
});

test('Nano: gravar o preset faz dos valores de agora os gravados', () => {
  const { n, state, values, f32, stop } = valuesRig();
  n.onMessage(MSG.StateResponse, state(true, true, false));
  n.watchParams([3]); n.onMessage(MSG.FxParamsResponse, values());
  n.setParam(3, 0, 0.6);
  n.onMessage(MSG.DirtyChanged, Uint8Array.from([0x18, 1]));
  clearTimeout(n.paramTimer[3]); n.paramTimer[3] = null; n.state.paramsPending[3] = null;
  assert.equal(n.savePreset(), '');
  n.onMessage(MSG.DirtyChanged, new Uint8Array());
  assert.equal(n.state.storedParams[3][0], 0.6);
  assert.deepEqual(n.sceneCapture(), {});
  assert.equal(n.state.storedParams[3][1], f32(0.1));
  clearTimeout(n.saveTimer); clearTimeout(n.saveRead);
  stop();
});

// ---------- captura, Cab/IR e botões da captura nas cenas (pedido do Jota, 18/12/2026) ----------
import { tidyExtra, countExtra, extraTargets, extraComplete, sameExtra, extraFits } from '../js/scenes.js';
import { captureSelect, cabSelect, ampKnob } from '../js/protocol.js';

test('cenas: guardam botões da captura, captura e cab; só o que é válido', () => {
  assert.deepEqual(tidyExtra({ amp: { 0: 110, 1: 300, 7: 5, 2: 1.5 }, cap: 7, capn: 'Clean 2', cab: 9, cabn: 'x' }), { amp: { 0: 110 }, cap: 7, capn: 'Clean 2' });
  assert.deepEqual(tidyExtra({ cap: -1, cab: 0 }), { cap: -1, cab: 0 }, 'Library e desligado valem');
  assert.deepEqual(tidyExtra(null), {});
  const s = new Scenes(store());
  s.add(1, 'A', [1, 0, 0, 0, 0], '', null, { amp: { 0: 110 }, cap: 7, capn: 'Clean 2' });
  s.add(1, 'A', [1, 1, 0, 0, 0], '', null, {});
  const list = s.list(1, 'A');
  assert.deepEqual(list[0], { name: 'Cena 1', on: [1, 0, 0, 0, 0], amp: { 0: 110 }, cap: 7, capn: 'Clean 2' });
  assert.deepEqual(countExtra(list[0]), { knobs: [0], cap: true, cab: false, any: true });
  assert.equal(countExtra(list[1]).any, false);
  // o gravado, guardado junto das cenas; o que vier depois substitui só o que veio
  assert.equal(s.setBaseExtra(1, 'A', { amp: { 0: 100, 1: 120 }, cap: 2, cab: 3 }), true);
  assert.equal(s.setBaseExtra(1, 'A', { amp: { 0: 100, 1: 120 }, cap: 2, cab: 3 }), false, 'igual: não regrava');
  assert.equal(s.setBaseExtra(1, 'A', { amp: { 1: 125 } }), true);
  assert.deepEqual(s.baseExtra(1, 'A'), { amp: { 0: 100, 1: 125 }, cap: 2, cab: 3 });
  assert.deepEqual(s.baseExtra(1, 'B'), {}, 'outro preset no mesmo número: nada');
  assert.deepEqual(new Scenes(s.storage).baseExtra(1, 'A'), { amp: { 0: 100, 1: 125 }, cap: 2, cab: 3 }, 'fica guardado');
  // regravar sem nada disso tira o que a cena tinha
  s.update(1, 'A', 0, [1, 0, 0, 0, 0], null, {});
  assert.deepEqual(s.list(1, 'A')[0], { name: 'Cena 1', on: [1, 0, 0, 0, 0] });
});

test('cenas: para onde levar captura, cab e botões em cada posição da volta', () => {
  const base = { amp: { 0: 100, 1: 120, 2: 128 }, cap: 2, cab: 3 };
  const list = [{ amp: { 0: 110 }, cap: 7 }, { cab: -1 }, {}];
  // só o que alguma cena mexe: Gain, captura e cab. O Level e o Bass ninguém mexe: ficam de fora.
  assert.deepEqual(extraTargets(list, base, list[0]), { amp: { 0: 110 }, cap: 7, cab: 3 });
  assert.deepEqual(extraTargets(list, base, list[1]), { amp: { 0: 100 }, cap: 2, cab: -1 });
  assert.deepEqual(extraTargets(list, base, list[2]), { amp: { 0: 100 }, cap: 2, cab: 3 }, 'cena que não mexe: o gravado');
  assert.deepEqual(extraTargets(list, base, null), { amp: { 0: 100 }, cap: 2, cab: 3 }, 'padrão');
  // sem o gravado: o que não se sabe não é mexido, e o padrão não dá para montar só com mensagens
  assert.deepEqual(extraTargets(list, {}, list[1]), { amp: {}, cab: -1 });
  assert.equal(extraComplete(list, base), true);
  assert.equal(extraComplete(list, { amp: { 0: 100 }, cap: 2 }), false);
  assert.equal(extraComplete([{}], {}), true, 'cenas só de efeitos: nada a saber');
  // mesma cena, escrita de dois jeitos (uma gravada sem saber o gravado, com tudo; outra só com a diferença)
  assert.equal(sameExtra({ amp: { 0: 110, 1: 120 }, cap: 7, cab: 3 }, { amp: { 0: 110 }, cap: 7 }, base), true);
  assert.equal(sameExtra({ amp: { 0: 110 }, cap: 7 }, { amp: { 0: 110 }, cap: 8 }, base), false);
  // a Nano está como a posição pede?
  assert.equal(extraFits({ amp: { 0: 110 }, cap: 7, cab: 3 }, { amp: [110, 120, 0, 0, 0], cap: 7, cab: 3 }), true);
  assert.equal(extraFits({ amp: { 0: 110 }, cap: 7, cab: 3 }, { amp: [100, 120, 0, 0, 0], cap: 7, cab: 3 }), false);
  assert.equal(extraFits({ amp: {}, cap: 7 }, { amp: [1, 2, 3, 4, 5], cap: 2, cab: 3 }), false);
  assert.equal(extraFits({ amp: {} }, { amp: null, cap: null, cab: null }), true);
});

function blocksRig() {
  const n = new NanoDemo(), sent = [];
  n.send = (type, payload) => sent.push([type, [...payload]]);
  Object.assign(n.ms, { loading: 0, switchedOn: 0, reply: 40, confirm: 20, echo: 10, model: 20 });
  n.status = 'synced'; n.state.namesLoaded = true;
  // estado: preset 3, Gain e Level, banco e posição da captura, cab, um efeito na posição 1
  const state = ({ gain = 100, level = 120, bank = 1, pos = 2, cab = 3, dirty = false, on = true } = {}) => Uint8Array.from([
    0x18, gain, 0x20, level, 0x48, bank, ...(pos ? [0x58, pos] : []), ...(cab ? [0x60, cab] : []), 0x68, 2, ...(dirty ? [0xc8, 2, 1] : []),
    0xfa, 1, 5, on ? 0 : 1, 1, 1, 1, 1, 0x80, 3, 27]);
  const settle = () => { for (const t of ['blockTimer', 'ampTimer', 'replyTimer']) { clearTimeout(n[t]); n[t] = null; } };
  const load = s => { n.loadSeen = true; n.onMessage(MSG.StateResponse, state(s)); n.state.blocksLoaded = true; settle(); sent.length = 0; };
  const stop = () => { settle(); n.valuesLost(); clearTimeout(n.replyTimer); };
  return { n, sent, state, settle, load, stop };
}

test('Nano: o estado que segue a carga ensina captura, cab e botões gravados; o que vem depois de mexer, não', () => {
  const { n, state, settle, stop } = blocksRig();
  n.onMessage(MSG.StateResponse, state({ dirty: true })); // ligação com o preset já editado: nada se sabe
  assert.equal(n.state.storedAmp, null); assert.equal(n.state.storedBlocks, null);
  n.loadSeen = true; n.onMessage(MSG.StateResponse, state({ dirty: true })); // carga: vale, diga a marca o que disser
  assert.deepEqual(n.state.storedAmp, [100, 120, 0, 0, 0]);
  assert.deepEqual(n.state.storedBlocks, [2, 3]);
  n.state.blocksLoaded = true;
  assert.equal(n.selectBlock(0, 7), true); settle();
  n.onMessage(MSG.StateResponse, state({ bank: 2, pos: 2 })); // a marca de alterado ainda não chegou (docs/09)
  assert.deepEqual(n.blockPlaces(), [7, 3]);
  assert.deepEqual(n.state.storedBlocks, [2, 3], 'continua sabendo o gravado');
  n.setAmp(0, 110); settle();
  n.onMessage(MSG.StateResponse, state({ bank: 2, pos: 2, gain: 110 }));
  assert.deepEqual(n.state.storedAmp, [100, 120, 0, 0, 0]);
  // posição 6 = item da Library; desligado = 0
  n.loadSeen = true; n.onMessage(MSG.StateResponse, state({ pos: 0, cab: 6 }));
  assert.deepEqual(n.state.storedBlocks, [0, -1]);
  stop();
});

test('Nano: cena com captura, cab e botões: captura e cab primeiro, botões depois, e confere os botões se a captura trocou', () => {
  const { n, sent, state, settle, load, stop } = blocksRig();
  load();
  const on = [true, false, false, false, false];
  // cena: captura no lugar 7 (banco 2, posição 2), cab igual, Gain 110 (Level como gravado)
  assert.equal(n.applyScene(on, [], { blocks: [7, 3], amp: { 0: 110, 1: 120 } }), 3);
  assert.deepEqual(sent.filter(x => x[0] !== MSG.StateRequest), [[MSG.Selector, captureSelect(7)], [MSG.Value, ampKnob(0, 110)], [MSG.Value, ampKnob(1, 120)]],
    'com a captura trocada os botões vão todos: não se sabe o que a Nano fez com eles');
  assert.deepEqual(n.blockPlaces(), [7, 3]);
  assert.ok(n.state.dirty); assert.notEqual(n.status, 'synced', 'nada de SYNC antes de a Nano confirmar');
  // a Nano trocou a captura e voltou o Gain ao que tinha: o Gain da cena vai de novo, uma vez só
  settle(); sent.length = 0;
  n.onMessage(MSG.StateResponse, state({ bank: 2, pos: 2, gain: 100, dirty: true }));
  assert.deepEqual(sent.filter(x => x[0] === MSG.Value), [[MSG.Value, ampKnob(0, 110)]]);
  settle(); sent.length = 0;
  n.onMessage(MSG.StateResponse, state({ bank: 2, pos: 2, gain: 100, dirty: true }));
  assert.deepEqual(sent.filter(x => x[0] === MSG.Value), [], 'não insiste');
  // a mesma cena com a Nano já nela: nada
  n.onMessage(MSG.StateResponse, state({ bank: 2, pos: 2, gain: 110, dirty: true })); settle(); sent.length = 0;
  assert.equal(n.applyScene(on, [], { blocks: [7, 3], amp: { 0: 110, 1: 120 } }), 0);
  assert.deepEqual(sent, []);
  // padrão: captura de volta ao lugar gravado e os botões gravados; o cab troca sem mexer nos botões
  assert.equal(n.applyScene(on, [], { blocks: [2, 5], amp: { 0: 100, 1: 120 } }), 4);
  assert.deepEqual(sent.filter(x => x[0] !== MSG.StateRequest), [[MSG.Selector, captureSelect(2)], [MSG.Selector, cabSelect(5)], [MSG.Value, ampKnob(0, 100)], [MSG.Value, ampKnob(1, 120)]]);
  settle(); n.onMessage(MSG.StateResponse, state({ cab: 5, dirty: true })); settle(); sent.length = 0;
  // só o cab e um botão: sem trocar a captura, vai só o botão que difere
  assert.equal(n.applyScene(on, [], { blocks: [2, 0], amp: { 0: 100, 1: 90 } }), 2);
  assert.deepEqual(sent.filter(x => x[0] !== MSG.StateRequest), [[MSG.Selector, cabSelect(0)], [MSG.Value, ampKnob(1, 90)]]);
  // item da Library: só num preset cujo estado o mostrou; lugar que não existe: nada
  settle(); sent.length = 0;
  assert.equal(n.canPlace(1, -1), false);
  assert.equal(n.applyScene(on, [], { blocks: [undefined, -1] }), 0);
  assert.equal(n.applyScene(on, [], { blocks: [26, 6], amp: { 0: 999, 9: 1 } }), 0);
  assert.deepEqual(sent, []);
  stop();
});

test('Nano: gravar o preset faz da captura, do cab e dos botões de agora os gravados', () => {
  const { n, state, settle, load, stop } = blocksRig();
  load();
  n.selectBlock(1, 5); n.setAmp(1, 90); settle();
  n.onMessage(MSG.StateResponse, state({ cab: 5, level: 90, dirty: true }));
  assert.deepEqual(n.state.storedBlocks, [2, 3]);
  assert.equal(n.savePreset(), '');
  n.onMessage(MSG.DirtyChanged, new Uint8Array());
  assert.deepEqual(n.state.storedBlocks, [2, 5]);
  assert.deepEqual(n.state.storedAmp, [100, 90, 0, 0, 0]);
  clearTimeout(n.saveTimer); clearTimeout(n.saveRead);
  stop();
});
