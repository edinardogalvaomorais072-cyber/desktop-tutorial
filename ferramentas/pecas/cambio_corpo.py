"""Corpo fundido do câmbio de dupla embreagem (ilustração própria, não é o PDK real).

Monta a carcaça como um campo de distância (SDF) com uniões suaves, que imitam
os raios de fundição, e extrai a malha com marching cubes. As peças usinadas
(flanges, parafusos, conectores) são feitas no cambio_render.py.

Eixos em metros: X ao longo do câmbio (frente em -X, sino da embreagem em +X),
Y para o lado e Z para cima.

Uso: python cambio_corpo.py saida.npz [passo_em_mm]
"""
import sys
import numpy as np
from skimage.measure import marching_cubes

X0, X1 = -0.42, 0.48
Y0, Y1 = -0.27, 0.27
Z0, Z1 = -0.23, 0.22


def smin(a, b, k):
    if k <= 0:
        return np.minimum(a, b)
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b * (1 - h) + a * h - k * h * (1 - h)


def smax(a, b, k):
    return -smin(-a, -b, k)


def caixa(px, py, pz, c, meia, r):
    qx = np.abs(px - c[0]) - (meia[0] - r)
    qy = np.abs(py - c[1]) - (meia[1] - r)
    qz = np.abs(pz - c[2]) - (meia[2] - r)
    fora = np.sqrt(np.maximum(qx, 0) ** 2 + np.maximum(qy, 0) ** 2 + np.maximum(qz, 0) ** 2)
    dentro = np.minimum(np.maximum(qx, np.maximum(qy, qz)), 0)
    return fora + dentro - r


def cilindro(pa, pb, pc, ca, cb, cc, r, h, rr=0.0):
    """Cilindro no eixo a (centro ca), raio r, meia altura h, borda arredondada rr."""
    d_rad = np.sqrt((pb - cb) ** 2 + (pc - cc) ** 2) - (r - rr)
    d_ax = np.abs(pa - ca) - (h - rr)
    return (np.minimum(np.maximum(d_rad, d_ax), 0)
            + np.sqrt(np.maximum(d_rad, 0) ** 2 + np.maximum(d_ax, 0) ** 2) - rr)


def tronco_x(px, py, pz, xa, xb, ra, rb, zc=0.0, rr=0.01):
    """Tronco de cone no eixo X, de xa (raio ra) a xb (raio rb)."""
    t = np.clip((px - xa) / (xb - xa), 0, 1)
    r = ra + (rb - ra) * t
    d_rad = (np.sqrt(py ** 2 + (pz - zc) ** 2) - (r - rr)) * 0.97
    d_ax = np.abs(px - (xa + xb) / 2) - ((xb - xa) / 2 - rr)
    return (np.minimum(np.maximum(d_rad, d_ax), 0)
            + np.sqrt(np.maximum(d_rad, 0) ** 2 + np.maximum(d_ax, 0) ** 2) - rr)


def escala_frente(px):
    """A carcaça afina para a frente: 1,0 no sino e 0,9 na tampa."""
    t = np.clip((px + 0.33) / 0.56, 0, 1)
    return 0.9 + 0.1 * t


# ---- medidas que o cambio_render.py também usa ---------------------------------
CAIXA_C = (-0.04, 0.0, 0.0)
CAIXA_MEIA = (0.29, 0.115, 0.13)
DIF_X, DIF_Z = 0.10, -0.05
JUNTA_X = 0.237
SINO_FACE_X = 0.445
TAMPA_X = -0.377


def corpo(px, py, pz):
    s = escala_frente(px)
    # carcaça principal, um pouco mais estreita na frente
    d = caixa(px, py / s, pz / s, CAIXA_C, CAIXA_MEIA, 0.045) * s

    # sino da embreagem
    d = smin(d, tronco_x(px, py, pz, 0.22, 0.44, 0.165, 0.212, 0.0, 0.012), 0.06)
    # aba usinada do sino, onde o motor encosta
    d = np.minimum(d, cilindro(px, py, pz, 0.437, 0.0, 0.0, 0.226, 0.008, 0.003))
    # ressaltos dos parafusos do sino
    for ang in np.radians(np.arange(15, 360, 30)):
        cy, cz = 0.205 * np.cos(ang), 0.205 * np.sin(ang)
        d = smin(d, cilindro(px, py, pz, 0.405, cy, cz, 0.016, 0.035, 0.004), 0.012)

    # flange da junta entre o sino e a carcaça (quadrado de cantos redondos)
    junta = smax(caixa(px, py, pz, (JUNTA_X, 0, -0.01), (0.009, 0.178, 0.178), 0.004),
                 cilindro(px, py, pz, JUNTA_X, 0, -0.01, 0.215, 0.009, 0.003), 0.004)
    d = smin(d, junta, 0.004)
    for cy, cz in pontos_junta():
        d = smin(d, cilindro(px, py, pz, JUNTA_X - 0.006, cy, cz, 0.014, 0.017, 0.004), 0.008)

    # carcaça do diferencial e os ressaltos das saídas
    d = smin(d, cilindro(py, px, pz, 0.0, DIF_X, DIF_Z, 0.122, 0.165, 0.02), 0.05)
    for lado in (-1, 1):
        d = smin(d, cilindro(py, px, pz, lado * 0.185, DIF_X, DIF_Z, 0.08, 0.03, 0.006), 0.025)

    # nervuras laterais em treliça e uma nervura longa
    for lado in (-1, 1):
        for xc, ang in ((-0.27, 0.0), (-0.19, 0.55), (-0.1, -0.55), (-0.01, 0.55), (0.06, -0.4)):
            yc = lado * CAIXA_MEIA[1] * escala_frente(np.array(xc))
            dx, dz = px - xc, pz - 0.0
            ca, sa = np.cos(ang), np.sin(ang)
            rx, rz = ca * dx + sa * dz, -sa * dx + ca * dz
            nerv = caixa(rx, py, rz, (0, yc, 0), (0.005, 0.013, 0.108), 0.003)
            nerv = smax(nerv, pz - 0.064, 0.004)  # termina na nervura longa
            d = smin(d, nerv, 0.009)
        yc = lado * CAIXA_MEIA[1] * escala_frente(px)
        longa = caixa(px, py - yc, pz, (-0.1, 0, 0.062), (0.22, 0.012, 0.005), 0.003)
        d = smin(d, longa, 0.009)
        # ressalto do sensor de rotação
        d = smin(d, cilindro(py, px, pz, lado * 0.112, -0.17, -0.07, 0.019, 0.022, 0.004), 0.01)

    # tampa da frente, presa por parafusos: fica com um degrau na junta
    tampa = caixa(px, py, pz, (-0.356, 0, 0.0), (0.021, 0.111, 0.125), 0.03)
    d = np.minimum(d, tampa)
    d = smin(d, cilindro(px, py, pz, -0.379, 0.0, 0.0, 0.045, 0.008, 0.004), 0.012)
    for ang in np.radians((45, 135, 225, 315)):
        dy, dz = py, pz
        ca, sa = np.cos(ang), np.sin(ang)
        ry, rz = ca * dy + sa * dz, -sa * dy + ca * dz
        d = smin(d, caixa(px, ry, rz, (-0.377, 0.09, 0), (0.004, 0.055, 0.005), 0.003), 0.008)
    for cy, cz in pontos_tampa():
        d = smin(d, cilindro(px, py, pz, -0.36, cy, cz, 0.012, 0.018, 0.004), 0.007)

    # cárter de baixo, com a mecatrônica: outra peça, com flange própria
    flange = caixa(px, py, pz, (-0.05, 0, -0.131), (0.25, 0.119, 0.006), 0.005)
    carter = caixa(px, py, pz, (-0.06, 0, -0.163), (0.232, 0.106, 0.032), 0.02)
    d = np.minimum(d, smin(flange, carter, 0.006))

    # apoios do coxim em cima
    for cy in (-0.065, 0.065):
        d = smin(d, cilindro(pz, px, py, 0.135, -0.22, cy, 0.028, 0.022, 0.004), 0.02)
    # base do trocador de calor em cima
    d = smin(d, caixa(px, py, pz, (0.04, 0.0, 0.13), (0.075, 0.06, 0.02), 0.01), 0.02)
    return d


def pontos_junta():
    pts = []
    for ang in np.radians(np.arange(0, 360, 30)):
        r = 0.188
        pts.append((r * np.cos(ang), -0.01 + r * np.sin(ang)))
    return pts


def pontos_tampa():
    pts = []
    for cy in (-0.085, 0.0, 0.085):
        pts += [(cy, 0.118), (cy, -0.118)]
    for cz in (-0.06, 0.06):
        pts += [(0.104, cz), (-0.104, cz)]
    return pts


def main():
    saida = sys.argv[1] if len(sys.argv) > 1 else "/tmp/cambio/corpo.npz"
    passo = float(sys.argv[2]) / 1000 if len(sys.argv) > 2 else 0.002
    xs = np.arange(X0, X1, passo, dtype=np.float32)
    ys = np.arange(Y0, Y1, passo, dtype=np.float32)
    zs = np.arange(Z0, Z1, passo, dtype=np.float32)
    campo = np.empty((len(xs), len(ys), len(zs)), dtype=np.float32)
    bloco = 24
    py, pz = np.meshgrid(ys, zs, indexing="ij")
    for i in range(0, len(xs), bloco):
        px = xs[i:i + bloco][:, None, None]
        n = px.shape[0]
        campo[i:i + n] = corpo(np.broadcast_to(px, (n,) + py.shape),
                               np.broadcast_to(py, (n,) + py.shape),
                               np.broadcast_to(pz, (n,) + py.shape))
        print(f"\r{i + n}/{len(xs)}", end="", flush=True)
    print()
    verts, faces, normals, _ = marching_cubes(campo, 0.0, spacing=(passo,) * 3)
    verts += np.array([X0, Y0, Z0], dtype=np.float32)
    print(len(verts), "vértices", len(faces), "triângulos")
    np.savez_compressed(saida, verts=verts.astype(np.float32), faces=faces.astype(np.int32),
                        normals=normals.astype(np.float32))


if __name__ == "__main__":
    main()
