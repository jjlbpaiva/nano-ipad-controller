// Cenas: por preset, um conjunto de efeitos ligados/desligados. Ficam guardadas neste navegador (localStorage),
// não na Nano: a Nano não tem cenas. Aplicar uma cena é mandar o liga/desliga de cada posição que precisa mudar.
// O "padrão" do preset (como ele está gravado na Nano) faz parte da volta: padrão → cena 1 → … → padrão.
//
// Cada preset guarda também o nome que tinha quando as cenas foram criadas: se o preset daquele número for
// trocado por outro na Nano (nome diferente), as cenas antigas deixam de valer em vez de mexer no preset errado.

export const MAX_SCENES = 8;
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
    try { this.all = JSON.parse(storage.getItem(key) || '{}') || {}; } catch { this.all = {}; }
  }
  save() { this.storage.setItem(this.key, JSON.stringify(this.all)); }

  // Cenas do preset `preset` (1-64) chamado `name`. Lista vazia se não há ou se eram de outro preset.
  list(preset, name) {
    const e = this.all[preset];
    return e && e.name === name && Array.isArray(e.list) ? e.list : [];
  }
  // Grava o estado `on` (5 posições) como cena nova. Devolve o índice, ou -1 se o preset já está cheio.
  add(preset, name, on, label, fx) {
    let list = this.list(preset, name);
    if (list.length >= MAX_SCENES) return -1;
    if (!this.all[preset] || this.all[preset].list !== list) { list = []; this.all[preset] = { name, list }; }
    const scene = { name: label || this.freeName(list), on: Array.from({ length: SLOTS }, (_, i) => (on[i] ? 1 : 0)) };
    if (tidyFx(fx)) scene.fx = tidyFx(fx);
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
  update(preset, name, i, on, fx) {
    const s = this.list(preset, name)[i];
    if (!s) return false;
    s.on = Array.from({ length: SLOTS }, (_, k) => (on[k] ? 1 : 0));
    if (tidyFx(fx)) s.fx = tidyFx(fx); else delete s.fx;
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
