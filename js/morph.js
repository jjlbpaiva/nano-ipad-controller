// Morph: passagem gradual entre cenas. Em vez de a cena entrar de uma vez, os valores que ela guarda (parâmetros
// dos efeitos e botões da captura) deslizam do que está na Nano até os da cena, num tempo escolhido por cena: em
// segundos ou em compassos, no tempo (BPM) que a Nano informa. Ideia desta página (proposta de 18/12/2026, a
// "função surpresa" que o Jota pediu): a Nano não tem isso; a página faz mandando os mesmos valores que mandaria
// de uma vez, aos poucos. Nenhuma mensagem nova: só FxValue (99) e Value (26), já usadas nas cenas.
//
// Aqui fica só a conta, sem tela e sem Bluetooth. Regras:
// - desliza só o que é contínuo: parâmetro de girar e botão da captura. Lista de opções (Sync, Mode…), captura e
//   Cab/IR trocam de uma vez, na chegada;
// - efeito que a cena liga é ligado no começo e sai do valor gravado dele; efeito que a cena desliga volta ao
//   valor gravado e só é desligado na chegada (um efeito desligado fica sempre como no preset, regra das cenas);
// - se a passagem troca a captura, os botões dela (Gain, Level…) não deslizam: são da captura nova e entram com ela;
// - valor de partida que a página não conhece não desliza: entra de uma vez na chegada.
import { FX_PARAMS } from './fx-params.js';

// Tempos de passagem que uma cena pode ter: [código guardado, texto, texto curto]. '' = na hora.
export const GLIDES = [['', 'na hora', 'na hora'], ['1s', '1 s', '1 s'], ['2s', '2 s', '2 s'], ['4s', '4 s', '4 s'], ['8s', '8 s', '8 s'],
  ['1c', '1 compasso', '1 comp.'], ['2c', '2 compassos', '2 comp.'], ['4c', '4 compassos', '4 comp.']];
export const glideName = code => (GLIDES.find(g => g[0] === code) || GLIDES[0])[1];
export const isGlide = code => GLIDES.some(g => g[0] === code);
export const BEATS = 4;        // um compasso = 4 tempos (o compasso do metrônomo da Nano não é consultado)
export const NO_TEMPO = 120;   // sem o tempo da Nano, o compasso é contado a 120 BPM
export const MAX_MS = 32000;

// Duração em milissegundos. Código desconhecido = na hora.
export function glideMs(code, bpm) {
  const m = /^(\d+)([sc])$/.exec(isGlide(code) ? code : '');
  if (!m) return 0;
  const n = Number(m[1]);
  return Math.min(MAX_MS, m[2] === 's' ? n * 1000 : n * BEATS * 60000 / (bpm >= 20 && bpm <= 400 ? bpm : NO_TEMPO));
}

// Em quanto tempo se vai de uma posição da volta a outra (0 = padrão, 1..N = cena, -1 = nenhuma): o "chega" da cena
// de destino; para o padrão, o "sai" da cena que está em uso.
export function glideCode(list, from, to) {
  if (to > 0) return list[to - 1]?.gin || '';
  return to === 0 && from > 0 ? list[from - 1]?.gout || '' : '';
}

const EPS = 1e-6;
const isRange = p => !!p && typeof p[1] === 'number';
// O plano de uma passagem.
//   nowOn, targetOn: os 5 efeitos ligados agora e na chegada · types: o modelo de cada posição
//   targets: [{ slot, index, value, base }] (sceneTargets) · fromOf(slot, index): o valor de agora (undefined = não sei)
//   amp: os botões da captura agora (0-255) · ampTargets: { botão: valor } · blocksChange: a captura muda nesta passagem
// Devolve { first: os efeitos ligados durante a passagem, lanes: [{ kind: 'fx', slot, index, from, to } |
// { kind: 'amp', knob, from, to }] }.
export function glidePlan({ nowOn, targetOn, types, targets = [], fromOf, amp, ampTargets = {}, blocksChange = false }) {
  const first = [0, 1, 2, 3, 4].map(i => !!types?.[i] && (!!nowOn?.[i] || !!targetOn?.[i]));
  const lanes = [];
  for (const it of targets) {
    if (!first[it.slot] || !isRange(FX_PARAMS[types[it.slot]]?.[it.index])) continue;
    const from = nowOn[it.slot] ? fromOf(it.slot, it.index) : it.base;
    const to = targetOn[it.slot] ? it.value : it.base;
    if (!(from >= 0 && from <= 1) || !(to >= 0 && to <= 1) || Math.abs(to - from) < EPS) continue;
    lanes.push({ kind: 'fx', slot: it.slot, index: it.index, from, to });
  }
  if (!blocksChange && amp) {
    for (const [k, raw] of Object.entries(ampTargets)) {
      const knob = Number(k), from = amp[knob];
      if (Number.isInteger(from) && Number.isInteger(raw) && raw >= 0 && raw <= 255 && from !== raw) lanes.push({ kind: 'amp', knob, from, to: raw });
    }
  }
  return { first, lanes };
}
// O valor de uma faixa no ponto x (0 = partida, 1 = chegada).
export function laneValue(lane, x) {
  const v = lane.from + (lane.to - lane.from) * Math.max(0, Math.min(1, x));
  return lane.kind === 'amp' ? Math.round(v) : v;
}
// Vale mandar? Só se andou o bastante desde o último valor mandado (ou se nada foi mandado ainda).
export const STEP = 0.004; // parâmetro 0-1: quatro milésimos do curso
export function laneMoved(lane, last, value) {
  if (last === undefined) return Math.abs(value - lane.from) >= (lane.kind === 'amp' ? 1 : STEP);
  return Math.abs(value - last) >= (lane.kind === 'amp' ? 1 : STEP);
}
// Os valores a mandar no ponto x: { fx: [{ slot, index, value }], amp: [[botão, valor]] }; `last` (um por faixa)
// é atualizado com o que sai.
export function glideAt(plan, x, last, all = false) { // all: o que ainda não foi mandado vai sempre (pedal: não se sabe de onde parte)
  const out = { fx: [], amp: [] };
  plan.lanes.forEach((lane, k) => {
    const v = laneValue(lane, x);
    if (!(all && last[k] === undefined) && !laneMoved(lane, last[k], v)) return;
    last[k] = v;
    if (lane.kind === 'amp') out.amp.push([lane.knob, v]); else out.fx.push({ slot: lane.slot, index: lane.index, value: v });
  });
  return out;
}
