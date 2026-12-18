// Ilustração de pedal para cada efeito. São desenhos genéricos, feitos aqui, por categoria: NÃO são réplicas
// de nenhum pedal de verdade. A cor vem da categoria; o número de botões e um leve desvio de cor vêm do número
// do modelo, só para dois pedais da mesma categoria não ficarem idênticos.

const CATS = {
  drive: { hue: 28, sat: 78, tag: 'DRIVE' },
  comp: { hue: 208, sat: 62, tag: 'COMP' },
  mod: { hue: 268, sat: 52, tag: 'MOD' },
  delay: { hue: 168, sat: 55, tag: 'DELAY' },
  reverb: { hue: 228, sat: 55, tag: 'REVERB' },
  eq: { hue: 210, sat: 8, tag: 'EQ' },
  gate: { hue: 2, sat: 62, tag: 'GATE' },
  wah: { hue: 0, sat: 0, tag: 'WAH' },
  filter: { hue: 52, sat: 70, tag: 'FILTER' },
  pitch: { hue: 322, sat: 55, tag: 'PITCH' },
  util: { hue: 200, sat: 14, tag: 'UTIL' },
  novo: { hue: 0, sat: 0, tag: 'NOVO' }, // modelo que a tabela desta versão não conhece: pedal neutro
};

// type: número do modelo; cat: categoria (fx-models.js). Sem modelo (type 0): lugar vazio, tracejado.
// `prefix` separa os ids dos degradês quando o mesmo pedal aparece em dois lugares da página (tela Efeitos e
// editor): com ids repetidos, o desenho que está numa parte escondida deixa o outro sem cor.
export function pedalSvg(type, cat, prefix = 'p') {
  if (!type) {
    return `<svg viewBox="0 0 120 170" aria-hidden="true"><rect x="12" y="8" width="96" height="154" rx="14" fill="none" stroke="#3a3a40" stroke-width="2" stroke-dasharray="7 7"/></svg>`;
  }
  const c = CATS[cat] || CATS.novo;
  const hue = c.hue + (c.sat ? (type * 37) % 25 - 12 : 0);
  const id = prefix + type;
  const light = cat === 'wah' ? 24 : c === CATS.novo ? 34 : 46;
  const body = `hsl(${hue} ${c.sat}% ${light}%)`, top = `hsl(${hue} ${c.sat}% ${light + 12}%)`, low = `hsl(${hue} ${c.sat}% ${light - 14}%)`;
  const ink = cat === 'wah' || c === CATS.novo ? '#d8d8d8' : `hsl(${hue} ${c.sat}% 12%)`;
  let face = '';
  if (cat === 'wah') { // pedal de balanço: sola de borracha no lugar dos botões
    face = `<rect x="24" y="20" width="72" height="104" rx="8" fill="#0c0c0d" stroke="#3b3b3f" stroke-width="1.5"/>`
      + Array.from({ length: 9 }, (_, i) => `<rect x="31" y="${28 + i * 10.5}" width="58" height="4" rx="2" fill="#2c2c30"/>`).join('')
      + `<text x="60" y="156" class="ptag" fill="${ink}">${c.tag}</text>`;
  } else {
    const n = 2 + type % 3, r = [13, 11, 9][n - 2], gap = 84 / n;
    for (let k = 0; k < n; k++) {
      const x = 18 + gap * (k + 0.5), ang = -130 + ((type * 53 + k * 97) % 260);
      face += `<circle cx="${x}" cy="38" r="${r + 2}" fill="rgba(0,0,0,.28)"/><circle cx="${x}" cy="37" r="${r}" fill="#1a1a1c" stroke="#050505" stroke-width="1"/>`
        + `<line x1="${x}" y1="37" x2="${x}" y2="${37 - r + 2}" stroke="#f1f1f1" stroke-width="2.2" stroke-linecap="round" transform="rotate(${ang} ${x} 37)"/>`;
    }
    face += `<rect x="22" y="76" width="76" height="22" rx="4" fill="rgba(0,0,0,.16)"/><text x="60" y="92" class="ptag" fill="${ink}">${c.tag}</text>`
      + `<circle cx="60" cy="130" r="17" fill="rgba(0,0,0,.3)"/><circle cx="60" cy="129" r="15" fill="url(#${id}m)" stroke="#4a4a4a" stroke-width="1"/><circle cx="60" cy="129" r="9.5" fill="url(#${id}m)" stroke="#8a8a8a" stroke-width="1"/>`;
  }
  return `<svg viewBox="0 0 120 170" aria-hidden="true">
<defs><linearGradient id="${id}b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}"/><stop offset=".5" stop-color="${body}"/><stop offset="1" stop-color="${low}"/></linearGradient>
<linearGradient id="${id}m" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f2f2f2"/><stop offset="1" stop-color="#77777a"/></linearGradient></defs>
<rect x="3" y="44" width="9" height="16" rx="2" fill="#6d6d70"/><rect x="108" y="44" width="9" height="16" rx="2" fill="#6d6d70"/>
<rect x="10" y="6" width="100" height="158" rx="14" fill="url(#${id}b)" stroke="${top}" stroke-width="1.5"/>
${face}
<circle class="led" cx="60" cy="${cat === 'wah' ? 136 : 62}" r="4.2"/>
</svg>`;
}

// Ícones da cadeia de sinal (tela de Presets): um desenho simples por categoria, feito aqui, em traço. Não são
// ícones de nenhum produto. Captura = um amplificador de guitarra (pedido do Jota, 18/12/2026, no lugar dos nós em
// "N"); cab = alto-falante (os mesmos da linha de captura e cab).
const ICONS = {
  drive: '<path d="M2 12h3l2.5-6h3.5l2 12h3.5L19 12h3"/>',
  comp: '<path d="M4 6l5 6-5 6M20 6l-5 6 5 6"/><path d="M12 5v14"/>',
  mod: '<path d="M2 12C5 2 9 2 12 12s7 10 10 0"/>',
  delay: '<path d="M4.5 5v14M10 7.5v9M15 9.5v5M19.5 11v2"/>',
  reverb: '<path d="M6 20a13 13 0 0 1 0-16M11.5 17.5a8.5 8.5 0 0 1 0-11M16.5 15a4.5 4.5 0 0 1 0-6"/><circle cx="20" cy="12" r="1.3" fill="currentColor"/>',
  eq: '<path d="M6 4v16M12 4v16M18 4v16"/><circle cx="6" cy="15" r="2.3" fill="currentColor"/><circle cx="12" cy="8" r="2.3" fill="currentColor"/><circle cx="18" cy="13" r="2.3" fill="currentColor"/>',
  gate: '<path d="M2 19h5V8h5v11h5v-6h5"/>',
  wah: '<path d="M3 18.5h18L5.5 7z"/><path d="M3 18.5v-3"/>',
  filter: '<path d="M2 9h8c5 0 5 10 12 10"/>',
  pitch: '<path d="M7 20V5M3.5 8.5 7 5l3.5 3.5M17 4v15M13.5 15.5 17 19l3.5-3.5"/>',
  util: '<circle cx="12" cy="12" r="8"/><path d="M12 4v8"/>',
  none: '<circle cx="12" cy="12" r="7.5" stroke-dasharray="3 4"/>', // modelo que esta versão não conhece
};
export const catIcon = cat => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[cat] || ICONS.none}</svg>`;
export const blockIcon = which => (which
  ? '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="3.6"/><circle cx="12" cy="12" r="5.6"/><circle cx="12" cy="12" r="1.900" fill="currentColor"/></svg>'
  : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 7c0-2.6 8-2.6 8 0"/><rect x="1.8" y="7" width="20.4" height="12.6" rx="2.2"/><path d="M1.8 11.2h20.4"/><path d="M5.2 9.1h.01M8.2 9.1h.01M11.2 9.1h.01M14.2 9.1h.01" stroke-width="2"/><path d="M17.4 9.1h1.6"/><path d="M5.6 14v2.9M8.8 14v2.9M12 14v2.9M15.2 14v2.9M18.4 14v2.9" stroke-width="1.5"/><path d="M5 19.6v1.6M19 19.6v1.6"/></svg>');
