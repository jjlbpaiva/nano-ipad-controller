// Edição Rápida: quais valores do preset vão para as barras, como o valor da Nano vira o número mostrado e
// quanto anda cada pisada. Regras trazidas do app do Mac (projeto anterior, firmware/src/nano_ble.cpp), que as
// tirou da referência do DrD85 (main/ui.c: param_from_normalized) e as conferiu na Nano do Jota em 17/12/2026.
import { FX_MODELS } from './fx-models.js';
import { FX_PARAMS, FX_ORDER } from './fx-params.js';
import { AMP } from './protocol.js';

// De cada overdrive, modulação, delay e reverb do preset, estes parâmetros (pelo nome na tabela; o primeiro que
// existir). Proposta: os de ajuste de palco. Do overdrive vão todos os controles de girar (são 2 a 4 por modelo);
// da modulação, Mix, velocidade e profundidade. Listas de opções (Sync, Ping Pong, Mode…) ficam de fora.
// Overdrive e modulação entraram a pedido do Jota (18/12/2026).
const PICK = {
  drive: 'all',
  mod: [['Mix'], ['Rate', 'Speed'], ['Depth']],
  delay: [['Mix'], ['Feedback', 'Feedback L'], ['Delay Time', 'Delay Time L']],
  reverb: [['Mix'], ['Decay']],
};
const isRange = p => p && typeof p[1] === 'number';
// Nome de um modelo. Um número que a tabela não tem (efeito que chegou numa atualização da Nano, depois desta
// versão da página) aparece como "Efeito novo" com o número: dá para ligar, desligar e trocar, mas não há nome
// nem parâmetros para mostrar. Nada é inventado sobre ele.
export const modelName = type => (type ? FX_MODELS[type]?.[0] ?? `Efeito novo ${type}` : '');

// As barras do preset, na ordem do sinal: Gain e Level da captura, depois cada efeito na posição dele.
// Cada item: { id, kind: 'amp' | 'fx', cat (grupo de cor: amp, drive, mod, delay, reverb), group, name,
// knob | (slot, index, param), off }.
export function quickList(state) {
  const list = [
    { id: 'amp0', kind: 'amp', cat: 'amp', knob: AMP.gain, group: 'CAPTURA', name: 'Gain' },
    { id: 'amp1', kind: 'amp', cat: 'amp', knob: AMP.level, group: 'CAPTURA', name: 'Level' },
  ];
  (state?.fxType || []).forEach((type, slot) => {
    const model = FX_MODELS[type], params = FX_PARAMS[type];
    if (!model || !params || !PICK[model[1]]) return;
    const pick = PICK[model[1]];
    const indexes = pick === 'all' ? params.map((p, i) => (isRange(p) ? i : -1))
      : pick.map(names => params.findIndex(p => names.includes(p[0]) && isRange(p)));
    for (const index of indexes) {
      if (index >= 0) list.push({ id: `fx${slot}:${index}`, kind: 'fx', cat: model[1], slot, index, param: params[index], group: model[0], name: params[index][0], off: !state.fxOn?.[slot] });
    }
  });
  return list;
}

// Editor de efeito: tudo de uma posição, na ordem em que o editor da Nano mostra. Primeiro o próprio efeito
// (kind 'model': trocar o modelo) e o liga/desliga (kind 'power'); depois todos os parâmetros: de girar (kind 'fx')
// e listas de opções (kind 'opt'). Posição vazia: só o item do efeito. Com o efeito desligado os parâmetros vêm
// com off (não dá para ler nem mexer). Modelo que a tabela não conhece: o efeito e o liga/desliga, sem parâmetros.
export function effectItems(state, slot) {
  const type = state?.fxType?.[slot] || 0, model = FX_MODELS[type], params = FX_PARAMS[type] || [];
  const cat = model?.[1] || 'none', group = type ? modelName(type) : 'vazio', off = !state?.fxOn?.[slot];
  const list = [{ id: `fx${slot}:model`, kind: 'model', cat, slot, type, group, name: 'Efeito', unknown: !!type && !model }];
  if (!type) return list;
  list.push({ id: `fx${slot}:power`, kind: 'power', cat, slot, group, name: 'Ligado' });
  for (const index of FX_ORDER[type] || params.map((_, i) => i)) {
    const p = params[index];
    list.push({ id: `fx${slot}:${index}`, kind: isRange(p) ? 'fx' : 'opt', cat, slot, index, param: p, group, name: p[0], off });
  }
  return list;
}
// Lista de opções: opção = round(n × (quantidade − 1)); de volta, n = opção / (quantidade − 1) (referência do DrD85:
// option_index e o envio da escolha, main/ui.c).
export const optionIndex = (p, n) => Math.round(Math.max(0, Math.min(1, n)) * Math.max(0, p[1].length - 1));
export const optionValue = (p, i) => (p[1].length > 1 ? i / (p[1].length - 1) : 0);

// Valor mostrado a partir do valor da Nano (0-1): mín + n^(1/skew) × (máx − mín), arredondado ao passo.
export function shownValue(p, n) {
  const [, min, max, step, skew] = p;
  const v = min + Math.pow(Math.max(0, Math.min(1, n)), 1 / skew) * (max - min);
  return step > 0 ? Math.round(v / step) * step : v;
}
export function nanoValue(p, value) {
  const [, min, max, , skew] = p;
  return Math.pow(Math.max(0, Math.min(1, (value - min) / (max - min))), skew);
}
// Texto da barra. Porcentagem sem casas (cabe grande na barra); o resto com as casas da tabela.
export function paramText(p, n) {
  const [num, unit] = paramParts(p, n);
  return unit === '%' ? num + '%' : num + (unit ? ' ' + unit : '');
}
// O mesmo em duas partes, [número, unidade]: na barra a unidade vai embaixo do número (com muitas barras elas ficam estreitas).
export function paramParts(p, n) {
  const unit = p[5], v = shownValue(p, n);
  return [unit === '%' ? String(Math.round(v)) : v.toFixed(p[6] < 0 ? 1 : p[6]), unit || ''];
}
// Os valores de efeito que uma cena guarda, por extenso e por efeito (tela das cenas; o Jota perguntou em 18/12/2026
// como o parâmetro alterado aparecia: era só uma contagem). `fx` = { posição: { t: modelo, v: { índice: valor 0-1 } } }.
// Só entram os modelos que o preset tem agora (`types`). Devolve [{ slot, cat, model, values: ['Mix 40%', …] }].
export function sceneValueList(fx, types) {
  const out = [];
  for (const [slot, e] of Object.entries(fx || {})) {
    if (types && types[slot] !== e.t) continue;
    const params = FX_PARAMS[e.t] || [], order = FX_ORDER[e.t] || params.map((_, i) => i);
    const keys = Object.keys(e.v).map(Number).sort((a, b) => order.indexOf(a) - order.indexOf(b));
    const values = keys.map(index => {
      const p = params[index], n = e.v[index];
      if (!p) return `parâmetro ${index + 1}`;
      return `${p[0]} ${isRange(p) ? paramText(p, n) : p[1][optionIndex(p, n)] ?? ''}`.trim();
    });
    if (values.length) out.push({ slot: Number(slot), cat: FX_MODELS[e.t]?.[1] || 'none', model: modelName(e.t), values });
  }
  return out.sort((a, b) => a.slot - b.slot);
}
// Uma pisada: um vigésimo do curso do controle, nos passos do próprio parâmetro e nunca menos que um passo.
// Não dá a volta: no fim do curso devolve null.
export function stepped(p, n, dir) {
  const [, min, max, step] = p;
  n = Math.max(0, Math.min(1, n));
  const from = shownValue(p, n);
  let to = shownValue(p, n + 0.05 * dir);
  if (to === from && step > 0) to = from + step * dir;
  to = Math.max(min, Math.min(max, to));
  return to === from ? null : nanoValue(p, to);
}

// Arrasto com o dedo na barra: `frac` é quanto o dedo andou, em frações da altura da barra (para cima positivo),
// a partir do valor `start` de quando o arrasto começou. A barra acompanha o dedo; o valor cai sempre num número
// que a tela mostra (passo do parâmetro). Sem sair do número de partida, devolve o próprio `start`.
export function dragged(p, start, frac) {
  const shown = shownValue(p, Math.max(0, Math.min(1, start + frac)));
  return shown === shownValue(p, start) ? start : nanoValue(p, shown);
}

// Gain e Level: 0-255 na Nano, mostrados em porcentagem; cada pisada anda 5 pontos.
export const ampPercent = raw => Math.round(raw * 100 / 255);
// `read`: o valor lido da Nano antes das mudanças. Voltar à porcentagem dele devolve o valor exato (sem
// arredondar), para a Nano reconhecer que o preset voltou ao que estava.
export function ampStepped(raw, dir, read = -1) {
  const from = ampPercent(raw), to = Math.max(0, Math.min(100, from + 5 * dir));
  if (to === from) return null;
  return read >= 0 && ampPercent(read) === to ? read : Math.round(to * 255 / 100);
}
// Arrasto com o dedo: a barra inteira = 100 pontos, de um em um. Mesmas regras de volta ao valor lido.
export function ampDragged(start, frac, read = -1) {
  const from = ampPercent(start), to = Math.max(0, Math.min(100, Math.round(from + frac * 100)));
  if (to === from) return start;
  return read >= 0 && ampPercent(read) === to ? read : Math.round(to * 255 / 100);
}
