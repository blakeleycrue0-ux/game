"""Texturas del helicóptero SMURD (solid3DDD, CC BY 4.0) a WebP. Uso: python3 -I tools/smurd_tex.py modelo.glb carpeta
Mantiene la resolución original (1K). Fuera de las islas UV extiende el color para que al alejarse no asomen costuras negras."""
import io, json, struct, sys
import numpy as np
from PIL import Image, ImageDraw
f = open(sys.argv[1], 'rb').read(); n = struct.unpack('<I', f[12:16])[0]; j = json.loads(f[20:20 + n]); B = f[28 + n:]; out = sys.argv[2]
def acc(i):
    a = j['accessors'][i]; v = j['bufferViews'][a['bufferView']]; t = {5126: '<f4', 5125: '<u4', 5123: '<u2'}[a['componentType']]; c = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3}[a['type']]
    z = np.dtype(t).itemsize; s = (v.get('byteStride') or c * z); o = v.get('byteOffset', 0) + a.get('byteOffset', 0)
    return np.ndarray((a['count'], c), t, B, o, (s, z))
S = 1024
cover = {}
for m in j['meshes']:
    for p in m['primitives']:
        if p['material'] == 2: continue
        im = cover.setdefault(p['material'], Image.new('L', (S, S))); d = ImageDraw.Draw(im)
        uv = acc(p['attributes']['TEXCOORD_0']) * S
        for t in acc(p['indices'])[:, 0].reshape(-1, 3): d.polygon([tuple(uv[k]) for k in t], fill=255, outline=255)
for k, (mat, name) in enumerate([(0, 'frame'), (1, 'body'), (3, 'interior')]):
    know = np.asarray(cover[mat]) > 0
    M = j['materials'][mat]; idx = {'c': M['pbrMetallicRoughness']['baseColorTexture']['index'], 'r': M['pbrMetallicRoughness']['metallicRoughnessTexture']['index'], 'n': M['normalTexture']['index']}
    for key, ti in idx.items():
        v = j['bufferViews'][j['images'][j['textures'][ti]['source']]['bufferView']]; o = v.get('byteOffset', 0)
        a = np.asarray(Image.open(io.BytesIO(B[o:o + v['byteLength']])).convert('RGB')).astype(np.float32).copy(); k2 = know.copy()
        for _ in range(24):
            s = np.zeros_like(a); w = np.zeros(k2.shape, np.float32)
            for dy, dx in ((0, 1), (1, 0), (0, -1), (-1, 0)):
                r = np.roll(k2, (dy, dx), (0, 1)); s += np.roll(a, (dy, dx), (0, 1)) * r[..., None]; w += r
            e = ~k2 & (w > 0); a[e] = s[e] / w[e][:, None]; k2 |= e
        a[~k2] = a[k2].mean(0)
        im = Image.fromarray(np.clip(a + 0.5, 0, 255).astype(np.uint8)); p = f'{out}/{name}_{key}.webp'
        flat = name == 'body' and key == 'c' # rótulos y franjas: sin pérdida, o el rojo mancha los bordes
        im.save(p, 'WEBP', lossless=flat, quality=100 if flat else {'c': 94, 'r': 90, 'n': 92}[key], method=6)
        b = np.asarray(Image.open(p).convert('RGB')).astype(int); print(name, key, len(open(p, 'rb').read()), 'error medio', np.abs(b - np.asarray(im).astype(int))[know].mean().round(2))
