"""Suspensão dianteira recortada (ilustração própria, não é a peça original).

Duplo A com braços de perfil de asa, manga de eixo fundida, amortecedor com
mola vermelha, disco de freio furado e ventilado e a barra de direção.

Eixos em metros: X para a frente do carro, Y para dentro do carro (o disco
fica em Y = 0, as fixações no chassi em Y ≈ 0,43) e Z para cima, com o
centro da roda na origem.

Uso: python suspensao.py saida.png [largura] [amostras] [passo_mm]
"""
import math
import sys

import bpy
import numpy as np
from mathutils import Vector

sys.path.insert(0, __file__.rsplit("/", 1)[0])
import cambio_corpo as sdf  # noqa: E402
import estudio as e  # noqa: E402

SAIDA = sys.argv[1] if len(sys.argv) > 1 else "/tmp/suspensao/suspensao.png"
LARGURA = int(sys.argv[2]) if len(sys.argv) > 2 else 1600
AMOSTRAS = int(sys.argv[3]) if len(sys.argv) > 3 else 128
PASSO = float(sys.argv[4]) / 1000 if len(sys.argv) > 4 else 0.0015

e.limpar()

FUNDIDO = e.material("Aluminio_fundido", (0.47, 0.47, 0.465), 1.0, 0.45, grao=0.4, manchas=0.1,
                     escala_grao=550, sujeira=0.45)
FORJADO = e.material("Aluminio_forjado", (0.6, 0.6, 0.59), 1.0, 0.3, grao=0.06, manchas=0.06, sujeira=0.3)
USINADO = e.material("Aluminio_usinado", (0.8, 0.8, 0.79), 1.0, 0.2, grao=0.03, escala_grao=3000)
DISCO = e.material("Disco", (0.33, 0.33, 0.34), 1.0, 0.3, grao=0.05, escala_grao=1500, anisotropia=0.75)
CHAPEU = e.material("Chapeu", (0.07, 0.072, 0.078), 1.0, 0.3, grao=0.04, sujeira=0.3)
ACO = e.material("Aco", (0.52, 0.52, 0.54), 1.0, 0.28, grao=0.04)
ACO_PRETO = e.material("Aco_preto", (0.035, 0.035, 0.038), 1.0, 0.42, grao=0.08, sujeira=0.3)
CROMO = e.material("Cromo", (0.86, 0.86, 0.87), 1.0, 0.05)
MOLA = e.material("Mola", (0.36, 0.008, 0.006), 0.0, 0.34, verniz=0.3, sujeira=0.25)
CORPO_AMORT = e.material("Corpo_amortecedor", (0.05, 0.05, 0.056), 1.0, 0.3, grao=0.03, sujeira=0.25)
ROSCA = e.material("Rosca", (0.72, 0.72, 0.72), 1.0, 0.24)
BORRACHA = e.material("Borracha", (0.012, 0.012, 0.012), 0.0, 0.65, grao=0.05, escala_grao=1200)


# ---- manga de eixo fundida (campo de distância) ---------------------------------
def capsula(px, py, pz, a, b, ra, rb):
    a, b = np.asarray(a, np.float32), np.asarray(b, np.float32)
    ba = b - a
    pax, pay, paz = px - a[0], py - a[1], pz - a[2]
    t = np.clip((pax * ba[0] + pay * ba[1] + paz * ba[2]) / float(ba @ ba), 0, 1)
    dx, dy, dz = pax - ba[0] * t, pay - ba[1] * t, paz - ba[2] * t
    return np.sqrt(dx * dx + dy * dy + dz * dz) - (ra + (rb - ra) * t)


BJ_CIMA = (-0.01, 0.13, 0.222)
BJ_BAIXO = (0.0, 0.10, -0.148)
BRACO_DIRECAO = (0.14, 0.117, -0.075)


def manga(px, py, pz):
    k = 0.022
    d = sdf.cilindro(py, px, pz, 0.07, 0.0, 0.0, 0.062, 0.032, 0.01)          # cubo do rolamento
    d = sdf.smin(d, capsula(px, py, pz, (0.0, 0.085, 0.03), (-0.005, 0.115, 0.15), 0.027, 0.02), k)
    d = sdf.smin(d, capsula(px, py, pz, (-0.005, 0.115, 0.15), (BJ_CIMA[0], BJ_CIMA[1], 0.21), 0.02, 0.019), k)
    d = sdf.smin(d, sdf.cilindro(pz, px, py, BJ_CIMA[2], BJ_CIMA[0], BJ_CIMA[1], 0.022, 0.016, 0.004), 0.012)
    d = sdf.smin(d, capsula(px, py, pz, (0.0, 0.08, -0.03), (0.0, 0.10, -0.13), 0.029, 0.022), k)
    d = sdf.smin(d, sdf.cilindro(pz, px, py, BJ_BAIXO[2], BJ_BAIXO[0], BJ_BAIXO[1], 0.025, 0.016, 0.004), 0.012)
    # braço de direção, para a frente
    d = sdf.smin(d, capsula(px, py, pz, (0.035, 0.085, -0.03), (0.135, 0.115, -0.075), 0.019, 0.013), k)
    d = sdf.smin(d, sdf.cilindro(pz, px, py, BRACO_DIRECAO[2], BRACO_DIRECAO[0], BRACO_DIRECAO[1],
                                 0.016, 0.013, 0.004), 0.01)
    # orelhas da pinça, atrás
    for s in (-1, 1):
        d = sdf.smin(d, capsula(px, py, pz, (-0.035, 0.065, s * 0.03), (-0.112, 0.05, s * 0.088), 0.017, 0.013), k)
        d = sdf.smin(d, sdf.cilindro(py, px, pz, 0.05, -0.118, s * 0.09, 0.017, 0.013, 0.003), 0.01)
    # alma entre o pescoço de cima e a orelha de cima
    d = sdf.smin(d, sdf.smax(capsula(px, py, pz, (-0.03, 0.09, 0.06), (-0.09, 0.07, 0.1), 0.012, 0.01),
                             -sdf.cilindro(py, px, pz, 0.07, 0.0, 0.0, 0.05, 0.1), 0.004), 0.015)
    return d


x0, y0, z0 = -0.16, 0.0, -0.2
xs = np.arange(x0, 0.18, PASSO, dtype=np.float32)
ys = np.arange(y0, 0.17, PASSO, dtype=np.float32)
zs = np.arange(z0, 0.26, PASSO, dtype=np.float32)
PX, PY, PZ = np.meshgrid(xs, ys, zs, indexing="ij")
e.objeto_de_campo("Manga", manga(PX, PY, PZ), (x0, y0, z0), PASSO, FUNDIDO)
del PX, PY, PZ
# face usinada do rolamento, para o lado de fora
e.torno("Face_rolamento", [(0.0, 0.0365), (0.055, 0.0365), (0.057, 0.0385), (0.057, 0.045), (0.0, 0.045)],
        (0, 0, 0), (0, 1, 0), USINADO, lados=72)


# ---- disco de freio flutuante, furado e ventilado -------------------------------
def torno_laco(nome, perfil, origem, direcao, mat, lados=128):
    """Superfície de revolução de um perfil fechado (sem repetir o 1º ponto)."""
    import bmesh
    obj = e.torno(nome, list(perfil) + [perfil[0]], origem, direcao, mat, lados=lados, fechar=False)
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.polygons.foreach_set("use_smooth", np.ones(len(obj.data.polygons), dtype=bool))
    obj.data.set_sharp_from_angle(angle=math.radians(35))
    return obj


R_IN, R_OUT = 0.126, 0.204
pistas = []
for y_a, y_b in ((-0.018, -0.0088), (0.0088, 0.018)):
    pistas.append(torno_laco("Pista", [(R_IN, y_a), (R_OUT - 0.0008, y_a), (R_OUT, y_a + 0.0008), (R_OUT, y_b - 0.0008),
                                       (R_OUT - 0.0008, y_b), (R_IN, y_b)], (0, 0, 0), (0, 1, 0), DISCO, lados=192))
# furos: grupos de três em espiral
furos = []
for g in range(24):
    for n, r in enumerate((0.148, 0.166, 0.184)):
        a = math.radians(g * 15 + n * 5)
        furos.append(e.cilindro("Furo", (r * math.cos(a), 0, r * math.sin(a)), (0, 1, 0), 0.0034, 0.05, ACO,
                                lados=20, chanfrar=0))
bpy.ops.object.select_all(action="DESELECT")
for f in furos:
    f.select_set(True)
bpy.context.view_layer.objects.active = furos[0]
bpy.ops.object.join()
broca = bpy.context.object
broca.hide_render = True
for pista in pistas:
    mod = pista.modifiers.new("Furos", "BOOLEAN")
    mod.operation = "DIFFERENCE"
    mod.object = broca
    mod.solver = "MANIFOLD" if "MANIFOLD" in [i.identifier for i in mod.bl_rna.properties["solver"].enum_items] \
        else "EXACT"
# aletas de ventilação entre as pistas, um pouco inclinadas
for n in range(40):
    a = math.radians(n * 9 + 4.5)
    meio = 0.165
    aleta = e.caixa("Aleta", (meio * math.cos(a), 0, meio * math.sin(a)), (0.074, 0.0178, 0.0042), DISCO, 0.0006, 1)
    aleta.rotation_euler = (0, -(a + math.radians(18)), 0)
# chapéu de alumínio e as buchas que seguram a pista flutuante
torno_laco("Chapeu", [(0.1245, 0.003), (0.1245, -0.003), (0.104, -0.003), (0.099, -0.036), (0.093, -0.043),
                      (0.041, -0.043), (0.041, -0.037), (0.090, -0.037), (0.093, -0.034), (0.097, 0.003)],
           (0, 0, 0), (0, 1, 0), CHAPEU, lados=128)
for n in range(12):
    a = math.radians(n * 30 + 15)
    e.cilindro("Bucha", (0.1255 * math.cos(a), 0, 0.1255 * math.sin(a)), (0, 1, 0), 0.0065, 0.04, ACO,
               lados=32, chanfrar=0.0008)
for n in range(5):
    a = math.radians(n * 72 + 36)
    e.parafuso((0.068 * math.cos(a), -0.043, 0.068 * math.sin(a)), (0, -1, 0), ACO, raio=0.0065)
# cubo de trava central com rosca e pinos de arrasto
perfil_cubo = [(0.0, -0.03), (0.039, -0.03), (0.039, -0.047), (0.034, -0.05), (0.034, -0.056)]
h = -0.056
while h > -0.082:
    perfil_cubo += [(0.0325, h - 0.001), (0.034, h - 0.002)]
    h -= 0.002
perfil_cubo += [(0.031, -0.088), (0.012, -0.088), (0.012, -0.086), (0.0, -0.086)]
e.torno("Cubo", perfil_cubo, (0, 0, 0), (0, 1, 0), ACO, lados=96)
for n in range(5):
    a = math.radians(n * 72)
    e.torno("Pino", [(0.0, -0.04), (0.006, -0.04), (0.006, -0.054), (0.0045, -0.057), (0.0, -0.057)],
            (0.056 * math.cos(a), 0, 0.056 * math.sin(a)), (0, 1, 0), USINADO, lados=32)


# ---- braços com perfil de asa ---------------------------------------------------
def perfil_asa(n=28, espessura=0.36):
    x = (1 - np.cos(np.linspace(0, math.pi, n))) / 2
    yt = 5 * espessura * (0.2969 * np.sqrt(x) - 0.126 * x - 0.3516 * x ** 2 + 0.2843 * x ** 3 - 0.1036 * x ** 4)
    cima = np.stack([x, yt], 1)
    baixo = np.stack([x[::-1][1:-1], -yt[::-1][1:-1]], 1)
    return np.concatenate([cima, baixo])


def braco(nome, p0, p1, corda, espessura=0.36, afinar=0.82):
    """Braço reto de p0 a p1, com a borda de ataque para a frente do carro (+X)."""
    p0, p1 = Vector(p0), Vector(p1)
    d = (p1 - p0).normalized()
    c = Vector((1, 0, 0)) - d * d.x
    if c.length < 0.3:  # braço que já corre para a frente: a corda vai para dentro do carro
        c = Vector((0, 1, 0)) - d * d.y
    c.normalize()
    nrm = d.cross(c)
    perfil = perfil_asa(espessura=espessura)
    secoes = [(0.0, 1.0), (0.35, afinar), (0.65, afinar), (1.0, 1.0)]
    verts = []
    for t, escala in secoes:
        centro = p0.lerp(p1, t)
        for x, y in perfil:
            p = centro + c * ((0.4 - x) * corda * escala) + nrm * (y * corda * escala)
            verts.append(p[:])
    m = len(perfil)
    faces = []
    for i in range(len(secoes) - 1):
        for j in range(m):
            j2 = (j + 1) % m
            faces.append((i * m + j, i * m + j2, (i + 1) * m + j2, (i + 1) * m + j))
    obj = e.objeto_de_malha(nome, verts, faces, FORJADO)
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.verts.ensure_lookup_table()
    bm.faces.new([bm.verts[j] for j in range(m)])
    bm.faces.new([bm.verts[(len(secoes) - 1) * m + j] for j in range(m)])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(obj.data)
    bm.free()
    for p in obj.data.polygons:
        p.use_smooth = len(p.vertices) == 4
    return obj


def bucha(centro, eixo):
    """Bucha do chassi: luva de alumínio, borracha e a luva de aço com parafuso."""
    eixo = Vector(eixo).normalized()
    e.torno("Luva", [(0.0155, -0.021), (0.022, -0.021), (0.0235, -0.019), (0.0235, 0.019), (0.022, 0.021),
                     (0.0155, 0.021)], centro, eixo, FORJADO, lados=64, fechar=False)
    e.torno("Borracha_bucha", [(0.009, -0.019), (0.0158, -0.019), (0.0158, 0.019), (0.009, 0.019)],
            centro, eixo, BORRACHA, lados=48, fechar=False)
    e.torno("Luva_aco", [(0.0, -0.027), (0.009, -0.027), (0.009, 0.027), (0.0, 0.027)], centro, eixo, ACO, lados=40)
    e.parafuso(Vector(centro) + eixo * 0.027, eixo, ACO, raio=0.0095)


def pivo(centro, mat=FORJADO, raio=0.023, altura=0.024):
    e.torno("Pivo", [(0.0, -altura / 2), (raio - 0.002, -altura / 2), (raio, -altura / 2 + 0.002),
                     (raio, altura / 2 - 0.002), (raio - 0.002, altura / 2), (0.0, altura / 2)],
            centro, (0, 0, 1), mat, lados=64)


# braço de cima: pivô sobre a manga e duas buchas no chassi
PIVO_CIMA = Vector((BJ_CIMA[0], BJ_CIMA[1], 0.25))
CIMA_F, CIMA_T = Vector((0.14, 0.40, 0.262)), Vector((-0.16, 0.40, 0.272))
e.torno("Coifa_cima", [(0.013, 0.236), (0.017, 0.24), (0.016, 0.243), (0.012, 0.246)], (BJ_CIMA[0], BJ_CIMA[1], 0),
        (0, 0, 1), BORRACHA, lados=48, fechar=False)
pivo(PIVO_CIMA)
for alvo in (CIMA_F, CIMA_T):
    braco("Braco_cima", PIVO_CIMA + (alvo - PIVO_CIMA).normalized() * 0.012, alvo, 0.066, espessura=0.34)
eixo_cima = (CIMA_F - CIMA_T).normalized()
for alvo in (CIMA_F, CIMA_T):
    bucha(alvo, eixo_cima)

# braço de baixo, maior
PIVO_BAIXO = Vector((BJ_BAIXO[0], BJ_BAIXO[1], -0.177))
BAIXO_F, BAIXO_T = Vector((0.2, 0.43, -0.15)), Vector((-0.19, 0.43, -0.14))
e.torno("Coifa_baixo", [(0.012, -0.164), (0.017, -0.167), (0.016, -0.17), (0.013, -0.172)],
        (BJ_BAIXO[0], BJ_BAIXO[1], 0), (0, 0, 1), BORRACHA, lados=48, fechar=False)
pivo(PIVO_BAIXO, raio=0.026, altura=0.026)
for alvo in (BAIXO_F, BAIXO_T):
    braco("Braco_baixo", PIVO_BAIXO + (alvo - PIVO_BAIXO).normalized() * 0.014, alvo, 0.08, espessura=0.34)
eixo_baixo = (BAIXO_F - BAIXO_T).normalized()
for alvo in (BAIXO_F, BAIXO_T):
    bucha(alvo, eixo_baixo)

# travessa no braço de baixo, onde o amortecedor apoia
t_trav = (0.29 - BJ_BAIXO[1]) / (0.43 - BJ_BAIXO[1])
trav_f, trav_t = PIVO_BAIXO.lerp(BAIXO_F, t_trav), PIVO_BAIXO.lerp(BAIXO_T, t_trav)
braco("Travessa", trav_f, trav_t, 0.03, espessura=0.4, afinar=0.9)
BASE_AMORT = Vector(((trav_f.x + trav_t.x) / 2, 0.29, (trav_f.z + trav_t.z) / 2 + 0.022))
for s in (-1, 1):
    e.caixa("Garfo", BASE_AMORT + Vector((s * 0.013, 0, -0.008)), (0.006, 0.03, 0.034), FORJADO, 0.002)
e.cilindro("Olhal", BASE_AMORT, (1, 0, 0), 0.016, 0.02, CORPO_AMORT, lados=48, chanfrar=0.0012)
e.cilindro("Pino_olhal", BASE_AMORT, (1, 0, 0), 0.006, 0.04, ACO, lados=24, chanfrar=0.0006)


# ---- amortecedor com mola -------------------------------------------------------
TOPO_AMORT = Vector((0.0, 0.36, 0.47))
eixo_amort = (TOPO_AMORT - BASE_AMORT).normalized()
comp = (TOPO_AMORT - BASE_AMORT).length


def em(h):
    return BASE_AMORT + eixo_amort * h


e.torno("Corpo", [(0.0, 0.012), (0.017, 0.012), (0.02, 0.03), (0.026, 0.04), (0.026, 0.3), (0.0, 0.3)],
        BASE_AMORT, eixo_amort, CORPO_AMORT, lados=72)
rosca = [(0.0, 0.3), (0.0285, 0.3)]
h = 0.302
while h < 0.43:
    rosca += [(0.0285, h), (0.0272, h + 0.0012), (0.0285, h + 0.0024)]
    h += 0.0024
rosca += [(0.0285, 0.432), (0.024, 0.436), (0.024, 0.444), (0.0, 0.444)]
e.torno("Rosca", rosca, BASE_AMORT, eixo_amort, ROSCA, lados=72)
e.torno("Contraporca", [(0.0, 0.392), (0.04, 0.392), (0.041, 0.394), (0.041, 0.401), (0.04, 0.403), (0.0, 0.403)],
        BASE_AMORT, eixo_amort, CORPO_AMORT, lados=72)
e.torno("Prato", [(0.0, 0.405), (0.046, 0.405), (0.048, 0.408), (0.048, 0.415), (0.046, 0.418), (0.0, 0.418)],
        BASE_AMORT, eixo_amort, CORPO_AMORT, lados=72)
e.torno("Haste", [(0.0, 0.44), (0.011, 0.44), (0.011, 0.6), (0.0, 0.6)], BASE_AMORT, eixo_amort, CROMO, lados=48)
batente = [(0.0, 0.53)]
h = 0.53
for n in range(6):
    batente += [(0.017, h), (0.021, h + 0.004)]
    h += 0.008
batente += [(0.017, h), (0.0, h)]
e.torno("Batente", batente, BASE_AMORT, eixo_amort, BORRACHA, lados=48)
e.torno("Prato_cima", [(0.0, 0.585), (0.05, 0.585), (0.052, 0.588), (0.052, 0.594), (0.05, 0.597), (0.0, 0.597)],
        BASE_AMORT, eixo_amort, USINADO, lados=72)
e.torno("Coxim", [(0.0, 0.6), (0.06, 0.6), (0.063, 0.603), (0.063, 0.611), (0.06, 0.614), (0.016, 0.614),
                  (0.0, 0.614)], BASE_AMORT, eixo_amort, USINADO, lados=72)
e.cilindro("Porca_topo", em(0.62), eixo_amort, 0.012, 0.012, ACO, lados=6, chanfrar=0.0008)
_, u, v = e.base_do_eixo(eixo_amort)
for n in range(3):
    a = math.radians(n * 120 + 30)
    pos = em(0.614) + (u * math.cos(a) + v * math.sin(a)) * 0.046
    e.cilindro("Prisioneiro", pos + eixo_amort * 0.013, eixo_amort, 0.0042, 0.026, ACO, lados=16, chanfrar=0.0004)
    e.cilindro("Porca_coxim", pos + eixo_amort * 0.0035, eixo_amort, 0.0075, 0.006, ACO, lados=6, chanfrar=0.0006)

# mola helicoidal vermelha, com as pontas assentadas
R_MOLA, FIO = 0.042, 0.0074
h0, h1, voltas = 0.418 + FIO, 0.585 - FIO, 5.25
pontos = []
passos = int(voltas * 48)
for i in range(passos + 1):
    t = i / passos
    ang = t * voltas * 2 * math.pi
    # nas pontas a espira fica deitada (passo quase zero)
    s = t * voltas
    if s < 0.75:
        hh = h0 + (s / 0.75) ** 2 * 0.75 * 0.006
    elif s > voltas - 0.75:
        r = (voltas - s) / 0.75
        hh = h1 - r ** 2 * 0.75 * 0.006
    else:
        hh = None
    if hh is None:
        a_ini, a_fim = h0 + 0.0045, h1 - 0.0045
        hh = a_ini + (s - 0.75) / (voltas - 1.5) * (a_fim - a_ini)
    p = em(hh) + (u * math.cos(ang) + v * math.sin(ang)) * R_MOLA
    pontos.append(p[:])
mola = e.tubo("Mola", pontos, FIO, MOLA, resolucao=16)


# ---- barra de direção -----------------------------------------------------------
TERMINAL = Vector((BRACO_DIRECAO[0], BRACO_DIRECAO[1], BRACO_DIRECAO[2] - 0.024))
e.esfera("Terminal", TERMINAL, 0.017, ACO_PRETO).scale = (1, 1, 0.8)
zt = BRACO_DIRECAO[2]
e.torno("Coifa_terminal", [(0.008, zt - 0.013), (0.012, zt - 0.009), (0.011, zt - 0.006), (0.007, zt - 0.005)],
        (BRACO_DIRECAO[0], BRACO_DIRECAO[1], 0), (0, 0, 1), BORRACHA, lados=40, fechar=False)
FIM_BARRA = Vector((0.152, 0.52, TERMINAL.z - 0.004))
eixo_barra = (FIM_BARRA - TERMINAL).normalized()


def na_barra(y):
    t = (y - TERMINAL.y) / (FIM_BARRA.y - TERMINAL.y)
    return TERMINAL.lerp(FIM_BARRA, t)


e.torno("Haste_terminal", [(0.0, 0.0), (0.011, 0.0), (0.011, 0.06), (0.0, 0.06)], TERMINAL, eixo_barra,
        ACO_PRETO, lados=40)
e.cilindro("Contraporca_barra", na_barra(TERMINAL.y + 0.066), eixo_barra, 0.0135, 0.008, ACO, lados=6,
           chanfrar=0.0008)
rosca_barra = [(0.0, 0.07)]
h = 0.07
while h < 0.12:
    rosca_barra += [(0.0082, h), (0.0074, h + 0.001), (0.0082, h + 0.002)]
    h += 0.002
rosca_barra += [(0.0092, 0.12), (0.0092, 0.24), (0.0, 0.24)]
e.torno("Barra", rosca_barra, TERMINAL, eixo_barra, ACO, lados=40)
fole = [(0.009, 0.215), (0.016, 0.222)]
h = 0.222
for n in range(8):
    fole += [(0.026, h + 0.006), (0.017, h + 0.012)]
    h += 0.012
fole += [(0.025, h + 0.006), (0.025, h + 0.02)]
e.torno("Fole", fole, TERMINAL, eixo_barra, BORRACHA, lados=64, fechar=False)
fim_fole = h + 0.02
e.torno("Caixa_direcao", [(0.0, fim_fole - 0.004), (0.02, fim_fole - 0.004), (0.026, fim_fole + 0.003),
                          (0.026, fim_fole + 0.034), (0.024, fim_fole + 0.036), (0.0, fim_fole + 0.036)],
        TERMINAL, eixo_barra, CORPO_AMORT, lados=72)
e.torno("Abracadeira", [(0.0255, fim_fole - 0.012), (0.0268, fim_fole - 0.011), (0.0268, fim_fole - 0.006),
                        (0.0255, fim_fole - 0.005)], TERMINAL, eixo_barra, ACO, lados=64, fechar=False)


# ---- estúdio, câmera e render ---------------------------------------------------
cena = bpy.context.scene
bpy.context.view_layer.update()
z_min = min((o.matrix_world @ Vector(c)).z for o in cena.objects if o.type == "MESH" and not o.hide_render
            for c in o.bound_box)
e.chao_de_sombra(z_min)
ALVO = Vector((0.0, 0.2, 0.115))
e.estudio(ALVO)
e.camera(ALVO, (0.78, 0.5, 0.46), 2.5, lente=85)
e.renderizar(SAIDA, LARGURA, 0.9, AMOSTRAS)
