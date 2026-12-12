"""Corta o render em volta da peça, suaviza a sombra nas bordas e salva o WebP do site.

A sombra do chão (shadow catcher) passa da borda do render. Sem cuidado, ela vira
um retângulo escuro com corte reto na página. Aqui ela some aos poucos antes da
borda do recorte, e a peça fica com um chão macio embaixo.

Uso: python exportar.py render.png saida.webp [largura]
"""
import sys

import numpy as np
from PIL import Image

ENTRADA, SAIDA = sys.argv[1], sys.argv[2]
LARGURA = int(sys.argv[3]) if len(sys.argv) > 3 else 1000

im = np.asarray(Image.open(ENTRADA).convert("RGBA")).astype(np.float32) / 255
alfa = im[..., 3]
peca = alfa >= 0.99
ys, xs = np.nonzero(peca)
altura, largura = alfa.shape
m = round(largura * 0.035)          # margem dos lados e de cima
mb = round(largura * 0.05)          # embaixo sobra mais, para a sombra
x0, x1 = max(xs.min() - m, 0), min(xs.max() + m, largura)
y0, y1 = max(ys.min() - m, 0), min(ys.max() + mb, altura)


def suave(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


yy, xx = np.mgrid[0:altura, 0:largura]
some = (suave((xx - x0) / m) * suave((x1 - xx) / m)
        * suave((yy - y0) / m) * suave((y1 - yy) / mb))
sombra = ~peca
alfa = np.where(sombra, alfa * some * 0.85, alfa)
im[..., 3] = alfa
saida = Image.fromarray((im[y0:y1, x0:x1] * 255 + 0.5).astype(np.uint8), "RGBA")
nova_altura = round(saida.height * LARGURA / saida.width)
saida = saida.resize((LARGURA, nova_altura), Image.LANCZOS)
saida.save(SAIDA, "WEBP", quality=84, method=6, alpha_quality=90)
print(SAIDA, saida.size)
