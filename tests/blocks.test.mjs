// Captura e Cab/IR (seletor 28, posições do estado, item da Library) e gravação do preset (SavePreset, 3).
import test from 'node:test';
import assert from 'node:assert/strict';
import { NanoDemo } from '../js/nano.js';
import { MSG, parseState, microphone, savePreset, captureSelect, cabSelect, captureLibrary, cabLibrary, LIBRARY_POSITION } from '../js/protocol.js';

const wait = ms => new Promise(r => setTimeout(r, ms));
const hex = bytes => bytes.map(b => b.toString(16).padStart(2, '0')).join('');
const bytes = h => Uint8Array.from(h.match(/../g).map(x => parseInt(x, 16)));

test('seletor e gravação: os mesmos bytes do C de referência (nano_capture_select, nano_cab_select, nano_save_preset)', () => {
  assert.equal(MSG.Selector, 28);
  assert.equal(MSG.SavePreset, 3);
  assert.equal(hex(captureSelect(1)), '18042000');
  assert.equal(hex(captureSelect(25)), '18042018');
  assert.equal(hex(captureSelect(0)), '18012000', 'desligar: posição 0 no banco em uso');
  assert.equal(hex(cabSelect(5)), '18032005');
  assert.equal(hex(cabSelect(0)), '18032000');
  assert.equal(hex(savePreset(1, 'Clean Strat')), '080118002a0b436c65616e205374726174');
  assert.equal(hex(savePreset(64, 'Preset')), '0801183f2a06507265736574');
  assert.equal(hex(savePreset(2, 'Olá ç')), '080118012a074f6cc3a120c3a7');
  assert.equal(savePreset(3, 'a'.repeat(89)), null, 'nome que não cabe numa mensagem: não grava');
  assert.equal(savePreset(3, 'a'.repeat(88)).length, 94);
});

test('item da Library: posição 6 no seletor (fora da referência; testado na Nano do Jota em 17/12/2026)', () => {
  assert.equal(LIBRARY_POSITION, 6);
  assert.equal(hex(captureLibrary()), '18012006');
  assert.equal(hex(cabLibrary()), '18032006');
});

// Estados montados à mão e lidos também pelo C de referência (nano_state_apply): com lugares, a referência dá
// capture_slot 12 e cab_slot 4; com a posição 6 ela dá 11 e 0, e é por isso que aqui as posições saem cruas.
const WITH_PLACES = '6804480358026004820214120c506c657869204372756e63681a04633064658a021d120856333020347831321a1156333020347831322f44796e2035372f328a01110a04616161611209436c65616e204f6e658a01120a0462626262120a4372756e63682054776f9a011f0a08563330203478313212001a1156333020347831322f44796e2035372f329a01230a0a477265656e20327831321a15477265656e20327831322f526962626f6e20313231';
const FROM_LIBRARY = '6804480258066006820214120c506c657869204372756e63681a04633064658a021d120856333020347831321a1156333020347831322f44796e2035372f32';
const BOTH_OFF = '68044805820214120c506c657869204372756e63681a04633064658a021d120856333020347831321a1156333020347831322f44796e2035372f32';

test('estado: banco, posições, nomes em uso, listas e o microfone de cada IR', () => {
  const s = parseState(bytes(WITH_PLACES));
  assert.deepEqual([s.preset, s.capBank, s.capPos, s.cabPos, s.capture, s.cab, s.cabMic], [5, 3, 2, 4, 'Plexi Crunch', 'V30 4x12', 'Dyn 57/2']);
  assert.equal(s.captures.length, 25);
  assert.deepEqual(s.captures.slice(0, 3), ['Clean One', 'Crunch Two', '']);
  assert.equal(s.cabs.length, 5);
  assert.deepEqual(s.cabs.slice(0, 3), [{ name: 'V30 4x12', mic: 'Dyn 57/2' }, { name: 'Green 2x12', mic: 'Ribbon 121' }, { name: '', mic: '' }]);
  const lib = parseState(bytes(FROM_LIBRARY));
  assert.deepEqual([lib.capBank, lib.capPos, lib.cabPos, lib.captures, lib.cabs], [2, 6, 6, null, null], 'sem as listas no estado do preset');
  const off = parseState(bytes(BOTH_OFF));
  assert.deepEqual([off.capBank, off.capPos, off.cabPos, off.capture], [5, 0, 0, 'Plexi Crunch'], 'desligado, a Nano continua dizendo o que tinha');
  assert.equal(microphone('V30 4x12', 'V30 4x12/Dyn 57/2'), 'Dyn 57/2', 'o microfone tem uma barra dele mesmo');
  assert.equal(microphone('V30', 'Outro/Dyn 57'), '');
  assert.equal(microphone('', '/x'), '');
});

function rig() {
  const n = new NanoDemo(), sent = [];
  n.send = (type, payload) => sent.push([type, [...payload]]);
  Object.assign(n.ms, { model: 15, echo: 10, saved: 15, save: 60 });
  n.status = 'synced'; n.state.namesLoaded = true; n.state.preset = 5;
  n.state.names[4] = 'Plexi Crunch';
  const state = h => n.onMessage(MSG.StateResponse, bytes(h));
  const stop = () => { n.valuesLost(); clearTimeout(n.replyTimer); };
  return { n, sent, state, stop };
}

test('Nano: lugar em uso vem do estado; trocar manda o seletor, mostra na hora e relê para confirmar', async () => {
  const { n, sent, state, stop } = rig();
  assert.equal(n.selectBlock(0, 3), false, 'sem as listas (estado completo), nada de trocar');
  state(WITH_PLACES);
  const [cap, cab] = n.state.blocks;
  assert.deepEqual([cap.slot, cab.slot, cap.outside, cab.outside, cap.lastPlace, cab.lastPlace], [12, 4, false, false, 12, 4]);
  assert.equal(n.state.blocksLoaded, true);
  sent.length = 0;
  assert.equal(n.selectBlock(0, 12), false, 'o lugar que já está em uso: nada a mandar');
  assert.equal(n.selectBlock(0, 26), false);
  assert.equal(n.selectBlock(1, 6), false, 'o 6 nunca sai por aqui');
  assert.equal(n.selectBlock(0, 2), true);
  assert.deepEqual(sent, [[MSG.Selector, captureSelect(2)]]);
  assert.deepEqual([cap.slot, n.state.capture, n.state.dirty, n.status], [2, 'Crunch Two', true, 'syncing'], 'sem SYNC até a Nano confirmar');
  n.onMessage(MSG.Selector, Uint8Array.from(captureSelect(2)));
  assert.equal(sent.length, 1, 'o eco da troca não provoca outra leitura');
  await wait(30);
  assert.equal(sent[1][0], MSG.StateRequest);
  sent.length = 0;
  assert.equal(n.selectBlock(1, 2), true);
  assert.deepEqual([sent[0], n.state.cab, n.state.cabMic], [[MSG.Selector, cabSelect(2)], 'Green 2x12', 'Ribbon 121']);
  assert.equal(n.selectBlock(1, 0), true);
  assert.deepEqual([sent[1], cab.slot], [[MSG.Selector, cabSelect(0)], 0]);
  assert.equal(n.blockLibrary(1), false, 'preset sem item da Library: o 6 nunca é mandado');
  assert.equal(n.blockLibrary(0), false);
  stop();
});

test('Nano: item da Library (posição 6) não é "desligado"; volta a ele só no preset que o mostrou', () => {
  const { n, sent, state, stop } = rig();
  state(WITH_PLACES); // só para ter as listas
  state(FROM_LIBRARY);
  const [cap, cab] = n.state.blocks;
  assert.deepEqual([cap.slot, cap.outside, cap.fromLibrary, cap.lastPlace, cap.library], [0, true, true, -1, { name: 'Plexi Crunch', mic: '' }]);
  assert.deepEqual([cab.slot, cab.outside, cab.fromLibrary, cab.library], [0, true, true, { name: 'V30 4x12', mic: 'Dyn 57/2' }]);
  sent.length = 0;
  assert.equal(n.blockLibrary(1), false, 'já está nele');
  assert.equal(n.selectBlock(1, 4), true, 'um lugar por cima do item da Library');
  assert.equal(n.blockLibrary(1), true);
  assert.deepEqual(sent.map(m => m[1]), [cabSelect(4), cabLibrary()]);
  assert.deepEqual([cab.outside, cab.fromLibrary, n.state.cab, n.state.cabMic], [true, true, 'V30 4x12', 'Dyn 57/2']);
  assert.equal(n.selectBlock(0, 0), true, 'desligar o que veio da Library: dá para trazer de volta');
  assert.equal(n.blockLibrary(0), true);
  assert.deepEqual(sent.slice(2).map(m => m[1]), [captureSelect(0), captureLibrary()]);
  // outro preset: o que se sabia do anterior não vale
  n.setPreset(6);
  assert.deepEqual([cap.library, cab.library, cap.lastPlace], [null, null, 0]);
  stop();
});

test('Nano: estado de outro preset não deixa o item da Library do anterior', () => {
  const { n, state, stop } = rig();
  state(WITH_PLACES);
  state(FROM_LIBRARY);
  assert.ok(n.state.blocks[1].library);
  // o mesmo estado, agora dizendo preset 6 (campo 13 = 5) e com lugares
  state('6805' + WITH_PLACES.slice(4));
  assert.deepEqual([n.state.preset, n.state.blocks[0].library, n.state.blocks[1].library], [6, null, null]);
  stop();
});

test('Nano: gravar só com o estado confirmado e com alteração; vale quando a Nano confirma', async () => {
  const { n, sent, state, stop } = rig();
  const saved = []; n.on('saved', ok => saved.push(ok));
  state(WITH_PLACES);
  sent.length = 0;
  assert.equal(n.savePreset(), 'clean', 'sem alteração: nada a gravar');
  n.state.dirty = true;
  n.status = 'syncing';
  assert.equal(n.savePreset(), 'sync', 'nunca grava sem o estado confirmado');
  n.status = 'synced';
  n.selectBlock(1, 2);
  assert.equal(n.savePreset(), 'sync', 'com uma troca daqui ainda por confirmar, espera');
  await wait(30); state('6804' + '48035802' + '6002' + WITH_PLACES.slice(16)); // a Nano confirma o cab 2, com alteração (campo 41)
  n.state.dirty = true;
  sent.length = 0;
  assert.equal(n.savePreset(), '');
  assert.deepEqual(sent, [[MSG.SavePreset, savePreset(5, 'Plexi Crunch')]], 'no lugar dele e com o nome que já tem');
  assert.deepEqual([n.state.saving, saved], [true, []], 'ainda não confirmado');
  assert.equal(n.savePreset(), 'busy');
  n.onMessage(MSG.DirtyChanged, Uint8Array.from([]));
  assert.deepEqual([n.state.saving, n.state.dirty, saved], [false, false, [true]]);
  stop();
});

test('Nano: sem confirmação, a gravação não é dada como feita; nome que não dá para repetir não grava', async () => {
  const { n, sent, state, stop } = rig();
  const saved = []; n.on('saved', ok => saved.push(ok));
  state(WITH_PLACES);
  n.state.dirty = true;
  sent.length = 0;
  assert.equal(n.savePreset(), '');
  await wait(30);
  assert.equal(sent[1][0], MSG.StateRequest, 'relê o estado depois de mandar gravar');
  await wait(60);
  assert.deepEqual([n.state.saving, saved], [false, [false]]);
  n.status = 'synced'; n.state.dirty = true;
  n.state.names[4] = 'Nome \uFFFD';
  sent.length = 0;
  assert.equal(n.savePreset(), 'name');
  n.state.names[4] = '';
  assert.equal(n.savePreset(), '');
  assert.deepEqual(sent[0], [MSG.SavePreset, savePreset(5, 'Preset')], 'preset sem nome: "Preset", como a referência');
  stop();
});

test('Nano simulada: gravar guarda o preset e a marca de alterado sai', async () => {
  const n = new NanoDemo();
  n.start();
  await wait(900);
  assert.equal(n.status, 'synced');
  assert.deepEqual([n.state.blocks[0].slot, n.state.blocks[1].slot, n.state.blocksLoaded], [1, 1, true]);
  assert.equal(n.selectBlock(0, 7), true);
  await wait(900);
  assert.deepEqual([n.state.blocks[0].slot, n.state.capture, n.state.dirty, n.status], [7, 'DEMO Crunch 2', true, 'synced']);
  assert.equal(n.savePreset(), '');
  await wait(900);
  assert.deepEqual([n.state.saving, n.state.dirty], [false, false]);
  n.reloadPreset();
  await wait(900);
  assert.deepEqual([n.state.blocks[0].slot, n.state.dirty], [7, false], 'ficou gravado na demonstração');
  n.forget();
});
