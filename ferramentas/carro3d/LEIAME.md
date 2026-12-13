# Visualizador 3D do GT3 RS

`carro3d.js` (carro do topo) e `motor3d.js` (motor da seção de engenharia) são o código 3D da landing. O motor é desenhado em `motor-boxer.js`, com formas simples e sem arquivo de modelo, e `freios.js` fura os discos de freio do carro. `luz.js` tem as peças de luz dos dois, `reflexo.js` desenha o reflexo difuso do carro no chão do estúdio, e `configurador.js` troca as cores da pintura, das rodas e das pinças (seção "Monte o seu") e monta a foto da configuração. `entrada.js` junta tudo, e o código é empacotado com o three.js em `site/js/carro3d.min.js`:

A abertura de cinema (tela preta, faróis acendendo, carro surgindo na luz) fica no começo do `carro3d.js` (`abertura`, `ABRE` com os tempos) e no `desenhar()`, que multiplica as luzes durante a sequência. A cortina preta é a `.abertura` no `site/index.html`; se o código 3D não rodar, ela some sozinha pelo CSS.

As linhas de vento azuis da parada "Aerodinâmica ativa" ficam em `vento.js`. Os caminhos das linhas estão em `vento-linhas.js`, gerado pelo `vento_linhas.py` no Blender (não é simulação: cada linha contorna a forma do carro com raios lançados contra a malha). Para gerar de novo, depois de mudar o modelo:

```sh
npx gltfpack -i site/modelo/gt3rs.glb -o /tmp/vento/carro-simples.glb -noq -kn -km -ke
python vento_linhas.py /tmp/vento/carro-simples.glb vento-linhas.js   # com o bpy instalado
```

O estúdio atrás do carro (parede, chão e horizonte) é CSS: `.estudio` em `site/css/style.css`. O `carro3d.js` move o horizonte (`--horizonte`) e a luz da parede (`--luz-x`) junto com a câmera.

```sh
cd ferramentas/carro3d
npm install
npm run build
```

O modelo fica em `site/modelo/gt3rs.glb` (comprimido com meshopt). As animações dentro dele são `Porta_Esquerda_Abrir`, `Porta_Direita_Abrir`, `Capo_Abrir` e `Giro_360`, e cada botão da página aponta para uma delas pelo atributo `data-animacao`.

Crédito do modelo: "Porsche 911 GT3 RS (992)" por DR1KING100K, CC BY 4.0, https://sketchfab.com/3d-models/porsche-911-gt3-rs-992-70bf9c89c71442149009193233de43d5. O crédito também está no rodapé do site.
