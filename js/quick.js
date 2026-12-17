// Edição Rápida: quais valores do preset vão para as barras, como o valor da Nano vira o número mostrado e
// quanto anda cada pisada. Regras trazidas do app do Mac (projeto anterior, firmware/src/nano_ble.cpp), que as
// tirou da referência do DrD85 (main/ui.c: param_from_normalized) e as conferiu na Nano do Jota em 17/12/2026.
import { FX_MODELS } from './fx-models.js';
import { FX_PARAMS } from './fx-params.js';
import { AMP } from './protocol.js';

// De cada delay e de cada reverb do preset, estes parâmetros (pelo nome na tabela; o primeiro que existir).
// Proposta: os de ajuste de palco. Listas de opções (Sync, Ping Pong…) ficam de fora.
const PICK = {
  delay: [['Mix'], ['Feedback', 'Feedback L'], ['Delay Time', 'Delay Time L']],
  reverb: [['Mix'], ['Decay']],
};
const isRange = p => p && typeof p[1] === 'number';

// As barras do preset, na ordem: Gain e Level da captura, depois delay(s) e reverb(s) na ordem do sinal.
// Cada item: { id, kind: 'amp' | 'fx', group, name, knob | (slot, index, param), off }.
export function quickList(state) {
  const list = [
    { id: 'amp0', kind: 'amp', knob: AMP.gain, group: 'CAPTURA', name: 'Gain' },
    { id: 'amp1', kind: 'amp', knob: AMP.level, group: 'CAPTURA', name: 'Level' },
  ];
  (state?.fxType || []).forEach((type, slot) => {
    const model = FX_MODELS[type], params = FX_PARAMS[type];
    if (!model || !params || !PICK[model[1]]) return;
    for (const names of PICK[model[1]]) {
      const index = params.findIndex(p => names.includes(p[0]) && isRange(p));
      if (index >= 0) list.push({ id: `fx${slot}:${index}`, kind: 'fx', slot, index, param: params[index], group: model[0], name: params[index][0], off: !state.fxOn?.[slot] });
    }
  });
  return list;
}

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
  const unit = p[5], v = shownValue(p, n);
  if (unit === '%') return `${Math.round(v)}%`;
  return `${v.toFixed(p[6] < 0 ? 1 : p[6])}${unit ? ' ' + unit : ''}`;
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

// Gain e Level: 0-255 na Nano, mostrados em porcentagem; cada pisada anda 5 pontos.
export const ampPercent = raw => Math.round(raw * 100 / 255);
// `read`: o valor lido da Nano antes das mudanças. Voltar à porcentagem dele devolve o valor exato (sem
// arredondar), para a Nano reconhecer que o preset voltou ao que estava.
export function ampStepped(raw, dir, read = -1) {
  const from = ampPercent(raw), to = Math.max(0, Math.min(100, from + 5 * dir));
  if (to === from) return null;
  return read >= 0 && ampPercent(read) === to ? read : Math.round(to * 255 / 100);
}
