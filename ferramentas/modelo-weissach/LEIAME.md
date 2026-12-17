# Modelo do carro: 911 GT3 RS Weissach

Fonte: "Porsche 911 GT3 RS Weissach", de VTDAT23, CC BY 4.0,
https://sketchfab.com/3d-models/porsche-911-gt3-rs-weissach-549c25c48c474274be5373f1f2fe20a8
(o crédito também está no rodapé do site).

`preparar.py` roda no Blender (ou com `pip install bpy`) e faz:

- tira a placa (tinha o nome do autor) e a luz dela;
- dá nomes que o site procura: `Pintura`, `Roda`, `Pinca`, `Disco`, `LED_Branco`, `Lanterna`, `Vidro`, malhas `hdl_emissive_*` nos faróis, `DRS_1` na aba da asa e o marcador `Modelo_Weissach`;
- separa o carbono do pacote Weissach (teto, capô e capas dos retrovisores) num material próprio, `Carbono_Weissach`, que o "Monte o seu" troca pela pintura;
- separa as portas (pele, forro, vidro, retrovisor e o pedaço do grafismo GT3 RS) e o capô pelos pedaços soltos da malha, presos aos pivôs `Pivo_Porta_Esquerda`, `Pivo_Porta_Direita` e `Pivo_Capo`;
- corta o grafismo GT3 RS ao longo da borda de trás da porta (que é curva) e deixa cada pedaço com a lataria mais perto, porta ou paralama: assim nenhum pedaço do paralama sai junto com a porta aberta;
- com o capô sobem só a pele dele e o brasão do nariz; os dutos ficam no carro, embaixo de uma tampa escura (`Tampa_Porta_Malas`) que cobre o vão;
- fecha o vão das portas, que o modelo não tem: soleira (`Soleira_*`) e batente na cor do carro (`Parede_Porta_*`) e uma parede de plástico preto na frente do vão do pé. O batente sai da dobradiça a 70° (a porta abre 66°) e o topo das paredes fica abaixo da lataria;
- fecha a borda das portas (de baixo e de trás), que o modelo deixava oca: uma face na cor do carro entra da lataria até o forro e uma faixa de borracha preta fecha até ele (`Borda_Porta_*`, material `Borracha_Porta`); vai junto com a porta;
- a soleira segue a de um GT3 RS de verdade: degrau na cor do carro, moldura de plástico preto, placa de carbono com "GT3 RS" em contorno (letras do próprio decalque do modelo, `Image_13`), uma fenda perto do banco e a borda de dentro com PORSCHE em tom sobre tom (letras de `Image_12`). As duas texturas (`Placa_Soleira`, `Letreiro_Soleira`) são desenhadas no próprio script;
- cria as animações `Porta_Esquerda_Abrir`, `Porta_Direita_Abrir`, `Capo_Abrir` e `Giro_360`.

A faixa lateral preta e o letreiro branco da asa são feitos no código do site (`configurador.js` e `carro3d.js`), não aqui.

```sh
python preparar.py -- porsche_911_gt3_rs_weissach.glb /tmp/cru.glb          # --debug salva um .blend com as peças coloridas
python texturas_webp.py /tmp/cru.glb /tmp/cru2048.glb 2048
python texturas_webp.py /tmp/cru.glb /tmp/cru1024.glb 1024
npx gltfpack -i /tmp/cru2048.glb -o site/modelo/gt3rs-completo.glb -cc -kn -km -ke -vpf
npx gltfpack -i /tmp/cru1024.glb -o site/modelo/gt3rs.glb -cc -kn -km -ke -vpf -si 0.6
```

O completo (820 mil triângulos, texturas até 2048 px) abre no computador e no tablet; o leve (490 mil, texturas até 1024 px) no celular.
