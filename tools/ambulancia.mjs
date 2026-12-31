// Prepara la furgoneta de la ambulancia. Modelo: Mercedes-Benz Sprinter de Webots (Cyberbotics), licencia Apache 2.0.
// Uso: node tools/ambulancia.mjs carpetaObj   (los .obj de projects/vehicles/protos/mercedes_benz/meshes, con prefijo m_)
// Recorta las puertas traseras de la carrocería para poder abrirlas, gira el modelo a los ejes del juego y lo simplifica en 3 niveles.
import { readFileSync, writeFileSync } from 'node:fs';
import { MeshoptEncoder as E, MeshoptSimplifier as S } from 'meshoptimizer';
await E.ready; await S.ready;
const dir = process.argv[2], MAT = { coachwork: 0, coachwork_front: 0, roof_and_rear: 0, plastic: 1, bumper: 1, windows: 2, mirrors: 3, rear_door_joints: 1, handles: 1, front_radiator: 8, front_light: 5, left_indicator: 6, right_indicator: 6, tail_lights: 7, braking_side_lights: 7, braking_top_light: 7, rear_fog_lights: 7, backwards_white_lights: 5, steering_wheel: 1, cockpit: 1, seats: 4 };
// triángulos con vértices [x,y,z,nx,ny,nz] en ejes del original
const read = (n) => { const V = [], N = [], T = []; for (const l of readFileSync(`${dir}/m_${n}.obj`, 'utf8').split('\n')) { const p = l.trim().split(/\s+/); if (p[0] === 'v') V.push(p.slice(1, 4).map(Number)); else if (p[0] === 'vn') N.push(p.slice(1, 4).map(Number)); else if (p[0] === 'f') { const q = p.slice(1).map((s) => { const [a, , c] = s.split('/'); return [...V[a - 1], ...(c ? N[c - 1] : [0, 0, 0])]; }); for (let i = 1; i < q.length - 1; i++) T.push([q[0], q[i], q[i + 1]]); } }
  for (const t of T) if (t.some((v) => !v[3] && !v[4] && !v[5])) { const [a, b, c] = t, e = [0, 1, 2].map((i) => b[i] - a[i]), f = [0, 1, 2].map((i) => c[i] - a[i]), n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], l = Math.hypot(...n) || 1; for (const v of t) for (let i = 0; i < 3; i++) v[3 + i] = n[i] / l; }
  return T; };
/** parte una lista por el plano eje=k; devuelve [menor, mayor] */
const cut = (T, ax, k) => { const lo = [], hi = [], mix = (a, b) => { const t = (k - a[ax]) / (b[ax] - a[ax]); return a.map((v, i) => v + (b[i] - v) * t); };
  for (const t of T) { const s = t.map((v) => v[ax] > k); if (s.every((q) => q)) hi.push(t); else if (!s.some((q) => q)) lo.push(t); else { const P = [[], []]; t.forEach((v, i) => { const w = t[(i + 1) % 3], a = v[ax] > k ? 1 : 0, b = w[ax] > k ? 1 : 0; P[a].push(v); if (a !== b) { const m = mix(v, w); P[0].push(m); P[1].push(m); } }); P.forEach((p, q) => { for (let i = 1; i < p.length - 1; i++) (q ? hi : lo).push([p[0], p[i], p[i + 1]]); }); } }
  return [lo, hi]; };
const DOOR = { x: 0.865, y0: 0.235, y1: 2.10, z: -1.36 }, KEEP = /roof_and_rear|plastic|windows|rear_door_joints|handles|coachwork$/;
const parts = []; // {T, mat, part}
for (const [n, m] of Object.entries(MAT)) {
  let T = read(n); const put = (t, mat, part) => t.length && parts.push({ T: t, mat, part });
  if (n === 'windows') { const [rear, front] = cut(T, 2, 3.02); put(front, 2, 0); T = rear; } // detrás de las puertas delanteras va cristal opaco: se pinta
  if (n === 'seats') T = cut(T, 2, 2.72)[1]; // solo la fila delantera: atrás va la sala asistencial
  const mat = n === 'windows' ? 9 : m;
  if (!KEEP.test(n)) { put(T, mat, 0); continue; }
  const [back, rest] = cut(T, 2, DOOR.z), body = [rest]; let d = back; for (const [ax, k, up] of [[1, DOOR.y0, 1], [1, DOOR.y1, 0], [0, -DOOR.x, 1], [0, DOOR.x, 0]]) { const [lo, hi] = cut(d, ax, k); d = up ? hi : lo; body.push(up ? lo : hi); }
  const [l, r] = cut(d, 0, 0.005); put(body.flat(), mat, 0); put(l, mat, 1); put(r, mat, 2); // giro de 180°: x negativa del original queda a la derecha
}
const Y = 0.374, Z = 1.82, G = (v) => [-(v[0] - 0.005), v[1] + Y, -(v[2] - Z), -v[3], v[4], -v[5]];
const box = [[1e9, 1e9, 1e9], [-1e9, -1e9, -1e9]], pos = [], nor = [], id = [], key = new Map(), idx = new Map();
for (const { T, mat, part } of parts) { const tag = part * 16 + mat, I = idx.get(tag) ?? idx.set(tag, []).get(tag); for (const t of T) { const q = t.map((v) => { const g = G(v), k = tag + ':' + g.map((a) => a.toFixed(4)).join(); let i = key.get(k); if (i === undefined) { i = id.length; key.set(k, i); pos.push(g[0], g[1], g[2]); nor.push(g[3], g[4], g[5]); id.push(tag); for (let a = 0; a < 3; a++) { box[0][a] = Math.min(box[0][a], g[a]); box[1][a] = Math.max(box[1][a], g[a]); } } return i; }); if (q[0] !== q[1] && q[1] !== q[2] && q[0] !== q[2]) I.push(...q); } }
const P = new Float32Array(pos), N = new Float32Array(nor), V = id.length, lods = [];
for (const [err, goal, w] of [[0.004, 0.10, 0.12], [0.012, 0.03, 0.06], [0.06, 0.004, 0.01]]) { const o = []; for (const I of idx.values()) { const [r] = S.simplifyWithAttributes(new Uint32Array(I), P, 3, N, 3, [w, w, w], null, Math.floor(I.length * goal / 3) * 3, err, ['ErrorAbsolute', ...(goal < 0.05 ? ['Permissive', 'Prune'] : [])]); o.push(...r); } lods.push(new Uint32Array(o)); }
const all = new Uint32Array(lods.reduce((a, l) => a + l.length, 0)); let c = 0; for (const l of lods) { all.set(l, c); c += l.length; }
const [remap, uniq] = E.reorderMesh(all.slice(), true, true), vb = new ArrayBuffer(uniq * 16), u = new Uint16Array(vb), s = new Int16Array(vb);
for (let k = 0; k < V; k++) { const r = remap[k]; if (r === 0xffffffff) continue; const l = Math.hypot(N[k * 3], N[k * 3 + 1], N[k * 3 + 2]) || 1; for (let a = 0; a < 3; a++) { u[r * 8 + a] = Math.round((P[k * 3 + a] - box[0][a]) / (box[1][a] - box[0][a]) * 65535); s[r * 8 + 4 + a] = Math.round(N[k * 3 + a] / l * 1023) * 32; } u[r * 8 + 3] = id[k]; }
const blobs = []; let off = 0; const add = (b) => { const o = off; blobs.push(b); off += b.length; const p = (4 - (off & 3)) & 3; if (p) { blobs.push(new Uint8Array(p)); off += p; } return [o, b.length]; };
const head = { box, verts: uniq, vb: add(E.encodeGltfBuffer(new Uint8Array(vb), uniq, 16, 'ATTRIBUTES')), lods: lods.map((l) => [l.length, ...add(E.encodeGltfBuffer(new Uint8Array(new Uint32Array(l.map((i) => remap[i])).buffer), l.length, 4, 'TRIANGLES'))]), door: { x: DOOR.x, z: -(DOOR.z - Z) } };
const h = Buffer.from(JSON.stringify(head)), pad = Buffer.alloc((4 - (h.length & 3)) & 3, 32), len = Buffer.alloc(4); len.writeUInt32LE(h.length + pad.length);
writeFileSync('src/assets/ambulancia.bin', Buffer.concat([len, h, pad, ...blobs])); console.log('vértices', uniq, 'triángulos', lods.map((l) => l.length / 3), 'caja', box.map((b) => b.map((v) => +v.toFixed(2))), 'KB', (off / 1024) | 0);
