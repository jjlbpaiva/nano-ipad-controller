// Ligação com uma Nano falsa: queda, reconexão e resposta lenta. Nada aqui fala com o aparelho.
import test from 'node:test';
import assert from 'node:assert/strict';
import { NanoBle } from '../js/nano.js';
import { Chocolate } from '../js/chocolate.js';
import { isIos, pick, explain, recall } from '../js/ble.js';
import { MIDI_SERVICE } from '../js/blemidi.js';
import { MSG, Reassembler, parseState } from '../js/protocol.js';

globalThis.localStorage ??= { setItem() {}, getItem() { return null; }, removeItem() {} };
const wait = ms => new Promise(r => setTimeout(r, ms));

function fakeNano({ gap = 1, connectMs = 1, stuck = () => false } = {}) {
  const enc = new TextEncoder(), pay = [];
  for (let i = 0; i < 64; i++) { const b = enc.encode('Preset ' + i); pay.push(0x92, 1, b.length + 2, 0x0a, b.length, ...b); }
  const msg = [...pay, MSG.StateResponse, 0, 0, 0], packets = [];
  for (let i = 0; i < msg.length; i += 200) packets.push(msg.slice(i, i + 200));
  const notify = new EventTarget();
  notify.startNotifications = async () => {};
  const stats = { writes: 0, connects: 0, types: [] };
  const write = { writeValueWithResponse: async f => {
    stats.writes++;
    stats.types.push(f[f.length - 4]);
    if (stuck(stats.writes)) return new Promise(() => {}); // o navegador nunca responde a esta escrita
    (async () => {
      for (let i = 0; i < packets.length; i++) {
        await wait(gap);
        const flags = (i ? 0 : 0x40) | (i === packets.length - 1 ? 0x80 : 0);
        notify.value = new DataView(Uint8Array.from([packets[i].length, flags, ...packets[i]]).buffer);
        notify.dispatchEvent(new Event('characteristicvaluechanged'));
      }
    })();
  } };
  const service = { getCharacteristic: async u => (u.includes('c305') ? notify : write) };
  const device = new EventTarget();
  device.id = 'fake';
  device.gatt = {
    connect: async () => { stats.connects++; await wait(connectMs); return { getPrimaryService: async () => service }; },
    disconnect() {},
  };
  return { device, stats };
}

test('reconectar não duplica os pacotes da Nano', async () => {
  const { device, stats } = fakeNano();
  const n = new NanoBle({ settle: 5 });
  n.use(device);
  await wait(150);
  assert.equal(n.status, 'synced');
  for (let k = 0; k < 2; k++) {
    n.state.namesLoaded = false;
    device.dispatchEvent(new Event('gattserverdisconnected'));
    await wait(150);
    assert.equal(n.status, 'synced');
  }
  assert.equal(stats.writes, 3); // um pedido por ligação, sem repetições
  assert.equal(n.state.names[63], 'Preset 63');
  n.forget();
});

test('escrita que o navegador nunca responde não prende as seguintes', async () => {
  const { device, stats } = fakeNano({ stuck: n => n === 2 });
  const n = new NanoBle({ settle: 5, write: 30 });
  const notes = [];
  n.on('note', m => notes.push(m));
  n.use(device);
  await wait(150);
  assert.equal(n.status, 'synced');
  n.send(MSG.Bypass, [0x08, 0x01]);   // esta fica sem resposta
  n.send(MSG.TunerMode, [0x20, 0x00]);
  await wait(10);
  assert.deepEqual(stats.types, [MSG.StateRequest, MSG.Bypass]); // a seguinte espera a vez dela
  await wait(80);
  assert.deepEqual(stats.types, [MSG.StateRequest, MSG.Bypass, MSG.TunerMode]); // e vai, passado o limite
  assert.equal(notes.length, 1);
  assert.match(notes[0], /sem resposta/);
  n.forget();
});

test('pedido feito antes da queda não é mandado na ligação seguinte', async () => {
  const { device, stats } = fakeNano({ stuck: n => n === 2 });
  const n = new NanoBle({ settle: 5, write: 120 });
  n.use(device);
  await wait(150);
  n.send(MSG.Bypass, [0x08, 0x01]);   // presa: a ligação cai com ela no ar
  n.send(MSG.TunerMode, [0x20, 0x01]); // na fila, atrás dela
  await wait(10);
  n.state.namesLoaded = false;
  device.dispatchEvent(new Event('gattserverdisconnected'));
  await wait(300); // reconectou, e o limite da escrita presa já venceu
  assert.equal(n.status, 'synced');
  assert.ok(!stats.types.includes(MSG.TunerMode), 'o pedido velho não pode chegar à Nano depois de reconectar');
  n.send(MSG.TunerMode, [0x20, 0x00]); // um pedido novo vai normalmente
  await wait(20);
  assert.equal(stats.types[stats.types.length - 1], MSG.TunerMode);
  n.forget();
});

test('escolher a mesma Nano de novo não duplica o aviso de queda', async () => {
  const { device } = fakeNano();
  const n = new NanoBle();
  n.use(device); n.use(device);
  await wait(150);
  let drops = 0;
  const original = n.rx;
  n.on('drop', () => drops++);
  device.dispatchEvent(new Event('gattserverdisconnected'));
  assert.equal(drops, 1);
  assert.notEqual(n.rx, original);
  n.forget();
});

test('estado completo do tamanho real: 21 pacotes, mais de 10 KB', () => {
  // Na Nano do Jota (17/12/2026) o estado completo vem em 21 pacotes de até 512 bytes: [FE 41] no primeiro,
  // com o bit 0 do segundo byte fazendo parte do tamanho.
  const enc = new TextEncoder(), pay = [];
  for (let i = 0; i < 64; i++) { const b = enc.encode('Preset ' + i); pay.push(0x92, 1, b.length + 2, 0x0a, b.length, ...b); }
  while (pay.length < 10500) { pay.push(0x8a, 1, 100, ...Array(100).fill(0x41)); } // campo 17, que a página não usa
  const msg = [...pay, MSG.StateResponse, 0, 0, 0], rx = new Reassembler();
  let out = null, packets = 0;
  for (let i = 0; i < msg.length; i += 510) {
    const part = msg.slice(i, i + 510);
    const flags = (i ? 0 : 0x40) | (i + 510 >= msg.length ? 0x80 : 0) | (part.length >> 8);
    out = rx.push(Uint8Array.from([part.length & 0xff, flags, ...part]));
    packets++;
  }
  assert.equal(packets, 21);
  assert.equal(out?.type, MSG.StateResponse);
  const s = parseState(out.payload);
  assert.equal(s.complete, true);
  assert.equal(s.names[63], 'Preset 63');
});

test('Chocolate: desconectar pela página não reconecta sozinho, e dá para conectar de novo', async () => {
  let connects = 0, disconnects = 0;
  const ch = new EventTarget(); ch.startNotifications = async () => {};
  const device = new EventTarget(); device.id = 'choc';
  device.gatt = {
    connect: async () => { connects++; return { getPrimaryService: async () => ({ getCharacteristic: async () => ch }) }; },
    disconnect() { disconnects++; device.dispatchEvent(new Event('gattserverdisconnected')); },
  };
  const c = new Chocolate();
  let presses = 0;
  c.on('press', () => presses++);
  c.use(device); await wait(10);
  assert.equal(c.status, 'connected');
  c.forget(); await wait(10);
  assert.equal(c.status, 'disconnected');
  assert.deepEqual([connects, disconnects], [1, 1]);
  c.use(device); await wait(10);
  assert.equal(c.status, 'connected');
  ch.value = new DataView(Uint8Array.from([0x80, 0x80, 0xb0, 20, 127]).buffer);
  ch.dispatchEvent(new Event('characteristicvaluechanged'));
  assert.equal(presses, 1);
  c.forget();
});

test('as listas mostram só o aparelho certo, pelo nome', async () => {
  const calls = [];
  const old = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const nope = Object.assign(new Error('cancelado'), { name: 'NotFoundError' });
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { bluetooth: { requestDevice: async o => { calls.push(o); throw nope; } } } });
  try {
    await assert.rejects(new NanoBle().choose(), { name: 'NotFoundError' });
    await assert.rejects(new Chocolate().choose(), { name: 'NotFoundError' });
  } finally { if (old) Object.defineProperty(globalThis, 'navigator', old); else delete globalThis.navigator; }
  assert.equal(calls.length, 2); // cancelar não abre outra lista
  const shows = (o, name) => o.filters.some(f => f.namePrefix && name.startsWith(f.namePrefix));
  const [nano, choc] = calls;
  assert.ok(shows(nano, 'Neural DSP Nano Cortex'));
  assert.ok(shows(choc, 'FootCtrlPlus')); // ele não anuncia o serviço MIDI
  for (const other of ['GT-1000', 'MX KEYS S', 'Mouse do Jota']) assert.ok(!shows(nano, other) && !shows(choc, other));
  assert.ok(!shows(nano, 'FootCtrlPlus') && !shows(choc, 'Neural DSP Nano Cortex'));
});

test('Chocolate: reconecta depois de uma queda, mesmo se o navegador engolir a conexão', async () => {
  const ch = new EventTarget(); ch.startNotifications = async () => {};
  const server = { getPrimaryService: async () => ({ getCharacteristic: async () => ch }) };
  const device = new EventTarget(); device.id = 'choc';
  let connects = 0, droppedAt = 0, gap = null;
  device.gatt = {
    connect() {
      connects++;
      if (connects === 2) { gap = Date.now() - droppedAt; return new Promise(() => {}); } // nunca responde
      return Promise.resolve(server);
    },
    disconnect() {},
  };
  const c = new Chocolate({ settle: 30, connect: 50 });
  c.use(device); await wait(10);
  assert.equal(c.status, 'connected');
  droppedAt = Date.now();
  device.dispatchEvent(new Event('gattserverdisconnected'));
  assert.equal(c.status, 'searching');
  await wait(250);
  assert.ok(gap >= 25, 'espera o navegador encerrar a conexão antiga');
  assert.equal(c.status, 'connected');
  assert.equal(connects, 3);
  c.forget();
});

test('Nano: volta depois de uma queda, mesmo se o navegador engolir a conexão, sem mostrar erro', async () => {
  const { device } = fakeNano();
  const real = device.gatt.connect.bind(device.gatt);
  let connects = 0, droppedAt = 0, gap = null, fails = 0;
  device.gatt.connect = () => {
    connects++;
    if (connects === 2) { gap = Date.now() - droppedAt; return new Promise(() => {}); } // nunca responde
    return real();
  };
  const n = new NanoBle({ settle: 30, connect: 50 });
  n.on('fail', () => fails++);
  n.use(device); await wait(150);
  assert.equal(n.status, 'synced');
  droppedAt = Date.now();
  device.dispatchEvent(new Event('gattserverdisconnected'));
  await wait(400);
  assert.ok(gap >= 25, 'espera o navegador encerrar a conexão antiga');
  assert.equal(n.status, 'synced');
  assert.equal(connects, 3);
  assert.equal(fails, 0);
  n.forget();
});

// O Chrome no Mac esquece o aparelho 3 minutos depois do último anúncio e recusa connect() até uma nova busca.
function forgetful(device, real) {
  const s = { known: true, tries: 0 };
  device.gatt.connect = async () => {
    s.tries++;
    if (!s.known) throw Object.assign(new Error('Bluetooth Device is no longer in range.'), { name: 'NetworkError' });
    return real();
  };
  return s;
}
const drop = d => d.dispatchEvent(new Event('gattserverdisconnected'));
const fakeChocolate = () => {
  const ch = new EventTarget(); ch.startNotifications = async () => {};
  const device = new EventTarget(); device.id = 'choc'; device.gatt = { disconnect() {} };
  return { device, real: async () => ({ getPrimaryService: async () => ({ getCharacteristic: async () => ch }) }) };
};

test('aparelho esquecido pelo navegador: pede um toque e volta depois da lista', async () => {
  const nano = fakeNano(), choc = fakeChocolate();
  const cases = [
    [new NanoBle({ settle: 10 }), nano.device, nano.device.gatt.connect, 'synced'],
    [new Chocolate({ settle: 10 }), choc.device, choc.real, 'connected'],
  ];
  for (const [c, device, real, ok] of cases) {
    const s = forgetful(device, real);
    c.use(device); await wait(150);
    assert.equal(c.status, ok); assert.equal(c.needsTap, false);
    s.known = false; drop(device); await wait(60);
    assert.equal(c.needsTap, true);
    s.known = true; c.use(device); await wait(150); // a lista fez uma busca
    assert.equal(c.status, ok); assert.equal(c.needsTap, false);
    c.forget();
  }
});

test('aparelho esquecido, com watchAdvertisements: volta sem toque', async () => {
  const { device, real } = fakeChocolate(), s = forgetful(device, real);
  let watching = 0;
  device.watchAdvertisements = async ({ signal }) => {
    watching++; signal.addEventListener('abort', () => watching--);
    setTimeout(() => { s.known = true; device.dispatchEvent(new Event('advertisementreceived')); }, 40);
  };
  const c = new Chocolate({ settle: 10 });
  let asked = false; c.on('change', () => { asked ||= c.needsTap; });
  c.use(device); await wait(20);
  s.known = false; drop(device); await wait(150);
  assert.equal(c.status, 'connected');
  assert.equal(asked, false); assert.equal(watching, 0);
  c.forget();
});

test('no iPad a lista mostra todos os aparelhos; no Mac, só o certo', async () => {
  const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)';
  assert.equal(isIos({ userAgent: mac, maxTouchPoints: 0 }), false);
  assert.equal(isIos({ userAgent: mac, maxTouchPoints: 5 }), true);
  assert.equal(isIos({ userAgent: 'Mozilla/5.0 (iPad; CPU OS 18_0) Bluefy/3.8', maxTouchPoints: 5 }), true);
  const old = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const ask = async maxTouchPoints => {
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { userAgent: mac, maxTouchPoints, bluetooth: { requestDevice: async o => o } } });
    try { return await pick([{ namePrefix: 'X' }], ['s']); }
    finally { if (old) Object.defineProperty(globalThis, 'navigator', old); else delete globalThis.navigator; }
  };
  assert.deepEqual(await ask(5), { acceptAllDevices: true, optionalServices: ['s'] });
  assert.deepEqual(await ask(0), { filters: [{ namePrefix: 'X' }], optionalServices: ['s'] });
  assert.equal(explain(2), 'código 2');
  assert.equal(explain({}), 'erro sem mensagem');
  assert.equal(explain(new TypeError('x')), 'TypeError: x');
});

test('Chocolate no iPad: cada lista fechada leva à próxima busca, e a que funcionou fica', async () => {
  const asked = [], labels = [], { device, real } = fakeChocolate();
  device.name = 'FootCtrlPlus';
  device.gatt.connect = real;
  let found = false;
  const old = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { userAgent: 'iPad', bluetooth: {
    requestDevice: async o => { asked.push(o); if (!found) throw Object.assign(new Error('x'), { name: 'NotFoundError' }); return device; } } } });
  try {
    const c = new Chocolate(); c.on('search', n => labels.push(n));
    for (let i = 0; i < 5; i++) await assert.rejects(c.choose());
    found = true; await c.choose(); await c.choose();
    assert.deepEqual(labels, [1, 2, 1, 2, 1, 2, 2]);
    assert.ok(asked.every(o => o.acceptAllDevices && !o.filters));
    assert.ok(asked[0].optionalServices.includes(MIDI_SERVICE)); // sem ele o navegador pode negar a leitura dos botões
    asked.length = 0;
    const n = new NanoBle();
    assert.equal(await n.choose(), device); // escolhido na lista da Nano: devolvido, sem virar Nano
    assert.equal(n.device, null);
    c.search = 1; await c.choose();
    assert.deepEqual(asked[1], asked[0]); // o segundo pedido é idêntico ao da Nano
    await wait(10); assert.equal(c.status, 'connected'); c.forget();
  } finally { if (old) Object.defineProperty(globalThis, 'navigator', old); else delete globalThis.navigator; }
});

test('lembrar o aparelho depois de recarregar: pelo id, pelo nome, com lista atrasada ou sem suporte', async () => {
  const old = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const use = bluetooth => Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { bluetooth } });
  const nano = { id: 'a', name: 'Neural DSP Nano Cortex' }, choc = { id: 'b', name: 'FootCtrlPlus' }, quick = { gap: 5 };
  try {
    use({ getDevices: async () => [choc, nano] });
    assert.equal(await recall('a', ['X'], quick), nano);
    assert.equal(await recall('id-antigo', ['FootCtrl'], quick), choc);
    assert.equal(await recall(null, ['FootCtrl'], quick), null);
    let calls = 0;
    use({ getDevices: async () => { calls++; if (calls === 1) throw new Error('cedo'); return calls < 3 ? [] : [nano]; } });
    assert.equal(await recall('a', [], quick), nano);
    assert.equal(await recall('a', [], { ...quick, stop: () => true }), null);
    use({}); assert.equal(await recall('a', ['Neural'], quick), null);
  } finally { if (old) Object.defineProperty(globalThis, 'navigator', old); else delete globalThis.navigator; }
});

test('Bluefy recusa com código 2 depois de recarregar: procura o anúncio e conecta, Nano e Chocolate', async () => {
  for (const make of [() => new NanoBle({ settle: 5, connect: 200 }), () => new Chocolate({ settle: 5, connect: 200 })]) {
    let found = false, connects = 0, watches = 0;
    const ch = new EventTarget(); ch.startNotifications = async () => {}; ch.writeValueWithResponse = ch.writeValue = async () => {};
    const device = new EventTarget(); device.id = 'x';
    device.watchAdvertisements = () => { watches++; setTimeout(() => { found = true; device.dispatchEvent(new Event('advertisementreceived')); }, 10); return new Promise(() => {}); };
    device.gatt = { disconnect() {}, connect: async () => { connects++; if (!found) throw 2; return { getPrimaryService: async () => ({ getCharacteristic: async () => ch }) }; } };
    const x = make(), fails = [], notes = [];
    x.on('fail', (...a) => fails.push(a)); x.on('note', n => notes.push(n));
    x.use(device); await wait(60);
    assert.deepEqual([connects, watches], [2, 1]);
    assert.ok(['connected', 'syncing'].includes(x.status), x.status);
    assert.match(notes[0], /código 2.*apareceu/);
    if (x instanceof NanoBle) assert.equal(fails.length, 0); // sem aviso de erro na tela
    x.forget();
  }
});

test('Chocolate preso ao iPad: avisa, pede o aparelho de novo ao navegador e conecta nele', async () => {
  const { device: good, real } = fakeChocolate(); good.name = 'FootCtrlPlus'; good.gatt.connect = real;
  const stale = new EventTarget(); stale.id = good.id; stale.name = good.name;
  stale.watchAdvertisements = async () => {};
  stale.gatt = { disconnect() {}, connect: async () => { throw 2; } };
  const old = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { userAgent: 'iPad', bluetooth: { getDevices: async () => [good] } } });
  try {
    const c = new Chocolate({ settle: 5, connect: 50 });
    let held = 0; c.on('held', () => held++);
    c.use(stale); await wait(120);
    assert.equal(held, 1); assert.equal(c.device, good); assert.equal(c.status, 'connected'); c.forget();
  } finally { if (old) Object.defineProperty(globalThis, 'navigator', old); else delete globalThis.navigator; }
});
