/** Gente: compañeros, accidentados y esquiadores de la estación. */
import * as THREE from 'three';
import { clamp, rng, wrapAngle } from '../core/math';
import { Figure, RESCUE, type Outfit } from '../player/figure';
import { SkierPhysics, type Controls } from '../player/physics';
import { Rig, type Act } from '../player/rig';
import type { Tracks } from '../player/snowfx';
import { pisteAt } from '../world/layout';
import type { World } from '../world/ground';

const wear = (jacket: number, second: number, pants: number, helmet: number, stripe = 0xd8d5cc, ski = 0x20242a): Outfit => ({ ...RESCUE, jacket, second, pants, helmet, stripe, ski, rescue: false, bag: false });
export const CREW: Outfit = { ...RESCUE, bag: false };
export const CLOTHES = [wear(0x1f4f7a, 0x16263a, 0x23262b, 0x22262b), wear(0xc08a1e, 0x2a2d31, 0x2b3038, 0xe4e1d8), wear(0x3d6b4f, 0x1d2a24, 0x4a4238, 0x2a2d31), wear(0x6d2f52, 0x2a2430, 0x1f2227, 0xe4e1d8), wear(0xd6d2c6, 0x5a6169, 0x1f2a3c, 0x1f2a3c), wear(0x2a2d33, 0x8c3a1e, 0x34383d, 0x8c3a1e)];

const FWD = new THREE.Vector3();
/** Decide si se dibuja y con qué detalle. */
export function show(fig: Figure, cam: THREE.Camera, far = 170) {
  const p = fig.root.position, dx = p.x - cam.position.x, dy = p.y - cam.position.y, dz = p.z - cam.position.z, d = Math.hypot(dx, dy, dz);
  cam.getWorldDirection(FWD);
  const v = d < far && (d < 3 || (dx * FWD.x + dy * FWD.y + dz * FWD.z) / d > 0.25);
  fig.root.visible = v;
  if (v) fig.setLod(d > 7.5);
  return v ? d : -1;
}

export class Person {
  readonly fig: Figure; readonly rig: Rig;
  pos = new THREE.Vector3(); heading = 0; speed = 0; act: Act = 'stand'; look = 0; tilt: THREE.Quaternion | null = null;
  on = true;
  private posed = false;
  constructor(scene: THREE.Object3D, private w: World, outfit: Outfit) { this.fig = new Figure(outfit); this.rig = new Rig(this.fig, w); this.rig.poles = false; scene.add(this.fig.root); this.fig.root.visible = false; }
  place(x: number, z: number, h: number, act: Act = 'stand') { this.pos.set(x, this.w.height(x, z), z); this.heading = h; this.act = act; this.speed = 0; this.tilt = null; this.on = true; this.posed = false; return this; }
  /** Camina hacia un punto; true al llegar. */
  go(dt: number, x: number, z: number, v = 1.5) {
    const dx = x - this.pos.x, dz = z - this.pos.z, d = Math.hypot(dx, dz);
    if (d < 0.25) { this.speed = 0; return true; }
    this.heading += wrapAngle(Math.atan2(dx, -dz) - this.heading) * Math.min(1, dt * 6);
    this.speed = v; const s = Math.min(d, v * dt);
    this.pos.x += (dx / d) * s; this.pos.z += (dz / d) * s; this.pos.y = this.w.height(this.pos.x, this.pos.z);
    return false;
  }
  update(dt: number, cam: THREE.Camera, eye?: { x: number; z: number }) {
    if (!this.on) { this.fig.root.visible = false; return; }
    this.fig.root.position.copy(this.pos);
    const d = show(this.fig, cam);
    if (d < 0 || (d > 60 && this.posed)) return;
    let look = this.look;
    if (eye && this.act !== 'lie') { const a = wrapAngle(Math.atan2(eye.x - this.pos.x, -(eye.z - this.pos.z)) - this.heading), r = Math.hypot(eye.x - this.pos.x, eye.z - this.pos.z); look = r < 7 && Math.abs(a) < 1.9 ? clamp(a, -1.0, 1.0) : 0; }
    this.look += (look - this.look) * Math.min(1, dt * 4);
    this.rig.walk(this.posed ? dt : 1, { pos: this.pos, heading: this.heading, speed: this.speed, act: this.act, look: this.look, tilt: this.tilt });
    this.posed = true;
  }
}

/** Esquiadores: bajan la pista con giros enlazados, esquivan y se reciclan lejos de la vista. */
export class Skiers {
  private list: { fig: Figure; rig: Rig; p: SkierPhysics; c: Controls; off: number; amp: number; wl: number; v: number; id: string }[] = [];
  on = true;
  constructor(scene: THREE.Object3D, w: World, share: SkierPhysics, n: number) {
    const r = rng(5);
    for (let i = 0; i < n; i++) {
      const fig = new Figure(CLOTHES[i % CLOTHES.length]), p = new SkierPhysics(w, [], share);
      scene.add(fig.root); fig.root.visible = false;
      this.list.push({ fig, rig: new Rig(fig, w), p, c: { steer: 0, brake: 0, tuck: 0, jump: false }, off: (r() - 0.5) * 16, amp: 3 + r() * 5, wl: 22 + r() * 20, v: 6.5 + r() * 5, id: 'npc' + i });
      p.reset(pisteAt(-60 - i * 90)[0], -60 - i * 90); p.vel.set(0, -1, -5);
    }
  }
  /** `block`: puntos que hay que rodear (jugador, accidente). */
  update(dt: number, me: { x: number; z: number }, cam: THREE.Camera, block: { x: number; z: number }[], tracks: Tracks) {
    for (const s of this.list) {
      if (!this.on) { s.fig.root.visible = false; continue; }
      const { p, c } = s;
      if (p.pos.z < -1215 || Math.abs(p.pos.z - me.z) > 300) {
        // reaparece por detrás (o muy por delante si no hay montaña por encima)
        const up = me.z < -110, z = up ? me.z + 85 + Math.random() * 60 : me.z - 170 - Math.random() * 110, k = pisteAt(z);
        if (z < -1150) continue;
        p.reset(k[0] + clamp(s.off, -k[1] + 4, k[1] - 4), z); p.vel.set(0, -1.5, -6); s.rig.reset(); tracks.cut(s.id + 0); tracks.cut(s.id + 1);
      }
      const look = 8 + p.speed * 0.7, tz = p.pos.z - look, k = pisteAt(tz);
      let tx = k[0] + clamp(s.off + Math.sin((tz / s.wl) * 6.28) * s.amp, -k[1] + 3, k[1] - 3);
      for (const b of block) { const ahead = p.pos.z - b.z; if (ahead > -2 && ahead < 26 && Math.abs(tx - b.x) < 5) tx = b.x + (tx >= b.x ? 5.5 : -5.5); }
      c.steer = clamp(wrapAngle(Math.atan2(tx - p.pos.x, look) - p.heading) * 2.3, -1, 1);
      c.brake = p.speed > s.v ? 0.6 : 0; c.tuck = p.speed < 4 ? 1 : 0;
      const n = Math.max(1, Math.round(dt * 60)); for (let i = 0; i < n; i++) p.step(dt / n, c);
      s.fig.root.position.set(p.pos.x, p.pos.y, p.pos.z);
      const d = show(s.fig, cam, 260);
      if (d >= 0 && d < 110) {
        s.rig.update(dt, p);
        if (d < 60 && p.mode === 'ski' && p.speed > 1) for (const i of [0, 1]) tracks.trail(s.id + i, s.rig.ski[i].pos.x, s.rig.ski[i].pos.z, p.vel.x, p.vel.z, 0.12, 0.6, 0.5);
      }
      p.landed = p.crashed = 0;
    }
  }
}
