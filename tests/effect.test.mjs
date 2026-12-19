// Editor de efeito: os itens de uma posição, as listas de opções, a troca de modelo e os textos dos efeitos.
import test from 'node:test';
import assert from 'node:assert/strict';
import { effectItems, optionIndex, optionValue, modelName, quickList } from '../js/quick.js';
import { FX_PARAMS, FX_ORDER, SLOT_MODELS } from '../js/fx-params.js';
import { FX_MODELS } from '../js/fx-models.js';
import { fxInfo, infoKey, FX_INFO_KEYS, CAT_NAMES } from '../js/fx-info.js';
import { NanoDemo } from '../js/nano.js';
import { MSG, fxModelSelect } from '../js/protocol.js';

const wait = ms => new Promise(r => setTimeout(r, ms));
const hex = bytes => bytes.map(b => b.toString(16).padStart(2, '0')).join('');
const TAPE = 6004, DUAL = 6012, HALL = 8003, DRIVE = 27, CHORUS = 7022;

test('troca de modelo: os mesmos bytes do nano_fx_model_select da referência', () => {
  assert.equal(MSG.FxType, 136);
  assert.equal(hex(fxModelSelect(3, TAPE)), '180320f42e');
  assert.equal(hex(fxModelSelect(0, DRIVE)), '1800201b');
});

test('itens do editor: o efeito, o liga/desliga e todos os parâmetros, na ordem da Nano', () => {
  const st = { fxType: [DRIVE, 0, CHORUS, TAPE, HALL], fxOn: [true, false, true, true, false] };
  const names = slot => effectItems(st, slot).map(x => `${x.kind}:${x.name}${x.off ? ' off' : ''}`);
  assert.deepEqual(names(3), ['model:Efeito', 'power:Ligado', 'fx:Mix', 'fx:Feedback', 'fx:High Pass', 'fx:Low Pass', 'fx:Drive',
    'opt:Sync', 'opt:Sync Note', 'fx:Delay Time', 'fx:Wow', 'fx:Flutter', 'opt:Ping Pong']);
  assert.equal(effectItems(st, 3).length, FX_PARAMS[TAPE].length + 2, 'nenhum parâmetro fica de fora');
  assert.deepEqual(names(1), ['model:Efeito'], 'posição vazia: só dá para escolher um efeito');
  assert.ok(effectItems(st, 4).slice(2).every(x => x.off), 'efeito desligado: os parâmetros não podem ser lidos nem mexidos');
  assert.ok(!effectItems(st, 4)[0].off && !effectItems(st, 4)[1].off, 'mas dá para trocar e para ligar');
  const tape = effectItems(st, 3);
  assert.deepEqual([tape[0].type, tape[0].cat, tape[2].index, tape[7].index], [TAPE, 'delay', 0, 9]);
});

test('modelo que a tabela não conhece (atualização da Nano): liga, desliga e troca; sem nome nem parâmetros inventados', () => {
  const NEW = 99001, st = { fxType: [DRIVE, 0, NEW, TAPE, HALL], fxOn: [true, false, true, true, true] };
  assert.equal(FX_MODELS[NEW], undefined);
  assert.equal(modelName(NEW), 'Efeito novo 99001');
  assert.equal(modelName(TAPE), 'Tape Delay');
  assert.equal(modelName(0), '');
  const items = effectItems(st, 2);
  assert.deepEqual(items.map(x => `${x.kind}:${x.name}`), ['model:Efeito', 'power:Ligado']);
  assert.deepEqual([items[0].unknown, items[0].cat, items[0].group, items[1].off], [true, 'none', 'Efeito novo 99001', undefined]);
  assert.equal(effectItems(st, 3)[0].unknown, false);
  assert.ok(quickList(st).every(x => x.slot !== 2), 'fora da Edição Rápida');
  assert.deepEqual(fxInfo(modelName(NEW)), { text: '', based: null });
});

test('Nano: nunca pede os valores de um modelo desconhecido, e o liga/desliga dele funciona', () => {
  const { n, sent, stop } = rig();
  n.state.fxType[2] = 99001; n.state.fxOn[2] = false;
  n.watchParams([2]);
  assert.equal(n.toggleFx(2), true);
  assert.deepEqual(sent.map(m => m[0]), [MSG.Bypass, MSG.StateRequest]);
  n.status = 'synced'; n.quietUntil = 0;
  n.readParams();
  assert.equal(sent.filter(m => m[0] === MSG.FxParamsRequest).length, 0);
  assert.equal(n.setFxModel(2, 99001), false, 'e não dá para escolher daqui um modelo fora da tabela');
  stop();
});

test('ordem de exibição: cada tabela é uma permutação dos parâmetros do modelo', () => {
  for (const [type, order] of Object.entries(FX_ORDER)) {
    assert.deepEqual([...order].sort((a, b) => a - b), FX_PARAMS[type].map((_, i) => i), `modelo ${type}`);
  }
});

test('listas de opções: opção = round(n × (quantidade − 1)) e a volta', () => {
  const sync = FX_PARAMS[TAPE][9], note = FX_PARAMS[TAPE].find(p => p[0] === 'Sync Note');
  assert.deepEqual([optionIndex(sync, 0), optionIndex(sync, 1), optionIndex(sync, 0.49), optionIndex(sync, 0.5)], [0, 1, 0, 1]);
  assert.equal(note[1].length, 21);
  assert.equal(optionValue(note, 13), 13 / 20);
  for (let i = 0; i < note[1].length; i++) assert.equal(optionIndex(note, Math.fround(optionValue(note, i))), i);
  assert.deepEqual([optionIndex(note, -1), optionIndex(note, 2)], [0, 20], 'valor fora de 0 a 1 não sai da lista');
});

test('modelos por posição: os da referência, todos conhecidos', () => {
  assert.deepEqual(SLOT_MODELS.map(m => m.length), [31, 31, 16, 13, 15]);
  for (const list of SLOT_MODELS) for (const type of list) assert.ok(FX_MODELS[type] && FX_PARAMS[type], `modelo ${type}`);
  assert.ok(SLOT_MODELS[0].includes(DRIVE) && !SLOT_MODELS[3].includes(DRIVE));
  assert.ok(SLOT_MODELS[3].includes(TAPE) && !SLOT_MODELS[0].includes(TAPE));
});

test('textos: todo modelo tem descrição, e nenhuma sobra', () => {
  const names = [...new Set(Object.values(FX_MODELS).map(m => infoKey(m[0])))];
  assert.deepEqual([...FX_INFO_KEYS].sort(), names.sort());
  for (const [name, cat] of Object.values(FX_MODELS)) {
    const info = fxInfo(name);
    assert.ok(info.text.length > 10 && info.text.endsWith('.'), name);
    assert.ok(info.based === null || info.based.length > 2, name);
    assert.ok(CAT_NAMES[cat], `categoria ${cat}`);
  }
  assert.deepEqual(fxInfo('Modelo que não existe'), { text: '', based: null });
  assert.equal(fxInfo('Green 808').based, 'Ibanez TS808');
});

function rig() {
  const n = new NanoDemo(), sent = [];
  n.send = (type, payload) => sent.push([type, [...payload]]);
  Object.assign(n.ms, { loading: 30, switchedOn: 15, reply: 40, confirm: 20, echo: 10, model: 15 });
  n.status = 'synced'; n.state.namesLoaded = true; n.state.preset = 1;
  n.state.fxOn = [true, false, false, true, false];
  n.state.fxType = [DRIVE, 0, 0, TAPE, HALL];
  n.state.params[3] = FX_PARAMS[TAPE].map(() => 0.5);
  n.state.paramsRead[3] = [...n.state.params[3]];
  const stop = () => { n.valuesLost(); clearTimeout(n.replyTimer); clearTimeout(n.modelTimer); };
  return { n, sent, stop };
}

test('Nano: trocar o modelo manda uma 136, esquece os valores antigos e relê o estado', async () => {
  const { n, sent, stop } = rig();
  assert.equal(n.setFxModel(3, DUAL), true);
  assert.deepEqual(sent, [[MSG.FxType, fxModelSelect(3, DUAL)]]);
  assert.deepEqual([n.state.fxType[3], n.state.dirty, n.status], [DUAL, true, 'syncing'], 'aparece na hora, mas sem SYNC até a Nano confirmar');
  assert.equal(n.state.params[3], null, 'os valores eram do modelo antigo');
  await wait(30);
  assert.deepEqual(sent.slice(1).map(m => m[0]), [MSG.StateRequest], 'relê o estado; valores só depois da espera');
  stop();
});

test('Nano: modelo que a posição não aceita, ou sem conexão, não manda nada', () => {
  const { n, sent, stop } = rig();
  assert.equal(n.setFxModel(3, DRIVE), false, 'overdrive não entra numa posição POST');
  assert.equal(n.setFxModel(0, 123456), false);
  assert.equal(n.setFxModel(7, TAPE), false);
  assert.equal(n.setFxModel(3, TAPE), true, 'o mesmo modelo: nada a fazer');
  n.status = 'offline';
  assert.equal(n.setFxModel(3, DUAL), false);
  assert.equal(sent.length, 0);
  assert.equal(n.state.fxType[3], TAPE);
  stop();
});

// ---- explicação de cada parâmetro (pedido do Jota, 19/12/2026) ----
import { paramInfo } from '../js/param-info.js';

test('todo parâmetro de todo efeito tem explicação, curta e com ponto final', () => {
  let count = 0;
  for (const [type, params] of Object.entries(FX_PARAMS)) {
    for (const p of params) {
      const { text, sure } = paramInfo(Number(type), p[0]);
      const where = `${FX_MODELS[type][0]} / ${p[0]}`;
      assert.ok(text.length >= 15, `sem explicação: ${where}`);
      assert.ok(text.length <= 170, `longa demais (${text.length}): ${where}`);
      assert.match(text, /[.)]$/, `sem ponto final: ${where}`);
      assert.ok(!text.startsWith('~'), `a marca de palpite não pode aparecer: ${where}`);
      assert.equal(typeof sure, 'boolean');
      count++;
    }
  }
  assert.ok(count > 300);
});

test('explicação: vale a do modelo, depois a do tipo de efeito, depois a do nome; palpite vem marcado', () => {
  const type = name => Number(Object.keys(FX_MODELS).find(t => FX_MODELS[t][0] === name));
  assert.match(paramInfo(type('Tremolo'), 'Smoothing').text, /quinas da onda/);
  assert.equal(paramInfo(type('Tremolo'), 'Smoothing').sure, true);
  assert.equal(paramInfo(type('Tremolo'), 'Fade In').sure, false);
  assert.match(paramInfo(type('Tape Delay'), 'Mix').text, /repetições/);
  assert.match(paramInfo(type('Hall'), 'Mix').text, /reverb/);
  assert.match(paramInfo(type('Tape Delay'), 'Drive').text, /fita/);
  assert.match(paramInfo(type('Analog Delay'), 'Drive').text, /repetições/);
  assert.match(paramInfo(type('Legendary 87 (ST)'), 'Ratio').text, /All/);
  assert.match(paramInfo(type('Parametric 3'), '2 Q').text, /banda 2/);
  assert.match(paramInfo(type('Graphic 9'), '500hz').text, /500 Hz/);
  assert.match(paramInfo(type('Graphic 9'), '16kHz').text, /16 kHz/);
  assert.deepEqual(paramInfo(999999, 'Qualquer'), { text: '', sure: true }, 'modelo desconhecido, nome desconhecido: nada');
  assert.match(paramInfo(999999, 'Mix').text, /som direto/, 'modelo desconhecido com nome comum: a explicação geral');
});
