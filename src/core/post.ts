/** Pasada final en equipos con margen: oclusión de contacto a media resolución, rayos de sol a un cuarto, y viñeta muy leve. */
import * as THREE from 'three';
import { G, SUN_DIR } from '../shaders';

const VERT = 'varying vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const LINZ = /* glsl */ `
precision highp float; varying vec2 vUv; uniform sampler2D uDepth; uniform vec2 uNF; uniform vec2 uTan;
float lin(vec2 u){ float z = texture2D(uDepth, u).r * 2.0 - 1.0; return 2.0 * uNF.x * uNF.y / (uNF.y + uNF.x - z * (uNF.y - uNF.x)); }
`;

export class Post {
  private rt: THREE.WebGLRenderTarget; private ao: THREE.WebGLRenderTarget;
  private quad: THREE.Mesh; private scene = new THREE.Scene(); private cam = new THREE.Camera();
  private mAo: THREE.ShaderMaterial; private mOut: THREE.ShaderMaterial;
  private size = new THREE.Vector2(); private fx: THREE.WebGLRenderTarget[]; private mFx: THREE.ShaderMaterial[]; private sun = new THREE.Vector3(); private dir = new THREE.Vector3();
  /** rayos de sol; se apagan para comparar */ glow = true;
  constructor(private r: THREE.WebGLRenderer) {
    this.rt = new THREE.WebGLRenderTarget(4, 4, { samples: 4, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.rt.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
    this.ao = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false });
    const u = { uDepth: { value: this.rt.depthTexture }, uNF: { value: new THREE.Vector2() }, uTan: { value: new THREE.Vector2() } };
    const base = { vertexShader: VERT, depthTest: false, depthWrite: false };
    this.mAo = new THREE.ShaderMaterial({ ...base, uniforms: { ...u }, fragmentShader: LINZ + /* glsl */ `
      vec3 at(vec2 u){ float z = lin(u); return vec3((u * 2.0 - 1.0) * uTan * z, -z); }
      void main(){
        // al centro exacto del texel: a media resolución se cae justo entre dos
        vec2 sz = vec2(textureSize(uDepth, 0)), px = 1.0 / sz, vv = (floor(vUv * sz - 0.25) + 0.5) * px;
        vec3 p = at(vv); float z = -p.z;
        if (z > 220.0) { gl_FragColor = vec4(1.0); return; }
        // normal con el vecino más próximo en profundidad: no ensucia los contornos
        vec3 r = at(vv + vec2(px.x, 0.0)) - p, l = p - at(vv - vec2(px.x, 0.0)), t = at(vv + vec2(0.0, px.y)) - p, b = p - at(vv - vec2(0.0, px.y));
        vec3 N = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(t.z) < abs(b.z) ? t : b));
        float R = 0.42 + z * 0.018, occ = 0.0;
        vec2 rad = R / (uTan * z) * 0.5;
        float a = 6.2832 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
        for (int i = 0; i < 10; i++) {
          float k = (float(i) + 0.5) / 10.0; a += 2.39996;
          vec3 d = at(vv + vec2(cos(a), sin(a)) * rad * k) - p; float q = length(d);
          occ += max(0.0, dot(d, N) / max(q, 1e-3) - 0.12) * smoothstep(R * 1.7, R * 0.4, q);
        }
        gl_FragColor = vec4(vec3(clamp(1.0 - occ / 10.0 * 2.1, 0.0, 1.0)), 1.0);
      }` });
    this.fx = [0, 1].map(() => new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }));
    const uSun = { value: this.sun }, uAsp = { value: 1 };
    this.mFx = [
      // el cielo que rodea al sol
      new THREE.ShaderMaterial({ ...base, uniforms: { ...u, uSun, uAsp }, blending: THREE.NoBlending, fragmentShader: LINZ + /* glsl */ `
        uniform vec3 uSun; uniform float uAsp;
        void main(){
          vec2 d = (vUv - uSun.xy) * vec2(uAsp, 1.0); float sky = smoothstep(900.0, 1500.0, lin(vUv)) * exp(-dot(d, d) * 5.0);
          gl_FragColor = vec4(sky);
        }` }),
      // los rayos se arrastran desde el sol, en dos vueltas
      ...[0, 1].map((v) => new THREE.ShaderMaterial({ ...base, uniforms: { uT: { value: this.fx[v].texture as THREE.Texture }, uSun }, blending: THREE.NoBlending, fragmentShader: /* glsl */ `
        precision highp float; varying vec2 vUv; uniform sampler2D uT; uniform vec3 uSun;
        void main(){
          float s = 0.0, n = 0.0;
          float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); vec2 q = (uSun.xy - vUv) * ${v ? '0.10' : '0.62'};
            for (int i = 0; i < 14; i++) { float t = (float(i) + j) / 14.0, k = 1.0 - t * 0.5; vec2 p = vUv + q * t; s += texture2D(uT, clamp(p, 0.001, 0.999)).a * k; n += k; }
          gl_FragColor = vec4(s / n);
        }` })),
    ];
    this.mOut = new THREE.ShaderMaterial({ ...base, uniforms: { ...u, uC: { value: this.rt.texture }, uA: { value: this.ao.texture }, uG: { value: this.fx[0].texture }, uSun, uGlow: { value: 1 }, uTint: { value: new THREE.Vector3(1, 1, 1) } }, fragmentShader: LINZ + /* glsl */ `
      uniform sampler2D uC, uA, uG; uniform vec3 uSun, uTint; uniform float uGlow;
      void main(){
        vec3 c = texture2D(uC, vUv).rgb; float z = lin(vUv), s = 0.0, w = 0.0; vec2 px = 1.0 / vec2(textureSize(uA, 0));
        for (int j = 0; j < 4; j++) for (int i = 0; i < 4; i++) {
          vec2 u = vUv + (vec2(float(i), float(j)) - 1.5) * px; float k = 1.0 / (0.02 + abs(lin(u) - z) / z * 12.0);
          s += texture2D(uA, u).r * k; w += k;
        }
        float a = s / w, l = dot(c, vec3(0.3, 0.6, 0.1));
        // el sol directo sobre la nieve se queda casi intacto
        c *= mix(a, 1.0, smoothstep(0.62, 0.95, l) * 0.62);
        if (uGlow > 0.0) { vec3 add = uTint * texture2D(uG, vUv).a * uSun.z; c = 1.0 - (1.0 - c) * (1.0 - add); }
        vec2 q = vUv - 0.5; c *= 1.0 - dot(q, q) * 0.22;
        gl_FragColor = vec4(c, 1.0);
      }` });
    this.quad = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)), this.mOut);
    this.quad.frustumCulled = false; this.scene.add(this.quad);
  }
  render(scene: THREE.Scene, cam: THREE.PerspectiveCamera) {
    const { r, size } = this; r.getDrawingBufferSize(size);
    if (this.rt.width !== size.x || this.rt.height !== size.y) { this.rt.setSize(size.x, size.y); this.ao.setSize(Math.ceil(size.x / 2), Math.ceil(size.y / 2)); for (const t of this.fx) t.setSize(Math.ceil(size.x / 4), Math.ceil(size.y / 4)); }
    const t = Math.tan((cam.fov * Math.PI) / 360); this.mAo.uniforms.uTan.value.set(t * cam.aspect, t); this.mAo.uniforms.uNF.value.set(cam.near, cam.far);
    r.setRenderTarget(this.rt); r.render(scene, cam);
    this.quad.material = this.mAo; r.setRenderTarget(this.ao); r.render(this.scene, this.cam);
    this.mOut.uniforms.uGlow.value = 0;
    if (this.glow) {
      const day = G.uDayK.value.y, c = G.uSunCol.value, top = Math.max(c.r, c.g, c.b, 1e-3), inside = G.uInMin.value, out = G.uInMax.value, p = cam.position, indoor = p.x > inside.x && p.x < out.x && p.z > inside.z && p.z < out.z;
      const night = THREE.MathUtils.smoothstep(0.75 - day, 0, 0.55); this.mFx[0].uniforms.uAsp.value = cam.aspect;
      const f = cam.getWorldDirection(this.dir).dot(SUN_DIR); this.sun.copy(SUN_DIR).multiplyScalar(1000).add(p).project(cam); const x = this.sun.x, y = this.sun.y, edge = Math.max(Math.abs(x), Math.abs(y));
      this.sun.set(x * 0.5 + 0.5, y * 0.5 + 0.5, f > 0.15 && !indoor ? 0.5 * (1 - night) * (1 - G.uStorm.value) * THREE.MathUtils.smoothstep(1.7 - edge, 0, 0.7) : 0); this.mOut.uniforms.uTint.value.set(c.r / top, c.g / top, c.b / top);
      if (this.sun.z > 0.001) for (const [i, to] of [[0, 0], [1, 1], [2, 0]]) { this.quad.material = this.mFx[i]; r.setRenderTarget(this.fx[to]); r.render(this.scene, this.cam); }
    }
    if (this.glow && this.sun.z > 0.001) this.mOut.uniforms.uGlow.value = 1;
    this.quad.material = this.mOut; r.setRenderTarget(null); r.render(this.scene, this.cam);
  }
}
