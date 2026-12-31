/** Balizas de pista: ayudan a leer el trazado y la velocidad. */
import * as THREE from 'three';
import { FINISH_Z, pisteAt, TRAIL, trailAt } from './layout';
import type { HeightField } from './terrain';
import { shader, SHADOWS } from '../shaders';

export function makePoles(f: HeightField) {
  const g = new THREE.CylinderGeometry(0.022, 0.026, 2.1, 6);
  g.translate(0, 0.85, 0);
  const spots: [number, number, number][] = [];
  for (let z = -30; z > FINISH_Z - 10; z -= 42) {
    const [c, h] = pisteAt(z);
    for (const s of [-1, 1]) {
      let x = c + s * (h + 1.6);
      for (let k = 0; k < 12 && f.edgeAt(x, z) < 1.1; k++) x += s * 0.6;
      if (f.edgeAt(x, z) > 0.6 && f.edgeAt(x, z) < 6) spots.push([x, z, 1]);
    }
  }
  for (let z = TRAIL[0][0] - 30; z > TRAIL[TRAIL.length - 1][0] + 25; z -= 48) {
    const [c, h] = trailAt(z), s = Math.round(z / 48) % 2 ? 1 : -1;
    const x = c + s * (h + 1.5);
    if (f.edgeAt(x, z) > 0.4) spots.push([x, z, 0.8]);
  }
  for (const s of [-1, 1]) spots.push([pisteAt(FINISH_Z)[0] + s * 9, FINISH_Z, 1.7]);
  const mat = shader({
    vertex: `varying vec3 vW, vN, vL; void main(){ vL = position; vec4 w = instanceMatrix * vec4(position,1.0); vW = w.xyz; vN = mat3(instanceMatrix) * normal; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragment: SHADOWS + /* glsl */ `varying vec3 vW, vN, vL;
      void main(){ vec3 N = normalize(vN);
        vec3 a = vL.y > 1.42 ? vec3(0.62, 0.085, 0.02) : vec3(0.035);
        if (vL.y > 1.30 && vL.y < 1.42) a = vec3(0.7);
        float sh = treeShadow(vW, 0.003);
        vec3 c = a * (uSunCol * max(dot(N, uSunDir), 0.0) * sh + mix(uBounce, uSkyCol * 0.8, N.y * 0.5 + 0.5));
        gl_FragColor = vec4(grade(applyFog(c, vW)), 1.0); }`,
  });
  const m = new THREE.InstancedMesh(g, mat, spots.length), M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  spots.forEach(([x, z, s], i) => {
    const r = Math.sin(i * 12.9) * 0.06;
    m.setMatrixAt(i, M.compose(new THREE.Vector3(x, f.height(x, z), z), q.setFromEuler(e.set(r, i, r * 0.7)), new THREE.Vector3(s > 1 ? 1.8 : 1, s, s > 1 ? 1.8 : 1)));
  });
  m.computeBoundingSphere();
  return { mesh: m, spots };
}
