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
4. **Chocolate**: toque em *Conectar Chocolate* e escolha **FootCtrlPlus** na lista. O iPad pode emparelhar sozinho. Se ele não aparecer, feche a lista e toque de novo, ou escolha-o na lista de *Conectar Nano*.
   Padrão: CC 20 a 23 (modo Manufacturer Control, 127 ao pisar e 0 ao soltar). Se ele mandar outra coisa,
   *Ajustes > Aprender botões* e pise 1, 2, 3, 4.
5. Sem Nano por perto: *Ver demonstração* (ou `?demo` no endereço) mostra tudo com dados de mentira, marcados DEMO.

Também dá para tocar nos botões da tela (segurar o dedo = segurar o pé) e usar as teclas 1–4 de um teclado.

## Os 4 botões (proposta v1, a validar no pé)
| Tela | Pisar | Segurar 1 | Segurar 2 | Segurar 3 | Segurar 4 |
|---|---|---|---|---|---|
| **Presets** (bancos de 4, 16 bancos = 64 presets) | carrega o preset do botão | banco − | banco + | vai para Efeitos | afinador |
| **Efeitos** | liga/desliga o efeito do botão | — | — | volta para Presets | afinador |
| **Afinador** | qualquer botão sai | | | | |

- Segurar = 600 ms (ajustável). Segurar nunca dispara o toque curto. Botão sem ação de segurar age já ao pisar
  (em Efeitos, os botões 1 e 2); os outros agem ao soltar, como a própria Nano faz na troca de preset.
- Banco −/+ só mostra o outro banco; o preset só muda ao pisar. Sem escolher em 6 s, volta ao banco atual.
- Pisar no preset que já está carregado não faz nada (recarregar jogaria fora o que não foi gravado).
- Em Efeitos, quais 4 das 5 posições vão nos botões se escolhe nos Ajustes (padrão: Pre 1, Post 1, Post 2, Post 3).

## Estados (nunca mostra SYNC sem confirmação)
`DESCONECTADA` · `PROCURANDO` · `CONECTANDO` · `SINCRONIZANDO` (pedido feito, esperando a Nano) · `SYNC` (o que
está na tela veio da Nano) · `ERRO` (sem resposta depois de 3 tentativas) · `DEMO`. `EDITADO` = preset com
alteração não gravada na Nano.

## O que a v1 não faz (ainda)
- Pedal de expressão: a página mostra a posição que o Chocolate manda, mas **não** repassa à Nano. Por Bluetooth
  não há mensagem conhecida para mover a expressão da Nano (só por MIDI, CC#1). A conferir: o que o Chocolate do
  Jota manda (CC, resolução).
- Tap tempo (não há mensagem Bluetooth conhecida; na Nano é CC#42 por MIDI), editor de efeitos, captura/cab, SAVE.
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
- `js/fx-models.js` — nomes dos modelos, gerado por `tools/gen_models.py` a partir de `fx_models.c` (mesma origem).
- `js/nano.js` — ligação Web Bluetooth, fila de escrita (uma por vez), confirmação pelo estado, Nano simulada.
- `js/chocolate.js` + `js/blemidi.js` — Chocolate por BLE MIDI, mapa e aprendizado dos botões.
- `js/footswitch.js` — pisar × segurar.
- `js/app.js` — telas.
- Fonte Barlow Condensed (OFL, `fonts/OFL.txt`).

Regras herdadas do projeto anterior: nunca inventar mensagens, valores ou modelos; dado de mentira marcado como
tal; nada de SYNC sem confirmação; nenhuma espera travando a tela.
