// Modo Violeta: repertório com a cifra na tela (pedido do Jota, 18/12/2026, para a banda dele, Violeta Genciana).
// Aqui fica o que não depende da tela: ler a cifra em HTML, ligar cada música a um preset da Nano pelo nome,
// a ordem do repertório e o pacote protegido por chave.
//
// As cifras são dos arquivos da banda (um HTML por música). O repositório da página é público e as letras não
// são nossas, então elas só entram nele cifradas (AES-GCM, chave de 256 bits que fica com o Jota).

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = t => t.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
  if (e[0] !== '#') return ENT[e.toLowerCase()] ?? m;
  const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
  return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : m;
});
const escape = t => t.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// Nome sem acento, sem maiúscula e sem pontuação: "Último Romance" e "ULTIMO ROMANCE!" são o mesmo.
export const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
export const slug = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// As seis cordas da tablatura, da mais grave para a mais aguda (classes "str-E" … "str-e" dos arquivos).
const STRINGS = { E: 6, A: 5, D: 4, G: 3, B: 2, e: 1 };

// Um bloco da cifra: só passam acorde, título de parte, corda da tablatura e observação; qualquer outra marca do
// arquivo vira texto. O que sai daqui é o que a página escreve na tela.
function cleanBlock(src) {
  let out = '', text = '', last = 0;
  const open = [];
  const put = t => { const d = decode(t); text += d; out += escape(d); };
  const re = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:\s+[^<>]*)?)>/g;
  for (let m; (m = re.exec(src));) {
    put(src.slice(last, m.index));
    last = re.lastIndex;
    const tag = m[2].toLowerCase(), cls = /class="([^"]*)"/.exec(m[3])?.[1] || '';
    if (m[1]) { // fecha o último aberto do mesmo tipo
      const i = open.map(o => o.tag).lastIndexOf(tag);
      if (i < 0) continue;
      while (open.length > i) out += `</${open.pop().as}>`;
      continue;
    }
    let as = '', attr = '';
    if (tag === 'strong') { as = 'b'; attr = /\bchord\b/.test(cls) ? ' class="ch"' : ' class="sec"'; }
    else if (tag === 'span' && /\bstr-([EADGBe])\b/.test(cls)) { as = 'i'; attr = ` class="s${STRINGS[/\bstr-([EADGBe])\b/.exec(cls)[1]]}"`; }
    else if (tag === 'em') as = 'em';
    else if (tag === 'span') as = 'span';
    else continue;
    open.push({ tag, as });
    out += `<${as}${attr}>`;
  }
  put(src.slice(last));
  while (open.length) out += `</${open.pop().as}>`;
  return { html: out.replace(/^\n+|\s+$/g, ''), text: text.replace(/^\n+|\s+$/g, '') };
}

// Arquivo de cifra da banda -> { title, blocks: [{ intro, html }], cols, lines }.
// `cols` é a linha mais comprida (a letra da tela é escolhida para ela caber) e `lines` o total de linhas.
export function parseCifra(source, fallbackTitle = '') {
  const title = decode((/<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(source)?.[1] || '').replace(/<[^>]*>/g, '')).trim() || fallbackTitle;
  let body = source.replace(/^[\s\S]*?<\/h1>/i, '');
  if (body === source) body = source.replace(/^[\s\S]*?<body[^>]*>/i, '');
  body = body.replace(/<\/body>[\s\S]*$/i, '');
  const blocks = [];
  let intro = false, start = -1, cols = 0, lines = 0;
  const add = (raw, isIntro) => {
    const b = cleanBlock(raw);
    if (!b.text.trim()) return;
    blocks.push({ intro: isIntro, html: b.html });
    for (const line of b.text.split('\n')) { cols = Math.max(cols, [...line.replace(/\s+$/, '')].length); lines++; }
  };
  const re = /<div\s+class="([^"]*)"\s*>|<\/div\s*>/gi;
  for (let m; (m = re.exec(body));) {
    if (m[1] !== undefined) {
      if (/\bblock\b/.test(m[1])) start = re.lastIndex;
      else if (/\bintro-box\b/.test(m[1])) intro = true;
    } else if (start >= 0) { add(body.slice(start, m.index), intro); start = -1; }
    else intro = false;
  }
  if (!blocks.length && body.replace(/<[^>]*>/g, '').trim()) { // arquivo sem blocos: uma parte por linha em branco
    for (const part of body.replace(/<\/?(div|p|br)[^>]*>/gi, '\n').split(/\n\s*\n/)) add(part, false);
  }
  return { title, blocks, cols, lines };
}

// Preset da Nano com o nome da música (1-64), ou 0. Primeiro o nome igual; depois um que começa com o outro
// (nome de preset cortado, ou com um complemento), desde que tenha pelo menos 5 letras em comum.
export function matchPreset(title, names) {
  const t = norm(title);
  if (!t || !names) return 0;
  const list = names.map(norm);
  const same = list.indexOf(t);
  if (same >= 0) return same + 1;
  const near = list.findIndex(n => n.length >= 5 && t.length >= 5 && (n.startsWith(t) || t.startsWith(n)));
  return near + 1;
}

// O repertório: a ordem das músicas, as que ficam de fora, o preset escolhido à mão e a música em que parou.
// Fica neste navegador (localStorage), como as cenas.
export class Setlist {
  constructor(storage, key = 'show.set') {
    this.storage = storage; this.key = key;
    let d = null;
    try { d = JSON.parse(storage.getItem(key) || 'null'); } catch { /* começa do zero */ }
    this.order = Array.isArray(d?.order) ? d.order.filter(x => typeof x === 'string') : [];
    this.off = new Set(Array.isArray(d?.off) ? d.off : []);
    this.preset = d?.preset && typeof d.preset === 'object' ? { ...d.preset } : {};
    this.at = typeof d?.at === 'string' ? d.at : '';
  }
  save() { this.storage.setItem(this.key, JSON.stringify({ order: this.order, off: [...this.off], preset: this.preset, at: this.at })); }

  // Todas as músicas do pacote, na ordem do repertório; as novas entram no fim, em ordem alfabética.
  all(songs) {
    const by = new Map(songs.map(s => [s.id, s]));
    const known = this.order.filter(id => by.has(id)), seen = new Set(known);
    const fresh = songs.filter(s => !seen.has(s.id)).sort((a, b) => a.title.localeCompare(b.title, 'pt-BR')).map(s => s.id);
    return [...known, ...fresh].map(id => by.get(id));
  }
  // As que entram no show.
  list(songs) { return this.all(songs).filter(s => !this.off.has(s.id)); }
  setIn(id, on) { if (on) this.off.delete(id); else this.off.add(id); this.save(); }
  // Sobe ou desce uma música na ordem.
  move(songs, id, dir) {
    const ids = this.all(songs).map(s => s.id), i = ids.indexOf(id), j = i + dir;
    if (i < 0 || j < 0 || j >= ids.length) return false;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    this.order = ids; this.save();
    return true;
  }
  // Preset da música: o escolhido à mão (0 = nenhum, de propósito) ou, sem escolha, o de mesmo nome na Nano.
  presetOf(song, names) {
    const own = this.preset[song.id];
    if (Number.isInteger(own) && own >= 0 && own <= 64) return own;
    return song.preset || matchPreset(song.title, names); // `preset` no pacote: só as músicas de demonstração
  }
  chosen(id) { return Number.isInteger(this.preset[id]); }
  // n = 1-64, 0 = nenhum, null = volta ao automático (pelo nome).
  setPreset(id, n) { if (n === null) delete this.preset[id]; else this.preset[id] = n; this.save(); }
  setAt(id) { if (id !== this.at) { this.at = id; this.save(); } }
  reset() { this.order = []; this.off = new Set(); this.preset = {}; this.save(); }
}

// ---------- pacote protegido ----------
// Arquivo = 4 letras "NSC1" + 12 bytes de IV + o JSON cifrado com AES-GCM. A chave (32 bytes) anda em base64url.
const MAGIC = [0x4e, 0x53, 0x43, 0x31];
const b64 = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = text => Uint8Array.from(atob(String(text).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
export const newKey = () => b64(crypto.getRandomValues(new Uint8Array(32)));
const importKey = key => {
  const raw = unb64(key);
  if (raw.length !== 32) throw new Error('chave com tamanho errado');
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
};
export async function sealPack(pack, key) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await importKey(key), new TextEncoder().encode(JSON.stringify(pack))));
  const out = new Uint8Array(4 + 12 + data.length);
  out.set(MAGIC); out.set(iv, 4); out.set(data, 16);
  return out;
}
// Abre o pacote. Chave errada ou arquivo mexido: erro (o AES-GCM confere).
export async function openPack(buffer, key) {
  const all = new Uint8Array(buffer);
  if (all.length < 32 || MAGIC.some((c, i) => all[i] !== c)) throw new Error('não é um pacote de cifras');
  const data = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.slice(4, 16) }, await importKey(key), all.slice(16));
  const pack = JSON.parse(new TextDecoder().decode(data));
  if (!Array.isArray(pack?.songs)) throw new Error('pacote sem músicas');
  return pack;
}

// Como a cifra cabe na tela. `font` é o tamanho que o Jota escolheu (A− / A+), `cols` a linha mais comprida da
// música e `ratio` a largura de uma letra da fonte de largura fixa (em relação ao tamanho).
// Música estreita: duas colunas lado a lado, a da direita continuando a da esquerda, se a letra não precisar
// encolher mais que uns 22%. Música larga: uma coluna, com a letra encolhida até a linha mais comprida caber.
// Tudo anda em linhas inteiras. `step` é quanto uma pisada rola: com duas colunas, uma coluna menos uma linha (a da
// direita vai para a esquerda, e a última linha da esquerda fica no topo: se era uma linha de acordes, não se
// separa da letra dela); com uma, a tela menos duas linhas, que ficam à vista para o olho se achar.
// `one: true` pede uma coluna só: é o que a tela usa quando a música não cabe inteira em duas (ver renderShow).
export function layout({ width, height, cols, font, ratio = 0.602, gap = 32, one = false }) {
  const fit = w => w / (Math.max(cols, 1) * ratio);
  const two = fit((width - gap) / 2);
  const views = !one && two >= font * 0.78 ? 2 : 1;
  const size = Math.max(11, Math.floor(Math.min(font, views === 2 ? two : fit(width)) * 2) / 2);
  const lineH = Math.round(size * 1.32);
  const rows = Math.max(3, Math.floor(height / lineH));
  return { views, size, lineH, rows, viewH: rows * lineH, step: Math.max(1, rows - (views === 2 ? 1 : 2)) * lineH };
}
// Até onde dá para rolar: o fim da música encosta no fim da última coluna.
export const maxScroll = (contentH, lay) => Math.max(0, Math.ceil((contentH - lay.views * lay.viewH) / lay.lineH)) * lay.lineH;

// ---------- rolagem automática ----------
// Pedido do Jota (18/12/2026): a página aprende o ritmo das pisadas de descer e continua rolando sozinha; pisar
// para cima ou para baixo corrige. Tudo em LINHAS (não depende do tamanho da letra) e sem relógio próprio: quem
// chama diz a hora, em milissegundos.
// - Aprender: três pisadas de DESCE (uma tela cada), com intervalos parecidos, dão o ritmo: as duas telas lidas
//   entre a primeira e a terceira, divididas pelo tempo. A terceira pisada já deixa a rolagem ligada.
// - Rolando: DESCE adianta `nudge` linhas e SOBE volta `nudge` linhas; o ritmo é refeito com essa diferença
//   (faltaram ou sobraram `nudge` linhas desde a última correção), mudando no máximo `turn` de cada vez.
// - `armed`: a música abriu com um ritmo já aprendido; a primeira pisada de DESCE vira a tela e liga a rolagem.
export const AUTO = { nudge: 4, minGap: 4000, maxGap: 240000, even: 1.6, minSpeed: 0.03, maxSpeed: 3, turn: 0.3 };
export class AutoScroll {
  constructor(speed = 0) {
    this.speed = speed > 0 ? Math.max(AUTO.minSpeed, Math.min(AUTO.maxSpeed, speed)) : 0; // linhas por segundo
    this.running = false; this.armed = this.speed > 0; this.taps = []; this.fixed = 0;
  }
  // Pisada: dir +1 desce, −1 sobe; `page` = linhas de uma tela. Devolve quantas linhas a cifra anda agora.
  step(dir, now, page) {
    if (this.running) {
      const dt = Math.max(AUTO.minGap, now - this.fixed) / 1000, want = this.speed + dir * AUTO.nudge / dt;
      this.speed = Math.max(AUTO.minSpeed, Math.min(AUTO.maxSpeed, Math.max(this.speed * (1 - AUTO.turn), Math.min(this.speed * (1 + AUTO.turn), want))));
      this.fixed = now;
      return dir * AUTO.nudge;
    }
    if (dir < 0) { this.taps = []; return -page; }
    if (this.armed) { this.armed = false; this.running = true; this.fixed = now; this.taps = []; return page; }
    this.taps.push({ t: now, page });
    if (this.taps.length > 3) this.taps.shift();
    if (this.taps.length === 3) {
      const [a, b, c] = this.taps, g1 = b.t - a.t, g2 = c.t - b.t, ok = g => g >= AUTO.minGap && g <= AUTO.maxGap;
      if (ok(g1) && ok(g2) && Math.max(g1, g2) / Math.min(g1, g2) <= AUTO.even) {
        this.speed = Math.max(AUTO.minSpeed, Math.min(AUTO.maxSpeed, (b.page + c.page) / ((c.t - a.t) / 1000)));
        this.running = true; this.fixed = now; this.taps = [];
      }
    }
    return page;
  }
  // Quantas pisadas do ritmo já valem (0 a 2): a tela mostra enquanto aprende.
  learned(now) {
    const t = this.taps;
    if (this.running || !t.length || now - t[t.length - 1].t > AUTO.maxGap) return 0;
    if (t.length === 1) return 1;
    const g = t[t.length - 1].t - t[t.length - 2].t;
    return g >= AUTO.minGap && g <= AUTO.maxGap ? 2 : 1;
  }
  // Pausa ou continua. Sem ritmo aprendido não há o que ligar: devolve 'unknown'.
  toggle(now) {
    this.armed = false; this.taps = [];
    if (this.running) { this.running = false; return 'paused'; }
    if (!this.speed) return 'unknown';
    this.running = true; this.fixed = now;
    return 'running';
  }
  stop() { this.running = false; this.taps = []; } // fim da música
  // Linhas que a cifra anda sozinha em `ms`.
  advance(ms) { return this.running ? this.speed * ms / 1000 : 0; }
}

// ---------- demonstração ----------
// Músicas de mentira para ver o modo sem as cifras da banda: letra e acordes inventados aqui, marcados DEMO.
const demoSong = (n, tom, lines) => ({
  id: `demo-${n}`, title: `Música de exemplo ${n}`, demo: true, preset: n, cols: 44, lines: lines * 12,
  blocks: [{ intro: true, html: `<b class="sec">Intro</b>\n<b class="ch">${tom[0]}</b>  <b class="ch">${tom[1]}</b>  <b class="ch">${tom[2]}</b>  <b class="ch">${tom[3]}</b>\n<i class="s2">212</i> <i class="s3">314</i> <i class="s1">112</i>` }]
    .concat(Array.from({ length: lines }, (_, k) => ({ intro: false, html:
      `<b class="sec">${k % 3 === 2 ? 'Refrão' : 'Parte ' + (k + 1 - Math.floor(k / 3))}</b>${k === 2 ? ' <em>(DEMO: letra e acordes inventados)</em>' : ''}\n`
      + `<b class="ch">${tom[0]}</b>              <b class="ch">${tom[1]}</b>\nEsta linha é só um exemplo de letra\n`
      + `      <b class="ch">${tom[2]}</b>               <b class="ch">${tom[3]}</b>\nPara ver a cifra de ${n} rolando na tela\n`
      + `<b class="ch">${tom[1]}</b>          <b class="ch">${tom[0]}</b>\nPise o botão e ela desce mais\n`
      + `    <b class="ch">${tom[3]}</b>            <b class="ch">${tom[2]}</b>\nAté chegar no fim da música` }))),
});
export const DEMO_PACK = { v: 1, demo: true, songs: [demoSong(1, ['E', 'C#m', 'A', 'B'], 7), demoSong(2, ['Am', 'D', 'G', 'Em'], 5), demoSong(3, ['C', 'G/B', 'Am', 'F'], 9), demoSong(4, ['D', 'Bm', 'G', 'A7'], 4)] };
