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
  fullStateRequest, currentStateRequest, presetChange, presetChangeAck, fxBypass, tunerMode,
  ampKnob, fxParam, fxParamsRequest, parseFxParams, fxModelSelect, tempoScreen, parseTempo, TEMPO_MIN, TEMPO_MAX, METRO_DEFAULT } from './protocol.js';
import { FX_PARAMS, SLOT_MODELS } from './fx-params.js';

const REPLY_MS = 4000;   // sem nenhum pacote da Nano por 4 s, pede de novo (proposta). O estado completo pode levar
                         // mais que isso num Bluetooth ruim: cada pacote que chega renova a espera.
const RETRIES = 3;
const STEP_MS = 20000;   // cada etapa depois de conectar; sem isso, uma etapa que não responde trava a busca para sempre
const CONNECT_MS = 20000;
// Valores dos efeitos (Edição Rápida). Esperas do app do Mac (projeto anterior, docs/09), que as tirou da referência
// do DrD85 e as conferiu na Nano do Jota em 17/12/2026.
const VALUE_MS = {
  loading: 900,     // depois de carregar um preset a Nano está ocupada: nada de ler valores
  switchedOn: 400,  // efeito recém-ligado: os valores são lidos um instante depois
  reply: 2000,      // espera pela resposta com os valores
  confirm: 500,     // depois da última mudança feita daqui, relê para confirmar
  model: 300,       // depois de trocar o modelo de uma posição, relê o estado
  echo: 700,        // um aviso de valor que chega logo depois de uma mudança daqui é o eco dela
};
const VALUE_TRIES = 3;
// Tap. Como o controlador do DrD85 (main/main.c, metro_command): a tela de tempo da Nano é fechada 5 s depois da
// última mudança, e o estado é relido 300 ms depois de fechar (um tempo por preset marca o preset como alterado).
const TEMPO_MS = { idle: 5000, closed: 300 };

function emptyState() {
  return { preset: 0, names: Array(PRESETS).fill(''), namesLoaded: false, slots: [0, 0, 0, 0], fxOn: null,
    fxType: null, baseFx: null, dirty: false, capture: '', cab: '', firmware: '', tunerHz: 440, tunerMuted: false,
    // Edição Rápida. amp: Gain, Level, Bass, Mid, Treble da captura (0-255). params[posição]: valores 0-1 do efeito,
    // na ordem dos índices. *Read: como foram lidos (antes das mudanças daqui). *Pending: mudado daqui e ainda
    // não confirmado pela Nano (ampPending por botão; paramsPending[posição]: conjunto de índices, ou null).
    // paramsFailed: a Nano não respondeu com os valores.
    amp: null, ampRead: null, ampPending: [false, false, false, false, false],
    params: [null, null, null, null, null], paramsRead: [null, null, null, null, null],
    paramsPending: [null, null, null, null, null], paramsFailed: [false, false, false, false, false],
    // Tempo da Nano em BPM (0 = ela não informou), se é global ou do preset, e se vem de um clock MIDI externo.
    // tempoPending: mudado daqui (Tap) e ainda não confirmado.
    tempo: 0, tempoGlobal: false, extClock: false, tempoPending: false };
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
    this.ms = { ...VALUE_MS };
    this.watch = new Set();  // posições cujos valores a tela quer (Edição Rápida aberta)
    this.reading = null;     // leitura de valores em curso: { slot, type }. Uma por vez: a resposta não diz de quem é
    this.readTries = 0; this.readTimer = null; this.pumpTimer = null;
    this.quietUntil = 0; this.lastOwn = 0;
    this.ampTimer = null; this.paramTimer = [null, null, null, null, null];
    this.oddCount = [-1, -1, -1, -1, -1];
    // Tap: metrônomo como a Nano o informou por último (ou o padrão do aplicativo), se a tela de tempo dela foi
    // aberta daqui, e as esperas.
    this.metro = { ...METRO_DEFAULT }; this.tempoOpen = false; this.lastTempo = 0;
    this.tempoTimer = null; this.tempoIdle = null;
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
        // Gain e Level: com uma mudança daqui ainda por confirmar, o valor local é o mais novo.
        if (!this.ampTimer) { st.amp = s.amp; st.ampRead ??= [...s.amp]; st.ampPending = [false, false, false, false, false]; }
        // Tempo: só vale o que a Nano informa; com um Tap daqui ainda por confirmar, o valor local é o mais novo.
        st.tempoGlobal = s.tempoGlobal; st.extClock = s.extClock;
        if (!this.tempoTimer) { if (s.tempo) st.tempo = s.tempo; st.tempoPending = false; }
        if (!st.namesLoaded) { this.request(true); return; }
        this.setStatus('synced');
        this.emit('change');
        this.readParams();
        return;
      }
      case MSG.SetPresetSlots: { // trocado no próprio pedal: a Nano espera a resposta
        const c = parsePresetChange(p);
        if (c.preset !== st.preset) { this.fxStale = true; st.baseFx = null; }
        this.presetLoading();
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
      case MSG.FxParamsResponse: {
        const r = this.reading;
        if (!r) return; // não pedida, ou de um preset que já saiu
        clearTimeout(this.readTimer); this.reading = null; this.readTries = 0;
        const values = parseFxParams(p), slot = r.slot;
        if (st.fxType?.[slot] === r.type && !this.fxStale) { // senão: valores de um modelo que já saiu da posição
          // Quantidade diferente da que o modelo tem: descartada uma vez, aceita se vier igual de novo.
          if (values.length !== FX_PARAMS[r.type]?.length && this.oddCount[slot] !== values.length) this.oddCount[slot] = values.length;
          else if (!this.paramTimer[slot]) { // com mudança daqui por confirmar, o valor local é o mais novo
            st.params[slot] = values; st.paramsRead[slot] ??= [...values];
            st.paramsPending[slot] = null; this.oddCount[slot] = -1;
            this.emit('change');
          }
        }
        this.readParams();
        return;
      }
      case MSG.Value: case MSG.FxValue: case MSG.FxType:
        if (Date.now() - this.lastOwn < this.ms.echo) return; // eco de uma mudança daqui
        if (type !== MSG.Value) { const slot = fieldVarint(p, 3); if (slot < 5) this.forgetValues(slot); }
        this.request(); // mudou no pedal ou em outro app: relê
        return;
      case MSG.Bypass: { // ligado ou desligado no pedal: os valores são lidos de novo, um instante depois
        const slot = fieldVarint(p, 3) - 4;
        if (slot >= 0 && slot < 5) { this.forgetValues(slot); this.quiet(this.ms.switchedOn); }
        this.request();
        return;
      }
      case MSG.TempoScreen: { // a tela de tempo da Nano abriu ou fechou, ou o tempo mudou por lá
        const t = parseTempo(p);
        if (t.hasVolume) this.metro = { muted: t.muted, volumeDb: t.volumeDb, timeSig: t.timeSig, noteLen: t.noteLen, sound: t.sound };
        if (t.hasScreen && !t.active && this.tempoOpen) { this.tempoOpen = false; clearTimeout(this.tempoIdle); }
        if (Date.now() - this.lastTempo < this.ms.echo) return; // eco de um Tap daqui
        if (t.hasScreen && t.active) { // estado inteiro: tempo, global e clock valem
          if (t.tempo >= 20 && t.tempo <= 400) st.tempo = t.tempo;
          st.tempoGlobal = t.global; st.extClock = t.extClock;
          this.emit('change');
        }
        return;
      }
      case MSG.Selector:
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
    this.presetLoading();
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
    if (st.fxOn[slot]) { this.forgetValues(slot); this.quiet(this.ms.switchedOn); }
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
      if (on) { this.forgetValues(slot); this.quiet(this.ms.switchedOn); }
      this.send(MSG.Bypass, fxBypass(slot, on));
      n++;
    }
    if (n) { this.request(); this.emit('change'); }
    return n;
  }

  // ---- valores (Edição Rápida) ----
  // Uma espera menor nunca encurta uma maior em curso (na Nano do Jota o aviso que segue a carga do preset
  // cortava os 900 ms; docs/09 do projeto anterior).
  quiet(ms) { const until = Date.now() + ms; if (until > this.quietUntil) this.quietUntil = until; }
  forgetValues(slot) {
    const st = this.state;
    st.params[slot] = null; st.paramsRead[slot] = null; st.paramsPending[slot] = null; st.paramsFailed[slot] = false;
    this.oddCount[slot] = -1;
    clearTimeout(this.paramTimer[slot]); this.paramTimer[slot] = null;
  }
  cancelRead() { clearTimeout(this.readTimer); clearTimeout(this.pumpTimer); this.reading = null; this.readTries = 0; }
  // Tudo que foi lido deixa de valer (ligação caiu).
  valuesLost() {
    for (let slot = 0; slot < 5; slot++) this.forgetValues(slot);
    this.cancelRead();
    clearTimeout(this.ampTimer); this.ampTimer = null;
    this.state.ampRead = null; this.state.ampPending = [false, false, false, false, false];
  }
  // Um preset está sendo carregado (daqui ou no pedal; o mesmo de novo também): os valores lidos antes podem ser
  // outros agora, e uma resposta de valores a caminho é do que já saiu.
  presetLoading() { this.valuesLost(); this.quiet(this.ms.loading); }
  // Quais posições a tela quer ver. Os valores são lidos um efeito por vez, só de efeito ligado.
  watchParams(slots) {
    const next = new Set(slots);
    if (next.size === this.watch.size && [...next].every(s => this.watch.has(s))) return;
    for (const s of next) if (!this.watch.has(s)) this.state.paramsFailed[s] = false; // nova tentativa
    this.watch = next;
    this.readParams();
  }
  readParams() {
    clearTimeout(this.pumpTimer); this.pumpTimer = null;
    // Uma leitura por vez, só com o estado confirmado, e não enquanto a Nano carrega.
    if (this.reading || this.status !== 'synced' || this.fxStale) return;
    const st = this.state;
    // Só efeito LIGADO: ler os valores de um efeito desligado travou a Nano (nota do DrD85).
    const slot = [...this.watch].sort().find(s => st.fxOn?.[s] && FX_PARAMS[st.fxType?.[s]] && !st.paramsFailed[s]
      && (!st.params[s] || (st.paramsPending[s] && !this.paramTimer[s])));
    if (slot === undefined) return;
    const wait = this.quietUntil - Date.now();
    if (wait > 0) { this.pumpTimer = setTimeout(() => this.readParams(), wait + 5); return; }
    this.reading = { slot, type: st.fxType[slot] };
    this.send(MSG.FxParamsRequest, fxParamsRequest(slot));
    this.readTimer = setTimeout(() => { // a resposta não veio: pede de novo, algumas vezes
      this.reading = null;
      if (++this.readTries >= VALUE_TRIES) { this.readTries = 0; st.paramsFailed[slot] = true; st.paramsPending[slot] = null; this.emit('change'); }
      this.readParams();
    }, this.ms.reply);
  }
  get canEdit() { return (this.status === 'synced' || this.status === 'syncing') && !this.fxStale; }
  // Gain, Level… da captura (0-255). Resposta local na hora; a releitura do estado confirma depois.
  setAmp(knob, raw) {
    const st = this.state;
    if (!this.canEdit || !st.amp || raw < 0 || raw > 255) return false;
    st.amp[knob] = raw; st.dirty = true; st.ampPending[knob] = true;
    this.send(MSG.Value, ampKnob(knob, raw));
    this.lastOwn = Date.now();
    clearTimeout(this.ampTimer);
    this.ampTimer = setTimeout(() => { this.ampTimer = null; if (this.ready) this.request(); }, this.ms.confirm);
    this.emit('change');
    return true;
  }
  // Um parâmetro de um efeito (0-1). Só de efeito ligado e com os valores já lidos.
  setParam(slot, index, n) {
    const st = this.state;
    if (!this.canEdit || !st.fxOn?.[slot] || !st.params[slot] || index >= st.params[slot].length || !(n >= 0 && n <= 1)) return false;
    st.params[slot][index] = n; st.dirty = true; (st.paramsPending[slot] ??= new Set()).add(index);
    this.send(MSG.FxValue, fxParam(slot, index, n));
    this.lastOwn = Date.now();
    clearTimeout(this.paramTimer[slot]);
    this.paramTimer[slot] = setTimeout(() => { this.paramTimer[slot] = null; this.readParams(); }, this.ms.confirm);
    this.emit('change');
    return true;
  }

  // ---- tempo (Tap) ----
  // A mensagem de tempo existe a partir do NanOS 2.3 (referência do DrD85: metro_supported).
  get tempoSupported() {
    const m = /^(\d+)\.(\d+)/.exec(this.state.firmware || '');
    return !!m && (Number(m[1]) > 2 || (Number(m[1]) === 2 && Number(m[2]) >= 3));
  }
  // Manda um tempo novo (BPM). A mensagem é um estado inteiro (tela aberta, global, clock, metrônomo): vai como a
  // Nano o informou, só o tempo muda. Resposta local na hora; a releitura do estado confirma depois.
  // Devolve '' se foi, ou o motivo de não ter ido.
  setTempo(bpm) {
    const st = this.state;
    if (this.status !== 'synced' && this.status !== 'syncing') return 'offline';
    if (!this.tempoSupported) return 'firmware';
    if (st.extClock) return 'clock';
    if (!(bpm >= TEMPO_MIN && bpm <= TEMPO_MAX)) return 'range';
    st.tempo = bpm; st.tempoPending = true;
    if (!st.tempoGlobal) st.dirty = true; // tempo do preset: a Nano marca o preset como alterado
    this.tempoOpen = true;
    this.send(MSG.TempoScreen, tempoScreen({ active: true, global: st.tempoGlobal, tempo: bpm, extClock: false, ...this.metro }));
    this.lastTempo = Date.now();
    clearTimeout(this.tempoTimer);
    this.tempoTimer = setTimeout(() => { this.tempoTimer = null; if (this.ready) this.request(); }, this.ms.confirm);
    clearTimeout(this.tempoIdle);
    this.tempoIdle = setTimeout(() => this.closeTempo(), TEMPO_MS.idle);
    this.emit('change');
    return '';
  }
  // Fecha a tela de tempo da Nano, se foi aberta daqui (sair do Tap, ou 5 s sem pisadas).
  closeTempo() {
    clearTimeout(this.tempoIdle); this.tempoIdle = null;
    if (!this.tempoOpen) return;
    this.tempoOpen = false;
    if (!this.ready) return;
    this.send(MSG.TempoScreen, tempoScreen({ active: false }));
    if (!this.tempoTimer) this.tempoTimer = setTimeout(() => { this.tempoTimer = null; if (this.ready) this.request(); }, TEMPO_MS.closed);
  }
  tempoLost() { // a ligação caiu
    clearTimeout(this.tempoTimer); clearTimeout(this.tempoIdle); this.tempoTimer = this.tempoIdle = null;
    this.tempoOpen = false; this.state.tempoPending = false;
  }

  // Troca o efeito (modelo) de uma posição. Só modelos que a posição aceita (tabela da referência). Mostra na hora
  // como sincronizando; o estado relido 300 ms depois confirma (se a Nano disser outro modelo, vale o dela). Os
  // valores do modelo novo só são lidos depois da espera de carga. Conferido na Nano do Jota em 17/12/2026 pelo app
  // do Mac: voltar ao modelo anterior traz os valores padrão do modelo, não os que o preset tinha.
  setFxModel(slot, type) {
    const st = this.state;
    if (!this.canEdit || !st.fxType || !SLOT_MODELS[slot]?.includes(type)) return false;
    if (st.fxType[slot] === type) return true;
    st.fxType[slot] = type; st.dirty = true;
    this.forgetValues(slot); this.cancelRead();
    this.quiet(this.ms.loading);
    this.send(MSG.FxType, fxModelSelect(slot, type));
    this.lastOwn = Date.now();
    this.setStatus('syncing');
    clearTimeout(this.modelTimer);
    this.modelTimer = setTimeout(() => { this.modelTimer = null; if (this.ready) this.request(); }, this.ms.model);
    this.awaitReply(false);
    this.emit('change');
    return true;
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
    this.valuesLost(); this.tempoLost();
    this.setStatus('disconnected');
  }
  dropped() {
    this.emit('drop');
    this.char = null; this.rx = new Reassembler();
    clearTimeout(this.replyTimer);
    this.valuesLost(); this.tempoLost();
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
const demoAmp = preset => [96 + (preset * 23) % 90, 120 + (preset * 31) % 80, 128, 128, 128];
const demoParams = preset => [27, 5001, 7022, 6004, 8003].map((type, slot) => FX_PARAMS[type].map((p, i) => ((preset * 13 + slot * 7 + i * 29) % 70 + 15) / 100));
const demoFx = preset => [0, 1, 2, 3, 4].map(k => (preset * 7 + k * 3) % 4 !== 1); // cada preset "gravado" de um jeito
export class NanoDemo extends NanoBase {
  constructor() {
    super();
    this.demo = true;
    this.fake = { preset: 1, fxOn: demoFx(1), fxType: [27, 5001, 7022, 6004, 8003], dirty: false, amp: demoAmp(1), params: demoParams(1), tempo: 120 };
    this.tunerTimer = null;
  }
  start() { this.setStatus('connecting'); setTimeout(() => this.request(true), 300); }
  forget() { clearInterval(this.tunerTimer); clearTimeout(this.replyTimer); this.valuesLost(); this.tempoLost(); this.setStatus('disconnected'); }
  reply(type, payload) { setTimeout(() => this.onMessage(type, Uint8Array.from(payload)), 120 + Math.random() * 120); }
  send(type, payload) {
    const f = this.fake;
    if (type === MSG.StateRequest) this.reply(MSG.StateResponse, this.encodeState(payload.length === 2));
    else if (type === MSG.SetPresetSlots) { f.preset = fieldVarint(Uint8Array.from(payload), 4) + 1; f.dirty = false; f.fxOn = demoFx(f.preset); f.amp = demoAmp(f.preset); f.params = demoParams(f.preset); this.reply(MSG.SetPresetSlotsResponse, [0x20, 1]); }
    else if (type === MSG.Bypass) { // como a Nano: volta a "sem alteração" quando os efeitos voltam ao gravado
      const p = Uint8Array.from(payload); f.fxOn[fieldVarint(p, 3) - 4] = fieldVarint(p, 4) === 0;
      this.touched();
    } else if (type === MSG.Value) { f.amp[payload[1]] = fieldVarint(Uint8Array.from(payload), 4); this.touched(); }
    else if (type === MSG.FxValue) {
      const p = Uint8Array.from(payload);
      f.params[p[3]][p[5]] = new DataView(p.buffer).getFloat32(7, true);
      this.touched();
    } else if (type === MSG.FxType) { // modelo novo na posição: entra com valores "padrão" de mentira
      const p = Uint8Array.from(payload), slot = fieldVarint(p, 3), model = fieldVarint(p, 4);
      f.fxType[slot] = model;
      f.params[slot] = (FX_PARAMS[model] || []).map((x, i) => ((model + i * 23) % 60 + 20) / 100);
      f.dirty = true;
      this.reply(MSG.DirtyChanged, [0x18, 1]);
    } else if (type === MSG.FxParamsRequest) {
      const values = f.params[payload[3]], b = new Uint8Array(values.length * 4);
      values.forEach((v, i) => new DataView(b.buffer).setFloat32(4 * i, v, true));
      this.reply(MSG.FxParamsResponse, [0x08, 6, 0x22, b.length, ...b]);
    }
    else if (type === MSG.TempoScreen) { // tempo global de mentira: guarda o que veio, o estado seguinte confirma
      const t = parseTempo(Uint8Array.from(payload));
      if (t.active) f.tempo = t.tempo;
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
  // Como a Nano: "alterado" enquanto algo difere do que está gravado; volta a "sem alteração" quando tudo volta.
  touched() {
    const f = this.fake, same = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 1e-6);
    f.dirty = !(same(f.fxOn.map(Number), demoFx(f.preset).map(Number)) && same(f.amp, demoAmp(f.preset))
      && f.params.every((values, slot) => same(values, demoParams(f.preset)[slot])));
    this.reply(MSG.DirtyChanged, f.dirty ? [0x18, 1] : []);
  }
  encodeState(full) {
    const f = this.fake, out = [];
    const tag = (field, wire) => pushVarint(out, (field << 3) | wire);
    const str = (field, s) => { const b = new TextEncoder().encode(s); tag(field, 2); out.push(b.length, ...b); };
    const sub = (field, inner, s) => { const b = new TextEncoder().encode(s); tag(field, 2); out.push(b.length + 2, (inner << 3) | 2, b.length, ...b); };
    if (f.preset > 1) { tag(13, 0); out.push(f.preset - 1); }
    if (f.dirty) { tag(41, 0); out.push(1); }
    f.amp.forEach((v, i) => { if (v) { tag(3 + i, 0); pushVarint(out, v); } });
    str(24, '2.3.0+DEMO');
    { const b = new Uint8Array(4); new DataView(b.buffer).setFloat32(0, f.tempo, true); tag(55, 0); out.push(1); tag(56, 5); out.push(...b); }
    tag(31, 2); out.push(5, ...f.fxOn.map(on => on ? 0 : 1));
    f.fxType.forEach((t, i) => { tag(48 + i, 0); pushVarint(out, t); });
    sub(32, 2, 'DEMO Capture ' + (((f.preset - 1) % 5) + 1));
    sub(33, 2, 'DEMO Cab 412');
    if (full) for (let i = 0; i < PRESETS; i++) sub(18, 1, i < 48 ? `${DEMO_NAMES[i % DEMO_NAMES.length]}` : '');
    return out;
  }
}
function pushVarint(out, v) { while (v > 0x7f) { out.push((v & 0x7f) | 0x80); v >>>= 7; } out.push(v); }
