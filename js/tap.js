// Tap: o tempo pelas pisadas. Como no controlador do DrD85 (main/ui.c, on_metro_tap, commit 7e19f2a): a média dos
// últimos intervalos (até 6 pisadas), uma pausa de 2 s começa de novo, e só vale entre 40 e 240 BPM (a faixa do
// aplicativo da Nano). O resultado tem uma casa decimal, como lá.
import { TEMPO_MIN, TEMPO_MAX } from './protocol.js';

export const TAP_PAUSE_MS = 2000, TAP_KEEP = 6;

export class TapTempo {
  constructor() { this.times = []; }
  reset() { this.times = []; }
  // Uma pisada no instante `now` (ms). Devolve o BPM medido, ou null se ainda não dá (primeira pisada, fora da faixa).
  tap(now) {
    const t = this.times;
    if (t.length && now - t[t.length - 1] > TAP_PAUSE_MS) t.length = 0;
    if (t.length === TAP_KEEP) t.shift();
    t.push(now);
    if (t.length < 2) return null;
    const bpm = 60000 / ((t[t.length - 1] - t[0]) / (t.length - 1));
    if (!(bpm >= TEMPO_MIN && bpm <= TEMPO_MAX)) return null;
    return Math.round(bpm * 10) / 10;
  }
}

// "120" ou "97.5": sem casa decimal quando o tempo é inteiro.
export const bpmText = bpm => (Math.abs(bpm - Math.round(bpm)) < 0.05 ? String(Math.round(bpm)) : bpm.toFixed(1));
