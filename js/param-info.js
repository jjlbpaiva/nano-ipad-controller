// O que cada parâmetro de efeito faz, para o editor de efeito (pedido do Jota, 19/12/2026: "estou parado em cima
// do parâmetro Smoothing, o que ele faz?").
//
// De onde vem: a Neural DSP não publica isso. O manual da Nano Cortex (neuraldsp.com/manual/nano-cortex, lido em
// 19/12/2026) só descreve os efeitos em geral, a lista de aparelhos só traz o "based on", e a Nano não manda
// texto nenhum por Bluetooth. Então o texto foi ESCRITO AQUI, pelo que cada controle faz nesse tipo de efeito (e,
// nos modelos baseados num aparelho da lista oficial, pelo que o controle de mesmo nome faz no aparelho original).
// Não é texto da Neural. Um "~" no começo marca explicação que é palpite pelo nome do controle: aparece na tela
// com "a conferir".
//
// Procura: pelo modelo (nome sem "(M)" / "(ST)"), depois pelo tipo do efeito, depois pelo nome do controle.
import { FX_MODELS } from './fx-models.js';
import { infoKey } from './fx-info.js';

const NAME = {
  'Mix': 'Mistura do efeito com o som direto: 0% é só o som direto, 100% é só o efeito.',
  'Output': 'Volume de saída do efeito, para igualar com o som sem ele.',
  'Level': 'Volume de saída do efeito.',
  'Volume': 'Volume de saída do efeito.',
  'High Pass': 'Corta os graves do efeito abaixo dessa frequência. Mais alto, menos grave embolando.',
  'Low Pass': 'Corta os agudos do efeito acima dessa frequência. Mais baixo, som mais escuro.',
  'Sync': 'Ligado, o tempo do efeito segue o BPM da Nano, na figura do Sync Note, em vez do valor em ms ou Hz.',
  'Sync Note': 'Figura de nota que o efeito segue no BPM da Nano com o Sync ligado (T = tercina, D = pontuada).',
  'Width': 'Abertura estéreo do efeito: 0% é mono, 100% é bem aberto.',
  'Rate': 'Velocidade da oscilação do efeito.',
  'Speed': 'Velocidade da oscilação do efeito.',
  'Depth': 'Intensidade da oscilação: mais alto, efeito mais pronunciado.',
  'Attack': 'Rapidez com que o efeito reage quando a nota começa.',
  'Release': 'Tempo que o efeito leva para soltar depois que o som baixa.',
};

const CAT = {
  drive: {
    'Gain': 'Quanto o sinal é empurrado para saturar: mais alto, mais distorção e sustentação.',
    'Drive': 'Quanto o sinal é empurrado para saturar: mais alto, mais distorção e sustentação.',
    'Overdrive': 'Quanto o sinal é empurrado para saturar: mais alto, mais distorção e sustentação.',
    'Distortion': 'Quantidade de distorção: mais alto, mais saturado e comprimido.',
    'Fuzz': 'Quantidade de fuzz: mais alto, mais saturado e comprimido.',
    'Tone': 'Brilho do efeito: mais alto, mais agudo; mais baixo, mais fechado.',
    'Bass': 'Graves do efeito: mais alto, mais peso.',
    'Treble': 'Agudos do efeito: mais alto, mais brilho e ataque.',
    'Volume': 'Volume de saída do efeito. Não muda a quantidade de distorção.',
    'Level': 'Volume de saída do efeito. Não muda a quantidade de distorção.',
  },
  comp: {
    'Threshold': 'Nível a partir do qual o compressor atua. Mais baixo, ele pega mais do som.',
    'Ratio': 'Força da compressão acima do threshold: 2 é suave; de 10 para cima já segura como um limiter.',
    'Attack': 'Tempo até o compressor agir. Curto segura a palhetada; longo deixa o ataque da nota passar.',
    'Release': 'Tempo até o compressor soltar depois que o som baixa. Curto soa mais vivo; longo, mais liso.',
    'Makeup': 'Ganho depois da compressão, para repor o volume que ela tirou.',
    'Mix': 'Mistura do som comprimido com o direto (compressão paralela). 100% é só o comprimido.',
    'Input': 'Quanto de sinal entra no compressor. Aqui não há threshold: mais Input, mais compressão.',
  },
  delay: {
    'Mix': 'Volume das repetições em relação ao som direto.',
    'Feedback': 'Quantidade de repetições: baixo dá uma ou duas; alto, muitas. Perto de 100% elas não morrem mais.',
    'Delay Time': 'Tempo entre as repetições. Com o Sync ligado, quem manda é o Sync Note.',
    'High Pass': 'Corta os graves das repetições abaixo dessa frequência: elas ficam mais magras e embolam menos.',
    'Low Pass': 'Corta os agudos das repetições acima dessa frequência: mais baixo, repetições mais escuras.',
    'Drive': 'Saturação das repetições: mais alto, mais sujas.',
    'Ping Pong': 'Ligado, as repetições alternam entre a esquerda e a direita.',
    'Mod Rate': 'Velocidade da modulação (uma leve oscilação da afinação) das repetições.',
    'Mod Depth': 'Quanto a afinação das repetições oscila. Em 0% não há modulação.',
    'Width': 'Abertura estéreo das repetições: 0% é mono, 100% é bem aberto.',
    'Dyn Mode': 'O que o seu toque faz com as repetições: Duck abaixa enquanto você toca; Gate corta quando você para.',
    'Dyn Depth': 'Quanto o Duck ou o Gate abaixa as repetições.',
    'Threshold': 'Nível do seu toque que aciona o Duck ou o Gate.',
    'Attack': 'Rapidez com que o Duck ou o Gate age.',
    'Release': 'Tempo para as repetições voltarem depois do Duck ou do Gate.',
    'Knee': 'Suavidade do Duck ou do Gate em volta do threshold: maior, a entrada é mais gradual.',
    'Feedback Depth': '~Quanto o Duck ou o Gate reduz também o feedback (a quantidade de repetições).',
    'Delay Time L': 'Tempo entre as repetições do lado esquerdo.',
    'Delay Time R': 'Tempo entre as repetições do lado direito.',
    'Feedback L': 'Quantidade de repetições do lado esquerdo.',
    'Feedback R': 'Quantidade de repetições do lado direito.',
    'X-Feedback': 'Feedback cruzado: quanto das repetições de um lado é mandado para o outro.',
    'Link FBack': 'Ligado, o feedback dos dois lados anda junto.',
    'Sync L': 'Ligado, o lado esquerdo segue o BPM da Nano, na figura do Sync Note L.',
    'Sync R': 'Ligado, o lado direito segue o BPM da Nano, na figura do Sync Note R.',
    'Sync Note L': 'Figura de nota do lado esquerdo com o Sync ligado (T = tercina, D = pontuada).',
    'Sync Note R': 'Figura de nota do lado direito com o Sync ligado (T = tercina, D = pontuada).',
    'Diffusion': 'Espalha cada repetição: em 0% são ecos nítidos; alto, viram uma mancha, quase um reverb.',
  },
  mod: {
    'Mix': 'Mistura do efeito com o som direto. Em chorus, flanger e phaser, perto de 50% o efeito fica mais forte.',
    'Output': 'Volume de saída do efeito, para igualar com o som sem ele.',
  },
  reverb: {
    'Mix': 'Volume do reverb em relação ao som direto.',
    'Decay': 'Duração da cauda do reverb: mais alto, ela demora mais para sumir.',
    'Pre Delay': 'Tempo entre a nota e o começo do reverb. Maior, a nota fica mais clara na frente.',
    'High Pass': 'Corta os graves do reverb abaixo dessa frequência, para ele não embolar.',
    'Low Pass': 'Corta os agudos do reverb acima dessa frequência: mais baixo, reverb mais escuro.',
    'Mod Speed': 'Velocidade da oscilação da afinação na cauda do reverb.',
    'Mod Depth': 'Quanto a afinação da cauda oscila. Em 0% a cauda fica parada.',
    'Damping': 'Quanto os agudos da cauda morrem antes dos graves: mais alto, cauda mais escura.',
    'Diffusion': 'Densidade do reverb: baixo deixa os ecos separados; alto dá uma cauda lisa.',
  },
  wah: {
    'Wah': 'Posição do pedal de wah: 0 é o calcanhar (fechado, grave) e 1 é a ponta (aberto, agudo).',
  },
  gate: {
    'Noise Reduction': 'Quanto o gate reduz de ruído: mais alto, corta mais (e pode comer o fim das notas).',
    'Threshold': 'Nível abaixo do qual o gate fecha. Suba até o ruído sumir quando você não toca.',
    'Attack': 'Rapidez com que o gate abre quando a nota começa.',
    'Hold': 'Tempo que o gate fica aberto depois que o som cai abaixo do threshold.',
    'Release': 'Tempo que o gate leva para fechar.',
    'Range': 'Quanto o gate abaixa o som quando fecha: em −90 dB é silêncio; mais perto de 0, só atenua.',
  },
  filter: {
    'Sens': 'Sensibilidade ao toque: mais alto, o filtro reage a palhetadas mais fracas.',
    'Sensitivity': 'Sensibilidade ao toque: mais alto, o filtro reage a palhetadas mais fracas.',
    'Attack': 'Rapidez com que o filtro reage quando a nota começa.',
    'Decay': 'Tempo que o filtro leva para voltar depois da nota.',
    'Level': 'Volume de saída do efeito.',
  },
};

const MODEL = {
  'Obsessive Drive': {
    'Peak': 'Chave de dois timbres do pedal original: HP (high peak) tem mais médios, ganho e volume; LP (low peak) é mais plano e limpo.',
  },
  'Rodent Drive': {
    'Filter': 'Filtro de agudos, no lugar do Tone. No pedal original ele funciona ao contrário: mais alto, som mais fechado.',
  },
  'Facial Fuzz': {
    'Pickup': '~Tipo de captador da guitarra (humbucker ou single), para o fuzz reagir como reagiria ligado direto nela.',
    'Pickup Level': '~Nível do captador que o fuzz recebe, como o botão de volume da guitarra: mais baixo, o fuzz limpa.',
  },
  'Microtubes B3K': {
    'Growl': '~Ligado, mais peso e saturação nos graves.',
    'Midboost': 'Ligado, reforça os médios, para o baixo aparecer mais na mistura.',
    'Blend': 'Mistura do som limpo com o distorcido: mais alto, mais do distorcido.',
  },
  'Legendary 87': {
    'Ratio': 'Força da compressão: 4 é a mais suave, 20 já é limiter. All é o truque de apertar todos os botões do aparelho original: compressão extrema e suja.',
  },
  'Tape Delay': {
    'Drive': 'Saturação da fita: mais alto, repetições mais sujas e comprimidas.',
    'Wow': 'Oscilação lenta da afinação das repetições, como fita desregulada.',
    'Flutter': 'Tremida rápida da afinação das repetições, como fita gasta.',
  },
  'Dual Reverse Delay': {
    'Feedback Mode': '~O que volta para a repetição seguinte: Reverse mantém o trecho invertido; Flip o desinverte a cada volta.',
    'Overlap': '~Quanto um trecho invertido se sobrepõe ao seguinte: mais alto, emendas mais suaves.',
    'Trig Threshold': '~Nível do toque que dispara um trecho invertido novo.',
  },
  'Circular Delay': {
    'Tap Preset': '~Desenho das repetições: quantas são e como se espalham no tempo.',
    'Vintage Mode': '~Ligado, as repetições ficam mais escuras e imperfeitas, como num aparelho antigo.',
  },
  'Tremolo': {
    'Rate': 'Velocidade do tremolo: quantas vezes por segundo o volume sobe e desce.',
    'Depth': 'Quanto o volume cai em cada ciclo. Em 100% ele chega ao silêncio.',
    'Waveform': 'Forma do sobe e desce do volume: Sine é suave, Triangle mais marcado, Square liga e desliga, Saw sobe (Up) ou desce (Dn) em rampa.',
    'Duty Cycle': 'Divisão de cada ciclo entre a parte alta e a baixa. 50% é meio a meio; para os lados, uma das partes fica mais curta.',
    'Width': '~Diferença entre a esquerda e a direita: em 0% os dois lados pulsam juntos; alto, o som passeia de um lado ao outro.',
    'Smoothing': 'Arredonda as quinas da onda. Baixo, o volume muda de estalo (na Square pode dar cliques); alto, a troca fica macia.',
    'LFO Active': '~Liga e desliga a oscilação. O Fade In e o Fade Out dizem em quanto tempo ela entra e sai.',
    'Fade In': '~Tempo para o tremolo chegar à intensidade cheia quando a oscilação é ligada.',
    'Fade Out': '~Tempo para o tremolo sumir quando a oscilação é desligada.',
    'Boost': 'Ganho de saída, para compensar o volume que o tremolo tira.',
  },
  'MX Flanger': {
    'Manual': 'Ponto central da varredura do flanger: muda a região (mais grave ou mais aguda) em que o efeito trabalha.',
    'Width': 'Tamanho da varredura. Em 0% o flanger fica parado no ponto do Manual.',
    'Speed': 'Velocidade da varredura.',
    'Regen': 'Realimentação: mais alto, o som de jato fica mais metálico e ressonante.',
  },
  'Dream Chorus': {
    'Mode': '~Dois timbres de chorus (CHO1 e CHO2), um mais suave e outro mais intenso.',
  },
  'Chief CE2W': {
    'Type': 'Modo do pedal original: CE2-C é o chorus do CE-2; CE1-C, o chorus do CE-1; CE1-V, o vibrato do CE-1.',
  },
  'Chief DC2W': {
    'Mode': 'Botões do pedal original, do mais sutil (1) ao mais intenso (4). As combinações somam dois deles.',
    'Mode Type': 'S é o som do pedal Dimension C; SDD-320 é o do rack Dimension D.',
    'Drive': '~Saturação do circuito: mais alto, mais sujo.',
  },
  'MX Phase 95': {
    'Type': '90 é o phaser de quatro estágios, mais forte; 45 é o de dois estágios, mais sutil.',
    'Mode': 'Script é a versão antiga, mais suave; Block é a moderna, com realimentação e mais pronunciada.',
  },
  'MX Vibe': {
    'Vibe': 'Ligado, vira vibrato: sai só o som modulado e a afinação oscila. Desligado, é o chorus girante clássico.',
    'Level': '~Volume do efeito.',
  },
  'Ambience': {
    'Size': 'Tamanho do ambiente simulado: pequeno, médio ou grande.',
  },
  'Shimmer': {
    'Brightness': '~Brilho das notas transpostas que são somadas à cauda.',
    'Feedback': '~Quanto do som transposto volta para o reverb: mais alto, a cauda vai subindo cada vez mais.',
    'Pitch': 'Intervalo das notas somadas à cauda, em semitons (12 = uma oitava acima).',
    'Rand Pitch': '~Desafinação aleatória das notas somadas, em cents: mais alto, mais efeito de coro.',
  },
  'Blossom': {
    'Extra E.R.': 'Liga as primeiras reflexões: os ecos curtos do começo do reverb.',
    'E.R. Length': 'Duração das primeiras reflexões.',
    'Bass': 'Graves da cauda, em dB: abaixo de 0 a cauda fica mais magra.',
    'Treble': 'Agudos da cauda, em dB: abaixo de 0 a cauda fica mais escura.',
    'Ducking': 'Abaixa o reverb enquanto você toca e o deixa subir nas pausas.',
    'Modulation': 'Quanto a afinação da cauda oscila.',
  },
  'Volume': {
    'Level': 'Volume do sinal neste ponto da cadeia.',
    'Curve': 'Como o volume responde: Linear é proporcional; Log acompanha o ouvido, como num pedal de volume.',
  },
  'Doubler': {
    'Spread': 'Atraso entre o som original e a dobra: maior, a dobra fica mais separada e aberta.',
    'Dry Level': 'Volume do som original.',
    'FX Level': 'Volume da dobra.',
  },
  'Transpose': {
    'Semitones': 'Quantos semitons o som sobe ou desce.',
    'Pitch Fine': 'Ajuste fino da afinação, em cents (100 cents = 1 semitom).',
  },
  'Poly Octaver': {
    'Dry': 'Volume do som original.',
    'Oct': '~Volume da oitava acima.',
    'Sub': '~Volume da oitava abaixo.',
  },
  'Chief OC2': {
    'Dry': 'Volume do som original.',
    'Oct 1': 'Volume da voz uma oitava abaixo.',
    'Oct 2': 'Volume da voz duas oitavas abaixo.',
  },
  'Wham': {
    'Pedal': 'Posição do pedal: 0% é o calcanhar e 100% é a ponta. A afinação desliza entre os dois valores escolhidos.',
    'Heel Pitch 1': 'Afinação da voz 1 com o pedal no calcanhar, em semitons.',
    'Toe Pitch 1': 'Afinação da voz 1 com o pedal na ponta, em semitons.',
    'Heel Pitch 2': 'Afinação da voz 2 com o pedal no calcanhar, em semitons.',
    'Toe Pitch 2': 'Afinação da voz 2 com o pedal na ponta, em semitons.',
    'Blend': '~Equilíbrio entre a voz 1 e a voz 2.',
  },
  'Love Meat': {
    'Color': '~Ressonância do filtro, a "cor" do efeito: mais alto, mais falante.',
    'Intensity': '~Quanto o filtro varre com o toque.',
    'Blend': '~Mistura do som filtrado com o direto.',
    'Trig Detection': 'Direção da varredura: Up abre o filtro com o toque; Down fecha.',
    'Trigger Mode': '~Quanto do sinal dispara o filtro, como a chave do pedal original. Em Off o filtro fica parado.',
    'Filter Cutoff': '~Região em que o filtro trabalha, da mais grave (Low) à mais aguda (High).',
    'Filter Type': 'Tipo do filtro: Lowpass deixa os graves, Bandpass os médios (som de wah), Highpass os agudos.',
  },
  'Envelope Filter': {
    'LP/BP/HP': '~Tipo do filtro, de forma contínua: passa-baixa numa ponta, passa-banda no meio e passa-alta na outra.',
    'Freq': 'Frequência em que o filtro fica em repouso, sem você tocar.',
    'Freq Depth': 'Quanto o filtro se abre com o toque.',
    'Reso': 'Ressonância: mais alto, o pico do filtro fica mais agudo e "falante".',
  },
  'Parametric 3': {
    'Output': 'Volume de saída do equalizador, para compensar o que as bandas somaram ou tiraram.',
  },
  'Low-High Cut': {
    'HPF Slope': 'Inclinação do corte de graves, em dB por oitava: mais negativo, corte mais abrupto. Flat desliga o corte.',
    'HPF Freq': 'Frequência abaixo da qual os graves são cortados.',
    'LPF Slope': 'Inclinação do corte de agudos, em dB por oitava: mais negativo, corte mais abrupto. Flat desliga o corte.',
    'LPF Freq': 'Frequência acima da qual os agudos são cortados.',
    'Output': 'Volume de saída, para compensar o que os cortes tiraram.',
  },
  'Graphic 9': {
    'HPF': 'Corta os graves abaixo dessa frequência.',
    'LPF': 'Corta os agudos acima dessa frequência.',
    'Output': 'Volume de saída do equalizador, para compensar o que as bandas somaram ou tiraram.',
  },
};

// Controles numerados: bandas do paramétrico ("2 Freq") e do gráfico ("250Hz", "1kHz").
const BAND = {
  'Gain': n => `Reforço ou corte da banda ${n}, em dB.`,
  'Freq': n => `Frequência central da banda ${n}.`,
  'Q': n => `Largura da banda ${n}: Q alto mexe numa faixa estreita; Q baixo, numa faixa larga.`,
  'Type': n => `Formato da banda ${n}: Peak é um sino; Shelf, uma prateleira de graves ou de agudos; Pass corta tudo abaixo ou acima.`,
  'Active': n => `Liga ou desliga a banda ${n}.`,
};
function numbered(name) {
  const band = /^([123]) (Gain|Freq|Q|Type|Active)$/.exec(name);
  if (band) return BAND[band[2]](band[1]);
  const hz = /^(\d+)(k?)hz$/i.exec(name);
  if (hz) return `Reforço ou corte em torno de ${hz[1]} ${hz[2] ? 'kHz' : 'Hz'}, em dB.`;
  return '';
}

// { text, sure } do controle `name` do modelo `type`. Sem explicação: text vazio.
export function paramInfo(type, name) {
  const model = FX_MODELS[type];
  const raw = (model && (MODEL[infoKey(model[0])]?.[name] ?? CAT[model[1]]?.[name])) ?? NAME[name] ?? numbered(name || '');
  return { text: raw.replace(/^~/, ''), sure: !raw.startsWith('~') };
}
