// Ligação com a Nano Cortex por Web Bluetooth (no iPad: navegador Bluefy) e uma Nano simulada (DEMO).
//
// Estados (nunca mostrar SYNC sem confirmação):
//   disconnected  nenhuma Nano escolhida / ligação desfeita
//   searching     esperando a Nano aparecer (reconexão automática)
//   connecting    abrindo a ligação
//   syncing       pedido feito, esperando o estado da Nano confirmar
//   synced        o estado que está na tela veio da Nano
//   error         a Nano não respondeu ou respondeu quebrado depois das novas tentativas

import { SETTLE_MS, sleep, within, forgotten, canWatch, seen, pick, named, refused, explain, NANO_NAMES, CHOC_NAMES } from './ble.js';
import { UUID, MSG, PRESETS, frame, Reassembler, parseState, parsePresetChange, parseTuner, fieldVarint,
  fullStateRequest, currentStateRequest, presetChange, presetChangeAck, fxBypass, tunerMode } from './protocol.js';

const REPLY_MS = 4000;   // sem nenhum pacote da Nano por 4 s, pede de novo (proposta). O estado completo pode levar
                         // mais que isso num Bluetooth ruim: cada pacote que chega renova a espera.
const RETRIES = 3;
const STEP_MS = 20000;   // cada etapa depois de conectar; sem isso, uma etapa que não responde trava a busca para sempre
const CONNECT_MS = 20000;

function emptyState() {
  return { preset: 0, names: Array(PRESETS).fill(''), namesLoaded: false, slots: [0, 0, 0, 0], fxOn: null,
    fxType: null, baseFx: null, dirty: false, capture: '', cab: '', firmware: '', tunerHz: 440, tunerMuted: false };
}

class Emitter {
  constructor() { this.listeners = {}; }
  on(ev, fn) { (this.listeners[ev] ??= []).push(fn); return this; }
  emit(ev, ...a) { (this.listeners[ev] || []).forEach(fn => fn(...a)); }
}

// Base comum: estado, sync e regras de confirmação. O transporte manda quadros por `send(type, payload)`.
class NanoBase extends Emitter {
  constructor() {
    super();
    this.status = 'disconnected';
    this.state = emptyState();
    this.expectPreset = 0;   // preset pedido daqui, ainda não confirmado
    this.retries = 0;
    this.replyTimer = null;
    this.tunerOn = false;
    this.demo = false;
    this.fxStale = false;    // o preset mudou e os efeitos na tela ainda são os do preset anterior
  }
  get ready() { return this.status === 'synced' || this.status === 'syncing' || this.status === 'error'; }
  setStatus(s) { if (s !== this.status) { this.status = s; this.emit('change'); } }

  request(full = false) {
    this.send(MSG.StateRequest, full ? fullStateRequest() : currentStateRequest());
    this.setStatus('syncing');
    this.awaitReply(full);
  }
  awaitReply(full) {
    clearTimeout(this.replyTimer);
    this.waitingFull = full;
    this.replyTimer = setTimeout(() => this.noReply(full), REPLY_MS);
  }
  noReply(full) {
    this.replyTimer = null;
    if (!this.ready) return;
    if (++this.retries <= RETRIES) this.request(full || !this.state.namesLoaded);
    else { this.retries = 0; this.setStatus('error'); }
  }

  onMessage(type, p) {
    const st = this.state;
    switch (type) {
      case MSG.StateResponse: {
        const s = parseState(p);
        if (!s.complete) { // pacote perdido: pede de novo, algumas vezes
          clearTimeout(this.replyTimer);
          if (++this.retries <= RETRIES) this.request(!st.namesLoaded); else { this.retries = 0; this.setStatus('error'); }
          return;
        }
        if (s.context !== 0) return; // modo de captura: o preset fica como estava
        st.preset = s.preset; st.slots = s.slots; st.dirty = s.dirty;
        if (s.fxOn) { st.fxOn = s.fxOn; st.fxType = s.fxType; }
        if (s.names) { st.names = s.names; st.namesLoaded = true; }
        if (s.firmware) st.firmware = s.firmware;
        if (s.capture !== null) st.capture = s.capture;
        if (s.cab !== null) st.cab = s.cab;
        if (s.tunerHz) st.tunerHz = s.tunerHz;
        st.tunerMuted = s.tunerMuted;
        if (this.expectPreset && st.preset !== this.expectPreset && ++this.retries <= 5) { this.request(); return; }
        clearTimeout(this.replyTimer); this.replyTimer = null;
        this.expectPreset = 0; this.retries = 0;
        if (s.fxOn) this.fxStale = false;
        // Sem alteração por gravar, os efeitos ligados são os do preset como está gravado: o padrão dele.
        if (s.fxOn && !s.dirty) st.baseFx = [...s.fxOn];
        if (!st.namesLoaded) { this.request(true); return; }
        this.setStatus('synced');
        return;
      }
      case MSG.SetPresetSlots: { // trocado no próprio pedal: a Nano espera a resposta
        const c = parsePresetChange(p);
        if (c.preset !== st.preset) { this.fxStale = true; st.baseFx = null; }
        st.preset = c.preset; st.slots = c.slots;
        this.send(MSG.SetPresetSlotsResponse, presetChangeAck());
        this.expectPreset = 0;
        this.request();
        return;
      }
      case MSG.SetPresetSlotsResponse:
        if (fieldVarint(p, 4) !== 1) this.expectPreset = 0; // recusado: o preset antigo fica
        this.request();
        return;
      case MSG.DirtyChanged:
        st.dirty = fieldVarint(p, 3) !== 0;
        this.emit('change');
        return;
      case MSG.TunerMode: // afinador fechado no pedal
        if (fieldVarint(p, 4) === 0 && this.tunerOn) { this.tunerOn = false; this.emit('tuner', null); }
        return;
      case MSG.TunerMetering:
        if (this.tunerOn) this.emit('tuner', parseTuner(p));
        return;
      case MSG.Bypass: case MSG.FxValue: case MSG.FxType: case MSG.Selector:
        this.request(); // mudou no pedal ou em outro app: relê
        return;
      default: return; // 4, 63, 170, 199... vistos na Nano, sem significado conhecido: ignorar
    }
  }

  // ---- comandos (resposta local na hora; o estado da Nano confirma depois) ----
  // Carrega de novo o preset atual: volta ao que está gravado na Nano (joga fora o que não foi gravado).
  reloadPreset() { return this.setPreset(this.state.preset, true); }
  setPreset(n, reload = false) {
    if (!this.ready || n < 1 || n > PRESETS) return false;
    this.expectPreset = n; this.retries = 0;
    if (n !== this.state.preset) this.state.baseFx = null;
    if (n !== this.state.preset || reload) this.fxStale = true;
    this.state.preset = n; // mostra já, marcado como sincronizando
    this.send(MSG.SetPresetSlots, presetChange(n, this.state.slots));
    this.setStatus('syncing');
    this.emit('change');
    this.awaitReply(false);
    return true;
  }
  toggleFx(slot) {
    const st = this.state;
    if (!this.ready || !st.fxOn || !st.fxType?.[slot]) return false;
    st.fxOn[slot] = !st.fxOn[slot];
    this.send(MSG.Bypass, fxBypass(slot, st.fxOn[slot]));
    this.request();
    this.emit('change');
    return true;
  }
  // Cena: deixa cada posição ligada ou desligada como em `target` (5 valores). Só manda o que precisa mudar, e
  // só para posições com efeito. Uma leitura no fim confirma tudo. Devolve quantas posições mudaram.
  setFx(target) {
    const st = this.state;
    if (!this.ready || !st.fxOn || this.fxStale) return 0;
    let n = 0;
    for (let slot = 0; slot < st.fxOn.length; slot++) {
      const on = !!target[slot];
      if (!st.fxType?.[slot] || st.fxOn[slot] === on) continue;
      st.fxOn[slot] = on;
      this.send(MSG.Bypass, fxBypass(slot, on));
      n++;
    }
    if (n) { this.request(); this.emit('change'); }
    return n;
  }
  tuner(on) {
    if (!this.ready) return false;
    this.tunerOn = on;
    this.send(MSG.TunerMode, tunerMode(on, this.state.tunerHz, this.state.tunerMuted));
    if (!on) this.emit('tuner', null);
    return true;
  }
}

// ---------- Nano de verdade, por Web Bluetooth ----------
export class NanoBle extends NanoBase {
  constructor({ settle = SETTLE_MS, connect = CONNECT_MS } = {}) {
    super();
    this.settleMs = settle; this.connectMs = connect;
    this.needsTap = false; // o navegador esqueceu a Nano: só volta escolhendo na lista
    this.device = null; this.char = null; this.rx = new Reassembler();
    this.queue = Promise.resolve(); this.wanted = false; this.searchSince = 0;
    // Sempre as mesmas funções: addEventListener ignora repetições. Com uma função nova a cada reconexão, o mesmo
    // pacote entraria duas vezes na mensagem e o estado chegaria quebrado.
    this.onNotify = e => this.packet(e.target.value);
    this.onDropped = () => this.dropped();
  }
  static available() { return !!navigator.bluetooth; }

  async choose() { // precisa de um toque do usuário
    // Só a Nano na lista. Ela se chama "Neural DSP Nano Cortex" e o nome não muda.
    const device = await pick(NANO_NAMES.map(namePrefix => ({ namePrefix })), UUID.services);
    if (named(device, CHOC_NAMES)) return device; // escolheram o Chocolate nesta lista (no iPad aparecem todos)
    this.use(device);
    return null;
  }
  use(device) {
    if (this.device && this.device !== device) this.forget();
    this.device = device;
    this.wanted = true;
    device.addEventListener('gattserverdisconnected', this.onDropped);
    localStorage.setItem('nano.device', device.id);
    this.loop();
  }
  forget() {
    this.wanted = false;
    this.device?.removeEventListener('gattserverdisconnected', this.onDropped);
    try { this.device?.gatt?.disconnect(); } catch { /* já caiu */ }
    this.device = null; this.char = null; this.needsTap = false;
    clearTimeout(this.replyTimer);
    this.setStatus('disconnected');
  }
  dropped() {
    this.emit('drop');
    this.char = null; this.rx = new Reassembler();
    clearTimeout(this.replyTimer);
    if (this.tunerOn) { this.tunerOn = false; this.emit('tuner', null); }
    if (this.wanted) this.loop(this.settleMs); else this.setStatus('disconnected');
  }
  setNeedsTap(v) { if (v !== this.needsTap) { this.needsTap = v; this.emit('change'); } }
  // Procura até achar: a Nano só aparece por ~10-17 s depois de ligar ou de cair (docs/09 do projeto anterior);
  // fora disso, modo de pareamento (EXIT + CAPTURE por 1 s).
  async loop(pause = 0) {
    if (this.looping) return;
    this.looping = true;
    this.searchSince = Date.now();
    this.setStatus('searching');
    if (pause) await sleep(pause);
    while (this.wanted && !this.char) {
      this.setStatus('searching');
      let step = 'conectar';
      const begin = name => { step = this.step = name; this.emit('step', name); };
      try {
        this.setStatus('connecting');
        begin('conectar');
        // Fica esperando a Nano aparecer; sem resposta, solta e tenta de novo, sem mostrar erro.
        const server = await within(this.device.gatt.connect(), this.connectMs);
        this.setNeedsTap(false);
        begin('serviço');
        let service = null, why = null;
        for (const uuid of UUID.services) { try { service = await within(server.getPrimaryService(uuid), STEP_MS); break; } catch (e) { why ??= e; } }
        if (!service) throw why;
        begin('características');
        const notify = await within(service.getCharacteristic(UUID.notify), STEP_MS);
        const write = await within(service.getCharacteristic(UUID.write), STEP_MS);
        begin('avisos');
        notify.addEventListener('characteristicvaluechanged', this.onNotify);
        await within(notify.startNotifications(), STEP_MS);
        begin('leitura');
        this.char = write;
        this.retries = 0;
        this.request(!this.state.namesLoaded);
      } catch (e) {
        this.char = null;
        const gone = step === 'conectar' && refused(e) || forgotten(e), device = this.device;
        if (!(step === 'conectar' && (e?.timeout || gone))) this.emit('fail', step, e);
        try { this.device?.gatt?.disconnect(); } catch { /* já caiu */ } // recomeça do zero
        if (!this.wanted) break;
        this.setStatus('searching');
        const back = gone && canWatch(device) && await seen(device, this.connectMs);
        if (gone) this.emit('note', `${explain(e)}; procurada pelo anúncio: ${!canWatch(device) ? 'sem suporte' : back ? 'apareceu' : 'não apareceu'}`);
        if (!back) { this.setNeedsTap(gone); await sleep(this.settleMs); }
      }
    }
    this.looping = false;
  }
  packet(view) {
    if (this.replyTimer && this.status === 'syncing') this.awaitReply(this.waitingFull); // a resposta está chegando
    const msg = this.rx.push(new Uint8Array(view.buffer, view.byteOffset, view.byteLength));
    this.packets = (this.packets || 0) + 1;
    if (!msg) return;
    const state = msg.type === MSG.StateResponse ? parseState(msg.payload) : null;
    this.emit('rx', `tipo ${msg.type}, ${this.packets} pacotes, ${msg.payload.length} bytes` + (state ? `, completo ${state.complete}, contexto ${state.context}` : ''));
    this.packets = 0;
    this.onMessage(msg.type, msg.payload);
  }
  send(type, payload) { // uma escrita por vez (a Nano aceita uma por vez)
    const f = frame(type, payload);
    this.queue = this.queue.then(async () => {
      if (!this.char) return;
      const c = this.char; // writeValue: Bluefy antigo
      try { await (c.writeValueWithResponse ? c.writeValueWithResponse(f) : c.writeValue(f)); } catch { /* a queda é tratada em dropped() */ }
    });
  }
}

// ---------- Nano simulada (DEMO): dados de mentira, marcados como tal ----------
const DEMO_NAMES = ['Clean Strat', 'Edge of Breakup', 'Plexi Crunch', 'Lead 808', 'Ambient Swell', 'Funk Comp',
  'Blues Drive', 'Modern Metal', 'Shimmer Pad', 'Slap Back', 'Jazz Box', 'Fuzz Face', 'Tape Echo Solo',
  'Worship Verb', 'Rhythm Tight', 'Acoustic Sim'];
const demoFx = preset => [0, 1, 2, 3, 4].map(k => (preset * 7 + k * 3) % 4 !== 1); // cada preset "gravado" de um jeito
export class NanoDemo extends NanoBase {
  constructor() {
    super();
    this.demo = true;
    this.fake = { preset: 1, fxOn: demoFx(1), fxType: [27, 5001, 7022, 6004, 8003], dirty: false };
    this.tunerTimer = null;
  }
  start() { this.setStatus('connecting'); setTimeout(() => this.request(true), 300); }
  forget() { clearInterval(this.tunerTimer); clearTimeout(this.replyTimer); this.setStatus('disconnected'); }
  reply(type, payload) { setTimeout(() => this.onMessage(type, Uint8Array.from(payload)), 120 + Math.random() * 120); }
  send(type, payload) {
    const f = this.fake;
    if (type === MSG.StateRequest) this.reply(MSG.StateResponse, this.encodeState(payload.length === 2));
    else if (type === MSG.SetPresetSlots) { f.preset = fieldVarint(Uint8Array.from(payload), 4) + 1; f.dirty = false; f.fxOn = demoFx(f.preset); this.reply(MSG.SetPresetSlotsResponse, [0x20, 1]); }
    else if (type === MSG.Bypass) { // como a Nano: volta a "sem alteração" quando os efeitos voltam ao gravado
      const p = Uint8Array.from(payload); f.fxOn[fieldVarint(p, 3) - 4] = fieldVarint(p, 4) === 0;
      f.dirty = demoFx(f.preset).some((on, k) => on !== f.fxOn[k]);
      this.reply(MSG.DirtyChanged, f.dirty ? [0x18, 1] : []);
    }
    else if (type === MSG.TunerMode) {
      clearInterval(this.tunerTimer);
      if (payload[1]) {
        let c = -30;
        this.tunerTimer = setInterval(() => {
          c += (0 - c) * 0.15 + (Math.random() - 0.5) * 3;
          const b = new Uint8Array(4); new DataView(b.buffer).setFloat32(0, c, true);
          this.onMessage(MSG.TunerMetering, Uint8Array.from([0x22, 1, 0x45, 0x2d, ...b, 0x38, Math.abs(c) < 2 ? 1 : 0]));
        }, 60);
      }
    }
  }
  encodeState(full) {
    const f = this.fake, out = [];
    const tag = (field, wire) => pushVarint(out, (field << 3) | wire);
    const str = (field, s) => { const b = new TextEncoder().encode(s); tag(field, 2); out.push(b.length, ...b); };
    const sub = (field, inner, s) => { const b = new TextEncoder().encode(s); tag(field, 2); out.push(b.length + 2, (inner << 3) | 2, b.length, ...b); };
    if (f.preset > 1) { tag(13, 0); out.push(f.preset - 1); }
    if (f.dirty) { tag(41, 0); out.push(1); }
    str(24, '2.3.0+DEMO');
    tag(31, 2); out.push(5, ...f.fxOn.map(on => on ? 0 : 1));
    f.fxType.forEach((t, i) => { tag(48 + i, 0); pushVarint(out, t); });
    sub(32, 2, 'DEMO Capture ' + (((f.preset - 1) % 5) + 1));
    sub(33, 2, 'DEMO Cab 412');
    if (full) for (let i = 0; i < PRESETS; i++) sub(18, 1, i < 48 ? `${DEMO_NAMES[i % DEMO_NAMES.length]}` : '');
    return out;
  }
}
function pushVarint(out, v) { while (v > 0x7f) { out.push((v & 0x7f) | 0x80); v >>>= 7; } out.push(v); }
