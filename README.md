# Nano Stage

Controlador de palco para a **Neural DSP Nano Cortex** (NanOS 2.3.0), feito como página web para rodar no **iPad**.
Os pés são um **M-Vave Chocolate** (4 botões). Tudo por Bluetooth: Chocolate → iPad → Nano.

Projeto de Jota. Sucessor do `midi-foot-controller` (pausado), de onde vêm o protocolo da Nano e o visual Âmbar.

## Como usar no iPad
1. Instale o navegador **Bluefy** (App Store). O Safari do iPad não deixa páginas usarem Bluetooth.
2. Abra o endereço da página no Bluefy. Para palco: Ajustes do iPad > Tela e Brilho > Bloqueio Automático = Nunca
   (a página também pede para a tela ficar acesa: `setScreenDimEnabled` do Bluefy e Wake Lock onde houver).
   O Bluefy exige **HTTPS**: a página precisa estar publicada num endereço https.
3. **Nano**: feche o Cortex Cloud (a Nano aceita uma conexão por vez), toque em *Conectar Nano* e escolha a Nano
   na lista. Ela aparece por alguns segundos depois de ligada; fora disso, segure **EXIT + CAPTURE** por 1 s.
   Se a ligação cair, a página fica procurando e reconecta sozinha.
4. **Chocolate**: toque em *Conectar Chocolate* e escolha **FootCtrlPlus** na lista. O iPad pode emparelhar sozinho. Se ele não aparecer, ou não voltar sozinho depois de recarregar, desligue e ligue o pedal.
   Padrão: CC 20 a 23 (modo Manufacturer Control, 127 ao pisar e 0 ao soltar). Se ele mandar outra coisa,
   *Ajustes > Aprender botões* e pise 1, 2, 3, 4.
5. Sem Nano por perto: *Ver demonstração* (ou `?demo` no endereço) mostra tudo com dados de mentira, marcados DEMO.

Também dá para tocar nos botões da tela (segurar o dedo = segurar o pé) e usar as teclas 1–4 de um teclado.

### Com o dedo na tela
Pedido do Jota (18/12/2026): além dos botões do pé, dá para mexer direto na tela.
- **Barras** (Params e editor de efeito): tocar escolhe a barra; **arrastar para cima ou para baixo muda o
  valor**. O valor anda com o dedo a partir de onde estava (a altura da barra = o curso inteiro; Gain e Level de um
  em um ponto). Um toque sozinho nunca muda valor (proposta: um esbarrão no palco não vira um salto de volume).
  Lista de opções: uma opção a cada pedaço da barra. "Ligado": para cima liga, para baixo desliga.
  Enquanto o dedo está na barra (parado ou arrastando) ela aparece **grande no meio da tela**, com o resto
  escurecido e desfocado (pedido do Jota, 18/12/2026): o curso do dedo passa a ser a altura da barra grande (ajuste
  mais fino) e o número não fica embaixo do dedo. Tirou o dedo, a tela volta ao que era. Um toque rápido (menos de
  130 ms) só escolhe a barra, sem abrir. Sem suporte a desfoque no navegador, fica só o véu escuro.
- **Listas** (presets, efeitos, captura e Cab/IR): arrastar rola, uma linha a cada altura de linha; soltar com o dedo
  em movimento deixa a lista correr mais um pouco, e tocar nela a faz parar. Tocar numa linha escolhe; tocar na
  escolhida confirma. Rolar não manda nada para a Nano.
- **Pedais** da tela Efeitos: tocar liga ou desliga (vale ao tirar o dedo); **segurar o dedo abre o editor** do
  efeito (proposta, igual ao botão do pé).
- **Cadeia de sinal** da tela Home: tocar num bloco liga ou desliga; segurar o dedo abre a edição dele
  (abaixo).
- No arrasto a página manda no máximo uma mensagem a cada 80 ms (o pé segurado manda a cada 120 ms). Conferido só
  na demonstração, com toque simulado; falta o iPad e a Nano de verdade.

## Barra de cima
Pedidos do Jota (17 e 18/12/2026): à esquerda o nome da página e HOME | EFEITOS | PARAMS | VIOLETA (tocar troca
de tela); à direita o **BPM**, o semáforo da Nano e do Chocolate (palavra só quando há algo a fazer), a hora e a
engrenagem.
- A primeira tela chama-se **Home** (pedido do Jota, 18/12/2026; até a versão 40 era "Presets"). No código ela
  continua sendo o modo `presets`.
- **BPM sempre à vista** (18/12/2026): o tempo que a Nano informou, em número inteiro, como no Tap. A luz ao lado
  pisca nesse andamento (proposta); é só o andamento, a página não sabe em que instante cai o tempo 1 da Nano.
  Tocar no BPM abre o Tap (proposta). Sem Nano, ou antes de ela informar o tempo, aparece "—".
- Se faltar espaço (tela estreita com um aviso por extenso), o nome da página some enquanto o aviso estiver lá, para
  a engrenagem nunca sair da tela; se ainda faltar, somem os rótulos NANO, CHOCOLATE e BPM.

## Cadeia de sinal (tela Home)
Pedido do Jota (18/12/2026): em vez da fileira de nomes, o caminho do som desenhado, da entrada à saída:
**PRE 1 → PRE 2 → captura → Cab/IR → POST 1 → POST 2 → POST 3**. A ordem vem dos nomes das posições na Nano (PRE
antes da captura, POST depois do cab); a página não lê a ordem da Nano.
- Bloco aceso = ligado; apagado = o som passa direto por ele; tracejado = posição vazia. As cores são as dos grupos
  dos Params (overdrive rosa, modulação verde, delay azul, reverb lilás, captura e cab na cor do visual).
  Cada visual desenha a sua (`css/themes.css`, "CADEIA DE SINAL").
- Os ícones são desenhos próprios por categoria (`js/pedals.js`), não ícones de produto. A captura é um
  amplificador de guitarra (pedido do Jota, 18/12/2026) e o cab um alto-falante.
- **No dedo** (pedido do Jota): tocar num bloco liga ou desliga; **segurar** abre a edição: o editor do efeito, ou a
  escolha de captura e Cab/IR já na lista daquele bloco.
- Captura e Cab/IR: tocar desliga (seletor 28 com lugar 0, como na tela de escolha) e tocar de novo volta ao lugar
  que a página viu ligado neste preset (ou ao item da Library). Se ela não viu (o preset já veio desligado), abre a
  escolha. O que está "fora dos lugares" e não é da Library não é desligado pelo toque: a página não saberia religar.
- Conferido só na demonstração, com toque simulado.

## Os 4 botões
Cada botão tem três jeitos de pisar: **pisar** (curto), **segurar** e **segurar 2×** (o dobro do tempo de segurar).
Na Home e em Efeitos, o que o segurar e o 2× fazem se escolhe em *Ajustes > Segurar e segurar 2× em cada botão*.
Padrão (mapas do Jota, 18/12/2026):

| Tela | Pisar | Botão 1 | Botão 2 | Botão 3 | Botão 4 |
|---|---|---|---|---|---|
| **Home** (bancos de 4, 16 bancos = 64 presets) | carrega o preset do botão; no preset já carregado, alterna entre o padrão dele e as cenas | segurar: banco − · 2×: lista de presets | segurar: banco + · 2×: captura e Cab/IR | segurar: Params · 2×: Tap / Tempo | segurar: afinador · 2×: Efeitos |
| **Efeitos** | liga/desliga o efeito do botão | segurar: edita o efeito · 2×: alterna PRE 1 / PRE 2 | segurar: edita o efeito | segurar: edita o efeito | segurar: edita o efeito · 2×: Home |
| **Editor de efeito** (fixo) | 1 e 2 escolhem o item, 3 e 4 mudam | item anterior · 2×: Efeitos | próximo item | valor − · segurar: repete | valor + · segurar: repete |
| **Troca de efeito** (fixo) | | sobe · segurar: repete | desce · segurar: repete | cancela | confirma e troca |
| **Params** (fixo) | 1 e 2 escolhem o parâmetro, 3 e 4 mudam o valor | parâmetro anterior · 2×: Home | próximo parâmetro | valor − · segurar: repete | valor + · segurar: repete |
| **Captura e Cab/IR** (fixo) | | sobe · segurar: repete | desce · segurar: repete | troca de lista (captura ↔ Cab/IR) | carrega o escolhido · 2×: Home |
| **Lista de presets** (fixo) | | sobe · segurar: repete | desce · segurar: repete | cancela | confirma e carrega |
| **Tap / Tempo** (fixo) | | −1 BPM · segurar: repete | +1 BPM · segurar: repete | tap | sai para a Home |
| **Violeta** (fixo) | a cifra da música na tela | cifra sobe · segurar: música anterior · 2×: Home | cifra desce · segurar: repete | cena | próxima música · segurar: afinador |
| **Afinador** | qualquer botão sai | | | | |

- Segurar = 600 ms (ajustável); 2× = sempre o dobro. Segurar nunca dispara o toque curto.
- Botão sem segurar nem 2× age já ao pisar. Botão só com segurar (em Efeitos, todos: o liga/desliga vale ao soltar o pé): o curto age ao
  soltar e o segurar quando o tempo vence, ainda pisado. Botão com 2×: no primeiro tempo o segurar fica **armado**
  (o botão na tela mostra "SOLTE PARA …" e o que vem se continuar) e vale ao soltar; continuando até o dobro do
  tempo, vale o 2×, na hora.
- Na tela: com o pé no botão aparece uma barra com **um estágio por função** (pisar · segurar · segurar 2×; botão
  com três funções, três estágios) e o nome de cada função em cima. O estágio em que o pé está enche com o tempo e
  fica aceso: soltar ali dispara a função dele. O último estágio acende inteiro quando a função dele dispara.
  Quando uma função dispara, o botão mostra qual foi.
- Outras funções que podem ir no segurar ou no 2×: próxima cena, cena anterior, gravar cena nova, ligar/desligar uma
  posição de efeito, Params, Tap, afinador. O mapa escolhido nos Ajustes fica em `fsMap3` (os das versões
  anteriores foram descartados na 18 e na 19, porque o padrão mudou).
- Botão 4 da Home (pedido do Jota, 18/12/2026, versão 44): **segurar = afinador, segurar 2× = Efeitos** (era o
  contrário). Um mapa guardado que ainda tinha o botão 4 no padrão antigo passa sozinho ao novo; outra escolha feita
  nos Ajustes fica como está.
  Tocar em HOME | EFEITOS | PARAMS, na barra de cima, também troca de tela.
- Banco −/+ só mostra o outro banco; o preset só muda ao pisar. Sem escolher em 6 s, volta ao banco atual.
- Pisar no preset que já está carregado e não tem cenas não faz nada (recarregar jogaria fora o que não foi gravado).

## Tela Efeitos
Mapa do Jota (18/12/2026). Cada pedal fica em cima do seu botão: botão 1 = PRE 1 ou PRE 2, botões 2, 3 e 4 = POST 1,
POST 2 e POST 3.
- Na primeira coluna os dois PRE aparecem um atrás do outro; o da frente é o do botão. **Segurar 2×** no botão 1 (ou
  tocar no pedal de trás) troca os dois de lugar. A escolha fica guardada (`preSlot`).
- Pisar liga/desliga, **segurar** abre o editor daquele efeito, **segurar 2×** no botão 4 volta à Home. Tocar num
  pedal também liga/desliga, e segurar o dedo nele abre o editor.
- Os pedais são ilustrações genéricas por categoria, feitas em `js/pedals.js`; não são réplicas de pedais de verdade.
- Da tela Efeitos não se vai direto aos Params, ao Tap nem ao afinador com o pé (só pela Home, ou tocando em
  PARAMS na barra de cima), a não ser que se mude o mapa nos Ajustes.

## Editor de efeito
Pedido do Jota (18/12/2026): "a edição do efeito deve permitir tudo: trocar o efeito, trocar todos os parâmetros".
Abre ao segurar o botão de um efeito na tela Efeitos; no molde dos Params (barras de pé, 1 e 2 andam, 3 e 4
mudam). Segurar 2× no botão 1 volta a Efeitos (proposta).
- Itens, na ordem: **Trocar efeito** (o pedal), **Ligado**, e depois **todos** os parâmetros do modelo, na ordem em
  que o editor da Nano os mostra (`FX_ORDER`, das tabelas `ORD_*` do `fx_models.c`). Mais de 12 parâmetros: duas
  fileiras.
- **O que o parâmetro faz** (pedido do Jota, 19/12/2026: "estou parado em cima do parâmetro Smoothing, o que ele
  faz?"): parado num parâmetro, a linha embaixo do nome do efeito explica o que ele faz ("**Smoothing** · Arredonda
  as quinas da onda…"); parado no próprio efeito ou no Ligado, fica a descrição do efeito. **O texto não é da
  Neural**: o manual da Nano (neuraldsp.com/manual/nano-cortex, lido em 19/12/2026) só descreve os efeitos em geral,
  a lista de aparelhos só traz o "based on" e a Nano não manda texto por Bluetooth. Foi escrito aqui
  (`js/param-info.js`), pelo que cada controle faz nesse tipo de efeito e, nos modelos baseados num aparelho da
  lista oficial, pelo que o controle de mesmo nome faz no original. Onde a explicação é palpite pelo nome do
  controle, aparece **(a conferir)**. Um teste garante que todo parâmetro de todo modelo tem explicação.
- Parâmetro de girar: passo de 1/20 do curso, segurar repete. Lista de opções (Sync, Sync Note, Mode…): uma opção por
  pisada, sem dar a volta; `opção = round(n × (quantidade − 1))`, como na referência (`main/ui.c`).
- **Ligado**: 3 desliga, 4 liga. Com o efeito desligado os parâmetros mostram OFF (a página nunca pede os valores de
  um efeito desligado).
- **Trocar efeito**: 3 ou 4 abrem a lista dos modelos que aquela posição aceita (`SLOT_MODELS`, das tabelas `SLOT*`
  do `fx_models.c`: PRE 1 e PRE 2, 31 modelos; POST 1, 16; POST 2, 13; POST 3, 15). A lista é uma cascata em roda,
  como a de presets: 1 sobe, 2 desce, 3 cancela, 4 confirma. O modelo escolhido mostra uma descrição curta e, em
  destaque, o **aparelho de verdade** em que ele se baseia.
  Cada grupo (DRIVE, MOD, DELAY, REVERB, EQ…) tem a sua cor, a mesma das barras e da cadeia de sinal, num
  quadradinho antes do nome do grupo (pedido do Jota, 18/12/2026).
- De onde vêm os textos (`js/fx-info.js`): o "baseado no" é só o que está na lista oficial da Neural DSP
  (neuraldsp.com/nano-cortex-device-list, coluna "based on", lida em 16/12/2026); modelo sem produto nessa lista
  fica sem referência. A descrição foi escrita aqui e não vem da Neural.
- A troca manda a mensagem 136 (`{ 3: posição, 4: modelo }`, `nano_fx_model_select`), relê o estado 0,3 s depois e só
  volta a pedir valores 0,9 s depois (tempos do projeto anterior, conferidos na Nano do Jota pelo app do Mac). O
  modelo novo entra com os valores padrão dele; voltar ao modelo anterior **não** traz de volta os valores do preset.
- Fica como EDITADO até salvar ou cancelar (botões da tela, ver "Salvar e cancelar"); trocar de preset joga fora.
- **Não testado na Nano de verdade por esta página** (só na demonstração e, nos bytes, contra o C de referência).
- **Atualização da Nano com efeitos novos:** a lista de efeitos é uma tabela fixa da página (a Nano não manda pelo
  Bluetooth a lista do que ela tem), então um efeito novo só entra na lista com uma versão nova da página
  (`tools/gen_models.py` a partir da referência atualizada, mais a descrição em `js/fx-info.js`). Até lá, um efeito
  que a tabela não conhece e que já esteja num preset aparece como "Efeito novo" com o número do modelo e um pedal
  cinza: liga e desliga normalmente (também nas cenas), pode ser trocado por outro e o preset pode ser salvo; os
  parâmetros dele não aparecem (a página nunca pede os valores de um modelo que não conhece) e ele fica fora da
  Params. Para ver: `?demo=novo` (número de modelo inventado, só na demonstração).

## Cenas
Uma cena guarda quais efeitos do preset ficam ligados, os valores mudados neles, a captura, o Cab/IR e os botões
da captura (abaixo).
- Criar: deixe o preset como quer e segure **＋ CENA**, no canto de cima (em qualquer tela; ver "Salvar e
  cancelar"). O "＋ CENA" que ficava embaixo do nome do preset, na tela Efeitos, saiu a pedido do Jota
  (19/12/2026). **Até 3 por preset** (pedido do Jota,
  18/12/2026; antes eram 8, e um preset que já tinha mais de 3 continua com todas, só não ganha outra).
- **EDITAR** abre a tela das cenas (refeita a pedido do Jota em 18/12/2026: "uma lista horizontal"; o desenho é
  proposta): quatro cartões lado a lado, na ordem em que a pisada anda: **Padrão** e os três lugares de cena. Cada
  cartão mostra a cadeia de sinal em miniatura (aceso = ligado naquela cena), os nomes dos efeitos ligados e o que
  mais a cena guarda, por extenso: cada efeito com valor guardado numa etiqueta da cor do grupo ("Tape Delay  Mix
  59% · Feedback 88%"), os botões da captura ("Gain 62%"), a captura e o Cab/IR. Nele: dar nome, **REGRAVAR COM O DE AGORA** e **APAGAR** (os dois pedem um segundo toque),
  ◂ ▸ mudam a ordem, **USAR** vai para a cena. Lugar livre = um botão redondo **＋ GRAVAR AQUI**. A linha **AGORA**,
  embaixo, mostra como o preset está e a qual cartão isso corresponde.
- Usar: pisar no preset que já está carregado anda na volta **padrão → cena 1 → … → última cena → padrão**
  (decisão do Jota, 17/12/2026). Com uma cena só, a pisada alterna entre o padrão e ela. Tocar em PADRÃO ou numa
  cena na tela vai direto; "próxima cena" e "cena anterior" também podem ir no segurar/2× de um botão.
- **Quadradinhos no botão** (pedido do Jota, 18/12/2026): o botão de um preset com cenas mostra um quadradinho de
  canto arredondado por cena, na ordem em que a pisada anda: **P** (o preset como gravado; proposta) e depois 1, 2,
  3… O aceso é onde o preset está agora. Nenhum aceso = preset que não é o carregado, ou mexido de um jeito que não
  bate com nenhuma cena. No modo Violeta os quadradinhos ficam no botão CENA, antes do nome da cena. Cada visual
  desenha os seus (`css/themes.css`, "QUADRADINHOS DAS CENAS").
- **Valores na cena** (pedido do Jota, 18/12/2026): além do liga/desliga, a cena guarda os valores dos efeitos
  **ligados** que estavam diferentes do preset gravado na hora de gravar a cena (mudados pelos Params ou pelo
  editor de efeito; o que não foi mexido fica como no preset). Junto fica o valor gravado de cada um desses
  parâmetros, para o padrão e as outras cenas poderem devolvê-lo. Ao trocar de posição a página manda só o que
  difere do que a Nano tem. Nunca escreve valor em efeito desligado (não foi testado na Nano; ler de efeito desligado
  a travou): num efeito que a cena desliga, o valor gravado volta antes de desligar; num que ela liga, o valor vai
  depois de ligar. Voltar ao padrão com tudo no valor exato faz a Nano tirar a marca de editado. Gravar o preset na
  Nano (SALVAR) faz dos valores de agora os gravados. Página aberta com o preset já editado não sabe os valores
  gravados: a cena guarda o valor assim mesmo e o primeiro PADRÃO recarrega o preset. Fora da cena: a troca de
  modelo de um efeito. **Não testado na Nano de verdade.**
- **Captura, Cab/IR e botões da captura na cena** (pedido do Jota, 18/12/2026): a cena guarda também a captura e o
  Cab/IR escolhidos (o lugar: captura B1 · 1 a B5 · 5, cab 1 a 5, desligado, ou o item da Library do preset) e os
  botões da captura (Gain, Level, Bass, Mid, Treble) que estavam diferentes do preset gravado. O gravado fica
  guardado junto das cenas, para o padrão e as outras cenas devolverem. Ordem ao trocar de posição: captura e cab
  (seletor 28), depois os botões (mensagem 26), depois os efeitos. Se a cena troca a captura, os botões vão todos
  e são conferidos no estado relido: se a Nano ficou com outro valor, o da cena vai de novo, uma vez (não se sabe
  se trocar a captura mexe nos botões). A cena guarda o **lugar**, não o arquivo: se o lugar passar a ter outra
  captura, a página avisa pelo nome e usa o que estiver lá. O item da Library só é pedido num preset cujo estado o
  mostrou; se não está mais lá, a página avisa e deixa como está. **Não testado na Nano de verdade.**
- **Padrão** é o preset como está gravado na Nano. A página aprende quais efeitos ele liga no estado que a Nano
  manda logo depois de carregar o preset (ou ao conectar, com o preset sem alteração) e guarda isso junto das cenas.
  Depois de qualquer liga/desliga, a marca "sem alteração" do estado não ensina mais nada até a próxima carga: a
  Nano responde o estado pedido logo depois da mudança ainda sem a marca de alterado, e só depois manda o aviso
  (115). Até a versão 22 a página confiava nessa marca, tomava a cena recém-aplicada como padrão e, daí em diante,
  trocava de cena na tela sem mandar nada à Nano (defeito visto pelo Jota em 18/12/2026, corrigido na 23; os
  padrões guardados até então são esquecidos uma vez). Voltar ao padrão manda só os liga/desliga que faltam, sem
  recarregar o preset. Se a página não sabe o padrão (abriu com o preset já mexido), voltar ao padrão recarrega o
  preset na Nano.
- A posição acesa na tela é sempre a que a Nano está tocando: se os efeitos não batem com o padrão nem com nenhuma
  cena (efeito mexido à mão), nenhuma fica acesa e a próxima pisada vai para a cena 1.
- As cenas ficam guardadas **neste navegador** (localStorage), não na Nano: a Nano não tem cenas. Outro navegador,
  ou apagar os dados do Bluefy, começa sem cenas. Elas valem para o número e o nome do preset: se o preset daquele
  número for trocado por outro na Nano, as cenas antigas deixam de valer.
- Trocar de cena deixa o preset como EDITADO na Nano (é o que ela faz quando um efeito é ligado ou desligado).
- A conferir na Nano de verdade: vários liga/desliga seguidos (um por posição que muda) e o tempo que a troca leva.

## Morph (passagem gradual entre cenas)

Proposta desta página (a "função surpresa" que o Jota pediu em 18/12/2026; a Nano não tem isso). Em vez de a cena
entrar de uma vez, os valores que ela guarda **deslizam** até os dela: o Mix e o Feedback do delay crescendo num
compasso antes do refrão, o Gain subindo para o solo, o reverb abrindo aos poucos.

- Na tela das cenas (EDITAR), cada cena tem **CHEGA** (em quanto tempo ela entra) e **SAI** (em quanto tempo volta
  ao padrão): na hora, 1, 2, 4 ou 8 s, ou 1, 2 ou 4 compassos. O compasso é de 4 tempos, no BPM que a Nano informa
  (sem o tempo dela, 120 BPM). De uma cena para outra vale o CHEGA da cena de destino.
- Durante a passagem: um fio cresce no alto da tela, ao lado do EDITADO aparece para onde ela vai e quanto falta, e
  a cena de chegada pisca. **Pisar de novo chega na hora.** Escolher outra cena parte de onde a passagem estava.
  Mexer à mão (efeito, valor, captura, outro preset) para a passagem onde ela está.
- **O que desliza**: parâmetros de girar dos efeitos e os botões da captura (Gain, Level, Bass, Mid, Treble).
  **O que troca de uma vez**: efeito que a cena liga entra no começo, partindo do valor gravado dele; efeito que a
  cena desliga volta ao valor gravado e sai na chegada; lista de opções (Sync, Mode…), captura e Cab/IR trocam na
  chegada. Se a passagem troca a captura, os botões dela não deslizam. Valor de partida que a página não conhece
  entra na chegada.
- **Pedal de expressão** (Ajustes > Chocolate, desligado de fábrica): com um pedal ligado no Chocolate, o pé faz a
  passagem. Calcanhar = padrão do preset, ponta = cena 1; no meio, os valores acompanham o pedal. Nas pontas vale a
  posição inteira (com captura e cab). Por Bluetooth a Nano não tem mensagem de expressão; aqui é a página que
  manda os valores, vários de uma vez.
- Nenhuma mensagem nova para a Nano: são os mesmos valores das cenas (mensagens 99 e 26), mandados aos poucos, uma
  escrita por vez; a chegada é a cena aplicada como sempre, com a releitura que confirma. O ponto seguinte só sai
  com a fila de escrita livre, então quanto mais valores deslizam juntos, maiores os degraus.
- Regras em `js/morph.js`, com testes. **Não testado na Nano nem no iPad**: a conferir se a passagem soa lisa ou em
  degraus, quantas mensagens por segundo o Bluetooth do iPad leva, e o que o pedal de expressão do Chocolate manda.

## Params (edição rápida)
A tela chamava-se "Edição" até a versão 43; o Jota achou o nome confuso e pediu "Param" e, na 45, **Params**
(18/12/2026). No código continua sendo o modo `edit`.

Para pequenos ajustes no palco (pedido do Jota, 17/12/2026), no molde do Quick Edit do app do Mac.
- Entrar: **segurar** o botão 3 na Home ou tocar em PARAMS na barra de cima. Sair: **segurar 2×** no botão 1
  (Home). O Jota pensou em passar a saída para o botão 4, mas um botão não consegue repetir ao segurar e ter o
  segurar 2×; ele preferiu deixar no botão 1 (18/12/2026).
- A tela **lembra a última barra escolhida** (pedido do Jota, 18/12/2026), mesmo depois de trocar de preset ou de
  recarregar a página (`editLast`: tipo do efeito e nome do parâmetro). Se o preset novo não tiver essa barra, começa
  da primeira.
- Barras de pé com o valor no meio, na ordem do sinal, **uma cor por grupo**: **Gain** e **Level** da captura (âmbar);
  de cada overdrive, todos os controles de girar (rosa); de cada modulação, **Mix**, velocidade (**Rate**/**Speed**) e
  **Depth**, os que o modelo tiver (verde); de cada delay, **Mix**, **Feedback** e **Delay Time** (azul); de cada
  reverb, **Mix** e **Decay** (lilás). Listas de opções (Sync, Mode, Type…) ficam de fora. Outros tipos de efeito
  (compressor, EQ, wah, gate, pitch, filtro) ainda não aparecem.
- Botões 1 e 2 andam entre as barras (tocar numa barra também escolhe, e arrastar o dedo nela muda o valor), 3 diminui e 4 aumenta. O valor muda já ao
  pisar; segurando, repete. O botão 1, por ter o 2×, age ao soltar.
- Passo: Gain e Level, 5 pontos; parâmetro de efeito, 1/20 do curso (arredondado ao passo do parâmetro). Voltar ao
  valor lido manda exatamente o valor lido, e aí a Nano tira o EDITADO sozinha.
- O valor aparece na hora e fica apagado até a Nano confirmar (a página relê meio segundo depois da última
  mudança). Se o valor mudar no próprio pedal, a página relê.
- Efeito **desligado** mostra OFF e é pulado: a página nunca pede os valores de um efeito desligado (no projeto
  anterior esse pedido travou a Nano). Ligue o efeito na tela Efeitos e volte.
- O ajuste fica como EDITADO até salvar ou cancelar (botões da tela, ver "Salvar e cancelar"); trocar de preset
  joga fora.
- Nomes, faixas e passos dos parâmetros vêm do `fx_models.c` do DrD85 (`js/fx-params.js`, gerado). Regras de tempo
  vêm dos testes na Nano do projeto anterior (docs/09 de lá): esperar 0,9 s depois de carregar um preset e 0,4 s
  depois de ligar um efeito antes de pedir valores; resposta em até 2 s, 3 tentativas.
- A conferir na Nano de verdade: os valores de overdrive e de modulação (entraram na versão 18, só vistos na
  demonstração) e o Delay Time com o Sync do delay ligado.

## Lista de presets
Pedido do Jota (18/12/2026). Segurar 2× no botão 1, na Home, abre todos os 64 presets em cascata (cada linha um
pouco mais à direita que a de cima), com o escolhido no meio da tela; abre no preset que está carregado.
- Botão 1 sobe, botão 2 desce (segurando, repete), botão 3 cancela, botão 4 confirma. Tocar numa linha escolhe;
  tocar na escolhida confirma; arrastar o dedo rola a lista.
- Nada vai para a Nano até confirmar. Confirmar no preset que já está carregado só fecha a lista (recarregar jogaria
  fora o que não foi gravado).
- A lista não tem fim (pedido do Jota): depois do P64 vem o P01, e antes do P01, o P64.

## Captura e Cab/IR
Pedido do Jota (18/12/2026): escolher a captura e o Cab/IR, no segurar 2× do botão 2 na Home. Duas listas em
cascata, lado a lado: os 25 lugares de captura (5 bancos de 5, "B2 · 3" = banco 2, lugar 3) e os 5 de cab, cada IR
com o microfone. A lista acesa é a que os botões 1 e 2 percorrem (em roda); o botão 3 passa para a outra; o botão 4
carrega o escolhido e a tela continua aberta, para ouvir e escolher de novo; segurar 2× no botão 4 volta à Home
(os botões 3 e 4 são proposta). Tocar numa linha escolhe; tocar na escolhida carrega;
arrastar o dedo rola a lista. No título de cada lista vai o ícone dela (os mesmos da cadeia de sinal; pedido do
Jota, 18/12/2026).
- Cada lista tem também **OFF** (desliga a captura ou o cab) e, quando o preset usa um item que veio da Library e
  não ocupa nenhum lugar, a linha **LIBRARY**, para voltar a ele depois de escolher um lugar ou desligar.
- Só escolhe entre o que já está carregado na Nano (não traz nada da biblioteca) e não muda volume, EQ ou filtros.
- Mensagens (do `nano_state.c` do DrD85; conferidas na Nano do Jota pelo projeto anterior, em 17/12/2026): seletor 28
  `{ 3: qual, 4: valor }`, com 4 = banco e captura de uma vez (0 a 24), 1 = posição no banco em uso (0 = desligar a
  captura) e 3 = cab (1 a 5; 0 = desligar). O lugar em uso vem do estado: campos 9 (banco), 11 (posição) e 12 (cab);
  as listas (campos 17 e 19) só vêm no estado completo. Depois de mandar, o nome novo aparece na hora, sem SYNC, e o
  estado é relido 0,3 s depois.
- **Posição 6 = item da Library.** Não está na referência: foi lida na Nano do Jota (o app do Mac mostrava "OFF" num
  cab que o Cortex Cloud mostrava como Library). Mandar o 6 de volta no seletor traz o item de volta; isso foi
  testado na Nano dele uma vez cada (cab e captura), sem gravar. Regras: o 6 só é mandado para um preset cujo próprio
  estado mostrou 6 nesta ligação; é esquecido ao trocar ou recarregar o preset, ao cair a ligação e ao salvar com
  outra coisa em uso.
- Desligado, a Nano só diz 0 e continua informando o nome do que estava em uso: a tela mostra "nome · OFF".
- **Não testado na Nano de verdade por esta página.** A conferir: troca, desligar e religar, a volta à Library, o
  som e os nomes contra o Cortex Cloud.

## Salvar e cancelar
Pedido do Jota (18/12/2026): sem SAVE nos pedais, sem tela de confirmação, e nada que atrapalhe a troca de tela.
Enquanto o preset está EDITADO aparecem três botões no canto de cima, à direita, em todas as telas (menos nas listas
de presets e de efeitos, onde os botões 3 e 4 já são cancelar e confirmar): **CANCELAR**, **SALVAR CENA** (pedido do
Jota, 18/12/2026) e **SALVAR**; desde a versão 46 aparecem como ✕, ＋ CENA e um disquete (abaixo).
- **SALVAR** (o disquete) grava o preset na Nano, no lugar dele e com o nome que ele já tem. Gravar não tem volta, então é
  **segurando o dedo** pelo tempo de "segurar" (o botão enche); um toque curto só avisa. É a mesma escolha que o Jota
  fez para o SAVE do app do Mac (17/12/2026); aqui é proposta.
- **CANCELAR** (o ✕, um toque) recarrega o preset como está gravado na Nano e joga fora as alterações.
- **＋ CENA** grava o preset como está agora numa cena da página (não na Nano; a Nano não tem cenas e o preset
  continua EDITADO). Como grava por cima, é **segurando o dedo**, igual ao salvar; um toque curto só avisa. O botão
  diz onde vai gravar (as regras são proposta): partindo do padrão do preset, cria uma cena nova (**＋ CENA**); numa
  cena em uso, ou na última cena escolhida ou gravada desde que o preset ficou EDITADO, regrava essa (setas em roda
  e o nome: "CENA 1", "CENA SOLO"). Com as 3 cenas ocupadas e nenhuma em uso, o botão fica apagado e avisa. Se a
  cena já está gravada igual, só avisa.
- **Só ícones** (pedido do Jota, 19/12/2026): com os três botões por extenso (CANCELAR, SALVAR CENA NOVA, SALVAR) a
  barra passava por cima do EDITADO nas telas Efeitos, Params e no editor. Agora cancelar é um ✕, salvar é um
  disquete e a cena é "＋ CENA". Com o iPad em pé a barra ainda chega ao meio da tela: ali, fora da Home, o
  cabeçalho desce uma linha quando ela aparece.
- Trocar de preset com alterações continua jogando-as fora sem perguntar. Trocar de tela ou de efeito não perde nada:
  as alterações ficam na Nano até salvar, cancelar ou trocar de preset.
- Só grava com o estado confirmado (SYNC) e sem nada daqui por confirmar. "Salvo" só aparece quando a Nano confirma
  (ela avisa que não há mais alteração, mensagem 115 = 0; visto na Nano do Jota em 16/12/2026, em ~0,15 s). Sem
  confirmação em 3 s, a página avisa que não foi confirmado.
- Mensagem: SavePreset (3) `{ 1: UPDATE, 3: preset, 5: nome }`, como `save_preset` da referência; preset sem nome
  vai como "Preset", como lá. Nome que a página não consegue repetir igual não é gravado daqui.
- Não cria preset novo, não renomeia e não copia. As cenas da página continuam fora da Nano.
- **Não testado na Nano de verdade por esta página** (o SAVE por esta mensagem foi testado pelo projeto anterior).
  Antes do primeiro uso, vale ter o backup dos presets no Cortex Cloud.

## Tap / Tempo
Pedido do Jota (18/12/2026). Segurar 2× no botão 3, na Home, abre a tela: o BPM da Nano grande no centro, em
**número inteiro**, com um ponto piscando no tempo. Botão 1 = −1 BPM, botão 2 = +1 BPM (segurando, repetem), botão 3
= tap, botão 4 sai para a Home.
- A Nano **não tem mensagem de tap por Bluetooth** (o tap dela é o CC#42, por MIDI). A página mede as pisadas e manda
  o tempo pronto, com a mensagem de tempo do NanOS 2.3 (TempoScreenMessage, 145), a mesma do Cortex Cloud. Origem:
  `nano_state.c` e `main/main.c` (`metro_command`, `metro_send`) do DrD85, commit `7e19f2a`.
- Conta como lá (`main/ui.c`, `on_metro_tap`): média dos últimos intervalos (até 6 pisadas), pausa de 2 s começa de
  novo, só entre 40 e 240 BPM. A partir da segunda pisada cada pisada manda o tempo, arredondado para inteiro
  (a referência manda com uma casa decimal; o Jota quer só inteiros). O −1 e o +1 partem do inteiro mais próximo.
- O número na tela é o que a Nano informou (campo 56 do estado). O que foi mandado daqui fica apagado até o estado
  relido confirmar. Sem pisar, entrar e sair da tela não manda nada.
- A mensagem é um estado inteiro: tempo, global ou do preset (vai como a Nano informou), clock e o metrônomo. O
  metrônomo vai como a Nano o informou por último; se ela nunca informou, vai o padrão do aplicativo (desligado, 0 dB,
  4/4, 1/4, Blip). Ou seja: **um Tap daqui pode desligar o metrônomo da Nano** se ele estava ligado.
- A tela de tempo da Nano é fechada ({ 3: false }) ao sair do Tap ou 5 s depois da última pisada, como na referência.
- Com tempo **do preset**, o Tap deixa o preset como EDITADO e o tempo se perde ao trocar de preset, a não ser que seja salvo. Com
  tempo **global**, fica. Com clock MIDI externo mandando o tempo, a página não manda nada e avisa.
- **Nunca testado na Nano de verdade** (nem no projeto anterior): a mensagem 145 só foi conferida byte a byte com o C
  de referência. A conferir: se o tempo muda, se o delay com Sync acompanha, o que a Nano faz com a tela de tempo
  aberta, e o metrônomo.

## Afinador e tela de tempo abertos no pedal
Pedido do Jota (18/12/2026): quando a Nano entra no afinador ou no Tap / Tempo pelos botões dela, a página vai junto.
- **Afinador**: a Nano avisa com a mesma TunerMode (127) que a página usa para abrir (campo 4 = ligado; campo 7 =
  mudo). A página abre a tela do afinador sem mandar nada e passa a mostrar as leituras (128); quando a Nano avisa
  que fechou, a tela fecha. Pisar qualquer botão do Chocolate fecha o afinador nos dois, como sempre. Origem:
  `main/main.c` do DrD85, commit `7e19f2a` (`case NANO_MSG_TUNER_MODE`, "tuner switched on the Nano itself"); no
  projeto anterior, abrir o afinador por MIDI fez a Nano do Jota mandar um aviso por Bluetooth em ~0,05 s
  (16/12/2026; o tipo do aviso não ficou anotado).
- **Tap / Tempo**: a Nano avisa com a TempoScreenMessage (145) com a tela ativa (campo 3). A página vai para o Tap,
  de qualquer tela, e mostra o tempo que ela for informando; quando ela avisa que fechou, a página **volta para a
  tela em que estava** (proposta). Origem: `metro_from_nano` do mesmo arquivo ("the Nano shows its tempo screen:
  nothing to send").
- Com o Tap aberto pela Nano, os botões valem como no Tap daqui. O botão 4 volta para a tela de antes e fecha a tela
  de tempo da Nano com { 3: false } (proposta: a referência deixa a tela da Nano como está). Os 5 s sem pisadas não
  fecham a tela que foi aberta no pedal.
- **Saída pelo pedal** (visto pelo Jota na Nano dele, 18/12/2026, versão 42: a página abriu o Tap junto, mas ficou
  nele quando a Nano saiu). A página esperava a 145 com o campo 3 = falso; a Nano não escreve campo falso (como o mudo
  do afinador no estado, "omitted by the Nano when off" na referência). Desde a 43, com a tela aberta por ela, uma 145
  **sem o campo 3** também vale como fechada. Não se sabe ainda o que ela manda de fato nessa hora: toda 145 sem a
  tela ativa, e qualquer outro aviso que chegue com a tela de tempo dela aberta, fica anotado em *Ajustes > Relatório
  da conexão*, em bytes.
- Um Tap aberto daqui não fecha quando a Nano avisa que a tela dela fechou (é a resposta ao fechar daqui).
- Um aviso de "afinador ligado" que chega até 0,7 s depois de fechar o afinador daqui é tratado como atraso.
- Na Nano do Jota (18/12/2026): o afinador aberto e fechado no pedal "funcionou certinho", e o Tap aberto no pedal
  apareceu na página. A conferir: a saída do Tap pelo pedal (acima) e se a Nano sai da tela de tempo quando a página
  manda fechar.

## Modo Violeta (repertório com a cifra na tela)
Pedido do Jota (18/12/2026) para a banda dele, a Violeta Genciana (Los Hermanos): ele tem um preset por música, então
quer a cifra sempre na tela, um botão para passar para a próxima música (o preset e a cifra trocam juntos), um para
trocar de cena e um para rolar a cifra. Entra tocando em **VIOLETA**, na barra de cima; "Modo Violeta (cifras)"
também pode ir no segurar ou no 2× de um botão, nos Ajustes. Recarregar a página no meio do show volta para ele.
- **Botões** (o Jota pediu as três funções; em que botão cada uma fica, e o resto, é proposta): 1 = cifra sobe
  (segurar: música anterior; segurar 2×: Home), 2 = cifra desce (segurar: liga ou pausa a rolagem automática;
  por ter o segurar, age ao soltar), 3 = cena (a mesma volta
  padrão → cena 1 → … das outras telas; age ao pisar), 4 = próxima música (segurar: afinador). Não dá a volta: na
  última música, "próxima" só avisa.
- **Música × preset**: cada música usa o preset da Nano que tem o mesmo nome (acento, maiúscula e pontuação não
  contam; vale também nome de preset cortado ou com complemento). Se o nome for outro, escolhe-se o preset no
  **Repertório** (toque no nome da música ou no "3/23"). Música sem preset só troca a cifra.
- **Repertório**: quais músicas entram no show e em que ordem; fica guardado neste navegador (`show.set`), como as
  cenas. "Abrir" vai direto para uma música.
- **A cifra acompanha a Nano**: se o preset mudar por fora (no pedal, na tela Home) para o de uma música do
  repertório, a cifra dela aparece. Entrar no modo não manda nada para a Nano; se o preset dela não é o da música
  na tela, um aviso amarelo mostra isso e um toque nele carrega o preset certo.
- **Tela**: a letra tem largura fixa, como nos arquivos da banda (acordes em cima da sílaba). **Duas colunas só
  quando a música cabe inteira nelas**, sem rolar (a da direita continua a da esquerda). Música mais comprida
  aparece em **uma coluna**, no meio da tela, e rola como um texto corrido (pedido do Jota, 18/12/2026: com as
  duas colunas rolando juntas ele se perdia). Música larga tem a letra encolhida até a linha mais comprida caber.
  A pisada rola a tela menos duas linhas, em linhas inteiras. **A−** e **A+** mudam a letra (`show.font`, padrão
  22). Arrastar com o dedo também rola.
- **Rolagem automática que aprende o ritmo** (ideia do Jota, 18/12/2026; as regras são proposta, em
  `js/show.js`, `AutoScroll`): pise **▼ DESCE** três vezes, cada vez que chegar ao fim da tela. Se os intervalos
  forem parecidos (4 s a 4 min, um até 1,6× o outro), a terceira pisada vira a tela e a cifra **continua rolando
  sozinha** nesse ritmo, devagar e sem saltos. Rolando: **▼** adianta 4 linhas e **▲** volta 4 linhas, e o ritmo é
  refeito com essa diferença (no máximo 30% de cada vez). **Segurar o botão 2** pausa e continua; tocar na cifra
  ou no botão **AUTO** da linha da música também. O dedo na tela segura a cifra enquanto arrasta. No fim da música
  ela para. O ritmo fica guardado por música neste navegador (`show.auto`, em linhas por segundo): na próxima vez,
  o AUTO mostra "pise ▼" e a **primeira** pisada já vira a tela e liga a rolagem. Pausada, três pisadas no ritmo
  aprendem de novo. O AUTO mostra o estado: "pise ▼ 3×", "ritmo 1/3", "▶ 38 s por tela", "‖ pausada".
- **Sem a Nano** a cifra continua na tela (se o Bluetooth cair no meio do show, a letra não some). SALVAR e
  CANCELAR não aparecem neste modo: trocar de cena deixa o preset como EDITADO, e ali não se salva nada.
- Trocar de música troca de preset, e isso joga fora alterações não salvas, como na Home.

### As cifras ficam cifradas
O repositório é público e as letras não são nossas, então as cifras só entram nele protegidas (decisão do Jota,
18/12/2026): `cifras/violeta.bin` é um pacote AES-GCM com chave de 256 bits. A chave **não** está no repositório.
- O Jota abre uma vez, em cada navegador, o endereço da página terminado em `#chave=…`; a chave fica guardada ali
  (`show.key`) e sai do endereço. Também dá para colar a chave (ou o link) no Repertório.
- A página baixa o pacote, abre com a chave e guarda uma cópia (ainda cifrada) para quando não houver internet.
- Para refazer o pacote quando as cifras mudarem: `node tools/cifras.mjs <pasta com os .html> <chave>`. Com a mesma
  chave, o link que já está no iPad continua valendo; sem chave, a ferramenta cria uma nova.
- De cada arquivo só passam acorde, título de parte, corda da tablatura e observação (`parseCifra`, em
  `js/show.js`); qualquer outra marca vira texto.
- Sem chave, na demonstração (`?demo`), o modo mostra quatro músicas de mentira, marcadas DEMO.
- **Não testado no iPad nem com a Nano de verdade.** A conferir: se os nomes dos presets do Jota batem com os das
  músicas, a troca de preset pela "próxima música", o tamanho da letra no palco e a cópia guardada sem internet no
  Bluefy.

## Visuais

Nos Ajustes, o cartão **Visual** troca a cara da página inteira. A escolha fica guardada no aparelho. São dez, em duas linhas no cartão:

| Visual | Como é |
|---|---|
| **Âmbar** | O original: escuro, sem cartões, o que está ligado em âmbar. |
| **Rack** | Painel de metal escovado. O nome, as listas e o texto de cada botão aparecem em visores de cristal líquido com letra de pontos; cada botão é um botão cromado com anel de luz. |
| **Papel** | Claro, para palco de dia: tinta preta e vermelha, letra de jornal, o número do preset gigante ao lado do nome, cartões com sombra dura. |
| **Neon** | Letreiro de néon sobre a noite: rosa e ciano, botões inclinados, chão quadriculado em perspectiva. |
| **Terminal** | Fósforo verde e letra de terminal; o que está ligado fica em vídeo invertido, os efeitos viram caixas de marcar. |
| **Blocos** | Cartaz de blocos de cor chapada: cada botão tem a sua cor (vermelho, amarelo, azul e creme) e o nome do preset ocupa a tela em letra pesada. |
| **Mínimo** | O mais enxuto possível: preto e branco, sem caixas, sem brilho. Ligado é branco, o resto é cinza; as barras viram um fio em pé. Cor só onde ela é a informação (semáforo das ligações, afinador afinado, cordas da tablatura). |
| **Fluxo** | Pedido do Jota (18/12/2026): "um estilo baseado na Helix Stadium". Feito no espírito das pedaleiras de tela grande de hoje, com nome e desenho próprios (o repositório é público): tela escura de aparelho, a cadeia de sinal como centro da tela numa prancha pontilhada, com um pulso de luz correndo pelo cabo, blocos coloridos por tipo de efeito e um anel de luz em cada botão. Na tela Efeitos o anel e a borda do botão tomam a cor do tipo de efeito. Não copia a tela, a marca nem os ícones de nenhum produto. |
| **Grade** | Pedido do Jota (18/12/2026): "um novo estilo visual baseado na quad cortex, no sistema da quad cortex". Feito no espírito, com nome e desenho próprios (o repositório é público): grafite fosco e branco, tudo em células de canto arredondado sobre uma grade, blocos de cor chapada com o ícone em branco, e cada botão do pé com um anel de luz na volta toda e o número num botão de girar. Na tela Efeitos o anel toma a cor do tipo de efeito. Não copia a tela, a marca nem os ícones de nenhum produto. |
| **Compacto** | Pedido do Jota (18/12/2026): "um estilo visual baseado na Boss". Feito no espírito dos pedais compactos de esmalte colorido, com nome e desenho próprios (o repositório é público): cada botão do pé é um pedal visto de cima, com o painel preto de letras prateadas, a luz vermelha que acende quando está ligado e o corpo pintado de uma cor (laranja, azul, amarelo e verde; na tela Efeitos, a cor do tipo de efeito). Ligado = esmalte aceso com letra preta; desligado = esmalte escuro. Letra inclinada e rótulos em caixinhas de contorno. Não copia a marca, o logotipo nem o desenho de nenhum pedal. |

Regras que valem para todos:

- Nenhum visual muda função, botão, pisada ou aviso: só a aparência (`css/themes.css`, por cima do `css/app.css`; o `<html>` recebe `data-theme`).
- Os Ajustes, os avisos e a tela de aprender os botões continuam com a cara do Âmbar em qualquer visual.
- No modo Violeta a cifra mantém a mesma letra em todos (as colunas são medidas por ela); só muda a cor.
- Os pedais continuam sendo desenhos genéricos, e nenhum visual copia a tela de outro produto.

Letras (todas com a SIL Open Font License, arquivos sem alteração em `fonts/`, licença de cada uma em `fonts/OFL-*.txt`): Doto (Rack), DM Serif Display (Papel), Orbitron (Neon), VT323 (Terminal), Anton (Blocos), Outfit (Fluxo), Manrope (Grade) e Barlow Condensed (Âmbar e textos pequenos de todos).

## Estados (nunca mostra SYNC sem confirmação)
Na barra de cima, a Nano e o Chocolate são um semáforo: verde = certo (sem palavra), amarelo = a caminho, vermelho =
sem ligação ou erro; a palavra só aparece quando há algo a saber ou fazer. No centro, a captura e o cab/IR em uso
aparecem com um ícone cada (desenhos próprios, não marcas).

`DESCONECTADA` · `PROCURANDO` · `CONECTANDO` · `SINCRONIZANDO` (pedido feito, esperando a Nano) · `SYNC` (o que
está na tela veio da Nano) · `ERRO` (sem resposta depois de 3 tentativas) · `DEMO`. `EDITADO` = preset com
alteração não gravada na Nano.

## O que ainda não faz
- Pedal de expressão: a página **não** repassa a posição à expressão da Nano. Por Bluetooth não há mensagem
  conhecida para isso (só por MIDI, CC#1). O que ela faz com o pedal é o Morph (acima), se ligado nos Ajustes.
  A conferir: o que o Chocolate do Jota manda (CC, resolução).
- Trazer captura ou IR da biblioteca, volume e EQ da captura, filtros do cab, criar ou renomear preset, ajustes do
  metrônomo.
- Chocolate por cabo USB-C no iPad: a página precisaria de Web MIDI, que o Bluefy não anuncia (só Web Bluetooth). Por isso, Bluetooth.

## Desenvolvimento
Página estática, sem build: HTML, CSS e módulos JavaScript.
```
npm test                 # testes (node --test), também no CI
python3 -m http.server   # http://localhost:8000/?demo
```
- `js/protocol.js` — quadro, protobuf e mensagens da Nano. Reescrito do `nano_state.c` do DrD85
  (`DrD85/nano-cortex-controller`, MIT, commit `7e19f2a`; licença em `THIRD_PARTY_LICENSE_DrD85.txt`).
  Os testes comparam os bytes com o C original compilado.
- `js/fx-models.js` e `js/fx-params.js` — nomes dos modelos, parâmetros de cada modelo (nome, faixa, passo, curva,
  unidade), ordem de exibição e modelos aceitos por posição, gerados por `tools/gen_models.py` a partir de `fx_models.c` (mesma origem).
- `js/nano.js` — ligação Web Bluetooth, fila de escrita (uma por vez; uma escrita sem resposta em 8 s deixa a fila
  andar, e pedido feito antes de uma queda não é mandado na ligação seguinte), confirmação pelo estado, Nano simulada.
- `js/chocolate.js` + `js/blemidi.js` — Chocolate por BLE MIDI, mapa e aprendizado dos botões.
- `js/footswitch.js` — pisar × segurar × segurar 2×, e o botão que repete. Ao soltar, vale a função que o botão
  tinha quando foi pisado, mesmo que a tela tenha mudado com o pé nele.
- `js/param-info.js` — explicação de cada parâmetro dos efeitos, para o editor (texto escrito aqui, não da Neural).
- `js/quick.js` — Params (edição rápida) e editor de efeito: quais barras aparecem, conversão e passo dos valores, opções.
- `js/fx-info.js` — descrição de cada efeito e o aparelho de verdade em que se baseia (lista oficial da Neural).
- `js/tap.js` — Tap: o tempo medido pelas pisadas.
- `js/scenes.js` — cenas por preset (localStorage).
- `js/morph.js` — Morph: tempos, plano da passagem entre cenas e o valor de cada ponto.
- `js/show.js` + `css/show.css` — modo Violeta: leitura da cifra, música × preset, repertório, pacote cifrado e
  como a cifra cabe na tela. `tools/cifras.mjs` monta o pacote.
- `js/pedals.js` — ilustrações dos pedais (SVG gerado, por categoria).
- `js/app.js` — telas.
- `sw.js` — cópia da página no aparelho, para abrir sem internet onde o navegador deixar: rede primeiro; só guarda
  resposta boa (um erro do servidor não apaga a cópia que funcionava); uma cópia por arquivo, sem contar o que vem
  depois de `?` no endereço (`./?v=39` e `./?demo` abrem pela mesma cópia); o pacote das cifras entra junto.
  Todo arquivo novo de `js/`, `css/` e `fonts/` precisa entrar na relação `FILES`. **Não conferido no Bluefy.**
- Fonte Barlow Condensed (OFL, `fonts/OFL.txt`).

Regras herdadas do projeto anterior: nunca inventar mensagens, valores ou modelos; dado de mentira marcado como
tal; nada de SYNC sem confirmação; nenhuma espera travando a tela.
