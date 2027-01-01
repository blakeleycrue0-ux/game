"""Lee un BVH de CMU y devuelve posiciones y orientaciones de cada articulación en el mundo (metros, Y arriba)."""
import numpy as np
def rot(ax, a):
    c, s = np.cos(a), np.sin(a); m = np.zeros(a.shape + (3, 3)); i = 'xyz'.index(ax); j, k = (i + 1) % 3, (i + 2) % 3
    m[..., i, i] = 1; m[..., j, j] = c; m[..., k, k] = c; m[..., j, k] = -s; m[..., k, j] = s; return m
def load(path, step=4, unit=0.056444):  # CMU: 1 unidad = 1/0.45 pulgadas
    L = open(path, encoding='latin1').read().split('\n'); J = []; st = []; n = 0; k = 0
    while not L[k].strip().startswith('MOTION'):
        t = L[k].split(); k += 1
        if not t: continue
        if t[0] in ('ROOT', 'JOINT'): J.append(dict(name=t[1], parent=st[-1] if st else -1, off=None, ch=None)); cur = len(J) - 1
        elif t[0] == 'End': J.append(dict(name=J[st[-1]]['name'] + '_end', parent=st[-1], off=None, ch=None)); cur = len(J) - 1
        elif t[0] == '{': st.append(cur)
        elif t[0] == '}': st.pop()
        elif t[0] == 'OFFSET': J[st[-1]]['off'] = np.array([float(v) for v in t[1:4]])
        elif t[0] == 'CHANNELS': J[st[-1]]['ch'] = (n, t[2:]); n += int(t[1])
    D = np.array([[float(v) for v in l.split()] for l in L[k + 3:] if l.strip()])[1::step]; P, R = {}, {}
    for i, j in enumerate(J):
        loc = np.broadcast_to(j['off'], (len(D), 3)).copy(); M = np.broadcast_to(np.eye(3), (len(D), 3, 3)).copy()
        if j['ch']:
            a, c = j['ch']
            for q, name in enumerate(c):
                if name.endswith('position'): loc[:, 'XYZ'.index(name[0])] += D[:, a + q]
                else: M = M @ rot(name[0].lower(), np.radians(D[:, a + q]))
        p = j['parent']
        if p < 0: P[i], R[i] = loc, M
        else: P[i] = P[p] + np.einsum('nij,nj->ni', R[p], loc); R[i] = R[p] @ M
    return {j['name']: P[i] * unit for i, j in enumerate(J)}, {j['name']: R[i] for i, j in enumerate(J)}
