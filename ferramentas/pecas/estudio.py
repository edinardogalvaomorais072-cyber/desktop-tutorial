"""Peças comuns aos renders das peças: materiais, formas, estúdio e render.

O cambio_render.py veio antes e tem a sua própria cópia destas funções; as
peças novas usam este módulo.
"""
import math

import bpy
import numpy as np
from mathutils import Vector


def limpar():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    return bpy.context.scene


# ---- materiais -------------------------------------------------------------------
def material(nome, cor, metal, rug, grao=0.0, manchas=0.0, escala_grao=900.0, sujeira=0.0,
             verniz=0.0, anisotropia=0.0):
    m = bpy.data.materials.new(nome)
    m.use_nodes = True
    nos, lig = m.node_tree.nodes, m.node_tree.links
    bsdf = nos["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*cor, 1)
    bsdf.inputs["Metallic"].default_value = metal
    bsdf.inputs["Roughness"].default_value = rug
    if verniz:
        bsdf.inputs["Coat Weight"].default_value = verniz
        bsdf.inputs["Coat Roughness"].default_value = 0.08
    if anisotropia:
        # marcas de torno: o brilho corre em círculos em volta do eixo Y
        bsdf.inputs["Anisotropic"].default_value = anisotropia
        tangente = nos.new("ShaderNodeTangent")
        tangente.direction_type = "RADIAL"
        tangente.axis = "Y"
        lig.new(tangente.outputs["Tangent"], bsdf.inputs["Tangent"])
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
        # cantos e frestas ficam mais escuros, como numa peça de verdade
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
        if bsdf.inputs["Base Color"].links:
            lig.new(bsdf.inputs["Base Color"].links[0].from_socket, escurece.inputs["A"])
        else:
            escurece.inputs["A"].default_value = (*cor, 1)
        lig.new(rampa_ao.outputs["Result"], escurece.inputs["B"])
        lig.new(escurece.outputs["Result"], bsdf.inputs["Base Color"])
    return m


# ---- malhas ----------------------------------------------------------------------
def objeto_de_malha(nome, verts, faces, mat, suave=True):
    """faces: array (n, k) de índices, todas com o mesmo número de lados."""
    verts = np.asarray(verts, dtype=np.float32)
    faces = np.asarray(faces, dtype=np.int32)
    malha = bpy.data.meshes.new(nome)
    malha.vertices.add(len(verts))
    malha.vertices.foreach_set("co", verts.ravel())
    malha.loops.add(faces.size)
    malha.loops.foreach_set("vertex_index", faces.ravel())
    malha.polygons.add(len(faces))
    malha.polygons.foreach_set("loop_start", np.arange(0, faces.size, faces.shape[1], dtype=np.int32))
    malha.update(calc_edges=True)
    malha.polygons.foreach_set("use_smooth", np.full(len(faces), suave, dtype=bool))
    malha.materials.append(mat)
    obj = bpy.data.objects.new(nome, malha)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def objeto_de_campo(nome, campo, origem, passo, mat):
    """Malha da superfície zero de um campo de distância (marching cubes)."""
    from skimage.measure import marching_cubes
    verts, faces, _, _ = marching_cubes(campo, 0.0, spacing=(passo,) * 3)
    verts += np.asarray(origem, dtype=np.float32)
    v0, v1, v2 = verts[faces[:, 0]], verts[faces[:, 1]], verts[faces[:, 2]]
    normais = np.cross(v1 - v0, v2 - v0)
    alta = np.argmax(v0[:, 2] + v1[:, 2] + v2[:, 2])
    if normais[alta, 2] < 0:
        faces = faces[:, ::-1].copy()
    return objeto_de_malha(nome, verts, faces, mat)


def base_do_eixo(direcao):
    d = Vector(direcao).normalized()
    a = Vector((1, 0, 0)) if abs(d.x) < 0.9 else Vector((0, 1, 0))
    u = d.cross(a).normalized()
    v = d.cross(u)
    return d, u, v


def torno(nome, perfil, origem, direcao, mat, lados=64, fechar=True):
    """Superfície de revolução: perfil = [(raio, altura ao longo do eixo), ...]."""
    d, u, v = base_do_eixo(direcao)
    o = Vector(origem)
    angs = np.linspace(0, 2 * math.pi, lados, endpoint=False)
    verts = []
    for r, h in perfil:
        for a in angs:
            p = o + d * h + (u * math.cos(a) + v * math.sin(a)) * r
            verts.append(p[:])
    n = len(perfil)
    faces = []
    for i in range(n - 1):
        for j in range(lados):
            j2 = (j + 1) % lados
            faces.append((i * lados + j, i * lados + j2, (i + 1) * lados + j2, (i + 1) * lados + j))
    obj = objeto_de_malha(nome, verts, faces, mat)
    if fechar:
        # tampa as pontas que não chegam ao eixo
        bm_tampar(obj, [0, n - 1], lados, perfil)
    obj.data.set_sharp_from_angle(angle=math.radians(35))
    return obj


def bm_tampar(obj, aneis, lados, perfil):
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.verts.ensure_lookup_table()
    for i in aneis:
        if perfil[i][0] > 1e-5:
            bm.faces.new([bm.verts[i * lados + j] for j in range(lados)])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(obj.data)
    bm.free()
    for p in obj.data.polygons:
        p.use_smooth = len(p.vertices) == 4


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
    # só a escala: a origem fica no centro da caixa, para girar no lugar
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.append(mat)
    bpy.ops.object.shade_smooth()
    if chanfrar:
        chanfro(obj, chanfrar, segmentos)
    return obj


def esfera(nome, centro, raio, mat):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24, radius=raio, location=centro)
    obj = bpy.context.object
    obj.name = nome
    obj.data.materials.append(mat)
    bpy.ops.object.shade_smooth()
    return obj


def tubo(nome, pontos, raio, mat, resolucao=12):
    """Tubo que passa pelos pontos (curva com espessura)."""
    curva = bpy.data.curves.new(nome, "CURVE")
    curva.dimensions = "3D"
    curva.bevel_depth = raio
    curva.bevel_resolution = resolucao // 2
    linha = curva.splines.new("POLY")
    linha.points.add(len(pontos) - 1)
    for p, xyz in zip(linha.points, pontos):
        p.co = (*xyz, 1)
    curva.use_fill_caps = True
    obj = bpy.data.objects.new(nome, curva)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat)
    return obj


def parafuso(base, direcao, mat, raio=0.0085):
    """Parafuso sextavado com flange, saindo da superfície em 'base' na 'direcao'."""
    d = Vector(direcao).normalized()
    base = Vector(base)
    cilindro("Arruela", base + d * 0.0012, d, raio * 1.35, 0.0024, mat, lados=32)
    cilindro("Cabeca", base + d * 0.0055, d, raio, 0.0065, mat, lados=6, chanfrar=0.0007)


# ---- estúdio e render ------------------------------------------------------------
def estudio(alvo, escala=1.0, virar=False):
    """Softboxes, recortes e um céu escuro que o metal reflete.

    As luzes foram acertadas para a câmera do lado +Y; com virar=True elas
    passam para o lado -Y, para peças fotografadas do outro lado.
    """
    cena = bpy.context.scene
    alvo = Vector(alvo)

    def luz(nome, pos, energia, tamanho, tamanho_y=None, cor=(1, 1, 1)):
        dados = bpy.data.lights.new(nome, "AREA")
        dados.energy = energia * escala ** 2
        dados.color = cor
        if tamanho_y:
            dados.shape = "RECTANGLE"
            dados.size, dados.size_y = tamanho * escala, tamanho_y * escala
        else:
            dados.size = tamanho * escala
        obj = bpy.data.objects.new(nome, dados)
        cena.collection.objects.link(obj)
        pos = Vector(pos)
        if virar:
            pos.y = -pos.y
        obj.location = alvo + pos * escala
        obj.rotation_euler = (alvo - obj.location).to_track_quat("-Z", "Y").to_euler()
        obj.visible_camera = False
        return obj

    luz("Principal", (-1.1, 1.6, 1.5), 75, 0.9)
    luz("Topo", (0.2, 0.0, 2.2), 60, 2.0, 1.0)
    luz("Recorte_direita", (1.9, -0.9, 0.7), 220, 0.25, 1.6, (0.95, 0.97, 1.0))
    luz("Recorte_esquerda", (-1.9, -0.6, 0.6), 170, 0.25, 1.6)
    luz("Preenchimento", (0.4, 2.2, 0.1), 8, 1.6)

    mundo = bpy.data.worlds.new("Mundo")
    mundo.use_nodes = True
    nos, lig = mundo.node_tree.nodes, mundo.node_tree.links
    coord = nos.new("ShaderNodeTexCoord")
    sep = nos.new("ShaderNodeSeparateXYZ")
    lig.new(coord.outputs["Generated"], sep.inputs["Vector"])
    ceu = nos.new("ShaderNodeValToRGB")
    ceu.color_ramp.elements[0].position = 0.42
    ceu.color_ramp.elements[0].color = (0.004, 0.004, 0.0045, 1)
    ceu.color_ramp.elements[1].position = 0.75
    ceu.color_ramp.elements[1].color = (0.07, 0.072, 0.075, 1)
    lig.new(sep.outputs["Z"], ceu.inputs["Fac"])
    lig.new(ceu.outputs["Color"], nos["Background"].inputs["Color"])
    cena.world = mundo


def chao_de_sombra(z):
    bpy.ops.mesh.primitive_plane_add(size=8, location=(0, 0, z - 0.0005))
    bpy.context.object.is_shadow_catcher = True


def camera(alvo, direcao, distancia, lente=85):
    cena = bpy.context.scene
    dados = bpy.data.cameras.new("Camera")
    dados.lens = lente
    cam = bpy.data.objects.new("Camera", dados)
    cena.collection.objects.link(cam)
    alvo = Vector(alvo)
    cam.location = alvo + Vector(direcao).normalized() * distancia
    cam.rotation_euler = (alvo - cam.location).to_track_quat("-Z", "Y").to_euler()
    cena.camera = cam
    return cam


def renderizar(saida, largura, proporcao, amostras):
    cena = bpy.context.scene
    cena.render.engine = "CYCLES"
    cena.cycles.device = "CPU"
    cena.cycles.samples = amostras
    cena.cycles.use_denoising = True
    cena.cycles.max_bounces = 8
    cena.render.film_transparent = True
    cena.render.resolution_x = largura
    cena.render.resolution_y = round(largura * proporcao)
    cena.render.resolution_percentage = 100
    cena.render.image_settings.file_format = "PNG"
    cena.render.image_settings.color_mode = "RGBA"
    cena.render.image_settings.color_depth = "16"
    cena.view_settings.view_transform = "AgX"
    cena.view_settings.look = "AgX - Medium High Contrast"
    cena.render.filepath = saida
    bpy.ops.render.render(write_still=True)
    print("salvo", saida)


def torno_fechado(nome, perfil, origem, direcao, mat, lados=128, angulo_quina=35):
    """Superfície de revolução de um perfil fechado (sem repetir o 1º ponto)."""
    import bmesh
    obj = torno(nome, list(perfil) + [perfil[0]], origem, direcao, mat, lados=lados, fechar=False)
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.polygons.foreach_set("use_smooth", np.ones(len(obj.data.polygons), dtype=bool))
    obj.data.set_sharp_from_angle(angle=math.radians(angulo_quina))
    return obj


def furar(alvos, furos):
    """Junta os cilindros de 'furos' num objeto só e subtrai dos 'alvos'."""
    bpy.ops.object.select_all(action="DESELECT")
    for f in furos:
        f.select_set(True)
    bpy.context.view_layer.objects.active = furos[0]
    bpy.ops.object.join()
    broca = bpy.context.object
    broca.hide_render = True
    for alvo in alvos:
        mod = alvo.modifiers.new("Furos", "BOOLEAN")
        mod.operation = "DIFFERENCE"
        mod.object = broca
        mod.solver = "MANIFOLD"
    return broca
