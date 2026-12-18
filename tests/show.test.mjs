// Modo Violeta: leitura da cifra, música × preset, repertório, pacote cifrado e como a cifra cabe na tela.
// A cifra dos testes é inventada (as da banda não ficam abertas no repositório).
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCifra, norm, slug, matchPreset, Setlist, sealPack, openPack, newKey, layout, maxScroll, DEMO_PACK, AutoScroll, AUTO } from '../js/show.js';

function store() {
  const data = {};
  return { data, getItem: k => data[k] ?? null, setItem: (k, v) => { data[k] = String(v); } };
}

const FILE = `<!doctype html><html><head><title>x</title><style>.block { white-space: pre; }</style></head><body>
<h1>Canção de Teste</h1>
<div class="intro-box"><div class="block"><strong class="intro-label">Intro</strong>
<strong class="chord">E</strong>  <strong class="chord">C#m</strong>
<span class="str-B">212</span>&gt;<span class="str-e">112</span></div></div>
<div class="block"><strong>Primeira Parte</strong> <em>(só voz)</em>
<strong class="chord">A</strong>          <strong class="chord">B7</strong>
Letra d&#x27;água &amp; sal <script>alert(1)</script><img src=x onerror=alert(2)>
segunda linha</div>
<div class="block">   </div>
</body></html>`;

test('cifra: título, partes, intro, acordes, cordas e nada além disso', () => {
  const c = parseCifra(FILE, 'outro nome');
  assert.equal(c.title, 'Canção de Teste');
  assert.equal(c.blocks.length, 2, 'a parte vazia não entra');
  assert.deepEqual(c.blocks.map(b => b.intro), [true, false]);
  assert.equal(c.blocks[0].html, '<b class="sec">Intro</b>\n<b class="ch">E</b>  <b class="ch">C#m</b>\n<i class="s2">212</i>&gt;<i class="s1">112</i>');
  assert.match(c.blocks[1].html, /^<b class="sec">Primeira Parte<\/b> <em>\(só voz\)<\/em>\n<b class="ch">A<\/b> {10}<b class="ch">B7<\/b>\n/);
  assert.match(c.blocks[1].html, /Letra d'água &amp; sal alert\(1\)\nsegunda linha$/, 'entidades viram letra; marcas desconhecidas somem');
  for (const b of c.blocks) assert.doesNotMatch(b.html, /<(?!\/?(b|i|em|span)[ >])/, 'só as marcas da cifra');
  assert.doesNotMatch(c.blocks[1].html, /onerror|<script|<img/);
  assert.equal(c.lines, 7);
  assert.equal(c.cols, [...'Letra d\'água & sal alert(1)'].length);
});

test('cifra: sem <h1> usa o nome do arquivo; arquivo sem partes vira uma parte por parágrafo', () => {
  const c = parseCifra('<body>Am  G\nprimeira\n\nF  C\nsegunda</body>', 'Sem Título');
  assert.equal(c.title, 'Sem Título');
  assert.deepEqual(c.blocks.map(b => b.html), ['Am  G\nprimeira', 'F  C\nsegunda']);
});

test('nomes: acento, maiúscula e pontuação não contam', () => {
  assert.equal(norm('Último Romance!'), 'ultimoromance');
  assert.equal(slug('Casa pré-fabricada'), 'casa-pre-fabricada');
  const names = ['Clean', 'ULTIMO ROMANCE', 'Sentimental 2', 'O Vento', 'Todo carnaval tem', ''];
  assert.equal(matchPreset('Último Romance', names), 2);
  assert.equal(matchPreset('Sentimental', names), 3, 'preset com complemento no nome');
  assert.equal(matchPreset('Todo carnaval tem seu fim', names), 5, 'nome de preset cortado');
  assert.equal(matchPreset('O Vencedor', names), 0);
  assert.equal(matchPreset('Ovo', ['O Vento']), 0, 'pedaço curto não vale');
  assert.equal(matchPreset('O Vento', null), 0);
});

test('repertório: ordem, quem fica de fora, preset pelo nome ou escolhido, e o que fica guardado', () => {
  const songs = [{ id: 'b', title: 'Beta' }, { id: 'a', title: 'Alfa' }, { id: 'c', title: 'Gama' }];
  const st = store(), s = new Setlist(st);
  assert.deepEqual(s.list(songs).map(x => x.id), ['a', 'b', 'c'], 'sem ordem escolhida: alfabética');
  assert.ok(s.move(songs, 'c', -1));
  assert.ok(!s.move(songs, 'a', -1), 'a primeira não sobe');
  s.setIn('b', false);
  assert.deepEqual(s.list(songs).map(x => x.id), ['a', 'c']);
  assert.deepEqual(s.all(songs).map(x => x.id), ['a', 'c', 'b']);
  const names = ['Gama', 'Outra', 'Alfa'];
  assert.equal(s.presetOf(songs[1], names), 3);
  s.setPreset('a', 7);
  assert.equal(s.presetOf(songs[1], names), 7, 'o escolhido à mão vale mais que o nome');
  s.setPreset('c', 0);
  assert.equal(s.presetOf(songs[2], names), 0, 'sem preset, de propósito');
  s.setAt('c');
  const again = new Setlist(st);
  assert.deepEqual(again.list(songs).map(x => x.id), ['a', 'c']);
  assert.equal(again.presetOf(songs[1], names), 7);
  assert.equal(again.at, 'c');
  again.setPreset('a', null);
  assert.equal(again.presetOf(songs[1], names), 3, 'de volta ao nome');
  // música nova no pacote entra no fim; música que saiu do pacote some da lista
  assert.deepEqual(again.all([{ id: 'c', title: 'Gama' }, { id: 'z', title: 'Zeta' }, { id: 'd', title: 'Delta' }]).map(x => x.id), ['c', 'd', 'z']);
  again.reset();
  assert.deepEqual(new Setlist(st).list(songs).map(x => x.id), ['a', 'b', 'c']);
});

test('pacote: só abre com a chave certa e sem ter sido mexido', async () => {
  const key = newKey(), pack = { v: 1, songs: [{ id: 'x', title: 'Segredo', blocks: [{ intro: false, html: 'letra' }] }] };
  assert.match(key, /^[\w-]{43}$/);
  const sealed = await sealPack(pack, key);
  assert.ok(!Buffer.from(sealed).toString('latin1').includes('Segredo'), 'nada legível no arquivo');
  assert.deepEqual(await openPack(sealed, key), pack);
  assert.deepEqual(await openPack(sealed.buffer, key), pack);
  await assert.rejects(openPack(sealed, newKey()));
  const bent = sealed.slice(); bent[bent.length - 1] ^= 1;
  await assert.rejects(openPack(bent, key));
  await assert.rejects(openPack(new Uint8Array(64), key), /pacote/);
  await assert.rejects(openPack(sealed, 'curta'));
});

test('tela: duas colunas para música estreita, uma para larga, sempre em linhas inteiras', () => {
  const narrow = layout({ width: 1158, height: 590, cols: 38, font: 22 });
  assert.equal(narrow.views, 2);
  assert.equal(narrow.size, 22);
  assert.equal(narrow.viewH, narrow.rows * narrow.lineH);
  assert.ok(narrow.viewH <= 590);
  assert.equal(narrow.step, (narrow.rows - 1) * narrow.lineH, 'uma coluna menos uma linha');
  const mid = layout({ width: 1158, height: 590, cols: 50, font: 22 });
  assert.equal(mid.views, 2, 'encolhe um pouco para caber em duas');
  assert.ok(mid.size < 22 && mid.size >= 22 * 0.78);
  const wide = layout({ width: 1158, height: 590, cols: 82, font: 22 });
  assert.equal(wide.views, 1);
  assert.ok(wide.size * 0.602 * 82 <= 1158, 'a linha mais comprida cabe');
  assert.equal(wide.step, (wide.rows - 2) * wide.lineH, 'a tela menos duas linhas');
  const big = layout({ width: 1158, height: 590, cols: 38, font: 34 });
  assert.equal(big.views, 1, 'letra grande: uma coluna');
  // rolagem: nada a rolar se cabe; senão o fim encosta no fim da última coluna
  assert.equal(maxScroll(narrow.viewH * 2, narrow), 0);
  assert.equal(maxScroll(narrow.viewH * 2 + 1, narrow), narrow.lineH);
  assert.equal(maxScroll(wide.viewH + 10 * wide.lineH, wide), 10 * wide.lineH);
});

test('demonstração: músicas de mentira, marcadas, cada uma com o seu preset', () => {
  assert.ok(DEMO_PACK.demo);
  const s = new Setlist(store());
  assert.deepEqual(s.list(DEMO_PACK.songs).map(x => s.presetOf(x, ['Clean Strat'])), [1, 2, 3, 4]);
  for (const song of DEMO_PACK.songs) assert.ok(song.demo && song.blocks.some(b => b.html.includes('DEMO')));
});

test('cifra: `one` pede uma coluna só, com a letra do tamanho escolhido', () => {
  const two = layout({ width: 1158, height: 590, cols: 38, font: 22 }), one = layout({ width: 1158, height: 590, cols: 38, font: 22, one: true });
  assert.equal(two.views, 2);
  assert.equal(one.views, 1);
  assert.equal(one.size, 22);
  assert.equal(one.step, (one.rows - 2) * one.lineH);
});

test('rolagem automática: três pisadas no mesmo ritmo ligam a rolagem nesse ritmo', () => {
  const a = new AutoScroll();
  assert.equal(a.step(+1, 0, 18), 18);
  assert.equal(a.learned(1000), 1);
  assert.equal(a.step(+1, 30000, 18), 18);
  assert.equal(a.learned(31000), 2);
  assert.equal(a.running, false);
  assert.equal(a.step(+1, 60000, 18), 18);      // a terceira ainda vira a tela, e a rolagem continua sozinha
  assert.equal(a.running, true);
  assert.ok(Math.abs(a.speed - 36 / 60) < 1e-9); // duas telas de 18 linhas em 60 s
  assert.ok(Math.abs(a.advance(1000) - 0.6) < 1e-9);
});

test('rolagem automática: pisadas rápidas ou desiguais não viram ritmo; subir apaga a contagem', () => {
  const fast = new AutoScroll();
  fast.step(+1, 0, 18); fast.step(+1, 800, 18); fast.step(+1, 1600, 18);
  assert.equal(fast.running, false);
  const uneven = new AutoScroll();
  uneven.step(+1, 0, 18); uneven.step(+1, 10000, 18); uneven.step(+1, 40000, 18);
  assert.equal(uneven.running, false);
  uneven.step(+1, 70000, 18); // as três últimas (10 s, 40 s, 70 s) têm intervalos iguais
  assert.equal(uneven.running, true);
  const up = new AutoScroll();
  up.step(+1, 0, 18); up.step(+1, 20000, 18);
  assert.equal(up.step(-1, 30000, 18), -18);
  up.step(+1, 40000, 18);
  assert.equal(up.running, false);
  assert.equal(up.advance(1000), 0);
});

test('rolagem automática: rolando, a pisada corrige a posição e refaz o ritmo, sem saltos grandes', () => {
  const a = new AutoScroll(0.5);
  assert.equal(a.armed, true);
  assert.equal(a.step(+1, 1000, 18), 18); // ritmo já aprendido: a primeira pisada vira a tela e liga
  assert.equal(a.running, true);
  assert.equal(a.step(+1, 41000, 18), AUTO.nudge); // 40 s depois faltaram 4 linhas
  assert.ok(Math.abs(a.speed - 0.6) < 1e-9);
  assert.equal(a.step(-1, 61000, 18), -AUTO.nudge); // 20 s depois sobraram 4: 0,6 − 0,2
  assert.ok(Math.abs(a.speed - 0.42) < 1e-9);      // mas no máximo 30% de cada vez
  for (let k = 0; k < 40; k++) a.step(-1, 62000 + k * 100, 18);
  assert.equal(a.speed, AUTO.minSpeed);            // nunca para nem anda para trás
  assert.equal(a.toggle(70000), 'paused');
  assert.equal(a.advance(1000), 0);
  assert.equal(a.step(+1, 71000, 18), 18);          // pausada, a pisada volta a virar a tela
  assert.equal(a.toggle(72000), 'running');
  assert.equal(new AutoScroll().toggle(0), 'unknown');
});
