// Empaqueta el helicóptero SMURD (solid3DDD, CC BY 4.0) para el juego. Uso: node tools/smurd.mjs modelo.glb carpetaTexturas
// Un solo búfer de vértices por material; cada nivel de detalle es otra lista de índices sobre los MISMOS vértices.
import { readFileSync, writeFileSync } from 'node:fs';
import { MeshoptEncoder as E, MeshoptSimplifier as S } from 'meshoptimizer';
await E.ready; await S.ready; S.useExperimentalFeatures = true;
const [, , glb, tex] = process.argv, f = readFileSync(glb), n = f.readUInt32LE(12), j = JSON.parse(f.subarray(20, 20 + n)), B = f.subarray(28 + n);
const acc = (i) => { const a = j.accessors[i], v = j.bufferViews[a.bufferView], c = { SCALAR: 1, VEC2: 2, VEC3: 3 }[a.type], o = (v.byteOffset ?? 0) + (a.byteOffset ?? 0), fl = a.componentType === 5126, z = a.componentType === 5123 ? 2 : 4, st = v.byteStride ?? c * z, r = fl ? new Float32Array(a.count * c) : new Uint32Array(a.count * c);
  for (let k = 0; k < a.count; k++) for (let q = 0; q < c; q++) { const p = o + k * st + q * z; r[k * c + q] = fl ? B.readFloatLE(p) : z === 2 ? B.readUInt16LE(p) : B.readUInt32LE(p); } return r; };
const K = 0.95; // el modelo está un 5 % por encima del tamaño real: así el rotor mide 10,1 m (EC135: 10,2 m)
// piezas móviles: 0 célula, 1 rotor, 2 cola, 3 y 4 turbinas, 5-8 puertas (DD, TD, DI, TI)
const PART = [[/^blade_\d/, 1], [/^blade_tail/, 2], [/^turbine_L/, 3], [/^turbine_R/, 4], [/^door_FR/, 5], [/^door_RR/, 6], [/^door_FL/, 7], [/^door_RL/, 8]];
const pivots = Array.from({ length: 9 }, () => [0, 0, 0]), prims = [];
const walk = (i, part, piv) => { const N = j.nodes[i]; if (/^Bone\./.test(N.name)) piv = N.matrix.slice(12, 15); const h = PART.find(([r]) => r.test(N.name)); if (h) { part = h[1]; pivots[part] = [-piv[0] * K, piv[1] * K, -piv[2] * K]; }
  if (N.mesh !== undefined) for (const p of j.meshes[N.mesh].primitives) prims.push({ p, part }); for (const c of N.children ?? []) walk(c, part, piv); };
for (const r of j.scenes[0].nodes) walk(r, 0, [0, 0, 0]);
const box = [[1e9, 1e9, 1e9], [-1e9, -1e9, -1e9]], groups = ['frame', 'body', 'glass', 'interior'].map((name, m) => ({ name, m, P: [], N: [], U: [], T: [], I: [] }));
for (const { p, part } of prims) { const g = groups[p.material], P = acc(p.attributes.POSITION), N = acc(p.attributes.NORMAL), U = acc(p.attributes.TEXCOORD_0), I = acc(p.indices), base = g.T.length;
  for (let k = 0; k < P.length / 3; k++) { const q = [-P[k * 3] * K, P[k * 3 + 1] * K, -P[k * 3 + 2] * K]; q.forEach((v, a) => { box[0][a] = Math.min(box[0][a], v); box[1][a] = Math.max(box[1][a], v); }); g.P.push(...q); g.N.push(-N[k * 3], N[k * 3 + 1], -N[k * 3 + 2]); g.U.push(U[k * 2], U[k * 2 + 1]); g.T.push(part); }
  for (const i of I) g.I.push(i + base); }
const span = box[1].map((v, a) => v - box[0][a]), blobs = [], head = { source: j.asset.extras, box, pivots, mats: [], tex: {} }; let off = 0;
const add = (u8) => { const o = off; blobs.push(u8); off += u8.length; const pad = (4 - (off & 3)) & 3; if (pad) { blobs.push(new Uint8Array(pad)); off += pad; } return [o, u8.length]; };
const tot = [0, 0, 0, 0];
for (const g of groups) {
  const V = g.T.length, vb = new ArrayBuffer(V * 20), u = new Uint16Array(vb), s = new Int16Array(vb);
  for (let k = 0; k < V; k++) { for (let a = 0; a < 3; a++) { u[k * 10 + a] = Math.round((g.P[k * 3 + a] - box[0][a]) / span[a] * 65535); s[k * 10 + 4 + a] = Math.round(g.N[k * 3 + a] * 1023) * 32; } u[k * 10 + 3] = g.T[k]; u[k * 10 + 8] = Math.round(Math.min(1, Math.max(0, g.U[k * 2])) * 65535); u[k * 10 + 9] = Math.round(Math.min(1, Math.max(0, g.U[k * 2 + 1])) * 65535); }
  // piezas distintas nunca se funden entre sí: se simplifican por separado
  const pos = new Float32Array(g.P), at = new Float32Array(V * 5); for (let k = 0; k < V; k++) at.set([g.N[k * 3], g.N[k * 3 + 1], g.N[k * 3 + 2], g.U[k * 2], g.U[k * 2 + 1]], k * 5);
  const parts = [...new Set(g.T)], lods = [new Uint32Array(g.I)];
  for (const [err, goal, w] of [[0.0012, 0, 0.35], [0.009, 0.12, 0.12], [0.05, 0.015, 0.02]]) { const o = [];
    for (const t of parts) { const I = new Uint32Array(g.I.filter((_, k) => g.T[g.I[k - (k % 3)]] === t)); const sc = S.getScale(pos, 3); void sc;
      const uw = w * 1.5, [r] = S.simplifyWithAttributes(I, pos, 3, at, 5, [w, w, w, uw, uw], null, Math.floor(I.length * goal / 3) * 3, err, ['ErrorAbsolute', ...(goal && goal < 0.1 ? ['Permissive', 'Prune'] : [])]); for (const q of r) o.push(q); }
    lods.push(new Uint32Array(o)); }
  const all = new Uint32Array(lods.reduce((a, l) => a + l.length, 0)); let c = 0; for (const l of lods) { all.set(l, c); c += l.length; }
  const [remap, uniq] = E.reorderMesh(all.slice(), true, true), nv = new Uint8Array(uniq * 20), src = new Uint8Array(vb); for (let k = 0; k < V; k++) if (remap[k] !== 0xffffffff) nv.set(src.subarray(k * 20, k * 20 + 20), remap[k] * 20);
  const L = lods.map((l) => { const q = l.map((i) => remap[i]); const e = E.encodeGltfBuffer(new Uint8Array(new Uint32Array(q).buffer), q.length, 4, 'TRIANGLES'); return [q.length, ...add(e)]; });
  head.mats.push({ name: g.name, verts: uniq, vb: add(E.encodeGltfBuffer(nv, uniq, 20, 'ATTRIBUTES')), lods: L }); lods.forEach((l, k) => (tot[k] += l.length / 3)); console.log(g.name, 'vértices', uniq, 'triángulos', lods.map((l) => l.length / 3).join(' / '));
}
for (const m of ['frame', 'body', 'interior']) for (const k of ['c', 'r', 'n']) head.tex[`${m}_${k}`] = add(readFileSync(`${tex}/${m}_${k}.webp`));
const h = Buffer.from(JSON.stringify(head)), pad = Buffer.alloc((4 - (h.length & 3)) & 3, 32), len = Buffer.alloc(4); len.writeUInt32LE(h.length + pad.length);
writeFileSync('src/assets/smurd.bin', Buffer.concat([len, h, pad, ...blobs])); console.log('total', tot, 'caja', box.map((b) => b.map((v) => +v.toFixed(2))), 'bytes', 4 + h.length + off); console.log(pivots.map((p) => p.map((v) => +v.toFixed(2)).join(',')).join(' | '));
