// Cenas: por preset, um conjunto de efeitos ligados/desligados. Ficam guardadas neste navegador (localStorage),
// não na Nano: a Nano não tem cenas. Aplicar uma cena é mandar o liga/desliga de cada posição que precisa mudar.
// O "padrão" do preset (como ele está gravado na Nano) faz parte da volta: padrão → cena 1 → … → padrão.
//
// Cada preset guarda também o nome que tinha quando as cenas foram criadas: se o preset daquele número for
// trocado por outro na Nano (nome diferente), as cenas antigas deixam de valer em vez de mexer no preset errado.

export const MAX_SCENES = 3; // decisão do Jota (18/12/2026); eram 8. Cenas a mais, gravadas antes, continuam valendo
const SLOTS = 5;

// Valores de efeito numa cena (pedido do Jota, 18/12/2026): além do liga/desliga, a cena guarda os valores dos
// efeitos LIGADOS que estavam diferentes do preset gravado: fx = { posição: { t: modelo, v: { índice: valor } } }.
// Junto das cenas fica também o valor GRAVADO de cada um desses parâmetros (basefx, mesmo formato), para o padrão
// do preset e as cenas que não mexem nele poderem devolvê-lo. Valores de outro modelo (preset regravado com outro
// efeito na posição) não valem.
const EPS = 1e-6;
function tidyFx(fx) { // só posições e índices válidos, só números de 0 a 1; null se não sobra nada
  const out = {};
  for (const [slot, e] of Object.entries(fx || {})) {
    if (!(Number(slot) >= 0 && Number(slot) < SLOTS) || !e || !Number.isInteger(e.t) || !e.v) continue;
    const v = {};
    for (const [i, x] of Object.entries(e.v)) if (Number.isInteger(Number(i)) && Number(i) >= 0 && typeof x === 'number' && x >= 0 && x <= 1) v[i] = x;
    if (Object.keys(v).length) out[slot] = { t: e.t, v };
  }
  return Object.keys(out).length ? out : null;
}
const valuesOf = (fx, slot, type) => (fx?.[slot] && fx[slot].t === type ? fx[slot].v : null);
// Quantos valores a cena guarda (dos modelos que o preset tem agora, se `types` vier).
export function countFx(fx, types) {
  let n = 0;
  for (const [slot, e] of Object.entries(fx || {})) if (!types || types[slot] === e.t) n += Object.keys(e.v).length;
  return n;
}
export function sameFx(a, b, types) {
  for (let slot = 0; slot < SLOTS; slot++) {
    const t = types ? types[slot] : (a?.[slot] || b?.[slot])?.t, x = valuesOf(a, slot, t) || {}, y = valuesOf(b, slot, t) || {};
    const keys = new Set([...Object.keys(x), ...Object.keys(y)]);
    for (const k of keys) if (x[k] === undefined || y[k] === undefined || Math.abs(x[k] - y[k]) > EPS) return false;
  }
  return true;
}
// O que mandar à Nano para ir a uma posição da volta (`sceneFx` = os valores da cena; null = padrão do preset):
// todo parâmetro que alguma cena do preset guarda, com o valor da posição (o da cena, ou o gravado se ela não mexe
// nele) e o gravado. `types` = os modelos que o preset tem agora.
export function sceneTargets(list, basefx, sceneFx, types) {
  const out = [];
  for (let slot = 0; slot < SLOTS; slot++) {
    const t = types?.[slot];
    if (!t) continue;
    const base = valuesOf(basefx, slot, t) || {}, own = valuesOf(sceneFx, slot, t) || {};
    const keys = new Set(Object.keys(base));
    for (const s of list) for (const k of Object.keys(valuesOf(s.fx, slot, t) || {})) keys.add(k);
    for (const k of [...keys].sort((a, b) => a - b)) {
      const value = own[k] ?? base[k];
      if (value !== undefined) out.push({ slot, index: Number(k), value, base: base[k] });
    }
  }
  return out;
}
// Dá para voltar ao padrão só com mensagens? Só se o valor gravado de tudo o que as cenas mexem é conhecido.
export function baseComplete(list, basefx, types) {
  for (let slot = 0; slot < SLOTS; slot++) {
    const t = types?.[slot], base = valuesOf(basefx, slot, t) || {};
    for (const s of list) for (const k of Object.keys(valuesOf(s.fx, slot, t) || {})) if (base[k] === undefined) return false;
  }
  return true;
}

// Captura, Cab/IR e botões da captura na cena (pedido do Jota, 18/12/2026: "quero incluir! Inclusive também quero
// incluir a captura e o cab/ir"). Na cena: amp = { botão 0-4: 0-255 } (Gain, Level, Bass, Mid, Treble), cap e cab =
// o lugar (captura 1-25, cab 1-5, 0 = desligado, -1 = o item da Library do preset), capn e cabn = o nome que estava
// nesse lugar (só para mostrar e avisar se mudou). Como nos valores de efeito, a cena guarda só o que estava
// diferente do preset gravado (ou tudo, se o gravado não era conhecido), e o gravado fica junto das cenas (basex,
// mesmo formato) para o padrão e as cenas que não mexem nisso poderem devolvê-lo.
const KNOBS = 5, PLACES = { cap: 25, cab: 5 };
export function tidyExtra(x) {
  const out = {}, amp = {};
  for (const [k, raw] of Object.entries(x?.amp || {})) if (Number.isInteger(Number(k)) && Number(k) >= 0 && Number(k) < KNOBS && Number.isInteger(raw) && raw >= 0 && raw <= 255) amp[k] = raw;
  if (Object.keys(amp).length) out.amp = amp;
  for (const key of ['cap', 'cab']) {
    if (!Number.isInteger(x?.[key]) || x[key] < -1 || x[key] > PLACES[key]) continue;
    out[key] = x[key];
    if (typeof x[key + 'n'] === 'string' && x[key + 'n']) out[key + 'n'] = x[key + 'n'].slice(0, 60);
  }
  return out;
}
// O que a cena guarda além dos efeitos: quais botões, e se guarda a captura e o cab.
export function countExtra(x) {
  const t = tidyExtra(x), knobs = Object.keys(t.amp || {}).map(Number);
  return { knobs, cap: t.cap !== undefined, cab: t.cab !== undefined, any: knobs.length > 0 || t.cap !== undefined || t.cab !== undefined };
}
// Onde tudo isso tem de ficar numa posição da volta (`scene` = a cena; null = padrão do preset): cada botão e cada
// bloco que alguma cena do preset guarda, com o valor da posição (o da cena, ou o gravado se ela não mexe nele).
// O que não se sabe fica de fora (não é mexido).
export function extraTargets(list, base, scene) {
  const b = tidyExtra(base), own = tidyExtra(scene), out = { amp: {} };
  const all = [...list.map(tidyExtra), own];
  for (let k = 0; k < KNOBS; k++) {
    if (!all.some(x => x.amp?.[k] !== undefined)) continue;
    const v = own.amp?.[k] ?? b.amp?.[k];
    if (v !== undefined) out.amp[k] = v;
  }
  for (const key of ['cap', 'cab']) {
    if (!all.some(x => x[key] !== undefined)) continue;
    const v = own[key] ?? b[key];
    if (v !== undefined) out[key] = v;
  }
  return out;
}
// Dá para voltar ao padrão só com mensagens? Só se o gravado de tudo o que as cenas mexem é conhecido.
export function extraComplete(list, base) {
  const b = tidyExtra(base);
  for (const x of list.map(tidyExtra)) {
    for (const k of Object.keys(x.amp || {})) if (b.amp?.[k] === undefined) return false;
    for (const key of ['cap', 'cab']) if (x[key] !== undefined && b[key] === undefined) return false;
  }
  return true;
}
// Duas cenas pedem a mesma captura, o mesmo cab e os mesmos botões? Compara o efeito, não a escrita: o que uma
// não guarda vale o gravado.
export function sameExtra(a, b, base) {
  const g = tidyExtra(base), x = tidyExtra(a), y = tidyExtra(b);
  for (let k = 0; k < KNOBS; k++) if ((x.amp?.[k] ?? g.amp?.[k]) !== (y.amp?.[k] ?? g.amp?.[k])) return false;
  return ['cap', 'cab'].every(key => (x[key] ?? g[key]) === (y[key] ?? g[key]));
}
// A Nano está como a posição pede? `now` = { amp: [5 valores], cap, cab } de agora (o que não se sabe não conta).
export function extraFits(target, now) {
  for (const [k, raw] of Object.entries(target.amp || {})) if (now.amp && now.amp[k] !== raw) return false;
  return ['cap', 'cab'].every(key => target[key] === undefined || !Number.isInteger(now[key]) || now[key] === target[key]);
}
function putExtra(scene, extra) {
  for (const key of ['amp', 'cap', 'cab', 'capn', 'cabn']) delete scene[key];
  Object.assign(scene, tidyExtra(extra));
}

// Mesma cena? Só contam as posições que têm efeito (types[i] != 0); sem a lista de modelos, contam todas.
export function sameScene(a, b, types) {
  if (!a || !b) return false;
  for (let i = 0; i < SLOTS; i++) if ((!types || types[i]) && !!a[i] !== !!b[i]) return false;
  return true;
}
export function matchScene(list, on, types) {
  return on ? list.findIndex(s => sameScene(s.on, on, types)) : -1;
}

export class Scenes {
  constructor(storage, key = 'scenes') {
    this.storage = storage; this.key = key;
    // Guardado estragado (outra coisa que não uma relação de presets) não derruba a página: começa vazio.
    let d = null;
    try { d = JSON.parse(storage.getItem(key) || '{}'); } catch { /* começa vazio */ }
    this.all = d && typeof d === 'object' && !Array.isArray(d) ? d : {};
  }
  save() { this.storage.setItem(this.key, JSON.stringify(this.all)); }

  // Cenas do preset `preset` (1-64) chamado `name`. Lista vazia se não há ou se eram de outro preset.
  list(preset, name) {
    const e = this.all[preset];
    return e && e.name === name && Array.isArray(e.list) ? e.list : [];
  }
  // Grava o estado `on` (5 posições) como cena nova. Devolve o índice, ou -1 se o preset já está cheio.
  add(preset, name, on, label, fx, extra) {
    let list = this.list(preset, name);
    if (list.length >= MAX_SCENES) return -1;
    if (!this.all[preset] || this.all[preset].list !== list) { list = []; this.all[preset] = { name, list }; }
    const scene = { name: label || this.freeName(list), on: Array.from({ length: SLOTS }, (_, i) => (on[i] ? 1 : 0)) };
    if (tidyFx(fx)) scene.fx = tidyFx(fx);
    putExtra(scene, extra);
    list.push(scene);
    this.save();
    return list.length - 1;
  }
  // Padrão do preset (os efeitos como a Nano o carrega), guardado junto das cenas dele. null se não se sabe.
  base(preset, name) {
    const e = this.all[preset];
    return e && e.name === name && Array.isArray(e.base) ? e.base : null;
  }
  setBase(preset, name, on) {
    const e = this.all[preset];
    if (!e || e.name !== name || !on) return false;
    const base = Array.from({ length: SLOTS }, (_, i) => (on[i] ? 1 : 0));
    if (e.base && base.every((v, i) => v === e.base[i])) return false; // nada mudou: não regrava
    e.base = base;
    this.save();
    return true;
  }
  // Valores gravados do preset para os parâmetros que as cenas mexem: { posição: { t: modelo, v: { índice: valor } } }.
  baseValues(preset, name) {
    const e = this.all[preset];
    return e && e.name === name && e.basefx ? e.basefx : {};
  }
  // Junta valores gravados aos guardados (`values` = { índice: valor }). Outro modelo na posição: os antigos saem.
  setBaseValues(preset, name, slot, type, values) {
    const e = this.all[preset], add = tidyFx({ [slot]: { t: type, v: values } });
    if (!e || e.name !== name || !add) return false;
    e.basefx ??= {};
    const cur = e.basefx[slot]?.t === type ? e.basefx[slot] : (e.basefx[slot] = { t: type, v: {} });
    let changed = false;
    for (const [i, x] of Object.entries(add[slot].v)) if (cur.v[i] !== x) { cur.v[i] = x; changed = true; }
    if (changed) this.save();
    return changed;
  }
  // Captura, cab e botões como o preset está gravado: { amp: { botão: valor }, cap, cab }, só o que se sabe.
  baseExtra(preset, name) {
    const e = this.all[preset];
    return e && e.name === name ? tidyExtra(e.basex) : {};
  }
  // Junta ao guardado o que se sabe agora do gravado (o que vier substitui; o resto fica).
  setBaseExtra(preset, name, x) {
    const e = this.all[preset], add = tidyExtra(x);
    if (!e || e.name !== name) return false;
    const cur = tidyExtra(e.basex), next = { ...cur, ...add };
    if (cur.amp || add.amp) next.amp = { ...cur.amp, ...add.amp };
    if (JSON.stringify(next) === JSON.stringify(cur)) return false;
    e.basex = next;
    this.save();
    return true;
  }
  // Esquece todos os padrões guardados (as cenas ficam). Devolve quantos eram.
  dropBases() {
    let n = 0;
    for (const e of Object.values(this.all)) if (e && e.base) { delete e.base; n++; }
    if (n) this.save();
    return n;
  }
  freeName(list) {
    for (let n = list.length + 1; ; n++) if (!list.some(s => s.name === `Cena ${n}`)) return `Cena ${n}`;
  }
  update(preset, name, i, on, fx, extra) {
    const s = this.list(preset, name)[i];
    if (!s) return false;
    s.on = Array.from({ length: SLOTS }, (_, k) => (on[k] ? 1 : 0));
    if (tidyFx(fx)) s.fx = tidyFx(fx); else delete s.fx;
    putExtra(s, extra);
    this.save();
    return true;
  }
  // Passagem gradual (js/morph.js): em quanto tempo a cena chega (`gin`) e sai para o padrão (`gout`). '' = na hora.
  setGlide(preset, name, i, which, code) {
    const s = this.list(preset, name)[i], key = which === 'out' ? 'gout' : 'gin';
    if (!s || typeof code !== 'string' || !/^(|\d{1,2}[sc])$/.test(code)) return false;
    if (code) s[key] = code; else delete s[key];
    this.save();
    return true;
  }
  rename(preset, name, i, label) {
    const s = this.list(preset, name)[i];
    if (!s || !label.trim()) return false;
    s.name = label.trim().slice(0, 24);
    this.save();
    return true;
  }
  remove(preset, name, i) {
    const list = this.list(preset, name);
    if (!list[i]) return false;
    list.splice(i, 1);
    if (!list.length) delete this.all[preset];
    this.save();
    return true;
  }
  move(preset, name, i, dir) {
    const list = this.list(preset, name), j = i + dir;
    if (!list[i] || !list[j]) return false;
    [list[i], list[j]] = [list[j], list[i]];
    this.save();
    return true;
  }
}
