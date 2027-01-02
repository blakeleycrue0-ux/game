/** Señales de pista: rótulo en cada entrada, flechas en los cruces, discos con el número en los bordes y panel del snowpark. */
import * as THREE from 'three';
import { Builder, M, type P3 } from './build';
import { RUNS, sectorAt, SECTORS } from './layout';
import { type Run } from './runs';
import { runDisc, runSign, sectorSign, SIGN } from './signs';
import type { HeightField } from './terrain';

export function buildMarks(f: HeightField, mat: THREE.Material) {
  const b = new Builder(), posts: { x: number; z: number }[] = [], list: { run: number; kind: 'entrada' | 'borde' | 'desvio' | 'sector'; x: number; z: number; dx: number; dz: number }[] = [], STEEL = 0x555b62, DARK = 0x20242a;
  const dir = (r: Run, i: number) => { const a = r.path[Math.max(0, i - 2)], c = r.path[Math.min(r.path.length - 1, i + 2)], L = Math.hypot(c.x - a.x, c.z - a.z); return [(c.x - a.x) / L, (c.z - a.z) / L] as const; };
  const beside = (r: Run, i: number, side: number, out: number) => { const p = r.path[i], [dx, dz] = dir(r, i); return { x: p.x - dz * side * (p.h + out), z: p.z + dx * side * (p.h + out), dx, dz }; };
  const board = (w: number, h: number, y: number, uv: [number, number, number, number]) => { b.box(-w / 2 - 0.03, y - 0.03, -0.035, w / 2 + 0.03, y + h + 0.03, 0, M.paint, DARK); b.quad([-w / 2, y, 0.004], [w / 2, y, 0.004], [w / 2, y + h, 0.004], [-w / 2, y + h, 0.004], M.sign, 0xffffff, uv); };
  const stand = (x: number, z: number, ry: number, hw: number, H: number) => { b.at(x, f.height(x, z), z, ry); for (const e of hw ? [-1, 1] : [0]) { b.tube([e * hw, -0.5, -0.05], [e * hw, H, -0.05], 0.032, M.metal, STEEL, 9); b.drift(e * hw - 0.22, -0.27, e * hw + 0.22, 0.17, () => 0, 0.07, 3, 3); posts.push({ x: x + Math.cos(ry) * e * hw, z: z - Math.sin(ry) * e * hw }); } };
  // solo donde no estorbe a otra pista
  const clear = (x: number, z: number, m = 1) => f.edgeAt(x, z) > m * 0.4 && f.edgeAt(x, z) < 7;
  for (const r of RUNS) {
    const N = r.path.length, step = r.path[1].s - r.path[0].s || 3;
    // entrada: mirando a quien baja, en el primer borde libre
    if (r.n !== 1) for (let i = 2; i < N / 2; i++) { let done = false; for (const e of [1, -1]) { const q = beside(r, i, e, 1.5); if (!clear(q.x, q.z)) continue; list.push({ run: r.n, kind: 'entrada', ...q }); stand(q.x, q.z, Math.atan2(-q.dx, -q.dz), 0.8, 2.35); board(2.0, 0.25, 2.02, runSign(r.n)); if (r.level === 'park') board(2.0, 0.47, 1.45, SIGN.park); else board(0.42, 0.42, 1.48, runDisc(r.n)); done = true; break; } if (done) break; }
    else { const q = beside(r, 12, -1, 1.8); stand(q.x, q.z, Math.atan2(-q.dx, -q.dz), 0.8, 2.35); board(2.0, 0.25, 2.02, runSign(1)); board(0.42, 0.42, 1.48, runDisc(1)); }
    // discos de borde con el número, alternando lados
    for (let i = Math.round(60 / step), k = 0; i < N - 6; i += Math.round(66 / step), k++) { const q = beside(r, i, k % 2 ? 1 : -1, 1.3); if (!clear(q.x, q.z)) continue; stand(q.x, q.z, Math.atan2(-q.dx, -q.dz), 0, 1.72); board(0.36, 0.36, 1.34, runDisc(r.n)); }
    // en el desvío, una flecha un poco antes para quien viene por la otra pista
    if (r.from !== 'cima') { const P = RUNS.find((q) => q.id === r.from)!, s = r.path[0]; let j = 0, D = 1e9; P.path.forEach((p, i) => { const d = Math.hypot(p.x - s.x, p.z - s.z); if (d < D) { D = d; j = i; } }); const end = r.path[Math.min(N - 1, 14)], [dx, dz] = dir(P, j), side = (end.x - P.path[j].x) * -dz + (end.z - P.path[j].z) * dx > 0 ? 1 : -1;
      for (let i = Math.max(1, j - 7); i > Math.max(0, j - 22); i--) { const q = beside(P, i, side, 1.6); if (!clear(q.x, q.z)) continue; list.push({ run: r.n, kind: 'desvio', ...q }); stand(q.x, q.z, Math.atan2(-q.dx, -q.dz), 0, 2.3); board(1.55, 0.19, 2.0, runSign(r.n)); const t: P3[] = side > 0 ? [[0.10, 1.66, 0.01], [0.42, 1.80, 0.01], [0.10, 1.94, 0.01]] : [[-0.10, 1.66, 0.01], [-0.10, 1.94, 0.01], [-0.42, 1.80, 0.01]]; b.box(-0.5, 1.62, -0.03, 0.5, 1.98, 0, M.paint, 0xf1efe9); const n = t.map((p) => b.vert(p, [0, 0, 1], DARK, M.paint)); b.tri(n[0], n[1], n[2]); b.box(side > 0 ? -0.4 : -0.11, 1.76, 0, side > 0 ? 0.11 : 0.4, 1.84, 0.01, M.paint, DARK); break; } }
  }
  // cambio de sector: poste con el nombre de donde se entra
  for (const r of RUNS) for (let i = 1, was = sectorAt(r.path[0].x, r.path[0].z); i < r.path.length; i++) { const p = r.path[i], now = sectorAt(p.x, p.z); if (now === was) continue; was = now; for (const [j, e] of [[i, 1], [i, -1], [i + 2, 1], [i + 2, -1], [i + 4, 1], [i + 4, -1]]) { if (j >= r.path.length) continue; const q = beside(r, j, e, 1.5); if (!clear(q.x, q.z) || list.some((o) => Math.hypot(o.x - q.x, o.z - q.z) < 3)) continue; list.push({ run: r.n, kind: 'sector', ...q }); stand(q.x, q.z, Math.atan2(-q.dx, -q.dz), 0, 2.2); board(1.3, 0.3, 1.8, sectorSign(SECTORS.indexOf(now))); break; } }
  b.at(); return { mesh: new THREE.Mesh(b.geometry(), mat), posts, list };
}
