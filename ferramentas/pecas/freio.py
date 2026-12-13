"""Freio dianteiro recortado (ilustração própria, não é a peça original).

Disco de carbono-cerâmica furado e ventilado, preso ao chapéu por doze
presilhas, com o cubo no meio, e uma pinça monobloco de seis pistões. Não há
nenhum nome escrito na pinça nem no disco.

Eixos em metros: o disco fica no plano XZ, com o eixo da roda em Y. A face de
fora (a que a câmera vê) aponta para -Y. A pinça fica do lado -X.

Uso: python freio.py saida.png [largura] [amostras] [passo_mm] [cor_da_pinca]
     cor_da_pinca: amarela (padrão) ou vermelha
"""
import math
import sys

import bpy
import numpy as np
from mathutils import Vector

sys.path.insert(0, __file__.rsplit("/", 1)[0])
import cambio_corpo as sdf  # noqa: E402
import estudio as e  # noqa: E402

SAIDA = sys.argv[1] if len(sys.argv) > 1 else "/tmp/freio/freio.png"
LARGURA = int(sys.argv[2]) if len(sys.argv) > 2 else 1600
AMOSTRAS = int(sys.argv[3]) if len(sys.argv) > 3 else 128
PASSO = float(sys.argv[4]) / 1000 if len(sys.argv) > 4 else 0.0012
COR_PINCA = sys.argv[5] if len(sys.argv) > 5 else "amarela"

e.limpar()


def ceramica(nome):
    """Carbono-cerâmica: cinza manchado, mais brilhante onde a pastilha passa,
    com a rede fina de trincas na superfície."""
    m = bpy.data.materials.new(nome)
    m.use_nodes = True
    nos, lig = m.node_tree.nodes, m.node_tree.links
    bsdf = nos["Principled BSDF"]
    bsdf.inputs["Metallic"].default_value = 0.45
    coord = nos.new("ShaderNodeTexCoord")
    mancha = nos.new("ShaderNodeTexNoise")
    mancha.inputs["Scale"].default_value = 38
    mancha.inputs["Detail"].default_value = 6
    mancha.inputs["Roughness"].default_value = 0.62
    lig.new(coord.outputs["Object"], mancha.inputs["Vector"])
    cor = nos.new("ShaderNodeValToRGB")
    cor.color_ramp.elements[0].position = 0.32
    cor.color_ramp.elements[0].color = (0.085, 0.087, 0.09, 1)
    cor.color_ramp.elements[1].position = 0.72
    cor.color_ramp.elements[1].color = (0.36, 0.365, 0.375, 1)
    lig.new(mancha.outputs["Fac"], cor.inputs["Fac"])
    rug = nos.new("ShaderNodeMapRange")
    rug.inputs["From Min"].default_value = 0.3
    rug.inputs["From Max"].default_value = 0.7
    rug.inputs["To Min"].default_value = 0.5
    rug.inputs["To Max"].default_value = 0.26
    lig.new(mancha.outputs["Fac"], rug.inputs["Value"])
    lig.new(rug.outputs["Result"], bsdf.inputs["Roughness"])
    # trincas: bordas de células de Voronoi, entortadas por um ruído
    torto = nos.new("ShaderNodeTexNoise")
    torto.inputs["Scale"].default_value = 60
    torto.inputs["Detail"].default_value = 3
    lig.new(coord.outputs["Object"], torto.inputs["Vector"])
    soma = nos.new("ShaderNodeVectorMath")
    soma.operation = "MULTIPLY_ADD"
    soma.inputs[1].default_value = (0.006, 0.006, 0.006)
    lig.new(torto.outputs["Color"], soma.inputs[0])
    lig.new(coord.outputs["Object"], soma.inputs[2])
    celulas = nos.new("ShaderNodeTexVoronoi")
    celulas.feature = "DISTANCE_TO_EDGE"
    celulas.inputs["Scale"].default_value = 115
    lig.new(soma.outputs["Vector"], celulas.inputs["Vector"])
    trinca = nos.new("ShaderNodeMapRange")
    trinca.inputs["From Min"].default_value = 0.0
    trinca.inputs["From Max"].default_value = 0.05
    lig.new(celulas.outputs["Distance"], trinca.inputs["Value"])
    escurece = nos.new("ShaderNodeMix")
    escurece.data_type = "RGBA"
    escurece.blend_type = "MULTIPLY"
    escurece.inputs["Factor"].default_value = 1.0
    lig.new(cor.outputs["Color"], escurece.inputs["A"])
    claro = nos.new("ShaderNodeMapRange")
    claro.inputs["To Min"].default_value = 0.72
    lig.new(trinca.outputs["Result"], claro.inputs["Value"])
    lig.new(claro.outputs["Result"], escurece.inputs["B"])
    lig.new(escurece.outputs["Result"], bsdf.inputs["Base Color"])
    grao = nos.new("ShaderNodeTexNoise")
    grao.inputs["Scale"].default_value = 1400
    lig.new(coord.outputs["Object"], grao.inputs["Vector"])
    relevo = nos.new("ShaderNodeBump")
    relevo.inputs["Strength"].default_value = 0.12
    relevo.inputs["Distance"].default_value = 0.0003
    lig.new(grao.outputs["Fac"], relevo.inputs["Height"])
    relevo2 = nos.new("ShaderNodeBump")
    relevo2.inputs["Strength"].default_value = 0.12
    relevo2.inputs["Distance"].default_value = 0.0004
    lig.new(trinca.outputs["Result"], relevo2.inputs["Height"])
    lig.new(relevo.outputs["Normal"], relevo2.inputs["Normal"])
    lig.new(relevo2.outputs["Normal"], bsdf.inputs["Normal"])
    return m


CERAMICA = ceramica("Carbono_ceramica")
CARBONO = e.material("Carbono_aletas", (0.035, 0.035, 0.037), 0.2, 0.55, grao=0.1, escala_grao=1500)
CHAPEU = e.material("Chapeu", (0.045, 0.047, 0.05), 1.0, 0.38, grao=0.06, manchas=0.06, sujeira=0.35)
INOX = e.material("Inox", (0.62, 0.62, 0.64), 0.85, 0.34, grao=0.03, sujeira=0.25)
ACO = e.material("Aco", (0.5, 0.5, 0.52), 1.0, 0.3, grao=0.04, sujeira=0.2)
ACO_ESCURO = e.material("Aco_escuro", (0.16, 0.16, 0.17), 1.0, 0.36, grao=0.05, sujeira=0.3)
BORRACHA = e.material("Borracha", (0.012, 0.012, 0.012), 0.0, 0.6)
CORES_PINCA = {"amarela": (0.56, 0.33, 0.0), "vermelha": (0.42, 0.012, 0.009)}
PINCA = e.material("Pinca", CORES_PINCA[COR_PINCA], 0.0, 0.28, verniz=0.5, sujeira=0.35, grao=0.04)


# ---- disco ----------------------------------------------------------------------
R_IN, R_OUT = 0.134, 0.205
pistas = []
for y_a, y_b in ((-0.018, -0.0075), (0.0075, 0.018)):
    pistas.append(e.torno_fechado("Pista", [(R_IN, y_a), (R_OUT - 0.0008, y_a), (R_OUT, y_a + 0.0008),
                                            (R_OUT, y_b - 0.0008), (R_OUT - 0.0008, y_b), (R_IN, y_b)],
                                  (0, 0, 0), (0, 1, 0), CERAMICA, lados=192))
furos = []
for g in range(30):
    for n, r in enumerate((0.15, 0.164, 0.178, 0.192)):
        a = math.radians(g * 12 + n * 3)
        furos.append(e.cilindro("Furo", (r * math.cos(a), 0, r * math.sin(a)), (0, 1, 0), 0.0029, 0.05, ACO,
                                lados=20, chanfrar=0))
e.furar(pistas, furos)
# as pistas são planas: sombreamento chapado evita borrões em volta dos furos
for pista in pistas:
    pista.data.polygons.foreach_set("use_smooth", np.zeros(len(pista.data.polygons), dtype=bool))
for n in range(54):
    a = math.radians(n * 360 / 54)
    meio = (R_IN + R_OUT) / 2 + 0.002
    aleta = e.caixa("Aleta", (meio * math.cos(a), 0, meio * math.sin(a)), (R_OUT - R_IN - 0.006, 0.0152, 0.0046),
                    CARBONO, 0.0008, 1)
    aleta.rotation_euler = (0, -(a + math.radians(12)), 0)

# chapéu escuro, plano, com os furos das rodas
chapeu = e.torno_fechado("Chapeu", [(0.04, -0.019), (0.1392, -0.019), (0.1392, -0.0248), (0.1378, -0.0262),
                                    (0.0415, -0.0262), (0.04, -0.0248)], (0, 0, 0), (0, 1, 0), CHAPEU, lados=160)
furos_roda = []
for n in range(5):
    a = math.radians(n * 72 + 90)
    furos_roda.append(e.cilindro("Furo_roda", (0.064 * math.cos(a), -0.022, 0.064 * math.sin(a)), (0, 1, 0),
                                 0.0085, 0.03, ACO, lados=32, chanfrar=0))
e.furar([chapeu], furos_roda)
chapeu.data.polygons.foreach_set("use_smooth", np.zeros(len(chapeu.data.polygons), dtype=bool))
e.torno_fechado("Flange_cubo", [(0.03, -0.0188), (0.08, -0.0188), (0.08, -0.012), (0.03, -0.012)],
                (0, 0, 0), (0, 1, 0), ACO_ESCURO, lados=96)
for a in (100, 280):
    a = math.radians(a)
    p = Vector((0.05 * math.cos(a), -0.0262, 0.05 * math.sin(a)))
    e.torno("Parafuso_chapeu", [(0.0, 0.0), (0.0048, 0.0), (0.0045, -0.0012), (0.003, -0.0022), (0.0, -0.0025)],
            p, (0, 1, 0), ACO, lados=32)
# ponta do cubo, porca do semieixo e a ponta do eixo
e.torno("Cubo", [(0.0, -0.025), (0.037, -0.025), (0.037, -0.04), (0.034, -0.043), (0.0, -0.043)],
        (0, 0, 0), (0, 1, 0), ACO_ESCURO, lados=96)
e.cilindro("Porca_eixo", (0, -0.051, 0), (0, -1, 0), 0.022, 0.016, ACO, lados=6, chanfrar=0.0012)
e.torno("Ponta_eixo", [(0.0, -0.059), (0.011, -0.059), (0.011, -0.067), (0.009, -0.069), (0.004, -0.069),
                       (0.004, -0.066), (0.0, -0.066)], (0, 0, 0), (0, 1, 0), ACO_ESCURO, lados=48)

# doze presilhas de inox: sobem do chapéu e descem sobre a pista
for n in range(12):
    a = math.radians(n * 30 + 15)
    ca, sa = math.cos(a), math.sin(a)

    def peca(nome, r, y, tam, inclina=0.0, t=0.0):
        centro = (r * ca - t * sa, y, r * sa + t * ca)
        obj = e.caixa(nome, centro, tam, INOX, 0.0004, 1)
        obj.rotation_mode = "ZYX"
        obj.rotation_euler = (0, -a, inclina)
        return obj

    peca("Presilha_base", 0.131, -0.02685, (0.0165, 0.0017, 0.022))
    peca("Presilha_dobra", 0.14075, -0.0228, (0.0089, 0.0017, 0.016), math.atan2(0.008, 0.0035))
    peca("Presilha_ponta", 0.1475, -0.01885, (0.011, 0.0017, 0.016))
    for lado in (-1, 1):
        peca("Presilha_aba", 0.131, -0.0292, (0.0165, 0.005, 0.0017), t=lado * 0.0102)
    p = Vector((0.131 * ca, -0.0277, 0.131 * sa))
    e.torno("Presilha_parafuso", [(0.0, 0.0), (0.0048, 0.0), (0.0048, -0.0018), (0.0038, -0.0029),
                                  (0.0, -0.0029)], p, (0, 1, 0), INOX, lados=24)


# ---- pinça monobloco de seis pistões (campo de distância) ------------------------
RC = 0.175


def pinca(px, py, pz):
    r = np.sqrt(px * px + pz * pz)
    s = RC * np.arctan2(pz, -px)
    corpo = sdf.caixa(s, r, py, (0, 0.178, -0.001), (0.118, 0.05, 0.057), 0.021)
    fenda = sdf.caixa(s, r, py, (0, 0.16, 0), (0.2, 0.052, 0.0205), 0.0)
    d = sdf.smax(corpo, -fenda, 0.003)
    # três pistões de cada lado, de tamanhos diferentes; por fora aparecem como cúpulas
    for si, rp in ((-0.073, 0.0245), (0.0, 0.027), (0.075, 0.0295)):
        for lado in (-1, 1):
            cupula = sdf.cilindro(py, s, r, lado * 0.05, si, 0.165, rp + 0.006, 0.0145, 0.008)
            d = sdf.smin(d, cupula, 0.006)
    # friso que contorna a face, deixa a pinça com cara de peça usinada
    friso = sdf.caixa(s, r, py, (0, 0.178, -0.058), (0.112, 0.046, 0.003), 0.006)
    d = sdf.smax(d, -sdf.smax(friso, -sdf.caixa(s, r, py, (0, 0.178, -0.058), (0.106, 0.04, 0.005), 0.004),
                              0.001), 0.0015)
    # janela de cima, por onde se vê o fundo das pastilhas
    janela = sdf.caixa(s, r, py, (0, 0.228, 0), (0.068, 0.02, 0.016), 0.006)
    d = sdf.smax(d, -janela, 0.003)
    return d


x0, y0, z0 = -0.25, -0.08, -0.16
xs = np.arange(x0, -0.1, PASSO, dtype=np.float32)
ys = np.arange(y0, 0.08, PASSO, dtype=np.float32)
zs = np.arange(z0, 0.16, PASSO, dtype=np.float32)
PX, PY, PZ = np.meshgrid(xs, ys, zs, indexing="ij")
e.objeto_de_campo("Pinca", pinca(PX, PY, PZ), (x0, y0, z0), PASSO, PINCA)
del PX, PY, PZ


def na_pinca(s, r, y):
    t = s / RC
    return Vector((-r * math.cos(t), y, r * math.sin(t)))


# pastilhas (só o fundo de aço aparece pela janela e pelas pontas)
for lado in (-1, 1):
    e.caixa("Pastilha", na_pinca(0, 0.171, lado * 0.0255), (0.06, 0.011, 0.16), ACO_ESCURO, 0.001, 1)
# parafusos da ponte, na face de fora
for s in (-0.099, 0.099):
    base = na_pinca(s, 0.197, -0.0595)
    e.cilindro("Arruela_ponte", base + Vector((0, -0.001, 0)), (0, -1, 0), 0.012, 0.002, ACO, lados=40)
    e.cilindro("Parafuso_ponte", base + Vector((0, -0.006, 0)), (0, -1, 0), 0.0095, 0.009, ACO, lados=12,
               chanfrar=0.0008)
# pino das pastilhas, atravessando a janela
pino_a, pino_b = na_pinca(-0.02, 0.236, -0.028), na_pinca(-0.02, 0.236, 0.028)
e.cilindro("Pino_pastilha", (pino_a + pino_b) / 2, (0, 1, 0), 0.0032, 0.062, INOX, lados=24, chanfrar=0.0004)
# sangrador com a capa de borracha, na ponta de cima
t = 0.104 / RC
radial = Vector((-math.cos(t), 0, math.sin(t)))
base = na_pinca(0.104, 0.218, -0.038)
e.cilindro("Sangrador_sext", base + radial * 0.004, radial, 0.0055, 0.007, ACO, lados=6, chanfrar=0.0005)
e.cilindro("Sangrador", base + radial * 0.012, radial, 0.0028, 0.012, ACO, lados=20, chanfrar=0.0003)
e.torno("Capa_sangrador", [(0.0, 0.012), (0.0045, 0.012), (0.0048, 0.02), (0.004, 0.023), (0.0, 0.024)],
        base, radial, BORRACHA, lados=32)


# ---- estúdio, câmera e render ---------------------------------------------------
bpy.context.view_layer.update()
cena = bpy.context.scene
z_min = min((o.matrix_world @ Vector(c)).z for o in cena.objects if o.type == "MESH" and not o.hide_render
            for c in o.bound_box)
e.chao_de_sombra(z_min)
ALVO = Vector((-0.02, 0.0, 0.0))
e.estudio(ALVO, virar=True)
e.camera(ALVO, (0.34, -0.9, 0.3), 1.6, lente=85)
e.renderizar(SAIDA, LARGURA, 0.92, AMOSTRAS)
