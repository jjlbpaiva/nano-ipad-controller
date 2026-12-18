// O que mostrar de cada efeito na hora de escolher: uma descrição curta e o aparelho de verdade em que ele se baseia.
//
// `based`: só o que está na lista oficial da Neural DSP, coluna "based on"
// (https://neuraldsp.com/nano-cortex-device-list, lida em 16/12/2026 pelo projeto anterior; tabela em docs/09 de
// jjlbpaiva/midi-foot-controller). Modelo que não tem produto nessa lista fica sem referência: nada de palpite.
// `text`: descrição escrita aqui, pelo tipo do efeito e pelos controles que o modelo tem; não vem da Neural.
// Chave: o nome do modelo sem "(M)" / "(ST)" (versões mono e estéreo do mesmo efeito).
const INFO = {
  // overdrive, fuzz e boost
  'Chief BD2': ['Overdrive brilhante, que responde à força da palhetada.', 'BOSS BD-2'],
  'Chief OD1': ['Overdrive macio e simples, de dois controles.', 'BOSS OD-1'],
  'Exotic': ['Overdrive com cara de preamp, com graves e agudos separados.', 'Xotic BB Preamp'],
  'Exotic Bass Z Boost': ['Boost limpo para baixo, com graves e agudos.', 'Xotic RC Bass Booster'],
  'Exotic Z Boost': ['Boost limpo, com graves e agudos.', 'Xotic RC Booster'],
  'Facial Fuzz': ['Fuzz gordo, que limpa quando se abaixa o volume da guitarra.', 'Dunlop Fuzzface'],
  'Green 808': ['Overdrive de médios, bom para empurrar o amp.', 'Ibanez TS808'],
  'Microtubes B3K': ['Overdrive agressivo para baixo, com mistura do som limpo.', 'Darkglass Microtubes B3K'],
  'OD250': ['Overdrive seco e direto, de dois controles.', 'DOD Overdrive Preamp 250'],
  'Obsessive Drive': ['Overdrive aberto, do crunch leve à distorção.', 'Fulltone OCD'],
  'Rodent Drive': ['Distorção áspera, com um filtro que escurece o som.', 'ProCo Rat'],
  // equalizadores
  'Graphic 9': ['Equalizador gráfico de 9 bandas, com filtros de graves e agudos.', null],
  'Low-High Cut': ['Dois filtros: corta os graves de baixo e os agudos de cima.', null],
  'Parametric 3': ['Equalizador paramétrico de 3 bandas.', null],
  // compressores
  'Legendary 87': ['Compressor de estúdio rápido e com personalidade.', 'Universal Audio 1176'],
  'Opto Comp': ['Compressor óptico, suave.', null],
  'Solid State Comp': ['Compressor de mesa de estúdio, que "cola" o som.', 'SSL Bus'],
  'VCA Comp': ['Compressor VCA, limpo e preciso.', null],
  // filtros e wah
  'Envelope Filter': ['Filtro que abre com a força da palhetada (auto-wah).', null],
  'Love Meat': ['Filtro de envelope com muitas opções de gatilho e de filtro.', 'Lovetone Meatball'],
  'Bass Wah': ['Wah para baixo. O único controle é a posição do pedal.', null],
  'Bubba Wah': ['Wah. O único controle é a posição do pedal.', 'Dunlop Budda Budwah'],
  'Crying Clyde Wah': ['Wah. O único controle é a posição do pedal.', 'Dunlop Cry Baby Clyde McCoy'],
  'Crying Wah': ['Wah. O único controle é a posição do pedal.', 'Dunlop Cry Baby GCB-95'],
  // gate e utilitários
  'Adaptive Gate': ['Redutor de ruído de um controle só.', null],
  'Utility Gate': ['Noise gate completo: limiar, ataque, sustentação e soltura.', null],
  'Doubler': ['Dobra o som e abre para os lados.', null],
  'Volume': ['Controle de volume.', null],
  // pitch
  'Chief OC2': ['Oitavador: uma e duas oitavas abaixo.', 'BOSS OC-2'],
  'Poly Octaver': ['Oitava acima e oitava abaixo, também em acordes.', 'Electro-Harmonix POG'],
  'Transpose': ['Sobe ou desce a afinação em semitons.', null],
  'Wham': ['Pitch que desliza com a posição do pedal.', 'DigiTech Whammy'],
  // modulação
  'Chief CE2W': ['Chorus analógico quente.', 'BOSS CE-2W'],
  'Chief DC2W': ['Abre o som para os lados sem soar como chorus.', 'BOSS DC-2W Dimension'],
  'Chorus 229T': ['Chorus limpo, de rack.', 'TC Electronic TC-2290'],
  'Dream Chorus': ['Chorus com mais de um modo.', 'TC Electronic Dreamscape'],
  'MX Flanger': ['Flanger analógico clássico.', 'MXR Flanger M117R'],
  'MX Phase 95': ['Phaser simples, guiado pela velocidade.', 'MXR Phase 95'],
  'MX Vibe': ['Vibe: chorus e vibrato pulsantes.', 'MXR UniVibe'],
  'Tremolo': ['O volume sobe e desce no ritmo.', null],
  // delays
  'Analog Delay': ['Delay analógico, com modulação e saturação.', null],
  'Circular Delay': ['Delay de várias repetições espalhadas (multi-tap), com difusão.', null],
  'Digital Delay': ['Delay digital limpo, com modulação e controle de dinâmica.', null],
  'Dual Delay': ['Dois delays, um de cada lado, com tempos separados.', null],
  'Dual Reverse Delay': ['Dois delays que tocam as repetições ao contrário.', null],
  'Tape Delay': ['Delay de fita, com as oscilações da fita (wow e flutter).', null],
  // reverbs
  'Ambience': ['Ambiência curta, com tamanho ajustável.', null],
  'Blossom': ['Reverb que cresce devagar depois da nota.', 'modo Bloom do Strymon BigSky'],
  'Cave': ['Reverb de caverna.', null],
  'Hall': ['Reverb de salão.', null],
  'Mind Hall': ['Reverb de salão de estúdio clássico.', 'Lexicon 224'],
  'Modulated': ['Reverb com modulação na cauda.', null],
  'Room': ['Reverb de sala.', null],
  'Shimmer': ['Reverb com notas mais agudas somadas à cauda.', null],
};

export const infoKey = name => name.replace(/ \((M|ST)\)$/, '');
// { text, based } do modelo com esse nome; modelo sem entrada: tudo vazio.
export function fxInfo(name) {
  const row = INFO[infoKey(name || '')];
  return { text: row?.[0] || '', based: row?.[1] || null };
}
export const FX_INFO_KEYS = Object.keys(INFO);

// Nome do tipo de efeito, para a lista de escolha.
export const CAT_NAMES = { drive: 'DRIVE', comp: 'COMP', eq: 'EQ', filter: 'FILTRO', wah: 'WAH', gate: 'GATE', util: 'UTIL',
  pitch: 'PITCH', mod: 'MOD', delay: 'DELAY', reverb: 'REVERB' };
