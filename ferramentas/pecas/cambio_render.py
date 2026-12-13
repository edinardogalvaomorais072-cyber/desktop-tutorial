"""Renderiza o câmbio de dupla embreagem recortado (fundo transparente).

Lê o corpo fundido feito pelo cambio_corpo.py, junta as peças usinadas
(flanges, parafusos, trocador de calor, conectores), monta um estúdio com
softboxes e renderiza no Cycles com fundo transparente e a sombra no chão.

Uso: python cambio_render.py corpo.npz saida.png [largura] [amostras]
"""
import math
import sys

import bpy
import numpy as np
from mathutils import Vector

sys.path.insert(0, __file__.rsplit("/", 1)[0])
from cambio_corpo import (CAIXA_MEIA, DIF_X, DIF_Z, JUNTA_X, escala_frente,  # noqa: E402
                          pontos_junta, pontos_tampa)

CORPO = sys.argv[1] if len(sys.argv) > 1 else "/tmp/cambio/corpo.npz"
SAIDA = sys.argv[2] if len(sys.argv) > 2 else "/tmp/cambio/cambio.png"
LARGURA = int(sys.argv[3]) if len(sys.argv) > 3 else 1600
AMOSTRAS = int(sys.argv[4]) if len(sys.argv) > 4 else 160

bpy.ops.wm.read_factory_settings(use_empty=True)
cena = bpy.context.scene


# ---- materiais -------------------------------------------------------------------
def material(nome, cor, metal, rug, grao=0.0, manchas=0.0, escala_grao=900.0, sujeira=0.0):
    m = bpy.data.materials.new(nome)
    m.use_nodes = True
    nos, lig = m.node_tree.nodes, m.node_tree.links
    bsdf = nos["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*cor, 1)
    bsdf.inputs["Metallic"].default_value = metal
    bsdf.inputs["Roughness"].default_value = rug
    coord = nos.new("ShaderNodeTexCoord")
    if grao:
        ruido = nos.new("ShaderNodeTexNoise")
        ruido.inputs["Scale"].default_value = escala_grao
        ruido.inputs["Detail"].default_value = 3
        lig.new(coord.outputs["Object"], ruido.inputs["Vector"])
        relevo = nos.new("ShaderNodeBump")
        relevo.inputs["Strength"].default_value = grao
        relevo.inputs["Distance"].default_value = 0.0004
        lig.new(ruido.outputs["Fac"], relevo.inputs["Height"])
        lig.new(relevo.outputs["Normal"], bsdf.inputs["Normal"])
    if manchas:
        grande = nos.new("ShaderNodeTexNoise")
        grande.inputs["Scale"].default_value = 7
        grande.inputs["Detail"].default_value = 5
        lig.new(coord.outputs["Object"], grande.inputs["Vector"])
        rampa = nos.new("ShaderNodeMapRange")
        rampa.inputs["To Min"].default_value = rug - manchas
        rampa.inputs["To Max"].default_value = rug + manchas
        rampa.inputs["From Min"].default_value = 0.35
        rampa.inputs["From Max"].default_value = 0.65
        lig.new(grande.outputs["Fac"], rampa.inputs["Value"])
        lig.new(rampa.outputs["Result"], bsdf.inputs["Roughness"])
        mistura = nos.new("ShaderNodeMix")
        mistura.data_type = "RGBA"
        mistura.inputs["A"].default_value = (*[c * 0.86 for c in cor], 1)
        mistura.inputs["B"].default_value = (*cor, 1)
        lig.new(grande.outputs["Fac"], mistura.inputs["Factor"])
        lig.new(mistura.outputs["Result"], bsdf.inputs["Base Color"])
    if sujeira:
        # cantos e frestas ficam mais escuros, como numa peça fundida de verdade
        ao = nos.new("ShaderNodeAmbientOcclusion")
        ao.inputs["Distance"].default_value = 0.025
        ao.samples = 8
        escurece = nos.new("ShaderNodeMix")
        escurece.data_type = "RGBA"
        escurece.blend_type = "MULTIPLY"
        escurece.inputs["Factor"].default_value = 1.0
        rampa_ao = nos.new("ShaderNodeMapRange")
        rampa_ao.inputs["To Min"].default_value = 1 - sujeira
        lig.new(ao.outputs["AO"], rampa_ao.inputs["Value"])
        cor_atual = bsdf.inputs["Base Color"].links[0].from_socket if bsdf.inputs["Base Color"].links else None
        if cor_atual:
            lig.new(cor_atual, escurece.inputs["A"])
        else:
            escurece.inputs["A"].default_value = (*cor, 1)
        lig.new(rampa_ao.outputs["Result"], escurece.inputs["B"])
        lig.new(escurece.outputs["Result"], bsdf.inputs["Base Color"])
    return m


FUNDIDO = material("Aluminio_fundido", (0.47, 0.47, 0.465), 1.0, 0.47, grao=0.4, manchas=0.1,
                   escala_grao=550, sujeira=0.45)
USINADO = material("Aluminio_usinado", (0.80, 0.80, 0.79), 1.0, 0.2, grao=0.03, escala_grao=3000)
TROCADOR = material("Aluminio_trocador", (0.70, 0.71, 0.71), 1.0, 0.3, grao=0.05)
ACO = material("Aco", (0.52, 0.52, 0.54), 1.0, 0.28, grao=0.04)
ACO_ESCURO = material("Aco_escuro", (0.16, 0.16, 0.17), 1.0, 0.34, grao=0.05)
PLASTICO = material("Plastico", (0.018, 0.018, 0.02), 0.0, 0.48, grao=0.08, escala_grao=1500)
BORRACHA = material("Borracha", (0.012, 0.012, 0.012), 0.0, 0.7)


# ---- corpo fundido ---------------------------------------------------------------
dados = np.load(CORPO)
verts, faces = dados["verts"], dados["faces"]
# a ordem dos vértices precisa deixar a normal para fora: confere pela face mais alta
v0, v1, v2 = verts[faces[:, 0]], verts[faces[:, 1]], verts[faces[:, 2]]
normais = np.cross(v1 - v0, v2 - v0)
alta = np.argmax((v0[:, 2] + v1[:, 2] + v2[:, 2]))
if normais[alta, 2] < 0:
    faces = faces[:, ::-1].copy()

malha = bpy.data.meshes.new("Corpo")
malha.vertices.add(len(verts))
malha.vertices.foreach_set("co", verts.ravel())
malha.loops.add(faces.size)
malha.loops.foreach_set("vertex_index", faces.ravel())
malha.polygons.add(len(faces))
malha.polygons.foreach_set("loop_start", np.arange(0, faces.size, 3, dtype=np.int32))
malha.update(calc_edges=True)
malha.polygons.foreach_set("use_smooth", np.ones(len(faces), dtype=bool))
malha.materials.append(FUNDIDO)
corpo = bpy.data.objects.new("Corpo", malha)
cena.collection.objects.link(corpo)
z_chao = float(verts[:, 2].min())


# ---- peças usinadas --------------------------------------------------------------
def alinhar(obj, direcao):
    obj.rotation_mode = "QUATERNION"
    obj.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(Vector(direcao).normalized())


def chanfro(obj, largura=0.0006, segmentos=2):
    mod = obj.modifiers.new("Chanfro", "BEVEL")
    mod.width = largura
    mod.segments = segmentos
    mod.limit_method = "ANGLE"
    return obj


def cilindro(nome, centro, direcao, raio, altura, mat, lados=48, chanfrar=0.0006):
    bpy.ops.mesh.primitive_cylinder_add(vertices=lados, radius=raio, depth=altura, location=centro)
    obj = bpy.context.object
    obj.name = nome
    alinhar(obj, direcao)
    obj.data.materials.append(mat)
    bpy.ops.object.shade_smooth()
    if chanfrar:
        chanfro(obj, chanfrar)
    return obj


def caixa(nome, centro, tamanho, mat, chanfrar=0.002, segmentos=3):
    bpy.ops.mesh.primitive_cube_add(size=1, location=centro)
    obj = bpy.context.object
    obj.name = nome
    obj.scale = tamanho
    bpy.ops.object.transform_apply(scale=True)
    obj.data.materials.append(mat)
    bpy.ops.object.shade_smooth()
    if chanfrar:
        chanfro(obj, chanfrar, segmentos)
    return obj


def parafuso(base, direcao, raio=0.0085, mat=ACO):
    """Parafuso sextavado com flange, saindo da superfície em 'base' na 'direcao'."""
    d = Vector(direcao).normalized()
    base = Vector(base)
    cilindro("Arruela", base + d * 0.0012, d, raio * 1.35, 0.0024, mat, lados=32)
    cilindro("Cabeca", base + d * 0.0055, d, raio, 0.0065, mat, lados=6, chanfrar=0.0007)


# parafusos da junta do sino (virados para a frente)
for cy, cz in pontos_junta():
    parafuso((JUNTA_X - 0.023, cy, cz), (-1, 0, 0))
# parafusos da tampa da frente
for cy, cz in pontos_tampa():
    parafuso((-0.378, cy, cz), (-1, 0, 0), raio=0.0075)
# face usinada do ressalto da tampa, com o bujão de óleo
cilindro("Face_tampa", (-0.3875, 0, 0), (-1, 0, 0), 0.044, 0.0015, USINADO, lados=64)
cilindro("Bujao", (-0.392, 0, 0), (-1, 0, 0), 0.016, 0.008, ACO, lados=6, chanfrar=0.0008)

# saídas do diferencial: flange de aço com seis parafusos Allen
for lado in (-1, 1):
    y = lado * 0.215
    cilindro("Retentor", (DIF_X, y + lado * 0.002, DIF_Z), (0, lado, 0), 0.071, 0.004, BORRACHA, lados=64)
    cilindro("Flange_saida", (DIF_X, y + lado * 0.014, DIF_Z), (0, lado, 0), 0.064, 0.02, ACO_ESCURO, lados=64,
             chanfrar=0.0015)
    cilindro("Cubo_saida", (DIF_X, y + lado * 0.03, DIF_Z), (0, lado, 0), 0.036, 0.014, ACO_ESCURO, lados=48,
             chanfrar=0.0015)
    cilindro("Tampa_cubo", (DIF_X, y + lado * 0.0372, DIF_Z), (0, lado, 0), 0.022, 0.002, USINADO, lados=48)
    for n in range(6):
        a = math.radians(30 + 60 * n)
        cx, cz = DIF_X + 0.05 * math.cos(a), DIF_Z + 0.05 * math.sin(a)
        cilindro("Allen", (cx, y + lado * 0.0275, DIF_Z + 0.05 * math.sin(a)), (0, lado, 0), 0.0075, 0.007, ACO,
                 lados=32, chanfrar=0.0008)
        cilindro("Allen_furo", (cx, y + lado * 0.0312, cz), (0, lado, 0), 0.0036, 0.0012, BORRACHA, lados=6,
                 chanfrar=0)

# apoios do coxim: topo usinado com furo roscado
for cy in (-0.065, 0.065):
    cilindro("Face_coxim", (-0.22, cy, 0.1575), (0, 0, 1), 0.027, 0.0015, USINADO, lados=48)
    cilindro("Furo_coxim", (-0.22, cy, 0.1584), (0, 0, 1), 0.008, 0.0005, BORRACHA, lados=24, chanfrar=0)

# trocador de calor em cima: pilha de placas brasadas
z = 0.151
caixa("Base_trocador", (0.04, 0, z + 0.004), (0.15, 0.115, 0.008), TROCADOR, 0.003)
z += 0.008
for n in range(9):
    caixa("Placa", (0.04, 0, z + 0.0022), (0.142, 0.107, 0.0044), TROCADOR, 0.0018, 2)
    z += 0.0058
caixa("Tampa_trocador", (0.04, 0, z + 0.004), (0.15, 0.115, 0.008), TROCADOR, 0.003)
z += 0.008
for cx in (0.0, 0.08):
    cilindro("Bocal", (cx, 0.025, z + 0.016), (0, 0, 1), 0.011, 0.032, TROCADOR, lados=40, chanfrar=0.001)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.0112, minor_radius=0.0018, location=(cx, 0.025, z + 0.026))
    anel = bpy.context.object
    anel.data.materials.append(TROCADOR)
    bpy.ops.object.shade_smooth()
    cilindro("Tampao", (cx, 0.025, z + 0.034), (0, 0, 1), 0.0135, 0.008, BORRACHA, lados=40, chanfrar=0.0015)
# parafusos que prendem o trocador
for cx in (-0.025, 0.105):
    for cy in (-0.045, 0.045):
        parafuso((cx, cy, z), (0, 0, 1), raio=0.006)

# sensores de rotação nos lados
for lado in (-1, 1):
    y = lado * 0.134
    cilindro("Sensor", (-0.17, y + lado * 0.006, -0.07), (0, lado, 0), 0.015, 0.012, PLASTICO, lados=40,
             chanfrar=0.0012)
    caixa("Sensor_plugue", (-0.17, y + lado * 0.012, -0.05), (0.018, 0.012, 0.026), PLASTICO, 0.0015)

# conector da mecatrônica no cárter
caixa("Conector_base", (-0.15, 0.111, -0.165), (0.07, 0.01, 0.04), PLASTICO, 0.002)
cilindro("Conector", (-0.15, 0.124, -0.165), (0, 1, 0), 0.017, 0.022, PLASTICO, lados=48, chanfrar=0.0015)
caixa("Trava", (-0.15, 0.13, -0.146), (0.014, 0.018, 0.005), PLASTICO, 0.0012)
for cx in (-0.177, -0.123):
    parafuso((cx, 0.116, -0.165), (0, 1, 0), raio=0.005)

# respiro em cima, na frente
cilindro("Respiro", (-0.3, 0.04, 0.142), (0, 0, 1), 0.005, 0.03, ACO, lados=24, chanfrar=0.0005)
cilindro("Respiro_capa", (-0.3, 0.04, 0.16), (0, 0, 1), 0.009, 0.012, BORRACHA, lados=32, chanfrar=0.0015)


# ---- chão que só guarda a sombra -------------------------------------------------
bpy.ops.mesh.primitive_plane_add(size=6, location=(0, 0, z_chao - 0.0005))
chao = bpy.context.object
chao.is_shadow_catcher = True


# ---- estúdio ---------------------------------------------------------------------
alvo = Vector((0.03, 0.0, -0.005))


def luz(nome, pos, energia, tamanho, tamanho_y=None, cor=(1, 1, 1)):
    dados_luz = bpy.data.lights.new(nome, "AREA")
    dados_luz.energy = energia
    dados_luz.color = cor
    if tamanho_y:
        dados_luz.shape = "RECTANGLE"
        dados_luz.size, dados_luz.size_y = tamanho, tamanho_y
    else:
        dados_luz.size = tamanho
    obj = bpy.data.objects.new(nome, dados_luz)
    cena.collection.objects.link(obj)
    obj.location = alvo + Vector(pos)
    direcao = alvo - obj.location
    obj.rotation_euler = direcao.to_track_quat("-Z", "Y").to_euler()
    obj.visible_camera = False
    return obj


luz("Principal", (-1.1, 1.6, 1.5), 75, 0.9)
luz("Topo", (0.2, 0.0, 2.2), 60, 2.0, 1.0)
luz("Recorte_direita", (1.9, -0.9, 0.7), 220, 0.25, 1.6, (0.95, 0.97, 1.0))
luz("Recorte_esquerda", (-1.9, -0.6, 0.6), 170, 0.25, 1.6)
luz("Preenchimento", (0.4, 2.2, 0.1), 8, 1.6)

mundo = bpy.data.worlds.new("Mundo")
mundo.use_nodes = True
# o metal precisa refletir alguma coisa: céu claro em cima, escuro embaixo
nos_m, lig_m = mundo.node_tree.nodes, mundo.node_tree.links
coord_m = nos_m.new("ShaderNodeTexCoord")
sep = nos_m.new("ShaderNodeSeparateXYZ")
lig_m.new(coord_m.outputs["Generated"], sep.inputs["Vector"])
ceu = nos_m.new("ShaderNodeValToRGB")
ceu.color_ramp.elements[0].position = 0.42
ceu.color_ramp.elements[0].color = (0.004, 0.004, 0.0045, 1)
ceu.color_ramp.elements[1].position = 0.75
ceu.color_ramp.elements[1].color = (0.07, 0.072, 0.075, 1)
lig_m.new(sep.outputs["Z"], ceu.inputs["Fac"])
lig_m.new(ceu.outputs["Color"], nos_m["Background"].inputs["Color"])
cena.world = mundo


# ---- câmera ----------------------------------------------------------------------
cam_dados = bpy.data.cameras.new("Camera")
cam_dados.lens = 85
cam = bpy.data.objects.new("Camera", cam_dados)
cena.collection.objects.link(cam)
direcao_cam = Vector((-0.5, 0.84, 0.36)).normalized()
cam.location = alvo + direcao_cam * 2.75
cam.rotation_euler = (alvo - cam.location).to_track_quat("-Z", "Y").to_euler()
cena.camera = cam


# ---- render ----------------------------------------------------------------------
cena.render.engine = "CYCLES"
cena.cycles.device = "CPU"
cena.cycles.samples = AMOSTRAS
cena.cycles.use_denoising = True
cena.cycles.max_bounces = 8
cena.render.film_transparent = True
cena.render.resolution_x = LARGURA
cena.render.resolution_y = round(LARGURA * 0.625)
cena.render.resolution_percentage = 100
cena.render.image_settings.file_format = "PNG"
cena.render.image_settings.color_mode = "RGBA"
cena.render.image_settings.color_depth = "16"
cena.view_settings.view_transform = "AgX"
cena.view_settings.look = "AgX - Medium High Contrast"
cena.render.filepath = SAIDA
bpy.ops.render.render(write_still=True)
print("salvo", SAIDA)
