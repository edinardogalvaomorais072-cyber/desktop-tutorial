"""Calcula as linhas de vento da seção de aerodinâmica.

Não é uma simulação: cada linha é traçada contornando a forma do carro, com
raios lançados contra a malha (BVH do Blender). As linhas de cima passam
sobre o capô, o teto e a asa; as dos lados contornam as rodas e a lateral; as
que passam perto das pontas da asa giram num redemoinho atrás do carro.

Entrada: o modelo do site sem compressão (gltfpack -noq):
    npx gltfpack -i site/modelo/gt3rs.glb -o /tmp/vento/carro-simples.glb -noq -kn -km -ke
Saída: ferramentas/carro3d/vento-linhas.js, nas coordenadas do three.js
(frente em +Z, lado esquerdo em +X, Y para cima).

Uso: python vento_linhas.py /tmp/vento/carro-simples.glb vento-linhas.js
"""
import math
import sys

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

ENTRADA = sys.argv[1] if len(sys.argv) > 1 else "/tmp/vento/carro-simples.glb"
SAIDA = sys.argv[2] if len(sys.argv) > 2 else "vento-linhas.js"

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=ENTRADA)
verts, tris = [], []
for o in bpy.context.scene.objects:
    if o.type != "MESH":
        continue
    m = o.matrix_world
    base = len(verts)
    verts += [m @ v.co for v in o.data.vertices]
    for p in o.data.polygons:
        vs = list(p.vertices)
        for i in range(1, len(vs) - 1):
            tris.append((base + vs[0], base + vs[i], base + vs[i + 1]))
arvore = BVHTree.FromPolygons(verts, tris)
print(len(tris), "triângulos")


def b(X, Y, Z):
    """three.js -> Blender."""
    return Vector((X, -Z, Y))


def topo(X, Z):
    hit = arvore.ray_cast(b(X, 4.0, Z), Vector((0, 0, -1)))[0]
    return None if hit is None else hit.z


def lado(Y, Z, s):
    hit = arvore.ray_cast(b(s * 3.0, Y, Z), Vector((-s, 0, 0)))[0]
    return None if hit is None else hit.x


PASSO = 0.04
ZS = np.arange(3.4, -4.8, -PASSO)          # da frente para trás


def preencher(vals, cair, ate=None, subir=0.0):
    """Antes do carro, repete o primeiro valor; depois, vai aos poucos até 'ate'
    (ou, sem 'ate', sobe 'subir' a partir da última altura)."""
    v = np.array([np.nan if x is None else x for x in vals], dtype=float)
    ok = np.nonzero(~np.isnan(v))[0]
    if not len(ok):
        return None
    a, z = ok[0], ok[-1]
    v[:a] = v[a]
    v[a:z + 1] = np.interp(np.arange(a, z + 1), ok, v[ok])
    alvo = v[z] + subir if ate is None else ate
    for i in range(z + 1, len(v)):
        d = (i - z) * PASSO
        v[i] = alvo + (v[z] - alvo) * math.exp(-d / cair)
    return v


def envelope(v, raio):
    k = max(1, int(raio / PASSO))
    out = v.copy()
    for i in range(len(v)):
        out[i] = v[max(0, i - k):i + k + 1].max()
    return out


def borrar(v, sigma):
    k = int(3 * sigma / PASSO)
    x = np.arange(-k, k + 1) * PASSO
    g = np.exp(-x * x / (2 * sigma * sigma))
    g /= g.sum()
    pad = np.concatenate([np.full(k, v[0]), v, np.full(k, v[-1])])
    return np.convolve(pad, g, mode="valid")


linhas = []

# por cima: capô, para-brisa, teto, tampa traseira e asa
FIM_ASA = None
for X in np.linspace(-0.7, 0.7, 13):
    alturas = [topo(X, z) for z in ZS]
    # a asa empurra o ar para cima: depois dela, a linha sobe um pouco
    v = preencher(alturas, 1.3, subir=0.22)
    if v is None:
        continue
    if FIM_ASA is None:
        idx = [i for i, a in enumerate(alturas) if a is not None]
        FIM_ASA = ZS[idx[-1]]
    env = borrar(envelope(v, 0.22), 0.16)
    for h in (0.04, 0.14, 0.27):
        y = env + h
        x = np.full_like(y, X)
        # perto das pontas da asa, o ar gira num redemoinho atrás do carro
        if abs(X) > 0.45 and h < 0.2:
            for i, z in enumerate(ZS):
                d = FIM_ASA - z
                if d > 0:
                    r = 0.16 * (1 - math.exp(-d / 0.7))
                    ang = d * 3.4
                    x[i] += math.copysign(r * math.sin(ang), X)
                    y[i] += r * (1 - math.cos(ang)) - 0.04 * d
        linhas.append(np.stack([x, y, ZS], 1))

# pelos lados: contorna as rodas e a lateral, em três alturas
for s in (-1, 1):
    for Y in (0.26, 0.44, 0.62, 0.8):
        xs = [lado(Y, z, s) for z in ZS]
        v = preencher([None if x is None else abs(x) for x in xs], 1.2, 0.75)
        if v is None:
            continue
        # antes do nariz a linha já vem aberta, na largura do para-choque,
        # e passa raspando pela quina em vez de bater de frente nela
        a = next(i for i, x in enumerate(xs) if x is not None)
        v[:a] = v[a:a + int(0.6 / PASSO)].max()
        env = borrar(envelope(v, 0.25), 0.18)
        x = s * (env + 0.06)
        y = np.full_like(x, Y)
        linhas.append(np.stack([x, y, ZS], 1))

# reduz os pontos (um a cada 12 cm; o three.js suaviza a curva) e arredonda ao centímetro
saida = []
for p in linhas:
    p = p[::3]
    saida.append(np.round(p, 2).ravel().tolist())

with open(SAIDA, "w") as f:
    f.write("// Gerado por vento_linhas.py: linhas de vento em volta do carro\n")
    f.write("// (x, y, z em sequência, da frente para trás, nas coordenadas do modelo).\n")
    f.write("export const LINHAS = [\n")
    for p in saida:
        f.write("  [" + ",".join(f"{v:g}" for v in p) + "],\n")
    f.write("];\n")
print(len(saida), "linhas,", sum(len(p) // 3 for p in saida), "pontos")
