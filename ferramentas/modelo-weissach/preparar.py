# Prepara o "Porsche 911 GT3 RS Weissach" (VTDAT23, CC BY 4.0) para o site:
# pivôs e animações de portas e capô, nomes que o código do site procura,
# carbono do pacote Weissach separado, placa removida.
import bpy, bmesh, math, sys
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

args = sys.argv[sys.argv.index('--') + 1:]
SRC, OUT = args[0], args[1]
DEBUG = '--debug' in args

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
sc = bpy.context.scene
O = bpy.data.objects
bpy.context.view_layer.update()

def kill(o):
    for c in list(o.children_recursive): bpy.data.objects.remove(c)
    bpy.data.objects.remove(o)

# placa (com o nome do autor) e a luz dela
kill(O['Object_1113_153'])
kill(O['EXT_PLATE_LIGHT_23'])

# nomes legíveis para as malhas (Object_N -> nome do nó pai)
for o in list(O):
    if o.type == 'MESH' and o.name.startswith('Object_') and o.parent:
        o.name = o.parent.name + '_m'

# o mesmo material de lâmpada era usado em vários lugares
REN = {'CarPaint_flake': 'Pintura', 'RIM_chrome': 'Roda', 'ext_Wheel_brake_caliper': 'Pinca', 'EXT_disc': 'Disco',
       'Headlight_led': 'LED_Branco', 'Tailght_EMISSIVE': 'Lanterna', 'EXT_WINDOW': 'Vidro', 'INT_WINDOW': 'Vidro_Interno',
       'EXT_GLASS': 'Vidro_Lente', 'EXT_GLASS_RED': 'Lente_Vermelha', 'INT_GLASS': 'Vidro_Painel'}
for m in bpy.data.materials:
    if m.name in REN: m.name = REN[m.name]
# pintura sem o mapa de flocos (4096 px de ruído que na tela vira chuvisco)
pint = bpy.data.materials['Pintura']
for l in list(pint.node_tree.links):
    if l.to_socket.name == 'Normal' and l.to_node.type == 'BSDF_PRINCIPLED':
        pint.node_tree.links.remove(l)
for n in list(pint.node_tree.nodes):
    if n.type in ('TEX_IMAGE', 'NORMAL_MAP', 'MAPPING', 'TEX_COORD', 'UVMAP'): pint.node_tree.nodes.remove(n)
# faróis: nomes que o site usa para o brilho e o halo
for nome in ['EXT_HL_LB_11_m', 'EXT_HL_DRL_2_19_m', 'EXT_HL_DRL_25_m']:
    O[nome].name = nome.replace('EXT_', 'hdl_emissive_')

# ---------------------------------------------------------------- ilhas
def ilhas(o):
    """lista de (faces, pontos no mundo) por pedaço solto da malha"""
    me = o.data; mw = o.matrix_world
    bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table(); bm.faces.ensure_lookup_table()
    comp = [-1] * len(bm.verts); k = 0
    for v0 in bm.verts:
        if comp[v0.index] >= 0: continue
        pilha = [v0]; comp[v0.index] = k
        while pilha:
            v = pilha.pop()
            for e in v.link_edges:
                w = e.other_vert(v)
                if comp[w.index] < 0: comp[w.index] = k; pilha.append(w)
        k += 1
    res = [{'faces': [], 'pts': []} for _ in range(k)]
    for v in bm.verts: res[comp[v.index]]['pts'].append(mw @ v.co)
    for f in bm.faces: res[comp[f.verts[0].index]]['faces'].append(f.index)
    centros = {f.index: mw @ f.calc_center_median() for f in bm.faces}
    bm.free()
    return [r for r in res if r['faces']], centros

def separar(o, faces, nome):
    faces = set(faces)
    novo = o.copy(); novo.data = o.data.copy(); novo.name = nome
    for c in o.users_collection: c.objects.link(novo)
    for obj, manter in ((novo, True), (o, False)):
        bm = bmesh.new(); bm.from_mesh(obj.data); bm.faces.ensure_lookup_table()
        fora = [f for f in bm.faces if (f.index in faces) != manter]
        bmesh.ops.delete(bm, geom=fora, context='FACES')
        bm.to_mesh(obj.data); bm.free()
    return novo

malhas = lambda: [o for o in O if o.type == 'MESH']

# --------------------------------------------- carbono do pacote Weissach
# teto, capô e capas dos retrovisores: material próprio, para o "Monte o seu"
# poder trocar por pintura
cw = bpy.data.materials['Carbonblack_coat'].copy(); cw.name = 'Carbono_Weissach'
def eh_teto(mn, mx): return abs((mn.x + mx.x) / 2) < 0.6 and mn.y > -0.35 and mx.y < 0.95 and mn.z > 1.1
def eh_capa(mn, mx): return min(abs(mn.x), abs(mx.x)) > 0.8 and mn.y > -0.5 and mx.y < -0.2 and mn.z > 0.8
def eh_capo(mn, mx): return mx.y < -0.7 and mn.z > 0.5 and mn.x < -0.5 and mx.x > 0.5 and (mx.y - mn.y) > 1.0
car = O['EXT_CARBON_0_9_m']
isl, _ = ilhas(car)
pegar = {'Teto': [], 'Capo': [], 'Capa_E': [], 'Capa_D': []}
for r in isl:
    mn = Vector(map(min, *r['pts'])); mx = Vector(map(max, *r['pts']))
    if eh_teto(mn, mx): pegar['Teto'] += r['faces']
    elif eh_capa(mn, mx): pegar['Capa_E' if mn.x > 0 else 'Capa_D'] += r['faces']
    elif eh_capo(mn, mx): pegar['Capo'] += r['faces']
print('carbono', {k: len(v) for k, v in pegar.items()})
# separa um de cada vez (os índices mudam a cada corte)
for k in ['Teto', 'Capo', 'Capa_E', 'Capa_D']:
    isl, _ = ilhas(car)
    fs = []
    for r in isl:
        mn = Vector(map(min, *r['pts'])); mx = Vector(map(max, *r['pts']))
        ok = {'Teto': eh_teto(mn, mx), 'Capo': eh_capo(mn, mx), 'Capa_E': eh_capa(mn, mx) and mn.x > 0, 'Capa_D': eh_capa(mn, mx) and mx.x < 0}[k]
        if ok: fs += r['faces']
    if fs:
        n = separar(car, fs, 'Carbono_' + k)
        n.data.materials.clear(); n.data.materials.append(cw)

# ----------------------------------------------------------------- raiz e pivôs
raiz = bpy.data.objects.new('GT3RS', None); sc.collection.objects.link(raiz)
sk = O['Sketchfab_model']; sk.parent = raiz
marca = bpy.data.objects.new('Modelo_Weissach', None); sc.collection.objects.link(marca); marca.parent = raiz
bpy.context.view_layer.update()
def pivo(nome, loc):
    e = bpy.data.objects.new(nome, None); sc.collection.objects.link(e); e.parent = raiz; e.location = loc
    bpy.context.view_layer.update(); return e
def prender(o, p):
    mw = o.matrix_world.copy(); o.parent = p; o.matrix_parent_inverse = p.matrix_world.inverted(); o.matrix_world = mw
P = {'E': pivo('Pivo_Porta_Esquerda', (0.85, -0.725, 0.5)), 'D': pivo('Pivo_Porta_Direita', (-0.85, -0.725, 0.5)),
     'Capo': pivo('Pivo_Capo', (0.0, -0.865, 0.845))}

# ----------------------------------------------------------------- portas
def na_porta(c): return abs(c.x) > 0.6 and -0.76 < c.y < 0.6 and 0.15 < c.z < 1.2

# O grafismo GT3 RS passa da porta para o paralama traseiro, e a borda de trás
# da porta é curva (mais para a frente embaixo). Um corte reto (y < 0,56)
# deixava um pedaço do paralama preso na porta, que sobrava no ar com a porta
# aberta (Edinardo, 17/12). Agora o decalque é cortado ao longo da borda da
# porta e cada pedaço fica com a lataria mais perto: porta ou carro.
pele_porta = O['ext_Body_doors_29_m']
def bvh_de(objs):
    vs, fs = [], []
    for o in objs:
        mw = o.matrix_world; base = len(vs)
        vs += [mw @ v.co for v in o.data.vertices]
        fs += [[base + i for i in p.vertices] for p in o.data.polygons]
    return BVHTree.FromPolygons(vs, fs)
PELE_PORTA = bvh_de([pele_porta])
PELE_CORPO = bvh_de([o for o in malhas() if o is not pele_porta and any(m and m.name == 'Pintura' for m in o.data.materials)])
def sobre_a_porta(c): return PELE_PORTA.find_nearest(c)[3] <= PELE_CORPO.find_nearest(c)[3] + 0.0005
def borda_de_tras():
    # pontos (y, z) da borda de trás da porta na altura do grafismo
    bm = bmesh.new(); bm.from_mesh(pele_porta.data); mw = pele_porta.matrix_world; pts = set()
    for e in bm.edges:
        if len(e.link_faces) != 1: continue
        for v in e.verts:
            p = mw @ v.co
            if p.x > 0.78 and 0.15 < p.z < 0.5 and p.y > 0.1: pts.add((round(p.y, 4), round(p.z, 4)))
    bm.free()
    return sorted(pts, key=lambda p: p[1])
def cortar_na_borda(o, linha):
    # cada trecho da borda vira um plano que contém o eixo x (vale para os dois lados)
    mw = o.matrix_world; inv = mw.inverted(); m3t = mw.to_3x3().transposed()
    bm = bmesh.new(); bm.from_mesh(o.data)
    for (y0, z0), (y1, z1) in zip(linha, linha[1:]):
        n = Vector((0, y1 - y0, z1 - z0)).normalized().cross(Vector((1, 0, 0)))
        co = Vector((0, (y0 + y1) / 2, (z0 + z1) / 2))
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:],
                               plane_co=inv @ co, plane_no=(m3t @ n).normalized())
    bm.to_mesh(o.data); bm.free()
BORDA = borda_de_tras()
for o in malhas():
    if o.name.startswith('EXT_DECAL_SIDE'): cortar_na_borda(o, BORDA)
NAO = ('WHEEL', 'Tyre', 'RIM', 'DISC', 'disc', 'CALIPER', 'Plane.')
cont = {'E': 0, 'D': 0}
for o in malhas():
    if any(s in o.name for s in NAO) or o.name.startswith('Carbono_Capo') or o.name.startswith('Carbono_Teto'): continue
    isl, centros = ilhas(o)
    lado_faces = {'E': [], 'D': []}
    decalque = o.name.startswith('EXT_DECAL_SIDE')
    for r in isl:
        pts = r['pts']; n = sum(1 for p in pts if na_porta(p)); f = n / len(pts)
        c = sum(pts, Vector()) / len(pts)
        if decalque and f > 0.2:
            # o grafismo GT3 RS passa da porta para o paralama: corta face a face
            for i in r['faces']:
                cc = centros[i]
                if na_porta(cc) and sobre_a_porta(cc): lado_faces['E' if cc.x > 0 else 'D'].append(i)
            continue
        if f < 0.9: continue
        if abs(c.x) < 0.645 and c.y < -0.35 and c.z > 0.65: continue  # pontas do painel
        lado_faces['E' if c.x > 0 else 'D'] += r['faces']
    total = len(o.data.polygons)
    for lado in ('E', 'D'):
        fs = lado_faces[lado]
        if not fs: continue
        if len(fs) == total and not lado_faces['D' if lado == 'E' else 'E']:
            prender(o, P[lado]); cont[lado] += 1; break
        n = separar(o, fs, o.name + '_porta' + lado)
        prender(n, P[lado]); cont[lado] += 1
        # o resto continua em o; os índices mudaram, refaz o outro lado
        if lado == 'E' and lado_faces['D']:
            isl2, cent2 = ilhas(o)
            fsD = []
            for r in isl2:
                pts = r['pts']; c = sum(pts, Vector()) / len(pts)
                if decalque:
                    fsD += [i for i in r['faces'] if na_porta(cent2[i]) and sobre_a_porta(cent2[i]) and cent2[i].x < 0]
                    continue
                f = sum(1 for p in pts if na_porta(p)) / len(pts)
                if f >= 0.9 and c.x < 0 and not (abs(c.x) < 0.645 and c.y < -0.35 and c.z > 0.65): fsD += r['faces']
            if fsD:
                if len(fsD) == len(o.data.polygons): prender(o, P['D'])
                else: prender(separar(o, fsD, o.name + '_portaD'), P['D'])
                cont['D'] += 1
            break
print('portas', cont)

# ----------------------------------------------------------------- capô
pele = [O['ext_Body_hood_1_m']] + ([O['Carbono_Capo']] if 'Carbono_Capo' in O else [])
def bvh_de(objs):
    vs = []; fs = []
    for o in objs:
        me = o.data; mw = o.matrix_world; b = len(vs)
        vs += [mw @ v.co for v in me.vertices]
        fs += [[b + i for i in p.vertices] for p in me.polygons]
    return BVHTree.FromPolygons(vs, fs)
arvore = bvh_de(pele)
for o in pele: prender(o, P['Capo'])
# vai junto com o capô só o que encosta na pele dele (menos de 5 cm) e, na
# ponta, o brasão do nariz, que fica preso no capô de carbono. Os dutos das
# saídas de ar ficam no carro (pedido do Edinardo: "não quero que suba tudo").
def no_capo(p): return abs(p.x) < 0.62 and -2.25 < p.y < -0.84 and p.z > 0.5
ncap = 0
for o in malhas():
    if o in pele or o.parent and o.parent.name.startswith('Pivo'): continue
    if any(s in o.name for s in NAO): continue
    isl, _ = ilhas(o)
    fs = []
    for r in isl:
        if not all(no_capo(p) for p in r['pts']): continue
        ds = [arvore.find_nearest(p)[3] for p in r['pts']]
        mx = Vector(map(max, *r['pts'])) if len(r['pts']) > 1 else r['pts'][0]
        no_nariz = mx.y < -2.0
        if (max(ds) < 0.05 and not no_nariz) or (no_nariz and max(ds) < 0.01): fs += r['faces']
    if not fs: continue
    if len(fs) == len(o.data.polygons): prender(o, P['Capo'])
    else: prender(separar(o, fs, o.name + '_capo'), P['Capo'])
    ncap += 1
print('capo pecas', ncap)

# tampa do porta-malas: no primeiro modelo, com o capô aberto, aparecia uma
# tampa escura lisa no lugar do vão, e o Edinardo pediu para ficar assim
# ("cobrir a parte que estava aparecendo"). É uma superfície tirada da forma
# do capô fechado (raios de cima para baixo na pele dele), 4 cm para dentro,
# parada no carro. Ela esconde os dutos e o fundo do porta-malas.
def tampa_porta_malas(passo=0.01, fundo=0.04):
    xs = [-0.76 + i * passo for i in range(int(1.52 / passo) + 1)]
    ys = [-2.22 + j * passo for j in range(int((2.22 - 0.9) / passo) + 1)]
    alt = {}
    for i, x in enumerate(xs):
        for j, y in enumerate(ys):
            h = arvore.ray_cast(Vector((x, y, 2.0)), Vector((0, 0, -1)))
            if h[0] is not None: alt[i, j] = h[0].z - fundo
    bm = bmesh.new(); vv = {}
    def v(i, j):
        if (i, j) not in vv: vv[i, j] = bm.verts.new((xs[i], ys[j], alt[i, j]))
        return vv[i, j]
    for i in range(len(xs) - 1):
        for j in range(len(ys) - 1):
            q = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)]
            if all(k in alt for k in q): bm.faces.new([v(*k) for k in q])
    bm.normal_update()
    me = bpy.data.meshes.new('Tampa_Porta_Malas'); bm.to_mesh(me); bm.free()
    for f in me.polygons: f.use_smooth = True
    m = bpy.data.materials.new('Tampa_Porta_Malas'); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (0.006, 0.0065, 0.007, 1)
    b.inputs['Roughness'].default_value = 0.88
    me.materials.append(m)
    ob = bpy.data.objects.new('Tampa_Porta_Malas', me); sc.collection.objects.link(ob)
    ob.parent = raiz
    print('tampa faces', len(me.polygons))
tampa_porta_malas()

# parede no vão das portas: o modelo não tem a parede entre o painel e a coluna
# da porta, e com a porta aberta via-se o para-lama por dentro e o pneu (o
# Edinardo pediu para preencher). São duas faces escuras paradas no carro:
# uma sai da dobradiça a 70° (a porta abre 66°, então nunca encosta nela) e a
# outra fecha até o lado do painel, como o fundo do vão do pé.
def bvh_regiao(cmin, cmax):
    objs = []
    for o in malhas():
        if o.name.startswith(('Tampa_', 'Parede_')): continue
        p = o.parent
        while p and not p.name.startswith('Pivo_Porta'): p = p.parent
        if p: continue
        if any(m and 'Vidro' in m.name for m in o.data.materials): continue
        bb = [o.matrix_world @ Vector(c) for c in o.bound_box]
        mn = Vector(map(min, *bb)); mx = Vector(map(max, *bb))
        if all(mn[i] <= cmax[i] and mx[i] >= cmin[i] for i in range(3)): objs.append(o)
    return bvh_de(objs)
def parede_porta(lado, z0=0.08, z1=0.82, ang=70, comp=0.30, ate=0.40):
    arv = bvh_regiao(Vector((min(lado * 0.35, lado * 0.95), -1.12, 0.0)), Vector((max(lado * 0.35, lado * 0.95), -0.65, 1.3)))
    a = math.radians(ang)
    p0 = Vector((lado * 0.858, -0.735))
    p1 = p0 + comp * Vector((-lado * math.cos(a), -math.sin(a)))
    p2 = Vector((lado * ate, p1.y))
    bm = bmesh.new()
    def coluna(q):
        # topo logo abaixo da primeira superfície por cima (para-lama, painel),
        # para a parede nunca furar a lataria; base no assoalho ou na soleira
        cima = arv.ray_cast(Vector((q.x, q.y, 0.3)), Vector((0, 0, 1)))
        baixo = arv.ray_cast(Vector((q.x, q.y, 0.3)), Vector((0, 0, -1)))
        zt = min(z1, cima[0].z - 0.03) if cima[0] is not None else z1
        zb = max(z0, baixo[0].z) if baixo[0] is not None else z0
        return bm.verts.new((q.x, q.y, zb)), bm.verts.new((q.x, q.y, max(zt, zb + 0.05)))
    def faixa(q0, q1, n=14):
        col = [coluna(q0.lerp(q1, i / n)) for i in range(n + 1)]
        for (a0, a1), (b0, b1) in zip(col, col[1:]): bm.faces.new([a0, b0, b1, a1])
    faixa(p0, p1); na = len(bm.faces); faixa(p1, p2)
    for f in list(bm.faces)[:na]: f.material_index = 1  # batente: cor do carro
    bm.normal_update()
    nome = 'Parede_Porta_' + ('E' if lado > 0 else 'D')
    me = bpy.data.meshes.new(nome); bm.to_mesh(me); bm.free()
    m = bpy.data.materials.get('Plastico_Vao')
    if not m:
        # mesmo jeito do plástico liso do acabamento interno (preto com brilho)
        m = bpy.data.materials.new('Plastico_Vao'); m.use_nodes = True; m.use_backface_culling = False
        b = m.node_tree.nodes['Principled BSDF']
        b.inputs['Base Color'].default_value = (0, 0, 0, 1); b.inputs['Roughness'].default_value = 0.37
    me.materials.append(m); me.materials.append(bpy.data.materials['Pintura'])
    ob = bpy.data.objects.new(nome, me); sc.collection.objects.link(ob); ob.parent = raiz
    zs = [v.co.z for v in me.vertices]; print(nome, 'z', round(min(zs), 3), round(max(zs), 3))
for lado in (1, -1): parede_porta(lado)

# soleira: o modelo também não tem o topo da soleira; com a porta aberta via-se
# o fundo do carro num canal entre o carpete e a lateral. Uma faixa na cor do
# carro fecha esse canal, da frente do vão do pé até o fim da porta.
def soleira(lado, z=0.20, xi=0.615, xo=0.835, y0=-1.017, y1=0.62, n=40):
    bm = bmesh.new()
    xs = [lado * xi, lado * (xi + xo) / 2, lado * xo]
    lin = [[bm.verts.new((x, y0 + (y1 - y0) * j / n, z)) for x in xs] for j in range(n + 1)]
    for j in range(n):
        for i in range(2): bm.faces.new([lin[j][i], lin[j][i + 1], lin[j + 1][i + 1], lin[j + 1][i]])
    bm.normal_update()
    nome = 'Soleira_' + ('E' if lado > 0 else 'D')
    me = bpy.data.meshes.new(nome); bm.to_mesh(me); bm.free()
    me.materials.append(bpy.data.materials['Pintura'])
    ob = bpy.data.objects.new(nome, me); sc.collection.objects.link(ob); ob.parent = raiz
for lado in (1, -1): soleira(lado)

# borda da porta: o modelo não tem a face da porta que fica escondida com ela
# fechada (entre a lataria e o forro); com a porta aberta via-se o oco dela.
# Edinardo mandou a foto de uma porta de verdade (17/12): borda na cor do carro,
# borracha de vedação preta e o forro. Aqui: da borda da lataria (de baixo e de
# trás) uma face na cor do carro entra até a altura do forro, e dali uma faixa
# de borracha preta fecha até o ponto do forro mais perto. Vai junto com a porta.
def borda_porta(lado, passo=0.012, media=4):
    sx = 1 if lado == 'E' else -1
    pele = O['ext_Body_doors_29_m_portaE' if lado == 'E' else 'ext_Body_doors_29_m']
    piv = P[lado]
    def da_porta(o):
        q = o.parent
        while q and q is not piv: q = q.parent
        return q is piv
    forro = bvh_de([o for o in malhas() if da_porta(o) and o.name.lower().startswith('int_')
                    and not any(m and m.name.startswith('Vidro') for m in o.data.materials)])
    # laço de fora da lataria da porta, em coordenadas do mundo
    mw = pele.matrix_world; bm = bmesh.new(); bm.from_mesh(pele.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0005); bm.verts.ensure_lookup_table()
    viz = {}
    for e in bm.edges:
        if len(e.link_faces) == 1:
            a, b = e.verts; viz.setdefault(a.index, []).append(b.index); viz.setdefault(b.index, []).append(a.index)
    lacos, vistos = [], set()
    for s0 in viz:
        if s0 in vistos: continue
        laco, cur, ant = [s0], s0, None; vistos.add(s0)
        while True:
            nx = [n for n in viz[cur] if n != ant and n not in vistos]
            if not nx: break
            ant, cur = cur, nx[0]; laco.append(cur); vistos.add(cur)
        lacos.append([mw @ bm.verts[i].co for i in laco])
    bm.free()
    laco = max(lacos, key=len)
    # trecho de baixo e de trás: do canto de baixo da frente ao canto de cima de trás
    perto = lambda alvo: min(range(len(laco)), key=lambda i: (laco[i] - alvo).length)
    i0 = perto(Vector((sx * 0.843, -0.70, 0.204))); i1 = perto(Vector((sx * 0.725, 0.508, 0.849)))
    n = len(laco)
    ida = [laco[(i0 + k) % n] for k in range((i1 - i0) % n + 1)]
    volta = [laco[(i0 - k) % n] for k in range((i0 - i1) % n + 1)]
    trecho = ida if max(p.y for p in ida) > max(p.y for p in volta) else volta
    # pontos a cada `passo` metros
    pts = [trecho[0]]; resto = 0.0
    for a, b in zip(trecho, trecho[1:]):
        d = (b - a).length; t = passo - resto
        while t <= d:
            pts.append(a.lerp(b, t / d)); t += passo
        resto = d - (t - passo)
    pts.append(trecho[-1])
    # ponto do forro mais perto de cada ponto da borda, suavizado
    alvo = []
    for p in pts:
        h = forro.find_nearest(p)
        alvo.append(h[0] if h[0] is not None and (h[0] - p).length < 0.35 else Vector((sx * 0.665, p.y, p.z)))
    suave = []
    for i in range(len(alvo)):
        jan = alvo[max(0, i - media): i + media + 1]
        suave.append(sum(jan, Vector()) / len(jan))
    bm = bmesh.new()
    fora = [bm.verts.new(p) for p in pts]
    meio = [bm.verts.new((r.x, p.y, p.z)) for p, r in zip(pts, suave)]   # entra reto até a altura do forro
    dentro = [bm.verts.new(r) for r in suave]
    quina = [bm.verts.new(v.co) for v in meio]  # a borracha tem os próprios vértices: dobra marcada
    for i in range(len(pts) - 1):
        f = bm.faces.new([fora[i], fora[i + 1], meio[i + 1], meio[i]]); f.material_index = 0; f.smooth = True
        if (meio[i].co - dentro[i].co).length > 1e-4 or (meio[i + 1].co - dentro[i + 1].co).length > 1e-4:
            f = bm.faces.new([quina[i], quina[i + 1], dentro[i + 1], dentro[i]]); f.material_index = 1; f.smooth = True
    bmesh.ops.delete(bm, geom=[v for v in quina if not v.link_faces], context='VERTS')
    bm.normal_update()
    nome = 'Borda_Porta_' + lado
    me = bpy.data.meshes.new(nome); bm.to_mesh(me); bm.free()
    m = bpy.data.materials.get('Borracha_Porta')
    if not m:
        m = bpy.data.materials.new('Borracha_Porta'); m.use_nodes = True; m.use_backface_culling = False
        b = m.node_tree.nodes['Principled BSDF']
        b.inputs['Base Color'].default_value = (0.012, 0.012, 0.013, 1); b.inputs['Roughness'].default_value = 0.72
    me.materials.append(bpy.data.materials['Pintura']); me.materials.append(m)
    ob = bpy.data.objects.new(nome, me); sc.collection.objects.link(ob); ob.parent = raiz
    bpy.context.view_layer.update(); prender(ob, piv)
    print(nome, len(pts), 'pontos; fundo', round(min(abs(r.x) for r in suave), 3), round(max(abs(r.x) for r in suave), 3))
for lado in ('E', 'D'): borda_porta(lado)

# ----------------------------------------------------------------- asa (DRS)
O['Wing_Adjust_48'].name = 'DRS_1'

# ----------------------------------------------------------------- animações
sc.render.fps = 30
prefs = bpy.context.preferences.edit
def anim(ob, idx, keys, nome, interp='BEZIER'):
    prefs.keyframe_new_interpolation_type = interp
    ob.animation_data_create()
    for fr, val in keys:
        ob.rotation_euler[idx] = val; ob.keyframe_insert('rotation_euler', index=idx, frame=fr)
    ob.animation_data.action.name = nome; ob.rotation_euler[idx] = keys[0][1]
anim(P['E'], 2, [(1, 0), (36, math.radians(-66))], 'Porta_Esquerda_Abrir')
anim(P['D'], 2, [(1, 0), (36, math.radians(66))], 'Porta_Direita_Abrir')
anim(P['Capo'], 0, [(1, 0), (40, math.radians(-55))], 'Capo_Abrir')
anim(raiz, 2, [(1, 0), (241, 2 * math.pi)], 'Giro_360', interp='LINEAR')
sc.frame_start = 1; sc.frame_end = 240; sc.frame_set(1)
raiz['credito'] = 'Porsche 911 GT3 RS Weissach por VTDAT23, CC BY 4.0, https://sketchfab.com/3d-models/porsche-911-gt3-rs-weissach-549c25c48c474274be5373f1f2fe20a8 . Modificado: pivos e animacoes de portas e capo, materiais renomeados, placa removida.'

if DEBUG:
    # cores de conferência: portas vermelhas, capô verde, carbono Weissach azul
    def tinta(nome, cor):
        m = bpy.data.materials.new(nome); m.use_nodes = True
        b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = cor
        b.inputs['Emission Color'].default_value = cor; b.inputs['Emission Strength'].default_value = 0.6
        return m
    cores = {'Pivo_Porta_Esquerda': tinta('dbgE', (1, 0.05, 0.05, 1)), 'Pivo_Porta_Direita': tinta('dbgD', (1, 0.5, 0, 1)), 'Pivo_Capo': tinta('dbgC', (0.1, 1, 0.1, 1))}
    for o in malhas():
        p = o.parent
        while p and p.name not in cores: p = p.parent
        if p: o.data.materials.clear(); o.data.materials.append(cores[p.name])
        elif o.name.startswith('Carbono_'): o.data.materials.clear(); o.data.materials.append(tinta('dbgW', (0.1, 0.3, 1, 1)))
    bpy.ops.wm.save_as_mainfile(filepath=OUT)
    sys.exit(0)

for o in O: o.select_set(False)
for o in [raiz] + list(raiz.children_recursive): o.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_apply=True,
    export_texcoords=True, export_normals=True, export_animations=True, export_animation_mode='ACTIONS',
    export_extras=True, export_yup=True, export_image_format='AUTO')
print('PRONTO')
