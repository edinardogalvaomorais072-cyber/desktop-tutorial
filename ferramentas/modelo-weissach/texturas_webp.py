# Converte as imagens de um .glb para WebP (EXT_texture_webp), limitando o tamanho.
import json, struct, sys, io
from PIL import Image
src, dst, limite = sys.argv[1], sys.argv[2], int(sys.argv[3])
f = open(src, 'rb').read()
jl = struct.unpack('<I', f[12:16])[0]; g = json.loads(f[20:20 + jl])
o = 20 + jl; bl = struct.unpack('<I', f[o:o + 4])[0]; binc = f[o + 8:o + 8 + bl]
assert len(g['buffers']) == 1
views = [binc[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']] for v in g['bufferViews']]
normais = set()
for m in g.get('materials', []):
    nt = m.get('normalTexture')
    if nt: normais.add(g['textures'][nt['index']]['source'])
antes = depois = 0
for i, im in enumerate(g['images']):
    d = views[im['bufferView']]; antes += len(d)
    p = Image.open(io.BytesIO(d)); p.load()
    tem_alfa = p.mode in ('RGBA', 'LA', 'PA') or (p.mode == 'P' and 'transparency' in p.info)
    p = p.convert('RGBA' if tem_alfa else 'RGB')
    w, h = p.size
    if max(w, h) > limite:
        k = limite / max(w, h); p = p.resize((max(1, round(w * k)), max(1, round(h * k))), Image.LANCZOS)
    b = io.BytesIO()
    if max(p.size) <= 64: p.save(b, 'WEBP', lossless=True)
    else: p.save(b, 'WEBP', quality=92 if i in normais else 86, method=6)
    views[im['bufferView']] = b.getvalue(); depois += len(b.getvalue())
    im['mimeType'] = 'image/webp'
for t in g['textures']:
    s = t.pop('source'); t.setdefault('extensions', {})['EXT_texture_webp'] = {'source': s}
for k in ('extensionsUsed', 'extensionsRequired'):
    g.setdefault(k, [])
    if 'EXT_texture_webp' not in g[k]: g[k].append('EXT_texture_webp')
# remonta o BIN
nb = bytearray()
for v, d in zip(g['bufferViews'], views):
    while len(nb) % 4: nb.append(0)
    v['byteOffset'] = len(nb); v['byteLength'] = len(d); nb += d
while len(nb) % 4: nb.append(0)
g['buffers'][0]['byteLength'] = len(nb)
js = json.dumps(g, separators=(',', ':')).encode()
while len(js) % 4: js += b' '
out = struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(nb)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(nb), 0x004E4942) + nb
open(dst, 'wb').write(out)
print(f'imagens {antes/1e6:.1f} MB -> {depois/1e6:.1f} MB; arquivo {len(out)/1e6:.1f} MB')
