// Ajudas para reconectar por Web Bluetooth (usadas pela Nano e pelo Chocolate).
//
// O Chrome no Mac esquece um aparelho que não anuncia há 3 minutos (BluetoothAdapter::RemoveTimedOutDevices).
// Conectado, ele não anuncia; então, se cair depois disso, o Chrome o esquece em até meio segundo: cancela em
// silêncio uma conexão feita na hora (connect() nunca responde) e recusa as seguintes com "no longer in range".
// Só uma nova busca o traz de volta: watchAdvertisements(), se o navegador tiver, ou a lista, que exige um toque.
// Visto em 17/12/2026.

export const SETTLE_MS = 1000; // pausa depois da queda, para a resposta do navegador já ser a definitiva
export const sleep = ms => new Promise(r => setTimeout(r, ms));

export function within(promise, ms) {
  let t;
  const limit = new Promise((_, no) => { t = setTimeout(() => no(Object.assign(new Error(`sem resposta em ${ms / 1000} s`), { timeout: true })), ms); });
  return Promise.race([promise, limit]).finally(() => clearTimeout(t));
}

export const forgotten = e => e?.name === 'NetworkError' && /no longer in range/i.test(e.message || '');
export const canWatch = device => typeof device?.watchAdvertisements === 'function';

// Espera o aparelho anunciar de novo. Volta true se ele apareceu.
export async function seen(device, ms) {
  const stop = new AbortController();
  let heard;
  const advert = new Promise(yes => { heard = () => yes(true); device.addEventListener('advertisementreceived', heard); });
  try {
    await device.watchAdvertisements({ signal: stop.signal });
    return await within(advert, ms);
  } catch { return false; }
  finally { device.removeEventListener('advertisementreceived', heard); stop.abort(); }
}

// iPad/iPhone (Bluefy). O iPad se apresenta como Mac, mas com tela de toque.
export const isIos = (n = globalThis.navigator) => /iPad|iPhone|Bluefy/i.test(n?.userAgent || '') || (/Macintosh/.test(n?.userAgent || '') && n.maxTouchPoints > 1);

// Abre a lista. No Mac, só o aparelho certo. No iPad, todos: há relatos de lista vazia no Bluefy com filtro (17/12/2026).
export const pick = (filters, optionalServices) => navigator.bluetooth.requestDevice(
  isIos() ? { acceptAllDevices: true, optionalServices } : { filters, optionalServices });

// O Bluefy pode recusar com um número solto ou sem mensagem; aqui vira sempre um texto que dá para ler num print.
export const explain = e => (e && typeof e === 'object' ? [e.name, e.message].filter(Boolean).join(': ') || 'erro sem mensagem' : `código ${e}`);

// Procura, entre os aparelhos que o navegador ainda autoriza, o escolhido antes: pelo id e, se o id mudou, pelo nome.
// Logo depois de carregar a página a relação pode vir vazia, então tenta algumas vezes. `stop` desiste no meio.
export async function recall(id, prefixes, { tries = 5, gap = 1000, stop = () => false, log = () => {} } = {}) {
  if (!id) return null;
  if (typeof navigator.bluetooth?.getDevices !== 'function') { log('o navegador não tem getDevices'); return null; }
  for (let i = 0; i < tries && !stop(); i++) {
    if (i) await sleep(gap);
    try {
      const list = [...await within(navigator.bluetooth.getDevices(), 5000)];
      log(`lembrados (${i + 1}ª vez): ${list.length ? list.map(x => (x.name || 'sem nome') + (x.id === id ? ' [mesmo id]' : '')).join(', ') : 'nenhum'}`);
      const d = list.find(x => x.id === id) || list.find(x => prefixes.some(p => x.name?.startsWith(p)));
      if (d && !stop()) return d;
    } catch (e) { log('lembrados: ' + explain(e)); /* tenta de novo */ }
  }
  return null;
}
