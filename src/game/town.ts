/**
 * La vida de los edificios: huéspedes, turistas, familias, camareros, recepcionistas, dependientes, sanitarios, mecánicos y
 * rescatistas. Cada persona tiene su horario y elige qué hacer según la hora; va andando por los caminos de verdad, ocupa un sitio
 * libre, charla con quien tiene al lado y sigue. Solo se mueven cuerpos en la zona donde está el jugador: al volver, cada uno está
 * donde le toca a esa hora.
 */
import * as THREE from 'three';
import { clamp, wrapAngle } from '../core/math';
import type { World } from '../world/ground';
import type { Place } from '../world/kit';
import type { Act } from '../player/rig';
import type { Outfit } from '../player/figure';
import { Builder, M } from '../world/build';
import { onFoot, type Body } from './crowd';
import { casual, Person, WORKER } from './people';
import type { Step, Ways } from './ways';

type Zone = 'pueblo' | 'base' | 'hospital' | 'refugio';
interface Shift { from: number; to: number; /** sitios entre los que alterna */ do: string[] }
interface Job { name: string; zone: Zone; n: number; wear: (i: number) => Outfit; plan: Shift[]; say: string[]; v?: number }
const all = (o: Partial<Outfit>) => (i: number) => casual(i, { bare: true, ...o }), A = 24;
const WAITER = { jacket: 0x23262b, second: 0xd8d5cc, pants: 0x1b1d20, style: 4, head: 2 }, DESK = { jacket: 0x3a1f26, second: 0xd8d5cc, pants: 0x1f2227, style: 4, head: 3, smooth: true }, COOK = { jacket: 0xdcdad2, second: 0xa8160e, pants: 0x2b3038, style: 4, head: 1, helmet: 0xdcdad2, stripe: 0xdcdad2 }, SHOP = { jacket: 0x1f5a66, second: 0x16263a, pants: 0x23262b, style: 3, head: 2 }, NURSE = { jacket: 0x3f8f96, second: 0xe4e1d8, pants: 0x3f8f96, style: 4, gloves: 0xb9c9cf, head: 3, smooth: true }, DOCTOR = { jacket: 0xe2e0da, second: 0x3f6f86, pants: 0x2b3038, style: 4, head: 2 }, RED = { jacket: 0xa8160e, second: 0x1f2226, pants: 0x2a2e34, style: 3 };
/** Horarios: cada tramo dice entre qué sitios se reparte; `casa` es marcharse y no estar. */
export const JOBS: Job[] = [
  // ---- pueblo
  { name: 'Recepcionista', zone: 'pueblo', n: 2, wear: all(DESK), plan: [{ from: 7, to: 23, do: ['recepcion'] }], say: ['El desayuno es de siete y media a once.', 'Las habitaciones con vistas a la pista son las de arriba.', 'Hoy tenemos el hotel casi lleno.'] },
  { name: 'Recepción de noche', zone: 'pueblo', n: 1, wear: all({ ...DESK, head: 2, smooth: false }), plan: [{ from: 22.5, to: 31.2, do: ['recepcion'] }], say: ['De noche solo se oye la pisapistas.'] },
  { name: 'Camarera', zone: 'pueblo', n: 2, wear: all({ ...WAITER, head: 3, smooth: true }), plan: [{ from: 7.3, to: 16.5, do: ['camarero', 'camarero', 'cocina'] }], say: ['¿Mesa dentro o en la terraza?', 'El chocolate lo hacemos aquí mismo.'] },
  { name: 'Camarero', zone: 'pueblo', n: 2, wear: all(WAITER), plan: [{ from: 12, to: 23.6, do: ['camarero', 'camarero', 'cocina'] }], say: ['Hoy hay sopa de ajo y estofado.', 'La cocina cierra a las once.'] },
  { name: 'Cocinero', zone: 'pueblo', n: 2, wear: all(COOK), plan: [{ from: 8, to: 23, do: ['cocina'] }], say: ['Cuidado, que quema.', 'Cuarenta cubiertos a mediodía. Cuarenta.'] },
  { name: 'Dependienta', zone: 'pueblo', n: 2, wear: all({ ...SHOP, head: 3, smooth: true }), plan: [{ from: 8.5, to: 20, do: ['dependiente', 'dependiente', 'tienda'] }], say: ['Si dudas de talla, pruébate las dos.', 'Los guantes buenos son los que no se mojan.'] },
  { name: 'Técnico del taller', zone: 'pueblo', n: 1, wear: all({ ...WORKER, head: 1, helmet: 0x23262b }), plan: [{ from: 8, to: 20, do: ['taller'] }], say: ['Canto afilado y cera fría: con esto vuelas.'] },
  { name: 'Taquillera', zone: 'pueblo', n: 2, wear: all({ ...SHOP, jacket: 0x1f3550, head: 3, smooth: true }), plan: [{ from: 8, to: 17.5, do: ['taquilla'] }], say: ['El forfait de tarde sale a cuenta desde la una.', 'Mirad el cartel: ahí veis qué pistas hay abiertas.'] },
  { name: 'Huésped', zone: 'pueblo', n: 12, wear: (i) => casual(i * 5 + 3), plan: [{ from: 7.4, to: 10.4, do: ['comer', 'comer', 'descanso', 'cola', 'corrillo'] }, { from: 10.4, to: 16.5, do: ['tienda', 'cafe', 'plano', 'banco', 'casa', 'corrillo'] }, { from: 16.5, to: 20.5, do: ['cafe', 'terraza', 'tienda', 'corrillo', 'descanso', 'banco'] }, { from: 20.5, to: 23.7, do: ['comer', 'descanso', 'cafe', 'descanso'] }], say: ['Mañana probamos la roja.', 'Me duelen músculos que no sabía que tenía.', 'Esta nieve es una maravilla.', '¿Sois vosotros los del helicóptero? Qué trabajo.'] },
  { name: 'Turista', zone: 'pueblo', n: 12, wear: (i) => casual(i * 3 + 1), plan: [{ from: 9, to: 12.5, do: ['plano', 'cola', 'corrillo', 'tienda', 'bus', 'banco', 'cafe'] }, { from: 12.5, to: 15.5, do: ['comer', 'terraza', 'cafe', 'banco', 'comer'] }, { from: 15.5, to: 21, do: ['corrillo', 'cafe', 'terraza', 'tienda', 'probar', 'banco', 'bus'] }], say: ['Estamos buscando la telecabina.', 'Con este frío, lo mejor es la cafetería.', 'Hemos venido a pasar el día.', '¿Sabes si mañana nieva?'] },
  { name: 'Esquiadora', zone: 'pueblo', n: 7, wear: (i) => casual(i * 9 + 4, { head: 1, style: 0 }), plan: [{ from: 8.4, to: 9.8, do: ['cola', 'tienda', 'plano', 'corrillo'] }, { from: 9.8, to: 15, do: ['casa', 'casa', 'terraza', 'comer'] }, { from: 15, to: 20.5, do: ['terraza', 'corrillo', 'cafe', 'corrillo'] }], say: ['La última bajada ha sido la mejor.', 'Arriba sopla, pero la pista está perfecta.'] },
  { name: 'Padre de familia', zone: 'pueblo', n: 3, wear: (i) => casual(i * 7 + 6, { head: 1 }), plan: [{ from: 9, to: 20, do: ['cola', 'plano', 'corrillo', 'cafe', 'banco', 'comer', 'tienda'] }], say: ['Los niños están con la escuela hasta la una.'] },
  // ---- base
  { name: 'Recepción de la base', zone: 'base', n: 1, wear: all({ ...RED, head: 3, smooth: true }), plan: [{ from: 7, to: 20, do: ['recepcion'] }], say: ['Firma el parte cuando puedas, Alfa.', 'Tienes el uniforme limpio en la primera planta.'] },
  { name: 'Operadora de Central', zone: 'base', n: 2, wear: all({ ...RED, style: 4, head: 3, smooth: true }), plan: [{ from: 6.5, to: 20, do: ['central', 'central', 'radio', 'radio', 'comedor'] }], say: ['Desde aquí vemos todas las pistas.', 'Tranquilo, si entra un aviso te enteras el primero.'] },
  { name: 'Operador de noche', zone: 'base', n: 1, wear: all({ ...RED, style: 4, head: 2 }), plan: [{ from: 19.5, to: 31, do: ['radio', 'radio', 'central', 'guardia'] }], say: ['Noche tranquila, de momento.'] },
  { name: 'Rescatista', zone: 'base', n: 5, wear: (i) => casual(i * 4 + 1, { ...RED, head: 1 + (i % 3), smooth: i % 3 === 2, style: i % 2 ? 3 : 0, helmet: 0x23262b }), plan: [{ from: 6.6, to: 8.6, do: ['comedor', 'vestuario', 'reunion', 'reunion'] }, { from: 8.6, to: 13, do: ['almacen', 'reunion', 'vestuario', 'central', 'almacen'] }, { from: 13, to: 15, do: ['comedor', 'comedor', 'tele'] }, { from: 15, to: 20, do: ['almacen', 'reunion', 'vestuario', 'tele'] }, { from: 20, to: 22.6, do: ['comedor', 'tele', 'tele'] }, { from: 22.6, to: 30.6, do: ['dormir'] }], say: ['Revisa el arnés antes de salir. Siempre.', 'Hoy me toca guardia hasta las ocho.', 'Si necesitas manos, avisa por radio.'] },
  { name: 'Mecánico', zone: 'base', n: 2, wear: all({ ...WORKER, head: 1, helmet: 0x1b1d20 }), plan: [{ from: 7, to: 18.5, do: ['mecanico', 'mecanico', 'almacen'] }, { from: 18.5, to: 20.5, do: ['comedor'] }], say: ['La ambulancia tiene la correa nueva.', 'Estas orugas sufren más que tú.'] },
  { name: 'Enfermera', zone: 'base', n: 1, wear: all(NURSE), plan: [{ from: 7.5, to: 21, do: ['sanitario', 'camillero', 'sanitario', 'comedor'] }], say: ['Aquí estabilizamos; lo serio baja al hospital.'] },
  // ---- restaurante de montaña: abre con los remontes
  { name: 'Camarera de La Collada', zone: 'refugio', n: 2, wear: all({ ...WAITER, head: 3, smooth: true }), plan: [{ from: 8.8, to: 17.3, do: ['camarero', 'camarero', 'cocina'] }], say: ['El cocido sale a la una. Hay que reservar.', 'Desde la terraza se ve La Solana entera.'] },
  { name: 'Cocinero de La Collada', zone: 'refugio', n: 1, wear: all(COOK), plan: [{ from: 8.5, to: 17, do: ['cocina'] }], say: ['Todo lo que ves ha subido en moto de nieve.'] },
  { name: 'Cliente', zone: 'refugio', n: 10, wear: (i) => casual(i * 7 + 2, { head: i % 3 ? 1 : 2, style: 0 }), plan: [{ from: 9.6, to: 12, do: ['comer', 'terraza', 'corrillo'] }, { from: 12, to: 15.6, do: ['comer', 'comer', 'terraza', 'terraza', 'corrillo'] }, { from: 15.6, to: 16.9, do: ['terraza', 'corrillo'] }], say: ['Una sopa y otra vez a la pista.', '¿Bajamos por La Loma o por La Solana?', 'Con esta vista, me quedo aquí.', 'El último telesilla es a las cuatro y media.'] },
  // ---- hospital
  { name: 'Recepción del hospital', zone: 'hospital', n: 1, wear: all(DESK), plan: [{ from: 0, to: A, do: ['recepcion'] }], say: ['Si vienes con un paciente, entra por urgencias.'] },
  { name: 'Enfermera', zone: 'hospital', n: 3, wear: all(NURSE), plan: [{ from: 0, to: A, do: ['sanitario', 'sanitario', 'camillero', 'recepcion'] }], say: ['Box uno libre.', 'Hoy llevamos tres muñecas y una rodilla.'] },
  { name: 'Médico', zone: 'hospital', n: 2, wear: all(DOCTOR), plan: [{ from: 0, to: A, do: ['sanitario'] }], say: ['Buen trabajo con la férula. Se nota.'] },
  { name: 'Paciente', zone: 'hospital', n: 2, wear: (i) => casual(i * 5 + 7), plan: [{ from: 0, to: A, do: ['paciente'] }], say: ['Ya casi no me duele.'] },
  { name: 'Acompañante', zone: 'hospital', n: 3, wear: (i) => casual(i * 6 + 2), plan: [{ from: 8, to: 22, do: ['espera'] }], say: ['Nos han dicho que es solo un esguince.'] },
];
const SEAT = new Set<Act>(['mesa', 'teclea', 'come', 'banco']), seatOf: Record<string, Act> = { central: 'teclea', radio: 'teclea', guardia: 'teclea', sanitario: 'teclea', comedor: 'come', comer: 'come', cafe: 'come', terraza: 'come', reunion: 'mesa' };
/** postura real de cada sitio */
function pose(p: Place, t: number, seed: number): Act { if (p.act === 'silla') return seatOf[p.kind] ?? 'mesa'; if (p.act === 'sit') return 'banco'; if (p.act === 'work') return p.kind === 'mecanico' && Math.floor(t / 19 + seed) % 3 === 0 ? 'work' : 'tarea'; if (p.act === 'stand') return (['brazos', 'movil', 'bolsillos', 'stand'] as Act[])[Math.floor(t / 13 + seed * 3) % 4]; return p.act; }
/** entradas por las que se va y viene cada zona */
export class Citizen extends Person {
  spot = -1; path: Step[] = []; t = 0; sit = 0; gone = false; age = 0; away = 0; slide = new THREE.Vector3(); down = 0; readonly prop: THREE.Mesh; drop = 0; mate: Citizen | null = null; /** frase que está diciendo */ said = 0;
  constructor(scene: THREE.Object3D, w: World, readonly job: Job, readonly id: number, mat: THREE.Material, geo: THREE.BufferGeometry) { super(scene, w, job.wear(id)); this.civil = true; this.fig.skis = false; this.skis = false; this.resize(0.93 + ((id * 37) % 13) / 100); this.prop = new THREE.Mesh(geo, mat); this.prop.visible = false; this.fig.bones.handR.add(this.prop); }
  shift(h: number) { for (const s of this.job.plan) { if (h >= s.from && h < s.to) return s; if (h + 24 >= s.from && h + 24 < s.to) return s; } return null; }
}
const F = new THREE.Vector3(), CENTER: Record<Zone, { x: number; z: number; r: number; top?: number }> = { pueblo: { x: 117, z: -1262, r: 190 }, base: { x: -22, z: 74, r: 120 }, hospital: { x: 322, z: -1349, r: 130 }, refugio: { x: 304, z: -318, r: 120 } };

export class Town {
  readonly list: Citizen[] = []; on = true; zone: Zone | null = null; private taken = new Map<number, Citizen>(); private of: Record<Zone, number[]> = { pueblo: [], base: [], hospital: [], refugio: [] }; private doors: Record<Zone, number[]> = { pueblo: [], base: [], hospital: [], refugio: [] }; private clock = 0;
  /** quién habla ahora y qué dice, para los rótulos y el murmullo */ talk: { who: Citizen; text: string } | null = null;
  constructor(scene: THREE.Object3D, private w: World, readonly ways: Ways, mat: THREE.Material, share = 1) {
    const zone = (x: number, z: number): Zone => (z > -600 && x > 200 ? 'refugio' : z > -600 ? 'base' : x > 230 ? 'hospital' : 'pueblo'); ways.places.forEach((p, i) => this.of[zone(p.x, p.z)].push(i)); ways.nodes.forEach((n, i) => { if (n.tag === 'aparcamiento' || n.tag === 'senda fin' || (n.tag === 'puerta' && !['pueblo', 'refugio'].includes(zone(n.x, n.z))) || (n.tag === 'plaza' && n.x < 80)) this.doors[zone(n.x, n.z)].push(i); });
    const mug = new Builder(); mug.tube([0, -0.05, -0.075], [0, 0.05, -0.075], 0.036, M.gloss, 0xd6d4cc, 12, 0.041); const phone = new Builder(); phone.rbox(-0.036, -0.075, -0.082, 0.036, 0.075, -0.072, 0.004, M.gloss, 0x15181b); phone.box(-0.031, -0.066, -0.0715, 0.031, 0.066, -0.071, M.light, 0x9fb6c9); const g = [mug.geometry(), phone.geometry()]; this.things = g;
    let id = 0; for (const j of JOBS) { const n = j.zone === 'pueblo' && j.n > 3 ? Math.max(2, Math.round(j.n * share)) : j.n; for (let i = 0; i < n; i++) { const c = new Citizen(scene, w, j, id++, mat, g[0]); c.on = false; this.list.push(c); } }
  }
  private things: THREE.BufferGeometry[];
  private free(c: Citizen, s: Shift) { const pool = this.of[c.job.zone].filter((i) => !this.taken.has(i) && s.do.includes(this.ways.places[i].kind)); if (!pool.length) return -1; /* se sientan cerca de alguien la mitad de las veces */ const kind = s.do[Math.floor(Math.random() * s.do.length)], of = pool.filter((i) => this.ways.places[i].kind === kind), q = of.length ? of : kind === 'casa' ? [] : pool; if (!q.length) return -1; const near = q.filter((i) => this.partner(i)); return near.length && Math.random() < 0.8 ? near[Math.floor(Math.random() * near.length)] : q[Math.floor(Math.random() * q.length)]; }
  /** quien ocupa un sitio a distancia de charla */
  private partner(i: number) { const p = this.ways.places[i]; for (const [j, c] of this.taken) { if (j === i) continue; const q = this.ways.places[j]; if (Math.abs(q.y - p.y) < 0.5 && Math.hypot(q.x - p.x, q.z - p.z) < 1.9) return c; } return null; }
  private claim(c: Citizen, i: number) { if (c.spot >= 0) this.taken.delete(c.spot); c.spot = i; if (i >= 0) this.taken.set(i, c); }
  private at(p: Place): Step { if (p.act === 'lie' && p.via) return { x: p.via[0], y: p.y - 0.5, z: p.via[1] }; return { x: p.x, y: p.kind === 'dormir' || p.act === 'lie' ? p.y - 0.5 : p.y, z: p.z }; }
  /** coloca a cada uno donde le toca, como si llevara ahí un rato */
  private settle(z: Zone, h: number) {
    this.taken.clear(); for (const c of this.list) { c.spot = -1; c.path = []; c.prop.visible = false; c.gone = true; c.on = false; c.mate = null; } const L = this.list.filter((c) => c.job.zone === z);
    for (const c of L) { const s = c.shift(h), i = s ? this.free(c, s) : -1; if (i < 0) { c.away = 20 + Math.random() * 90; continue; } this.claim(c, i); c.gone = false; c.on = true; this.fix(c, this.ways.places[i]); c.t = 6 + Math.random() * 50; }
  }
  private fix(c: Citizen, p: Place) { c.place(p.x, p.z, p.h, pose(p, c.t, c.id), p.y + 0.3); c.sit = SEAT.has(c.act) ? 1 : 0; if (c.act === 'lie') c.pos.y = p.y; c.civil = false; }
  update(dt: number, h: number, me: { x: number; y?: number; z: number }, cam: THREE.Camera) {
    const zone = this.on ? ((Object.keys(CENTER) as Zone[]).find((z) => Math.hypot(me.x - CENTER[z].x, me.z - CENTER[z].z) < CENTER[z].r + (this.zone === z ? 30 : 0)) ?? null) : null;
    if (zone !== this.zone) { this.zone = zone; for (const c of this.list) { c.on = false; c.fig.root.visible = false; } this.talk = null; if (zone) this.settle(zone, h); } if (!zone) return;
    this.clock += dt; const W = this.ways;
    for (const c of this.list) {
      if (c.job.zone !== zone) continue; const s = c.shift(h); c.age += dt;
      if (c.gone) { if (s && (c.away -= dt) < 0) { const i = this.free(c, s); c.away = 15 + Math.random() * 40; if (i >= 0) this.enter(c, i, cam); } continue; }
      if (c.slide.lengthSq() > 1e-4) { c.pos.x += c.slide.x * dt; c.pos.z += c.slide.z * dt; this.w.push(c.pos, 0.28); c.slide.multiplyScalar(Math.exp(-3.2 * dt)); c.pos.y = this.w.height(c.pos.x, c.pos.z, c.pos.y); }
      if (c.down > 0) { c.down -= dt; c.speed = 0; c.act = c.down > 4.2 ? 'lie' : c.down > 2 ? 'hurt' : c.down > 0.8 ? 'kneel' : 'stand'; c.sit = 0; if (c.down <= 0 && c.spot >= 0) { c.path = W.path(c.pos, this.at(W.places[c.spot]), W.places[c.spot].via); c.t = 0; } }
      else if (c.path.length) this.walk(c, dt, me);
      else if (c.spot >= 0) {
        const p = W.places[c.spot], act = pose(p, this.clock, c.id), seat = SEAT.has(act), over = !s || !s.do.includes(p.kind);
        if ((c.t -= dt) > 0 && !over) {
          if (seat) { const a = wrapAngle(p.h - c.heading); if (Math.abs(a) > 0.08 && c.sit < 0.05) { c.act = 'stand'; c.face(dt, p.h); } else { c.heading += a * Math.min(1, dt * 5); c.speed = 0; c.sit = Math.min(1, c.sit + dt / 1.1); c.act = act; } }
          else if (act === 'lie') { /* se sienta en el borde y se tumba */ c.speed = 0; const d = Math.hypot(p.x - c.pos.x, p.z - c.pos.z); if (d > 0.03) { const k = Math.min(1, 1.1 * dt / d); c.pos.x += (p.x - c.pos.x) * k; c.pos.z += (p.z - c.pos.z) * k; c.pos.y += (p.y - c.pos.y) * Math.min(1, k * 1.6); c.act = d > 0.5 ? 'stand' : 'lie'; c.heading += wrapAngle(p.h - c.heading) * Math.min(1, dt * 3); } else { c.act = 'lie'; c.heading = p.h; c.pos.set(p.x, p.y, p.z); } }
          else { c.sit = Math.max(0, c.sit - dt / 0.9); c.settle(dt, p.x, p.z); if (Math.abs(wrapAngle(p.h - c.heading)) > 0.05) c.face(dt, p.h); else c.speed = 0; c.act = act; }
          this.chat(c, dt, seat);
        } else this.next(c, s, seat, dt);
      } else this.next(c, s, false, dt);
      if (c.gone) continue; if (c.sit > 0) { const k = c.sit * c.sit * (3 - 2 * c.sit); c.pos.y = this.w.height(c.pos.x, c.pos.z, c.pos.y + 0.3) - 0.235 * k - 0.05 * (1 - c.size) * k; }
      if (zone === 'base' && Math.abs(c.pos.y - cam.position.y + 1.4) > 2.7) { c.fig.root.visible = c.prop.visible = false; continue; } /* otra planta */ const near = Math.abs(c.pos.y - (me.y ?? c.pos.y)) < 2, face = near && !c.mate && c.act !== 'teclea' && c.act !== 'movil' && c.act !== 'lie' ? me : undefined; c.update(dt, cam, face);
      const want = c.act === 'movil' ? 1 : c.act === 'come' ? 0 : -1, P = c.prop; P.visible = want >= 0 && c.fig.root.visible && (c.act !== 'come' || sipping(c)); if (P.visible && P.geometry !== this.things[want]) P.geometry = this.things[want];
    }
  }
  private walk(c: Citizen, dt: number, me: { x: number; z: number }) {
    c.act = 'stand'; c.mate = null; c.look *= Math.exp(-3 * dt); if (c.sit > 0) { c.speed = 0; c.sit = Math.max(0, c.sit - dt / 0.9); return; } const q = c.path[0], last = c.path.length === 1, v = (c.job.v ?? 1.15) + ((c.id * 7) % 5) * 0.05; let x = q.x, z = q.z;
    // se ceden el paso por la derecha
    const dx = Math.sin(c.heading), dz = -Math.cos(c.heading); let slow = 1; for (const o of [...this.list, { pos: me, on: true, gone: false, job: c.job } as unknown as Citizen]) { if (o === c || !o.on || o.gone || o.job.zone !== c.job.zone) continue; const ax = o.pos.x - c.pos.x, az = o.pos.z - c.pos.z, f = ax * dx + az * dz, l = -ax * dz + az * dx; if (f > 0.1 && f < 1.5 && Math.abs(l) < 0.55 && Math.abs((o.pos.y ?? c.pos.y) - c.pos.y) < 1) { if (!last || Math.hypot(x - c.pos.x, z - c.pos.z) > 1.6) { x = c.pos.x + dx * 1.2 - dz * (l > 0 ? -0.5 : 0.7); z = c.pos.z + dz * 1.2 + dx * (l > 0 ? -0.5 : 0.7); } slow = Math.min(slow, f < 0.55 ? 0.25 : 0.7); } }
    const was = c.pos.x + c.pos.z; c.civil = false; if (x === q.x && z === q.z ? c.go(dt, x, z, v * slow, !last) : (c.go(dt, x, z, v * slow, true), this.w.push(c.pos, 0.26), false)) { c.path.shift(); c.drop = 0; if (last) { if (c.spot < 0) { this.leave(c); return; } c.t = ['central', 'radio', 'recepcion', 'cocina', 'dormir', 'taquilla', 'taller', 'sanitario', 'paciente', 'dependiente'].includes(this.ways.places[c.spot].kind) ? 60 + Math.random() * 140 : 22 + Math.random() * 55; } }
    if (!last && c.drop < 1) this.w.push(c.pos, 0.12);
    // atascado: busca otro camino, sin saltos
    if (Math.abs(c.pos.x + c.pos.z - was) < 0.1 * dt) { if ((c.drop += dt) > 5) { c.drop = 0; const to = c.spot >= 0 ? this.at(this.ways.places[c.spot]) : this.ways.nodes[this.exit(c)]; c.path = this.ways.path(c.pos, to, c.spot >= 0 ? this.ways.places[c.spot].via : undefined); if (!c.path.length) c.spot >= 0 && this.claim(c, -1); } } else c.drop = Math.max(0, c.drop - dt);
  }
  private next(c: Citizen, s: Shift | null, seat: boolean, dt: number) {
    void seat; const bed = c.spot >= 0 && this.ways.places[c.spot].act === 'lie' ? this.ways.places[c.spot] : null; if (bed?.via) { const d = Math.hypot(bed.via[0] - c.pos.x, bed.via[1] - c.pos.z); if (d > 0.05) { const k = Math.min(1, 1.0 * dt / d); c.pos.x += (bed.via[0] - c.pos.x) * k; c.pos.z += (bed.via[1] - c.pos.z) * k; c.pos.y += (bed.y - 0.5 - c.pos.y) * Math.min(1, k * 1.8); c.act = d > 0.8 ? 'lie' : 'stand'; c.speed = 0; return; } c.pos.y = this.w.height(c.pos.x, c.pos.z, bed.y); c.act = 'stand'; } c.mate = null; const i = s ? this.free(c, s) : -1, from: Step = c.spot >= 0 && this.ways.places[c.spot].via ? { x: this.ways.places[c.spot].via![0], z: this.ways.places[c.spot].via![1], y: this.at(this.ways.places[c.spot]).y } : { x: c.pos.x, z: c.pos.z, y: this.w.height(c.pos.x, c.pos.z, c.pos.y + 0.4) };
    if (i < 0) { if (s && !s.do.includes('casa') && c.spot >= 0) { c.t = 20; return; } const e = this.exit(c); c.path = [from, ...this.ways.path(from, this.ways.nodes[e])]; this.claim(c, -1); if (c.path.length < 2) { c.t = 15; } return; }
    const p = this.ways.places[i], way = this.ways.path(from, this.at(p), p.via); if (!way.length) { c.t = 8; return; } this.claim(c, i); c.path = [from, ...way]; void dt;
  }
  private exit(c: Citizen) { const D = this.doors[c.job.zone]; let b = D[0], bd = 1e9; for (const i of D) { const n = this.ways.nodes[i], d = Math.hypot(n.x - c.pos.x, n.z - c.pos.z) + ((c.id * 13 + i * 7) % 40); if (d < bd) { bd = d; b = i; } } return b; }
  /** se marcha: solo desaparece cuando nadie mira; si no, espera fuera */
  private leave(c: Citizen) { const d = c.fig.root.position.distanceTo(this.eye); if (d < 45 && c.fig.root.visible) { c.path = []; c.spot = -1; c.act = 'stand'; c.path = [{ x: c.pos.x, y: c.pos.y, z: c.pos.z }]; c.face(1 / 60, c.heading); return; } c.gone = true; c.on = false; c.away = 40 + Math.random() * 160; c.fig.root.visible = false; }
  private eye = new THREE.Vector3();
  private enter(c: Citizen, i: number, cam: THREE.Camera) { // llega andando desde una puerta que no se esté viendo
    const D = this.doors[c.job.zone].filter((k) => { const n = this.ways.nodes[k]; cam.getWorldDirection(F); const dx = n.x - cam.position.x, dz = n.z - cam.position.z, d = Math.hypot(dx, dz); return d > 60 || (d > 9 && (dx * F.x + dz * F.z) / d < 0.3) || Math.abs(n.y - cam.position.y) > 4; }); if (!D.length) return; const n = this.ways.nodes[D[Math.floor(Math.random() * D.length)]], p = this.ways.places[i], way = this.ways.path(n, this.at(p), p.via); if (!way.length) return; c.place(n.x, n.z, Math.atan2(way[0].x - n.x, -(way[0].z - n.z)), 'stand', n.y + 0.3); c.sit = 0; c.gone = false; c.on = true; this.claim(c, i); c.path = way;
  }
  /** dos que están juntos se miran, hablan por turnos y asienten */
  private chat(c: Citizen, dt: number, seat: boolean) {
    const o = this.partner(c.spot); if (!o || o.path.length || o.act === 'lie' || c.act === 'lie') { c.mate = null; c.look *= Math.exp(-2 * dt); return; }
    const first = c.id < o.id ? c : o, turn = Math.floor((this.clock + first.id * 5) / 6.5), mine = (turn % 2 === 0) === (c === first), busy = turn % 7 > 4; c.mate = busy ? null : o; const a = wrapAngle(Math.atan2(o.pos.x - c.pos.x, -(o.pos.z - c.pos.z)) - c.heading); if (busy) { c.look *= Math.exp(-2 * dt); return; } if (Math.abs(a) < 2.2) c.look += (clamp(a, -1.05, 1.05) * (Math.sin(this.clock * 0.7 + c.id) > -0.75 ? 1 : 0.2) - c.look) * Math.min(1, dt * 3);
    if (mine) { if (!seat) c.act = c.act === 'tarea' ? 'tarea' : 'talk'; else if (c.act === 'come' || c.act === 'banco') c.act = c.act === 'banco' ? 'banco' : 'mesa'; if (c.said !== turn) { c.said = turn; this.talk = { who: c, text: c.job.say[turn % c.job.say.length] }; } }
  }
  /** voces cercanas: cuántos hablan y a qué distancia media */
  /** quién trabaja en una zona a esa hora, con su turno */
  staff(zone: Zone, hour: number) { return JOBS.filter((j) => j.zone === zone).flatMap((j) => { const q = j.plan.filter((s) => (hour >= s.from && hour < s.to) || (hour + A >= s.from && hour + A < s.to)); return q.length ? [{ name: j.n > 1 ? `${j.name} (${j.n})` : j.name, from: Math.min(...j.plan.map((s) => s.from)), to: Math.max(...j.plan.map((s) => s.to)) }] : []; }); }
  murmur(me: THREE.Vector3) { this.eye.copy(me); let s = 0; if (this.zone) for (const c of this.list) if (!c.gone && c.mate) s += 1 / (1 + c.pos.distanceToSquared(me) / 12); return clamp(s / 3, 0, 1); }
  bodies(me: { x: number; y: number; z: number }, out: Body[]) { if (this.zone) for (const p of this.list) { if (!p.on || p.gone || p.sit > 0.3 || p.act === 'lie' || Math.hypot(p.pos.x - me.x, p.pos.z - me.z) > 40 || Math.abs(p.pos.y - me.y) > 1.5) continue; out.push(BODY(p, this.w)); } }
}
const sipping = (c: Citizen) => { void c; return true; };
const BODY = (p: Citizen, w: World): Body => ({ x: p.pos.x, y: p.pos.y, z: p.pos.z, vx: Math.sin(p.heading) * p.speed + p.slide.x, vz: -Math.cos(p.heading) * p.speed + p.slide.z, r: 0.25, m: 76, who: p, shift: (x, z) => { p.pos.x += x; p.pos.z += z; p.pos.y = w.height(p.pos.x, p.pos.z, p.pos.y); }, hit: (x, z) => { p.slide.x += x * 0.8; p.slide.z += z * 0.8; if (onFoot(Math.hypot(x, z)) === 'cae' && p.down <= 0) p.down = 6.5; } });
