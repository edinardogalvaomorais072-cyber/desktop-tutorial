# Modelo do carro: 911 GT3 RS Weissach

Fonte: "Porsche 911 GT3 RS Weissach", de VTDAT23, CC BY 4.0,
https://sketchfab.com/3d-models/porsche-911-gt3-rs-weissach-549c25c48c474274be5373f1f2fe20a8
(o crédito também está no rodapé do site).

`preparar.py` roda no Blender (ou com `pip install bpy`) e faz:

- tira a placa (tinha o nome do autor) e a luz dela;
- dá nomes que o site procura: `Pintura`, `Roda`, `Pinca`, `Disco`, `LED_Branco`, `Lanterna`, `Vidro`, malhas `hdl_emissive_*` nos faróis, `DRS_1` na aba da asa e o marcador `Modelo_Weissach`;
- separa o carbono do pacote Weissach (teto, capô e capas dos retrovisores) num material próprio, `Carbono_Weissach`, que o "Monte o seu" troca pela pintura;
- separa as portas (pele, forro, vidro, retrovisor e o pedaço do grafismo GT3 RS) e o capô pelos pedaços soltos da malha, presos aos pivôs `Pivo_Porta_Esquerda`, `Pivo_Porta_Direita` e `Pivo_Capo`;
- cria as animações `Porta_Esquerda_Abrir`, `Porta_Direita_Abrir`, `Capo_Abrir` e `Giro_360`.

```sh
python preparar.py -- porsche_911_gt3_rs_weissach.glb /tmp/cru.glb          # --debug salva um .blend com as peças coloridas
python texturas_webp.py /tmp/cru.glb /tmp/cru2048.glb 2048
python texturas_webp.py /tmp/cru.glb /tmp/cru1024.glb 1024
npx gltfpack -i /tmp/cru2048.glb -o site/modelo/gt3rs-completo.glb -cc -kn -km -ke -vpf
npx gltfpack -i /tmp/cru1024.glb -o site/modelo/gt3rs.glb -cc -kn -km -ke -vpf -si 0.6
```

O completo (820 mil triângulos, texturas até 2048 px) abre no computador e no tablet; o leve (490 mil, texturas até 1024 px) no celular.
