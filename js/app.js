// Nano Stage: a tela de palco. Chocolate (4 botões) -> esta página -> Nano Cortex, tudo por Bluetooth.
import { isIos, explain, recall, NANO_NAMES, CHOC_NAMES } from './ble.js';
import { NanoBle, NanoDemo } from './nano.js';
import { Chocolate, IOS_SEARCHES } from './chocolate.js';
import { Footswitches } from './footswitch.js';
import { FX_MODELS } from './fx-models.js';
import { SLOT_NAMES, PRESETS } from './protocol.js';
import { Scenes, MAX_SCENES, sameScene, matchScene } from './scenes.js';
import { pedalSvg } from './pedals.js';
import { quickList, paramText, paramParts, shownValue, stepped, ampPercent, ampStepped } from './quick.js';
import { TapTempo, bpmText } from './tap.js';

const $ = id => document.getElementById(id);
const app = $('app');
const BANK = 4;                       // 4 presets por banco: 16 bancos cobrem os 64 da Nano
const BANKS = PRESETS / BANK;
const BROWSE_MS = 6000;               // navegando bancos: volta ao banco atual depois disso

// O que "segurar" e "segurar 2×" fazem em cada botão, por tela; muda-se nos Ajustes.
// Presets: mapa do Jota (18/12/2026). Efeitos: proposta, com os botões 3 e 4 iguais aos de Presets (o 4 vai e volta).
const DEFAULT_MAP = {
  presets: { hold: ['bankDown', 'bankUp', 'edit', 'mode'], extra: ['list', 'none', 'tap', 'tuner'] },
  stomp: { hold: ['none', 'none', 'edit', 'mode'], extra: ['none', 'none', 'tap', 'tuner'] },
};
const MAP_KEY = 'fsMap2'; // o mapa escolhido nos Ajustes. Número novo: o padrão mudou e escolhas antigas deixam de valer
localStorage.removeItem('fsMap');
const prefs = {
  holdMs: Number(localStorage.getItem('holdMs')) || 600,
  stompSlots: JSON.parse(localStorage.getItem('stompSlots') || 'null') || [0, 2, 3, 4], // drive, mod, delay, reverb
  map: JSON.parse(JSON.stringify(DEFAULT_MAP)),
};

let nano = null;
const choc = new Chocolate();
const fs = new Footswitches({ holdMs: prefs.holdMs });
let mode = 'presets';               // 'presets' | 'stomp' (Efeitos) | 'edit' (Edição Rápida) | 'list' (lista de presets) | 'tap'
let listSel = 1;                    // lista de presets: o preset escolhido (fica no meio da tela)
const tapper = new TapTempo();
let editSel = null;                 // Edição Rápida: a barra escolhida
let browseBank = null, browseTimer = null;
let lastPreset = 0;
const scenes = new Scenes(localStorage);
// Posição escolhida por último neste preset: 0 = padrão do preset, 1..N = cenas, -1 = nenhuma. Vale enquanto os
// efeitos da Nano forem os dela.
let scenePos = -1, scenePreset = 0;

// ---------- Nano ----------
// Cada etapa da conexão vira uma linha no Relatório dos Ajustes (no iPad não há console) e, no Mac, no registro do servidor local.
const report = [], began = Date.now();
function diag(msg) {
  if (!/ midi |^recebido /.test(msg)) {
    report.push(`${((Date.now() - began) / 1000).toFixed(1)}s ${msg}`);
    if (report.length > 60) report.splice(20, 1); // guarda o começo, que mostra a volta após recarregar
    $('report').textContent = report.join('\n');
  }
  if (location.hostname === 'localhost') fetch('/__diag?' + encodeURIComponent(msg), { cache: 'no-store' }).catch(() => {});
}
function attachNano(n) {
  nano?.forget();
  nano = n;
  nano.on('change', render);
  nano.on('change', () => diag('estado ' + n.status));
  nano.on('rx', m => { if (n.status !== 'synced') diag('recebido ' + m); });
  nano.on('drop', () => diag('queda'));
  nano.on('step', name => { diag('etapa ' + name); render(); });
  nano.on('note', m => diag('nano ' + m));
  nano.on('fail', (step, e) => { const m = `${step}: ${explain(e)}`; diag('falha ' + m); toast('Nano, falha em ' + m, 6000); });
  nano.on('tuner', r => (r ? tunerReading(r) : closeTuner(false)));
  render();
}
function nanoState() { return nano?.state; }
const nanoReady = () => !!nano && nano.ready;

// Fechar a lista não é erro. No iPad, mostra mesmo assim: lá não há registro para consultar.
function pickFailed(who, e) {
  if (isIos()) toast(`${who}: ${explain(e)}${who === 'Chocolate' ? `. Toque de novo para a busca ${choc.search + 1} de ${IOS_SEARCHES.length}` : ''}`, 12000);
  else if (e?.name !== 'NotFoundError') toast(`${who}: ${explain(e)}`);
}
async function connectNano() {
  if (!NanoBle.available()) { toast('Sem Bluetooth neste navegador. No iPad, abra no Bluefy.'); return; }
  try {
    const n = nano instanceof NanoBle ? nano : new NanoBle();
    if (n !== nano) attachNano(n);
    const other = await n.choose();
    if (other) { diag('chocolate escolhido na lista da Nano'); choc.use(other); }
    hideSettings();
  } catch (e) { pickFailed('Nano', e); }
}
function startDemo() {
  const d = new NanoDemo();
  attachNano(d);
  d.start();
  hideSettings();
}

// ---------- Chocolate ----------
choc.on('change', render);
choc.on('change', () => diag('chocolate ' + choc.status));
choc.on('fail', e => diag('chocolate falha ' + explain(e)));
let heldTold = false;
choc.on('held', () => { if (!heldTold) { heldTold = true; toast('Chocolate preso ao iPad. Desligue e ligue o pedal: ele volta sozinho.', 12000); } });
choc.on('note', m => diag('chocolate ' + m));
choc.on('fail', e => { if (e?.name === 'SecurityError') toast('Chocolate: o navegador não liberou o MIDI dele. ' + explain(e), 9000); });
choc.on('midi', ev => diag(`chocolate midi ${ev.kind} ${ev.num} = ${ev.value} canal ${ev.ch + 1}`));
choc.on('search', (n, label) => toast(`Busca ${n} de ${IOS_SEARCHES.length}: ${label}`, 6000));
choc.on('press', i => fs.press(i));
choc.on('release', i => fs.release(i));
choc.on('lost', () => fs.cancelAll());
choc.on('midi', ev => { $('sMidi').textContent = `Último MIDI: ${ev.kind.toUpperCase()} ${ev.num} = ${ev.value} (canal ${ev.ch + 1})`; });
choc.on('exp', v => { $('expMeter').hidden = false; $('expMeter').querySelector('.bar span').style.width = (v / 127 * 100) + '%'; });
choc.on('learned', () => renderLearn());

async function connectChoc() {
  if (!navigator.bluetooth) { toast('Sem Bluetooth neste navegador. No iPad, abra no Bluefy.'); return; }
  try {
    const other = await choc.choose();
    if (!other) return;
    diag('Nano escolhida na lista do Chocolate');
    if (!(nano instanceof NanoBle)) attachNano(new NanoBle());
    nano.use(other);
  } catch (e) { pickFailed('Chocolate', e); }
}

// ---------- o que cada botão faz ----------
const shownBank = () => browseBank ?? Math.floor(((nanoState()?.preset || 1) - 1) / BANK);

// Funções que podem ir no "segurar" e no "segurar 2×" de cada botão. `label` é o que aparece no botão.
const ACTIONS = {
  none: { name: '—' },
  bankDown: { name: 'Banco −', label: () => 'BANCO −', run: () => browse(-1) },
  bankUp: { name: 'Banco +', label: () => 'BANCO +', run: () => browse(+1) },
  mode: { name: 'Trocar de tela', label: () => (mode === 'presets' ? 'EFEITOS' : 'PRESETS'), run: () => setMode(mode === 'presets' ? 'stomp' : 'presets') },
  tuner: { name: 'Afinador', label: () => 'AFINADOR', run: () => openTuner() },
  sceneNext: { name: 'Próxima cena', label: () => 'CENA +', run: () => stepScene(+1) },
  scenePrev: { name: 'Cena anterior', label: () => 'CENA −', run: () => stepScene(-1) },
  sceneSave: { name: 'Gravar cena nova', label: () => 'GRAVAR CENA', run: () => saveScene() },
  edit: { name: 'Edição Rápida', label: () => 'EDIÇÃO', run: () => setMode('edit') },
  list: { name: 'Lista de presets', label: () => 'LISTA', run: () => openList() },
  tap: { name: 'Tap / Tempo', label: () => 'TAP', run: () => setMode('tap') },
};
SLOT_NAMES.forEach((n, slot) => { ACTIONS['fx' + slot] = { name: `Liga/desliga ${n}`, label: () => n, run: () => toggleFx(slot) }; });
try { // o que foi escolhido nos Ajustes; qualquer coisa desconhecida volta ao padrão
  const saved = JSON.parse(localStorage.getItem(MAP_KEY) || 'null');
  for (const m of ['presets', 'stomp']) for (const k of ['hold', 'extra']) for (let i = 0; i < 4; i++) if (ACTIONS[saved?.[m]?.[k]?.[i]]) prefs.map[m][k][i] = saved[m][k][i];
} catch { /* fica o padrão */ }
// Na Edição Rápida os botões são fixos (mapa do Jota, 18/12/2026): 1 = anterior (segurar 2× volta a Presets),
// 2 = próximo, 3 = diminui, 4 = aumenta (segurar repete).
const EDIT_EXTRA = [{ label: () => 'PRESETS', run: () => setMode('presets') }];
// Na lista de presets e no Tap os botões também são fixos, sem segurar.
const mapped = (kind, i) => {
  if (mode === 'edit') return kind === 'extra' ? EDIT_EXTRA[i] || null : null;
  if (!prefs.map[mode]) return null;
  const a = ACTIONS[prefs.map[mode][kind][i]];
  return a?.run ? a : null;
};

function actionsFor(i) {
  if (!$('tuner').hidden) return { press: () => closeTuner(true) };
  const a = {};
  if (mode === 'list') { // 1 sobe, 2 desce (segurar repete), 3 cancela, 4 confirma
    if (i < 2) return { press: () => listMove(i ? +1 : -1), repeat: true };
    return { press: i === 2 ? () => setMode('presets') : listConfirm };
  }
  if (mode === 'tap') return { press: i < 3 ? tapBeat : () => setMode('presets') }; // 1, 2 e 3 batem o tempo; 4 sai
  if (mode === 'edit') {
    if (i < 2) { a.press = () => editMove(i ? +1 : -1); a.pressLabel = i ? 'PRÓXIMO' : 'ANTERIOR'; }
    else return { press: () => editStep(i === 2 ? -1 : +1), repeat: true }; // valor: age ao pisar, segurar repete
  } else if (mode === 'presets') {
    const preset = shownBank() * BANK + i + 1;
    a.press = () => loadPreset(preset);
    a.pressLabel = preset !== nanoState()?.preset ? 'PRESET' : sceneList().length ? 'CENA' : '—';
  } else { const slot = prefs.stompSlots[i]; a.press = () => toggleFx(slot); a.pressLabel = 'LIGA/DESL.'; }
  const h = mapped('hold', i), x = mapped('extra', i);
  if (h) { a.hold = h.run; a.holdLabel = h.label(); }
  if (x) { a.extra = x.run; a.extraLabel = x.label(); }
  return a;
}
fs.actions = actionsFor;
// O que a tela mostra enquanto o pé está no botão: uma barra com um estágio por função do botão (pisar, segurar
// e segurar 2×: três funções, três estágios; pedido do Jota), cada um com o nome da função em cima. O estágio
// em que o pé está fica aceso: soltar ali dispara aquela função. O último estágio acende inteiro quando a função
// dele dispara, ainda com o pé no botão. O botão também diz o que acontece ao soltar e o que acabou de acontecer.
const firedTimer = [];
fs.onVisual = (i, s) => {
  const el = document.querySelectorAll('.sw')[i];
  if (!el) return;
  const a = fs.sw[i].a || {}, arm = el.querySelector('.arm');
  const segs = el.querySelector('.stages').children, labels = el.querySelector('.stagelbl').children;
  const at = n => { // estágio n aceso; os anteriores, cheios
    [...segs].forEach((seg, k) => seg.classList.toggle('done', k < n || (k === n && n === segs.length - 1)));
    [...labels].forEach((l, k) => l.classList.toggle('cur', k === n));
  };
  if (s === 'down') {
    clearTimeout(firedTimer[i]);
    const names = [a.pressLabel || 'PISAR'];
    if (a.hold || a.extra) names.push(a.hold ? a.holdLabel : '—');
    if (a.extra) names.push(a.extraLabel);
    el.querySelector('.stages').innerHTML = names.map(() => '<i><b></b></i>').join('');
    el.querySelector('.stagelbl').innerHTML = names.map((n, k) => `<span${k ? '' : ' class="cur"'}>${n}</span>`).join('');
    el.classList.remove('armed', 'fired', 'fired2');
    el.classList.add('down');
    el.classList.toggle('nohold', names.length === 1);
    el.classList.toggle('two', !!a.extra);
  }
  if (s === 'up') el.classList.remove('down', 'armed');
  if (s === 'armed') {
    arm.innerHTML = a.hold ? `<small>SOLTE PARA</small><b>${a.holdLabel}</b><em>continue pisando: ${a.extraLabel}</em>` : `<small>CONTINUE PISANDO</small><b>${a.extraLabel}</b>`;
    el.classList.add('armed');
    at(1);
  }
  if (s === 'hold' || s === 'extra') {
    arm.innerHTML = `<small>${s === 'hold' ? 'SEGURAR' : 'SEGURAR 2×'}</small><b>${s === 'hold' ? a.holdLabel : a.extraLabel}</b>`;
    at(s === 'hold' ? 1 : 2);
    if (s === 'hold') segs[1]?.classList.add('done'); // disparou: o estágio do segurar fica cheio
    el.classList.remove('armed', 'fired'); void el.offsetWidth; el.classList.add('fired');
    el.classList.toggle('fired2', s === 'extra');
    clearTimeout(firedTimer[i]);
    firedTimer[i] = setTimeout(() => el.classList.remove('fired', 'fired2'), 800);
  }
};

function loadPreset(n) {
  if (!nanoReady()) return toast('Nano não conectada');
  stopBrowse();
  if (n !== nanoState().preset) return nano.setPreset(n);
  // No preset que já está carregado: com cenas, anda na volta padrão → cena 1 → … → padrão (pedido do Jota);
  // sem cenas, nada (carregar de novo jogaria fora o que não foi gravado).
  if (sceneList().length) stepScene(+1); else render();
}

// ---------- cenas ----------
const hasPreset = () => { const st = nanoState(); return !!(st && st.preset > 0 && st.namesLoaded); };
function sceneList() { return hasPreset() ? scenes.list(nanoState().preset, presetName(nanoState().preset)) : []; }
// Padrão do preset: os efeitos ligados como a Nano o carrega (o que está gravado nela). A página aprende isso
// quando vê o preset sem alteração; guarda junto das cenas para o caso de abrir já com o preset alterado.
function baseFx() {
  if (!hasPreset()) return null;
  const st = nanoState(), name = presetName(st.preset);
  if (st.baseFx) { scenes.setBase(st.preset, name, st.baseFx); return st.baseFx; }
  return scenes.base(st.preset, name);
}
// Em que posição da volta a Nano está: 0 = padrão do preset, 1..N = cena, -1 = nenhuma (efeitos mexidos à mão).
// A escolhida por último vale enquanto os efeitos da Nano forem os dela; senão, a primeira que bate com a Nano.
// Nunca mostra uma posição que a Nano não está tocando.
function scenePosNow() {
  const st = nanoState(), list = sceneList();
  if (!list.length || !st.fxOn || nano.fxStale) return -1;
  if (scenePreset !== st.preset) { scenePreset = st.preset; scenePos = -1; }
  const base = baseFx(), target = p => (p === 0 ? base : list[p - 1]?.on);
  if (scenePos >= 0 && sameScene(target(scenePos), st.fxOn, st.fxType)) return scenePos;
  if (sameScene(base, st.fxOn, st.fxType)) return (scenePos = 0);
  return (scenePos = matchScene(list, st.fxOn, st.fxType) + 1 || -1);
}
// Vai para o padrão do preset (0) ou para uma cena (1..N).
function goScene(pos) {
  if (!nanoReady()) return toast('Nano não conectada');
  const list = sceneList(), st = nanoState();
  if (!st.fxOn || nano.fxStale) return;
  if (pos === 0) {
    const base = baseFx();
    if (base) { scenePos = 0; nano.setFx(base); }
    else { // a página nunca viu este preset sem alteração: o padrão é o que a Nano tem gravado, então recarrega
      scenePos = -1; nano.reloadPreset();
      toast('Preset recarregado: voltou ao que está gravado na Nano');
    }
  } else if (list[pos - 1]) { scenePos = pos; nano.setFx(list[pos - 1].on); }
  else return;
  scenePreset = st.preset;
  render();
}
// A volta: padrão → cena 1 → … → última cena → padrão.
function stepScene(dir) {
  if (!nanoReady()) return toast('Nano não conectada');
  const list = sceneList();
  if (!list.length) return toast('Este preset não tem cenas. Para criar: tela Efeitos, ＋ CENA');
  const cur = scenePosNow(), n = list.length + 1;
  goScene(cur < 0 ? (dir > 0 ? 1 : 0) : (cur + dir + n) % n);
}
function saveScene() {
  if (!nanoReady() || !hasPreset() || !nanoState().fxOn || nano.fxStale) return toast('Nano não conectada');
  const st = nanoState(), list = sceneList(), name = presetName(st.preset), base = baseFx();
  if (sameScene(base, st.fxOn, st.fxType)) return toast('Os efeitos estão como no padrão do preset. Ligue ou desligue algum e grave a cena');
  const same = matchScene(list, st.fxOn, st.fxType);
  if (same >= 0) return toast(`Os efeitos já estão como na ${list[same].name}`);
  const i = scenes.add(st.preset, name, st.fxOn);
  if (i < 0) return toast(`Este preset já tem ${MAX_SCENES} cenas`);
  if (base) scenes.setBase(st.preset, name, base);
  scenePreset = st.preset; scenePos = i + 1;
  toast(`${sceneList()[i].name} gravada em P${String(st.preset).padStart(2, '0')}`);
  render();
}
function toggleFx(slot) {
  if (!nanoReady()) return toast('Nano não conectada');
  if (!nanoState().fxType?.[slot]) return toast(`${SLOT_NAMES[slot]} vazio neste preset`);
  nano.toggleFx(slot);
}
function browse(dir) {
  const cur = shownBank();
  browseBank = (cur + dir + BANKS) % BANKS;
  if (browseBank === Math.floor(((nanoState()?.preset || 1) - 1) / BANK)) browseBank = null;
  clearTimeout(browseTimer);
  if (browseBank !== null) browseTimer = setTimeout(stopBrowse, BROWSE_MS);
  render();
}
function stopBrowse() { clearTimeout(browseTimer); browseBank = null; render(); }
function setMode(m) {
  if (mode === 'tap' && m !== 'tap') nano?.closeTempo(); // a tela de tempo da Nano, se foi aberta daqui, fecha junto
  if (m === 'tap') tapper.reset();
  mode = m; stopBrowse(); fitName();
}

// ---------- lista de presets ----------
// Todos os presets em cascata, com o escolhido no meio da tela. 1 sobe, 2 desce, 3 cancela, 4 confirma (pedido do
// Jota, 18/12/2026). Nada vai para a Nano até confirmar. Não dá a volta: para no primeiro e no último.
const LIST_NEAR = 3; // quantas linhas aparecem acima e abaixo da escolhida
function openList() {
  if (!nanoReady() || !hasPreset()) return toast('Nano não conectada');
  listSel = nanoState().preset;
  setMode('list');
}
function listMove(dir) {
  const n = Math.max(1, Math.min(PRESETS, listSel + dir));
  if (n !== listSel) { listSel = n; render(); }
}
function listConfirm() {
  if (!nanoReady()) return toast('Nano não conectada');
  const n = listSel;
  setMode('presets');
  if (n !== nanoState().preset) nano.setPreset(n); // o que já está carregado fica como está (não joga fora o que não foi gravado)
}
function renderList(has) {
  if (mode !== 'list') return;
  const box = $('plist'), st = nanoState();
  if (!box.children.length) {
    box.innerHTML = Array.from({ length: PRESETS }, (_, i) => `<button class="prow" data-n="${i + 1}"><span class="pn">P${String(i + 1).padStart(2, '0')}</span><span class="pt"></span><span class="pcur">ATUAL</span></button>`).join('');
  }
  [...box.children].forEach((el, i) => {
    const n = i + 1, d = n - listSel, name = has ? presetName(n) : '';
    el.style.setProperty('--d', d); el.style.setProperty('--ad', Math.min(Math.abs(d), LIST_NEAR + 1)); el.style.setProperty('--s', Math.sign(d));
    el.classList.toggle('sel', d === 0);
    el.classList.toggle('far', Math.abs(d) > LIST_NEAR);
    el.classList.toggle('loaded', !!has && st.preset === n);
    el.classList.toggle('blank', !name);
    const t = el.querySelector('.pt'), text = name || `Preset ${n}`;
    if (t.textContent !== text) t.textContent = text;
  });
}

// ---------- Tap / Tempo ----------
// A Nano não tem mensagem de "tap" por Bluetooth: a página mede as pisadas e manda o tempo pronto (mensagem de
// tempo do NanOS 2.3, a mesma do aplicativo). O número na tela é sempre o que a Nano informou; o que foi mandado
// daqui fica apagado até ela confirmar.
const TAP_WHY = { offline: 'Nano não conectada', firmware: 'O Tap por Bluetooth precisa do NanOS 2.3 ou mais novo',
  clock: 'O tempo está vindo de um clock MIDI externo', range: 'Tempo fora da faixa (40 a 240 BPM)' };
function tapBeat() {
  if (!nanoReady()) return toast('Nano não conectada');
  const beat = $('tbeat');
  beat.classList.remove('hit'); void beat.offsetWidth; beat.classList.add('hit');
  const bpm = tapper.tap(performance.now());
  if (bpm === null) return render();
  const why = nano.setTempo(bpm);
  if (why) { tapper.reset(); toast(TAP_WHY[why], 5000); }
  render();
}
function renderTap(has) {
  if (mode !== 'tap') return;
  const st = nanoState(), bpm = has ? st.tempo : 0;
  $('tbpm').textContent = bpm ? bpmText(bpm) : '—';
  $('tapbox').classList.toggle('pending', !!st?.tempoPending);
  const beat = $('tbeat'), dur = bpm ? (60 / bpm).toFixed(3) + 's' : '';
  beat.classList.toggle('run', !!bpm);
  if (beat.style.animationDuration !== dur) beat.style.animationDuration = dur;
  $('tinfo').textContent = !has || !nanoReady() ? 'Conecte a Nano para ver e mudar o tempo'
    : !nano.tempoSupported ? TAP_WHY.firmware
    : st.extClock ? 'CLOCK MIDI EXTERNO · o tempo vem dele'
    : `${st.tempoGlobal ? 'TEMPO GLOBAL' : 'TEMPO DESTE PRESET'} · ${tapper.times.length === 1 ? 'continue pisando no tempo…' : 'pise 1, 2 ou 3 no tempo da música'}`;
}

// ---------- Edição Rápida ----------
const editItems = () => (hasPreset() ? quickList(nanoState()) : []);
// A barra escolhida; se ela sumiu (outro preset, efeito desligado), a primeira em que dá para mexer.
function editCurrent(list = editItems()) {
  let it = list.find(x => x.id === editSel && !x.off);
  if (!it) { it = list.find(x => !x.off) || null; editSel = it?.id ?? null; }
  return it;
}
// Valor de uma barra: { n: altura 0-1, text, pending: mudado daqui e ainda não confirmado }; null = ainda não lido.
function editValue(it) {
  const st = nanoState();
  if (it.kind === 'amp') return st.amp ? { n: st.amp[it.knob] / 255, text: ampPercent(st.amp[it.knob]) + '%', parts: [String(ampPercent(st.amp[it.knob])), '%'], pending: st.ampPending[it.knob] } : null;
  const v = st.params[it.slot]?.[it.index];
  return v === undefined ? null : { n: v, text: paramText(it.param, v), parts: paramParts(it.param, v), pending: !!st.paramsPending[it.slot]?.has(it.index) };
}
function editMove(dir) {
  const list = editItems().filter(x => !x.off);
  if (!list.length) return;
  const i = list.findIndex(x => x.id === editCurrent()?.id);
  editSel = list[(i + dir + list.length) % list.length].id;
  render();
}
function editStep(dir) {
  if (!nanoReady()) return toast('Nano não conectada');
  const it = editCurrent(), st = nanoState();
  if (!it) return;
  if (it.kind === 'amp') {
    if (!st.amp) return;
    const raw = ampStepped(st.amp[it.knob], dir, st.ampRead?.[it.knob] ?? -1);
    if (raw !== null) nano.setAmp(it.knob, raw);
    return;
  }
  const v = st.params[it.slot]?.[it.index];
  if (v === undefined) return toast(st.paramsFailed[it.slot] ? `Não consegui ler ${it.name} na Nano` : `Lendo ${it.name} na Nano…`);
  let n = stepped(it.param, v, dir);
  if (n === null) return; // fim do curso
  // De volta ao valor que foi lido: manda o exato, para a Nano reconhecer que o preset voltou ao que estava.
  const read = st.paramsRead[it.slot]?.[it.index];
  if (read !== undefined && shownValue(it.param, read) === shownValue(it.param, n)) n = read;
  nano.setParam(it.slot, it.index, n);
}

// ---------- afinador ----------
function openTuner() {
  if (!nanoReady()) return toast('Nano não conectada');
  nano.tuner(true);
  $('tuner').hidden = false;
  $('tnote').textContent = '—'; $('tcents').textContent = 'toque uma corda';
  $('tneedle').style.left = '50%';
}
function closeTuner(send) {
  if ($('tuner').hidden) return;
  $('tuner').hidden = true;
  if (send && nano) nano.tuner(false);
}
function tunerReading(r) {
  if ($('tuner').hidden || !r.valid) return;
  $('tnote').textContent = r.note;
  const c = Math.max(-50, Math.min(50, r.cents));
  $('tneedle').style.left = (50 + c) + '%';
  $('tcents').textContent = (c > 0 ? '+' : '') + c.toFixed(1) + ' cents';
  $('tuner').classList.toggle('in', r.centered || Math.abs(c) < 2);
}

// ---------- desenho ----------
const NANO_LABEL = { disconnected: 'DESCONECTADA', searching: 'PROCURANDO', connecting: 'CONECTANDO', syncing: 'SINCRONIZANDO', synced: 'SYNC', error: 'ERRO' };
const CHOC_LABEL = { disconnected: 'DESCONECTADO', searching: 'PROCURANDO', connected: 'CONECTADO' };
const modelName = t => (t ? FX_MODELS[t]?.[0] ?? `Modelo ${t}` : '');
const presetName = n => (nanoState()?.names[n - 1] || '').trim();
const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// Aparelhos da última vez que só voltam com um toque na lista.
const askTap = new Set(), demoAsked = new URLSearchParams(location.search).has('demo');
const tapNano = () => nano?.needsTap || (!nano?.device && !nano?.demo && askTap.has('nano.device') && !!localStorage.getItem('nano.device'));
const tapChoc = () => choc.needsTap || (!choc.device && askTap.has('choc.device') && !!localStorage.getItem('choc.device'));

function render() {
  const st = nanoState();
  const status = nano?.status || 'disconnected';

  // topo
  // Só o semáforo (pedido do Jota): verde = tudo certo, sem palavra. A palavra só aparece quando há algo a
  // saber ou a fazer (procurando, reconectar, erro, demonstração).
  const cn = $('chipNano');
  cn.className = 'chip ' + (nano?.demo && status === 'synced' ? 'demo' : status) + (status === 'synced' && !nano?.demo && !tapNano() ? ' ok' : '');
  cn.querySelector('.v').textContent = nano?.demo && status === 'synced' ? 'DEMO' : tapNano() ? 'RECONECTAR' : NANO_LABEL[status];
  const cc = $('chipChoc');
  cc.className = 'chip ' + choc.status + (choc.status === 'connected' && !tapChoc() ? ' ok' : '');
  cc.querySelector('.v').textContent = tapChoc() ? 'RECONECTAR' : CHOC_LABEL[choc.status];
  app.className = 'mode-' + mode + (browseBank !== null ? ' browsing-bank' : '');

  // boas-vindas enquanto não há Nano
  const showWelcome = !nano || status === 'disconnected';
  $('welcome').hidden = !showWelcome;
  $('hero').style.visibility = showWelcome ? 'hidden' : '';
  for (const id of ['fxrow', 'pedals', 'qbars', 'plist', 'tapbox']) $(id).style.visibility = showWelcome ? 'hidden' : '';

  // preset
  const has = !!(st && st.preset > 0 && st.namesLoaded);
  const p = st?.preset || 0;
  $('pnum').textContent = has ? 'P' + String(p).padStart(2, '0') : 'P--';
  const bankNow = has ? Math.floor((p - 1) / BANK) + 1 : 0;
  const bt = $('bankTag');
  bt.textContent = browseBank !== null ? `BANCO ${browseBank + 1} ›` : has ? `BANCO ${bankNow}` : 'BANCO --';
  bt.classList.toggle('browsing', browseBank !== null);
  $('edited').hidden = !(has && st.dirty);
  $('syncPill').hidden = !(status === 'syncing' && has);
  const nameEl = $('pname');
  const name = has ? presetName(p) || `Preset ${p}` : status === 'searching' || status === 'connecting' ? (nano.needsTap ? 'Segure EXIT + CAPTURE e toque em NANO' : nano.step === 'conectar' ? 'Segure EXIT + CAPTURE na Nano' : 'Conectando…') : status === 'syncing' ? 'Lendo a Nano…' : '—';
  nameEl.classList.toggle('note', !has);
  if (nameEl.firstChild.textContent !== name) {
    nameEl.firstChild.textContent = name;
    if (has && p !== lastPreset) { nameEl.classList.remove('flash'); void nameEl.offsetWidth; nameEl.classList.add('flash'); }
    fitName();
  }
  lastPreset = has ? p : 0;
  nameEl.classList.toggle('pending', status === 'syncing' || status === 'error');
  $('capture').textContent = has && st.capture ? st.capture : '—';
  $('cab').textContent = has && st.cab ? st.cab : '—';
  renderScenes(has);

  // efeitos
  const row = $('fxrow');
  if (!row.children.length) row.innerHTML = SLOT_NAMES.map(n => `<div class="fx"><div class="slot">${n}</div><div class="model"></div><div class="bar"></div></div>`).join('');
  [...row.children].forEach((el, i) => {
    const type = st?.fxType?.[i] || 0;
    el.querySelector('.model').textContent = has && st.fxType ? (type ? modelName(type) : 'vazio') : '—';
    el.classList.toggle('on', !!(has && type && st.fxOn?.[i]));
    el.classList.toggle('empty', !!(has && st.fxType && !type));
    const fsIdx = prefs.stompSlots.indexOf(i);
    el.classList.toggle('mapped', mode === 'stomp' && fsIdx >= 0);
    el.querySelector('.slot').dataset.fs = fsIdx >= 0 ? `${fsIdx + 1}` : '';
  });

  renderPedals(has);
  renderEdit(has);
  renderList(has);
  renderTap(has);
  renderSwitches(has);
  renderSettings();
  renderSceneSheet();
}

// Cenas do preset, embaixo do nome: toque numa cena para usá-la. Na tela Efeitos há também "＋ CENA" (grava os
// efeitos como estão agora) e "EDITAR".
function renderScenes(has) {
  const strip = $('sceneStrip');
  const list = has ? sceneList() : [], cur = has ? scenePosNow() : -1;
  const show = has && (mode === 'stomp' || (mode === 'presets' && list.length > 0));
  if (strip.hidden === show) { strip.hidden = !show; fitName(); }
  if (!show) return;
  const html = (list.length ? `<button class="scene${cur === 0 ? ' on' : ''}" data-scene="0">PADRÃO</button>` : '')
    + list.map((sc, i) => `<button class="scene${i + 1 === cur ? ' on' : ''}" data-scene="${i + 1}"><small>${i + 1}</small>${esc(sc.name)}</button>`).join('')
    + (mode === 'stomp' && list.length < MAX_SCENES ? '<button class="scene tool" data-scene="new">＋ CENA</button>' : '')
    + (list.length ? '<button class="scene tool" data-scene="edit">EDITAR</button>' : '');
  if (strip.dataset.html !== html) { strip.innerHTML = strip.dataset.html = html; }
}

// Edição Rápida: uma barra por valor, com o número no meio. A escolhida fica acesa; os botões 3 e 4 mexem nela.
function renderEdit(has) {
  const box = $('qbars');
  if (mode !== 'edit' || !nano) { nano?.watchParams([]); return; }
  const st = nanoState(), list = has ? editItems() : [], cur = editCurrent(list);
  nano.watchParams([...new Set(list.filter(x => x.kind === 'fx' && !x.off).map(x => x.slot))]);
  const key = list.map(x => x.id + x.group).join('|');
  if (box.dataset.key !== key) { // outro preset ou outros efeitos: monta de novo; senão só atualiza (a barra desliza)
    box.dataset.key = key;
    box.innerHTML = list.map((it, k) => {
      const first = k === 0 || list[k - 1].group !== it.group || list[k - 1].slot !== it.slot;
      return `<button class="qbar c-${it.cat}${first ? ' first' : ''}" data-id="${it.id}"><div class="qgroup">${first ? esc(it.group) : ''}</div><div class="qtrack"><div class="qfill"></div><div class="qval"><b></b><small></small></div></div><div class="qname">${esc(it.name)}</div></button>`;
    }).join('') || '<p class="qnone">Conecte a Nano para ver os valores do preset.</p>';
    box.style.setProperty('--qn', Math.max(7, list.length)); // com muitas barras, letras menores
  }
  list.forEach((it, k) => {
    const el = box.children[k], v = it.off ? null : editValue(it);
    el.classList.toggle('sel', it.id === cur?.id);
    el.classList.toggle('off', !!it.off);
    el.classList.toggle('pending', !!v?.pending);
    el.classList.toggle('blank', !v);
    el.querySelector('.qfill').style.height = (v ? Math.round(v.n * 1000) / 10 : 0) + '%';
    // Porcentagem numa linha só; outras unidades embaixo do número (a barra pode ser estreita).
    const pct = v?.parts[1] === '%';
    el.querySelector('.qval b').textContent = it.off ? 'OFF' : v ? v.parts[0] + (pct ? '%' : '') : it.kind === 'fx' && st.paramsFailed[it.slot] ? 'ERRO' : '…';
    el.querySelector('.qval small').textContent = v && !pct ? v.parts[1] : '';
  });
}

// Tela Efeitos: os cinco efeitos do preset como pedais (ilustrações), na ordem do sinal.
function renderPedals(has) {
  const st = nanoState(), box = $('pedals');
  if (!box.children.length) {
    box.innerHTML = SLOT_NAMES.map((n, i) => `<button class="pedal" data-slot="${i}"><div class="slot"><b></b>${n}</div><div class="art"></div><div class="model"></div></button>`).join('');
    box.addEventListener('click', e => { const el = e.target.closest('.pedal'); if (el) toggleFx(Number(el.dataset.slot)); });
  }
  [...box.children].forEach((el, i) => {
    const known = has && !!st.fxType, type = known ? st.fxType[i] || 0 : 0;
    if (el.dataset.type !== String(type)) { el.dataset.type = type; el.querySelector('.art').innerHTML = pedalSvg(type, FX_MODELS[type]?.[1]); }
    el.querySelector('.model').textContent = known ? (type ? modelName(type) : 'vazio') : '—';
    el.classList.toggle('on', !!(type && st.fxOn?.[i]));
    el.classList.toggle('empty', !type);
    const fsIdx = prefs.stompSlots.indexOf(i);
    el.querySelector('.slot b').textContent = fsIdx >= 0 ? fsIdx + 1 : '';
  });
}

function renderSwitches(has) {
  const st = nanoState();
  const box = $('switches');
  if (!box.children.length) {
    box.innerHTML = [0, 1, 2, 3].map(i => `<button class="sw" data-i="${i}"><div class="head"><span class="num">${i + 1}</span><span class="hold"></span></div><div class="label"></div><div class="sub"></div><div class="line"></div><div class="arm"></div><div class="stagelbl"></div><div class="stages"></div></button>`).join('');
    [...box.children].forEach((el, i) => {
      el.addEventListener('pointerdown', e => { e.preventDefault(); el.setPointerCapture?.(e.pointerId); fs.press(i); });
      el.addEventListener('pointerup', () => fs.release(i));
      el.addEventListener('pointercancel', () => fs.cancelAll());
      el.addEventListener('contextmenu', e => e.preventDefault());
    });
  }
  box.style.setProperty('--hold', prefs.holdMs + 'ms');
  [...box.children].forEach((el, i) => {
    let label = '—', sub = '', active = false, off = false, blank = false;
    if (mode === 'list') {
      const near = n => (n >= 1 && n <= PRESETS ? `P${String(n).padStart(2, '0')} · ${presetName(n) || 'Preset ' + n}`.toUpperCase() : 'FIM DA LISTA');
      label = ['▲ SOBE', '▼ DESCE', 'CANCELAR', 'CONFIRMAR'][i];
      sub = i === 0 ? near(listSel - 1) : i === 1 ? near(listSel + 1) : i === 2 ? 'VOLTA SEM TROCAR' : near(listSel);
      blank = (i === 0 && listSel === 1) || (i === 1 && listSel === PRESETS);
      active = i === 3;
    } else if (mode === 'tap') {
      label = i < 3 ? 'TAP' : 'SAIR'; sub = i < 3 ? 'PISE NO TEMPO' : 'PRESETS';
    } else if (mode === 'edit') {
      const list = has ? editItems().filter(x => !x.off) : [], cur = has ? editCurrent() : null;
      const at = list.findIndex(x => x.id === cur?.id), near = d => list[(at + d + list.length) % list.length];
      if (i < 2) { label = i ? 'PRÓXIMO ▸' : '◂ ANTERIOR'; sub = cur && list.length > 1 ? `${near(i ? 1 : -1).group} · ${near(i ? 1 : -1).name}`.toUpperCase() : ''; }
      else { label = cur ? `${cur.name} ${i === 2 ? '−' : '+'}` : '—'; sub = cur ? `${cur.group} · ${editValue(cur)?.text ?? '…'}`.toUpperCase() : ''; blank = !cur; }
    } else if (mode === 'presets') {
      const n = shownBank() * BANK + i + 1;
      label = has ? presetName(n) || `Preset ${n}` : '—';
      blank = has && !presetName(n);
      sub = 'P' + String(n).padStart(2, '0');
      active = has && st.preset === n;
      const count = has ? scenes.list(n, presetName(n)).length : 0, cur = active ? scenePosNow() : -1;
      if (count) sub += cur > 0 ? ` · CENA ${cur}/${count}` : cur === 0 ? ' · PADRÃO' : ` · ${count} CENA${count > 1 ? 'S' : ''}`;
    } else {
      const slot = prefs.stompSlots[i];
      const type = st?.fxType?.[slot] || 0;
      label = has ? (type ? modelName(type) : 'vazio') : '—';
      sub = SLOT_NAMES[slot] + (has && type ? (st.fxOn?.[slot] ? ' · ON' : ' · OFF') : '');
      active = !!(has && type && st.fxOn?.[slot]);
      off = has && !!type && !active;
      blank = has && !type;
    }
    el.querySelector('.label').textContent = label;
    el.querySelector('.sub').textContent = sub;
    const h = mapped('hold', i), x = mapped('extra', i);
    el.querySelector('.hold').innerHTML = (h ? `<span><small>SEGURAR</small> ${h.label()}</span>` : (mode === 'edit' && i > 1) || (mode === 'list' && i < 2) ? '<span><small>SEGURAR</small> REPETE</span>' : '')
      + (x ? `<span class="x2"><small>SEGURAR 2×</small> ${x.label()}</span>` : '');
    el.classList.toggle('active', !!active);
    el.classList.toggle('off', !!off);
    el.classList.toggle('blank', !!blank);
  });
}

// Nome do preset o maior possível sem cortar.
function fitName() {
  const el = $('pname'), span = el.firstChild;
  if (el.classList.contains('note')) { el.style.fontSize = Math.max(28, Math.min(window.innerWidth * 0.06, window.innerHeight * 0.09, 72)) + 'px'; return; }
  // Na tela Efeitos o nome do preset fica pequeno: o centro é dos pedais. Com cenas na tela, sobra menos altura.
  const tall = matchMedia('(orientation: portrait)').matches;
  const max = mode !== 'presets' ? Math.min(window.innerHeight * 0.07, 70)
    : Math.min(window.innerHeight * (tall ? 0.11 : $('sceneStrip').hidden ? 0.24 : 0.19), 260);
  let size = max;
  el.style.fontSize = size + 'px';
  const room = el.clientWidth * 0.96;
  if (span.offsetWidth > room) { size = Math.max(32, size * room / span.offsetWidth); el.style.fontSize = size + 'px'; }
}
addEventListener('resize', fitName);
document.fonts?.ready.then(fitName);

// ---------- ajustes ----------
function renderSettings() {
  const st = nanoState(), status = nano?.status || 'disconnected';
  if (!$('settings').hidden) mapHelp();
  $('sNano').textContent = nano?.demo ? 'Demonstração (dados de mentira)' : status === 'disconnected' ? 'Desconectada'
    : `${NANO_LABEL[status]}${st?.firmware ? ' · NanOS ' + st.firmware.split('+')[0] : ''}`;
  $('sChoc').textContent = CHOC_LABEL[choc.status][0] + CHOC_LABEL[choc.status].slice(1).toLowerCase();
}
function buildSettings() {
  $('about').textContent = `Versão ${VERSION} · Bluetooth para páginas: ${navigator.bluetooth ? 'sim' : 'não'} · Lembra aparelhos: ${navigator.bluetooth?.getDevices ? 'sim' : 'não'} · ${isIos() ? (/Bluefy/i.test(navigator.userAgent) ? 'Bluefy' : 'iPad/iPhone') : 'computador'}`;
  $('slotPick').innerHTML = [0, 1, 2, 3].map(i => `<label>FS${i + 1}<select data-i="${i}">${SLOT_NAMES.map((n, s) => `<option value="${s}">${n}</option>`).join('')}</select></label>`).join('');
  $('slotPick').querySelectorAll('select').forEach(sel => {
    sel.value = prefs.stompSlots[sel.dataset.i];
    sel.addEventListener('change', () => { prefs.stompSlots[sel.dataset.i] = Number(sel.value); localStorage.setItem('stompSlots', JSON.stringify(prefs.stompSlots)); render(); });
  });
  const hold = $('holdMs');
  const showHold = () => { $('holdMsV').textContent = `${prefs.holdMs} ms · 2× = ${prefs.holdMs * 2} ms`; };
  hold.value = prefs.holdMs; showHold();
  hold.addEventListener('input', () => { prefs.holdMs = fs.holdMs = Number(hold.value); showHold(); localStorage.setItem('holdMs', hold.value); render(); });
  buildMap();
}
// Ajustes: o que "segurar" e "segurar 2×" fazem em cada botão, em cada tela.
function buildMap() {
  const options = Object.entries(ACTIONS).map(([id, a]) => `<option value="${id}">${a.name}</option>`).join('');
  $('mapPick').innerHTML = [['presets', 'Tela Presets'], ['stomp', 'Tela Efeitos']].map(([m, title]) =>
    `<div class="maptable"><div class="mhead">${title}</div><div class="mhead">Segurar</div><div class="mhead">Segurar 2×</div>`
    + [0, 1, 2, 3].map(i => `<div class="mfs">${i + 1}</div>` + ['hold', 'extra'].map(k => `<select data-m="${m}" data-k="${k}" data-i="${i}">${options}</select>`).join('')).join('') + '</div>').join('');
  $('mapPick').querySelectorAll('select').forEach(sel => {
    const { m, k, i } = sel.dataset;
    sel.value = prefs.map[m][k][i];
    sel.addEventListener('change', () => { prefs.map[m][k][i] = sel.value; localStorage.setItem(MAP_KEY, JSON.stringify(prefs.map)); render(); });
  });
  mapHelp();
}
function mapHelp() {
  const line = m => [0, 1, 2, 3].map(i => {
    const h = ACTIONS[prefs.map[m].hold[i]], x = ACTIONS[prefs.map[m].extra[i]];
    return h.run || x.run ? `botão ${i + 1}: ${[h.run && 'segurar = ' + h.name, x.run && '2× = ' + x.name].filter(Boolean).join(', ')}` : '';
  }).filter(Boolean).join(' · ');
  $('mapHelp').innerHTML = `<b>Presets</b> · pisar: carrega o preset; no preset já carregado, alterna entre o padrão dele e as cenas · ${line('presets')}<br>`
    + `<b>Efeitos</b> · pisar: liga/desliga · ${line('stomp')}<br>`
    + '<b>Edição Rápida</b> · botões 1 e 2: valor anterior e próximo · botão 3: − · botão 4: + (segurar repete) · segurar 2× no botão 1: Presets<br>'
    + '<b>Lista de presets</b> · botão 1: sobe · botão 2: desce (segurar repete) · botão 3: cancela · botão 4: confirma e carrega<br>'
    + '<b>Tap / Tempo</b> · botões 1, 2 e 3: pisar no tempo da música · botão 4: sai para Presets';
}
function showSettings() { $('settings').hidden = false; renderSettings(); checkVersion(); }

// O navegador pode guardar uma versão velha por alguns minutos. Só avisa: atualizar derruba a conexão, então é sempre no toque.
async function checkVersion() {
  try {
    const text = await (await fetch('js/app.js?t=' + Date.now(), { cache: 'no-store' })).text();
    const latest = Number(text.match(/const VERSION = (\d+)/)?.[1]);
    if (!(latest > VERSION)) return;
    $('sUpdate').textContent = `Atualizar para a versão ${latest}`; $('sUpdate').classList.add('primary');
    if (!checkVersion.told) { checkVersion.told = true; toast(`Versão ${latest} disponível: Ajustes > Atualizar`, 8000); }
  } catch { /* sem internet */ }
}
function hideSettings() { $('settings').hidden = true; }

// ---------- editor de cenas ----------
function openScenes() { $('sceneSheet').hidden = false; $('sceneSheet').dataset.html = ''; renderSceneSheet(); }
function renderSceneSheet() {
  const sheet = $('sceneSheet');
  if (sheet.hidden) return;
  const has = hasPreset(), st = nanoState();
  const list = sceneList(), cur = has ? scenePosNow() : -1, base = has ? baseFx() : null;
  $('sceneTitle').textContent = has ? `Cenas · P${String(st.preset).padStart(2, '0')} ${presetName(st.preset) || ''}` : 'Cenas';
  $('sceneNew').disabled = !has || list.length >= MAX_SCENES;
  const tags = on => SLOT_NAMES.map((n, k) => `<i class="${on[k] ? 'on' : ''}${st?.fxType && !st.fxType[k] ? ' none' : ''}">${st?.fxType?.[k] ? esc(modelName(st.fxType[k])) : n}</i>`).join('');
  const html = !has ? '<p class="hint">Conecte a Nano (ou abra a demonstração) para ver as cenas do preset.</p>'
    : (list.length ? list.map((sc, i) => `<div class="srow${i + 1 === cur ? ' on' : ''}" data-i="${i}"><span class="n">${i + 1}</span><input value="${esc(sc.name)}" maxlength="24" aria-label="Nome da cena" enterkeyhint="done"><span class="tags">${tags(sc.on)}</span>`
      + `<span class="sbtns"><button class="btn" data-act="apply">Usar</button><button class="btn" data-act="update">Regravar</button>${i ? '<button class="btn ghost" data-act="up">↑</button>' : ''}<button class="btn ghost" data-act="del">Apagar</button></span></div>`).join('')
      : '<p class="hint">Este preset ainda não tem cenas.</p>')
    + `<div class="srow now${cur === 0 ? ' on' : ''}" data-i="-1"><span class="n">0</span><span class="nowl">Padrão do preset</span><span class="tags">${base ? tags(base) : 'o que está gravado na Nano'}</span><span class="sbtns"><button class="btn" data-act="base">Usar</button></span></div>`
    + `<div class="srow now"><span class="n">●</span><span class="nowl">Efeitos agora</span><span class="tags">${st.fxOn ? tags(st.fxOn) : ''}</span></div>`;
  // Não redesenha com o teclado aberto num nome: o campo perderia o que está sendo escrito.
  if (sheet.dataset.html !== html && !sheet.contains(document.activeElement?.tagName === 'INPUT' ? document.activeElement : null)) { $('sceneList').innerHTML = html; sheet.dataset.html = html; }
}

function renderLearn() {
  const on = choc.learning >= 0;
  $('learn').hidden = !on;
  if (!on) return;
  $('lstep').textContent = `Pise o botão ${choc.learning + 1}`;
  [...$('ldots').children].forEach((d, i) => { d.className = i < choc.learning ? 'done' : i === choc.learning ? 'now' : ''; });
}

const VERSION = 18; // aparece nos Ajustes: confirma qual versão está aberta
let toastTimer = null;
function toast(msg, ms = 2600) {
  const t = $('toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), ms);
}

// ---------- teclado (testes no Mac; teclado Bluetooth no iPad) ----------
const KEYS = { 1: 0, 2: 1, 3: 2, 4: 3, a: 0, s: 1, d: 2, f: 3 };
addEventListener('keydown', e => { const i = KEYS[e.key?.toLowerCase()]; if (i !== undefined && !e.repeat) fs.press(i); });
addEventListener('keyup', e => { const i = KEYS[e.key?.toLowerCase()]; if (i !== undefined) fs.release(i); });

// ---------- palco: tela sempre acesa, relógio, aviso de pareamento ----------
let wake = null;
async function keepAwake() {
  // Bluefy 3.8.1+: bluetooth.setScreenDimEnabled(false) impede o iPad de apagar a tela (página da App Store).
  try { navigator.bluetooth?.setScreenDimEnabled?.(false); } catch { /* outro navegador */ }
  try { if (navigator.wakeLock && !wake) { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => (wake = null)); } } catch { /* sem suporte */ }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) keepAwake(); });
addEventListener('pointerdown', keepAwake, { once: false, passive: true });

function tick() {
  const d = new Date();
  $('clock').textContent = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  if (nano instanceof NanoBle && (nano.status === 'searching' || nano.status === 'connecting') && Date.now() - nano.searchSince > 8000 && !tick.hinted) {
    tick.hinted = true; toast('Não achou? Segure EXIT + CAPTURE na Nano por 1 s', 5000);
  }
  if (nano?.status === 'synced') tick.hinted = false;
}
setInterval(tick, 1000); tick();

// ---------- botões ----------
$('gear').onclick = showSettings;
$('modeTag').onclick = e => { const m = e.target.closest('[data-mode]')?.dataset.mode; if (m) setMode(m); };
$('qbars').addEventListener('click', e => {
  const el = e.target.closest('.qbar'), it = el && editItems().find(x => x.id === el.dataset.id);
  if (!it) return;
  if (it.off) return toast(`${it.group} está desligado. Ligue na tela Efeitos para mexer nele`);
  editSel = it.id; render();
});
// Lista de presets no dedo: tocar numa linha escolhe; tocar na escolhida confirma.
$('plist').addEventListener('click', e => {
  const n = Number(e.target.closest('.prow')?.dataset.n);
  if (!n) return;
  if (n === listSel) listConfirm(); else { listSel = n; render(); }
});
$('tapbox').addEventListener('pointerdown', e => { e.preventDefault(); tapBeat(); });
$('sActDefault').onclick = () => { prefs.map = JSON.parse(JSON.stringify(DEFAULT_MAP)); localStorage.removeItem(MAP_KEY); buildMap(); render(); toast('Funções de segurar: de volta ao padrão'); };
$('sceneStrip').addEventListener('click', e => {
  const b = e.target.closest('[data-scene]');
  if (!b) return;
  if (b.dataset.scene === 'new') saveScene(); else if (b.dataset.scene === 'edit') openScenes(); else goScene(Number(b.dataset.scene));
});
$('closeScenes').onclick = () => { $('sceneSheet').hidden = true; };
$('sceneSheet').addEventListener('pointerdown', e => { if (e.target.id === 'sceneSheet') $('sceneSheet').hidden = true; });
$('sceneNew').onclick = saveScene;
$('sScenes').onclick = () => { hideSettings(); openScenes(); };
$('sceneList').addEventListener('click', e => {
  const b = e.target.closest('button[data-act]'), row = e.target.closest('.srow');
  if (!b || !row || !hasPreset()) return;
  const st = nanoState(), name = presetName(st.preset), i = Number(row.dataset.i), act = b.dataset.act;
  if (act === 'apply') goScene(i + 1);
  else if (act === 'base') goScene(0);
  else if (act === 'update') {
    if (!st.fxOn || nano.fxStale) return;
    scenes.update(st.preset, name, i, st.fxOn); scenePos = i + 1; toast(`${sceneList()[i].name} regravada com os efeitos de agora`);
  } else if (act === 'up') { scenes.move(st.preset, name, i, -1); scenePos = -1; }
  else if (act === 'del') {
    if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Apagar mesmo?'; return; } // dois toques
    scenes.remove(st.preset, name, i); scenePos = -1;
  }
  $('sceneSheet').dataset.html = '';
  render();
});
$('sceneList').addEventListener('change', e => {
  const row = e.target.closest('.srow');
  if (!row || e.target.tagName !== 'INPUT' || !hasPreset()) return;
  const st = nanoState();
  if (!scenes.rename(st.preset, presetName(st.preset), Number(row.dataset.i), e.target.value)) e.target.value = sceneList()[row.dataset.i]?.name || '';
  e.target.blur();
  render();
});
document.querySelectorAll('[data-open=settings]').forEach(b => (b.onclick = showSettings));
// Quando o navegador esqueceu o aparelho, o toque abre direto a lista dele.
$('chipNano').onclick = () => (tapNano() ? connectNano() : showSettings());
$('chipChoc').onclick = () => (tapChoc() ? connectChoc() : showSettings());
$('closeSettings').onclick = hideSettings;
$('settings').addEventListener('pointerdown', e => { if (e.target.id === 'settings') hideSettings(); });
$('wNano').onclick = $('sNanoConnect').onclick = connectNano;
$('wChoc').onclick = $('sChocConnect').onclick = connectChoc;
$('wDemo').onclick = $('sDemo').onclick = startDemo;
$('sNanoOff').onclick = () => { nano?.forget(); localStorage.removeItem('nano.device'); nano = null; render(); };
$('sChocOff').onclick = () => { localStorage.removeItem('choc.device'); choc.forget(); render(); toast('Chocolate desconectado da página'); };
$('sLearn').onclick = () => { if (choc.status !== 'connected') return toast('Conecte o Chocolate primeiro'); hideSettings(); choc.learn(); };
$('sMapReset').onclick = () => { choc.resetMap(); toast('Mapa padrão: CC 20 a 23'); };
$('lcancel').onclick = () => choc.cancelLearn();
$('sUpdate').onclick = () => { location.href = 'atualizar.html?t=' + Date.now(); };
// O Bluefy não deixa a página esconder as barras; quem esconde é o menu dele (docs/ios.md do projeto openhammy/openHammy).
const FULL_TIP = 'No Bluefy: toque no menu ≡, embaixo à direita, e em “Enable full screen mode” (modo tela cheia).';
$('sFull').onclick = async () => { // webkit*: nome antigo, usado por navegadores do iPad
  const el = document.documentElement, on = document.fullscreenElement || document.webkitFullscreenElement;
  const go = on ? document.exitFullscreen || document.webkitExitFullscreen : el.requestFullscreen || el.webkitRequestFullscreen;
  if (!go) return isIos() ? toast(FULL_TIP, 15000) : toast('Este navegador não deixa a página abrir em tela cheia', 6000);
  try { await go.call(on ? document : el); if (!on) hideSettings(); } catch (e) { if (isIos()) toast(FULL_TIP, 15000); else toast('Tela cheia recusada: ' + explain(e), 6000); }
  // No iPad o pedido pode ser aceito sem efeito: se nada mudou, ensina o caminho do Bluefy.
  if (isIos() && !on) setTimeout(() => { if (!document.fullscreenElement && !document.webkitFullscreenElement) toast(FULL_TIP, 15000); }, 800);
};

if (!navigator.bluetooth) { $('noBt').hidden = false; $('wNano').disabled = $('wChoc').disabled = true; $('wNano').style.opacity = $('wChoc').style.opacity = .4; }

// Ao abrir, volta sozinho para os aparelhos da última vez, se o navegador deixar (getDevices). Cada um por si:
// um que não volta não atrapalha o outro. Se o navegador não deixar, o aviso no topo vira RECONECTAR (um toque).
async function restore(key, prefixes, busy, start) {
  const id = localStorage.getItem(key);
  if (!id || demoAsked) return;
  const device = await recall(id, prefixes, { stop: () => busy() || !localStorage.getItem(key), log: m => diag(`${key.split('.')[0]} ${m}`) });
  diag(`${key.split('.')[0]} ${device ? 'achado, conectando sem lista' : busy() ? 'já escolhido na lista' : 'não achado, precisa da lista'}`);
  if (device) start(device); else if (!busy()) askTap.add(key);
  render();
}
restore('nano.device', NANO_NAMES, () => !!(nano?.device || nano?.demo), d => { const n = new NanoBle(); attachNano(n); n.use(d); });
restore('choc.device', CHOC_NAMES, () => !!choc.device, d => choc.use(d));
if (demoAsked) startDemo();

// Ao recarregar ou fechar, solta os aparelhos: sem isso o navegador do iPad pode ficar com a conexão da página velha.
addEventListener('pagehide', () => { for (const d of [nano?.device, choc.device]) try { d?.gatt?.disconnect(); } catch { /* já caiu */ } });

buildSettings();
render();
checkVersion();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
