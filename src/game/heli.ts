/** Helicóptero de rescate gobernado por la IA: despega, cruza el valle, se posa y vuelve. */
import * as THREE from 'three';
import { clamp, damp, smoothstep, wrapAngle } from '../core/math';
import { shader } from '../shaders';
import type { Spray } from '../player/snowfx';
import { helicopterGeometry } from '../world/vehicles';
import { PAD_H } from '../world/base';
import type { World } from '../world/ground';

export class Heli {
  readonly root = new THREE.Group();
  readonly pos = new THREE.Vector3(); private vel = new THREE.Vector3();
  heading = -Math.PI / 2; rpm = 0; state: 'parked' | 'spin' | 'up' | 'cruise' | 'down' | 'landed' = 'parked';
  private rotor: THREE.Mesh; private disc: THREE.Mesh; private mat: THREE.ShaderMaterial;
  private to = new THREE.Vector3(); private t = 0; private home = true; private acc = new THREE.Vector3(); private bank = 0; private nose = 0;
  constructor(private w: World, mat: THREE.Material) {
    const g = helicopterGeometry();
    this.rotor = new THREE.Mesh(g.rotor, mat); this.rotor.position.set(0, g.hub, g.hubZ);
    this.mat = shader({ transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertex: 'varying vec3 vL, vW; void main(){ vL = position; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragment: 'varying vec3 vL, vW; uniform float uA; void main(){ float r = length(vL.xz); float a = 0.5 + 0.5 * cos(atan(vL.x, vL.z) * 4.0 + uTime * 31.0); vec3 c = mix(vec3(0.05), vec3(0.55, 0.40, 0.06), step(4.55, r)); gl_FragColor = vec4(grade(applyFog(c, vW)), uA * (0.13 + 0.12 * a) * smoothstep(0.3, 0.9, r)); }' });
    this.mat.uniforms.uA = { value: 0 };
    this.disc = new THREE.Mesh(g.disc, this.mat); this.disc.position.set(0, g.hub + 0.1, g.hubZ); this.disc.renderOrder = 62;
    this.root.add(new THREE.Mesh(g.body, mat), this.rotor, this.disc);
    this.reset();
  }
  reset() { this.pos.set(PAD_H.x, this.w.height(PAD_H.x, PAD_H.z), PAD_H.z); this.vel.set(0, 0, 0); this.heading = -Math.PI / 2; this.state = 'parked'; this.rpm = 0; this.home = true; this.sync(); }
  send(x: number, z: number) { this.to.set(x, this.w.height(x, z), z); this.home = false; this.state = 'spin'; this.t = 0; }
  back() { this.to.set(PAD_H.x, this.w.height(PAD_H.x, PAD_H.z), PAD_H.z); this.home = true; this.state = 'spin'; this.t = 3; }
  get atBase() { return this.state === 'parked'; }
  private sync() {
    this.root.position.copy(this.pos); this.root.rotation.set(this.nose, -this.heading, this.bank, 'YXZ');
    this.disc.visible = this.rpm > 0.35; this.mat.uniforms.uA.value = smoothstep(0.35, 0.9, this.rpm); this.rotor.visible = this.rpm < 0.85;
  }
  update(dt: number, spray: Spray, near: { x: number; z: number }) {
    this.t += dt; this.rotor.rotation.y += dt * 38 * this.rpm;
    const fly = this.state === 'up' || this.state === 'cruise' || this.state === 'down';
    this.rpm = damp(this.rpm, this.state === 'parked' ? 0 : 1, this.state === 'parked' ? 0.35 : 0.7, dt);
    const want = this.acc.set(0, 0, 0), dx = this.to.x - this.pos.x, dz = this.to.z - this.pos.z, d = Math.hypot(dx, dz), gy = this.w.height(clamp(this.pos.x, -380, 380), clamp(this.pos.z, -1370, 92));
    if (this.state === 'spin' && this.t > 5) { this.state = 'up'; this.t = 0; }
    if (this.state === 'up') { want.y = 4.2; if (this.pos.y > gy + 24) this.state = 'cruise'; }
    if (this.state === 'cruise') {
      const v = Math.min(40, 3 + d * 0.32), ahead = this.w.height(clamp(this.pos.x + dx / d * 60, -380, 380), clamp(this.pos.z + dz / d * 60, -1370, 92));
      want.set(dx / d * v, clamp((Math.max(gy, ahead, this.to.y) + (d > 120 ? 46 : 24) - this.pos.y) * 0.5, -9, 7), dz / d * v);
      if (d < 3) this.state = 'down';
    }
    if (this.state === 'down') { const h = this.pos.y - this.to.y; want.set(dx * 0.8, -clamp(h * 0.45, 0.5, 5), dz * 0.8); if (h < 0.06) { this.pos.copy(this.to); this.vel.set(0, 0, 0); this.state = this.home ? 'parked' : 'landed'; } }
    if (fly) {
      const a = want.sub(this.vel).multiplyScalar(1 - Math.exp(-0.9 * dt)); this.vel.add(a); this.pos.addScaledVector(this.vel, dt);
      if (this.pos.y < this.to.y && this.state === 'down') this.pos.y = this.to.y;
      const v = Math.hypot(this.vel.x, this.vel.z), turn = v > 4 ? wrapAngle(Math.atan2(this.vel.x, -this.vel.z) - this.heading) : 0;
      this.heading = wrapAngle(this.heading + clamp(turn, -0.7, 0.7) * dt);
      this.nose = damp(this.nose, -clamp(v * 0.006, 0, 0.2) + (d < 160 && v > 12 ? 0.12 : 0), 1.2, dt); this.bank = damp(this.bank, -clamp(turn, -0.35, 0.35), 1.2, dt);
    } else { this.nose = damp(this.nose, 0, 5, dt); this.bank = damp(this.bank, 0, 5, dt); }
    // el rotor levanta la nieve
    const h = this.pos.y - gy, k = this.rpm * smoothstep(17, 3, h);
    if (k > 0.2 && Math.hypot(near.x - this.pos.x, near.z - this.pos.z) < 120) for (let i = 0; i < 3; i++) if (Math.random() < k * dt * 34) {
      const a = Math.random() * 6.28, r = 4 + Math.random() * 3, x = this.pos.x + Math.cos(a) * r, z = this.pos.z + Math.sin(a) * r;
      spray.puff(x, this.w.height(x, z) + 0.15, z, Math.cos(a) * 9, 0.8 + Math.random() * 1.4, Math.sin(a) * 9, 0.5 + Math.random() * 0.7, 1.0 + Math.random() * 0.9, 0.34 * k);
    }
    this.sync();
  }
}
