// Cenas: por preset, um conjunto de efeitos ligados/desligados. Ficam guardadas neste navegador (localStorage),
// não na Nano: a Nano não tem cenas. Aplicar uma cena é mandar o liga/desliga de cada posição que precisa mudar.
// O "padrão" do preset (como ele está gravado na Nano) faz parte da volta: padrão → cena 1 → … → padrão.
//
// Cada preset guarda também o nome que tinha quando as cenas foram criadas: se o preset daquele número for
// trocado por outro na Nano (nome diferente), as cenas antigas deixam de valer em vez de mexer no preset errado.

export const MAX_SCENES = 8;
const SLOTS = 5;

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
  add(preset, name, on, label) {
    let list = this.list(preset, name);
    if (list.length >= MAX_SCENES) return -1;
    if (!this.all[preset] || this.all[preset].list !== list) { list = []; this.all[preset] = { name, list }; }
    list.push({ name: label || this.freeName(list), on: Array.from({ length: SLOTS }, (_, i) => (on[i] ? 1 : 0)) });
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
  update(preset, name, i, on) {
    const s = this.list(preset, name)[i];
    if (!s) return false;
    s.on = Array.from({ length: SLOTS }, (_, k) => (on[k] ? 1 : 0));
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
