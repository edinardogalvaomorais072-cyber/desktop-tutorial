# Peças recortadas do "Peça por peça"

As imagens das peças da seção "Peça por peça" são renders próprios, feitos no
Blender (pacote `bpy` do Python). Não são fotos nem modelos do fabricante: o
câmbio é uma ilustração de um câmbio de dupla embreagem, e o site avisa isso
na legenda.

## Câmbio

1. `cambio_corpo.py` monta a carcaça fundida como um campo de distância, com
   uniões suaves no lugar dos raios de fundição, e extrai a malha (marching
   cubes, do scikit-image).
2. `cambio_render.py` junta as peças usinadas (flanges, parafusos, trocador de
   calor, conectores), monta o estúdio e renderiza no Cycles com fundo
   transparente e a sombra no chão.
3. `exportar.py` corta as sobras transparentes e salva o WebP do site.

```sh
python -m venv /tmp/bvenv && /tmp/bvenv/bin/pip install bpy scikit-image pillow
/tmp/bvenv/bin/python -I cambio_corpo.py /tmp/cambio/corpo.npz 2        # passo de 2 mm
/tmp/bvenv/bin/python -I cambio_render.py /tmp/cambio/corpo.npz /tmp/cambio/cambio.png 1800 128
/tmp/bvenv/bin/python -I exportar.py /tmp/cambio/cambio.png ../../site/img/pecas/cambio.webp
```

O render leva uns 6 minutos numa CPU de 4 núcleos. Para testar a luz, use
`corpo` com passo de 4 mm, 800 px e 24 amostras: sai em menos de 20 segundos.
