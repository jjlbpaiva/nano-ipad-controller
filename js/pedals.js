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
