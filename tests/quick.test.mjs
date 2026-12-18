// Edição Rápida: quais barras aparecem, o número mostrado, o passo de cada pisada e a leitura dos valores na Nano.
import test from 'node:test';
import assert from 'node:assert/strict';
import { quickList, shownValue, nanoValue, paramText, stepped, dragged, ampPercent, ampStepped, ampDragged, sceneValueList } from '../js/quick.js';
import { FX_PARAMS } from '../js/fx-params.js';
import { FX_MODELS } from '../js/fx-models.js';
import { NanoDemo } from '../js/nano.js';
import { MSG, ampKnob, fxParam, fxParamsRequest } from '../js/protocol.js';

const wait = ms => new Promise(r => setTimeout(r, ms));
const TAPE = 6004, HALL = 8003, AMBIENCE = 8008, DUAL = 6012, DRIVE = 27, CHORUS = 7022, TREMOLO_NAME = 'Tremolo', FUZZ_NAME = 'Facial Fuzz';
const typeOf = name => Number(Object.keys(FX_MODELS).find(t => FX_MODELS[t][0] === name));

test('tabela de parâmetros: todo modelo tem os seus, e os do delay e do reverb são os da referência', () => {
  assert.deepEqual(Object.keys(FX_PARAMS).sort(), Object.keys(FX_MODELS).sort());
  assert.deepEqual(FX_PARAMS[TAPE][0], ['Mix', 0, 100, 0.1, 1, '%', 1]);
  assert.deepEqual(FX_PARAMS[TAPE][5], ['Delay Time', 7, 6000, 1, 0.6, 'ms', 0]);
  assert.deepEqual(FX_PARAMS[HALL][1], ['Decay', 1, 10, 0.01, 0.6, 's', 2]);
  assert.deepEqual(FX_PARAMS[TAPE][9], ['Sync', ['Off', 'On']]);
});

test('barras: Gain e Level, depois overdrive, modulação, delay e reverb do preset, na ordem do sinal', () => {
  const names = st => quickList(st).map(x => `${x.group}/${x.name}${x.off ? ' (off)' : ''}`);
  assert.deepEqual(names({ fxType: [DRIVE, 0, CHORUS, TAPE, HALL], fxOn: [true, false, true, true, false] }),
    ['CAPTURA/Gain', 'CAPTURA/Level', 'Green 808/Overdrive', 'Green 808/Tone', 'Green 808/Level',
      'Dream Chorus/Mix', 'Dream Chorus/Speed', 'Dream Chorus/Depth',
      'Tape Delay/Mix', 'Tape Delay/Feedback', 'Tape Delay/Delay Time', 'Hall/Mix (off)', 'Hall/Decay (off)']);
  assert.deepEqual(names({ fxType: [0, 0, DUAL, AMBIENCE, 99999], fxOn: [false, false, true, true, true] }),
    ['CAPTURA/Gain', 'CAPTURA/Level', 'Dual Delay/Mix', 'Dual Delay/Feedback L', 'Dual Delay/Delay Time L', 'Ambience/Mix'],
    'Ambience não tem Decay; modelo desconhecido fica de fora');
  assert.deepEqual(names({ fxType: null, fxOn: null }), ['CAPTURA/Gain', 'CAPTURA/Level']);
  const time = quickList({ fxType: [0, 0, 0, TAPE, 0], fxOn: [0, 0, 0, 1, 0] })[4];
  assert.deepEqual([time.slot, time.index, time.id], [3, 5, 'fx3:5'], 'o índice é o da Nano, não a ordem na tela');
  // Overdrive: todos os controles de girar, nunca uma lista de opções. Modulação: Mix, velocidade e profundidade, os que houver.
  assert.deepEqual(names({ fxType: [typeOf(FUZZ_NAME), typeOf(TREMOLO_NAME), 0, 0, 0], fxOn: [1, 1, 0, 0, 0] }).slice(2),
    ['Facial Fuzz/Fuzz', 'Facial Fuzz/Volume', 'Facial Fuzz/Pickup Level', 'Tremolo/Rate', 'Tremolo/Depth']);
  const fuzz = quickList({ fxType: [typeOf(FUZZ_NAME), 0, 0, 0, 0], fxOn: [1, 0, 0, 0, 0] });
  assert.equal(fuzz[4].index, 3, 'Pickup (lista) fica de fora, e o índice do Pickup Level continua sendo o da Nano');
  assert.deepEqual(quickList({ fxType: [DRIVE, 0, CHORUS, TAPE, HALL], fxOn: [1, 0, 1, 1, 1] }).map(x => x.cat).filter((c, i, a) => a.indexOf(c) === i),
    ['amp', 'drive', 'mod', 'delay', 'reverb'], 'um grupo de cor por tipo de efeito');
});

test('número mostrado: curva do controle (skew), passo e unidade', () => {
  const mix = FX_PARAMS[TAPE][0], time = FX_PARAMS[TAPE][5], decay = FX_PARAMS[HALL][1];
  assert.equal(paramText(mix, 0.2238), '22%');
  assert.equal(paramText(mix, 1), '100%');
  assert.equal(shownValue(time, 0), 7); assert.equal(shownValue(time, 1), 6000);
  assert.equal(shownValue(time, 0.5), Math.round(7 + Math.pow(0.5, 1 / 0.6) * 5993)); // n^(1/skew)
  assert.equal(paramText(time, 0.5), '1895 ms');
  assert.equal(paramText(decay, 0), '1.00 s');
  assert.ok(Math.abs(nanoValue(time, shownValue(time, 0.37)) - 0.37) < 0.001, 'ida e volta');
});

test('passo: um vigésimo do curso, sem passar do fim', () => {
  const mix = FX_PARAMS[TAPE][0];
  assert.ok(Math.abs(stepped(mix, 0.5, +1) - 0.55) < 1e-6);
  assert.ok(Math.abs(stepped(mix, 0.5, -1) - 0.45) < 1e-6);
  assert.equal(stepped(mix, 0.98, +1), 1);
  assert.equal(stepped(mix, 1, +1), null, 'no fim do curso não dá a volta');
  assert.equal(stepped(mix, 0, -1), null);
});

test('Gain e Level: 5 pontos por pisada; de volta ao valor lido, o exato', () => {
  assert.equal(ampPercent(128), 50);
  assert.equal(ampStepped(128, +1), Math.round(55 * 255 / 100));
  assert.equal(ampStepped(140, -1, 128), 128, 'volta aos 50% lidos: 128, não 127,5 arredondado');
  assert.equal(ampStepped(255, +1), null);
  assert.equal(ampStepped(0, -1), null);
  assert.equal(ampStepped(250, +1), 255);
});

// Uma Nano de mentira que só registra o que recebe; as respostas são dadas à mão.
function rig() {
  const n = new NanoDemo(), sent = [];
  n.send = (type, payload) => sent.push([type, [...payload]]);
  Object.assign(n.ms, { loading: 30, switchedOn: 15, reply: 40, confirm: 20, echo: 10 });
  n.status = 'synced'; n.state.namesLoaded = true; n.state.preset = 1;
  n.state.fxOn = [true, false, false, true, false];
  n.state.fxType = [DRIVE, 0, 0, TAPE, HALL];
  n.state.amp = [128, 200, 128, 128, 128];
  const values = count => { const b = new Uint8Array(count * 4); for (let i = 0; i < count; i++) new DataView(b.buffer).setFloat32(4 * i, (i + 1) / 20, true); return Uint8Array.from([0x08, 6, 0x22, b.length, ...b]); };
  const stop = () => { n.valuesLost(); clearTimeout(n.replyTimer); };
  return { n, sent, values, stop };
}

test('Nano: só lê valores de efeito ligado, um por vez, e guarda como lidos', () => {
  const { n, sent, values, stop } = rig();
  n.watchParams([3, 4]); // delay ligado, reverb desligado
  assert.deepEqual(sent, [[MSG.FxParamsRequest, fxParamsRequest(3)]], 'nunca pede os valores de um efeito desligado');
  n.onMessage(MSG.FxParamsResponse, values(FX_PARAMS[TAPE].length));
  assert.equal(n.state.params[3].length, 11);
  assert.ok(Math.abs(n.state.params[3][5] - 0.3) < 1e-6);
  assert.deepEqual(n.state.params[3], n.state.paramsRead[3]);
  assert.equal(n.state.params[4], null);
  assert.equal(sent.length, 1, 'nada mais a ler');
  stop();
});

test('Nano: depois de carregar um preset espera antes de ler; resposta com quantidade estranha é pedida de novo', async () => {
  const { n, sent, values, stop } = rig();
  n.watchParams([3]);
  n.onMessage(MSG.FxParamsResponse, values(11));
  n.setPreset(2);
  assert.equal(n.state.params[3], null, 'os valores do preset anterior não valem mais');
  sent.length = 0;
  // estado do preset novo: delay ligado na posição 3
  n.onMessage(MSG.StateResponse, Uint8Array.from([0x68, 1, 0xfa, 1, 5, 1, 1, 1, 0, 1, 0x98, 3, 0xf4, 0x2e]));
  assert.equal(n.status, 'synced');
  assert.equal(sent.filter(m => m[0] === MSG.FxParamsRequest).length, 0, 'a Nano ainda está carregando');
  await wait(60);
  assert.equal(sent.filter(m => m[0] === MSG.FxParamsRequest).length, 1);
  n.onMessage(MSG.FxParamsResponse, values(7)); // não é a quantidade do Tape Delay
  assert.equal(n.state.params[3], null);
  assert.equal(sent.filter(m => m[0] === MSG.FxParamsRequest).length, 2, 'pede de novo');
  n.onMessage(MSG.FxParamsResponse, values(7)); // veio igual de novo: aceita
  assert.equal(n.state.params[3].length, 7);
  stop();
});

test('Nano: sem resposta, tenta três vezes e avisa que não leu', async () => {
  const { n, sent, stop } = rig();
  n.watchParams([3]);
  await wait(170);
  assert.equal(sent.filter(m => m[0] === MSG.FxParamsRequest).length, 3);
  assert.ok(n.state.paramsFailed[3]);
  stop();
});

test('Nano: mudar um valor manda uma mensagem, mostra na hora e confirma relendo', async () => {
  const { n, sent, values, stop } = rig();
  n.watchParams([3]);
  n.onMessage(MSG.FxParamsResponse, values(11));
  sent.length = 0;
  assert.ok(n.setParam(3, 0, 0.6));
  assert.ok(n.setParam(3, 0, 0.65));
  assert.deepEqual(sent, [[MSG.FxValue, fxParam(3, 0, 0.6)], [MSG.FxValue, fxParam(3, 0, 0.65)]]);
  assert.equal(n.state.params[3][0], 0.65);
  assert.ok(n.state.paramsPending[3].has(0) && n.state.dirty);
  await wait(50); // sem mexer mais: relê os valores para confirmar
  assert.deepEqual(sent[2], [MSG.FxParamsRequest, fxParamsRequest(3)]);
  n.onMessage(MSG.FxParamsResponse, values(11));
  assert.equal(n.state.paramsPending[3], null);
  assert.ok(Math.abs(n.state.params[3][0] - 0.05) < 1e-6, 'vale o que a Nano respondeu');
  assert.ok(!n.setParam(4, 0, 0.5), 'efeito desligado: não mexe');
  assert.ok(!n.setParam(3, 0, 1.5));
  stop();
});

test('Nano: Gain e Level mostram na hora e o estado relido confirma', async () => {
  const { n, sent, stop } = rig();
  assert.ok(n.setAmp(1, 210));
  assert.deepEqual(sent, [[MSG.Value, ampKnob(1, 210)]]);
  assert.equal(n.state.amp[1], 210);
  assert.deepEqual(n.state.ampPending, [false, true, false, false, false]);
  // um estado antigo que chega antes da confirmação não desfaz o valor da tela
  n.onMessage(MSG.StateResponse, Uint8Array.from([0x18, 0x80, 1, 0x20, 0xc8, 1, 0xfa, 1, 5, 0, 1, 1, 0, 1, 0x98, 3, 0xf4, 0x2e]));
  assert.equal(n.state.amp[1], 210);
  await wait(50);
  assert.equal(sent.at(-1)[0], MSG.StateRequest, 'relê o estado para confirmar');
  n.onMessage(MSG.StateResponse, Uint8Array.from([0x18, 0x80, 1, 0x20, 0xd2, 1, 0xfa, 1, 5, 0, 1, 1, 0, 1, 0x98, 3, 0xf4, 0x2e]));
  assert.equal(n.state.amp[1], 210);
  assert.deepEqual(n.state.ampPending, [false, false, false, false, false]);
  n.fxStale = true;
  assert.ok(!n.setAmp(0, 10), 'preset trocando: não mexe');
  stop();
});

test('arrasto com o dedo: a barra anda com o dedo e o valor cai nos números da tela', () => {
  const mix = ['Mix', 0, 100, 1, 1, '%', 0];
  assert.equal(dragged(mix, 0.5, 0), 0.5, 'sem sair do lugar devolve o valor de partida');
  assert.equal(dragged(mix, 0.5, 0.004), 0.5, 'menos de meio ponto ainda é o mesmo número');
  assert.ok(Math.abs(dragged(mix, 0.5, 0.25) - 0.75) < 1e-9);
  assert.ok(Math.abs(dragged(mix, 0.5, -0.2) - 0.3) < 1e-9);
  assert.equal(dragged(mix, 0.5, 2), 1, 'não passa do fim do curso');
  assert.equal(dragged(mix, 0.5, -2), 0);
  // Curso com curva (skew): o valor da Nano acompanha o dedo, arredondado ao passo mostrado.
  const time = ['Delay Time', 1, 2000, 1, 0.5, 'ms', 0];
  const n = dragged(time, 0.2, 0.3);
  assert.equal(shownValue(time, n), shownValue(time, 0.5));
  assert.ok(Math.abs(n - 0.5) < 0.01);
});

test('arrasto com o dedo em Gain e Level: de um em um ponto, com volta exata ao valor lido', () => {
  assert.equal(ampDragged(128, 0), 128);
  assert.equal(ampDragged(128, 0.004), 128, 'sem mudar a porcentagem fica o valor de partida');
  assert.equal(ampPercent(ampDragged(128, 0.1)), 60);
  assert.equal(ampPercent(ampDragged(128, -0.25)), 25);
  assert.equal(ampDragged(128, 3), 255);
  assert.equal(ampDragged(128, -3), 0);
  assert.equal(ampDragged(200, -0.28, 127), 127, 'na porcentagem do valor lido devolve o valor lido');
});

test('valores de uma cena por extenso: por efeito, na ordem da Nano, só dos modelos que o preset tem', () => {
  const mix = FX_PARAMS[TAPE].findIndex(p => p[0] === 'Mix'), fb = FX_PARAMS[TAPE].findIndex(p => p[0] === 'Feedback');
  const fx = { 3: { t: TAPE, v: { [fb]: nanoValue(FX_PARAMS[TAPE][fb], 35), [mix]: nanoValue(FX_PARAMS[TAPE][mix], 40) } }, 4: { t: HALL, v: { 0: 0.5 } } };
  const list = sceneValueList(fx, [0, 0, 0, TAPE, AMBIENCE]); // o reverb do preset já é outro modelo: fica de fora
  assert.equal(list.length, 1);
  assert.equal(list[0].model, 'Tape Delay');
  assert.equal(list[0].cat, 'delay');
  assert.deepEqual([...list[0].values].sort(), ['Feedback 35%', 'Mix 40%']);
  assert.deepEqual(sceneValueList(null), []);
  assert.deepEqual(sceneValueList({ 0: { t: 999999, v: { 2: 0.3 } } }).map(v => v.values), [['parâmetro 3']]);
});
