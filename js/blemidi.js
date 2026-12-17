// BLE MIDI (especificação "MIDI over Bluetooth Low Energy" da MIDI Association / Apple).
// É assim que o M-Vave Chocolate fala por Bluetooth.

export const MIDI_SERVICE = '03b80e5a-ede8-4b33-a751-6ce34ec4c700';
export const MIDI_CHAR = '7772e5db-3868-4112-a1a9-f2669d106bf3';

function dataLength(status) {
  const hi = status & 0xf0;
  if (hi === 0xc0 || hi === 0xd0) return 1;
  if (hi >= 0x80 && hi <= 0xe0) return 2;
  if (status === 0xf1 || status === 0xf3) return 1;
  if (status === 0xf2) return 2;
  return 0;
}

// Um pacote: [cabeçalho] ([timestamp] status dados... | dados com running status)...
// Devolve as mensagens como arrays de bytes. SysEx é descartado (o Chocolate não precisa).
export function parseBleMidi(packet) {
  const d = packet instanceof Uint8Array ? packet : new Uint8Array(packet);
  const out = [];
  if (d.length < 2 || !(d[0] & 0x80)) return out;
  let i = 1, running = 0;
  while (i < d.length) {
    if (d[i] & 0x80) { // timestamp
      i++;
      if (i >= d.length) break;
      if (d[i] & 0x80) {
        const status = d[i++];
        if (status === 0xf0) { // SysEx: pula até o F7 (que vem depois de outro timestamp)
          while (i < d.length && d[i] !== 0xf7) i++;
          i++;
          continue;
        }
        if (status >= 0xf8) { out.push([status]); continue; } // tempo real: não muda o running status
        running = status;
      }
    }
    if (!running) { i++; continue; }
    const n = dataLength(running);
    if (i + n > d.length) break;
    const msg = [running];
    let bad = false;
    for (let k = 0; k < n; k++) { if (d[i + k] & 0x80) bad = true; msg.push(d[i + k]); }
    if (bad) { i++; continue; }
    i += n;
    out.push(msg);
    if (running >= 0xf0) running = 0;
  }
  return out;
}
