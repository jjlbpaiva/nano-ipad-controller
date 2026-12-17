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

## Os 4 botões (proposta, a validar no pé)
Cada botão tem três jeitos de pisar: **pisar** (curto), **segurar** e **segurar 2×** (o dobro do tempo de segurar).
O que o segurar e o 2× fazem em cada botão se escolhe em *Ajustes > Segurar e segurar 2× em cada botão*. Padrão:

| Tela | Pisar | Botão 1 | Botão 2 | Botão 3 | Botão 4 |
|---|---|---|---|---|---|
| **Presets** (bancos de 4, 16 bancos = 64 presets) | carrega o preset do botão; no preset já carregado, alterna entre o padrão dele e as cenas | segurar: banco − · 2×: cena anterior | segurar: banco + · 2×: próxima cena | segurar: Efeitos · 2×: Edição Rápida | segurar: afinador |
| **Efeitos** | liga/desliga o efeito do botão | — | — | segurar: Presets · 2×: Edição Rápida | segurar: afinador |
| **Edição Rápida** | 1 e 2 escolhem o parâmetro, 3 e 4 mudam o valor | parâmetro anterior · segurar: Presets | próximo parâmetro · segurar: Efeitos | valor − · segurar: repete | valor + · segurar: repete |
| **Afinador** | qualquer botão sai | | | | |

- Segurar = 600 ms (ajustável); 2× = sempre o dobro. Segurar nunca dispara o toque curto.
- Botão sem segurar nem 2× age já ao pisar (em Efeitos, os botões 1 e 2). Botão só com segurar: o curto age ao
  soltar e o segurar quando o tempo vence, ainda pisado. Botão com 2×: no primeiro tempo o segurar fica **armado**
  (o botão na tela mostra "SOLTE PARA …" e o que vem se continuar) e vale ao soltar; continuando até o dobro do
  tempo, vale o 2×, na hora.
- Na tela: com o pé no botão aparece uma barra com **um estágio por função** (pisar · segurar · segurar 2×; botão
  com três funções, três estágios) e o nome de cada função em cima. O estágio em que o pé está enche com o tempo e
  fica aceso: soltar ali dispara a função dele. O último estágio acende inteiro quando a função dele dispara.
  Quando uma função dispara, o botão mostra qual foi.
- Outras funções que podem ir no segurar ou no 2×: gravar cena nova, ligar/desligar uma posição de efeito.
  Tocar em PRESETS | EFEITOS | EDIÇÃO, na barra de cima, também troca de tela.
- Banco −/+ só mostra o outro banco; o preset só muda ao pisar. Sem escolher em 6 s, volta ao banco atual.
- Pisar no preset que já está carregado e não tem cenas não faz nada (recarregar jogaria fora o que não foi gravado).
- Em Efeitos, quais 4 das 5 posições vão nos botões se escolhe nos Ajustes (padrão: Pre 1, Post 1, Post 2, Post 3).
  O centro da tela mostra os 5 efeitos como pedais (ilustrações genéricas por categoria, feitas em `js/pedals.js`;
  não são réplicas de pedais de verdade). Tocar num pedal liga/desliga.

## Cenas
Uma cena guarda quais efeitos do preset ficam ligados (só liga/desliga; não guarda valores dos botões do efeito).
- Criar: na tela Efeitos, deixe os efeitos como quer e toque em **＋ CENA**. Até 8 por preset. **EDITAR** abre a
  lista: dar nome, regravar com os efeitos de agora, mudar a ordem, apagar.
- Usar: pisar no preset que já está carregado anda na volta **padrão → cena 1 → … → última cena → padrão**
  (decisão do Jota, 17/12/2026). Com uma cena só, a pisada alterna entre o padrão e ela. Tocar em PADRÃO ou numa
  cena na tela vai direto; "próxima cena" e "cena anterior" também podem ir no segurar/2× de um botão.
- **Padrão** é o preset como está gravado na Nano. A página aprende quais efeitos ele liga quando vê o preset sem
  alteração (ao carregar) e guarda isso junto das cenas. Voltar ao padrão manda só os liga/desliga que faltam, sem
  recarregar o preset. Se a página nunca viu o preset sem alteração (abriu com ele já mexido), voltar ao padrão
  recarrega o preset na Nano.
- A posição acesa na tela é sempre a que a Nano está tocando: se os efeitos não batem com o padrão nem com nenhuma
  cena (efeito mexido à mão), nenhuma fica acesa e a próxima pisada vai para a cena 1.
- As cenas ficam guardadas **neste navegador** (localStorage), não na Nano: a Nano não tem cenas. Outro navegador,
  ou apagar os dados do Bluefy, começa sem cenas. Elas valem para o número e o nome do preset: se o preset daquele
  número for trocado por outro na Nano, as cenas antigas deixam de valer.
- Trocar de cena deixa o preset como EDITADO na Nano (é o que ela faz quando um efeito é ligado ou desligado).
- A conferir na Nano de verdade: vários liga/desliga seguidos (um por posição que muda) e o tempo que a troca leva.

## Edição Rápida
Para pequenos ajustes no palco (pedido do Jota, 17/12/2026), no molde do Quick Edit do app do Mac.
- Entrar: **segurar 2×** no botão 3 (em Presets e em Efeitos; dá para trocar nos Ajustes) ou tocar em EDIÇÃO na
  barra de cima. Sair: segurar o botão 1 (Presets) ou o 2 (Efeitos).
- Barras de pé com o valor no meio: **Gain** e **Level** da captura; de cada delay do preset, **Mix**, **Feedback** e
  **Delay Time**; de cada reverb, **Mix** e **Decay**. Botões 1 e 2 andam entre as barras (tocar numa barra também
  escolhe), 3 diminui e 4 aumenta. O valor muda já ao pisar; segurando, repete.
- Passo: Gain e Level, 5 pontos; parâmetro de efeito, 1/20 do curso (arredondado ao passo do parâmetro). Voltar ao
  valor lido manda exatamente o valor lido, e aí a Nano tira o EDITADO sozinha.
- O valor aparece na hora e fica apagado até a Nano confirmar (a página relê meio segundo depois da última
  mudança). Se o valor mudar no próprio pedal, a página relê.
- Efeito **desligado** mostra DESLIGADO e é pulado: a página nunca pede os valores de um efeito desligado (no
  projeto anterior esse pedido travou a Nano). Ligue o efeito na tela Efeitos e volte.
- Não grava: o ajuste fica como EDITADO e se perde ao trocar de preset (a página não tem SAVE).
- Nomes, faixas e passos dos parâmetros vêm do `fx_models.c` do DrD85 (`js/fx-params.js`, gerado). Regras de tempo
  vêm dos testes na Nano do projeto anterior (docs/09 de lá): esperar 0,9 s depois de carregar um preset e 0,4 s
  depois de ligar um efeito antes de pedir valores; resposta em até 2 s, 3 tentativas.
- A conferir na Nano de verdade com esta página: toda a Edição Rápida (até aqui só na demonstração e nos testes de
  bytes contra o C original); Delay Time com o Sync do delay ligado.

## Estados (nunca mostra SYNC sem confirmação)
Na barra de cima, a Nano e o Chocolate são um semáforo: verde = certo (sem palavra), amarelo = a caminho, vermelho =
sem ligação ou erro; a palavra só aparece quando há algo a saber ou fazer. No centro, a captura e o cab/IR em uso
aparecem com um ícone cada (desenhos próprios, não marcas).

`DESCONECTADA` · `PROCURANDO` · `CONECTANDO` · `SINCRONIZANDO` (pedido feito, esperando a Nano) · `SYNC` (o que
está na tela veio da Nano) · `ERRO` (sem resposta depois de 3 tentativas) · `DEMO`. `EDITADO` = preset com
alteração não gravada na Nano.

## O que ainda não faz
- Pedal de expressão: a página mostra a posição que o Chocolate manda, mas **não** repassa à Nano. Por Bluetooth
  não há mensagem conhecida para mover a expressão da Nano (só por MIDI, CC#1). A conferir: o que o Chocolate do
  Jota manda (CC, resolução).
- Tap tempo (não há mensagem Bluetooth conhecida; na Nano é CC#42 por MIDI), editor completo de efeito (trocar modelo, outros parâmetros), troca de captura/cab, SAVE.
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
- `js/fx-models.js` e `js/fx-params.js` — nomes dos modelos e parâmetros de cada modelo (nome, faixa, passo, curva,
  unidade), gerados por `tools/gen_models.py` a partir de `fx_models.c` (mesma origem).
- `js/nano.js` — ligação Web Bluetooth, fila de escrita (uma por vez), confirmação pelo estado, Nano simulada.
- `js/chocolate.js` + `js/blemidi.js` — Chocolate por BLE MIDI, mapa e aprendizado dos botões.
- `js/footswitch.js` — pisar × segurar × segurar 2×, e o botão que repete.
- `js/quick.js` — Edição Rápida: quais barras aparecem, conversão e passo dos valores.
- `js/scenes.js` — cenas por preset (localStorage).
- `js/pedals.js` — ilustrações dos pedais (SVG gerado, por categoria).
- `js/app.js` — telas.
- Fonte Barlow Condensed (OFL, `fonts/OFL.txt`).

Regras herdadas do projeto anterior: nunca inventar mensagens, valores ou modelos; dado de mentira marcado como
tal; nada de SYNC sem confirmação; nenhuma espera travando a tela.
