// Nano Stage: a tela de palco. Chocolate (4 botões) -> esta página -> Nano Cortex, tudo por Bluetooth.
import { isIos, explain, recall, NANO_NAMES, CHOC_NAMES } from './ble.js';
import { NanoBle, NanoDemo } from './nano.js';
import { Chocolate, IOS_SEARCHES } from './chocolate.js';
import { Footswitches } from './footswitch.js';
import { FX_MODELS } from './fx-models.js';
import { SLOT_NAMES, PRESETS } from './protocol.js';

const $ = id => document.getElementById(id);
const app = $('app');
const BANK = 4;                       // 4 presets por banco: 16 bancos cobrem os 64 da Nano
const BANKS = PRESETS / BANK;
const BROWSE_MS = 6000;               // navegando bancos: volta ao banco atual depois disso

const prefs = {
  holdMs: Number(localStorage.getItem('holdMs')) || 600,
  stompSlots: JSON.parse(localStorage.getItem('stompSlots') || 'null') || [0, 2, 3, 4], // drive, mod, delay, reverb
};

let nano = null;
const choc = new Chocolate();
const fs = new Footswitches({ holdMs: prefs.holdMs });
let mode = 'presets';
let browseBank = null, browseTimer = null;
let lastPreset = 0;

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

function actionsFor(i) {
  if (!$('tuner').hidden) return { press: () => closeTuner(true) };
  if (mode === 'presets') {
    const preset = shownBank() * BANK + i + 1;
    const a = { press: () => loadPreset(preset) };
    if (i === 0) a.hold = () => browse(-1);
    if (i === 1) a.hold = () => browse(+1);
    if (i === 2) a.hold = () => setMode('stomp');
    if (i === 3) a.hold = () => openTuner();
    return a;
  }
  const slot = prefs.stompSlots[i];
  const a = { press: () => toggleFx(slot) };
  if (i === 2) a.hold = () => setMode('presets');
  if (i === 3) a.hold = () => openTuner();
  return a;
}
fs.actions = actionsFor;
fs.onVisual = (i, s) => {
  const el = document.querySelectorAll('.sw')[i];
  if (!el) return;
  if (s === 'down') { el.classList.add('down'); el.classList.toggle('nohold', !actionsFor(i).hold); }
  if (s === 'up') el.classList.remove('down');
  if (s === 'hold') { el.classList.remove('hold-fired'); void el.offsetWidth; el.classList.add('hold-fired'); setTimeout(() => el.classList.remove('hold-fired'), 450); }
};

function loadPreset(n) {
  if (!nanoReady()) return toast('Nano não conectada');
  stopBrowse();
  if (n === nanoState().preset) return render(); // carregar de novo jogaria fora o que não foi gravado
  nano.setPreset(n);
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
function setMode(m) { mode = m; stopBrowse(); render(); }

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

// Aparelhos da última vez que só voltam com um toque na lista.
const askTap = new Set(), demoAsked = new URLSearchParams(location.search).has('demo');
const tapNano = () => nano?.needsTap || (!nano?.device && !nano?.demo && askTap.has('nano.device') && !!localStorage.getItem('nano.device'));
const tapChoc = () => choc.needsTap || (!choc.device && askTap.has('choc.device') && !!localStorage.getItem('choc.device'));

function render() {
  const st = nanoState();
  const status = nano?.status || 'disconnected';

  // topo
  const cn = $('chipNano');
  cn.className = 'chip ' + (nano?.demo && status === 'synced' ? 'demo' : status);
  cn.querySelector('.v').textContent = nano?.demo && status === 'synced' ? 'DEMO' : tapNano() ? 'RECONECTAR' : NANO_LABEL[status];
  const cc = $('chipChoc');
  cc.className = 'chip ' + choc.status;
  cc.querySelector('.v').textContent = tapChoc() ? 'RECONECTAR' : CHOC_LABEL[choc.status];
  $('modeTag').textContent = mode === 'presets' ? 'PRESETS' : 'EFEITOS';
  app.className = 'mode-' + mode + (browseBank !== null ? ' browsing-bank' : '');

  // boas-vindas enquanto não há Nano
  const showWelcome = !nano || status === 'disconnected';
  $('welcome').hidden = !showWelcome;
  $('hero').style.visibility = showWelcome ? 'hidden' : '';
  $('fxrow').style.visibility = showWelcome ? 'hidden' : '';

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

  renderSwitches(has);
  renderSettings();
}

function renderSwitches(has) {
  const st = nanoState();
  const box = $('switches');
  if (!box.children.length) {
    box.innerHTML = [0, 1, 2, 3].map(i => `<button class="sw" data-i="${i}"><div class="head"><span class="num">${i + 1}</span><span class="hold"></span></div><div class="label"></div><div class="sub"></div><div class="line"></div><div class="progress"></div></button>`).join('');
    [...box.children].forEach((el, i) => {
      el.addEventListener('pointerdown', e => { e.preventDefault(); el.setPointerCapture?.(e.pointerId); fs.press(i); });
      el.addEventListener('pointerup', () => fs.release(i));
      el.addEventListener('pointercancel', () => fs.cancelAll());
      el.addEventListener('contextmenu', e => e.preventDefault());
    });
  }
  box.style.setProperty('--hold', prefs.holdMs + 'ms');
  const holds = mode === 'presets' ? ['BANCO −', 'BANCO +', 'EFEITOS', 'AFINADOR'] : ['', '', 'PRESETS', 'AFINADOR'];
  [...box.children].forEach((el, i) => {
    let label = '—', sub = '', active = false, off = false, blank = false;
    if (mode === 'presets') {
      const n = shownBank() * BANK + i + 1;
      label = has ? presetName(n) || `Preset ${n}` : '—';
      blank = has && !presetName(n);
      sub = 'P' + String(n).padStart(2, '0');
      active = has && st.preset === n;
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
    el.querySelector('.hold').innerHTML = holds[i] ? `<small>SEGURAR</small> ${holds[i]}` : '';
    el.classList.toggle('active', !!active);
    el.classList.toggle('off', !!off);
    el.classList.toggle('blank', !!blank);
  });
}

// Nome do preset o maior possível sem cortar.
function fitName() {
  const el = $('pname'), span = el.firstChild;
  if (el.classList.contains('note')) { el.style.fontSize = Math.max(28, Math.min(window.innerWidth * 0.06, window.innerHeight * 0.09, 72)) + 'px'; return; }
  const max = Math.min(window.innerHeight * (matchMedia('(orientation: portrait)').matches ? 0.11 : 0.24), 260);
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
  hold.value = prefs.holdMs; $('holdMsV').textContent = prefs.holdMs + ' ms';
  hold.addEventListener('input', () => { prefs.holdMs = fs.holdMs = Number(hold.value); $('holdMsV').textContent = hold.value + ' ms'; localStorage.setItem('holdMs', hold.value); render(); });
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

function renderLearn() {
  const on = choc.learning >= 0;
  $('learn').hidden = !on;
  if (!on) return;
  $('lstep').textContent = `Pise o botão ${choc.learning + 1}`;
  [...$('ldots').children].forEach((d, i) => { d.className = i < choc.learning ? 'done' : i === choc.learning ? 'now' : ''; });
}

const VERSION = 13; // aparece nos Ajustes: confirma qual versão está aberta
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
