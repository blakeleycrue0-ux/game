/** Pasada final en equipos con margen: oclusión de contacto a media resolución y viñeta muy leve. */
import * as THREE from 'three';

const VERT = 'varying vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const LINZ = /* glsl */ `
precision highp float; varying vec2 vUv; uniform sampler2D uDepth; uniform vec2 uNF; uniform vec2 uTan;
float lin(vec2 u){ float z = texture2D(uDepth, u).r * 2.0 - 1.0; return 2.0 * uNF.x * uNF.y / (uNF.y + uNF.x - z * (uNF.y - uNF.x)); }
`;

export class Post {
  private rt: THREE.WebGLRenderTarget; private ao: THREE.WebGLRenderTarget;
  private quad: THREE.Mesh; private scene = new THREE.Scene(); private cam = new THREE.Camera();
  private mAo: THREE.ShaderMaterial; private mOut: THREE.ShaderMaterial;
  private size = new THREE.Vector2();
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
    this.mOut = new THREE.ShaderMaterial({ ...base, uniforms: { ...u, uC: { value: this.rt.texture }, uA: { value: this.ao.texture } }, fragmentShader: LINZ + /* glsl */ `
      uniform sampler2D uC, uA;
      void main(){
        vec3 c = texture2D(uC, vUv).rgb; float z = lin(vUv), s = 0.0, w = 0.0; vec2 px = 1.0 / vec2(textureSize(uA, 0));
        for (int j = 0; j < 4; j++) for (int i = 0; i < 4; i++) {
          vec2 u = vUv + (vec2(float(i), float(j)) - 1.5) * px; float k = 1.0 / (0.02 + abs(lin(u) - z) / z * 12.0);
          s += texture2D(uA, u).r * k; w += k;
        }
        float a = s / w, l = dot(c, vec3(0.3, 0.6, 0.1));
        // el sol directo sobre la nieve se queda casi intacto
        c *= mix(a, 1.0, smoothstep(0.62, 0.95, l) * 0.62);
        vec2 q = vUv - 0.5; c *= 1.0 - dot(q, q) * 0.22;
        gl_FragColor = vec4(c, 1.0);
      }` });
    this.quad = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)), this.mOut);
    this.quad.frustumCulled = false; this.scene.add(this.quad);
  }
  render(scene: THREE.Scene, cam: THREE.PerspectiveCamera) {
    const { r, size } = this; r.getDrawingBufferSize(size);
    if (this.rt.width !== size.x || this.rt.height !== size.y) { this.rt.setSize(size.x, size.y); this.ao.setSize(Math.ceil(size.x / 2), Math.ceil(size.y / 2)); }
    const t = Math.tan((cam.fov * Math.PI) / 360); this.mAo.uniforms.uTan.value.set(t * cam.aspect, t); this.mAo.uniforms.uNF.value.set(cam.near, cam.far);
    r.setRenderTarget(this.rt); r.render(scene, cam);
    this.quad.material = this.mAo; r.setRenderTarget(this.ao); r.render(this.scene, this.cam);
    this.quad.material = this.mOut; r.setRenderTarget(null); r.render(this.scene, this.cam);
  }
}
