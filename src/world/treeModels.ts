/** Modelos procedurales de coníferas: tronco, verticilos de ramas plegadas, cortinas colgantes. */
import * as THREE from 'three';
import { clamp01, lerp, rng } from '../core/math';

export interface TreeProto {
  name: string;
  lod0: THREE.BufferGeometry;
  lod1: THREE.BufferGeometry;
  height: number;
  radius: number;
  trunk: number;
}

/** kind: 0 rama (nieve solo por arriba), 1 cortina/penacho, 2 corteza, 3 montículo de nieve */
class Builder {
  p: number[] = []; n: number[] = []; u: number[] = []; d: number[] = []; i: number[] = [];
  vert(x: number, y: number, z: number, n: THREE.Vector3, u: number, v: number, ao: number, kind: number) {
    this.p.push(x, y, z);
    this.n.push(n.x, n.y, n.z);
    this.u.push(u, v);
    this.d.push(ao, kind);
    return this.p.length / 3 - 1;
  }
  geo() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    g.setAttribute('aD', new THREE.Float32BufferAttribute(this.d, 2));
    g.setIndex(this.i);
    return g;
  }
}

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

interface BoughOpt {
  y: number; az: number; len: number; pitch: number; curve: number; width: number; cell: [number, number];
  fold: number; segs: number; ao0: number; ao1: number; curtain: number; r0?: number; bend: THREE.Vector3;
}

function bough(b: Builder, o: BoughOpt) {
  const dir = V(Math.sin(o.az), 0, Math.cos(o.az)), side = V(dir.z, 0, -dir.x);
  let ang = o.pitch, r = o.r0 ?? 0.03, y = o.y;
  const sl = o.len / o.segs;
  const rows: number[][] = [], spine: THREE.Vector3[] = [];
  for (let k = 0; k <= o.segs; k++) {
    const t = k / o.segs;
    const c = dir.clone().multiplyScalar(r).add(o.bend).setY(y);
    spine.push(c);
    const up = V(-dir.x * Math.sin(ang), Math.cos(ang), -dir.z * Math.sin(ang));
    const hw = o.width * 0.5, dx = Math.cos(o.fold) * hw, dy = Math.sin(o.fold) * hw;
    const ao = lerp(o.ao0, o.ao1, t);
    const nor = (s: number) => dir.clone().multiplyScalar(0.55 + 0.3 * t).addScaledVector(up, 0.62).addScaledVector(side, s * 0.5).normalize();
    const cu = (u: number, v: number): [number, number] => [(o.cell[0] + lerp(0.008, 0.992, u)) / 2, (o.cell[1] + lerp(0.008, 0.992, v)) / 2];
    const L = c.clone().addScaledVector(side, -dx).addScaledVector(up, -dy);
    const R = c.clone().addScaledVector(side, dx).addScaledVector(up, -dy);
    rows.push([
      b.vert(L.x, L.y, L.z, nor(-1), ...cu(0, t), ao, 0),
      b.vert(c.x, c.y, c.z, nor(0), ...cu(0.5, t), ao * 0.92, 0),
      b.vert(R.x, R.y, R.z, nor(1), ...cu(1, t), ao, 0),
    ]);
    r += Math.cos(ang) * sl;
    y += Math.sin(ang) * sl;
    ang += o.curve / o.segs;
  }
  for (let k = 0; k < o.segs; k++) {
    const [a, c, e] = rows[k], [a2, c2, e2] = rows[k + 1];
    // cara frontal hacia arriba
    b.i.push(a, c, a2, c, c2, a2, c, e, c2, e, e2, c2);
  }
  if (o.curtain > 0) {
    const ids: number[] = [];
    const s = spine.length - 1;
    for (const k of s > 1 ? [0, s >> 1, s] : [0, s]) {
      const t = k / s, c = spine[k];
      const n = dir.clone().multiplyScalar(0.8).addScaledVector(side, 0.35).setY(0.12).normalize();
      const u = (1 + lerp(0.01, 0.99, t)) / 2, h = o.curtain * lerp(1, 0.75, t);
      ids.push(b.vert(c.x, c.y + 0.03, c.z, n, u, 0.006, lerp(o.ao0, o.ao1, t) * 0.8, 1));
      ids.push(b.vert(c.x, c.y - h, c.z, n, u, 0.494, lerp(o.ao0, o.ao1, t) * 0.55, 1));
    }
    for (let k = 0; k + 3 < ids.length; k += 2) b.i.push(ids[k], ids[k + 1], ids[k + 2], ids[k + 2], ids[k + 1], ids[k + 3]);
  }
}

function tube(b: Builder, pts: THREE.Vector3[], radii: number[], sides: number, ao: number[]) {
  const rows: number[][] = [];
  for (let k = 0; k < pts.length; k++) {
    const t = (pts[Math.min(pts.length - 1, k + 1)]).clone().sub(pts[Math.max(0, k - 1)]).normalize();
    const a = Math.abs(t.y) > 0.8 ? V(1, 0, 0) : V(0, 1, 0);
    const x = a.clone().cross(t).normalize(), z = t.clone().cross(x);
    const row: number[] = [];
    for (let s = 0; s <= sides; s++) {
      const q = (s / sides) * Math.PI * 2;
      const n = x.clone().multiplyScalar(Math.cos(q)).addScaledVector(z, Math.sin(q));
      const p = pts[k].clone().addScaledVector(n, radii[k]);
      row.push(b.vert(p.x, p.y, p.z, n, s / sides, p.y + p.x * 0.7, ao[k], 2));
    }
    rows.push(row);
  }
  for (let k = 0; k + 1 < rows.length; k++)
    for (let s = 0; s < sides; s++) {
      const [a, c, d, e] = [rows[k][s], rows[k][s + 1], rows[k + 1][s], rows[k + 1][s + 1]];
      b.i.push(a, c, d, c, e, d);
    }
}

function mound(b: Builder, r: number, h: number, sides: number, rnd: () => number) {
  const top = b.vert(0, h, 0, V(0, 1, 0), 0, 0, 0.8, 3);
  let prev: number[] = [];
  const j0 = rnd() * 9; rnd(); rnd();
  sides = Math.round(sides * 1.8);
  for (let k = 1; k <= 4; k++) {
    const t = k / 4, row: number[] = [];
    for (let s = 0; s <= sides; s++) {
      const q = ((s % sides) / sides) * 6.283;
      const rr = r * t * (1 + 0.16 * Math.sin(q * 2 + j0) + 0.1 * Math.sin(q * 3 + j0 * 2));
      const y = h * (0.5 + 0.5 * Math.cos(t * 3.0)) - (k === 4 ? 0.32 : 0.02);
      row.push(b.vert(Math.sin(q) * rr, y, Math.cos(q) * rr, V(Math.sin(q) * Math.sin(t * 3.0) * 0.45, 1, Math.cos(q) * Math.sin(t * 3.0) * 0.45).normalize(), 0, 0, 0.8 + 0.2 * t, 3));
    }
    for (let s = 0; s < sides; s++)
      if (k === 1) b.i.push(top, row[s], row[s + 1]);
      else b.i.push(prev[s], row[s], prev[s + 1], prev[s + 1], row[s], row[s + 1]);
    prev = row;
  }
}

interface Conifer {
  h: number; r: number; base: number; trunk: number; gap: number; per: number; exp: number;
  pitchTop: number; pitchLow: number; curve: number; fold: number; cell: [number, number]; curtain: number;
  widthK: number; seed: number; jitter: number; lean: number; asym: number;
}

function conifer(c: Conifer, lod: 0 | 1): THREE.BufferGeometry {
  const b = new Builder(), r = rng(c.seed);
  const bx = (r() - 0.5) * c.lean, bz = (r() - 0.5) * c.lean;
  const bendAt = (t: number) => V(bx * t * t + Math.sin(t * 5 + c.seed) * 0.05 * c.lean, 0, bz * t * t);
  const rings = lod ? 3 : 7, sides = lod ? 4 : 8;
  const pts: THREE.Vector3[] = [], rad: number[] = [], ao: number[] = [];
  for (let k = 0; k <= rings; k++) {
    const t = k / rings;
    pts.push(bendAt(t).setY(k ? t * c.h * 0.985 : -0.8));
    rad.push(c.trunk * (k ? Math.pow(1 - t, 0.9) + 0.015 : 1.35));
    ao.push(lerp(0.75, 0.5, clamp01((t * c.h - c.base) / 2)));
  }
  tube(b, pts, rad, sides, ao);
  mound(b, c.trunk * 4 + 0.45, 0.24, lod ? 6 : 9, r);

  const rot0 = r() * 6;
  let k = 0;
  for (let y = c.base; y < c.h * 0.965; k++) {
    const t = (y - c.base) / (c.h - c.base);
    const n = Math.max(3, Math.round(c.per * lerp(1, 0.62, t)));
    // perfil de copa irregular: evita el cono perfecto
    const env = Math.pow(1 - t, c.exp) * (0.86 + 0.14 * Math.sin(t * 23 + c.seed)) * lerp(0.72, 1, clamp01(t * 7));
    for (let q = 0; q < n; q++) {
      const az = rot0 + k * 2.4 + (q / n) * 6.283 + (r() - 0.5) * 0.7;
      const asym = 1 + c.asym * Math.sin(az + c.seed) * (0.5 + 0.5 * Math.sin(y * 0.9));
      const len = Math.max(0.28, c.r * env * lerp(1 - c.jitter, 1 + c.jitter * 0.45, r()) * asym);
      const pitch = lerp(c.pitchLow, c.pitchTop, Math.pow(t, 0.8)) + (r() - 0.5) * 0.24;
      const y0 = y + (r() - 0.5) * c.gap * 0.7;
      const curtain = c.curtain * Math.min(1, len / 1.6) * lerp(0.7, 1.2, r());
      const skip = r();
      if (lod && skip < 0.55) continue;
      const w = (len * c.widthK + 0.22) * (lod ? 1.55 : 1);
      bough(b, {
        y: y0, az, len: len * (lod ? 1.04 : 1), pitch, curve: c.curve * lerp(1, 0.4, t), width: w, cell: c.cell, fold: c.fold,
        segs: lod ? 1 : len > 1.1 ? 3 : 2, ao0: lerp(0.24, 0.55, t), ao1: 1,
        curtain: lod ? (skip > 0.8 ? curtain * 1.2 : 0) : curtain, bend: bendAt(y0 / c.h),
      });
    }
    // faldón interior: masa de ramillas que tapa el tronco desde cualquier ángulo
    const fr = Math.min(0.85, c.r * env * 0.27), fn = lod ? 3 : 4;
    if (fr > 0.1 && !(lod && k % 2)) for (let q = 0; q < fn; q++) {
      const az = rot0 + k * 1.7 + (q / fn) * 6.283 + (r() - 0.5) * 0.4;
      const d = V(Math.sin(az), 0, Math.cos(az)), sd = V(d.z, 0, -d.x), o = bendAt(y / c.h);
      const w = Math.max(0.3, ((6.283 * fr) / fn) * 1.25), h = c.gap * (lod ? 3.0 : 1.9) * lerp(0.85, 1.25, r()), rr = fr * lerp(0.8, 1.2, r());
      const n3 = d.clone().multiplyScalar(0.85).setY(0.3).normalize(), flip = r() < 0.5;
      const ids: number[] = [];
      for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
        const p = o.clone().addScaledVector(d, rr * (0.62 + 0.5 * v)).addScaledVector(sd, (u - 0.5) * w).setY(y + 0.25 - v * h + (u - 0.5) * 0.2);
        const m3 = n3.clone().addScaledVector(sd, (u - 0.5) * 0.7).normalize();
        ids.push(b.vert(p.x, p.y, p.z, m3, (1 + lerp(0.01, 0.99, flip ? 1 - u : u)) / 2, lerp(0.006, 0.494, v), lerp(0.40, 0.26, v) * lerp(0.9, 1.5, t), 1));
      }
      b.i.push(ids[0], ids[2], ids[1], ids[0], ids[3], ids[2]);
    }
    y += c.gap * lerp(1.12, 0.62, t) * lerp(0.85, 1.15, r());
  }
  // guía terminal
  const tip = bendAt(1);
  for (let q = 0; q < (lod ? 2 : 4); q++)
    bough(b, {
      y: c.h * 0.95, az: (q * 6.283) / 4 + rot0, len: c.h * 0.02 + 0.3, pitch: 1.36, curve: 0.1, width: 0.2, cell: c.cell, fold: 0.3,
      segs: 1, ao0: 0.8, ao1: 1, curtain: 0, bend: tip,
    });
  return b.geo();
}

/** Pino: tronco visto, ramas gruesas sinuosas y copa en masas de penachos. */
function pine(seed: number, h: number, bare: number, spread: number, lod: 0 | 1) {
  const b = new Builder(), r = rng(seed);
  const lean = 0.9;
  const bx = (r() - 0.5) * lean, bz = (r() - 0.5) * lean;
  const at = (y: number) => { const t = y / h; return V(bx * t * t + Math.sin(t * 4 + seed) * 0.14, y, bz * t * t + Math.cos(t * 3.4 + seed) * 0.12 - 0.12); };
  const rings = lod ? 4 : 9, tr = 0.21 * (h / 13);
  const pts: THREE.Vector3[] = [], rad: number[] = [], ao: number[] = [];
  for (let k = 0; k <= rings; k++) {
    const t = k / rings;
    pts.push(at(k ? t * h * 0.95 : -0.8));
    rad.push(tr * (k ? 1.02 - 0.86 * t : 1.35));
    ao.push(lerp(0.95, 0.6, t));
  }
  tube(b, pts, rad, lod ? 4 : 9, ao);
  mound(b, tr * 4 + 0.45, 0.24, lod ? 6 : 9, r);
  const tuft = (c: THREE.Vector3, s: number, out: THREE.Vector3, shade: number, cards: number) => {
    for (let q = 0; q < cards; q++) {
      const n = out.clone().multiplyScalar(0.55).add(V(r() - 0.5, r() * 0.75, r() - 0.5).multiplyScalar(1.7)).normalize();
      const x = V(0, 1, 0).cross(n).normalize(), y = n.clone().cross(x);
      const a = r() * 6.28, ca = Math.cos(a) * s, sa = Math.sin(a) * s;
      const X = x.clone().multiplyScalar(ca).addScaledVector(y, sa), Y = x.clone().multiplyScalar(-sa).addScaledVector(y, ca);
      const ids: number[] = [];
      for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
        const p = c.clone().addScaledVector(X, u - 0.5).addScaledVector(Y, v - 0.5);
        const nn = p.clone().sub(c).multiplyScalar(0.6 / s).add(out).add(V(0, 0.35, 0)).normalize();
        ids.push(b.vert(p.x, p.y, p.z, nn, (1 + 0.01 + u * 0.98) / 2, (1 + 0.01 + v * 0.98) / 2, shade * lerp(0.75, 1, clamp01((p.y - c.y) / s + 0.5)), 1));
      }
      b.i.push(ids[0], ids[1], ids[2], ids[0], ids[2], ids[3]);
    }
  };
  const limbs = Math.round(30 * (1 - bare) * (h / 12));
  for (let k = 0; k < limbs; k++) {
    const t = (k + r() * 0.8) / limbs, y = lerp(h * bare, h * 0.96, t);
    const az = k * 2.4 + r() * 0.9;
    const prof = Math.pow(Math.sin(Math.PI * Math.min(1, 0.2 + t * 0.78)), 0.75);
    const len = spread * prof * lerp(0.72, 1.12, r()) + 0.25;
    const dir = V(Math.sin(az), 0, Math.cos(az)), o = at(y);
    const rise = lerp(-0.05, 0.75, t) * len;
    const p1 = o.clone().addScaledVector(dir, len * 0.5).add(V(0, rise * 0.25 - 0.06 * len, 0));
    const p2 = o.clone().addScaledVector(dir, len).add(V(0, rise, 0));
    if (!lod || k % 2) tube(b, [o, p1, p2], [tr * 0.32 * (1.1 - t * 0.6), tr * 0.22, tr * 0.1], lod ? 3 : 4, [0.5, 0.5, 0.7]);
    const m = lod ? 2 : Math.round(lerp(4, 6, r()) * (0.6 + len / spread * 0.6));
    for (let q = 0; q < m; q++) {
      const f = lerp(0.42, 1.06, (q + 0.5) / m);
      const c = o.clone().lerp(p2, f).add(V((r() - 0.5) * 0.7, (r() - 0.25) * 0.55, (r() - 0.5) * 0.7).multiplyScalar(0.5 + len * 0.28));
      tuft(c, lerp(1.0, 1.55, r()) * (lod ? 1.75 : 1), dir.clone().multiplyScalar(0.7).add(V(0, 0.45, 0)).normalize(), lerp(0.42, 1, f) * lerp(0.75, 1, t), lod ? 2 : 3);
    }
  }
  const top = at(h * 0.96);
  tuft(top, lod ? 1.7 : 1.2, V(0, 1, 0), 1, lod ? 2 : 4);
  return b.geo();
}

/** Frondosa o alerce sin aguja: esqueleto fino de ramas ascendentes. `dead`: tronco seco, tronchado. */
function bare(seed: number, h: number, spread: number, dead: boolean, lod: 0 | 1) {
  const b = new Builder(), r = rng(seed), bx = (r() - 0.5) * 1.1, bz = (r() - 0.5) * 1.1, tr = dead ? 0.21 : 0.15;
  const at = (y: number) => { const t = y / h; return V(bx * t * t + Math.sin(t * 5 + seed) * 0.10, y, bz * t * t + Math.cos(t * 4.2 + seed) * 0.09 - 0.09); };
  const rings = lod ? 4 : 9, pts: THREE.Vector3[] = [], rad: number[] = [], ao: number[] = [];
  for (let k = 0; k <= rings; k++) { const t = k / rings; pts.push(at(k ? t * h : -0.8)); rad.push(tr * (k ? (dead ? 1 - 0.62 * t : Math.pow(1 - t, 0.85) + 0.02) : 1.4)); ao.push(1); }
  tube(b, pts, rad, lod ? 4 : 8, ao);
  if (dead) { const c = at(h), n = 5; for (let k = 0; k < n; k++) { const a = (k / n) * 6.283 + r(), q = tr * 0.32; tube(b, [c.clone().add(V(Math.cos(a) * q * 0.4, -0.15, Math.sin(a) * q * 0.4)), c.clone().add(V(Math.cos(a) * q, 0.1 + r() * 0.42, Math.sin(a) * q))], [q * 0.55, 0.006], 3, [0.9, 1]); } }
  mound(b, tr * 4 + 0.45, 0.24, lod ? 6 : 9, r);
  const limbs = dead ? 13 : lod ? 26 : 44;
  for (let k = 0; k < limbs; k++) {
    const t = (k + r() * 0.8) / limbs, y = lerp(h * (dead ? 0.22 : 0.14), h * 0.97, t), az = k * 2.4 + r() * 0.9, dir = V(Math.sin(az), 0, Math.cos(az)), sd = V(dir.z, 0, -dir.x), o = at(y);
    const len = dead ? lerp(0.25, 1.5, r() * r()) : spread * Math.pow(1 - t, 0.72) * lerp(0.65, 1.12, r()) + 0.2, up = dead ? lerp(-0.35, 0.2, r()) : lerp(-0.12, 0.62, t), wob = (r() - 0.5) * 0.25;
    const q = [0, 0.4, 0.75, 1].map((f) => o.clone().addScaledVector(dir, len * f).addScaledVector(sd, len * wob * Math.sin(f * 3)).add(V(0, len * (up * f + (dead ? 0 : 0.26 * f * f - 0.10 * Math.sin(f * 3.14))), 0)));
    const base = Math.max(0.012, tr * 0.27 * (1.1 - t * 0.7));
    tube(b, q, [base, base * 0.7, base * 0.45, 0.005], lod ? 3 : 4, [0.8, 0.9, 1, 1]);
    if (dead || (lod && k % 2)) continue;
    const m = lod ? 3 : 7;
    for (let j = 0; j < m; j++) { const f = 0.25 + (0.72 * (j + r() * 0.7)) / m, i = Math.min(2, Math.floor(f * 3)), c = q[i].clone().lerp(q[i + 1], f * 3 - i), s = j % 2 ? 1 : -1, l = len * lerp(0.14, 0.34, r()) * (1.15 - f * 0.5) + 0.08;
      tube(b, [c, c.clone().addScaledVector(dir, l * 0.55).addScaledVector(sd, s * l * 0.6).add(V(0, l * lerp(-0.1, 0.45, r()), 0)), c.clone().addScaledVector(dir, l * 0.95).addScaledVector(sd, s * l * 0.85).add(V(0, l * lerp(0, 0.75, r()), 0))], [lod ? 0.014 : 0.009, 0.006, 0.003], 3, [1, 1, 1]); }
  }
  return b.geo();
}

/** Tocón talado, con corona de nieve. */
function stump(lod: 0 | 1) {
  const b = new Builder(), r = rng(9), n = lod ? 6 : 14, H = 0.62;
  tube(b, [V(0, -0.6, 0), V(0, 0.06, 0), V(0.01, 0.28, 0), V(0.02, H, 0.01)], [0.46, 0.38, 0.30, 0.285], n, [0.8, 0.85, 1, 1]);
  const cap = b.vert(0.02, H + 0.15, 0.01, V(0, 1, 0), 0, 0, 1, 3); let prev: number[] = [];
  for (let k = 1; k <= 3; k++) { const t = k / 3, row: number[] = []; for (let s = 0; s <= n; s++) { const q = ((s % n) / n) * 6.283, rr = (0.30 + 0.02 * Math.sin(q * 3)) * Math.sin(t * 1.6); row.push(b.vert(0.02 + Math.sin(q) * rr, H - 0.03 + 0.18 * Math.cos(t * 1.57), 0.01 + Math.cos(q) * rr, V(Math.sin(q) * t, 1.1 - t * 0.7, Math.cos(q) * t).normalize(), 0, 0, 1, 3)); } for (let s = 0; s < n; s++) if (k === 1) b.i.push(cap, row[s], row[s + 1]); else b.i.push(prev[s], row[s], prev[s + 1], prev[s + 1], row[s], row[s + 1]); prev = row; }
  mound(b, 1.1, 0.26, lod ? 7 : 11, r);
  return b.geo();
}

/** Mata de pino enano: ramas tumbadas con penachos, medio enterrada. */
function shrub(seed: number, lod: 0 | 1) {
  const b = new Builder(), r = rng(seed), n = lod ? 7 : 15;
  for (let k = 0; k < n; k++) {
    const az = (k / n) * 6.283 * 2 + r(), dir = V(Math.sin(az), 0, Math.cos(az)), len = lerp(0.55, 1.15, r()), hh = lerp(0.35, 1.05, r());
    const p0 = V(dir.x * 0.1, -0.1, dir.z * 0.1), p1 = V(dir.x * len * 0.55, hh * 0.45, dir.z * len * 0.55), p2 = V(dir.x * len, hh, dir.z * len);
    tube(b, [p0, p1, p2], [0.035, 0.022, 0.010], 3, [0.4, 0.6, 0.9]);
    for (let q = 0; q < (lod ? 1 : 3); q++) { const c = p1.clone().lerp(p2, lod ? 0.8 : 0.1 + q * 0.45), s = lerp(0.42, 0.62, r()) * (lod ? 1.8 : 1);
      for (let j = 0; j < (lod ? 1 : 2); j++) { const nn = dir.clone().multiplyScalar(0.5).add(V(r() - 0.5, r() * 0.9 + 0.1, r() - 0.5)).normalize(), x = V(0, 1, 0).cross(nn).normalize(), y = nn.clone().cross(x), ids: number[] = [];
        for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { const p = c.clone().addScaledVector(x, (u - 0.5) * s).addScaledVector(y, (v - 0.5) * s), m = p.clone().sub(c).multiplyScalar(0.8 / s).add(dir.clone().multiplyScalar(0.4)).add(V(0, 0.6, 0)).normalize(); ids.push(b.vert(p.x, p.y, p.z, m, (1 + 0.01 + u * 0.98) / 2, (1 + 0.01 + v * 0.98) / 2, lerp(0.5, 1, clamp01(p.y)), 1)); }
        b.i.push(ids[0], ids[1], ids[2], ids[0], ids[2], ids[3]); } }
  }
  mound(b, 0.95, 0.20, lod ? 6 : 10, r);
  return b.geo();
}

export function makeTrees(): TreeProto[] {
  const spruce: Conifer = {
    h: 19, r: 3.5, base: 0.9, trunk: 0.23, gap: 0.56, per: 6, exp: 0.98, pitchTop: 0.42, pitchLow: -0.42, curve: 0.42,
    fold: 0.5, cell: [0, 0], curtain: 0.78, widthK: 0.62, seed: 11, jitter: 0.3, lean: 0.5, asym: 0.12,
  };
  const fir: Conifer = {
    h: 17, r: 3.2, base: 0.7, trunk: 0.21, gap: 0.54, per: 6, exp: 0.88, pitchTop: 0.35, pitchLow: -0.12, curve: -0.2,
    fold: 0.34, cell: [0, 1], curtain: 0.34, widthK: 0.72, seed: 23, jitter: 0.22, lean: 0.3, asym: 0.08,
  };
  const defs: [string, (l: 0 | 1) => THREE.BufferGeometry, number][] = [
    ['picea-alta', (l) => conifer(spruce, l), 0.24],
    ['picea-ancha', (l) => conifer({ ...spruce, h: 15.5, r: 3.9, seed: 37, exp: 1.08, curtain: 0.95, asym: 0.2, trunk: 0.25 }, l), 0.25],
    ['picea-subalpina', (l) => conifer({ ...spruce, h: 16.5, r: 2.15, seed: 51, per: 6, gap: 0.5, exp: 0.78, pitchLow: -0.6, curtain: 0.6, asym: 0.25, jitter: 0.42 }, l), 0.2],
    ['abeto', (l) => conifer(fir, l), 0.23],
    ['abeto-viejo', (l) => conifer({ ...fir, h: 20, r: 3.4, seed: 67, base: 2.6, exp: 0.74, jitter: 0.4, asym: 0.25, trunk: 0.29 }, l), 0.29],
    ['pino', (l) => pine(5, 12.5, 0.36, 2.7, l), 0.21],
    ['pino-cembro', (l) => pine(18, 10.5, 0.17, 2.2, l), 0.2],
    ['joven', (l) => conifer({ ...spruce, h: 3.6, r: 1.05, base: 0.18, trunk: 0.05, gap: 0.27, per: 5, seed: 83, curtain: 0.2, widthK: 0.7, lean: 0.3 }, l), 0.05],
    ['alerce', (l) => bare(29, 11.5, 2.5, false, l), 0.15],
    ['seco', (l) => bare(71, 7.4, 1.4, true, l), 0.21],
    ['tocon', (l) => stump(l), 0.32],
    ['mata', (l) => shrub(13, l), 0.02],
  ];
  return defs.map(([name, f, trunk]) => {
    const lod0 = f(0), lod1 = f(1);
    lod0.computeBoundingBox();
    const bb = lod0.boundingBox!;
    const radius = Math.max(-bb.min.x, bb.max.x, -bb.min.z, bb.max.z) * 1.02;
    return { name, lod0, lod1, height: bb.max.y + 0.05, radius, trunk };
  });
}
