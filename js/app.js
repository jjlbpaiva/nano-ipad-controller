// Nano Stage: a tela de palco. Chocolate (4 botões) -> esta página -> Nano Cortex, tudo por Bluetooth.
import { isIos, explain, recall, NANO_NAMES, CHOC_NAMES } from './ble.js';
import { NanoBle, NanoDemo } from './nano.js';
import { Chocolate, IOS_SEARCHES } from './chocolate.js';
import { Footswitches } from './footswitch.js';
import { FX_MODELS } from './fx-models.js';
import { SLOT_NAMES, PRESETS, TEMPO_MIN, TEMPO_MAX } from './protocol.js';
import { Scenes, MAX_SCENES, sameScene, sameFx, countFx, sceneTargets, baseComplete, countExtra, extraTargets, extraComplete, sameExtra, extraFits } from './scenes.js';
import { pedalSvg, catIcon, blockIcon } from './pedals.js';
import { quickList, effectItems, optionIndex, optionValue, paramText, paramParts, shownValue, stepped, dragged, ampPercent, ampStepped, ampDragged, modelName, sceneValueList } from './quick.js';
import { SLOT_MODELS } from './fx-params.js';
import { fxInfo, CAT_NAMES } from './fx-info.js';
import { paramInfo } from './param-info.js';
import { TapTempo } from './tap.js';
import { Setlist, openPack, layout, maxScroll, DEMO_PACK, AutoScroll } from './show.js';
import { GLIDES, glideName, glideMs, glideCode, glidePlan, glideAt } from './morph.js';

const $ = id => document.getElementById(id);
const app = $('app');
const BANK = 4;                       // 4 presets por banco: 16 bancos cobrem os 64 da Nano
const BANKS = PRESETS / BANK;
const BROWSE_MS = 6000;               // navegando bancos: volta ao banco atual depois disso

// O que "segurar" e "segurar 2×" fazem em cada botão, por tela; muda-se nos Ajustes.
// Presets e Efeitos: mapas do Jota (18/12/2026). Em Efeitos, segurar edita o efeito do botão; 2× no botão 1
// alterna PRE 1 / PRE 2 e 2× no botão 4 volta a Presets.
// Segurar 2× no botão 2 de Presets: escolha de captura e Cab/IR (pedido do Jota, 18/12/2026; estava livre).
// Botão 4 da Home (pedido do Jota, 18/12/2026, versão 44): segurar = afinador, segurar 2× = Efeitos (era o contrário).
const DEFAULT_MAP = {
  v: 3,
  presets: { hold: ['bankDown', 'bankUp', 'edit', 'tuner'], extra: ['list', 'blocks', 'tap', 'mode'] },
  stomp: { hold: ['fxEdit', 'fxEdit', 'fxEdit', 'fxEdit'], extra: ['preSwap', 'none', 'none', 'mode'] },
};
const MAP_KEY = 'fsMap3'; // o mapa escolhido nos Ajustes. Número novo: o padrão mudou e escolhas antigas deixam de valer
localStorage.removeItem('fsMap'); localStorage.removeItem('fsMap2'); localStorage.removeItem('stompSlots');
// Visuais (pedido do Jota, 18/12/2026): a mesma página com outra cara, escolhida nos Ajustes. Só o CSS muda
// (css/themes.css, pelo atributo data-theme do <html>); botões, telas e funções são os mesmos. [id, nome, cor de fundo]
const THEMES = [['ambar', 'Âmbar', '#0b0b0c'], ['rack', 'Rack', '#26282c'], ['papel', 'Papel', '#f1ecdf'], ['neon', 'Neon', '#0c0420'],
  ['terminal', 'Terminal', '#020804'], ['blocos', 'Blocos', '#101010'], ['minimo', 'Mínimo', '#000000'], ['fluxo', 'Fluxo', '#0a0d12'], ['grade', 'Grade', '#0c0c0e'], ['compacto', 'Compacto', '#19191b']];
const prefs = {
  theme: THEMES.some(t => t[0] === localStorage.getItem('theme')) ? localStorage.getItem('theme') : 'ambar',
  holdMs: Number(localStorage.getItem('holdMs')) || 600,
  preSlot: localStorage.getItem('preSlot') === '1' ? 1 : 0, // qual dos dois PRE fica no botão 1 da tela Efeitos
  expMorph: localStorage.getItem('expMorph') === '1',        // pedal de expressão: do padrão (calcanhar) à cena 1 (ponta)
  map: JSON.parse(JSON.stringify(DEFAULT_MAP)),
};

let nano = null;
const choc = new Chocolate();
const fs = new Footswitches({ holdMs: prefs.holdMs });
// 'presets' (a tela Home; chamava-se Presets até a v40, e o nome de dentro ficou) | 'stomp' (Efeitos) | 'edit' (Edição Rápida) | 'list' (lista de presets) | 'tap' | 'fxedit' (editor de
// um efeito) | 'fxpick' (escolha do modelo de um efeito) | 'blocks' (escolha de captura e Cab/IR) | 'show' (modo
// Violeta: repertório com a cifra na tela)
let mode = 'presets';
let blockSide = 0;                  // captura e Cab/IR: a lista em que os botões 1 e 2 andam (0 = captura, 1 = cab)
const blockSel = ['', ''];          // e a linha escolhida em cada lista ('place:3', 'lib', 'off')
let listSel = 1;                    // lista de presets: o preset escolhido (fica no meio da tela)
// Tela Efeitos: o botão 1 é o PRE escolhido (PRE 1 ou PRE 2); os botões 2, 3 e 4 são POST 1, 2 e 3 (pedido do Jota).
const stompSlots = () => [prefs.preSlot, 2, 3, 4];
let fxSlot = 0, fxSel = null;       // editor de efeito: a posição aberta e o item escolhido
let topKey = '';                    // barra de cima: o conteúdo da última vez em que se mediu se cabe (fitTop)
let barDrag = null;                 // dedo numa barra da Edição ou do editor (ver "toque na tela")
let pickSel = 0;                    // escolha do modelo: índice na lista de modelos que a posição aceita
const tapper = new TapTempo();
let tapBack = null; // a tela em que a página estava quando a Nano abriu a tela de tempo dela (só enquanto o Tap veio de lá)
// Edição Rápida: a última barra escolhida com o pé ou o dedo (grupo, nome e posição). Fica guardada (pedido do
// Jota): ao voltar à tela, ou em outro preset que tenha o mesmo controle, é ela que vem escolhida.
let editLast = null;
try { editLast = JSON.parse(localStorage.getItem('editLast') || 'null'); } catch { /* começa do Gain */ }
let browseBank = null, browseTimer = null;
let lastPreset = 0;
const scenes = new Scenes(localStorage);
// Até a versão 22 o padrão de um preset podia ser aprendido errado (ver loadSeen em js/nano.js) e ficava guardado
// junto das cenas. Uma vez só, os guardados são esquecidos: a página aprende de novo na próxima carga do preset.
if (localStorage.getItem('scenesBase') !== '22') { scenes.dropBases(); localStorage.setItem('scenesBase', '22'); }
// Posição escolhida por último neste preset: 0 = padrão do preset, 1..N = cenas, -1 = nenhuma. Vale enquanto os
// efeitos da Nano forem os dela.
let scenePos = -1, scenePreset = 0;
// A cena em que se está trabalhando: a última escolhida ou gravada neste preset (0 = o padrão). É nela que o botão
// SALVAR CENA grava, mesmo depois de ligar ou desligar um efeito (quando a tela já não a mostra como "em uso").
// Volta a 0 quando o preset deixa de ter alteração (recarregado, salvo na Nano, de volta ao gravado).
let sceneHome = { preset: 0, pos: 0 }, wasDirty = false;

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
  nano.on('tuner', r => { if (r) tunerReading(r); else if (!$('tuner').hidden) { closeTuner(false); render(); } });
  nano.on('tunerOpen', () => { showTuner(); render(); });       // afinador aberto no próprio pedal
  nano.on('tempoScreen', nanoTempoScreen);                      // tela de tempo aberta ou fechada no próprio pedal
  nano.on('saved', saveResult);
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
  // "?demo=novo": a Nano simulada vem com um efeito que a página não conhece, para ver como a tela se comporta.
  const d = new NanoDemo({ unknown: new URLSearchParams(location.search).get('demo') === 'novo' });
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
choc.on('exp', v => pedalMove(v));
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
  mode: { name: 'Home ↔ Efeitos', label: () => (mode === 'presets' ? 'EFEITOS' : 'HOME'), run: () => setMode(mode === 'presets' ? 'stomp' : 'presets') },
  tuner: { name: 'Afinador', label: () => 'AFINADOR', run: () => openTuner() },
  sceneNext: { name: 'Próxima cena', label: () => 'CENA +', run: () => stepScene(+1) },
  scenePrev: { name: 'Cena anterior', label: () => 'CENA −', run: () => stepScene(-1) },
  sceneSave: { name: 'Gravar cena nova', label: () => 'GRAVAR CENA', run: () => saveScene() },
  edit: { name: 'Params', label: () => 'PARAMS', run: () => setMode('edit') }, // a Edição Rápida: na tela chama-se Params (pedido do Jota, 18/12/2026)
  list: { name: 'Lista de presets', label: () => 'LISTA', run: () => openList() },
  blocks: { name: 'Captura e Cab/IR', label: () => 'CAPTURA / CAB', run: () => openBlocks() },
  tap: { name: 'Tap / Tempo', label: () => 'TAP', run: () => setMode('tap') },
  show: { name: 'Modo Violeta (cifras)', label: () => 'VIOLETA', run: () => setMode('show') },
  fxEdit: { name: 'Editar o efeito do botão', label: () => 'EDITAR', run: i => openFxEdit(stompSlots()[i]) },
  preSwap: { name: 'Alternar PRE 1 / PRE 2', label: () => SLOT_NAMES[1 - prefs.preSlot], run: () => swapPre() },
};
SLOT_NAMES.forEach((n, slot) => { ACTIONS['fx' + slot] = { name: `Liga/desliga ${n}`, label: () => n, run: () => toggleFx(slot) }; });
try { // o que foi escolhido nos Ajustes; qualquer coisa desconhecida volta ao padrão
  const saved = JSON.parse(localStorage.getItem(MAP_KEY) || 'null');
  for (const m of ['presets', 'stomp']) for (const k of ['hold', 'extra']) for (let i = 0; i < 4; i++) if (ACTIONS[saved?.[m]?.[k]?.[i]]) prefs.map[m][k][i] = saved[m][k][i];
  // Mapa guardado antes de existir a escolha de captura e cab: o 2× do botão 2 de Presets estava vazio e ganha a função nova.
  if (saved && !(saved.v >= 2) && saved.presets?.extra?.[1] === 'none') prefs.map.presets.extra[1] = 'blocks';
  // Mapa guardado com o botão 4 da Home ainda no padrão antigo (segurar = Efeitos, 2× = afinador): passa ao novo.
  if (saved && !(saved.v >= 3) && saved.presets?.hold?.[3] === 'mode' && saved.presets?.extra?.[3] === 'tuner') { prefs.map.presets.hold[3] = 'tuner'; prefs.map.presets.extra[3] = 'mode'; }
} catch { /* fica o padrão */ }
// Na Edição Rápida os botões são fixos (mapa do Jota, 18/12/2026): 1 = anterior (segurar 2× volta a Presets),
// 2 = próximo, 3 = diminui, 4 = aumenta (segurar repete). Ele pensou em passar a saída para o botão 4, mas um botão
// não consegue repetir ao segurar e ter o segurar 2×; entre as opções, escolheu deixar no botão 1 (18/12, 01:43 UTC).
const EXIT_BUTTON = 0;
const EDIT_EXTRA = { [EXIT_BUTTON]: { label: () => 'HOME', run: () => setMode('presets') } };
// O editor de efeito segue o mesmo padrão; o 2× do botão 1 volta à tela Efeitos, de onde ele foi aberto.
const FXEDIT_EXTRA = { [EXIT_BUTTON]: { label: () => 'EFEITOS', run: () => setMode('stomp') } };
// Captura e Cab/IR: 1 sobe, 2 desce, 3 troca de lista, 4 carrega; segurar 2× no 4 volta a Presets (proposta).
const BLOCKS_EXTRA = { 3: { label: () => 'HOME', run: () => setMode('presets') } };
// Na lista de presets, na escolha do modelo e no Tap os botões também são fixos, sem segurar.
// Modo Violeta (proposta, 18/12/2026; o Jota pediu um botão para a próxima música, um para as cenas e um para rolar
// a cifra): 1 = sobe (segurar: música anterior; segurar 2×: Presets), 2 = desce (segurar: pausa ou continua a
// rolagem automática; antes repetia), 3 = cena, 4 = próxima música (segurar: afinador).
const SHOW_HOLD = { 0: { label: () => 'MÚSICA ANTERIOR', run: () => showGo(-1) }, 1: { label: () => (showAuto.running ? 'PAUSAR' : 'AUTO'), run: () => showAutoToggle() },
  3: { label: () => 'AFINADOR', run: () => openTuner() } };
const SHOW_EXTRA = { 0: { label: () => 'HOME', run: () => setMode('presets') } };
const mapped = (kind, i) => {
  if (mode === 'show') return (kind === 'extra' ? SHOW_EXTRA : SHOW_HOLD)[i] || null;
  if (mode === 'edit') return kind === 'extra' ? EDIT_EXTRA[i] || null : null;
  if (mode === 'fxedit') return kind === 'extra' ? FXEDIT_EXTRA[i] || null : null;
  if (mode === 'blocks') return kind === 'extra' ? BLOCKS_EXTRA[i] || null : null;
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
  if (mode === 'tap') { // mapa do Jota: 1 = −1 BPM, 2 = +1 BPM (segurar repete), 3 = tap, 4 = sai
    if (i < 2) return { press: () => tapNudge(i ? +1 : -1), repeat: true };
    return { press: i === 2 ? tapBeat : () => setMode(tapBack || 'presets') }; // Tap aberto pela Nano: volta para onde estava
  }
  if (mode === 'fxpick') { // como a lista de presets: 1 sobe, 2 desce, 3 cancela, 4 confirma
    if (i < 2) return { press: () => pickMove(i ? +1 : -1), repeat: true };
    return { press: i === 2 ? () => setMode('fxedit') : pickConfirm };
  }
  if (mode === 'blocks') {
    if (i < 2) return { press: () => blockMove(i ? +1 : -1), repeat: true };
    if (i === 2) return { press: blockSwitch };
    a.press = blockConfirm; a.pressLabel = 'CARREGAR'; // o 2× deste botão vem abaixo: age ao soltar
  } else if (mode === 'edit' || mode === 'fxedit') {
    if (i < 2) { a.press = () => editMove(i ? +1 : -1); a.pressLabel = i ? 'PRÓXIMO' : 'ANTERIOR'; }
    else return { press: () => editStep(i === 2 ? -1 : +1), repeat: true }; // valor: age ao pisar, segurar repete
  } else if (mode === 'show') {
    if (i === 2) return { press: () => stepScene(+1) };                // cena: age ao pisar, sem espera
    if (i === 0) { a.press = () => showScroll(-1); a.pressLabel = 'SOBE'; }
    else if (i === 1) { a.press = () => showScroll(+1); a.pressLabel = 'DESCE'; }
    else { a.press = () => showGo(+1); a.pressLabel = 'PRÓXIMA'; }
  } else if (mode === 'presets') {
    const preset = shownBank() * BANK + i + 1;
    a.press = () => loadPreset(preset);
    a.pressLabel = preset !== nanoState()?.preset ? 'PRESET' : sceneList().length ? 'CENA' : '—';
  } else { const slot = stompSlots()[i]; a.press = () => toggleFx(slot); a.pressLabel = 'LIGA/DESL.'; }
  const h = mapped('hold', i), x = mapped('extra', i);
  if (h) { a.hold = () => h.run(i); a.holdLabel = h.label(); }
  if (x) { a.extra = () => x.run(i); a.extraLabel = x.label(); }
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
  if (n !== nanoState().preset) { handsOn(); return nano.setPreset(n); }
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
  if (morph && morph.preset === st.preset) return morph.to;       // em passagem: vale a cena de chegada
  if (pedal?.mid && pedal.preset === st.preset) return -1;         // pedal no meio do curso: entre o padrão e a cena
  const base = baseFx(), target = p => (p === 0 ? base : list[p - 1]?.on);
  if (scenePos >= 0 && sameScene(target(scenePos), st.fxOn, st.fxType)) return scenePos;
  // Entre as que batem nos efeitos, primeiro a que bate também na captura, no cab e nos botões da captura.
  const bx = baseExtra(), places = nano.blockPlaces(), now = { amp: st.amp, cap: places[0], cab: places[1] };
  for (let p = 0; p <= list.length; p++) if (sameScene(target(p), st.fxOn, st.fxType) && extraFits(extraTargets(list, bx, p ? list[p - 1] : null), now)) return (scenePos = p);
  if (sameScene(base, st.fxOn, st.fxType)) return (scenePos = 0);
  return (scenePos = list.findIndex(s => sameScene(s.on, st.fxOn, st.fxType)) + 1 || -1);
}
// Os valores de efeito que a cena de agora teria (ver sceneCapture em nano.js): os dos efeitos ligados que estão
// diferentes do preset gravado. O gravado vem da Nano, se ela o mostrou nesta ligação, ou do que ficou guardado.
function sceneValuesNow() {
  const st = nanoState(), name = presetName(st.preset), cap = nano.sceneCapture(), kept = scenes.baseValues(st.preset, name), fx = {}, base = {};
  for (const [slot, e] of Object.entries(cap)) {
    for (const [i, stored] of Object.entries(e.b)) ((base[slot] ??= { t: e.t, v: {} }).v[i] = stored);
    for (const [i, v] of Object.entries(e.v)) {
      const stored = e.b[i] ?? (kept[slot]?.t === e.t ? kept[slot].v[i] : undefined);
      if (stored === undefined || Math.abs(v - stored) > 1e-6) ((fx[slot] ??= { t: e.t, v: {} }).v[i] = v);
    }
  }
  return { fx, base };
}
function keepBaseValues(base) {
  const st = nanoState(), name = presetName(st.preset);
  for (const [slot, e] of Object.entries(base)) scenes.setBaseValues(st.preset, name, Number(slot), e.t, e.v);
}
// Captura, Cab/IR e botões da captura nas cenas (pedido do Jota, 18/12/2026). O gravado: o que a Nano mostrou
// nesta ligação (estado que segue a carga do preset), senão o que ficou guardado junto das cenas.
const AMP_NAMES = ['Gain', 'Level', 'Bass', 'Mid', 'Treble'];
function baseExtra() {
  if (!hasPreset()) return {};
  const st = nanoState(), name = presetName(st.preset), live = {};
  if (st.storedAmp) live.amp = Object.fromEntries(st.storedAmp.map((raw, k) => [k, raw]));
  if (Number.isInteger(st.storedBlocks?.[0])) live.cap = st.storedBlocks[0];
  if (Number.isInteger(st.storedBlocks?.[1])) live.cab = st.storedBlocks[1];
  if (Object.keys(live).length) scenes.setBaseExtra(st.preset, name, live);
  const kept = scenes.baseExtra(st.preset, name);
  return { ...kept, ...live, amp: { ...kept.amp, ...live.amp } };
}
function placeName(which, place) {
  const st = nanoState();
  if (place === -1) return st.blocks[which].library?.name || (st.blocks[which].fromLibrary ? (which ? st.cab : st.capture) : '');
  return place > 0 ? (which ? st.cabs[place - 1]?.name : st.captures[place - 1]) || '' : '';
}
const placeTag = (which, place) => (place === -1 ? 'Library' : place === 0 ? (which ? 'desligado' : 'desligada') : which ? `lugar ${place}` : `B${Math.floor((place - 1) / 5) + 1} · ${(place - 1) % 5 + 1}`);
// O que a cena de agora guardaria: os botões, a captura e o cab que estão diferentes do preset gravado (tudo o
// que se sabe, se o gravado não é conhecido).
function sceneExtraNow() {
  const st = nanoState(), base = baseExtra(), places = nano.blockPlaces(), x = { amp: {} };
  (st.amp || []).forEach((raw, k) => { if (base.amp[k] !== raw) x.amp[k] = raw; });
  ['cap', 'cab'].forEach((key, which) => {
    const place = places[which];
    if (!Number.isInteger(place) || base[key] === place) return;
    x[key] = place; x[key + 'n'] = placeName(which, place);
  });
  return x;
}
// " com 2 valores de efeito, Gain e captura": o que a cena guarda além do liga/desliga.
function sceneWith(count, extra) {
  const c = countExtra(extra), parts = [];
  if (count) parts.push(`${count} valor${count > 1 ? 'es' : ''} de efeito`);
  parts.push(...c.knobs.map(k => AMP_NAMES[k]));
  if (c.cap) parts.push('captura');
  if (c.cab) parts.push('Cab/IR');
  return parts.length ? ' com ' + (parts.length > 1 ? parts.slice(0, -1).join(', ') + ' e ' : '') + parts[parts.length - 1] : '';
}
// O que mandar à Nano para ficar numa posição da volta (0 = padrão, 1..N = cena): { on, targets, extra }, como
// applyScene (nano.js) espera. null = o padrão não é conhecido por inteiro (só recarregando o preset).
// A captura e o cab vão primeiro, depois os botões da captura, depois os efeitos.
function sceneJob(pos, quiet = false) {
  const list = sceneList(), st = nanoState();
  const values = scenes.baseValues(st.preset, presetName(st.preset)), bx = baseExtra();
  const extra = scene => {
    const t = extraTargets(list, bx, scene);
    ['cap', 'cab'].forEach((key, which) => {
      if (t[key] === -1 && !nano.canPlace(which, -1)) { delete t[key]; if (!quiet) toast(`${which ? 'O Cab/IR' : 'A captura'} da Library não está mais neste preset: ${which ? 'o cab' : 'a captura'} ficou como estava`, 5000); }
      const was = scene?.[key + 'n'], is = t[key] > 0 && scene?.[key] === t[key] ? placeName(which, t[key]) : '';
      if (was && is && was !== is && !quiet) toast(`Atenção: ${which ? 'o cab do' : 'a captura do lugar'} ${placeTag(which, t[key])} agora é "${is}" (a cena foi gravada com "${was}")`, 6000);
    });
    return { blocks: [t.cap, t.cab], amp: t.amp };
  };
  if (pos === 0) {
    const base = baseFx();
    // Só com mensagens se a página sabe o padrão inteiro: os efeitos ligados e o gravado de tudo o que as cenas mexem.
    return base && baseComplete(list, values, st.fxType) && extraComplete(list, bx) ? { on: base, targets: sceneTargets(list, values, null, st.fxType), extra: extra(null) } : null;
  }
  const sc = list[pos - 1];
  return sc ? { on: sc.on, targets: sceneTargets(list, values, sc.fx, st.fxType), extra: extra(sc) } : null;
}
// Vai para o padrão do preset (0) ou para uma cena (1..N). Se a cena tem tempo de passagem, os valores deslizam
// até lá (Morph, abaixo); senão entra de uma vez.
function goScene(pos) {
  if (!nanoReady()) return toast('Nano não conectada');
  const list = sceneList(), st = nanoState();
  if (!st.fxOn || nano.fxStale) return;
  if (pos !== 0 && !list[pos - 1]) return;
  // Em passagem: escolher de novo a cena de chegada faz chegar já; outra escolha parte de onde a passagem estava.
  const from = morph ? morph.to : scenePosNow();
  if (morph) { const same = morph.to === pos; morphStop(same); if (same) return render(); }
  pedal = null;
  sceneHome = { preset: st.preset, pos };
  const job = sceneJob(pos);
  if (job) { scenePos = pos; if (!morphStart(from, pos, job)) nano.applyScene(job.on, job.targets, job.extra); }
  else { // o padrão é o que a Nano tem gravado: recarrega o preset
    scenePos = -1; nano.reloadPreset();
    toast('Preset recarregado: voltou ao que está gravado na Nano');
  }
  scenePreset = st.preset;
  render();
}

// ---------- Morph: passagem gradual entre cenas ----------
// Proposta desta página (a "função surpresa", 18/12/2026). Cada cena pode ter um tempo para chegar e outro para
// sair (segundos ou compassos no BPM da Nano): pisou, e os valores que a cena guarda deslizam até os dela, em vez de
// pular. Com o pedal de expressão do Chocolate (Ajustes), o pé faz a passagem: calcanhar = padrão, ponta = cena 1.
// A conta e as regras estão em js/morph.js; aqui, o relógio e as mensagens. Nada novo vai para a Nano: são os
// mesmos valores das cenas, aos poucos, e a chegada é a cena aplicada como sempre (applyScene confirma tudo).
const MORPH_TICK = 50;  // de quanto em quanto tempo a passagem olha o relógio (só manda com a fila de escrita livre)
let morph = null;       // passagem em curso: { preset, to, plan, last, t0, ms, job, x, timer }
function morphStart(from, to, job) {
  const st = nanoState(), ms = glideMs(glideCode(sceneList(), from, to), st.tempo);
  if (!ms) return false;
  const cap = job.extra.blocks?.[0];
  const plan = glidePlan({ nowOn: st.fxOn, targetOn: job.on, types: st.fxType, targets: job.targets, fromOf: (slot, index) => nano.knownValue(slot, index),
    amp: st.amp, ampTargets: job.extra.amp, blocksChange: Number.isInteger(cap) && cap !== nano.blockPlaces()[0] });
  if (!plan.lanes.length) return false; // nada que deslize nesta troca: entra de uma vez
  nano.setFx(plan.first);               // liga já o que a cena liga; o que ela desliga fica para a chegada
  morph = { preset: st.preset, to, plan, last: [], t0: performance.now(), ms, job, x: 0, timer: setInterval(morphTick, MORPH_TICK) };
  renderMorph();
  return true;
}
function morphTick() {
  const m = morph, st = nanoState();
  if (!m) return;
  if (!nanoReady() || !st?.fxOn || nano.fxStale || st.preset !== m.preset) { morphStop(false); return render(); }
  m.x = Math.min(1, (performance.now() - m.t0) / m.ms);
  if (m.x >= 1) { morphStop(true); return render(); }
  if (nano.backlog <= 1) { const out = glideAt(m.plan, m.x, m.last); nano.glideStep(out.fx, out.amp); }
  renderMorph();
}
// Acaba a passagem: chegando (a cena inteira é aplicada, com o que troca de uma vez) ou parando onde está.
function morphStop(arrive) {
  const m = morph;
  if (!m) return;
  morph = null; clearInterval(m.timer);
  if (arrive && nanoReady() && nanoState()?.preset === m.preset && !nano.fxStale) nano.applyScene(m.job.on, m.job.targets, m.job.extra);
  renderMorph();
}
// Pedal de expressão: a posição do pedal é o ponto da passagem entre o padrão (calcanhar) e a cena 1 (ponta).
// Nas pontas vale a posição inteira (o padrão ou a cena, com captura e cab); no meio, só o que desliza.
const PEDAL_END = 0.03, PEDAL_MS = 60; // folga nas pontas do curso; intervalo mínimo entre dois pontos mandados
let pedal = null;       // { preset, key, plan, last, jobs, x, mid, sent, timer }
function pedalMove(v) {
  if (!prefs.expMorph) { if (!pedalMove.told && !localStorage.getItem('expHint')) { pedalMove.told = true; localStorage.setItem('expHint', '1'); toast('Pedal de expressão chegando. Nos Ajustes, em Chocolate, ele pode fazer a passagem do padrão à cena 1', 7000); } return; }
  const st = nanoState();
  if (!nanoReady() || !hasPreset() || !st.fxOn || nano.fxStale || !sceneList().length) return;
  const jobs = [sceneJob(0, true), sceneJob(1, true)];
  if (!jobs[0] || !jobs[1]) { if (pedalMove.why !== st.preset) { pedalMove.why = st.preset; toast('Pedal: a página ainda não conhece o padrão deste preset. Carregue o preset de novo, sem alterações', 6000); } return; }
  const from = new Map(jobs[0].targets.map(it => [it.slot + ':' + it.index, it.value]));
  const amp = st.amp ? st.amp.map((raw, k) => jobs[0].extra.amp[k] ?? raw) : null, caps = [jobs[0].extra.blocks[0], jobs[1].extra.blocks[0]];
  const plan = glidePlan({ nowOn: jobs[0].on, targetOn: jobs[1].on, types: st.fxType, targets: jobs[1].targets, fromOf: (slot, index) => from.get(slot + ':' + index),
    amp, ampTargets: jobs[1].extra.amp, blocksChange: Number.isInteger(caps[1]) && caps[0] !== caps[1] });
  const key = st.preset + JSON.stringify(plan);
  if (!pedal || pedal.key !== key) { clearTimeout(pedal?.timer); pedal = { preset: st.preset, key, plan, last: [], jobs, x: 0, mid: false, sent: 0, timer: null }; }
  pedal.jobs = jobs; pedal.x = v / 127;
  if (morph) morphStop(false); // o pé no pedal manda
  pedalPump();
}
function pedalPump() {
  const p = pedal, st = nanoState();
  if (!p || p.timer) return;
  if (!nanoReady() || !st?.fxOn || nano.fxStale || st.preset !== p.preset) { pedal = null; return renderMorph(); }
  const wait = p.sent + PEDAL_MS - performance.now();
  if (wait > 0 || nano.backlog > 1) { p.timer = setTimeout(() => { p.timer = null; pedalPump(); }, Math.max(wait, 30)); return; }
  p.sent = performance.now();
  const end = p.x <= PEDAL_END ? 0 : p.x >= 1 - PEDAL_END ? 1 : -1;
  if (end >= 0) { // ponta do curso: a posição inteira
    const job = p.jobs[end];
    if (p.mid || scenePosNow() !== end) nano.applyScene(job.on, job.targets, job.extra);
    p.mid = false; p.last = []; scenePos = end; scenePreset = st.preset;
  } else {
    p.mid = true;
    nano.setFx(p.plan.first); // no meio do curso ficam ligados os efeitos das duas pontas
    const out = glideAt(p.plan, p.x, p.last, true);
    nano.glideStep(out.fx, out.amp);
  }
  render();
}
// A passagem na tela: um fio que cresce no alto da tela e, ao lado do EDITADO, para onde ela vai.
function renderMorph() {
  const st = nanoState(), list = hasPreset() ? sceneList() : [];
  const mid = !!pedal?.mid && pedal.preset === st?.preset, x = morph ? morph.x : mid ? pedal.x : 0;
  const bar = $('morphBar'), pill = $('morphPill');
  bar.hidden = !morph && !mid;
  bar.firstElementChild.style.width = (x * 100).toFixed(1) + '%';
  const name = pos => (pos > 0 ? list[pos - 1]?.name || `Cena ${pos}` : 'Padrão');
  const text = morph ? `→ ${name(morph.to)} · ${Math.max(0, (1 - morph.x) * morph.ms / 1000).toFixed(1).replace('.', ',')} s`.toUpperCase()
    : mid ? `PEDAL ${Math.round(x * 100)}% → ${name(1)}`.toUpperCase() : '';
  pill.hidden = !text;
  if (pill.textContent !== text) pill.textContent = text;
}

// A volta: padrão → cena 1 → … → última cena → padrão.
function stepScene(dir) {
  if (!nanoReady()) return toast('Nano não conectada');
  const list = sceneList();
  if (!list.length) return toast('Este preset não tem cenas. Para criar: tela Efeitos, ＋ CENA');
  if (morph) { morphStop(true); return render(); } // em passagem: pisar de novo chega já à cena
  const cur = scenePosNow(), n = list.length + 1;
  goScene(cur < 0 ? (dir > 0 ? 1 : 0) : (cur + dir + n) % n);
}
function saveScene() {
  if (!nanoReady() || !hasPreset() || !nanoState().fxOn || nano.fxStale) return toast('Nano não conectada');
  handsOn(); // grava o preset como está neste instante
  const st = nanoState(), list = sceneList(), name = presetName(st.preset), base = baseFx();
  const now = sceneValuesNow(), count = countFx(now.fx), bx = baseExtra(), extra = sceneExtraNow();
  if (sameScene(base, st.fxOn, st.fxType) && !count && !countExtra(extra).any) return toast('O preset está como no padrão dele. Ligue ou desligue um efeito, mude um valor, a captura ou o cab, e grave a cena');
  const same = list.findIndex(s => sameScene(s.on, st.fxOn, st.fxType) && sameFx(s.fx, now.fx, st.fxType) && sameExtra(s, extra, bx));
  if (same >= 0) return toast(`O preset já está como na ${list[same].name}`);
  const i = scenes.add(st.preset, name, st.fxOn, '', now.fx, extra);
  if (i < 0) return toast(`Este preset já tem ${MAX_SCENES} cenas`);
  if (base) scenes.setBase(st.preset, name, base);
  keepBaseValues(now.base); baseExtra(); // o gravado fica guardado junto das cenas
  scenePreset = st.preset; scenePos = i + 1; sceneHome = { preset: st.preset, pos: i + 1 };
  toast(`${sceneList()[i].name} gravada em P${String(st.preset).padStart(2, '0')}${sceneWith(count, extra)}`);
  render();
}
// Mexer à mão no preset (efeito, valor, captura, salvar, outro preset) para a passagem onde ela está.
const handsOn = () => { morphStop(false); pedal = null; };
// Regrava a cena `i` (0..N-1) com o preset como está agora. Devolve false se ela já está gravada assim.
function updateScene(i) {
  const st = nanoState(), name = presetName(st.preset), sc = sceneList()[i];
  if (!sc || !st.fxOn || nano.fxStale) return false;
  handsOn();
  const now = sceneValuesNow(), count = countFx(now.fx), extra = sceneExtraNow();
  if (sameScene(sc.on, st.fxOn, st.fxType) && sameFx(sc.fx, now.fx, st.fxType) && sameExtra(sc, extra, baseExtra())) { toast(`A ${sc.name} já está gravada assim`); return false; }
  scenes.update(st.preset, name, i, st.fxOn, now.fx, extra); keepBaseValues(now.base); baseExtra();
  scenePos = i + 1; scenePreset = st.preset; sceneHome = { preset: st.preset, pos: i + 1 };
  toast(`${sc.name} regravada como o preset está agora${sceneWith(count, extra)}`);
  return true;
}
// Botão SALVAR CENA, ao lado de CANCELAR e SALVAR (pedido do Jota, 18/12/2026). Em qual cena ele grava: a que está
// em uso; senão, a última escolhida neste preset; no padrão (ou sem nenhuma), numa cena nova (0).
function sceneSaveTarget() {
  const st = nanoState(), list = sceneList(), cur = scenePosNow();
  if (cur > 0) return cur;
  return sceneHome.preset === st.preset && list[sceneHome.pos - 1] ? sceneHome.pos : 0;
}
function sceneSaveNow() {
  if (!nanoReady() || !hasPreset() || !nanoState().fxOn || nano.fxStale) return toast('Nano não conectada');
  const t = sceneSaveTarget();
  if (t) updateScene(t - 1); else saveScene();
  $('sceneSheet').dataset.html = '';
  render();
}
function toggleFx(slot) {
  if (!nanoReady()) return toast('Nano não conectada');
  if (!nanoState().fxType?.[slot]) return toast(`${SLOT_NAMES[slot]} vazio neste preset`);
  handsOn();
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
  tapBack = null;
  if (mode === 'tap' && m !== 'tap') nano?.closeTempo(); // a tela de tempo da Nano fecha junto
  if (m === 'tap') tapper.reset();
  if (m === 'show' && mode !== 'show') showEnter();
  // Recarregar a página no meio do show volta para o modo Violeta.
  if (m === 'show') localStorage.setItem('mode.last', 'show'); else if (mode === 'show') localStorage.removeItem('mode.last');
  mode = m; stopBrowse(); fitName();
}

// ---------- lista de presets ----------
// Todos os presets em cascata, com o escolhido no meio da tela. 1 sobe, 2 desce, 3 cancela, 4 confirma (pedido do
// Jota, 18/12/2026). Nada vai para a Nano até confirmar. A lista não tem fim (pedido dele): depois do último vem
// o primeiro, e antes do primeiro, o último.
const LIST_NEAR = 3; // quantas linhas aparecem acima e abaixo da escolhida
const PICK_NEAR = 2; // na lista de efeitos a linha escolhida é mais alta (tem a descrição): cabem menos
function openList() {
  if (!nanoReady() || !hasPreset()) return toast('Nano não conectada');
  listSel = nanoState().preset;
  setMode('list');
}
// Distância de uma linha até a escolhida, numa lista em roda de `count` linhas: a metade de cima e a de baixo.
const around = (d, count) => ((d + Math.floor(count / 2)) % count + count) % count - Math.floor(count / 2);
function listMove(dir) {
  listSel = (listSel - 1 + dir + PRESETS) % PRESETS + 1;
  render();
}
function listConfirm() {
  if (!nanoReady()) return toast('Nano não conectada');
  const n = listSel;
  setMode('presets');
  if (n !== nanoState().preset) { handsOn(); nano.setPreset(n); } // o que já está carregado fica como está (não joga fora o que não foi gravado)
}
function renderList(has) {
  if (mode !== 'list') return;
  const box = $('plist'), st = nanoState();
  if (!box.children.length) {
    box.innerHTML = Array.from({ length: PRESETS }, (_, i) => `<button class="prow" data-n="${i + 1}"><span class="pn">P${String(i + 1).padStart(2, '0')}</span><span class="pt"></span><span class="pcur">ATUAL</span></button>`).join('');
  }
  [...box.children].forEach((el, i) => {
    const n = i + 1, d = around(n - listSel, PRESETS), name = has ? presetName(n) : '';
    el.style.setProperty('--d', d); el.style.setProperty('--ad', Math.min(Math.abs(d), LIST_NEAR + 1)); el.style.setProperty('--s', Math.sign(d));
    el.classList.toggle('sel', d === 0);
    el.classList.toggle('far', Math.abs(d) > LIST_NEAR);
    el.classList.toggle('loaded', !!has && st.preset === n);
    el.classList.toggle('blank', !name);
    const t = el.querySelector('.pt'), text = name || `Preset ${n}`;
    if (t.textContent !== text) t.textContent = text;
  });
}

// ---------- captura e Cab/IR ----------
// Duas listas em cascata, lado a lado: os 25 lugares de captura (5 bancos de 5) e os 5 de cab, mais "desligar" e,
// quando o preset usa um item da Library, a volta a ele. Só o que já está carregado na Nano. Nada vai para a
// Nano até carregar (botão 4); a tela fica aberta para ouvir e escolher de novo.
const BLOCK_NAMES = ['CAPTURA', 'CAB / IR'];
function blockRows(which) {
  const st = nanoState(), b = st?.blocks?.[which];
  if (!b || !st.blocksLoaded) return [];
  const own = which ? st.cab : st.capture;
  const rows = which ? st.cabs.map((c, i) => ({ key: `place:${i + 1}`, kind: 'place', place: i + 1, tag: String(i + 1), name: c.name, mic: c.mic }))
    : st.captures.map((name, i) => ({ key: `place:${i + 1}`, kind: 'place', place: i + 1, tag: `B${Math.floor(i / 5) + 1} · ${i % 5 + 1}`, name, mic: '' }));
  // O nome que o próprio preset dá ao que usa, onde a lista não tem nome para aquele lugar.
  if (!b.outside && b.slot && !rows[b.slot - 1].name) rows[b.slot - 1].name = own;
  if (b.library) rows.push({ key: 'lib', kind: 'lib', tag: 'LIBRARY', name: b.library.name, mic: b.library.mic });
  else if (b.outside) rows.push({ key: 'other', kind: 'other', tag: '—', name: own, mic: which ? st.cabMic : '' }); // fora dos lugares, origem desconhecida
  // Desligar o que está fora dos lugares só quando dá para trazer de volta (o item da Library).
  if (!b.outside || (b.fromLibrary && b.library)) rows.push({ key: 'off', kind: 'off', tag: 'OFF', name: which ? 'Desligado' : 'Desligada', mic: '' });
  for (const r of rows) r.current = r.kind === 'place' ? !b.outside && b.slot === r.place : r.kind === 'off' ? !b.outside && b.slot === 0 : b.outside;
  return rows;
}
function openBlocks(side = 0) { // devolve false se não abriu
  if (!nanoReady() || !hasPreset()) { toast('Nano não conectada'); return false; }
  if (!nanoState().blocksLoaded) { toast('A Nano ainda não mandou as listas de captura e de cab'); return false; }
  blockSide = side === 1 ? 1 : 0;
  for (const which of [0, 1]) blockSel[which] = blockRows(which).find(r => r.current)?.key || 'place:1';
  setMode('blocks');
}
const blockAt = (rows, which) => Math.max(0, rows.findIndex(r => r.key === blockSel[which]));
function blockMove(dir) {
  const rows = blockRows(blockSide);
  if (!rows.length) return;
  blockSel[blockSide] = rows[(blockAt(rows, blockSide) + dir + rows.length) % rows.length].key;
  render();
}
function blockSwitch() { blockSide = 1 - blockSide; render(); }
function blockConfirm() {
  if (!nanoReady()) return toast('Nano não conectada');
  const rows = blockRows(blockSide), row = rows[blockAt(rows, blockSide)];
  if (!row) return;
  if (row.current) return toast(`${BLOCK_NAMES[blockSide]}: já é o que está em uso`);
  if (row.kind === 'place' && !row.name) return toast('Lugar vazio');
  handsOn();
  const ok = row.kind === 'lib' ? nano.blockLibrary(blockSide) : row.kind === 'off' ? nano.selectBlock(blockSide, 0) : row.kind === 'place' && nano.selectBlock(blockSide, row.place);
  if (!ok) toast('Não deu para trocar agora. Espere a Nano sincronizar');
}
const BLOCK_NEAR = 2; // linhas acima e abaixo da escolhida (as do cab têm duas linhas de texto: nome e microfone)
function renderBlocks(has) {
  if (mode !== 'blocks') return;
  for (const which of [0, 1]) {
    const box = $('blist' + which), rows = has ? blockRows(which) : [], sig = rows.map(r => r.key).join('|');
    if (box.dataset.sig !== sig) {
      box.dataset.sig = sig;
      box.innerHTML = rows.map(r => `<button class="prow" data-key="${r.key}"><span class="pn"></span><span class="pbody"><span class="pt"></span><span class="pmic"></span></span><span class="pcur">EM USO</span></button>`).join('');
    }
    const at = blockAt(rows, which);
    [...box.children].forEach((el, k) => {
      const r = rows[k], d = around(k - at, rows.length);
      el.style.setProperty('--d', d); el.style.setProperty('--ad', Math.min(Math.abs(d), BLOCK_NEAR + 1)); el.style.setProperty('--s', Math.sign(d));
      el.classList.toggle('sel', d === 0);
      el.classList.toggle('far', Math.abs(d) > BLOCK_NEAR);
      el.classList.toggle('loaded', r.current);
      el.classList.toggle('blank', !r.name || r.kind === 'off');
      const set = (q, text) => { const x = el.querySelector(q); if (x.textContent !== text) x.textContent = text; };
      set('.pn', r.tag); set('.pt', r.name || 'vazio'); set('.pmic', r.mic);
    });
    $('bcol' + which).classList.toggle('act', blockSide === which);
  }
}
// Captura e cab em uso, embaixo do nome do preset: o nome e, se for o caso, que está desligado.
function blockLabel(st, which) {
  const b = st.blocks?.[which], name = which ? st.cab : st.capture;
  if (b && !b.outside && b.slot === 0) return name ? `${name} · OFF` : '—';
  return name || '—';
}

// ---------- salvar e cancelar ----------
// Dois botões na tela, só enquanto o preset tem alteração por gravar (pedido do Jota, 18/12/2026): nada nos pedais
// e nenhuma tela de confirmação; trocar de preset com alterações continua jogando-as fora sem perguntar.
// SALVAR grava na Nano por cima do preset e não tem volta: por isso é segurando o dedo (como o SAVE do app do Mac,
// decisão dele em 17/12); um toque curto só avisa. CANCELAR recarrega o preset como está gravado.
const SAVE_WHY = { sync: 'Espere a Nano sincronizar e tente de novo', clean: 'Nada para salvar',
  name: 'Não dá para salvar daqui: o nome deste preset não pode ser repetido igual. Salve pela Nano' };
function saveNow() {
  if (!nanoReady()) return toast('Nano não conectada');
  if (morph) morphStop(true); // salvar no meio de uma passagem grava a cena de chegada, não um ponto do caminho
  const why = nano.savePreset();
  if (why && why !== 'busy') toast(SAVE_WHY[why], 4000);
  render();
}
function saveResult(ok) {
  const st = nanoState(), n = st.preset;
  if (ok && sceneList().length) { // o gravado mudou: os valores "de padrão" que as cenas usam passam a ser os de agora
    const name = presetName(n), kept = scenes.baseValues(n, name);
    for (const it of sceneTargets(sceneList(), kept, null, st.fxType)) {
      const v = st.storedParams[it.slot]?.[it.index];
      if (v !== undefined) scenes.setBaseValues(n, name, it.slot, st.fxType[it.slot], { [it.index]: v });
    }
    baseExtra(); // idem a captura, o cab e os botões da captura
  }
  toast(ok ? `P${String(n).padStart(2, '0')} ${presetName(n) || ''} salvo na Nano` : 'A Nano não confirmou a gravação. Confira o preset nela', ok ? 2600 : 7000);
}
function cancelEdits() {
  if (!nanoReady() || !nanoState().dirty) return;
  handsOn();
  if (nano.reloadPreset()) toast('Alterações descartadas: preset recarregado');
}
function renderSave(has) {
  const st = nanoState(), bar = $('savebar');
  // Fora das telas de escolha (lista de presets e de efeitos), onde os botões 3 e 4 já são cancelar e confirmar.
  // No modo Violeta também não: trocar de cena deixa o preset como EDITADO o show inteiro, e ali não se salva nada.
  const show = !!(has && (st.dirty || st.saving) && mode !== 'list' && mode !== 'fxpick' && mode !== 'show' && $('tuner').hidden);
  bar.hidden = !show;
  if (has && wasDirty && !st.dirty) sceneHome.pos = 0; // o preset voltou a ser o gravado: a cena em trabalho é o padrão
  wasDirty = !!(has && st.dirty);
  if (!show) return;
  bar.classList.toggle('saving', !!st.saving);
  // O botão da cena diz em qual cena grava: "＋ CENA" (uma nova, partindo do padrão) ou, com as setas em roda,
  // "CENA 1", "CENA SOLO" (regrava a cena em uso). Cancelar e salvar são só o ícone (pedido do Jota, 19/12/2026).
  const t = st.fxOn && !nano.fxStale ? sceneSaveTarget() : 0, sc = t ? sceneList()[t - 1] : null;
  const scLabel = `CENA ${sc ? sc.name.replace(/^cena\s+/i, '') : ''}`.trim().toUpperCase();
  if ($('sceneLabel').textContent !== scLabel) $('sceneLabel').textContent = scLabel;
  $('sceneBtn').classList.toggle('upd', !!sc);
  $('sceneBtn').setAttribute('aria-label', sc ? `Regravar a ${sc.name}` : 'Gravar uma cena nova');
  $('sceneBtn').classList.toggle('full', !t && sceneList().length >= MAX_SCENES);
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
  const tapped = tapper.tap(performance.now());
  if (tapped === null) return render();
  const why = nano.setTempo(Math.round(tapped)); // só números inteiros (pedido do Jota): o que vai é o que aparece
  if (why) { tapper.reset(); toast(TAP_WHY[why], 5000); }
  render();
}
// Um BPM a menos ou a mais, a partir do tempo que a Nano informou (arredondado).
function tapNudge(dir) {
  if (!nanoReady()) return toast('Nano não conectada');
  const now = nanoState().tempo;
  if (!now) return toast('A Nano ainda não informou o tempo. Use o tap');
  tapper.reset();
  const why = nano.setTempo(Math.max(TEMPO_MIN, Math.min(TEMPO_MAX, Math.round(now) + dir)));
  if (why) toast(TAP_WHY[why], 5000);
  render();
}
// A Nano abriu ou fechou a tela de tempo dela, no pedal (pedido do Jota, 18/12/2026): a página vai para o Tap e,
// quando ela fecha, volta para a tela em que estava. Um Tap aberto daqui não fecha por causa dela.
function nanoTempoScreen(on) {
  if (on && mode !== 'tap') { const back = mode; setMode('tap'); tapBack = back; }
  else if (!on && mode === 'tap' && tapBack) setMode(tapBack);
  else return;
  render();
}
function renderTap(has) {
  if (mode !== 'tap') return;
  const st = nanoState(), bpm = has ? st.tempo : 0;
  $('tbpm').textContent = bpm ? String(Math.round(bpm)) : '—';
  $('tapbox').classList.toggle('pending', !!st?.tempoPending);
  const beat = $('tbeat'), dur = bpm ? (60 / bpm).toFixed(3) + 's' : '';
  beat.classList.toggle('run', !!bpm);
  if (beat.style.animationDuration !== dur) beat.style.animationDuration = dur;
  $('tinfo').textContent = !has || !nanoReady() ? 'Conecte a Nano para ver e mudar o tempo'
    : !nano.tempoSupported ? TAP_WHY.firmware
    : st.extClock ? 'CLOCK MIDI EXTERNO · o tempo vem dele'
    : `${st.tempoGlobal ? 'TEMPO GLOBAL' : 'TEMPO DESTE PRESET'} · ${tapper.times.length === 1 ? 'continue pisando no tempo…' : 'pise o 3 no tempo da música'}`;
}

// ---------- Edição Rápida e editor de efeito ----------
// As duas telas são barras em pé com os botões no mesmo padrão: 1 e 2 escolhem a barra, 3 diminui, 4 aumenta.
// Edição Rápida: alguns valores do preset inteiro. Editor de efeito: tudo de uma posição.
const editItems = () => (!hasPreset() ? [] : mode === 'fxedit' || mode === 'fxpick' ? effectItems(nanoState(), fxSlot) : quickList(nanoState()));
// A barra escolhida. Edição Rápida: a última escolhida (mesmo grupo e nome; de preferência na mesma posição); se
// ela não existe neste preset ou o efeito está desligado, a primeira em que dá para mexer, sem esquecer a escolha.
// Editor: o item escolhido; se sumiu (outro modelo), o primeiro parâmetro, ou o próprio efeito se não há o que mexer.
function editCurrent(list = editItems()) {
  const ok = list.filter(x => !x.off);
  if (mode === 'fxedit' || mode === 'fxpick') return ok.find(x => x.id === fxSel) || ok.find(x => x.kind === 'fx' || x.kind === 'opt') || ok[0] || null;
  const same = editLast ? ok.filter(x => x.cat === editLast.cat && x.name === editLast.name) : [];
  return same.find(x => (x.slot ?? -1) === editLast.slot) || same[0] || ok[0] || null;
}
function editChoose(it) {
  if (mode === 'fxedit') { fxSel = it.id; return; }
  editLast = { cat: it.cat, name: it.name, slot: it.slot ?? -1 };
  localStorage.setItem('editLast', JSON.stringify(editLast));
}
// Valor de uma barra: { n: altura 0-1, text, parts: [número, unidade], pending: mudado daqui e ainda não
// confirmado }; null = ainda não lido.
function editValue(it) {
  const st = nanoState();
  if (it.kind === 'model') return { n: 0, text: it.group, parts: [it.group, ''] };
  if (it.kind === 'power') { const on = !!st.fxOn?.[it.slot]; return { n: on ? 1 : 0, text: on ? 'ON' : 'OFF', parts: [on ? 'ON' : 'OFF', ''] }; }
  if (it.kind === 'amp') return st.amp ? { n: st.amp[it.knob] / 255, text: ampPercent(st.amp[it.knob]) + '%', parts: [String(ampPercent(st.amp[it.knob])), '%'], pending: st.ampPending[it.knob] } : null;
  const v = st.params[it.slot]?.[it.index];
  if (v === undefined) return null;
  const pending = !!st.paramsPending[it.slot]?.has(it.index);
  if (it.kind === 'opt') { const k = optionIndex(it.param, v), text = it.param[1][k] ?? '?'; return { n: optionValue(it.param, k), text, parts: [text, ''], pending }; }
  return { n: v, text: paramText(it.param, v), parts: paramParts(it.param, v), pending };
}
function editMove(dir) {
  const list = editItems().filter(x => !x.off);
  if (!list.length) return;
  const i = list.findIndex(x => x.id === editCurrent()?.id);
  editChoose(list[(i + dir + list.length) % list.length]);
  render();
}
function editStep(dir) {
  if (mode !== 'edit' && mode !== 'fxedit') return; // pé ainda no botão depois de a tela mudar (a lista de efeitos abriu)
  if (!nanoReady()) return toast('Nano não conectada');
  const it = editCurrent(), st = nanoState();
  if (!it) return;
  handsOn();
  if (it.kind === 'model') return openPick();
  if (it.kind === 'power') { if (!!st.fxOn?.[it.slot] !== dir > 0) toggleFx(it.slot); return; }
  if (it.kind === 'amp') {
    if (!st.amp) return;
    const raw = ampStepped(st.amp[it.knob], dir, st.ampRead?.[it.knob] ?? -1);
    if (raw !== null) nano.setAmp(it.knob, raw);
    return;
  }
  const v = st.params[it.slot]?.[it.index];
  if (v === undefined) return toast(st.paramsFailed[it.slot] ? `Não consegui ler ${it.name} na Nano` : `Lendo ${it.name} na Nano…`);
  const read = st.paramsRead[it.slot]?.[it.index];
  if (it.kind === 'opt') { // lista de opções: uma opção por pisada, sem dar a volta
    const k = optionIndex(it.param, v) + dir;
    if (k < 0 || k >= it.param[1].length) return;
    // De volta à opção que foi lida: manda o valor exato lido.
    nano.setParam(it.slot, it.index, read !== undefined && optionIndex(it.param, read) === k ? read : optionValue(it.param, k));
    return;
  }
  let n = stepped(it.param, v, dir);
  if (n === null) return; // fim do curso
  // De volta ao valor que foi lido: manda o exato, para a Nano reconhecer que o preset voltou ao que estava.
  if (read !== undefined && shownValue(it.param, read) === shownValue(it.param, n)) n = read;
  nano.setParam(it.slot, it.index, n);
}

// ---------- tela Efeitos: PRE 1 / PRE 2 e editor de efeito ----------
function swapPre() {
  prefs.preSlot = 1 - prefs.preSlot;
  localStorage.setItem('preSlot', String(prefs.preSlot));
  render();
}
// Segurar um botão na tela Efeitos abre o editor do efeito dele: trocar o efeito e mexer em todos os parâmetros.
function openFxEdit(slot) {
  if (!nanoReady() || !hasPreset()) return toast('Nano não conectada');
  if (!nanoState().fxType || nano.fxStale) return toast('Lendo o preset na Nano…');
  fxSlot = slot; fxSel = null;
  setMode('fxedit');
}
// Escolha do modelo: os que a posição aceita (tabela da referência), em cascata como a lista de presets, com a
// descrição e o aparelho de verdade em destaque. Nada vai para a Nano até confirmar.
function openPick() {
  const at = SLOT_MODELS[fxSlot].indexOf(nanoState().fxType?.[fxSlot] || 0);
  pickSel = at < 0 ? 0 : at;
  setMode('fxpick');
}
function pickMove(dir) { // em roda, como a lista de presets
  const count = SLOT_MODELS[fxSlot].length;
  pickSel = (pickSel + dir + count) % count;
  render();
}
function pickConfirm() {
  if (!nanoReady()) return toast('Nano não conectada');
  const type = SLOT_MODELS[fxSlot][pickSel];
  setMode('fxedit');
  if (type === nanoState().fxType?.[fxSlot]) return; // o mesmo: nada a trocar
  handsOn();
  if (nano.setFxModel(fxSlot, type)) fxSel = null; // os parâmetros são outros: volta ao primeiro
  else toast('A Nano não está pronta para trocar o efeito');
  render();
}
function renderPick(has) {
  if (mode !== 'fxpick') return;
  const box = $('mlist'), st = nanoState(), models = SLOT_MODELS[fxSlot];
  if (box.dataset.slot !== String(fxSlot)) {
    box.dataset.slot = fxSlot;
    box.innerHTML = models.map((type, k) => {
      const [name, cat] = FX_MODELS[type], info = fxInfo(name);
      return `<button class="prow c-${cat}" data-k="${k}"><span class="pn">${CAT_NAMES[cat] || ''}</span><span class="pbody"><span class="pt">${esc(name)}</span>`
        + `<span class="pdesc">${esc(info.text)}${info.based ? ` Baseado no <b>${esc(info.based)}</b>.` : ''}</span></span><span class="pcur">ATUAL</span></button>`;
    }).join('');
  }
  [...box.children].forEach((el, k) => {
    const d = around(k - pickSel, models.length);
    el.style.setProperty('--d', d); el.style.setProperty('--ad', Math.min(Math.abs(d), PICK_NEAR + 1)); el.style.setProperty('--s', Math.sign(d));
    el.classList.toggle('sel', d === 0);
    el.classList.toggle('far', Math.abs(d) > PICK_NEAR);
    el.classList.toggle('loaded', !!has && st.fxType?.[fxSlot] === models[k]);
  });
}
// O que faz o parâmetro em que o editor está parado (pedido do Jota, 19/12/2026). Texto de js/param-info.js, escrito
// aqui (a Neural não publica); "a conferir" marca o que é palpite pelo nome do controle. Parado no próprio efeito ou
// no liga/desliga, fica a descrição do efeito.
function paramHelp(type) {
  const cur = mode === 'fxedit' ? editCurrent() : null;
  if (!cur || (cur.kind !== 'fx' && cur.kind !== 'opt')) return '';
  const { text, sure } = paramInfo(type, cur.name);
  return text ? `<b>${esc(cur.name)}</b> · ${esc(text)}${sure ? '' : ' <i>(a conferir)</i>'}` : '';
}
// Cabeçalho do editor: a posição, o efeito e o que ele é.
function renderFxHead(has) {
  if (mode !== 'fxedit' && mode !== 'fxpick') return;
  const st = nanoState(), type = has ? st.fxType?.[fxSlot] || 0 : 0, name = type ? modelName(type) : 'vazio', info = fxInfo(name);
  $('fxhSlot').textContent = `${SLOT_NAMES[fxSlot]}${has ? ` · P${String(st.preset).padStart(2, '0')} ${presetName(st.preset)}` : ''}`;
  $('fxhEdited').hidden = !(has && st.dirty);
  $('fxhName').textContent = mode === 'fxpick' ? `Trocar ${name}` : name;
  const html = mode === 'fxpick' ? (type && !FX_MODELS[type] ? 'O efeito atual não está nesta lista: depois de trocar, só dá para voltar a ele com CANCELAR (antes de salvar) ou pela Nano.' : 'Escolha o efeito desta posição. O botão 4 confirma e o 3 cancela.')
    : !type ? 'Posição vazia. Escolha um efeito com os botões 3 ou 4.'
    : !FX_MODELS[type] ? 'Efeito que esta versão da página ainda não conhece (deve ter chegado numa atualização da Nano). Dá para ligar, desligar e trocar por outro; os parâmetros dele não aparecem aqui.'
    : paramHelp(type) || `${esc(info.text)}${info.based ? ` Baseado no <b>${esc(info.based)}</b>.` : ''}`;
  if ($('fxhInfo').dataset.html !== html) $('fxhInfo').innerHTML = $('fxhInfo').dataset.html = html;
}

// ---------- modo Violeta: repertório com a cifra na tela ----------
// Pedido do Jota (18/12/2026) para a banda dele: um preset por música, então um botão passa para a próxima música
// e a página troca o preset e a cifra juntos; um botão troca de cena e um rola a cifra. A lógica que não depende
// da tela (ler a cifra, casar música e preset, ordem, pacote cifrado) está em show.js.
// A cifra aparece mesmo sem a Nano: se o Bluetooth cair no meio do show, a letra continua na tela.
const PACK_URL = 'cifras/violeta.bin';
const setlist = new Setlist(localStorage);
let pack = null;                    // as cifras abertas: { songs: [{ id, title, cols, lines, blocks }] }
// 'none' ainda não tentou · 'loading' · 'nokey' sem chave neste navegador · 'badkey' a chave não abre o pacote ·
// 'missing' não deu para baixar (sem internet e sem cópia guardada) · 'ready'
let packState = 'none', packNote = '';
let showId = '';                    // a música na tela
let showTop = 0, showMax = 0;       // rolagem da cifra, em pontos da tela (sempre em linhas inteiras)
let showLay = null;                 // como a música coube na tela (colunas, letra, altura da linha)
let showAuto = new AutoScroll(), showAutoId = '', showRaf = 0, showOwed = 0, showDragging = false; // rolagem automática (abaixo)
let showSeen = 0, showSent = 0;     // o último preset visto na Nano e o último pedido daqui
let showFont = Number(localStorage.getItem('show.font')) || 22;
const fromB64 = t => Uint8Array.from(atob(t), c => c.charCodeAt(0));
const toB64 = bytes => { let t = ''; for (let i = 0; i < bytes.length; i += 0x8000) t += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(t); };

// O link que o Jota recebe termina em "#chave=…": a chave fica guardada neste navegador e sai do endereço.
function showKeyFromLink() {
  const m = /[#&]chave=([\w-]{43})(?:&|$)/.exec(location.hash);
  if (!m) return false;
  localStorage.setItem('show.key', m[1]);
  history.replaceState(null, '', location.pathname + location.search);
  packState = 'none';
  toast('Chave das cifras guardada neste navegador', 5000);
  return true;
}
addEventListener('hashchange', () => { if (showKeyFromLink()) setMode('show'); });

// Baixa o pacote e abre com a chave. Sem internet, usa a cópia guardada da última vez (ainda cifrada).
async function loadPack() {
  const key = localStorage.getItem('show.key');
  if (!key) { packState = 'nokey'; return render(); }
  packState = 'loading'; render();
  let bytes = null, fresh = false;
  try {
    const r = await fetch(PACK_URL, { cache: 'no-cache' });
    if (r.ok) { bytes = new Uint8Array(await r.arrayBuffer()); fresh = true; } else packNote = `o servidor respondeu ${r.status}`;
  } catch (e) { packNote = explain(e); }
  if (!bytes) { try { const kept = localStorage.getItem('show.pack'); if (kept) bytes = fromB64(kept); } catch { /* sem cópia */ } }
  if (!bytes) { packState = 'missing'; return render(); }
  try {
    pack = await openPack(bytes, key);
    packState = 'ready';
    if (fresh) { try { localStorage.setItem('show.pack', toB64(bytes)); } catch { /* sem espaço: fica sem a cópia */ } }
    diag(`cifras: ${pack.songs.length} músicas${fresh ? '' : ' (cópia guardada)'}`);
  } catch (e) { pack = null; packState = 'badkey'; packNote = explain(e); diag('cifras: ' + packNote); }
  showEnter();
  render();
}
// As cifras em uso: as da banda; na demonstração sem chave, músicas de mentira marcadas DEMO.
const showPack = () => pack || (nano?.demo && packState !== 'loading' ? DEMO_PACK : null);
const showSongs = () => { const p = showPack(); return p ? setlist.list(p.songs) : []; };
const showSong = (songs = showSongs()) => songs.find(s => s.id === showId) || songs.find(s => s.id === setlist.at) || songs[0] || null;
const showLink = song => (song ? setlist.presetOf(song, hasPreset() ? nanoState().names : null) : 0);

// Ao entrar no modo: se o preset da Nano é o de uma música do repertório, é ela; senão, a música em que parou.
// Entrar não manda nada para a Nano.
function showEnter() {
  const songs = showSongs(), st = nanoState();
  const cur = showSong(songs), own = hasPreset() ? songs.find(s => showLink(s) === st.preset) : null;
  const song = own && showLink(cur) !== st.preset ? own : cur;
  if (song && song.id !== showId) { showId = song.id; showTop = 0; }
  showSeen = hasPreset() ? st.preset : 0; showSent = 0;
}
function showOpen(song, send) {
  if (song.id !== showId) showTop = 0;
  showId = song.id; setlist.setAt(song.id);
  if (send) showLoad(song);
  render();
}
// Carrega na Nano o preset da música (se ela tem um e não é o que já está lá).
function showLoad(song) {
  if (!nanoReady() || !hasPreset()) return;
  const link = showLink(song);
  if (!link || link === nanoState().preset) return;
  handsOn();
  showSent = link;
  nano.setPreset(link);
}
function showGo(dir) {
  const songs = showSongs();
  if (!songs.length) return toast('Sem cifras: toque em REPERTÓRIO');
  const j = songs.indexOf(showSong(songs)) + dir;
  if (j < 0) return toast('É a primeira música do repertório');
  if (j >= songs.length) return toast('É a última música do repertório');
  showOpen(songs[j], true);
}
// Rolagem automática (pedido do Jota, 18/12/2026: aprender o ritmo das pisadas de descer e continuar sozinha; a
// pisada para cima ou para baixo corrige). As regras estão em js/show.js (AutoScroll). O ritmo aprendido fica
// guardado por música, em linhas por segundo: na próxima vez, a primeira pisada de DESCE já liga a rolagem.
const autoSpeeds = (() => { try { const d = JSON.parse(localStorage.getItem('show.auto') || '{}'); return d && typeof d === 'object' ? d : {}; } catch { return {}; } })();
function showAutoKeep() {
  if (!showAutoId || !(showAuto.speed > 0) || autoSpeeds[showAutoId] === showAuto.speed) return;
  autoSpeeds[showAutoId] = showAuto.speed;
  try { localStorage.setItem('show.auto', JSON.stringify(autoSpeeds)); } catch { /* sem espaço: vale só nesta vez */ }
}
function showScroll(dir) {
  if (!showLay) return;
  const was = showAuto.running, lines = showAuto.step(dir, performance.now(), showLay.step / showLay.lineH);
  if (showAuto.running && was) showOwed += lines * showLay.lineH; // rolando: a correção desliza, sem tranco
  else showTop = Math.max(0, Math.min(showMax, Math.round((showTop + lines * showLay.lineH) / showLay.lineH) * showLay.lineH));
  // (sem aviso por cima da cifra quando a rolagem liga: o botão AUTO e o botão 2 acendem)
  showAutoKeep(); showPlace(); showAutoRun(); renderShowAuto();
  if (was !== showAuto.running) render();
}
function showAutoToggle() {
  if (!showLay) return;
  const r = showAuto.toggle(performance.now());
  if (r === 'unknown') return toast('Pise ▼ DESCE três vezes, no ritmo da música: na terceira a cifra continua rolando sozinha', 4200);
  if (r === 'running' && showTop >= showMax) { showAuto.stop(); return toast('A cifra já está no fim'); }
  showOwed = 0;
  if (r === 'paused') { showTop = Math.min(showMax, Math.round(showTop / showLay.lineH) * showLay.lineH); showPlace(); }
  showAutoRun(); renderShowAuto(); render();
}
// Anda a cifra a cada quadro enquanto a rolagem está ligada. Para sozinha no fim da música e ao sair do modo.
function showAutoRun() {
  $('shViews').classList.toggle('auto', showAuto.running);
  if (showRaf || !showAuto.running) return;
  let last = performance.now();
  const frame = now => {
    showRaf = 0;
    if (mode !== 'show' || !showLay) showAuto.stop();
    if (!showAuto.running) { $('shViews').classList.remove('auto'); showOwed = 0; renderShowAuto(); if (mode === 'show') render(); return; }
    const dt = Math.min(250, now - last); last = now; // aba parada ou tela travada: não dá um salto na volta
    if (!showDragging) {
      const slide = showOwed * Math.min(1, dt / 140); // a correção da pisada entra em uns décimos de segundo
      showOwed -= slide;
      showTop = Math.max(0, Math.min(showMax, showTop + showAuto.advance(dt) * showLay.lineH + slide));
      if (showTop >= showMax) { showAuto.stop(); showAutoKeep(); }
      showPlace();
    }
    showRaf = requestAnimationFrame(frame);
  };
  showRaf = requestAnimationFrame(frame);
}
// O botão AUTO na linha da música: o que a rolagem está fazendo e, aprendendo, quantas pisadas já valem.
function renderShowAuto() {
  const b = $('shAuto');
  if (!b) return;
  const n = showAuto.learned(performance.now()), page = showLay ? showLay.step / showLay.lineH : 0;
  const state = showAuto.running ? 'run' : showAuto.armed ? 'armed' : showAuto.speed ? 'paused' : n ? 'learn' : 'idle';
  const secs = showAuto.speed && page ? Math.round(page / showAuto.speed) : 0;
  const html = state === 'run' ? `<b>AUTO ▶</b><small>${secs} s por tela</small>` : state === 'paused' ? `<b>AUTO ‖</b><small>${showLay && showTop >= showMax ? 'fim da música' : 'pausada'}</small>`
    : state === 'armed' ? `<b>AUTO</b><small>pise ▼ · ${secs} s por tela</small>` : `<b>AUTO</b><small>${n ? `ritmo ${n}/3` : 'pise ▼ 3×'}</small>`;
  b.hidden = !showLay || (showMax <= 0 && !showAuto.running); // música que cabe inteira na tela: nada a rolar
  b.className = 'shauto ' + state;
  if (b.dataset.html !== html) b.innerHTML = b.dataset.html = html;
}
// Põe as colunas no lugar: a segunda mostra a continuação da primeira.
function showPlace() {
  const views = $('shViews').children;
  for (let k = 0; k < views.length; k++) views[k].firstChild.style.transform = `translateY(${-(showTop + k * showLay.viewH)}px)`;
  const prog = $('shProg'), total = showMax + showLay.views * showLay.viewH;
  prog.hidden = showMax <= 0;
  prog.firstChild.style.top = (showTop / total * 100) + '%';
  prog.firstChild.style.height = (showLay.views * showLay.viewH / total * 100) + '%';
  $('show').classList.toggle('atend', showMax > 0 && showTop >= showMax);
}
let monoRatio = 0; // largura de uma letra da fonte da cifra, em relação ao tamanho
function showRatio() {
  if (monoRatio) return monoRatio;
  const probe = document.createElement('span');
  probe.className = 'shprobe'; probe.textContent = 'M'.repeat(40);
  $('shBody').appendChild(probe);
  const w = probe.getBoundingClientRect().width / 40 / 100;
  probe.remove();
  if (w > 0.3 && w < 0.9 && document.fonts?.status !== 'loading') monoRatio = w;
  return w > 0.3 && w < 0.9 ? w : 0.602;
}
const SHOW_MSG = {
  loading: 'Abrindo as cifras…',
  nokey: 'As cifras estão protegidas por chave. Abra neste navegador o link com a chave, ou cole a chave no Repertório.',
  badkey: 'A chave guardada neste navegador não abre as cifras. Confira a chave no Repertório.',
  missing: 'Não consegui baixar as cifras (sem internet?). Elas ficam guardadas depois da primeira vez que abrem.',
  empty: 'Nenhuma música no repertório. Marque as músicas do show no Repertório.',
};
function renderShow(has) {
  if (mode !== 'show') return;
  if (packState === 'none') { loadPack(); return; }
  const st = nanoState(), songs = showSongs();
  // A Nano mudou de preset sem ser por aqui (no pedal, por exemplo): a cifra acompanha, se o preset é de uma música.
  if (has && st.preset !== showSeen) {
    showSeen = st.preset;
    if (st.preset !== showSent) {
      showSent = 0;
      const own = songs.find(s => showLink(s) === st.preset);
      if (own && showLink(showSong(songs)) !== st.preset) { showId = own.id; showTop = 0; setlist.setAt(own.id); }
    }
  }
  const song = showSong(songs), at = songs.indexOf(song), link = showLink(song);
  $('shPos').textContent = song ? `${at + 1}/${songs.length}` : '–/–';
  const title = song ? song.title : 'Violeta';
  if ($('shTitle').textContent !== title) $('shTitle').textContent = title;
  $('show').classList.toggle('demo', !!showPack()?.demo);
  $('shNext').textContent = songs[at + 1] ? `A SEGUIR · ${songs[at + 1].title}` : song ? 'ÚLTIMA DO REPERTÓRIO' : '';

  // O preset da música: nada a dizer quando é o que a Nano está tocando.
  const pill = $('shPreset'), pn = n => 'P' + String(n).padStart(2, '0');
  let ptext = '', pcls = '';
  if (song && has && nanoReady()) {
    if (!link) { ptext = 'SEM PRESET'; pcls = 'none'; }
    else if (st.preset !== link) { ptext = `NANO NO ${pn(st.preset)} · TOQUE PARA O ${pn(link)}`; pcls = 'warn'; }
    else if (nano.status === 'syncing') { ptext = `${pn(link)} …`; pcls = 'sync'; }
    else if (nano.status === 'error') { ptext = `${pn(link)} SEM RESPOSTA`; pcls = 'warn'; }
  }
  pill.hidden = !ptext; pill.className = 'pill shpreset ' + pcls;
  if (pill.textContent !== ptext) pill.textContent = ptext;

  // Cenas do preset da música, quando é ele que está na Nano.
  const list = has && link && st.preset === link ? sceneList() : [], cur = list.length ? scenePosNow() : -1;
  const go = morph ? ' go' : '';
  const chips = (list.length ? `<button class="scene${cur === 0 ? ' on' + go : ''}" data-scene="0">PADRÃO</button>` : '')
    + list.map((sc, i) => `<button class="scene${i + 1 === cur ? ' on' + go : ''}" data-scene="${i + 1}"><small>${i + 1}</small>${esc(sc.name)}</button>`).join('');
  if ($('shScenes').dataset.html !== chips) $('shScenes').innerHTML = $('shScenes').dataset.html = chips;

  // A cifra. Só monta de novo quando muda a música, a letra ou o tamanho da tela.
  const body = $('shBody'), box = $('shViews'), msg = $('shMsg');
  const why = !showPack() ? (SHOW_MSG[packState] ? packState : 'loading') : !song ? 'empty' : '';
  msg.hidden = !why; box.hidden = !!why;
  if (why) {
    $('shMsgText').textContent = SHOW_MSG[why];
    $('shMsgBtn').hidden = why === 'loading';
    $('shMsgBtn').textContent = why === 'missing' ? 'Tentar de novo' : 'Repertório';
    $('shProg').hidden = true; box.dataset.key = ''; showLay = null;
    return;
  }
  const style = getComputedStyle(body);
  const width = body.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight), height = body.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
  if (showAutoId !== song.id) { showAutoId = song.id; showAuto = new AutoScroll(autoSpeeds[song.id]); showOwed = 0; } // cada música com o seu ritmo
  const key = `${song.id}|${showFont}|${width}|${height}|${showRatio()}`;
  if (box.dataset.key !== key) {
    box.dataset.key = key;
    const html = song.blocks.map(b => `<div class="cblock${b.intro ? ' intro' : ''}">${b.html}</div>`).join('') + '<div class="cend">■ FIM</div>';
    // Duas colunas só quando a música cabe inteira nelas, sem rolar (pedido do Jota, 18/12/2026: com duas colunas
    // rolando juntas ele se perdia). Passou disso, uma coluna só, que rola como um texto corrido.
    for (const one of [false, true]) {
      showLay = layout({ width, height, cols: song.cols, font: showFont, ratio: showRatio(), one });
      box.style.setProperty('--fs', showLay.size + 'px'); box.style.setProperty('--lh', showLay.lineH + 'px'); box.style.setProperty('--vh', showLay.viewH + 'px');
      box.innerHTML = Array.from({ length: showLay.views }, () => `<div class="shview"><div class="shinner">${html}</div></div>`).join('');
      box.classList.toggle('two', showLay.views === 2);
      showMax = maxScroll(box.firstChild.firstChild.offsetHeight, showLay);
      if (showLay.views === 1 || showMax <= 0) break;
    }
    if (!showAuto.running) showTop = Math.round(showTop / showLay.lineH) * showLay.lineH;
    showTop = Math.max(0, Math.min(showMax, showTop));
  }
  showPlace(); renderShowAuto(); showAutoRun();
}

// Repertório: quais músicas entram, em que ordem, e o preset de cada uma (pelo nome, ou escolhido à mão).
function openSet() { $('setSheet').hidden = false; $('setSheet').dataset.html = ''; renderSetSheet(); }
function renderSetSheet() {
  const sheet = $('setSheet');
  if (sheet.hidden) return;
  const p = showPack(), has = hasPreset(), st = nanoState();
  $('keyBox').hidden = !!pack;
  $('setInfo').textContent = !p ? SHOW_MSG[packState] || 'Abrindo as cifras…'
    : `${p.demo ? 'DEMO: músicas de mentira. ' : `${p.songs.length} cifras${p.made ? ' (pacote de ' + p.made.split('-').reverse().join('/') + ')' : ''}. `}`
    + 'Marque as músicas do show e ponha na ordem. O preset de cada música é o que tem o mesmo nome na Nano; se o nome for outro, escolha na lista. Fica guardado neste navegador.';
  const all = p ? setlist.all(p.songs) : [], cur = showSong()?.id;
  const pn = n => 'P' + String(n).padStart(2, '0'), names = has ? st.names : null;
  let n = 0;
  const html = all.map((s, i) => {
    const on = !setlist.off.has(s.id), auto = setlist.presetOf({ ...s, id: '' }, names), mine = setlist.chosen(s.id) ? setlist.preset[s.id] : -1;
    const opts = `<option value="auto"${mine < 0 ? ' selected' : ''}>Pelo nome: ${auto ? `${pn(auto)} ${esc(names?.[auto - 1] || '')}` : has ? 'nenhum igual' : 'conecte a Nano'}</option>`
      + `<option value="0"${mine === 0 ? ' selected' : ''}>Sem preset</option>`
      + Array.from({ length: PRESETS }, (_, k) => `<option value="${k + 1}"${mine === k + 1 ? ' selected' : ''}>${pn(k + 1)} ${esc((names?.[k] || '').trim())}</option>`).join('');
    return `<div class="srow setrow${on ? '' : ' out'}${s.id === cur ? ' on' : ''}" data-id="${esc(s.id)}"><button class="btn tick" data-act="in" aria-label="Entra no show">${on ? '✓' : ''}</button><span class="n">${on ? ++n : ''}</span>`
      + `<span class="stt">${esc(s.title)}</span><select data-act="preset" class="${mine < 0 && !auto && has ? 'nolink' : ''}">${opts}</select>`
      + `<span class="sbtns"><button class="btn ghost" data-act="up"${i ? '' : ' disabled'}>↑</button><button class="btn ghost" data-act="down"${i < all.length - 1 ? '' : ' disabled'}>↓</button><button class="btn" data-act="open"${on ? '' : ' disabled'}>Abrir</button></span></div>`;
  }).join('');
  if (sheet.dataset.html !== html && document.activeElement?.tagName !== 'SELECT') { $('setList').innerHTML = html; sheet.dataset.html = html; }
}
function showWire() {
  $('shPos').onclick = $('shTitle').onclick = openSet;
  $('shMsgBtn').onclick = () => { if (packState === 'missing') { packState = 'none'; render(); } else openSet(); };
  $('shPreset').onclick = () => { const song = showSong(); if (!song) return; if (showLink(song)) showLoad(song); else openSet(); };
  $('shScenes').addEventListener('click', e => { const b = e.target.closest('[data-scene]'); if (b) goScene(Number(b.dataset.scene)); });
  const font = d => { showFont = Math.max(14, Math.min(44, showFont + d)); localStorage.setItem('show.font', String(showFont)); render(); toast(`Letra ${showFont}`, 900); };
  $('shSmaller').onclick = () => font(-2); $('shBigger').onclick = () => font(+2);
  // Arrastar a cifra com o dedo; ao soltar, encosta na linha inteira mais próxima.
  const body = $('shBody');
  let drag = null;
  // Com a rolagem automática ligada: o dedo na tela segura a cifra, soltar continua de onde ficou; um toque sem
  // arrastar pausa ou continua.
  body.addEventListener('pointerdown', e => { if (showLay && !e.target.closest('button')) { drag = { y: e.clientY, top: showTop, moved: false }; showDragging = true; showOwed = 0; body.setPointerCapture?.(e.pointerId); } });
  body.addEventListener('pointermove', e => {
    if (!drag || !showLay) return;
    if (!drag.moved && Math.abs(e.clientY - drag.y) < DRAG_PX) return;
    drag.moved = true;
    $('shViews').classList.add('drag');
    showTop = Math.max(0, Math.min(showMax, drag.top + drag.y - e.clientY));
    showPlace();
  });
  const drop = e => {
    if (!drag) return;
    const tap = !drag.moved && e.type === 'pointerup';
    drag = null; showDragging = false; $('shViews').classList.remove('drag');
    if (tap && (showAuto.running || showAuto.speed)) return showAutoToggle();
    if (showLay && !showAuto.running) { showTop = Math.min(showMax, Math.round(showTop / showLay.lineH) * showLay.lineH); showPlace(); }
  };
  body.addEventListener('pointerup', drop); body.addEventListener('pointercancel', drop);
  $('shAuto').onclick = showAutoToggle;
  $('closeSet').onclick = () => { $('setSheet').hidden = true; };
  $('setSheet').addEventListener('pointerdown', e => { if (e.target.id === 'setSheet') $('setSheet').hidden = true; });
  $('setReset').onclick = e => {
    const b = e.currentTarget;
    if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.dataset.text = b.textContent; b.textContent = 'Voltar mesmo ao começo?'; return; } // dois toques
    b.dataset.sure = ''; b.textContent = b.dataset.text;
    setlist.reset(); $('setSheet').dataset.html = ''; render();
  };
  $('keySave').onclick = () => {
    const key = $('keyInput').value.trim().replace(/^.*chave=/, '');
    if (!/^[\w-]{43}$/.test(key)) return toast('A chave tem 43 letras e números. Cole a chave ou o link inteiro');
    localStorage.setItem('show.key', key); $('keyInput').value = ''; $('keyInput').blur();
    packState = 'none'; render();
  };
  $('setList').addEventListener('click', e => {
    const b = e.target.closest('button[data-act]'), id = e.target.closest('.setrow')?.dataset.id, p = showPack();
    if (!b || !id || !p) return;
    const act = b.dataset.act, song = p.songs.find(s => s.id === id);
    if (act === 'in') setlist.setIn(id, setlist.off.has(id));
    else if (act === 'up' || act === 'down') setlist.move(p.songs, id, act === 'up' ? -1 : +1);
    else if (act === 'open' && song) { $('setSheet').hidden = true; if (mode !== 'show') setMode('show'); return showOpen(song, true); }
    render();
  });
  $('setList').addEventListener('change', e => {
    const id = e.target.closest('.setrow')?.dataset.id;
    if (!id || e.target.dataset.act !== 'preset') return;
    setlist.setPreset(id, e.target.value === 'auto' ? null : Number(e.target.value));
    e.target.blur();
    render();
  });
}

// ---------- afinador ----------
function openTuner() {
  if (!nanoReady()) return toast('Nano não conectada');
  nano.tuner(true);
  showTuner();
}
// A tela do afinador, sem mandar nada: também abre quando a Nano avisa que entrou no afinador pelo pedal (pedido
// do Jota, 18/12/2026). Sair daqui (qualquer botão) fecha o afinador dela, como sempre.
function showTuner() {
  if (!$('tuner').hidden) return;
  $('tuner').hidden = false; $('tuner').classList.remove('in');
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
  const showWelcome = (!nano || status === 'disconnected') && mode !== 'show'; // as cifras aparecem mesmo sem a Nano
  $('welcome').hidden = !showWelcome;
  $('hero').style.visibility = showWelcome ? 'hidden' : '';
  for (const id of ['sig', 'pedals', 'qbars', 'plist', 'mlist', 'fxhead', 'tapbox', 'blocks']) $(id).style.visibility = showWelcome ? 'hidden' : '';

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
  $('capture').textContent = has ? blockLabel(st, 0) : '—';
  $('cab').textContent = has ? blockLabel(st, 1) : '—';
  renderScenes(has);
  renderMorph();
  // tempo, sempre na barra de cima: o que a Nano informou (inteiro, como no Tap)
  const bpm = has ? st.tempo : 0, dot = $('bpmChip').firstElementChild, beat = bpm ? (60 / bpm).toFixed(3) + 's' : '';
  if ($('bpmNow').textContent !== (bpm ? String(Math.round(bpm)) : '—')) $('bpmNow').textContent = bpm ? String(Math.round(bpm)) : '—';
  $('bpmChip').classList.toggle('pending', !!st?.tempoPending);
  dot.classList.toggle('run', !!bpm);
  if (dot.style.animationDuration !== beat) dot.style.animationDuration = beat;
  fitTop();

  renderSig(has);
  renderPedals(has);
  renderEdit(has);
  renderList(has);
  renderPick(has);
  renderFxHead(has);
  renderTap(has);
  renderBlocks(has);
  renderShow(has);
  renderSave(has);
  renderSwitches(has);
  renderSettings();
  renderSceneSheet();
  renderSetSheet();
}

// Cenas do preset, embaixo do nome: toque numa cena para usá-la; "EDITAR" abre a tela das cenas. O "＋ CENA" que
// ficava aqui na tela Efeitos saiu a pedido do Jota (19/12/2026): a cena nova se grava no "＋ CENA" do canto.
function renderScenes(has) {
  const strip = $('sceneStrip');
  const list = has ? sceneList() : [], cur = has ? scenePosNow() : -1;
  const show = has && list.length > 0 && (mode === 'stomp' || mode === 'presets');
  if (strip.hidden === show) { strip.hidden = !show; fitName(); }
  if (!show) return;
  const go = morph ? ' go' : ''; // em passagem: a cena de chegada pisca
  const html = (list.length ? `<button class="scene${cur === 0 ? ' on' + go : ''}" data-scene="0">PADRÃO</button>` : '')
    + list.map((sc, i) => `<button class="scene${i + 1 === cur ? ' on' + go : ''}" data-scene="${i + 1}"><small>${i + 1}</small>${esc(sc.name)}</button>`).join('')
    + (list.length ? '<button class="scene tool" data-scene="edit">EDITAR</button>' : '');
  if (strip.dataset.html !== html) { strip.innerHTML = strip.dataset.html = html; }
}

// Edição Rápida e editor de efeito: uma barra por valor, com o número no meio. A escolhida fica acesa; os botões
// 3 e 4 mexem nela. No editor, as duas primeiras são o próprio efeito (trocar) e o liga/desliga.
function renderEdit(has) {
  const box = $('qbars'), full = mode === 'fxedit';
  if (!barDrag?.show) $('qfocus').hidden = true;
  if ((mode !== 'edit' && !full) || !nano) { if (mode !== 'fxpick') nano?.watchParams([]); return; }
  const st = nanoState(), list = has ? editItems() : [], cur = editCurrent(list);
  nano.watchParams([...new Set(list.filter(x => (x.kind === 'fx' || x.kind === 'opt') && !x.off).map(x => x.slot))]);
  const key = mode + '|' + list.map(x => x.id + x.group).join('|');
  if (box.dataset.key !== key) { // outro preset ou outros efeitos: monta de novo; senão só atualiza (a barra desliza)
    box.dataset.key = key;
    box.innerHTML = list.map((it, k) => {
      const first = !full && (k === 0 || list[k - 1].group !== it.group || list[k - 1].slot !== it.slot);
      return `<button class="qbar c-${it.cat} k-${it.kind}${first ? ' first' : ''}" data-id="${it.id}"><div class="qgroup">${first ? esc(it.group) : ''}</div><div class="qtrack">`
        + (it.kind === 'model' ? `<div class="qart">${pedalSvg(it.type, it.cat === 'none' ? '' : it.cat, 'q')}</div>` : '<div class="qfill"></div><div class="qval"><b></b><small></small></div>')
        + `</div><div class="qname">${esc(it.kind === 'model' ? 'Trocar efeito' : it.name)}</div></button>`;
    }).join('') || '<p class="qnone">Conecte a Nano para ver os valores do preset.</p>';
    // Com muitas barras, letras menores. O editor mostra tudo: passando de 14 colunas, duas fileiras.
    const cells = list.length + (full ? 1 : 0), per = full && cells > 14 ? Math.ceil(cells / 2) : cells;
    box.style.setProperty('--qn', Math.max(7, per)); box.style.setProperty('--per', Math.max(1, per));
    box.classList.toggle('full', full);
  }
  list.forEach((it, k) => {
    const el = box.children[k], v = it.off ? null : editValue(it);
    el.classList.toggle('sel', it.id === cur?.id);
    el.classList.toggle('off', !!it.off);
    el.classList.toggle('pending', !!v?.pending && !(barDrag?.show && barDrag.it.id === it.id)); // com o dedo na barra o número fica aceso
    el.classList.toggle('blank', !v);
    if (it.kind === 'model') { el.classList.toggle('dim', !st.fxOn?.[it.slot]); return; }
    el.classList.toggle('text', it.kind === 'opt' || it.kind === 'power');
    el.querySelector('.qfill').style.height = (v ? Math.round(v.n * 1000) / 10 : 0) + '%';
    // Porcentagem numa linha só; outras unidades embaixo do número (a barra pode ser estreita).
    const pct = v?.parts[1] === '%';
    el.querySelector('.qval b').textContent = it.off ? 'OFF' : v ? v.parts[0] + (pct ? '%' : '') : st.paramsFailed[it.slot] ? 'ERRO' : '…';
    el.querySelector('.qval small').textContent = v && !pct ? v.parts[1] : '';
  });
  // A barra em que o dedo está, grande no meio da tela, com o resto desfocado (pedido do Jota, 18/12/2026):
  // enquanto o dedo não sai da tela; tirou o dedo, volta ao que era.
  const live = barDrag?.show && list.find(x => x.id === barDrag.it.id && !x.off), focus = $('qfocus');
  if (live) {
    const el = focus.firstElementChild, v = editValue(live), pct = v?.parts[1] === '%';
    el.className = `qbar sel c-${live.cat} k-${live.kind}${live.kind === 'opt' || live.kind === 'power' ? ' text' : ''}`;
    el.querySelector('.qgroup').textContent = live.group;
    el.querySelector('.qname').textContent = live.name;
    el.querySelector('.qfill').style.height = (v ? Math.round(v.n * 1000) / 10 : 0) + '%';
    el.querySelector('.qval b').textContent = v ? v.parts[0] + (pct ? '%' : '') : '…';
    el.querySelector('.qval small').textContent = v && !pct ? v.parts[1] : '';
  }
  focus.hidden = !live;
}

// Tela Efeitos: um pedal (ilustração) em cima de cada botão. Na coluna do botão 1 ficam os dois PRE, um atrás do
// outro: o da frente é o do botão; segurar 2× no botão 1 (ou tocar no de trás) troca os dois de lugar.
function renderPedals(has) {
  const st = nanoState(), box = $('pedals');
  if (!box.children.length) {
    const pedal = i => `<button class="pedal" data-slot="${i}"><div class="slot"><b></b>${SLOT_NAMES[i]}</div><div class="art"></div><div class="model"></div></button>`;
    box.innerHTML = `<div class="pcol pre">${pedal(0)}${pedal(1)}</div>` + [2, 3, 4].map(i => `<div class="pcol">${pedal(i)}</div>`).join('');
    // No dedo, como o botão do pé: tocar liga ou desliga (vale ao tirar o dedo) e segurar abre o editor do efeito.
    fingerPress(box, '.pedal', {
      ok: () => mode === 'stomp',
      tap: el => { if (el.classList.contains('back')) swapPre(); else toggleFx(Number(el.dataset.slot)); },
      hold: el => { openFxEdit(Number(el.dataset.slot)); render(); },
    });
  }
  box.querySelectorAll('.pedal').forEach(el => {
    const i = Number(el.dataset.slot);
    const known = has && !!st.fxType, type = known ? st.fxType[i] || 0 : 0;
    if (el.dataset.type !== String(type)) { el.dataset.type = type; el.querySelector('.art').innerHTML = pedalSvg(type, FX_MODELS[type]?.[1]); }
    el.querySelector('.model').textContent = known ? (type ? modelName(type) : 'vazio') : '—';
    el.classList.toggle('on', !!(type && st.fxOn?.[i]));
    el.classList.toggle('empty', !type);
    const fsIdx = stompSlots().indexOf(i);
    el.querySelector('.slot b').textContent = fsIdx >= 0 ? fsIdx + 1 : '';
    if (i < 2) { el.classList.toggle('back', fsIdx < 0); el.classList.toggle('front', fsIdx >= 0); }
  });
}

// Um quadradinho por cena no botão do preset (pedido do Jota, 18/12/2026), na ordem em que a pisada anda: o
// primeiro é o preset como gravado (P), depois as cenas 1, 2, 3… O aceso é onde o preset está agora; nenhum aceso
// = preset que não é o carregado, ou mexido de um jeito que não bate com nenhuma cena.
const sceneSquares = (count, cur) => '<span class="scs">' + Array.from({ length: count + 1 }, (_, k) => `<i class="${k ? '' : 'base'}${k === cur ? ' on' + (morph ? ' go' : '') : ''}">${k || 'P'}</i>`).join('') + '</span>';

// Toque e segurar com o dedo num elemento da tela (pedal, bloco da cadeia de sinal), como num botão do pé: o toque
// vale ao tirar o dedo; ficando o tempo de "segurar", vale o segurar e o toque não acontece. Por eventos de
// ponteiro, como os quatro botões: não depende do "click" do navegador, que no iPad pode não vir.
function fingerPress(box, selector, { ok, tap, hold }) {
  let touch = null;
  const drop = () => { if (touch) { clearTimeout(touch.timer); touch.el.classList.remove('down'); touch = null; } };
  box.addEventListener('pointerdown', e => {
    const el = e.target.closest(selector);
    if (!el || !ok()) return;
    e.preventDefault(); drop();
    box.setPointerCapture?.(e.pointerId);
    el.classList.add('down');
    touch = { id: e.pointerId, el, timer: setTimeout(() => { drop(); if (ok()) hold(el); }, prefs.holdMs) };
  });
  const up = e => {
    if (!touch || e.pointerId !== touch.id) return;
    const { el } = touch;
    drop();
    if (e.type === 'pointerup' && ok()) tap(el);
  };
  box.addEventListener('pointerup', up); box.addEventListener('pointercancel', up);
  box.addEventListener('contextmenu', e => e.preventDefault());
}

// Cadeia de sinal na tela de Presets (pedido do Jota, 18/12/2026): o caminho do som desenhado, da guitarra à saída:
// PRE 1, PRE 2, captura, Cab/IR, POST 1, POST 2, POST 3 (os PRE vêm antes da captura e os POST depois do cab, como
// os nomes das posições dizem). Bloco aceso = ligado; apagado = o som passa direto por ele; tracejado = posição vazia.
// No dedo (pedido dele): tocar liga ou desliga o bloco; segurar abre a edição (o editor do efeito, ou a escolha de
// captura e Cab/IR). As cores são as dos grupos da Edição Rápida.
const SIG_ORDER = [['fx', 0], ['fx', 1], ['blk', 0], ['blk', 1], ['fx', 2], ['fx', 3], ['fx', 4]];
function toggleBlock(which) {
  if (!nanoReady()) return toast('Nano não conectada');
  const st = nanoState(), b = st.blocks?.[which], name = BLOCK_NAMES[which];
  if (!b || !st.blocksLoaded) return toast('A Nano ainda não mandou as listas de captura e de cab');
  handsOn();
  if (b.outside || b.slot) { // em uso: desliga, se der para religar depois
    if (b.outside && !(b.fromLibrary && b.library)) return toast(`${name}: não sei de onde veio, então não saberia religar. Segure o dedo para escolher outro`, 5000);
    if (!nano.selectBlock(which, 0)) toast('Não deu para desligar agora. Espere a Nano sincronizar');
    return;
  }
  // Desligado: volta ao que estava ligado neste preset; se a página não viu, abre a escolha.
  const back = b.lastPlace;
  if (back === -1 ? nano.blockLibrary(which) : back > 0 && nano.selectBlock(which, back)) return;
  if (openBlocks(which) !== false) toast(`Escolha ${which ? 'o Cab/IR' : 'a captura'} para ligar`);
}
function renderSig(has) {
  const st = nanoState(), box = $('sig');
  if (!box.children.length) {
    box.innerHTML = '<i class="sgj in"></i>' + SIG_ORDER.map(([kind, k]) => kind === 'fx'
      ? `<button class="sg" data-slot="${k}"><span class="sgk">${SLOT_NAMES[k]}</span><span class="sgt"></span><span class="sgn"></span></button>`
      : `<button class="sg blk" data-block="${k}"><span class="sgk">${BLOCK_NAMES[k]}</span><span class="sgt">${blockIcon(k)}</span><span class="sgn"></span></button>`).join('') + '<i class="sgj out"></i>';
    fingerPress(box, '.sg', {
      ok: () => mode === 'presets',
      tap: el => (el.dataset.block !== undefined ? toggleBlock(Number(el.dataset.block)) : toggleFx(Number(el.dataset.slot))),
      hold: el => { if (el.dataset.block !== undefined) openBlocks(Number(el.dataset.block)); else openFxEdit(Number(el.dataset.slot)); render(); },
    });
  }
  box.querySelectorAll('.sg').forEach(el => {
    let on, empty = false, cat, text;
    if (el.dataset.block !== undefined) {
      const which = Number(el.dataset.block), b = st?.blocks?.[which], name = has ? (which ? st.cab : st.capture) : '';
      const off = !!b && !b.outside && b.slot === 0;
      on = has && !!name && !off; cat = 'amp';
      text = !has ? '—' : name || (off ? 'OFF' : '—');
    } else {
      const slot = Number(el.dataset.slot), known = has && !!st.fxType, type = known ? st.fxType[slot] || 0 : 0;
      cat = type ? FX_MODELS[type]?.[1] || 'none' : 'none';
      on = !!(type && st.fxOn?.[slot]); empty = known && !type;
      text = known ? (type ? modelName(type) : 'vazio') : '—';
      const icon = type ? cat : '';
      if (el.dataset.icon !== icon) { el.dataset.icon = icon; el.querySelector('.sgt').innerHTML = icon ? catIcon(icon) : ''; }
    }
    const cls = `sg${el.dataset.block !== undefined ? ' blk' : ''} c-${cat}${on ? ' on' : ''}${empty ? ' empty' : ''}${el.classList.contains('down') ? ' down' : ''}`;
    if (el.className !== cls) el.className = cls;
    const n = el.querySelector('.sgn');
    if (n.textContent !== text) n.textContent = text;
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
    let label = '—', sub = '', squares = '', active = false, off = false, blank = false, cat = '';
    if (mode === 'list') {
      const near = d => { const n = (listSel - 1 + d + PRESETS) % PRESETS + 1; return `P${String(n).padStart(2, '0')} · ${presetName(n) || 'Preset ' + n}`.toUpperCase(); };
      label = ['▲ SOBE', '▼ DESCE', 'CANCELAR', 'CONFIRMAR'][i];
      sub = i === 0 ? near(-1) : i === 1 ? near(+1) : i === 2 ? 'VOLTA SEM TROCAR' : near(0);
      active = i === 3;
    } else if (mode === 'fxpick') {
      const models = SLOT_MODELS[fxSlot], near = d => modelName(models[(pickSel + d + models.length) % models.length]).toUpperCase();
      label = ['▲ SOBE', '▼ DESCE', 'CANCELAR', 'CONFIRMAR'][i];
      sub = i === 0 ? near(-1) : i === 1 ? near(+1) : i === 2 ? 'VOLTA SEM TROCAR' : near(0);
      active = i === 3;
    } else if (mode === 'blocks') {
      const rows = has ? blockRows(blockSide) : [], at = blockAt(rows, blockSide), near = d => rows.length ? rows[(at + d + rows.length) % rows.length] : null;
      const text = r => (r ? `${r.tag} · ${r.name || 'vazio'}`.toUpperCase() : '');
      label = ['▲ SOBE', '▼ DESCE', blockSide ? '◂ CAPTURA' : 'CAB / IR ▸', near(0)?.current ? 'EM USO' : 'CARREGAR'][i];
      sub = i === 0 ? text(near(-1)) : i === 1 ? text(near(+1)) : i === 2 ? 'TROCA DE LISTA' : text(near(0));
      active = i === 3 && !!near(0) && !near(0).current;
    } else if (mode === 'show') {
      const songs = showSongs(), at = songs.indexOf(showSong(songs)), count = has ? sceneList().length : 0, cur = count ? scenePosNow() : -1;
      label = ['▲ SOBE', '▼ DESCE', 'CENA', 'PRÓXIMA ▸'][i];
      sub = i === 2 ? (!count ? 'SEM CENAS' : (morph ? '→ ' : '') + (cur > 0 ? sceneList()[cur - 1].name.toUpperCase() : cur === 0 ? 'PADRÃO' : ''))
        : i === 3 ? (songs[at + 1]?.title || 'FIM DO REPERTÓRIO').toUpperCase() : i === 1 && showAuto.running ? 'ROLANDO SOZINHA' : '';
      if (i === 2 && count) squares = sceneSquares(count, cur);
      active = (i === 2 && cur > 0) || (i === 1 && showAuto.running);
      blank = (i === 2 && !count) || (i === 3 && !songs[at + 1]);
    } else if (mode === 'tap') {
      label = ['− 1', '+ 1', 'TAP', 'SAIR'][i]; sub = ['BPM', 'BPM', 'PISE NO TEMPO', tapBack && tapBack !== 'presets' ? 'VOLTAR' : 'HOME'][i];
    } else if (mode === 'edit' || mode === 'fxedit') {
      const list = has ? editItems().filter(x => !x.off) : [], cur = has ? editCurrent() : null;
      const at = list.findIndex(x => x.id === cur?.id), near = d => list[(at + d + list.length) % list.length];
      const title = it => (it.kind === 'model' ? 'TROCAR EFEITO' : mode === 'fxedit' ? it.name : `${it.group} · ${it.name}`).toUpperCase();
      if (i < 2) { label = i ? 'PRÓXIMO ▸' : '◂ ANTERIOR'; sub = cur && list.length > 1 ? title(near(i ? 1 : -1)) : ''; }
      else if (cur?.kind === 'model') { label = 'TROCAR'; sub = 'ABRE A LISTA DE EFEITOS'; }
      else if (cur?.kind === 'power') { label = i === 2 ? 'DESLIGAR' : 'LIGAR'; sub = `${cur.group} · ${editValue(cur).text}`.toUpperCase(); active = (i === 3) === !!st.fxOn?.[cur.slot]; }
      else { label = cur ? `${cur.name} ${i === 2 ? '−' : '+'}` : '—'; sub = cur ? `${cur.group} · ${editValue(cur)?.text ?? '…'}`.toUpperCase() : ''; blank = !cur; }
    } else if (mode === 'presets') {
      const n = shownBank() * BANK + i + 1;
      label = has ? presetName(n) || `Preset ${n}` : '—';
      blank = has && !presetName(n);
      sub = 'P' + String(n).padStart(2, '0');
      active = has && st.preset === n;
      const count = has ? scenes.list(n, presetName(n)).length : 0, cur = active ? scenePosNow() : -1;
      if (count) squares = sceneSquares(count, cur);
    } else {
      const slot = stompSlots()[i];
      const type = st?.fxType?.[slot] || 0;
      label = has ? (type ? modelName(type) : 'vazio') : '—';
      cat = has && type ? FX_MODELS[type]?.[1] || 'none' : ''; // um visual pode dar ao botão a cor do tipo de efeito
      sub = SLOT_NAMES[slot] + (has && type ? (st.fxOn?.[slot] ? ' · ON' : ' · OFF') : '');
      active = !!(has && type && st.fxOn?.[slot]);
      off = has && !!type && !active;
      blank = has && !type;
    }
    el.querySelector('.label').textContent = label;
    // Com cenas: os quadradinhos ao lado do texto (no modo Violeta vêm antes do nome da cena).
    const subEl = el.querySelector('.sub'), subHtml = mode === 'show' ? squares + `<span>${esc(sub)}</span>` : `<span>${esc(sub)}</span>` + squares;
    if (subEl.dataset.html !== subHtml) subEl.innerHTML = subEl.dataset.html = subHtml;
    el.classList.toggle('has-sc', !!squares);
    const h = mapped('hold', i), x = mapped('extra', i);
    el.querySelector('.hold').innerHTML = (h ? `<span><small>SEGURAR</small> ${h.label()}</span>` : ((mode === 'edit' || mode === 'fxedit') && i > 1 && !['model', 'power'].includes(editCurrent()?.kind)) || ((mode === 'list' || mode === 'fxpick' || mode === 'tap' || mode === 'blocks') && i < 2) ? '<span><small>SEGURAR</small> REPETE</span>' : '')
      + (x ? `<span class="x2"><small>SEGURAR 2×</small> ${x.label()}</span>` : '');
    if (el.dataset.cat !== cat) el.dataset.cat = cat;
    el.classList.toggle('active', !!active);
    el.classList.toggle('off', !!off);
    el.classList.toggle('blank', !!blank);
  });
}

// Barra de cima: se o que há para mostrar não cabe (aviso por extenso numa tela estreita), some o nome da página; se
// ainda assim não couber, somem os rótulos NANO, CHOCOLATE e BPM. Só mede de novo quando o conteúdo muda.
function fitTop(force) {
  const top = document.querySelector('.top'), key = [prefs.theme, innerWidth, $('bpmNow').textContent, ...['chipNano', 'chipChoc'].map(id => $(id).className + $(id).querySelector('.v').textContent), $('expMeter').hidden].join('|');
  if (key === topKey && !force) return;
  topKey = key;
  const over = () => { const r = top.querySelector('.right'); return r.scrollWidth > r.clientWidth + 1 || top.scrollWidth > top.clientWidth + 1 || r.getBoundingClientRect().right > top.getBoundingClientRect().right + 1; };
  top.classList.remove('tight', 'tight2');
  if (over()) { top.classList.add('tight'); if (over()) top.classList.add('tight2'); }
}
addEventListener('resize', () => fitTop());
document.fonts?.addEventListener?.('loadingdone', () => fitTop(true));

// Nome do preset o maior possível sem cortar.
function fitName() {
  const el = $('pname'), span = el.firstChild;
  if (el.classList.contains('note')) { el.style.fontSize = Math.max(28, Math.min(window.innerWidth * 0.06, window.innerHeight * 0.09, 72)) + 'px'; return; }
  // Na tela Efeitos o nome do preset fica pequeno: o centro é dos pedais. Com cenas na tela, sobra menos altura.
  const tall = matchMedia('(orientation: portrait)').matches;
  const max = mode !== 'presets' ? Math.min(window.innerHeight * 0.07, 70)
    : Math.min(window.innerHeight * (tall ? 0.11 : $('sceneStrip').hidden ? 0.24 : 0.19), 260);
  let size = max * (parseFloat(getComputedStyle(el).getPropertyValue('--name-k')) || 1); // cada visual pode pedir o nome maior ou menor
  el.style.fontSize = size + 'px';
  const room = el.clientWidth * 0.96;
  if (span.offsetWidth > room) { size = Math.max(32, size * room / span.offsetWidth); el.style.fontSize = size + 'px'; }
}
addEventListener('resize', fitName);
addEventListener('resize', () => { if (mode === 'show') render(); });
document.fonts?.ready.then(fitName);
document.fonts?.addEventListener?.('loadingdone', fitName); // a letra de um visual chega depois da troca

// ---------- visual ----------
function applyTheme() {
  const t = THEMES.find(x => x[0] === prefs.theme) || THEMES[0];
  if (t[0] === 'ambar') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t[0];
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t[2]);
  fitTop(true);
  $('themePick')?.querySelectorAll('.theme').forEach(b => b.classList.toggle('on', b.dataset.pick === t[0]));
  fitName();
  if (mode === 'show') render(); // a cifra é medida de novo: cada visual tem as suas margens
}
function buildThemes() {
  $('themePick').innerHTML = THEMES.map(([id, name]) => `<button class="theme t-${id}" data-pick="${id}"><i></i>${name}</button>`).join('');
  $('themePick').querySelectorAll('.theme').forEach(b => { b.onclick = () => { prefs.theme = b.dataset.pick; localStorage.setItem('theme', prefs.theme); applyTheme(); }; });
  applyTheme();
}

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
  const hold = $('holdMs');
  const showHold = () => { $('holdMsV').textContent = `${prefs.holdMs} ms · 2× = ${prefs.holdMs * 2} ms`; };
  hold.value = prefs.holdMs; showHold();
  const exp = $('sExp');
  exp.value = prefs.expMorph ? '1' : '0';
  exp.addEventListener('change', () => { prefs.expMorph = exp.value === '1'; localStorage.setItem('expMorph', exp.value); pedal = null; exp.blur(); render(); });
  hold.addEventListener('input', () => { prefs.holdMs = fs.holdMs = Number(hold.value); showHold(); localStorage.setItem('holdMs', hold.value); render(); });
  buildMap();
  buildThemes();
}
// Ajustes: o que "segurar" e "segurar 2×" fazem em cada botão, em cada tela.
function buildMap() {
  const options = Object.entries(ACTIONS).map(([id, a]) => `<option value="${id}">${a.name}</option>`).join('');
  $('mapPick').innerHTML = [['presets', 'Tela Home'], ['stomp', 'Tela Efeitos']].map(([m, title]) =>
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
  $('mapHelp').innerHTML = `<b>Home</b> · pisar: carrega o preset; no preset já carregado, alterna entre o padrão dele e as cenas · ${line('presets')}<br>`
    + `<b>Efeitos</b> · botão 1: PRE 1 ou PRE 2 · botões 2, 3 e 4: POST 1, 2 e 3 · pisar: liga/desliga · ${line('stomp')}<br>`
    + '<b>Editor de efeito</b> · botões 1 e 2: item anterior e próximo · botão 3: − · botão 4: + (segurar repete) · no item do efeito, 3 ou 4 abrem a lista para trocar · segurar 2× no botão 1: Efeitos<br>'
    + '<b>Params</b> · botões 1 e 2: valor anterior e próximo · botão 3: − · botão 4: + (segurar repete) · segurar 2× no botão 1: Home<br>'
    + '<b>Captura e Cab/IR</b> · botão 1: sobe · botão 2: desce (segurar repete) · botão 3: troca de lista · botão 4: carrega o escolhido · segurar 2× no botão 4: Home<br>'
    + '<b>Lista de presets</b> · botão 1: sobe · botão 2: desce (segurar repete) · botão 3: cancela · botão 4: confirma e carrega<br>'
    + '<b>Tap / Tempo</b> · botão 1: −1 BPM · botão 2: +1 BPM (segurar repete) · botão 3: pisar no tempo da música · botão 4: sai para Home<br>'
    + '<b>Morph</b> · na tela das cenas (EDITAR), cada cena pode ter um tempo para chegar e outro para sair: os valores deslizam até lá · pisar de novo durante a passagem chega na hora<br>'
    + '<b>Violeta</b> · botão 1: cifra sobe (segurar: música anterior; segurar 2×: Home) · botão 2: cifra desce (três pisadas no ritmo ligam a rolagem automática; segurar: liga ou pausa) · botão 3: cena · botão 4: próxima música (segurar: afinador)';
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
// Na lista de cenas: os botões, a captura e o cab que a cena guarda.
function extraTags(sc) {
  const c = countExtra(sc);
  return [...c.knobs.map(k => `${AMP_NAMES[k]} ${ampPercent(sc.amp[k])}%`),
    ...['cap', 'cab'].map((key, which) => (c[key] ? `${which ? 'Cab' : 'Captura'} ${placeTag(which, sc[key])}${sc[key + 'n'] ? ' · ' + sc[key + 'n'] : ''}` : ''))]
    .filter(Boolean).map(t => `<i class="on">${esc(t)}</i>`).join('');
}
const glideOptions = code => GLIDES.map(([id, , text]) => `<option value="${id}"${id === (code || '') ? ' selected' : ''}>${text}</option>`).join('');
function openScenes() { $('sceneSheet').hidden = false; $('sceneSheet').dataset.html = ''; renderSceneSheet(); }
// Tela das cenas (refeita a pedido do Jota, 18/12/2026: "uma lista horizontal", "limitar a 3 cenas"): quatro cartões
// lado a lado, na ordem em que a pisada anda: o padrão do preset e os três lugares de cena. Cada cartão mostra a
// cadeia de sinal em miniatura (o que fica ligado) e o que mais a cena guarda. Lugar livre = um botão de gravar.
function renderSceneSheet() {
  const sheet = $('sceneSheet');
  if (sheet.hidden) return;
  const has = hasPreset(), st = nanoState();
  const list = sceneList(), cur = has ? scenePosNow() : -1, base = has ? baseFx() : null;
  $('sceneTitle').textContent = has ? `Cenas · P${String(st.preset).padStart(2, '0')} ${presetName(st.preset) || ''}` : 'Cenas';
  // Miniatura da cadeia: on = os 5 efeitos; blocks = [captura, cab] ligados (null = não sei).
  const mini = (on, blocks) => '<span class="mini">' + SIG_ORDER.map(([kind, k]) => {
    if (kind === 'blk') return `<i class="c-amp${blocks[k] === null ? ' unk' : blocks[k] ? ' on' : ''}">${blockIcon(k)}</i>`;
    const type = st.fxType?.[k] || 0, cat = type ? FX_MODELS[type]?.[1] || 'none' : 'none';
    return `<i class="c-${cat}${!type ? ' empty' : !on ? ' unk' : on[k] ? ' on' : ''}">${type ? catIcon(cat) : ''}</i>`;
  }).join('') + '</span>';
  const placed = v => (v === null || v === undefined ? null : v !== 0);
  const stored = [placed(st?.storedBlocks?.[0]), placed(st?.storedBlocks?.[1])];
  const names = on => (on ? SLOT_NAMES.map((_, k) => (on[k] && st.fxType?.[k] ? modelName(st.fxType[k]) : '')).filter(Boolean).join(' · ') || 'nenhum efeito ligado' : '');
  const card = (sc, i) => {
    const blocks = ['cap', 'cab'].map((key, w) => (sc[key] !== undefined ? sc[key] !== 0 : stored[w]));
    // cada efeito com valor guardado, por extenso: "Tape Delay  Mix 40% · Feedback 35%"
    const vals = sceneValueList(sc.fx, st.fxType).map(v => `<i class="on val c-${v.cat}"><b>${esc(v.model)}</b> ${esc(v.values.join(' · '))}</i>`).join('');
    return `<div class="scard${i + 1 === cur ? ' on' : ''}" data-i="${i}"><div class="sc-h"><span class="sc-n">${i + 1}</span><input value="${esc(sc.name)}" maxlength="24" aria-label="Nome da cena" enterkeyhint="done"></div>`
      + mini(sc.on, blocks) + `<p class="sc-fx">${esc(names(sc.on))}</p>`
      + `<span class="tags">${vals}${extraTags(sc)}</span>`
      + `<div class="sc-g"><label>CHEGA<select data-act="gin" aria-label="Em quanto tempo a cena chega">${glideOptions(sc.gin)}</select></label><label>SAI<select data-act="gout" aria-label="Em quanto tempo a cena sai, de volta ao padrão">${glideOptions(sc.gout)}</select></label></div>`
      + `<div class="sc-b"><button class="btn" data-act="update">REGRAVAR COM O DE AGORA</button>`
      + `<div class="sc-row"><button class="btn ghost" data-act="up"${i ? '' : ' disabled'} aria-label="Mais cedo na ordem">◂</button><button class="btn ghost" data-act="down"${i < list.length - 1 ? '' : ' disabled'} aria-label="Mais tarde na ordem">▸</button><button class="btn ghost" data-act="del">APAGAR</button></div>`
      + `${i + 1 === cur ? '<span class="sc-use">EM USO</span>' : '<button class="btn primary" data-act="apply">USAR</button>'}</div></div>`;
  };
  const free = k => `<div class="scard free${k === list.length ? '' : ' later'}"><span class="sc-n">${k + 1}</span>`
    + (k === list.length ? '<button class="sc-add" data-act="new" aria-label="Gravar cena aqui">＋</button><b>GRAVAR AQUI</b><small>o preset como está agora</small>' : '<small>lugar livre</small>') + '</div>';
  const html = !has ? '<p class="hint">Conecte a Nano (ou abra a demonstração) para ver as cenas do preset.</p>'
    : `<div class="scard base${cur === 0 ? ' on' : ''}" data-i="-1"><div class="sc-h"><span class="sc-n">P</span><b>Padrão</b></div>${mini(base, stored)}<p class="sc-fx">${base ? esc(names(base)) : 'A página ainda não viu este preset sem alterações.'}</p><span class="tags"><i>como está gravado na Nano</i></span>`
      + `<div class="sc-b">${cur === 0 ? '<span class="sc-use">EM USO</span>' : '<button class="btn primary" data-act="base">USAR</button>'}</div></div>`
      + list.map(card).join('') + Array.from({ length: Math.max(0, MAX_SCENES - list.length) }, (_, k) => free(list.length + k)).join('');
  const now = !has ? '' : `<span class="k">AGORA</span>${mini(st.fxOn, st.blocks?.map(b => (b ? b.outside || b.slot > 0 : null)) || [null, null])}<span class="v">${cur === 0 ? 'igual ao <b>Padrão</b>' : cur > 0 ? `igual à <b>${esc(list[cur - 1].name)}</b>` : 'diferente do padrão e das cenas: <b>ainda não gravado</b>'}</span>`;
  // Não redesenha com o teclado aberto num nome: o campo perderia o que está sendo escrito.
  if (sheet.dataset.html !== html + now && !sheet.contains(['INPUT', 'SELECT'].includes(document.activeElement?.tagName) ? document.activeElement : null)) {
    const box = $('sceneList');
    box.innerHTML = html; box.classList.toggle('many', list.length > MAX_SCENES); $('sceneNow').innerHTML = now; sheet.dataset.html = html + now;
  }
}

function renderLearn() {
  const on = choc.learning >= 0;
  $('learn').hidden = !on;
  if (!on) return;
  $('lstep').textContent = `Pise o botão ${choc.learning + 1}`;
  [...$('ldots').children].forEach((d, i) => { d.className = i < choc.learning ? 'done' : i === choc.learning ? 'now' : ''; });
}

const VERSION = 46; // aparece nos Ajustes: confirma qual versão está aberta
let toastTimer = null;
function toast(msg, ms = 2600) {
  const t = $('toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), ms);
}

// ---------- teclado (testes no Mac; teclado Bluetooth no iPad) ----------
const KEYS = { 1: 0, 2: 1, 3: 2, 4: 3, a: 0, s: 1, d: 2, f: 3 };
// Escrevendo num campo (nome de cena, chave das cifras), as teclas são letras, não botões.
const typing = e => !!e.target?.closest?.('input, select, textarea');
addEventListener('keydown', e => { const i = KEYS[e.key?.toLowerCase()]; if (i !== undefined && !e.repeat && !typing(e)) fs.press(i); });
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
$('bpmChip').onclick = () => { if (!nanoReady() || !hasPreset()) return toast('Nano não conectada'); setMode('tap'); };
$('modeTag').onclick = e => { const m = e.target.closest('[data-mode]')?.dataset.mode; if (m) setMode(m); };
showWire();
// ---------- toque na tela ----------
// Pedido do Jota (18/12/2026): mexer nos valores e rolar as listas com o dedo, além dos botões do pé.
const DRAG_PX = 8;        // até aqui o dedo só tocou; passando disto, é arrasto
const FOCUS_MS = 130;     // dedo parado numa barra por este tempo: ela abre grande no meio da tela
const DRAG_SEND_MS = 80;  // no arrasto, no máximo uma mensagem a cada tanto (o pé segurado manda a cada 120 ms)

// Barras (Edição Rápida e editor de efeito): tocar escolhe a barra; arrastar para cima ou para baixo muda o valor.
// O valor anda com o dedo a partir de onde estava (a altura da barra = o curso inteiro). Um toque sozinho nunca
// muda valor: um esbarrão na tela, no palco, não vira um salto de volume.
function barStart(it) { // de onde o arrasto parte; null = ainda não dá para mexer (valor não lido)
  const st = nanoState();
  if (it.kind === 'power') return {};
  if (it.kind === 'amp') return st.amp ? { raw: st.amp[it.knob] } : null;
  const v = st.params[it.slot]?.[it.index];
  return v === undefined ? null : it.kind === 'opt' ? { k: optionIndex(it.param, v) } : { n: v };
}
function barApply(d) { // d.dy = quanto o dedo subiu desde o começo do arrasto. Devolve false se a barra já não existe.
  const it = editItems().find(x => x.id === d.it.id), st = nanoState();
  if (!it || it.off || it.kind !== d.it.kind || it.param !== d.it.param || mode !== d.mode || !nanoReady()) return false;
  handsOn();
  const frac = d.dy / d.h;
  if (it.kind === 'power') { // para cima liga, para baixo desliga
    const on = frac > .15 ? true : frac < -.15 ? false : null;
    if (on !== null && on !== !!st.fxOn?.[it.slot]) toggleFx(it.slot);
    return true;
  }
  if (it.kind === 'amp') {
    if (!st.amp) return false;
    const raw = ampDragged(d.from.raw, frac, st.ampRead?.[it.knob] ?? -1);
    if (raw !== st.amp[it.knob]) nano.setAmp(it.knob, raw);
    return true;
  }
  const v = st.params[it.slot]?.[it.index];
  if (v === undefined) return false;
  const read = st.paramsRead[it.slot]?.[it.index];
  if (it.kind === 'opt') { // lista de opções: uma opção a cada pedaço da barra
    const count = it.param[1].length, px = Math.max(26, Math.min(d.h / Math.max(1, count - 1), d.h * .22));
    const k = Math.max(0, Math.min(count - 1, d.from.k + Math.round(d.dy / px)));
    if (k !== optionIndex(it.param, v)) nano.setParam(it.slot, it.index, read !== undefined && optionIndex(it.param, read) === k ? read : optionValue(it.param, k));
    return true;
  }
  let n = dragged(it.param, d.from.n, frac);
  if (shownValue(it.param, n) === shownValue(it.param, v)) return true; // o número mostrado não mudou: nada a mandar
  // De volta ao valor que foi lido: manda o exato, para a Nano reconhecer que o preset voltou ao que estava.
  if (read !== undefined && shownValue(it.param, read) === shownValue(it.param, n)) n = read;
  nano.setParam(it.slot, it.index, n);
  return true;
}
// Abre a barra grande; daí em diante o curso do dedo é a altura dela (ajuste mais fino).
function barShow(d) {
  if (d.show) return;
  clearTimeout(d.showTimer);
  d.show = true;
  render();
  d.h = Math.max(d.h, $('qfocus').querySelector('.qtrack').clientHeight);
}
function barPump() {
  const d = barDrag;
  if (!d || d.timer) return;
  const wait = d.sent + DRAG_SEND_MS - performance.now();
  if (wait > 0) { d.timer = setTimeout(() => { d.timer = null; barPump(); }, wait); return; }
  d.sent = performance.now();
  if (!barApply(d)) barEnd();
}
function barEnd(e) {
  const d = barDrag;
  if (!d || (e && e.pointerId !== d.id)) return;
  barDrag = null;
  clearTimeout(d.timer); clearTimeout(d.showTimer);
  qbox.classList.remove('dragging');
  $('qfocus').hidden = true;
  if (d.from) barApply(d); // o último ponto do dedo
  else if (e?.type === 'pointerup' && d.it.kind === 'model' && mode === d.mode) openPick();
  render();
}
const qbox = $('qbars');
qbox.addEventListener('pointerdown', e => {
  const el = e.target.closest('.qbar'), it = el && editItems().find(x => x.id === el.dataset.id);
  if (!it || barDrag) return;
  e.preventDefault();
  if (it.off) return toast(`${it.group} está desligado. Ligue na tela Efeitos para mexer nele`);
  editChoose(it);
  const d = barDrag = { id: e.pointerId, it, mode, y: e.clientY, h: Math.max(60, el.querySelector('.qtrack').clientHeight), from: null, dy: 0, sent: 0, timer: null, show: false, showTimer: null };
  // Dedo parado na barra: ela abre grande no meio da tela. Um toque rápido (só escolher) não chega a abrir.
  if (it.kind !== 'model') d.showTimer = setTimeout(() => { if (barDrag === d) barShow(d); }, FOCUS_MS);
  qbox.setPointerCapture?.(e.pointerId);
  render();
});
qbox.addEventListener('pointermove', e => {
  const d = barDrag;
  if (!d || e.pointerId !== d.id || d.it.kind === 'model') return;
  if (!d.from) { // ainda é toque
    if (Math.abs(e.clientY - d.y) < DRAG_PX) return;
    if (!nanoReady() || !(d.from = barStart(d.it))) return;
    d.y = e.clientY; // o valor parte daqui, sem pulo
    qbox.classList.add('dragging');
    barShow(d);
  }
  d.dy = d.y - e.clientY;
  barPump();
});
qbox.addEventListener('pointerup', barEnd); qbox.addEventListener('pointercancel', barEnd);
qbox.addEventListener('contextmenu', e => e.preventDefault());

// Listas em cascata (presets, efeitos, captura e cab): arrastar o dedo rola a lista, uma linha a cada altura de
// linha; soltar com o dedo em movimento deixa a lista correr mais um pouco, e tocar nela a faz parar.
// Tocar numa linha escolhe; tocar na escolhida confirma. Nada vai para a Nano só por rolar.
function fingerList(box, { move, tap, ok }) {
  let d = null, coast = null;
  const pitch = () => { const m = /^([\d.]+)(vh|px)$/.exec(getComputedStyle(box).getPropertyValue('--rowh').trim()); return Math.max(24, m ? (m[2] === 'vh' ? innerHeight * m[1] / 100 : Number(m[1])) : 56); };
  box.addEventListener('pointerdown', e => {
    if (d || !ok()) return;
    e.preventDefault();
    const coasting = !!coast;
    clearTimeout(coast); coast = null;
    // Parar a lista que corria não é escolher a linha.
    d = { id: e.pointerId, y: e.clientY, row: e.target.closest('.prow'), moved: coasting, done: 0, pitch: pitch(), trail: [[e.timeStamp, e.clientY]] };
    box.setPointerCapture?.(e.pointerId);
  });
  box.addEventListener('pointermove', e => {
    if (!d || e.pointerId !== d.id) return;
    const dy = d.y - e.clientY; // dedo para cima = a lista sobe = vêm as linhas de baixo
    if (!d.moved) { if (Math.abs(dy) < DRAG_PX) return; d.moved = true; }
    d.trail.push([e.timeStamp, e.clientY]); if (d.trail.length > 8) d.trail.shift();
    const want = Math.round(dy / d.pitch);
    for (; d.done < want; d.done++) move(1);
    for (; d.done > want; d.done--) move(-1);
  });
  const end = e => {
    if (!d || e.pointerId !== d.id) return;
    const was = d; d = null;
    if (e.type !== 'pointerup' || !ok()) return;
    if (!was.moved) return tap(was.row);
    // A hora é a do próprio toque (não a de quando a página conseguiu atendê-lo): tela lenta não inventa velocidade.
    const recent = was.trail.filter(p => e.timeStamp - p[0] < 130);
    if (recent.length < 2) return;
    const first = recent[0], last = recent[recent.length - 1];
    const v = (first[1] - last[1]) / Math.max(1, last[0] - first[0]); // px por ms
    if (Math.abs(v) < .5) return;
    let speed = Math.min(Math.abs(v), 4), left = 30;
    const step = () => { coast = null; if (!ok() || left-- <= 0 || speed < .25) return; move(Math.sign(v)); speed *= .86; coast = setTimeout(step, was.pitch / speed); };
    coast = setTimeout(step, was.pitch / speed);
  };
  box.addEventListener('pointerup', end); box.addEventListener('pointercancel', end);
  box.addEventListener('contextmenu', e => e.preventDefault());
}
fingerList($('mlist'), { ok: () => mode === 'fxpick', move: pickMove, tap: row => {
  if (!row) return;
  const k = Number(row.dataset.k);
  if (k === pickSel) pickConfirm(); else { pickSel = k; render(); }
} });
fingerList($('plist'), { ok: () => mode === 'list', move: listMove, tap: row => {
  const n = Number(row?.dataset.n);
  if (!n) return;
  if (n === listSel) listConfirm(); else { listSel = n; render(); }
} });
// Captura e Cab/IR: tocar ou rolar uma lista passa os botões 1 e 2 para ela; tocar na escolhida carrega.
for (const which of [0, 1]) fingerList($('blist' + which), { ok: () => mode === 'blocks', move: dir => { blockSide = which; blockMove(dir); }, tap: row => {
  const key = row?.dataset.key;
  if (!key) return;
  if (blockSide === which && blockSel[which] === key) return blockConfirm();
  blockSide = which; blockSel[which] = key; render();
} });
$('tapbox').addEventListener('pointerdown', e => { e.preventDefault(); tapBeat(); });
// SALVAR e SALVAR CENA: segurar o dedo pelo tempo de "segurar"; soltar antes só avisa (um esbarrão na tela não grava
// por cima do preset nem da cena). CANCELAR: um toque.
function holdButton(btn, act, hint) {
  let timer = null;
  const stop = fired => {
    if (!timer) return;
    clearTimeout(timer); timer = null;
    btn.classList.remove('holding');
    if (!fired) toast(hint);
  };
  btn.addEventListener('pointerdown', e => {
    e.preventDefault();
    if (timer || nanoState()?.saving) return;
    btn.style.setProperty('--hold', prefs.holdMs + 'ms');
    btn.classList.add('holding');
    timer = setTimeout(() => { stop(true); act(); }, prefs.holdMs);
  });
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) btn.addEventListener(ev, () => stop(false));
  btn.addEventListener('contextmenu', e => e.preventDefault());
}
holdButton($('saveBtn'), saveNow, 'Segure o botão de salvar para gravar o preset na Nano');
holdButton($('sceneBtn'), sceneSaveNow, 'Segure o botão da cena para gravar a cena (fica na página, não na Nano)');
$('cancelBtn').onclick = cancelEdits;
$('sActDefault').onclick = () => { prefs.map = JSON.parse(JSON.stringify(DEFAULT_MAP)); localStorage.removeItem(MAP_KEY); buildMap(); render(); toast('Funções de segurar: de volta ao padrão'); };
$('sceneStrip').addEventListener('click', e => {
  const b = e.target.closest('[data-scene]');
  if (!b) return;
  if (b.dataset.scene === 'new') saveScene(); else if (b.dataset.scene === 'edit') openScenes(); else goScene(Number(b.dataset.scene));
});
$('closeScenes').onclick = () => { $('sceneSheet').hidden = true; };
$('sceneSheet').addEventListener('pointerdown', e => { if (e.target.id === 'sceneSheet') $('sceneSheet').hidden = true; });
$('sScenes').onclick = () => { hideSettings(); openScenes(); };
$('sceneList').addEventListener('click', e => {
  const b = e.target.closest('button[data-act]'), row = e.target.closest('.scard');
  if (!b || !row || !hasPreset()) return;
  const st = nanoState(), name = presetName(st.preset), i = Number(row.dataset.i), act = b.dataset.act;
  if (act === 'new') { saveScene(); $('sceneSheet').dataset.html = ''; return render(); }
  if (act === 'apply') goScene(i + 1);
  else if (act === 'base') goScene(0);
  else if (act === 'update') {
    if (!st.fxOn || nano.fxStale) return;
    if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'REGRAVAR MESMO?'; return; } // dois toques: apaga o que a cena tinha
    updateScene(i);
  } else if (act === 'up' || act === 'down') { scenes.move(st.preset, name, i, act === 'up' ? -1 : 1); scenePos = -1; }
  else if (act === 'del') {
    if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'APAGAR MESMO?'; return; } // dois toques
    scenes.remove(st.preset, name, i); scenePos = -1;
  }
  $('sceneSheet').dataset.html = '';
  render();
});
$('sceneList').addEventListener('change', e => {
  const row = e.target.closest('.scard');
  if (!row || !hasPreset()) return;
  const st = nanoState();
  if (e.target.tagName === 'SELECT') { // tempo de passagem da cena (Morph)
    const which = e.target.dataset.act === 'gout' ? 'out' : 'in', i = Number(row.dataset.i);
    if (scenes.setGlide(st.preset, presetName(st.preset), i, which, e.target.value) && e.target.value) {
      toast(which === 'in' ? `${sceneList()[i].name} passa a chegar em ${glideName(e.target.value)}: os valores deslizam até os dela` : `Sair da ${sceneList()[i].name} para o padrão leva ${glideName(e.target.value)}`, 4200);
    }
    e.target.blur(); $('sceneSheet').dataset.html = '';
    return render();
  }
  if (e.target.tagName !== 'INPUT') return;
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

// Só no computador de quem desenvolve (python3 -m http.server): acesso aos aparelhos para os roteiros de conferência.
if (location.hostname === 'localhost') globalThis.nanoStageDev = { choc, fs, get nano() { return nano; } };

buildSettings();
if (showKeyFromLink() || localStorage.getItem('mode.last') === 'show') setMode('show');
render();
checkVersion();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
