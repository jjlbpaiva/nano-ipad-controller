// Pisar × segurar, medido aqui (o "Long step" do próprio Chocolate espera ~2 s e repete, não serve).
//
// Regras (vindas do projeto anterior, AGENTS.md):
// - segurar suprime o toque curto;
// - botão sem ação de segurar age já ao pisar (resposta imediata);
// - botão com ação de segurar age ao soltar (curto) ou quando o tempo de segurar vence;
// - proteção contra repetição involuntária: pisar de novo menos de `guardMs` depois de soltar é ignorado.

export class Footswitches {
  constructor({ count = 4, holdMs = 600, guardMs = 60, now = () => performance.now(), setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = h => clearTimeout(h) } = {}) {
    this.holdMs = holdMs;
    this.guardMs = guardMs;
    this.now = now;
    this.setTimer = setTimer;
    this.clearTimer = clearTimer;
    this.sw = Array.from({ length: count }, () => ({ down: false, at: 0, upAt: -1e9, held: false, timer: null, acted: false }));
    this.actions = () => ({}); // (índice) -> { press?, hold? }
    this.onVisual = () => {};  // (índice, estado: 'down' | 'up' | 'hold')
  }

  press(i) {
    const s = this.sw[i];
    if (!s || s.down) return;
    const t = this.now();
    if (t - s.upAt < this.guardMs) return;
    s.down = true; s.at = t; s.held = false; s.acted = false;
    this.onVisual(i, 'down');
    const a = this.actions(i) || {};
    if (!a.hold) { // sem segurar: age agora
      s.acted = true;
      a.press?.();
      return;
    }
    s.timer = this.setTimer(() => {
      s.timer = null;
      if (!s.down) return;
      s.held = true; s.acted = true;
      this.onVisual(i, 'hold');
      a.hold();
    }, this.holdMs);
  }

  release(i) {
    const s = this.sw[i];
    if (!s || !s.down) return;
    s.down = false; s.upAt = this.now();
    if (s.timer) { this.clearTimer(s.timer); s.timer = null; }
    this.onVisual(i, 'up');
    if (s.acted) return;
    const a = this.actions(i) || {};
    a.press?.();
  }

  // Larga tudo sem agir (Chocolate caiu no meio de uma pisada, troca de tela).
  cancelAll() {
    this.sw.forEach((s, i) => {
      if (s.timer) { this.clearTimer(s.timer); s.timer = null; }
      if (s.down) { s.down = false; s.upAt = this.now(); this.onVisual(i, 'up'); }
    });
  }
}
