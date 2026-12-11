# Visualizador 3D do GT3 RS

`carro3d.js` (carro do topo) e `motor3d.js` (motor da seção de engenharia) são o código 3D da landing. `entrada.js` junta os dois, e eles são empacotados com o three.js em `site/js/carro3d.min.js`:

```sh
cd ferramentas/carro3d
npm install
npm run build
```

O modelo fica em `site/modelo/gt3rs.glb` (comprimido com meshopt). As animações dentro dele são `Porta_Esquerda_Abrir`, `Porta_Direita_Abrir`, `Capo_Abrir` e `Giro_360`, e cada botão da página aponta para uma delas pelo atributo `data-animacao`.

Crédito do modelo: "Porsche 911 GT3 RS (992)" por DR1KING100K, CC BY 4.0, https://sketchfab.com/3d-models/porsche-911-gt3-rs-992-70bf9c89c71442149009193233de43d5. O crédito também está no rodapé do site.
