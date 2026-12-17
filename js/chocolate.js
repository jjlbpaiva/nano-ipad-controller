// M-Vave Chocolate (4 botões + pedal de expressão) ligado direto no iPad por Bluetooth (BLE MIDI).
//
// A página conecta no Chocolate pelo Web Bluetooth (Bluefy), lendo o serviço BLE MIDI padrão.
// O iPad emparelha o Chocolate sozinho ao conectar (Jota, 17/12/2026).
//
// O que cada botão manda depende do modo do Chocolate (docs/11 do projeto anterior):
//  - "Manufacturer Control": CC 20-23, 127 ao pisar e 0 ao soltar  -> padrão daqui;
//  - "Custom Control" sem "Visual behavior": CC e canal escolhidos no CubeSuite, 127/0.
// Qualquer outro mapa se ensina na página ("Aprender botões"). Nota (Note On/Off) também serve.
// Program Change não diz quando o pé sai: vale como toque curto, sem segurar.

import { SETTLE_MS, sleep, within, forgotten, canWatch, seen, pick, isIos, named, CHOC_NAMES, refused, ask, explain, recall, NANO_NAMES } from './ble.js';
import { MIDI_SERVICE, MIDI_CHAR, parseBleMidi } from './blemidi.js';
import { UUID } from './protocol.js';

export const DEFAULT_MAP = [20, 21, 22, 23].map(n => ({ kind: 'cc', num: n, ch: -1 }));

// No iPad, o Chocolate emparelhado apareceu na lista do "Conectar Nano" e não na do "Conectar Chocolate" (Jota, 17/12/2026).
// Por isso o pedido daqui é o mesmo da Nano: todos os aparelhos, sem filtro. O primeiro só acrescenta o serviço MIDI,
// que o navegador pode exigir para deixar ler os botões; o segundo é idêntico ao da Nano, caso esse acréscimo o esconda.
// Fechar a lista sem escolher passa para o outro.
export const IOS_SEARCHES = [
  { label: 'todos os aparelhos', services: [...UUID.services, MIDI_SERVICE] },
  { label: 'igual à da Nano', services: UUID.services },
];
const CONNECT_MS = 10000, SETUP_MS = 20000;

export class Chocolate {
  constructor({ settle = SETTLE_MS, connect = CONNECT_MS } = {}) {
    this.settleMs = settle; this.connectMs = connect;
    this.listeners = {};
    this.status = 'disconnected';
    this.device = null; this.wanted = false;
    this.needsTap = false; // o navegador esqueceu o aparelho: só volta escolhendo na lista
    this.map = load('choc.map') || DEFAULT_MAP;
    this.search = 0;    // busca a usar no iPad (IOS_SEARCHES)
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
  setStatus(s) { if (s !== 'searching') this.setNeedsTap(false); if (s !== this.status) { this.status = s; this.emit('change'); } }
  setNeedsTap(v) { if (v !== this.needsTap) { this.needsTap = v; this.emit('change'); } }

  // Volta a Nano, sem usá-la, se foi ela a escolhida na lista (no iPad aparecem todos).
  async choose() {
    if (isIos()) {
      const i = this.search, s = IOS_SEARCHES[i];
      this.search = (i + 1) % IOS_SEARCHES.length; // se não achar, o próximo toque usa a seguinte
      this.emit('search', i + 1, s.label);
      const device = await ask({ acceptAllDevices: true, optionalServices: s.services });
      this.search = i; // esta funcionou
      if (named(device, NANO_NAMES)) return device;
      this.use(device);
      return null;
    }
    // O Chocolate (FootCtrlPlus) não anuncia o serviço MIDI, só o de teclado/mouse:
    // filtrar só por MIDI deixa a lista vazia. Filtra pelo nome.
    const device = await pick([{ namePrefix: 'FootCtrl' }, { services: [MIDI_SERVICE] }], [MIDI_SERVICE]);
    this.use(device);
    return null;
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
        const gone = forgotten(e) || refused(e);
        const back = gone && canWatch(device) && await seen(device, this.connectMs);
        if (gone) this.emit('note', `${explain(e)}; procurado pelo anúncio: ${!canWatch(device) ? 'sem suporte' : back ? 'apareceu' : 'não apareceu'}`);
        if (!back && refused(e)) {
          // Depois de recarregar, o iPad continua conectado ao Chocolate (teclado) e ele não anuncia (Jota, 17/12/2026).
          // Pede o aparelho de novo ao navegador e tenta direto; se não der, desligar e ligar o pedal o traz de volta.
          this.emit('held');
          const fresh = await recall(device.id, CHOC_NAMES, { tries: 1 });
          if (fresh && fresh !== device && this.wanted && this.device === device) {
            device.removeEventListener('gattserverdisconnected', this.onDropped);
            fresh.addEventListener('gattserverdisconnected', this.onDropped);
            this.device = fresh;
          }
        }
        if (!back) { this.setNeedsTap(gone); await sleep(this.settleMs); }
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
