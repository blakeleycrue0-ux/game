/**
 * Caminos a pie por el pueblo, el hospital y el edificio central. Los puntos de paso los declara cada edificio; los enlaces se
 * sacan mirando si hay vista libre y suelo continuo entre ellos, así que nadie puede planear una ruta a través de una pared.
 */
import type { World } from '../world/ground';
import type { Node, Place } from '../world/kit';

const REACH = 13, SIDE = 0.27;
export interface Step { x: number; z: number; y: number }
export class Ways {
  readonly links: { to: number; d: number }[][]; private grid = new Map<number, number[]>(); /** a qué zona conectada pertenece cada punto */ readonly part: number[];
  constructor(readonly nodes: Node[], readonly places: Place[], private w: World) {
    for (const n of nodes) if (n.tag === 'carretera' || n.tag.startsWith('senda')) n.y = w.height(n.x, n.z); const key = (x: number, z: number) => Math.floor(x / REACH) * 65536 + Math.floor(z / REACH); nodes.forEach((n, i) => { const k = key(n.x, n.z); (this.grid.get(k) ?? this.grid.set(k, []).get(k)!).push(i); });
    this.links = nodes.map(() => []); const join = (a: number, b: number) => { const p = nodes[a], q = nodes[b], d = Math.hypot(p.x - q.x, p.z - q.z, (p.y - q.y) * 2); if (!this.links[a].some((l) => l.to === b)) { this.links[a].push({ to: b, d }); this.links[b].push({ to: a, d }); } };
    nodes.forEach((n, i) => { for (const j of n.to ?? []) join(i, j); for (const j of this.around(n.x, n.z)) if (j > i && Math.hypot(nodes[j].x - n.x, nodes[j].z - n.z) < REACH && Math.abs(nodes[j].y - n.y) < 1.2 && this.clear(n, nodes[j])) join(i, j); });
    this.part = nodes.map(() => -1); let c = 0; nodes.forEach((_, i) => { if (this.part[i] >= 0) return; const q = [i]; this.part[i] = c; while (q.length) for (const l of this.links[q.pop()!]) if (this.part[l.to] < 0) { this.part[l.to] = c; q.push(l.to); } c++; });
  }
  private around(x: number, z: number) { const o: number[] = []; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) o.push(...(this.grid.get((Math.floor(x / REACH) + i) * 65536 + Math.floor(z / REACH) + j) ?? [])); return o; }
  /** se puede ir andando en línea recta: sin muebles ni paredes a los lados y sin escalones altos */
  clear(a: Step, b: Step) {
    const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz); if (d < 0.05) return true; const nx = -dz / d * SIDE, nz = dx / d * SIDE;
    let y = this.w.height(a.x, a.z, a.y + 0.2), n = Math.ceil(d / 0.3); if (Math.abs(y - a.y) > 0.6) return false; for (let i = 1; i <= n; i++) { const h = this.w.height(a.x + dx * i / n, a.z + dz * i / n, y); if (Math.abs(h - y) > 0.34) return false; y = h; } if (Math.abs(y - b.y) > 0.6) return false;
    for (const s of [-1, 0, 1]) for (const e of [0.45, 1.2]) if (this.w.ray({ x: a.x + nx * s, y: a.y + e, z: a.z + nz * s }, { x: b.x + nx * s, y: b.y + e, z: b.z + nz * s }, 0.02, false) < 0.999) return false; return true;
  }
  near(p: Step, part = -1) {
    let best = -1, bd = 1e9; const look = (l: number[]) => { const c = l.filter((i) => Math.abs(this.nodes[i].y - p.y) < 1.4 && (part < 0 || this.part[i] === part)).map((i) => [Math.hypot(this.nodes[i].x - p.x, this.nodes[i].z - p.z), i]).sort((a, b) => a[0] - b[0]); for (const [d, i] of c) { if (d >= bd) break; if (this.clear(p, this.nodes[i])) { bd = d; best = i; break; } } if (best < 0 && c.length) best = c[0][1]; return best; };
    return look(this.around(p.x, p.z)) >= 0 ? best : look(this.nodes.map((_, i) => i));
  }
  /** Puntos de paso de `a` a `b` (sin incluir `a`); vacío si no hay camino. */
  path(a: Step, b: Step, via?: [number, number]): Step[] {
    const end: Step[] = via ? [{ x: via[0], z: via[1], y: b.y }, b] : [b], g = end[0]; if (Math.hypot(a.x - g.x, a.z - g.z) < REACH && Math.abs(a.y - g.y) < 0.6 && this.clear(a, g)) return end;
    const t = this.near(g); if (t < 0) return []; const s = this.near(a, this.part[t]); if (s < 0) return []; const N = this.nodes, cost = new Map([[s, 0]]), from = new Map<number, number>(), open = new Set([s]), h = (i: number) => Math.hypot(N[i].x - N[t].x, N[i].z - N[t].z);
    while (open.size) { let c = -1, f = 1e9; for (const i of open) { const q = cost.get(i)! + h(i); if (q < f) { f = q; c = i; } } if (c === t) break; open.delete(c); for (const l of this.links[c]) { const q = cost.get(c)! + l.d; if (q < (cost.get(l.to) ?? 1e9)) { cost.set(l.to, q); from.set(l.to, c); open.add(l.to); } } }
    if (s !== t && !from.has(t)) return []; const p = [t]; while (p[0] !== s) p.unshift(from.get(p[0])!); const q: Step[] = p.map((i) => N[i]);
    while (q.length > 1 && this.clear(a, q[1])) q.shift(); while (q.length > 1 && this.clear(q[q.length - 2], g)) q.pop(); return [...q, ...end];
  }
}
