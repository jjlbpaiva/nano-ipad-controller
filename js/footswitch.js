// Pisar × segurar × segurar 2×, medido aqui (o "Long step" do próprio Chocolate espera ~2 s e repete, não serve).
//
// Três jeitos de pisar em cada botão:
//   curto      soltou antes de `holdMs`
//   segurar    passou de `holdMs`
//   segurar 2× passou do dobro de `holdMs` (pedido do Jota, 17/12/2026)
//
// Regras (vindas do projeto anterior, AGENTS.md):
// - segurar suprime o toque curto: depois de `holdMs`, soltar nunca vale como curto;
// - botão sem ação de segurar nem de 2× age já ao pisar (resposta imediata);
// - botão com segurar ou 2× faz o "pisar" ao soltar, e sempre a função que tinha quando foi pisado;
// - botão só com "segurar" age quando o tempo vence, ainda pisado;
// - botão com "segurar 2×": aos `holdMs` o segurar fica ARMADO (a tela mostra) e vale ao soltar; continuando pisado
//   até o dobro do tempo, vale o 2×, na hora, e o segurar não acontece;
// - botão de valor (`repeat`): age ao pisar e, ficando pisado, repete a cada `repeatMs` depois de `holdMs`
//   (os − e + da Edição Rápida);
// - proteção contra repetição involuntária: pisar de novo menos de `guardMs` depois de soltar é ignorado.

export class Footswitches {
  constructor({ count = 4, holdMs = 600, guardMs = 60, repeatMs = 120, now = () => performance.now(), setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = h => clearTimeout(h) } = {}) {
    this.holdMs = holdMs;
    this.guardMs = guardMs;
    this.repeatMs = repeatMs;
    this.now = now;
    this.setTimer = setTimer;
    this.clearTimer = clearTimer;
    this.sw = Array.from({ length: count }, () => ({ down: false, upAt: -1e9, level: 0, timer: null, acted: false, a: {} }));
    this.actions = () => ({}); // (índice) -> { press?, hold?, extra?, repeat? }
    // (índice, estado): 'down' pisou · 'up' soltou · 'armed' passou do primeiro tempo e espera (soltar = segurar,
    // continuar = 2×) · 'hold' o segurar aconteceu · 'extra' o 2× aconteceu
    this.onVisual = () => {};
  }

  press(i) {
    const s = this.sw[i];
    if (!s || s.down) return;
    const t = this.now();
    if (t - s.upAt < this.guardMs) return;
    const a = this.actions(i) || {};
    s.down = true; s.level = 0; s.acted = false; s.a = a;
    this.onVisual(i, 'down');
    if (!a.hold && !a.extra) { // sem segurar: age agora
      s.acted = true;
      a.press?.();
      if (a.repeat) s.timer = this.setTimer(() => this.again(i), this.holdMs);
      return;
    }
    s.timer = this.setTimer(() => this.first(i), this.holdMs);
  }

  again(i) { // botão de valor ainda pisado: mais um passo
    const s = this.sw[i];
    s.timer = null;
    if (!s.down) return;
    s.a.press?.();
    s.timer = this.setTimer(() => this.again(i), this.repeatMs);
  }

  first(i) { // venceu o tempo de segurar
    const s = this.sw[i];
    s.timer = null;
    if (!s.down) return;
    s.level = 1;
    if (!s.a.extra) { s.acted = true; this.onVisual(i, 'hold'); s.a.hold(); return; }
    this.onVisual(i, 'armed');
    s.timer = this.setTimer(() => this.second(i), this.holdMs);
  }

  second(i) { // venceu o dobro do tempo
    const s = this.sw[i];
    s.timer = null;
    if (!s.down) return;
    s.level = 2; s.acted = true;
    this.onVisual(i, 'extra');
    s.a.extra();
  }

  release(i) {
    const s = this.sw[i];
    if (!s || !s.down) return;
    s.down = false; s.upAt = this.now();
    if (s.timer) { this.clearTimer(s.timer); s.timer = null; }
    this.onVisual(i, 'up');
    if (s.acted) return;
    // A função é a de quando o pé pisou (o que o botão mostrava): se a tela mudou com o pé no botão (o banco que
    // estava sendo navegado voltou sozinho, por exemplo), soltar não vira a função de outra tela.
    if (s.level === 0) s.a.press?.();
    else if (s.a.hold) { this.onVisual(i, 'hold'); s.a.hold(); } // armado e solto antes do 2×
    // sem ação de segurar, soltar entre um tempo e outro não faz nada (não vira curto)
  }

  // Larga tudo sem agir (Chocolate caiu no meio de uma pisada, troca de tela).
  cancelAll() {
    this.sw.forEach((s, i) => {
      if (s.timer) { this.clearTimer(s.timer); s.timer = null; }
      if (s.down) { s.down = false; s.upAt = this.now(); this.onVisual(i, 'up'); }
    });
  }
}
