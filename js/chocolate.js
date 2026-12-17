// M-Vave Chocolate (4 botões + pedal de expressão) ligado direto no iPad por Bluetooth (BLE MIDI).
//
// A página conecta no Chocolate pelo Web Bluetooth (Bluefy), lendo o serviço BLE MIDI padrão.
// Não parear o Chocolate nos Ajustes do iPad: conectado ao sistema, ele pode parar de anunciar.
//
// O que cada botão manda depende do modo do Chocolate (docs/11 do projeto anterior):
//  - "Manufacturer Control": CC 20-23, 127 ao pisar e 0 ao soltar  -> padrão daqui;
//  - "Custom Control" sem "Visual behavior": CC e canal escolhidos no CubeSuite, 127/0.
// Qualquer outro mapa se ensina na página ("Aprender botões"). Nota (Note On/Off) também serve.
// Program Change não diz quando o pé sai: vale como toque curto, sem segurar.

import { MIDI_SERVICE, MIDI_CHAR, parseBleMidi } from './blemidi.js';

export const DEFAULT_MAP = [20, 21, 22, 23].map(n => ({ kind: 'cc', num: n, ch: -1 }));

// Depois de uma queda, o Chrome ainda está encerrando a conexão antiga e cancela em silêncio uma nova
// feita na mesma hora: connect() nunca responde (visto em 17/12/2026). Por isso a pausa e o limite.
const SETTLE_MS = 1000, CONNECT_MS = 10000, SETUP_MS = 20000;
const sleep = ms => new Promise(r => setTimeout(r, ms));
function within(promise, ms) {
  let t;
  const limit = new Promise((_, no) => { t = setTimeout(() => no(new Error(`sem resposta em ${ms / 1000} s`)), ms); });
  return Promise.race([promise, limit]).finally(() => clearTimeout(t));
}

export class Chocolate {
  constructor({ settle = SETTLE_MS, connect = CONNECT_MS } = {}) {
    this.settleMs = settle; this.connectMs = connect;
    this.listeners = {};
    this.status = 'disconnected';
    this.device = null; this.wanted = false;
    this.map = load('choc.map') || DEFAULT_MAP;
    this.learning = -1; // índice do botão sendo ensinado
    this.exp = null;    // última posição do pedal de expressão (0-127), se chegou
    this.expCc = load('choc.expcc');
    // Sempre as mesmas funções: addEventListener ignora repetições, então reconectar não duplica as pisadas.
    this.onValue = e => {
      const v = e.target.value;
      for (const m of parseBleMidi(new Uint8Array(v.buffer, v.byteOffset, v.byteLength))) this.midi(m);
    };
    this.onDropped = () => { this.emit('lost'); if (this.wanted) this.loop(this.settleMs); else this.setStatus('disconnected'); };
  }
  on(ev, fn) { (this.listeners[ev] ??= []).push(fn); return this; }
  emit(ev, ...a) { (this.listeners[ev] || []).forEach(fn => fn(...a)); }
  setStatus(s) { if (s !== this.status) { this.status = s; this.emit('change'); } }

  async choose() {
    // O Chocolate (FootCtrlPlus) não anuncia o serviço MIDI, só o de teclado/mouse:
    // filtrar só por MIDI deixa a lista vazia. Filtra pelo nome.
    const device = await navigator.bluetooth.requestDevice({ filters: [{ namePrefix: 'FootCtrl' }, { services: [MIDI_SERVICE] }], optionalServices: [MIDI_SERVICE] });
    this.use(device);
  }
  async reuse(id) {
    if (!navigator.bluetooth?.getDevices) return false;
    const d = (await navigator.bluetooth.getDevices()).find(x => x.id === id);
    if (!d) return false;
    this.use(d);
    return true;
  }
  use(device) {
    if (this.device && this.device !== device) this.forget();
    this.device = device; this.wanted = true;
    device.addEventListener('gattserverdisconnected', this.onDropped);
    localStorage.setItem('choc.device', device.id);
    this.loop();
  }
  forget() {
    this.wanted = false;
    this.device?.removeEventListener('gattserverdisconnected', this.onDropped);
    try { this.device?.gatt?.disconnect(); } catch { /* já caiu */ }
    this.device = null;
    this.emit('lost'); // solta o botão que estiver pisado
    this.setStatus('disconnected');
  }
  async loop(pause = 0) {
    if (this.looping) return;
    this.looping = true;
    this.setStatus('searching');
    if (pause) await sleep(pause);
    while (this.wanted) {
      this.setStatus('searching');
      const device = this.device;
      try {
        const server = await within(device.gatt.connect(), this.connectMs);
        const service = await within(server.getPrimaryService(MIDI_SERVICE), SETUP_MS);
        const ch = await within(service.getCharacteristic(MIDI_CHAR), SETUP_MS);
        ch.addEventListener('characteristicvaluechanged', this.onValue);
        await within(ch.startNotifications(), SETUP_MS);
        if (!this.wanted) break; // desconectado no meio
        this.setStatus('connected');
        break;
      } catch (e) {
        if (!this.wanted) break;
        this.emit('fail', e);
        try { device.gatt.disconnect(); } catch { /* já caiu */ } // solta a tentativa presa
        await sleep(this.settleMs);
      }
    }
    this.looping = false;
  }

  // Uma mensagem MIDI (também usada pelo teclado e pelos testes).
  midi(m) {
    const status = m[0] & 0xf0, ch = m[0] & 0x0f;
    let ev = null;
    if (status === 0xb0) ev = { kind: 'cc', num: m[1], ch, value: m[2] };
    else if (status === 0x90) ev = { kind: 'note', num: m[1], ch, value: m[2] };
    else if (status === 0x80) ev = { kind: 'note', num: m[1], ch, value: 0 };
    else if (status === 0xc0) ev = { kind: 'pc', num: m[1], ch, value: 127 };
    if (!ev) return;
    this.emit('midi', ev);

    if (this.learning >= 0 && ev.value >= 64) {
      this.map[this.learning] = { kind: ev.kind, num: ev.num, ch: ev.ch };
      const i = this.learning;
      this.learning = this.learning < 3 ? this.learning + 1 : -1;
      if (this.learning < 0) save('choc.map', this.map);
      this.emit('learned', i);
      return;
    }
    if (this.learning >= 0) return;

    const i = this.map.findIndex(k => k.kind === ev.kind && k.num === ev.num && (k.ch < 0 || k.ch === ev.ch));
    if (i >= 0) {
      if (ev.kind === 'pc') { this.emit('press', i); this.emit('release', i); }
      else if (ev.value >= 64) this.emit('press', i);
      else this.emit('release', i);
      return;
    }
    // Um CC que não é de botão e varia: o pedal de expressão.
    if (ev.kind === 'cc' && (this.expCc === null || this.expCc === ev.num)) {
      if (this.expCc === null && ev.value !== 0 && ev.value !== 127) { this.expCc = ev.num; save('choc.expcc', ev.num); }
      if (this.expCc === ev.num) { this.exp = ev.value; this.emit('exp', ev.value); }
    }
  }
  learn() { this.learning = 0; this.emit('learned', -1); }
  cancelLearn() { this.learning = -1; this.map = load('choc.map') || DEFAULT_MAP; this.emit('learned', -1); }
  resetMap() { this.map = DEFAULT_MAP.map(x => ({ ...x })); save('choc.map', this.map); this.expCc = null; localStorage.removeItem('choc.expcc'); }
}

function load(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }
function save(k, v) { localStorage.setItem(k, JSON.stringify(v)); }
