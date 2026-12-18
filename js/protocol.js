// Protocolo Bluetooth da Neural DSP Nano Cortex (NanOS 2.3.0). NÃO é BLE MIDI: é proprietário.
//
// Origem: DrD85/nano-cortex-controller (MIT, commit 7e19f2a, 11/12/2026), arquivos nano_state.c/.h,
// reescritos aqui em JavaScript. Os mesmos layouts foram conferidos na Nano do Jota em 16 e 17/12/2026
// pelo projeto anterior (jjlbpaiva/midi-foot-controller, docs/09). Nada aqui foi inventado: o que não
// está na referência fica de fora.
//
// GATT: serviço A002 (A003 em algumas unidades), escrita em C304 (com resposta), notificações em C305.
// Quadro: [tamanho = total − 2] C0 [payload protobuf] [tipo u32 little-endian], até 257 bytes.
// Respostas longas chegam em vários pacotes: byte 1 com 0x40 no primeiro e 0x80 no último.

export const UUID = {
  services: [0xa002, 0xa003].map(n => `0000${n.toString(16)}-0000-1000-8000-00805f9b34fb`),
  write: '0000c304-0000-1000-8000-00805f9b34fb',
  notify: '0000c305-0000-1000-8000-00805f9b34fb',
};

export const MSG = {
  StateRequest: 1, StateResponse: 2, SavePreset: 3, Value: 26, Selector: 28,
  SetPresetSlots: 29, SetPresetSlotsResponse: 30, Bypass: 31, FxValue: 99,
  DirtyChanged: 115, TunerMode: 127, TunerMetering: 128, FxType: 136,
  FxParamsRequest: 137, FxParamsResponse: 138, TempoScreen: 145,
};

export const PRESETS = 64;
export const CAPTURE_SLOTS = 25;   // 5 bancos de 5 lugares
export const CAB_SLOTS = 5;
export const FX_SLOTS = 5;
export const SLOT_NAMES = ['PRE 1', 'PRE 2', 'POST 1', 'POST 2', 'POST 3'];

// ---------- quadro ----------

export function frame(type, payload) {
  const p = Uint8Array.from(payload);
  if (p.length + 6 > 257) throw new RangeError('quadro da Nano grande demais');
  const f = new Uint8Array(p.length + 6);
  f[0] = p.length + 4;
  f[1] = 0xc0;
  f.set(p, 2);
  for (let i = 0; i < 4; i++) f[2 + p.length + i] = (type >>> (8 * i)) & 0xff;
  return f;
}

// O estado completo passa de 10 KB (21 pacotes na Nano do Jota). Mesmo limite do aplicativo nativo.
const MAX_MESSAGE = 64 * 1024;

// Junta os pacotes de notificação; devolve {type, payload} quando a mensagem fecha.
export class Reassembler {
  constructor() { this.buf = []; this.active = false; }
  push(packet) {
    const p = packet instanceof Uint8Array ? packet : new Uint8Array(packet);
    if (p.length < 2) return null;
    const flags = p[1];
    if (flags & 0x40) { this.buf = []; this.active = true; }
    if (!this.active) return null;
    if (this.buf.length + p.length - 2 > MAX_MESSAGE) { this.active = false; this.buf = []; return null; }
    for (let i = 2; i < p.length; i++) this.buf.push(p[i]);
    if (!(flags & 0x80)) return null;
    this.active = false;
    const m = this.buf; this.buf = [];
    if (m.length < 4) return null;
    const n = m.length - 4;
    const type = (m[n] | (m[n + 1] << 8) | (m[n + 2] << 16) | (m[n + 3] << 24)) >>> 0;
    return { type, payload: Uint8Array.from(m.slice(0, n)) };
  }
}

// ---------- protobuf mínimo ----------

function readVarint(d, pos) {
  let v = 0n, shift = 0n;
  while (pos.i < d.length && shift < 70n) {
    const b = d[pos.i++];
    v |= BigInt(b & 0x7f) << shift;
    if (!(b & 0x80)) return v;
    shift += 7n;
  }
  return null;
}

// Campos de uma mensagem, um a um; para no fim ou no primeiro campo malformado.
export function fields(d) {
  const out = [];
  const pos = { i: 0 };
  let complete = true;
  while (pos.i < d.length) {
    const tag = readVarint(d, pos);
    if (tag === null) { complete = false; break; }
    const field = Number(tag >> 3n), wire = Number(tag & 7n);
    if (wire === 0) {
      const v = readVarint(d, pos);
      if (v === null) { complete = false; break; }
      out.push({ field, wire, value: v });
      continue;
    }
    let n;
    if (wire === 1) n = 8;
    else if (wire === 5) n = 4;
    else if (wire === 2) { const l = readVarint(d, pos); if (l === null) { complete = false; break; } n = Number(l); }
    else { complete = false; break; }
    if (n > d.length - pos.i) { complete = false; break; }
    out.push({ field, wire, data: d.subarray(pos.i, pos.i + n) });
    pos.i += n;
  }
  out.complete = complete && pos.i === d.length;
  return out;
}

// Número de um campo varint, também quando chega como bytes com um varint dentro.
function num(f) {
  if (f.wire === 0) return Number(BigInt.asUintN(32, f.value));
  if (f.wire === 2) { const v = readVarint(f.data, { i: 0 }); return v === null ? 0 : Number(BigInt.asUintN(32, v)); }
  return 0;
}
const utf8 = new TextDecoder();
function nestedString(data, field) {
  for (const f of fields(data)) if (f.field === field && f.wire === 2) return utf8.decode(f.data);
  return null;
}
function f32(data) { return new DataView(data.buffer, data.byteOffset, 4).getFloat32(0, true); }

export function fieldVarint(payload, field) {
  for (const f of fields(payload)) if (f.field === field) return num(f);
  return 0;
}

// ---------- StateResponse (2) ----------
// 13 preset atual (0-based), 14/15/38/39 presets nos slots A1/B1/A2/B2, 18 presets[] {1 nome} (estado completo),
// 31 fxBypass (5 bytes, 0 = ligado), 48-52 modelo de cada posição, 41 alterado sem gravar, 24 versão,
// 32 captura em uso {2 nome}, 33 cab em uso {2 nome}, 46 afinação de referência (float), 63 afinador mudo,
// 23 contexto (1 = modo de captura), 3-7 botões da captura: Gain, Level, Bass, Mid, Treble (0-255),
// 55 tempo global (senão é por preset), 56 tempo em BPM (float32), 61 clock MIDI externo mandando o tempo.
// Captura e Cab/IR: 9 banco da captura (1-5), 11 posição no banco (1-5; 0 = captura desligada), 12 cab (1-5;
// 0 = desligado); só no estado completo: 17 capturas[] {1 código, 2 nome} (25 lugares) e 19 cabs[] {1 nome,
// 3 "nome/microfone"} (5 lugares); o cab em uso (33) também traz o caminho no campo 3.
// Posição 6 (campos 11 e 12): item que veio da Library e não ocupa nenhum lugar. Não está na referência; foi lido
// na Nano do Jota em 17/12/2026 (docs/09 do projeto anterior). Por isso as posições saem daqui como a Nano as mandou.
// A Nano omite campos que valem 0.
export function parseState(payload) {
  const fs = fields(payload);
  const s = {
    complete: fs.complete, context: 0, preset: 1, slots: [0, 0, 0, 0], dirty: false,
    fxOn: null, fxType: [0, 0, 0, 0, 0], names: null, firmware: null,
    capture: null, cab: null, tunerHz: null, tunerMuted: false, amp: [0, 0, 0, 0, 0],
    tempo: null, tempoGlobal: false, extClock: false,
    capBank: 1, capPos: 0, cabPos: 0, cabMic: '', captures: null, cabs: null,
  };
  let presetIndex = 0, fxSeen = false;
  for (const f of fs) {
    switch (f.field) {
      case 3: case 4: case 5: case 6: case 7: s.amp[f.field - 3] = Math.min(255, num(f)); break;
      case 13: presetIndex = num(f); break;
      case 14: s.slots[0] = num(f); break;
      case 15: s.slots[1] = num(f); break;
      case 38: s.slots[2] = num(f); break;
      case 39: s.slots[3] = num(f); break;
      case 41: s.dirty = num(f) !== 0; break;
      case 23: s.context = num(f); break;
      case 63: s.tunerMuted = num(f) !== 0; break;
      case 24: if (f.wire === 2) s.firmware = utf8.decode(f.data); break;
      case 55: s.tempoGlobal = num(f) !== 0; break;
      case 56: if (f.wire === 5) { const bpm = f32(f.data); if (bpm >= 20 && bpm <= 400) s.tempo = bpm; } break;
      case 61: s.extClock = num(f) !== 0; break;
      case 46: if (f.wire === 5) { const hz = f32(f.data); if (hz >= 400 && hz <= 480) s.tunerHz = hz; } break;
      case 31:
        if (f.wire === 2 && f.data.length >= FX_SLOTS) { s.fxOn = Array.from(f.data.subarray(0, FX_SLOTS), b => b === 0); fxSeen = true; }
        break;
      case 48: case 49: case 50: case 51: case 52: s.fxType[f.field - 48] = num(f); break;
      case 9: s.capBank = num(f); break;
      case 11: s.capPos = num(f); break;
      case 12: s.cabPos = num(f); break;
      case 17: if (f.wire === 2) (s.captures ??= []).push(nestedString(f.data, 2) ?? ''); break;
      case 19:
        if (f.wire === 2) { const name = nestedString(f.data, 1) ?? ''; (s.cabs ??= []).push({ name, mic: microphone(name, nestedString(f.data, 3) ?? '') }); }
        break;
      case 32: if (f.wire === 2) s.capture = nestedString(f.data, 2) ?? ''; break;
      case 33:
        if (f.wire === 2) { s.cab = nestedString(f.data, 2) ?? ''; s.cabMic = microphone(s.cab, nestedString(f.data, 3) ?? ''); }
        break;
      case 18:
        if (f.wire === 2) { (s.names ??= []).push(nestedString(f.data, 1) ?? ''); }
        break;
      default: break;
    }
  }
  if (!fxSeen) s.fxType = null; // sem a lista de on/off, os modelos também não valem
  s.preset = presetIndex + 1;
  if (s.names) while (s.names.length < PRESETS) s.names.push('');
  if (s.capBank < 1 || s.capBank > 5) s.capBank = 1; // como a referência
  if (s.captures) { s.captures.length = Math.min(s.captures.length, CAPTURE_SLOTS); while (s.captures.length < CAPTURE_SLOTS) s.captures.push(''); }
  if (s.cabs) { s.cabs.length = Math.min(s.cabs.length, CAB_SLOTS); while (s.cabs.length < CAB_SLOTS) s.cabs.push({ name: '', mic: '' }); }
  return s;
}
// O microfone de um IR: o caminho é "nome/microfone", e o microfone pode ter uma barra dele mesmo ("57/2").
// Separa pelo prefixo "nome/", não pela última barra (visto na Nano do Jota, 17/12/2026).
export function microphone(name, path) {
  return name && path.length > name.length + 1 && path.startsWith(name + '/') ? path.slice(name.length + 1) : '';
}

// SetPresetSlots (29) vindo da Nano (preset trocado no próprio pedal): 4 preset (0-based), 5-8 slots.
export function parsePresetChange(payload) {
  return { preset: fieldVarint(payload, 4) + 1, slots: [5, 6, 7, 8].map(n => fieldVarint(payload, n)) };
}

// TunerMetering (128): 4 nota, 5 cents (float32 ou double), 7 centrado.
export function parseTuner(payload) {
  const r = { note: '', cents: 0, centered: false };
  for (const f of fields(payload)) {
    if (f.field === 4 && f.wire === 2) r.note = utf8.decode(f.data);
    else if (f.field === 5 && f.wire === 5) r.cents = f32(f.data);
    else if (f.field === 5 && f.wire === 1) r.cents = new DataView(f.data.buffer, f.data.byteOffset, 8).getFloat64(0, true);
    else if (f.field === 7) r.centered = num(f) !== 0;
  }
  r.valid = r.note !== '';
  return r;
}

// ---------- pedidos ----------

function varint(v) {
  const out = [];
  let x = BigInt.asUintN(64, BigInt(v)); // int32 negativo vira varint de 10 bytes com sinal estendido
  while (x > 0x7fn) { out.push(Number(x & 0x7fn) | 0x80); x >>= 7n; }
  out.push(Number(x));
  return out;
}

// StateRequest { 1: READ } -> tudo, com os nomes dos 64 presets.
export const fullStateRequest = () => [0x08, 0x03];
// StateRequest { 1: READ, 3: 1, 4: 1, 5: 1 } -> só o preset atual.
export const currentStateRequest = () => [0x08, 0x03, 0x18, 0x01, 0x20, 0x01, 0x28, 0x01];

// SetPresetSlots { 3 contexto = 0, 4 preset (0-based), 5-8 slots = -1 (sem mudança),
// 9 slot do footswitch que tem esse preset, senão 4 (outro) }.
export function presetChange(preset, slots = [0, 0, 0, 0]) {
  const index = preset - 1;
  let current = slots.indexOf(index);
  if (current < 0) current = 4;
  const out = [0x18, 0x00, 0x20, ...varint(index)];
  for (let field = 5; field <= 8; field++) out.push(field << 3, ...varint(-1));
  out.push(0x48, current);
  return out;
}

// Resposta à troca feita no pedal { 4: sucesso }. Sem ela a Nano fica esperando.
export const presetChangeAck = () => [0x20, 0x01];

// BypassControl { 1: 1, 3: posição (FX 1-5 = 4-8), 4: 0 = ligado, 1 = desligado }.
export const fxBypass = (slot, on) => [0x08, 0x01, 0x18, 4 + slot, 0x20, on ? 0 : 1];

// TunerMode { 4: ligado, 5: referência (float32), 6: liveTuner, 7: mudo }.
export function tunerMode(on, hz = 440, muted = false) {
  if (!on) return [0x20, 0x00];
  const b = new Uint8Array(4);
  new DataView(b.buffer).setFloat32(0, hz, true);
  return [0x20, 0x01, 0x2d, ...b, 0x30, 0x01, 0x38, muted ? 1 : 0];
}

// ---------- captura e Cab/IR ----------
// SelectorValue (28) { 3: qual, 4: valor }: qual 4 = banco e captura de uma vez (valor 0-24), 1 = posição no banco
// em uso (0 = desligar a captura), 3 = cab (1-5; 0 = desligar).
const selector = (which, value) => [0x18, which, 0x20, value];
// Lugar 1-25 (pelo "banco e captura", como o editor escolhe); 0 = desligar.
export const captureSelect = slot => (slot ? selector(4, slot - 1) : selector(1, 0));
export const cabSelect = slot => selector(3, slot);
// A posição que a Nano informa para o item da Library (campos 11 e 12). Mandada de volta no seletor (1 = posição
// da captura, 3 = cab) traz esse item de volta depois de escolher um lugar ou desligar. FORA DA REFERÊNCIA: testado
// na Nano do Jota (NanOS 2.3.0) em 17/12/2026, uma vez cada, sem gravar. Só mandar para um preset cujo próprio
// estado mostrou essa posição.
export const LIBRARY_POSITION = 6;
export const captureLibrary = () => selector(1, LIBRARY_POSITION);
export const cabLibrary = () => selector(3, LIBRARY_POSITION);

// ---------- gravar o preset ----------
// SavePreset (3) { 1: UPDATE, 3: preset (0-based), 5: nome }: grava o preset em uso no lugar dele, com o nome
// dado (o mesmo que ele já tem). Devolve null se o nome não cabe numa mensagem (como a referência: 96 bytes).
export function savePreset(preset, name) {
  const b = new TextEncoder().encode(name);
  if (b.length + 8 > 96) return null;
  return [0x08, 0x01, 0x18, ...varint(preset - 1), 0x2a, ...varint(b.length), ...b];
}

// ---------- valores (Edição Rápida) ----------
export const AMP = { gain: 0, level: 1, bass: 2, mid: 3, treble: 4 };

// ValueMessage (26) { 3: qual botão da captura (AMP), 4: valor 0-255, 5: 0 }.
export function ampKnob(knob, value) {
  const v = Math.max(0, Math.min(255, Math.round(value)));
  return [0x18, knob, 0x20, ...varint(v), 0x28, 0x00];
}

// FxValue (99) { 1: 1, 3: posição 0-4, 4: índice do parâmetro, 5: valor 0-1 (float32) }.
export function fxParam(slot, param, normalized) {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setFloat32(0, normalized, true);
  return [0x08, 0x01, 0x18, slot, 0x20, param, 0x2d, ...b];
}

// FxType (136) { 3: posição 0-4, 4: modelo }: troca o efeito da posição.
export const fxModelSelect = (slot, type) => [0x18, slot, 0x20, ...varint(type)];

// FxParameters (137) { 1: READ, 3: posição 0-4 }. NUNCA para um efeito desligado: travou a Nano (nota do DrD85).
export const fxParamsRequest = slot => [0x08, 0x03, 0x18, slot];

// Resposta (138) { 4: valores 0-1 (float32 em sequência), na ordem dos índices }. Não diz de qual posição é.
export function parseFxParams(payload) {
  for (const f of fields(payload)) {
    if (f.field !== 4 || f.wire !== 2) continue;
    const view = new DataView(f.data.buffer, f.data.byteOffset, f.data.byteLength);
    return Array.from({ length: Math.floor(f.data.length / 4) }, (_, i) => view.getFloat32(4 * i, true));
  }
  return [];
}

// ---------- tempo (Tap) ----------
// TempoScreenMessage (145, NanOS 2.3.0), como o Cortex Cloud 2.8.3 a preenche (referência do DrD85): 3 tela de
// tempo aberta, 4 tempo global, 5 tempo em BPM (float32), 6 clock MIDI externo, 7 volume do metrônomo (dB, float32),
// 8 metrônomo mudo, 9 compasso, 10 figura, 11 som. É um estado inteiro: todo campo vai sempre, e campo que falta
// vale 0 / desligado. Fechar a tela manda só { 3: false }. Não existe mensagem de "tap": quem mede as pisadas é
// a página, e o que vai para a Nano é o tempo pronto.
export const TEMPO_MIN = 40, TEMPO_MAX = 240;   // faixa do aplicativo
// Metrônomo como o aplicativo começa: desligado, 0 dB, 4/4, 1/4, Blip.
export const METRO_DEFAULT = { muted: true, volumeDb: 0, timeSig: 2, noteLen: 0, sound: 0 };

export function tempoScreen(t) {
  if (!t.active) return [0x18, 0x00];
  const f32le = v => { const b = new Uint8Array(4); new DataView(b.buffer).setFloat32(0, v, true); return [...b]; };
  return [0x18, 1, 0x20, t.global ? 1 : 0, 0x2d, ...f32le(t.tempo), 0x30, t.extClock ? 1 : 0, 0x3d, ...f32le(t.volumeDb),
    0x40, t.muted ? 1 : 0, 0x48, ...varint(t.timeSig), 0x50, ...varint(t.noteLen), 0x58, ...varint(t.sound)];
}

// A mesma mensagem vinda da Nano (a tela de tempo dela abriu ou fechou; traz o metrônomo quando ela o manda).
export function parseTempo(payload) {
  const t = { active: false, hasScreen: false, global: false, tempo: 0, extClock: false, volumeDb: 0, hasVolume: false,
    muted: false, timeSig: 0, noteLen: 0, sound: 0 };
  for (const f of fields(payload)) {
    const n = f.wire === 0 ? num(f) : 0, v = f.wire === 5 ? f32(f.data) : 0;
    switch (f.field) {
      case 3: t.active = n !== 0; t.hasScreen = true; break;
      case 4: t.global = n !== 0; break;
      case 5: t.tempo = v; break;
      case 6: t.extClock = n !== 0; break;
      case 7: t.volumeDb = v; t.hasVolume = true; break;
      case 8: t.muted = n !== 0; break;
      case 9: t.timeSig = n; break;
      case 10: t.noteLen = n; break;
      case 11: t.sound = n; break;
      default: break;
    }
  }
  return t;
}
