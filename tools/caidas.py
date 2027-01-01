"""Convierte capturas de movimiento CMU (mocap.cs.cmu.edu) a poses del personaje de ALPINE: levantarse boca abajo, de lado, boca arriba y sentado.
Uso: python3 tools/caidas.py <carpeta data de cmu-mocap> src/player/clips.ts"""
import sys, base64; sys.path.insert(0, __file__.rsplit('/', 1)[0]); import numpy as np; from bvh import load
D, OUT = sys.argv[1], sys.argv[2]; LEG, ANKLE = float(sys.argv[3]) if len(sys.argv) > 3 else 0.86, 0.1085
CLIPS = [('prono', '140/140_01', 1.9, 5.6), ('lado', '140/140_04', 1.3, 6.8), ('supino', '140/140_08', 1.5, 5.6), ('sentado', '140/140_03', 3.0, 6.6)]
FPS, Y180 = 20, np.diag([-1., 1., -1.])
def quat(M):  # (n,3,3) -> x,y,z,w continuo
    q = np.zeros((len(M), 4))
    for i, m in enumerate(M):
        K = np.array([[m[0,0]-m[1,1]-m[2,2],0,0,0],[m[0,1]+m[1,0],m[1,1]-m[0,0]-m[2,2],0,0],[m[0,2]+m[2,0],m[1,2]+m[2,1],m[2,2]-m[0,0]-m[1,1],0],[m[2,1]-m[1,2],m[0,2]-m[2,0],m[1,0]-m[0,1],m[0,0]+m[1,1]+m[2,2]]]) / 3
        w, v = np.linalg.eigh(K); q[i] = v[:, -1]
        if i and q[i] @ q[i-1] < 0: q[i] *= -1
    return q
def smooth(a, s=1.2):
    k = np.exp(-0.5 * (np.arange(-4, 5) / s) ** 2); k /= k.sum(); p = np.pad(a, ((4, 4), (0, 0)), mode='edge'); return np.stack([np.convolve(p[:, c], k, 'valid') for c in range(a.shape[1])], 1)
unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-6)
def conv(path, a, b):
    P, R = load(f'{D}/{path}.bvh', 6); f0, f1 = int(a * FPS), int(b * FPS) + 1; P = {k: v[f0:f1] for k, v in P.items()}; R = {k: v[f0:f1] for k, v in R.items()}
    leg = np.linalg.norm(P['LeftUpLeg'][0] - P['LeftLeg'][0]) + np.linalg.norm(P['LeftLeg'][0] - P['LeftFoot'][0]); K = LEG / leg
    fw = R['Hips'][-1][:, 2]; yaw = np.arctan2(fw[0], -fw[2]); c, s = np.cos(-yaw), np.sin(-yaw); W = np.array([[c, 0, -s], [0, 1, 0], [s, 0, c]])  # el final mira a -Z
    P = {k: np.einsum('ij,nj->ni', W, v) * K for k, v in P.items()}; R = {k: np.einsum('ij,njk->nik', W, v) @ Y180 for k, v in R.items()}
    ground = min(P[j][-1][1] for j in ('LeftToeBase', 'RightToeBase')) - 0.045; end = (P['LeftFoot'][-1] + P['RightFoot'][-1]) / 2; n = len(P['Hips'])
    for v in P.values(): v[:, 1] -= ground
    k = np.linspace(0, 1, n); k = k * k * (3 - 2 * k); hip = smooth(P['Hips'][:, [0, 2]], 3); o = hip * (1 - k[:, None]) + end[[0, 2]] * k[:, None]; O = np.stack([o[:, 0], 0 * k, o[:, 1]], 1); F = []
    F.append(P['Hips'] - O)
    for j in ('Hips', 'Spine', 'Spine1', 'Head'): F.append(quat(R[j]))
    for S in ('Left', 'Right'):  # lo que en CMU es izquierda sigue siendo izquierda
        q = R[S + 'Foot']; an = P[S + 'Foot'] - O; F += [an - np.einsum('nij,j->ni', q, np.array([0, ANKLE, 0.03])), quat(q)]
        h, kn, sh, el, w = P[S + 'UpLeg'], P[S + 'Leg'], P[S + 'Arm'], P[S + 'ForeArm'], P[S + 'Hand']
        fwd = -R[S + 'UpLeg'][:, :, 2]; F.append(unit(unit(kn - (h + P[S + 'Foot']) / 2) + 0.25 * fwd))
        F.append(w - O); F.append(unit(unit(el - (sh + w) / 2) * 1.0 + 0.1 * R[S + 'Arm'][:, :, 2]))
        t = P[('L' if S == 'Left' else 'R') + 'Thumb_end'] - w; d = unit(w - el); t = t - (t * d).sum(1, keepdims=True) * d; F.append(unit(t))
    F.append(O - O[-1]); A = smooth(np.concatenate(F, 1)); return A
txt = ['/** Poses de levantarse, convertidas de capturas de movimiento reales con tools/caidas.py.', ' * The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217. */', f'export const FPS = {FPS}, SCALE = 8192;', 'export const CLIPS = {']
for name, path, a, b in CLIPS:
    A = conv(path, a, b); print(name, A.shape, 'pelvis', np.round(A[0, :3], 2), np.round(A[-1, :3], 2), 'viaje', np.round(A[0, -3:], 2), 'mano', np.round(A[0, 3+16+7+3:3+16+7+6], 2), 'max', np.abs(A).max().round(2))
    txt.append(f"  {name}: {{ n: {len(A)}, d: '{base64.b64encode(np.round(A * 8192).clip(-32767, 32767).astype('<i2').tobytes()).decode()}' }},")
txt += ['} as const;', '']; open(OUT, 'w').write('\n'.join(txt))
