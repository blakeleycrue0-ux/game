/**
 * Gente que no esquía: personal de pista y mantenimiento, operadores de apoyo, la escuela y paseantes. Cada uno recorre su ronda a pie,
 * se para a hacer algo y sigue. Fuera de horario se van andando a su puerta; solo se dejan de dibujar sin nadie mirando.
 */
import * as THREE from 'three';
import { wrapAngle } from '../core/math';
import { Builder, M } from '../world/build';
import { LOAD } from '../world/chair';
import { CHAIR } from '../world/layout';
import { stn } from '../world/station';
import { local } from '../world/lift';
import { route } from '../world/plaza';
import type { World } from '../world/ground';
import type { Act } from '../player/rig';
import type { Outfit } from '../player/figure';
import { onFoot, type Body } from './crowd';
import type { Cones, Duty } from './safety';
import { clothes, OPERATOR, Person, TEACHER, WORKER } from './people';

/** parada: sitio, hacia dónde mira, qué hace y cuántos segundos. Sin segundos es un punto de paso */
type Stop = [x: number, z: number, h?: number, act?: Act, sec?: number];
interface Role { name: string; wear: Outfit; size: number; v: number; door: [number, number]; hours: [number, number]; round: Stop[]; tool?: 'pala'; /** camina al lado de otro */ with?: number; /** frase al hablarle */ say?: string[] }
const T = (x: number, z: number): [number, number] => { const p = local(0, x, z); return [p.x, p.z]; }, V = (x: number, z: number): [number, number] => { const p = local(1, x, z); return [p.x, p.z]; };
const DT = T(-6.4, -6), DV = V(-6.4, -6), [TX, TZ] = T(-10.2, -6), [VX, VZ] = V(-10.2, -6), GAR: [number, number] = [-46, 50.6];
export const ROLES: Role[] = [
  { name: 'Mantenimiento', wear: WORKER, size: 1.02, v: 1.25, door: DT, hours: [7.5, 17.5], tool: 'pala', round: [[TX, TZ], [TX - 1.2, TZ - 2.6, -1.2, 'shovel', 26], [TX - 2.6, TZ + 3.4, 0.4, 'shovel', 22], [TX - 0.6, TZ + 1.2, 2.2, 'stand', 6], [39.4, 33.2], [33.4, 35.0, 0.8, 'shovel', 24], [39.2, 26.6]], say: ['Esta noche han caído doce centímetros. No paro.', 'Cuidado al salir, que detrás de las mesas hay hielo.'] },
  { name: 'Mecánico', wear: WORKER, size: 1.0, v: 1.3, door: GAR, hours: [7, 18.5], round: [[-39, 50.6], [-36.9, 51.6, 1.3, 'work', 20], [-35.9, 47.6], [-32.2, 46.9, 2.9, 'point', 5], [-29.6, 49.6], [-29.8, 52.6, -1.5, 'work', 18], [-30.6, 48.2], [-36.5, 47.4], [-42.2, 47.8, -2.2, 'stand', 12]], say: ['La pisapistas sale otra vez a las cinco, cuando cerréis.', 'Le estoy cambiando un peine de la fresa.'] },
  { name: 'Escuela de esquí', wear: TEACHER, size: 1.03, v: 1.3, door: DT, hours: [8.7, 17], round: [[TX, TZ], [33.0, 22.0], [16.6, 12.4, -0.7, 'stand', 24], [10.8, 9.6, 2.6, 'point', 8], [13.2, 12.8, 0.9, 'talk', 20], [33.2, 21.6], [30.6, 27.0, 0.6, 'talk', 24]], say: ['La clase de iniciación sale cada media hora.', 'Si ves a un alumno mío suelto, avísame.'] },
  { name: 'Operadora de apoyo', wear: OPERATOR, size: 0.96, v: 1.2, door: DV, hours: [8.5, 17.2], round: [[VX - 0.6, VZ - 1.9, 0.6, 'stand', 30], [VX - 1.5, VZ + 0.6, 1.9, 'point', 5], [VX - 2.2, VZ - 2.4, -0.4, 'talk', 16], [VX - 1.1, VZ - 1.0, 1.2, 'wave', 3]], say: ['Esquís en la mano para subir, por favor.', 'Cuatro por cabina. La cola va rápida.'] },
  { name: 'Mantenimiento', wear: WORKER, size: 0.98, v: 1.2, door: DV, hours: [7.5, 17.4], tool: 'pala', round: [[VX, VZ], [-46.6, -1288.6, 0.2, 'shovel', 24], [-39.6, -1288.9, 1.2, 'shovel', 24], [-33.6, -1284.8, 2.4, 'stand', 10], [-45.4, -1285.4, -0.9, 'shovel', 20]], say: ['Aquí abajo se derrite y se vuelve a helar. Hay que picarlo.'] },
  { name: 'Visitante', wear: { ...clothes(31), ski: 0 }, size: 0.95, v: 1.0, door: DT, hours: [9.4, 16.4], round: [[TX, TZ], [47.6, 27.8], [27.4, 21.4, -0.5, 'stand', 22], [24.6, 26.2, 2.3, 'point', 6], [21.2, 31.0, 0.1, 'talk', 24], [27.4, 41.6, 1.8, 'stand', 16], [33.2, 43.4], [46.8, 47.0, -1.0, 'talk', 20]], say: ['Hemos subido solo a ver las vistas.', '¿El helicóptero sale mucho?'] },
  { name: 'Visitante', wear: { ...clothes(38), ski: 0 }, size: 1.03, v: 1.0, door: DT, hours: [9.4, 16.4], with: 5, round: [], say: ['Yo ya no esquío, pero la terraza no la perdono.'] },
  { name: 'Visitante', wear: clothes(44), size: 0.97, v: 1.05, door: [58, -1282], hours: [9.2, 16.6], round: [[31.5, -1277.2], [12, -1276.0, 0.1, 'stand', 26], [8.4, -1274.4, -0.1, 'wave', 4], [-14, -1279.6], [-20.6, -1281.8, 2.9, 'stand', 12], [-27.2, -1283.0, 0.3, 'talk', 20], [6, -1280.2]], say: ['Espero a mis hijos, que bajan con la escuela.'] },
  { name: 'Visitante', wear: clothes(52), size: 1.0, v: 1.1, door: [58, -1282], hours: [9.8, 16.2], round: [[30, -1280.2], [-18.8, -1284.0], [-26.0, -1286.4, -1.4, 'stand', 18], [VX - 2.0, VZ - 4.6, 1.2, 'stand', 14], [-30.5, -1283.6, 0.2, 'talk', 16], [20.0, -1279.0, 0.4, 'stand', 10]], say: ['¿Sabes si dan clases para mayores?'] },
  { name: 'Operador del telesilla', wear: OPERATOR, size: 1.01, v: 1.2, door: [LOAD.x - 6.6, LOAD.z + 7.0], hours: [8.5, 17.2], round: [[LOAD.x - 1.95, LOAD.z + 1.5, 2.2, 'stand', 40], [LOAD.x - 1.95, LOAD.z + 1.5, 2.2, 'point', 4], [LOAD.x - 2.5, LOAD.z + 2.6, -2.6, 'talk', 14], [LOAD.x - 4.6, LOAD.z + 3.4, 1.9, 'stand', 20]], say: ['Poneos de cuatro en cuatro detrás de la puerta.', 'Mirad atrás, que la silla llega por la espalda. Y la barra, abajo.'] },
  { name: 'Operadora del telesilla', wear: OPERATOR, size: 0.97, v: 1.1, door: [CHAIR.top.x, CHAIR.top.z - 4.4], hours: [8.5, 17.2], round: [[CHAIR.top.x - 0.1, CHAIR.top.z - 3.2, -1.7, 'stand', 50], [CHAIR.top.x - 0.1, CHAIR.top.z - 3.2, -1.7, 'wave', 3], [CHAIR.top.x - 0.1, CHAIR.top.z - 2.2, -2.4, 'stand', 30]], say: ['Al llegar, barra arriba y puntas arriba. Salid hacia la derecha.'] },
  { name: 'Taquillera', wear: OPERATOR, size: 0.96, v: 1.0, door: stn(4.0, -10.2), hours: [8.4, 17.2], round: [[...stn(2.4, -9.0), Math.PI, 'stand', 34], [...stn(2.4, -9.0), Math.PI, 'talk', 12], [...stn(5.7, -9.0), Math.PI, 'stand', 26], [...stn(4.1, -9.7), 0, 'point', 4]], say: ['El de medio día vale desde las doce y media.', 'Guarda el forfait en un bolsillo sin el móvil, que si no el torno no lo lee.'] },
  { name: 'Técnico de alquiler', wear: WORKER, size: 1.02, v: 1.1, door: stn(-7.6, 5.4), hours: [8.2, 17.4], round: [[...stn(-9.0, 4.6), 0, 'stand', 24], [...stn(-9.0, 4.6), 0, 'talk', 14], [...stn(-8.6, 6.3), Math.PI, 'work', 16], [...stn(-6.2, 4.6), 0, 'stand', 20], [...stn(-6.0, 6.3), Math.PI, 'work', 14]], say: ['Si te has quedado sin esquís, te dejo unos de repuesto.', 'La bota tiene que apretar, pero sin doler.'] },
  { name: 'Control de accesos', wear: OPERATOR, size: 1.03, v: 1.1, door: stn(10.4, 9.6), hours: [8.5, 17.2], round: [[...stn(9.5, 7.5), -1.9, 'stand', 40], [...stn(9.5, 7.5), -1.9, 'point', 4], [...stn(9.9, 9.2), -2.2, 'stand', 20], [...stn(9.5, 7.5), -2.3, 'talk', 12]], say: ['Por aquí se va directo al andén.', 'Esquís en la mano al pasar el torno.'] },
  { name: 'Mecánica de motos', wear: WORKER, size: 0.97, v: 1.1, door: [-57.2, 76.3], hours: [7.5, 18.2], round: [[-54.2, 72.9, Math.PI, 'work', 30], [-56.6, 69.8], [-56.6, 64.2], [-56.75, 62.4, -Math.PI / 2, 'work', 20], [-56.6, 64.2], [-56.6, 69.8], [-51.9, 72.2], [-50.2, 72.4, Math.PI, 'stand', 12]], say: ['Si la tuya se queda tirada en la pista, aquí tienes otra a punto.', 'Esta necesita una correa nueva. Mañana la tienes.'] },
  { name: 'Cocinera', wear: { ...clothes(33), ski: 0 }, size: 0.96, v: 1.0, door: [-69.9, 66.2], hours: [7.6, 17.8], round: [[-69.95, 62.6, -Math.PI / 2, 'work', 26], [-69.95, 64.0, -Math.PI / 2, 'work', 16], [-69.9, 61.3, -Math.PI / 2, 'work', 10], [-69.9, 64.9, 1.9, 'stand', 14]], say: ['Hay caldo en la olla. Sírvete tú mismo.', 'Comed por turnos, que siempre suena la radio a la una.'] },
];

const A = new THREE.Vector3(), B = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), Q = new THREE.Quaternion();
export class Local extends Person {
  /** señalizando una carga */ duty: Duty | null = null;
  at = 0; t = 0; home = false; slide = new THREE.Vector3(); down = 0; tool: THREE.Mesh | null = null;
  private way: [number, number][] = []; private to = [1e9, 1e9]; private old = 0;
  constructor(scene: THREE.Object3D, w: World, readonly role: Role) { super(scene, w, role.wear); this.civil = true; this.fig.skis = false; this.resize(role.size); }
  /** Va a un sitio rodeando mesas y esquieros. */
  walk(dt: number, x: number, z: number, v: number, pass = false) {
    if ((this.old -= dt) < 0 || Math.hypot(x - this.to[0], z - this.to[1]) > 0.4) { this.way = route(this.pos.x, this.pos.z, x, z); this.to = [x, z]; this.old = 4; }
    if (this.way.length > 1) { if (this.go(dt, this.way[0][0], this.way[0][1], v, true)) this.way.shift(); return false; }
    return this.go(dt, x, z, v, pass);
  }
}
export class Locals {
  readonly list: Local[] = []; on = true;
  constructor(scene: THREE.Object3D, private w: World, mat: THREE.Material, n = ROLES.length) {
    // pala de nieve: caja ancha, mango con asa. Eje del mango en Y, pala abajo
    const b = new Builder(); b.tube([0, 0.18, 0], [0, 1.22, 0], 0.016, M.planks, 0x9a7148, 8); b.tube([-0.06, 1.24, 0], [0.06, 1.24, 0], 0.014, M.rubber, 0x1d1f22, 7); for (const s of [-1, 1]) b.tube([s * 0.06, 1.24, 0], [0, 1.15, 0], 0.010, M.metal, 0x3b4147, 6);
    for (let i = 0; i < 6; i++) { const x = (k: number) => -0.21 + k * 0.07, z = (k: number) => -0.05 * Math.cos(((k - 3) / 3) * 1.4) + 0.02; for (const o of [0, 0.006]) o ? b.quad([x(i), -0.16, z(i) + o], [x(i + 1), -0.16, z(i + 1) + o], [x(i + 1), 0.22, z(i + 1) + o], [x(i), 0.22, z(i) + o], M.metal, 0x8d9299) : b.quad([x(i + 1), -0.16, z(i + 1)], [x(i), -0.16, z(i)], [x(i), 0.22, z(i)], [x(i + 1), 0.22, z(i + 1)], M.metal, 0x8d9299); }
    const g = b.geometry();
    for (const r of ROLES.slice(0, n)) { const p = new Local(scene, w, r); if (r.tool) { p.tool = new THREE.Mesh(g, mat); p.tool.visible = false; scene.add(p.tool); } this.list.push(p); this.seat(p, (this.list.length * 3) % Math.max(1, r.round.length)); }
  }
  /** lo coloca en una parada de su ronda */
  private seat(p: Local, i: number) { const r = p.role; if (!r.round.length) { const q = this.list[r.with!]; p.place(q.pos.x + 0.7, q.pos.z + 0.4, 0); return; } p.at = i; const s = r.round[i]; p.place(s[0], s[1], s[2] ?? 0, s[3] ?? 'stand'); p.t = (s[4] ?? 0) * 0.5; }
  update(dt: number, hour: number, me: { x: number; z: number }, cam: THREE.Camera) {
    for (const p of this.list) {
      const r = p.role, work = hour >= r.hours[0] && hour < r.hours[1], d = Math.hypot(p.pos.x - me.x, p.pos.z - me.z);
      if (p.slide.lengthSq() > 1e-4) { p.pos.x += p.slide.x * dt; p.pos.z += p.slide.z * dt; this.w.push(p.pos, 0.3); p.slide.multiplyScalar(Math.exp(-3.2 * dt)); p.pos.y = this.w.height(p.pos.x, p.pos.z); }
      if (p.down > 0) { p.down -= dt; p.speed = 0; p.act = p.down > 4.2 ? 'lie' : p.down > 2 ? 'hurt' : p.down > 0.8 ? 'kneel' : 'stand'; }
      else if (p.duty && this.cones) this.warden(p, p.duty, dt);
      else if (p.on && p.clearOff(dt)) p.act = 'stand';
      else if (p.home) { if (work) { p.home = false; p.on = true; p.at = 0; } else if (p.on && p.walk(dt, r.door[0], r.door[1], r.v) && (d > 70 || !seen(p, cam))) p.on = false; else p.act = 'stand'; }
      else if (!work) { p.home = true; p.act = 'stand'; }
      else if (r.with !== undefined) { // al lado del otro, sin pisarle; se para y charla con él
        const q = this.list[r.with], s = Math.sin(q.heading), c = -Math.cos(q.heading), still = q.speed < 0.15, x = q.pos.x - c * 0.72 - s * (still ? -0.35 : 0.25), z = q.pos.z + s * 0.72 - c * (still ? -0.35 : 0.25), far = Math.hypot(x - p.pos.x, z - p.pos.z);
        p.act = 'stand'; if (far > (still ? 0.25 : 0.1) && p.t <= 0) p.walk(dt, x, z, still ? 1 : Math.min(1.7, 0.7 + far)); else { if (still && p.t <= 0) p.t = 2; p.t -= dt; if (far > 1.2) p.t = 0; p.face(dt, Math.atan2(q.pos.x - p.pos.x, -(q.pos.z - p.pos.z))); if (q.act === 'stand' && Math.sin(p.pos.x + hour * 900) > 0) p.act = 'talk'; }
      } else {
        const s = r.round[p.at], pass = s[4] === undefined; if (p.t > 0) { p.t -= dt; p.speed = 0; if (Math.abs(wrapAngle(s[2]! - p.heading)) > 0.05) p.face(dt, s[2]!); p.act = s[3]!; if (p.t <= 0) { p.at = (p.at + 1) % r.round.length; p.act = 'stand'; } }
        else { p.act = 'stand'; if (p.walk(dt, s[0], s[1], r.v, pass)) { if (pass) p.at = (p.at + 1) % r.round.length; else p.t = s[4]! * (0.75 + 0.5 * Math.abs(Math.sin(hour * 77 + p.at))); } }
      }
      if (!this.on) { p.fig.root.visible = false; if (p.tool) p.tool.visible = false; continue; }
      p.update(dt, cam, p.act === 'shovel' ? undefined : me); if (p.tool) this.carry(p);
    }
  }
  /** conos para señalizar; los pone `Game` */ cones: Cones | null = null; /** sonido al dejar un cono */ onCone = (_x: number, _z: number) => {};
  /** Encarga la señalización a quien esté más cerca y de servicio. */
  assign(d: Duty, hour: number, far = 130) { const p = this.list.filter((q) => q.on && !q.home && !q.duty && q.down <= 0 && /Mantenimiento|apoyo|telesilla|accesos/.test(q.role.name) && hour >= q.role.hours[0] && hour < q.role.hours[1]).map((q) => ({ q, d: Math.hypot(q.pos.x - d.x, q.pos.z - d.z) })).sort((a, b) => a.d - b.d)[0]; if (!p || p.d > far) return null; p.q.duty = d; p.q.civil = false; p.q.act = 'stand'; return p.q; }
  private warden(p: Local, d: Duty, dt: number) {
    const C = this.cones!, face = (x: number, z: number) => p.face(dt, Math.atan2(x - p.pos.x, -(z - p.pos.z)));
    if (d.phase === 'control') { p.act = 'stand'; if (d.t > 0 || p.walk(dt, d.post[0], d.post[1], 1.5)) { d.t += dt; face(2 * p.pos.x - d.x, 2 * p.pos.z - d.z); if (d.t % 9 > 6.4) p.act = 'point'; } return; }
    const putting = d.phase === 'pone', i = putting ? d.k : d.spots.length - 1 - d.k, s = d.spots[i]; if (!s) { if (putting) { d.phase = 'control'; d.t = 0; } else { p.duty = null; p.civil = true; p.act = 'stand'; p.t = 0; } return; }
    if (!putting && d.t <= 0 && !C.list[i].visible) { d.k++; return; } const a = Math.atan2(s[0] - d.x, -(s[1] - d.z)), x = s[0] + Math.sin(a) * 0.55, z = s[1] - Math.cos(a) * 0.55;
    if (d.t <= 0) { p.act = 'stand'; if (p.walk(dt, x, z, 1.9)) d.t = 0.01; return; }
    face(s[0], s[1]); p.act = 'kneel'; const was = d.t; d.t += dt; if (was < 1.0 && d.t >= 1.0) { if (putting) C.put(i, s[0], s[1]); else C.take(i); this.onCone(s[0], s[1]); } if (d.t > 1.5) { d.t = 0; d.k++; p.act = 'stand'; }
  }
  /** la pala va en las manos al trabajar y al hombro al andar */
  private carry(p: Local) {
    const t = p.tool!, B2 = p.fig.bones; t.visible = p.fig.root.visible && p.down <= 0 && !p.duty; if (!t.visible) return; const k = p.size;
    if (p.act === 'shovel') { A.copy(B2.handR.position).multiplyScalar(k).add(p.pos); B.copy(B2.handL.position).multiplyScalar(k).add(p.pos); const d = A.clone().sub(B).normalize(); t.quaternion.setFromUnitVectors(UP, d); Q.setFromAxisAngle(UP, -p.heading); t.quaternion.multiply(Q); t.position.copy(A).addScaledVector(d, -1.18); return; }
    const s = Math.sin(p.heading), c = -Math.cos(p.heading); A.copy(B2.handR.position).multiplyScalar(k).add(p.pos); t.quaternion.setFromAxisAngle(UP, -p.heading).multiply(Q.setFromAxisAngle(A.clone().set(1, 0, 0), -1.35)); B.set(0, 0.72, 0).applyQuaternion(t.quaternion); t.position.copy(A).sub(B); void s; void c;
  }
  bodies(me: { x: number; z: number }, out: Body[]) {
    if (this.on) for (const p of this.list) { if (!p.on || Math.hypot(p.pos.x - me.x, p.pos.z - me.z) > 90) continue; out.push({ x: p.pos.x, y: p.pos.y, z: p.pos.z, vx: Math.sin(p.heading) * p.speed + p.slide.x, vz: -Math.cos(p.heading) * p.speed + p.slide.z, r: 0.27, m: 78, who: p, shift: (x, z) => { p.pos.x += x; p.pos.z += z; p.pos.y = this.w.height(p.pos.x, p.pos.z); }, hit: (x, z) => { p.slide.x += x * 0.8; p.slide.z += z * 0.8; if (onFoot(Math.hypot(x, z)) === 'cae' && p.down <= 0) p.down = 6.5; } }); }
  }
  save() { return this.list.map((p) => ({ duty: p.duty ? (JSON.parse(JSON.stringify(p.duty)) as Duty) : undefined, x: p.pos.x, z: p.pos.z, h: p.heading, at: p.at, t: p.t, home: p.home, on: p.on })); }
  restore(a?: ReturnType<Locals['save']>) { this.list.forEach((p, i) => { const s = a?.[i]; if (!s) return; p.place(s.x, s.z, s.h); p.at = Math.min(s.at, Math.max(0, p.role.round.length - 1)); p.t = s.t; p.home = s.home; p.on = s.on; p.down = 0; p.slide.set(0, 0, 0); p.duty = s.duty ? JSON.parse(JSON.stringify(s.duty)) : null; p.civil = !p.duty; }); }
}
const F = new THREE.Vector3();
/** ¿lo está viendo la cámara? */
function seen(p: Person, cam: THREE.Camera) { cam.getWorldDirection(F); const dx = p.pos.x - cam.position.x, dz = p.pos.z - cam.position.z; return (dx * F.x + dz * F.z) / (Math.hypot(dx, dz) || 1) > 0.3; }
