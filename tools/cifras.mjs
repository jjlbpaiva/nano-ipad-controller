// Monta o pacote de cifras do modo Violeta: lê os HTML da banda e grava cifras/violeta.bin, cifrado.
//
//   node tools/cifras.mjs <pasta com os .html> [chave]
//
// Sem chave, cria uma nova e mostra. Com a chave de antes (ou CIFRAS_CHAVE no ambiente), o link que já está no
// iPad continua valendo. A chave NÃO vai para o repositório: quem a tem lê as cifras.
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, basename, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCifra, slug, sealPack, openPack, newKey } from '../js/show.js';

const [dir, given] = process.argv.slice(2);
if (!dir) { console.error('uso: node tools/cifras.mjs <pasta com os .html> [chave]'); process.exit(1); }
const key = given || process.env.CIFRAS_CHAVE || newKey();
const songs = readdirSync(dir).filter(f => /\.html?$/i.test(f)).sort((a, b) => a.localeCompare(b, 'pt-BR')).map(f => {
  const name = basename(f).replace(/\.html?$/i, '').normalize('NFC');
  const c = parseCifra(readFileSync(join(dir, f), 'utf8'), name);
  if (!c.blocks.length) throw new Error(`${f}: nenhuma parte de cifra encontrada`);
  return { id: slug(name), title: c.title.normalize('NFC'), cols: c.cols, lines: c.lines, blocks: c.blocks };
});
if (!songs.length) throw new Error('nenhum .html na pasta');
if (new Set(songs.map(s => s.id)).size !== songs.length) throw new Error('duas músicas com o mesmo nome');
const pack = { v: 1, made: new Date().toISOString().slice(0, 10), songs };
const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'cifras', 'violeta.bin');
mkdirSync(dirname(out), { recursive: true });
const sealed = await sealPack(pack, key);
if ((await openPack(sealed, key)).songs.length !== songs.length) throw new Error('o pacote não abriu de volta');
writeFileSync(out, sealed);
console.log(`${songs.length} músicas, ${sealed.length} bytes em cifras/violeta.bin`);
console.log(`linhas: ${Math.max(...songs.map(s => s.lines))} na mais longa; largura: ${Math.max(...songs.map(s => s.cols))} letras na mais larga`);
console.log(`chave: ${key}`);
