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
import { UUID, MSG, PRESETS, CAPTURE_SLOTS, CAB_SLOTS, LIBRARY_POSITION, captureSelect, cabSelect, captureLibrary, cabLibrary, savePreset, frame, Reassembler, parseState, parsePresetChange, parseTuner, fieldVarint,
  fullStateRequest, currentStateRequest, presetChange, presetChangeAck, fxBypass, tunerMode,
  ampKnob, fxParam, fxParamsRequest, parseFxParams, fxModelSelect, tempoScreen, parseTempo, TEMPO_MIN, TEMPO_MAX, METRO_DEFAULT } from './protocol.js';
import { FX_PARAMS, SLOT_MODELS } from './fx-params.js';

const REPLY_MS = 4000;   // sem nenhum pacote da Nano por 4 s, pede de novo (proposta). O estado completo pode levar
                         // mais que isso num Bluetooth ruim: cada pacote que chega renova a espera.
const RETRIES = 3;
const STEP_MS = 20000;   // cada etapa depois de conectar; sem isso, uma etapa que não responde trava a busca para sempre
const CONNECT_MS = 20000;
const WRITE_MS = 8000;   // uma escrita na Nano responde em décimos de segundo; passou disto, a fila anda sem ela
const DEMO_DIRTY_MS = 320; // demonstração: a marca de alterado chega depois do estado, como na Nano (0,1 a 0,5 s)
// Valores dos efeitos (Edição Rápida). Esperas do app do Mac (projeto anterior, docs/09), que as tirou da referência
// do DrD85 e as conferiu na Nano do Jota em 17/12/2026.
const VALUE_MS = {
  loading: 900,     // depois de carregar um preset a Nano está ocupada: nada de ler valores
  switchedOn: 400,  // efeito recém-ligado: os valores são lidos um instante depois
  reply: 2000,      // espera pela resposta com os valores
  confirm: 500,     // depois da última mudança feita daqui, relê para confirmar
  model: 300,       // depois de trocar o modelo de uma posição, relê o estado
  echo: 700,        // um aviso de valor que chega logo depois de uma mudança daqui é o eco dela
  saved: 400,       // depois de mandar gravar, relê o estado (como a referência, save_preset em main/main.c)
  save: 3000,       // espera pela confirmação da gravação (na Nano do Jota o aviso veio em ~0,15 s)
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
    params: [null, null, null, null, null], paramsRead: [null, null, null, null, null], storedParams: [null, null, null, null, null],
    // Como o preset está GRAVADO, para as cenas: os cinco botões da captura e os lugares da captura e do cab
    // ([captura, cab]: 1-25 / 1-5, 0 = desligado, -1 = item da Library, null = não sei). null = não visto.
    storedAmp: null, storedBlocks: null,
    paramsPending: [null, null, null, null, null], paramsFailed: [false, false, false, false, false],
    // Tempo da Nano em BPM (0 = ela não informou), se é global ou do preset, e se vem de um clock MIDI externo.
    // tempoPending: mudado daqui (Tap) e ainda não confirmado.
    tempo: 0, tempoGlobal: false, extClock: false, tempoPending: false,
    // Captura (blocks[0]) e Cab/IR (blocks[1]). slot: lugar em uso (captura 1-25, cab 1-5; 0 = desligado, ou fora
    // dos lugares). outside: ligado com algo que não está em nenhum lugar (posição acima de 5). fromLibrary: essa
    // posição é a 6, o item da Library. lastPlace: lugar visto ligado neste preset, num estado da Nano (0 = não
    // sei; -1 = o item da Library). library: o item da Library deste preset, visto num estado: { name, mic }.
    blocks: [newBlock(), newBlock()], captures: Array(CAPTURE_SLOTS).fill(''),
    cabs: Array.from({ length: CAB_SLOTS }, () => ({ name: '', mic: '' })), blocksLoaded: false, cabMic: '',
    saving: false }; // gravação pedida e ainda não confirmada pela Nano
}
const newBlock = () => ({ slot: 0, outside: false, fromLibrary: false, lastPlace: 0, library: null });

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
    // Padrão do preset (state.baseFx): os efeitos ligados como o preset está gravado. A marca "sem alteração" do
    // estado não serve logo depois de um liga/desliga: a Nano responde o estado ainda sem a marca e só depois
    // manda o aviso 115 (docs/09 do projeto anterior; defeito das cenas visto pelo Jota em 18/12/2026). Por isso:
    this.loadSeen = false;   // a Nano acabou de carregar um preset: o próximo estado é o gravado, com certeza
    this.fxTouched = false;  // algum efeito foi mexido desde a última carga: a marca do estado não ensina mais nada
    this.anyTouched = false; // qualquer coisa do preset foi mexida desde a última carga (efeito, valor, captura, cab)
    this.wantAmp = null;     // cena que trocou a captura: os botões que a captura tem de ficar, conferidos no estado relido
    this.ms = { ...VALUE_MS };
    this.watch = new Set();  // posições cujos valores a tela quer (Edição Rápida aberta)
    this.reading = null;     // leitura de valores em curso: { slot, type }. Uma por vez: a resposta não diz de quem é
    this.readTries = 0; this.readTimer = null; this.pumpTimer = null;
    this.quietUntil = 0; this.lastOwn = 0;
    this.ampTimer = null; this.paramTimer = [null, null, null, null, null];
    this.oddCount = [-1, -1, -1, -1, -1];
    // Cenas com valores. state.storedParams[posição][índice] = o valor como está GRAVADO no preset, onde se sabe:
    // um valor lido conta como gravado só se o preset foi visto como gravado nesta ligação (storedKnown) e esse
    // valor não foi mexido daqui desde a carga (written). live = o último valor mandado daqui, por posição, para
    // quando a tela não leu os valores do efeito. Tudo zera a cada carga de preset.
    this.storedKnown = false;
    this.written = [0, 1, 2, 3, 4].map(() => new Set());
    this.live = [0, 1, 2, 3, 4].map(() => new Map());
    this.noStore = [false, false, false, false, false]; // modelo trocado: o que se lê não é mais o do preset gravado
    // Tap: metrônomo como a Nano o informou por último (ou o padrão do aplicativo), se a tela de tempo dela foi
    // aberta daqui, e as esperas.
    this.metro = { ...METRO_DEFAULT }; this.tempoOpen = false; this.lastTempo = 0;
    this.tempoNano = false;  // a tela de tempo foi aberta no próprio pedal (aviso 145 dela)
    this.lastTunerOff = 0;
    this.tempoTimer = null; this.tempoIdle = null;
    this.blockTimer = null; this.modelTimer = null; this.saveTimer = null; this.saveRead = null;
    this.blocksPreset = 0;   // de qual preset é o que se sabe da captura e do cab (lugar visto, item da Library)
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
    // Com a tela de tempo aberta no pedal, o "Relatório da conexão" dos Ajustes guarda o que mais ela manda (para saber o que vem
    // quando ela sai da tela, se um dia não vier a 145).
    if (this.tempoNano && type !== MSG.TempoScreen && type !== MSG.StateResponse) this.emit('note', `com o tempo aberto: tipo ${type}, ${p.length} bytes`);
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
        // Nome em uso: a Nano continua dizendo o que um bloco desligado tinha; preset vazio vem sem nome nenhum.
        st.capture = s.capture ?? (s.capPos ? st.capture : '');
        st.cab = s.cab ?? (s.cabPos ? st.cab : '');
        if (s.tunerHz) st.tunerHz = s.tunerHz;
        st.tunerMuted = s.tunerMuted;
        if (this.expectPreset && st.preset !== this.expectPreset && ++this.retries <= 5) { this.request(); return; }
        clearTimeout(this.replyTimer); this.replyTimer = null;
        this.expectPreset = 0; this.retries = 0;
        this.applyBlocks(s); // só com o preset certo: o item da Library de um preset não vale para outro
        // Captura, cab e botões como estão gravados: a mesma regra do padrão dos efeitos (abaixo), para o preset inteiro.
        if (this.loadSeen) this.anyTouched = false;
        if (this.loadSeen || (!s.dirty && !this.anyTouched)) { st.storedAmp = [...s.amp]; st.storedBlocks = this.blockPlaces(); }
        if (s.fxOn) {
          this.fxStale = false;
          // O padrão do preset: o estado que segue uma carga, ou um estado sem alteração enquanto nenhum efeito
          // foi mexido (ao conectar, por exemplo). Nunca o estado que segue um liga/desliga.
          if (this.loadSeen) { st.baseFx = [...s.fxOn]; this.loadSeen = false; this.fxTouched = false; this.storedKnown = true; }
          else if (!s.dirty && !this.fxTouched) { st.baseFx = [...s.fxOn]; if (!this.anyWritten()) this.storedKnown = true; }
        }
        // Gain e Level: com uma mudança daqui ainda por confirmar, o valor local é o mais novo.
        if (!this.ampTimer) { st.amp = s.amp; st.ampRead ??= [...s.amp]; st.ampPending = [false, false, false, false, false]; }
        // Cena que trocou a captura: se a Nano ficou com outros valores nos botões (não se sabe se a troca mexe
        // neles), os da cena vão de novo, uma vez.
        if (this.wantAmp && !this.blockTimer && !this.ampTimer) {
          const want = this.wantAmp; this.wantAmp = null;
          for (const [k, raw] of Object.entries(want)) if (st.amp[k] !== raw) this.setAmp(Number(k), raw);
        }
        // Tempo: só vale o que a Nano informa; com um Tap daqui ainda por confirmar, o valor local é o mais novo.
        st.tempoGlobal = s.tempoGlobal; st.extClock = s.extClock;
        if (!this.tempoTimer) { if (s.tempo) st.tempo = s.tempo; st.tempoPending = false; }
        if (!st.namesLoaded) { this.request(true); return; }
        this.setStatus('synced');
        if (st.saving && !s.dirty) this.saveDone(true); // o estado relido diz que não há mais nada por gravar
        this.emit('change');
        this.readParams();
        return;
      }
      case MSG.SetPresetSlots: { // trocado no próprio pedal: a Nano espera a resposta
        const c = parsePresetChange(p);
        if (c.preset !== st.preset) { this.fxStale = true; st.baseFx = null; }
        this.loadSeen = true;
        this.presetLoading();
        st.preset = c.preset; st.slots = c.slots;
        this.send(MSG.SetPresetSlotsResponse, presetChangeAck());
        this.expectPreset = 0;
        this.request();
        return;
      }
      case MSG.SetPresetSlotsResponse:
        if (fieldVarint(p, 4) !== 1) this.expectPreset = 0; // recusado: o preset antigo fica
        else this.loadSeen = true; // aceito: o que vier agora é o preset como está gravado
        this.request();
        return;
      case MSG.DirtyChanged:
        st.dirty = fieldVarint(p, 3) !== 0;
        if (st.saving && !st.dirty) this.saveDone(true); // a confirmação da gravação (vista na Nano do Jota, 16/12/2026)
        this.emit('change');
        return;
      case MSG.TunerMode: { // afinador aberto ou fechado no próprio pedal (referência: "tuner switched on the Nano itself")
        const on = fieldVarint(p, 4) !== 0;
        if (on === this.tunerOn) return;
        if (on && Date.now() - this.lastTunerOff < this.ms.echo) return; // aviso atrasado de um afinador que acabou de ser fechado daqui
        this.tunerOn = on;
        // Aberto lá: nada vai para a Nano (como a referência); a tela daqui abre e as leituras (128) passam a valer.
        if (on) { st.tunerMuted = fieldVarint(p, 7) !== 0; this.emit('tunerOpen'); }
        else this.emit('tuner', null);
        return;
      }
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
            if (this.storedKnown && !this.noStore[slot]) { // o que não foi mexido daqui desde a carga é o gravado
              const stored = st.storedParams[slot] ??= [];
              values.forEach((v, i) => { if (!this.written[slot].has(i) && stored[i] === undefined) stored[i] = v; });
            }
            st.paramsPending[slot] = null; this.oddCount[slot] = -1;
            this.emit('change');
          }
        }
        this.readParams();
        return;
      }
      case MSG.Value: case MSG.FxValue: case MSG.FxType:
        if (Date.now() - this.lastOwn < this.ms.echo) return; // eco de uma mudança daqui
        this.anyTouched = true;
        if (type !== MSG.Value) {
          const slot = fieldVarint(p, 3);
          if (slot < 5) {
            this.forgetValues(slot);
            // mexido no pedal ou por outro app: o valor de agora não se sabe; modelo trocado: nada do gravado vale
            if (type === MSG.FxType) this.modelChanged(slot);
            else { const i = fieldVarint(p, 4); this.written[slot].add(i); this.live[slot].delete(i); }
          }
        }
        if (type === MSG.FxType) this.fxTouched = true;
        this.request(); // mudou no pedal ou em outro app: relê
        return;
      case MSG.Bypass: { // ligado ou desligado no pedal: os valores são lidos de novo, um instante depois
        const slot = fieldVarint(p, 3) - 4;
        if (slot >= 0 && slot < 5) { this.forgetValues(slot); this.quiet(this.ms.switchedOn); }
        this.fxTouched = this.anyTouched = true;
        this.request();
        return;
      }
      case MSG.TempoScreen: { // a tela de tempo da Nano abriu ou fechou, ou o tempo mudou por lá
        const t = parseTempo(p);
        if (t.hasVolume) this.metro = { muted: t.muted, volumeDb: t.volumeDb, timeSig: t.timeSig, noteLen: t.noteLen, sound: t.sound };
        const hex = [...p.slice(0, 40)].map(x => x.toString(16).padStart(2, '0')).join(' ');
        if (!t.active || (!this.tempoOpen && !this.tempoNano)) this.emit('note', `tempo (145): ${hex || 'vazia'}`); // fica no "Relatório da conexão" dos Ajustes
        if (t.hasScreen && !t.active && this.tempoOpen) { this.tempoOpen = false; clearTimeout(this.tempoIdle); }
        // A tela que ela abriu no pedal fechou. A Nano do Jota não mandou { 3: false } ao sair (18/12/2026: a página
        // ficou no Tap): como no estado (o mudo do afinador, "omitted by the Nano when off" na referência), campo
        // falso não é escrito. Por isso, com a tela aberta por ela, uma 145 sem o campo 3 também vale como fechada.
        if (!t.active && this.tempoNano) {
          this.tempoNano = false;
          if (t.tempo >= 20 && t.tempo <= 400) st.tempo = t.tempo;
          this.emit('tempoScreen', false);
          if (!this.tempoTimer) this.tempoTimer = setTimeout(() => { this.tempoTimer = null; if (this.ready) this.request(); }, TEMPO_MS.closed);
          this.emit('change');
        }
        if (Date.now() - this.lastTempo < this.ms.echo) return; // eco de um Tap daqui
        if (t.hasScreen && t.active) { // estado inteiro: tempo, global e clock valem
          if (t.tempo >= 20 && t.tempo <= 400) st.tempo = t.tempo;
          st.tempoGlobal = t.global; st.extClock = t.extClock;
          // A tela de tempo aberta no próprio pedal (referência, metro_from_nano: "the Nano shows its tempo screen:
          // nothing to send"). Se foi aberta daqui (tempoOpen), é só a resposta dela.
          if (!this.tempoOpen && !this.tempoNano) {
            this.tempoNano = true;
            clearTimeout(this.tempoIdle); this.tempoIdle = null;
            this.emit('tempoScreen', true);
          }
          this.emit('change');
        }
        return;
      }
      case MSG.Selector:
        if (Date.now() - this.lastOwn < this.ms.echo) return; // eco de uma troca daqui (a referência faz o mesmo)
        this.anyTouched = true;
        this.request(); // captura ou cab mudou no pedal ou em outro app: relê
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
    st.fxOn[slot] = !st.fxOn[slot]; this.fxTouched = this.anyTouched = true;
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
      st.fxOn[slot] = on; this.fxTouched = this.anyTouched = true;
      if (on) { this.forgetValues(slot); this.quiet(this.ms.switchedOn); }
      this.send(MSG.Bypass, fxBypass(slot, on));
      n++;
    }
    if (n) { this.request(); this.emit('change'); }
    return n;
  }

  anyWritten() { return this.written.some(w => w.size > 0) || this.noStore.some(Boolean); }
  modelChanged(slot) { this.state.storedParams[slot] = null; this.written[slot].clear(); this.live[slot].clear(); this.noStore[slot] = true; }
  // O valor de agora de um parâmetro, até onde se sabe: o lido, ou o último mandado daqui.
  liveValue(slot, index) { return this.state.params[slot]?.[index] ?? this.live[slot].get(index); }
  // Para gravar uma cena: os valores dos efeitos LIGADOS que estão diferentes do preset gravado (ou cujo valor
  // gravado não se sabe), por posição: { posição: { t: modelo, v: { índice: valor }, b: { índice: gravado } } }.
  // Só entram valores mexidos por esta página desde a carga do preset: o resto está como gravado.
  sceneCapture() {
    const st = this.state, out = {};
    if (!st.fxOn || !st.fxType || this.fxStale) return out;
    for (let slot = 0; slot < 5; slot++) {
      if (!st.fxOn[slot] || !st.fxType[slot] || this.noStore[slot]) continue;
      const e = { t: st.fxType[slot], v: {}, b: {} };
      for (const i of this.written[slot]) {
        const v = this.liveValue(slot, i), stored = this.storedKnown ? st.storedParams[slot]?.[i] : undefined;
        if (v === undefined) continue;
        if (stored !== undefined) { e.b[i] = stored; if (Math.abs(v - stored) < 1e-6) continue; }
        e.v[i] = v;
      }
      if (Object.keys(e.v).length || Object.keys(e.b).length) out[slot] = e;
    }
    return out;
  }
  // O valor de um parâmetro até onde se sabe: o de agora ou, sem ele, o gravado (se o preset foi visto como gravado
  // nesta ligação e esse valor não foi mexido daqui).
  knownValue(slot, index) {
    const cur = this.liveValue(slot, index);
    return cur === undefined && this.storedKnown && !this.written[slot].has(index) ? this.state.storedParams[slot]?.[index] : cur;
  }
  // Escreve um valor (0-1) num efeito LIGADO, sem pedir confirmação (quem chama pede o estado no fim). Só manda se
  // difere do que a Nano tem, até onde se sabe. Devolve true se mandou.
  writeParam(slot, index, value) {
    const st = this.state;
    if (value === undefined || !(value >= 0 && value <= 1) || !st.fxOn?.[slot] || !st.fxType?.[slot] || this.noStore[slot]) return false;
    const cur = this.knownValue(slot, index);
    if (cur !== undefined && Math.abs(cur - value) < 1e-6) return false;
    if (st.params[slot] && index < st.params[slot].length) st.params[slot][index] = value;
    this.written[slot].add(index); this.live[slot].set(index, value);
    this.send(MSG.FxValue, fxParam(slot, index, value));
    this.lastOwn = Date.now(); st.dirty = true; this.anyTouched = true;
    return true;
  }
  // Um ponto de uma passagem gradual entre cenas (js/morph.js): os valores do instante, sem pedir o estado a cada
  // um (a chegada, por applyScene, confirma tudo). fx = [{ slot, index, value }], amp = [[botão, 0-255]].
  // Devolve quantas mensagens saíram.
  glideStep(fx = [], amp = []) {
    const st = this.state;
    if (!this.canEdit || !st.fxOn) return 0;
    let n = 0;
    for (const [knob, raw] of amp) {
      if (!st.amp || !Number.isInteger(raw) || raw < 0 || raw > 255 || st.amp[knob] === raw) continue;
      st.amp[knob] = raw; st.dirty = true; this.anyTouched = true;
      this.send(MSG.Value, ampKnob(knob, raw)); n++;
    }
    for (const it of fx) if (this.writeParam(it.slot, it.index, it.value)) n++;
    if (n) { this.lastOwn = Date.now(); this.emit('change'); }
    return n;
  }
  // Quantas escritas ainda esperam a vez (a passagem gradual só manda o ponto seguinte com a fila livre).
  get backlog() { return 0; }

  // Cena com valores: liga/desliga como em `on` e deixa os valores de `list` ([{ slot, index, value, base }]).
  // Nunca escreve em efeito desligado (não testado na Nano; ler de efeito desligado a travou). Por isso a ordem:
  // 1) nos efeitos que vão ser desligados, o valor gravado (base) volta antes de desligar, e assim um efeito
  //    desligado fica sempre como no preset; 2) liga/desliga; 3) os valores dos efeitos que ficam ligados.
  // Só manda o que difere do que a Nano tem, até onde se sabe. Devolve quantas mensagens saíram.
  // `extra` (pedido do Jota, 18/12/2026): { blocks: [captura, cab], amp: { botão: 0-255 } }, o lugar em que a
  // captura e o cab têm de ficar (como em blockPlaces; undefined = não mexer) e os botões da captura. Vão antes
  // dos efeitos: primeiro a captura e o cab, depois os botões, que são da captura.
  applyScene(on, list = [], extra = {}) {
    const st = this.state;
    if (!this.ready || !st.fxOn || this.fxStale) return 0;
    let n = 0, capChanged = false;
    (extra.blocks || []).forEach((place, which) => {
      if (!Number.isInteger(place)) return;
      if (place === -1 ? this.blockLibrary(which) : this.selectBlock(which, place)) { n++; if (which === 0) capChanged = true; }
    });
    const amp = Object.entries(extra.amp || {}).filter(([k, raw]) => st.amp && Number(k) >= 0 && Number(k) < st.amp.length && Number.isInteger(raw) && raw >= 0 && raw <= 255);
    // Com a captura trocada, os botões vão todos (não se sabe o que a Nano fez com eles) e são conferidos depois.
    for (const [k, raw] of amp) if ((capChanged || st.amp[k] !== raw) && this.setAmp(Number(k), raw)) n++;
    this.wantAmp = capChanged && amp.length ? Object.fromEntries(amp) : null;
    const write = (slot, index, value) => { if (this.writeParam(slot, index, value)) n++; };
    for (const it of list) if (st.fxOn[it.slot] && !on[it.slot]) write(it.slot, it.index, it.base);
    n += this.setFx(on); // esquece os valores LIDOS do que acabou de ligar; o que foi mandado daqui (live) continua valendo
    for (const it of list) if (on[it.slot]) write(it.slot, it.index, it.value);
    if (n) { if (!this.replyTimer) this.request(); this.emit('change'); }
    return n;
  }

  // ---- captura e Cab/IR (which: 0 = captura, 1 = cab) ----
  // As duas posições como a Nano as mandou (campos 11 e 12). Acima de 5: ligado, fora dos lugares; 6 = item da
  // Library (lido na Nano do Jota, 17/12/2026; não está na referência).
  applyBlocks(s) {
    const st = this.state;
    if (s.captures) { st.captures = s.captures; st.blocksLoaded = true; }
    if (s.cabs) st.cabs = s.cabs;
    st.cabMic = s.cabMic;
    if (s.preset !== this.blocksPreset) { this.blocksLost(); this.blocksPreset = s.preset; }
    [s.capPos, s.cabPos].forEach((pos, i) => {
      const b = st.blocks[i];
      b.outside = pos > 5; b.fromLibrary = pos === LIBRARY_POSITION;
      b.slot = b.outside ? 0 : i ? pos : pos ? (s.capBank - 1) * 5 + pos : 0;
      // O lugar de um bloco desligado só se sabe por tê-lo visto ligado, num estado da Nano.
      if (b.slot) b.lastPlace = b.slot;
      else if (b.fromLibrary) { b.lastPlace = -1; b.library = { name: i ? st.cab : st.capture, mic: i ? s.cabMic : '' }; }
    });
  }
  // Onde a captura e o cab estão agora, até onde se sabe: lugar (captura 1-25, cab 1-5), 0 = desligado, -1 = o
  // item da Library, null = ligado com algo fora dos lugares que não é o item da Library.
  blockPlaces() { return this.state.blocks.map(b => (b.outside ? (b.fromLibrary ? -1 : null) : b.slot)); }
  // Dá para levar o bloco a esse lugar agora? (o item da Library só volta num preset cujo estado o mostrou)
  canPlace(which, place) {
    const b = this.state.blocks[which];
    if (place === -1) return !!b && ((b.outside && b.fromLibrary) || !!b.library);
    return Number.isInteger(place) && place >= 0 && place <= (which ? CAB_SLOTS : CAPTURE_SLOTS);
  }
  blocksLost() { // preset carregado (o mesmo de novo também) ou ligação caída: o que se sabia do preset não vale mais
    for (const b of this.state.blocks) { b.lastPlace = 0; b.library = null; }
    clearTimeout(this.blockTimer); this.blockTimer = null;
  }
  // Escolhe um lugar (captura 1-25, cab 1-5) ou desliga (0). Seletor 28, como select_capture / select_cab da
  // referência: aparece na hora, com o nome da lista, e o estado relido 0,3 s depois confirma.
  selectBlock(which, place) {
    const st = this.state, b = st.blocks[which], cab = which === 1;
    if (!b || !this.canEdit || !st.blocksLoaded || !Number.isInteger(place) || place < 0 || place > (cab ? CAB_SLOTS : CAPTURE_SLOTS)) return false;
    // O que está fora dos lugares tem slot 0 aqui. Dá para escolher um lugar por cima; desligar, só o que dá para
    // trazer de volta depois (o item da Library).
    if (b.outside) { if (place === 0 && !(b.fromLibrary && b.library)) return false; }
    else if (place === b.slot) return false;
    this.send(MSG.Selector, cab ? cabSelect(place) : captureSelect(place));
    this.anyTouched = true;
    b.slot = place; b.outside = false;
    if (place && cab) { st.cab = st.cabs[place - 1].name; st.cabMic = st.cabs[place - 1].mic; }
    else if (place) st.capture = st.captures[place - 1];
    st.dirty = true; // a Nano avisa (115); volta a 0 sozinha se a escolha for a que está gravada
    this.blockChanged();
    return true;
  }
  // Traz de volta o item da Library do preset, por cima de um lugar ou de um desligado: o seletor com a posição
  // que a própria Nano informa para ele. Só para um preset cujo estado mostrou essa posição (b.library).
  blockLibrary(which) {
    const st = this.state, b = st.blocks[which], cab = which === 1;
    if (!b || !this.canEdit || !b.library || b.outside) return false;
    this.send(MSG.Selector, cab ? cabLibrary() : captureLibrary());
    this.anyTouched = true;
    b.slot = 0; b.outside = true; b.fromLibrary = true;
    if (cab) { st.cab = b.library.name; st.cabMic = b.library.mic; } else st.capture = b.library.name;
    this.blockChanged(); // a marca de alterado fica por conta da Nano: de volta ao gravado, ela a tira
    return true;
  }
  blockChanged() {
    this.lastOwn = Date.now();
    this.state.ampRead = null; // os botões da captura podem ser outros: o que vier no estado é a nova base
    this.setStatus('syncing');
    clearTimeout(this.blockTimer);
    this.blockTimer = setTimeout(() => { this.blockTimer = null; if (this.ready) this.request(); }, this.ms.model);
    this.awaitReply(false);
    this.emit('change');
  }

  // ---- gravar ----
  // Grava o preset em uso na Nano, no lugar dele e com o nome que ele já tem (SavePreset, 3). Só com o estado
  // confirmado e sem nada daqui por confirmar. Devolve '' se mandou, ou o motivo de não ter mandado. A gravação
  // só vale quando a Nano confirma (115 = 0, ou o estado relido sem alteração): aí sai o evento 'saved' (true);
  // sem confirmação em 3 s, 'saved' (false).
  savePreset() {
    const st = this.state;
    if (st.saving) return 'busy';
    if (this.status !== 'synced' || this.fxStale || st.preset < 1 || !st.namesLoaded) return 'sync';
    if (this.ampTimer || this.tempoTimer || this.blockTimer || this.modelTimer || this.paramTimer.some(Boolean)) return 'sync';
    if (!st.dirty) return 'clean';
    const name = st.names[st.preset - 1] || '';
    // Nome com byte que não é texto (não dá para mandar igual) ou que não cabe: não grava, para não trocar o nome.
    const payload = name.includes('\uFFFD') ? null : savePreset(st.preset, name || 'Preset'); // sem nome: "Preset", como a referência
    if (!payload) return 'name';
    this.send(MSG.SavePreset, payload);
    st.saving = true;
    // Gravado com um lugar (ou desligado) por cima do que vinha da Library, o preset pode não ter mais esse item:
    // ele só volta a ser oferecido quando um estado o mostrar (regra do projeto anterior; não testado na Nano).
    for (const b of st.blocks) if (!(b.outside && b.fromLibrary)) { b.library = null; if (b.lastPlace === -1) b.lastPlace = 0; }
    clearTimeout(this.saveTimer); clearTimeout(this.saveRead);
    this.saveTimer = setTimeout(() => this.saveDone(false), this.ms.save);
    this.saveRead = setTimeout(() => { if (this.ready && this.state.saving) this.request(); }, this.ms.saved);
    this.emit('change');
    return '';
  }
  saveDone(ok) {
    const st = this.state;
    if (!st.saving) return;
    clearTimeout(this.saveTimer); clearTimeout(this.saveRead);
    st.saving = false;
    if (ok) { // o que a Nano tem agora é o gravado: é a nova base dos valores e dos efeitos ligados
      st.ampRead = st.amp ? [...st.amp] : null;
      st.storedAmp = st.amp ? [...st.amp] : null; st.storedBlocks = this.blockPlaces(); this.anyTouched = false;
      st.paramsRead = st.params.map(v => (v ? [...v] : null));
      if (st.fxOn) { st.baseFx = [...st.fxOn]; this.fxTouched = false; }
      for (let slot = 0; slot < 5; slot++) { // o que foi mexido daqui passa a ser o gravado, onde se sabe o valor
        for (const i of this.written[slot]) {
          const v = st.params[slot]?.[i] ?? this.live[slot].get(i);
          if (v !== undefined) (st.storedParams[slot] ??= [])[i] = v; else if (st.storedParams[slot]) delete st.storedParams[slot][i];
        }
        this.written[slot].clear(); this.live[slot].clear(); this.noStore[slot] = false;
      }
      this.storedKnown = true;
    }
    this.emit('saved', ok);
    this.emit('change');
  }
  saveLost() { clearTimeout(this.saveTimer); clearTimeout(this.saveRead); this.state.saving = false; }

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
    for (let slot = 0; slot < 5; slot++) {
      this.forgetValues(slot);
      this.state.storedParams[slot] = null; this.written[slot].clear(); this.live[slot].clear(); this.noStore[slot] = false;
    }
    this.storedKnown = false;
    this.state.storedAmp = null; this.state.storedBlocks = null; this.wantAmp = null;
    this.cancelRead();
    clearTimeout(this.ampTimer); this.ampTimer = null;
    this.state.ampRead = null; this.state.ampPending = [false, false, false, false, false];
    this.blocksLost(); this.saveLost();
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
    st.amp[knob] = raw; st.dirty = true; st.ampPending[knob] = true; this.anyTouched = true;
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
    st.params[slot][index] = n; st.dirty = true; (st.paramsPending[slot] ??= new Set()).add(index); this.anyTouched = true;
    this.written[slot].add(index); this.live[slot].set(index, n);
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
    if (!st.tempoGlobal) { st.dirty = true; this.anyTouched = true; } // tempo do preset: a Nano marca o preset como alterado
    this.tempoOpen = true;
    this.send(MSG.TempoScreen, tempoScreen({ active: true, global: st.tempoGlobal, tempo: bpm, extClock: false, ...this.metro }));
    this.lastTempo = Date.now();
    clearTimeout(this.tempoTimer);
    this.tempoTimer = setTimeout(() => { this.tempoTimer = null; if (this.ready) this.request(); }, this.ms.confirm);
    clearTimeout(this.tempoIdle);
    // 5 s sem pisadas fecham a tela de tempo aberta daqui; a que foi aberta no pedal só fecha lá ou ao sair do Tap.
    this.tempoIdle = this.tempoNano ? null : setTimeout(() => this.closeTempo(), TEMPO_MS.idle);
    this.emit('change');
    return '';
  }
  // Fecha a tela de tempo da Nano (sair do Tap, ou 5 s sem pisadas na que foi aberta daqui). A que foi aberta no
  // pedal fecha junto ao sair do Tap, com a mesma mensagem (proposta: a referência deixa a tela da Nano como está).
  closeTempo() {
    clearTimeout(this.tempoIdle); this.tempoIdle = null;
    if (!this.tempoOpen && !this.tempoNano) return;
    this.tempoOpen = this.tempoNano = false;
    if (!this.ready) return;
    this.send(MSG.TempoScreen, tempoScreen({ active: false }));
    if (!this.tempoTimer) this.tempoTimer = setTimeout(() => { this.tempoTimer = null; if (this.ready) this.request(); }, TEMPO_MS.closed);
  }
  tempoLost() { // a ligação caiu
    clearTimeout(this.tempoTimer); clearTimeout(this.tempoIdle); this.tempoTimer = this.tempoIdle = null;
    this.tempoOpen = false; this.state.tempoPending = false;
    if (this.tempoNano) { this.tempoNano = false; this.emit('tempoScreen', false); }
  }

  // Troca o efeito (modelo) de uma posição. Só modelos que a posição aceita (tabela da referência). Mostra na hora
  // como sincronizando; o estado relido 300 ms depois confirma (se a Nano disser outro modelo, vale o dela). Os
  // valores do modelo novo só são lidos depois da espera de carga. Conferido na Nano do Jota em 17/12/2026 pelo app
  // do Mac: voltar ao modelo anterior traz os valores padrão do modelo, não os que o preset tinha.
  setFxModel(slot, type) {
    const st = this.state;
    if (!this.canEdit || !st.fxType || !SLOT_MODELS[slot]?.includes(type)) return false;
    if (st.fxType[slot] === type) return true;
    st.fxType[slot] = type; st.dirty = true; this.fxTouched = this.anyTouched = true;
    this.forgetValues(slot); this.cancelRead(); this.modelChanged(slot);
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
    if (!on) this.lastTunerOff = Date.now();
    this.send(MSG.TunerMode, tunerMode(on, this.state.tunerHz, this.state.tunerMuted));
    if (!on) this.emit('tuner', null);
    return true;
  }
}

// ---------- Nano de verdade, por Web Bluetooth ----------
export class NanoBle extends NanoBase {
  constructor({ settle = SETTLE_MS, connect = CONNECT_MS, write = WRITE_MS } = {}) {
    super();
    this.settleMs = settle; this.connectMs = connect; this.writeMs = write;
    this.link = 0; // conta as ligações: cada escrita sabe de qual é
    this.waiting = 0; // escritas na fila, contando a que está no ar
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
    this.valuesLost(); this.tempoLost(); this.loadSeen = this.fxTouched = this.anyTouched = false;
    this.setStatus('disconnected');
  }
  dropped() {
    this.emit('drop');
    this.char = null; this.rx = new Reassembler();
    clearTimeout(this.replyTimer);
    this.valuesLost(); this.tempoLost(); this.loadSeen = this.fxTouched = this.anyTouched = false;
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
        this.link++; this.char = write;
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
    const f = frame(type, payload), link = this.link;
    this.waiting++;
    this.queue = this.queue.then(async () => {
      const c = this.char;
      // Pedido feito numa ligação que já caiu não vai para a seguinte: o estado lido de novo é que vale.
      if (!c || link !== this.link) return;
      // Com limite de tempo: uma escrita que o navegador nunca responde não pode prender as seguintes para sempre.
      try { await within(c.writeValueWithResponse ? c.writeValueWithResponse(f) : c.writeValue(f), this.writeMs); } // writeValue: Bluefy antigo
      catch (e) { if (e?.timeout) this.emit('note', `escrita do tipo ${type} ${explain(e)}`); /* a queda é tratada em dropped() */ }
    }).finally(() => { this.waiting--; });
  }
  get backlog() { return this.waiting; }
}

// ---------- Nano simulada (DEMO): dados de mentira, marcados como tal ----------
const DEMO_NAMES = ['Clean Strat', 'Edge of Breakup', 'Plexi Crunch', 'Lead 808', 'Ambient Swell', 'Funk Comp',
  'Blues Drive', 'Modern Metal', 'Shimmer Pad', 'Slap Back', 'Jazz Box', 'Fuzz Face', 'Tape Echo Solo',
  'Worship Verb', 'Rhythm Tight', 'Acoustic Sim'];
const demoAmp = preset => [96 + (preset * 23) % 90, 120 + (preset * 31) % 80, 128, 128, 128];
const DEMO_TYPES = [27, 5001, 7022, 6004, 8003];
const demoParams = preset => DEMO_TYPES.map((type, slot) => FX_PARAMS[type].map((p, i) => ((preset * 13 + slot * 7 + i * 29) % 70 + 15) / 100));
const demoFx = preset => [0, 1, 2, 3, 4].map(k => (preset * 7 + k * 3) % 4 !== 1); // cada preset "gravado" de um jeito
// Capturas e cabs de mentira: 25 e 5 lugares. O preset 2 usa um IR "da Library" (posição 6), para mostrar esse caso.
const DEMO_CAPTURES = Array.from({ length: CAPTURE_SLOTS }, (_, i) => `DEMO ${['Clean', 'Crunch', 'Lead', 'Bass', 'Pedal'][Math.floor(i / 5)]} ${i % 5 + 1}`);
const DEMO_CABS = [['DEMO Cab 412', 'Dyn 57/2'], ['DEMO Cab 412', 'Ribbon 121'], ['DEMO Cab 212', 'Cond 414'], ['DEMO Cab 112', 'Dyn 421'], ['DEMO Cab 810', 'Dyn 57/1']];
const DEMO_LIBRARY = ['DEMO Library Capture', 'DEMO Library IR', 'Ribbon 160'];
// O preset como "gravado": o que foi salvo na demonstração, ou o de fábrica (inventado a partir do número).
// Um número de modelo que não está na tabela (nem na referência): só na demonstração "?demo=novo", para mostrar
// como a página trata um efeito que chegou numa atualização da Nano.
const DEMO_UNKNOWN = 99001;
const demoStored = (preset, unknown = false) => ({ fxOn: demoFx(preset), fxType: unknown ? DEMO_TYPES.map((t, i) => (i === 2 ? DEMO_UNKNOWN : t)) : [...DEMO_TYPES], amp: demoAmp(preset),
  params: demoParams(preset).map((v, i) => (unknown && i === 2 ? [] : v)),
  cap: (preset - 1) % CAPTURE_SLOTS + 1, cab: preset === 2 ? LIBRARY_POSITION : (preset - 1) % CAB_SLOTS + 1 });
const copyStored = x => ({ fxOn: [...x.fxOn], fxType: [...x.fxType], amp: [...x.amp], params: x.params.map(v => [...v]), cap: x.cap, cab: x.cab });
export class NanoDemo extends NanoBase {
  constructor({ unknown = false } = {}) {
    super();
    this.demo = true;
    this.unknown = unknown;
    this.saved = new Map(); // presets gravados durante a demonstração (somem ao recarregar a página)
    this.touchTurn = 0;     // a marca de alterado de uma mudança só vale se nada a atropelou (carga ou gravação)
    this.fake = { preset: 1, dirty: false, tempo: 120, ...this.stored(1) };
    this.tunerTimer = null;
  }
  stored(preset) { return copyStored(this.saved.get(preset) || demoStored(preset, this.unknown)); }
  start() { this.setStatus('connecting'); setTimeout(() => this.request(true), 300); }
  forget() { clearInterval(this.tunerTimer); clearTimeout(this.replyTimer); this.valuesLost(); this.tempoLost(); this.setStatus('disconnected'); }
  reply(type, payload) { setTimeout(() => this.onMessage(type, Uint8Array.from(payload)), 120 + Math.random() * 120); }
  send(type, payload) {
    const f = this.fake;
    if (type === MSG.StateRequest) { // o estado é o do instante da resposta: nunca chega mais velho que um aviso já dado
      const full = payload.length === 2;
      setTimeout(() => this.onMessage(MSG.StateResponse, Uint8Array.from(this.encodeState(full))), 120 + Math.random() * 120);
    }
    else if (type === MSG.SetPresetSlots) { f.preset = fieldVarint(Uint8Array.from(payload), 4) + 1; f.dirty = false; this.touchTurn++; Object.assign(f, this.stored(f.preset)); this.reply(MSG.SetPresetSlotsResponse, [0x20, 1]); }
    else if (type === MSG.SavePreset) { // grava o que está em uso e avisa que não há mais nada por gravar
      this.saved.set(f.preset, copyStored(f));
      f.dirty = false; this.touchTurn++;
      this.reply(MSG.DirtyChanged, []);
    } else if (type === MSG.Selector) { // 4 = banco e captura (0-24), 1 = posição no banco em uso, 3 = cab
      const p = Uint8Array.from(payload), which = fieldVarint(p, 3), value = fieldVarint(p, 4);
      if (which === 4) f.cap = value + 1;
      else if (which === 1) f.cap = value === 0 ? 0 : value === LIBRARY_POSITION ? -1 : Math.floor((Math.max(f.cap, 1) - 1) / 5) * 5 + value;
      else if (which === 3) f.cab = value;
      this.touched();
    }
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
      this.touched();
    } else if (type === MSG.FxParamsRequest) {
      const values = f.params[payload[3]] || [], b = new Uint8Array(values.length * 4);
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
    const f = this.fake, was = this.stored(f.preset), same = (a, b) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < 1e-6);
    const dirty = !(same(f.fxOn.map(Number), was.fxOn.map(Number)) && same(f.fxType, was.fxType) && same(f.amp, was.amp)
      && f.cap === was.cap && f.cab === was.cab && f.params.every((values, slot) => same(values, was.params[slot])));
    // Como na Nano de verdade: o estado pedido logo depois da mudança ainda sai com a marca antiga; a marca nova
    // e o aviso 115 vêm um instante depois (docs/09 do projeto anterior).
    const turn = ++this.touchTurn;
    setTimeout(() => { if (turn !== this.touchTurn) return; f.dirty = dirty; this.onMessage(MSG.DirtyChanged, Uint8Array.from(dirty ? [0x18, 1] : [])); }, DEMO_DIRTY_MS);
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
    // registro com vários textos: [campo, texto]...
    const rec = (field, parts) => { const b = []; for (const [n, text] of parts) { const e = new TextEncoder().encode(text); b.push((n << 3) | 2, e.length, ...e); } tag(field, 2); pushVarint(out, b.length); out.push(...b); };
    // captura: -1 = o item da Library (posição 6), 0 = desligada (o banco fica), 1-25 = lugar
    const capWas = this.stored(f.preset).cap, capShown = f.cap > 0 ? f.cap : capWas > 0 ? capWas : 1;
    tag(9, 0); out.push(Math.floor((capShown - 1) / 5) + 1);
    if (f.cap) { tag(11, 0); out.push(f.cap < 0 ? LIBRARY_POSITION : (f.cap - 1) % 5 + 1); }
    if (f.cab) { tag(12, 0); out.push(f.cab); }
    this.capName = f.cap < 0 ? DEMO_LIBRARY[0] : f.cap ? DEMO_CAPTURES[f.cap - 1] : this.capName || DEMO_CAPTURES[capShown - 1];
    this.cabNow = f.cab === LIBRARY_POSITION ? DEMO_LIBRARY.slice(1) : f.cab ? DEMO_CABS[f.cab - 1] : this.cabNow || DEMO_CABS[0];
    rec(32, [[2, this.capName], [3, 'demo']]); // desligado, a Nano continua dizendo o que estava em uso
    rec(33, [[2, this.cabNow[0]], [3, `${this.cabNow[0]}/${this.cabNow[1]}`]]);
    if (full) {
      for (let i = 0; i < PRESETS; i++) sub(18, 1, i < 48 ? `${DEMO_NAMES[i % DEMO_NAMES.length]}` : '');
      DEMO_CAPTURES.forEach(name => rec(17, [[1, 'demo'], [2, name]]));
      DEMO_CABS.forEach(([name, mic]) => rec(19, [[1, name], [3, `${name}/${mic}`]]));
    }
    return out;
  }
}
function pushVarint(out, v) { while (v > 0x7f) { out.push((v & 0x7f) | 0x80); v >>>= 7; } out.push(v); }
