// Helicóptero para móvil: el mismo modelo que smurd.bin sin el nivel 0, que esos equipos no dibujan nunca, y con las texturas
// al tamaño al que el juego las reduce igualmente. Uso: node tools/smurd_ligero.mjs (después de tools/smurd.mjs)
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MeshoptDecoder as D, MeshoptEncoder as E } from 'meshoptimizer';
await D.ready; await E.ready;
const f = readFileSync('src/assets/smurd.bin'), n = f.readUInt32LE(0), head = JSON.parse(f.subarray(4, 4 + n)), at = ([o, l]) => new Uint8Array(f.subarray(4 + n + o, 4 + n + o + l));
const blobs = []; let off = 0; const add = (b) => { const o = off; blobs.push(b); off += b.length; const pad = (4 - (off & 3)) & 3; if (pad) { blobs.push(new Uint8Array(pad)); off += pad; } return [o, b.length]; };
for (const m of head.mats) {
  const vb = new Uint8Array(m.verts * 20); D.decodeGltfBuffer(vb, m.verts, 20, at(m.vb), 'ATTRIBUTES');
  const lods = m.lods.map(([c, o, l], k) => { if (!k) return new Uint32Array(0); const q = new Uint8Array(c * 4); D.decodeGltfBuffer(q, c, 4, at([o, l]), 'TRIANGLES'); return new Uint32Array(q.buffer); });
  const all = new Uint32Array(lods.reduce((a, l) => a + l.length, 0)); let c = 0; for (const l of lods) { all.set(l, c); c += l.length; }
  const [remap, uniq] = E.reorderMesh(all.slice(), true, true), nv = new Uint8Array(uniq * 20); for (let k = 0; k < m.verts; k++) if (remap[k] !== 0xffffffff) nv.set(vb.subarray(k * 20, k * 20 + 20), remap[k] * 20);
  console.log(m.name, 'vértices', m.verts, '→', uniq); m.verts = uniq; m.vb = add(E.encodeGltfBuffer(nv, uniq, 20, 'ATTRIBUTES'));
  m.lods = lods.map((l) => l.length ? [l.length, ...add(E.encodeGltfBuffer(new Uint8Array(l.map((i) => remap[i]).buffer), l.length, 4, 'TRIANGLES'))] : [0, 0, 0]);
}
const dir = mkdtempSync(join(tmpdir(), 'smurd-'));
for (const k of Object.keys(head.tex)) { let b = at(head.tex[k]); if (k !== 'body_c' && k !== 'frame_c') { const p = join(dir, k + '.webp'); writeFileSync(p, b); execFileSync('python3', ['-c', `from PIL import Image; import sys; p=sys.argv[1]; Image.open(p).resize((512,512),Image.LANCZOS).save(p,quality=88,method=6,exact=True)`, p]); b = new Uint8Array(readFileSync(p)); } head.tex[k] = add(b); }
const h = Buffer.from(JSON.stringify(head)), pad = Buffer.alloc((4 - (h.length & 3)) & 3, 32), len = Buffer.alloc(4); len.writeUInt32LE(h.length + pad.length);
writeFileSync('src/assets/smurd-ligero.bin', Buffer.concat([len, h, pad, ...blobs])); console.log(f.length, '→', 4 + h.length + off);
