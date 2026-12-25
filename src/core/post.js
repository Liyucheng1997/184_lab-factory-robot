// 后期管线：MSAA 线性 HDR → 半分辨率环境光遮蔽 → 多级辉光 → 色调映射/调色/暗角
import * as THREE from 'three';

const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const mat = (fragmentShader, uniforms, extra = {}) => new THREE.ShaderMaterial({
  vertexShader: VS, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...extra,
});
const u = (v) => ({ value: v });

const AO_FS = /* glsl */`
varying vec2 vUv; uniform sampler2D tDepth; uniform mat4 uPI; uniform vec2 uRes; uniform float uScale; uniform float uRad;
vec3 vp(vec2 uv){ float d = textureLod(tDepth, uv, 0.0).r; vec4 p = uPI * vec4(vec3(uv, d) * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
void main(){
  float d0 = textureLod(tDepth, vUv, 0.0).r;
  if (d0 >= 0.99999) { gl_FragColor = vec4(1.0, 1e4, 0.0, 1.0); return; }
  vec3 P = vp(vUv); vec2 px = 1.0 / uRes;
  vec3 r = vp(vUv + vec2(px.x, 0.0)) - P, l = P - vp(vUv - vec2(px.x, 0.0));
  vec3 t = vp(vUv + vec2(0.0, px.y)) - P, b = P - vp(vUv - vec2(0.0, px.y));
  vec3 dx = abs(r.z) < abs(l.z) ? r : l, dy = abs(t.z) < abs(b.z) ? t : b;
  vec3 N = normalize(cross(dx, dy));
  float a0 = ign(gl_FragCoord.xy) * 6.2831, sumS = 0.0, sumL = 0.0;
  // 近距接触 + 大尺度遮蔽 两组半径
  for (int k = 0; k < 2; k++) {
    float R = k == 0 ? uRad * 0.24 : uRad, R2 = R * R;
    float ss = min(R * uScale / -P.z, 0.22), s = 0.0;
    for (int i = 0; i < 9; i++) {
      float q = (float(i) + 0.6) / 9.0, a = a0 + float(i) * 2.39996 + float(k);
      vec2 o = vec2(cos(a), sin(a)) * q * ss * vec2(uRes.y / uRes.x, 1.0);
      vec3 v = vp(vUv + o) - P;
      float vv = dot(v, v), vn = dot(v, N) - 0.004 - 0.0009 * -P.z;
      float f = max(0.0, 1.0 - vv / R2);
      s += f * f * max(0.0, vn) / sqrt(vv + 1e-5);
    }
    if (k == 0) sumS = s / 9.0; else sumL = s / 9.0;
  }
  float ao = clamp(1.0 - sumS * 2.3, 0.0, 1.0) * clamp(1.0 - sumL * 2.1, 0.0, 1.0);
  gl_FragColor = vec4(ao, -P.z, 0.0, 1.0);
}`;
const BLUR_FS = /* glsl */`
varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uDir;
void main(){
  vec2 c = texture2D(tSrc, vUv).rg; float s = c.r, w = 1.0;
  for (int i = 1; i <= 4; i++) for (int k = 0; k < 2; k++) {
    vec2 q = texture2D(tSrc, vUv + uDir * float(i) * (k == 0 ? 1.0 : -1.0)).rg;
    float g = exp(-float(i * i) * 0.09) * max(0.0, 1.0 - abs(q.g - c.g) / (0.03 * c.g + 0.05));
    s += q.r * g; w += g;
  }
  gl_FragColor = vec4(s / w, c.g, 0.0, 1.0);
}`;
const DOWN_FS = /* glsl */`
varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uPx; uniform float uThr;
vec3 g(vec2 o){ return min(texture2D(tSrc, vUv + o * uPx).rgb, vec3(24.0)); }
void main(){
  vec3 c = g(vec2(0.0)) * 0.25 + (g(vec2(-1.0,-1.0)) + g(vec2(1.0,-1.0)) + g(vec2(-1.0,1.0)) + g(vec2(1.0,1.0))) * 0.125
    + (g(vec2(-2.0,0.0)) + g(vec2(2.0,0.0)) + g(vec2(0.0,-2.0)) + g(vec2(0.0,2.0))) * 0.0625;
  if (uThr > 0.0) { float m = max(c.r, max(c.g, c.b)); c *= smoothstep(uThr, uThr * 2.4, m); }
  gl_FragColor = vec4(c, 1.0);
}`;
const UP_FS = /* glsl */`
varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uPx; uniform float uK;
void main(){
  vec3 c = vec3(0.0);
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) {
    float w = (x == 0 ? 2.0 : 1.0) * (y == 0 ? 2.0 : 1.0);
    c += texture2D(tSrc, vUv + vec2(float(x), float(y)) * uPx).rgb * w;
  }
  gl_FragColor = vec4(c / 16.0 * uK, 1.0);
}`;
const FINAL_FS = /* glsl */`
varying vec2 vUv; uniform sampler2D tCol; uniform sampler2D tAO; uniform sampler2D tBloom; uniform sampler2D tDepth;
uniform vec2 uARes; uniform float uAO, uBloom, uExp, uVig, uSat, uCon, uNear, uFar; uniform vec3 uTint;
float lin(float d){ float z = d * 2.0 - 1.0; return 2.0 * uNear * uFar / (uFar + uNear - z * (uFar - uNear)); }
vec3 RRT(vec3 v){ vec3 a = v * (v + 0.0245786) - 0.000090537, b = v * (0.983729 * v + 0.4329510) + 0.238081; return a / b; }
vec3 aces(vec3 c){
  const mat3 I = mat3(0.59719,0.07600,0.02840, 0.35458,0.90834,0.13383, 0.04823,0.01566,0.83777);
  const mat3 O = mat3(1.60475,-0.10208,-0.00327, -0.53108,1.10813,-0.07276, -0.07367,-0.00605,1.07602);
  return clamp(O * RRT(I * c), 0.0, 1.0);
}
// Khronos Neutral：保留漆面本色
vec3 neutral(vec3 c){
  float x = min(c.r, min(c.g, c.b)); float o = x < 0.08 ? x - 6.25 * x * x : 0.04; c -= o;
  float p = max(c.r, max(c.g, c.b)); if (p < 0.76) return c;
  float d = 0.24; float np = 1.0 - d * d / (p + d - 0.76); c *= np / p;
  float g = 1.0 - 1.0 / (0.15 * (p - np) + 1.0); return mix(c, vec3(np), g);
}
void main(){
  vec3 c = texture2D(tCol, vUv).rgb;
  float ao = 1.0;
  if (uAO > 0.0) {
    float z = lin(texture2D(tDepth, vUv).r), s = 0.0, w = 1e-4;
    vec2 f = fract(vUv * uARes - 0.5), b = (floor(vUv * uARes - 0.5) + 0.5) / uARes;
    for (int i = 0; i < 4; i++) {
      vec2 o = vec2(float(i & 1), float(i >> 1)); vec2 q = texture2D(tAO, b + o / uARes).rg;
      float k = ((o.x > 0.5 ? f.x : 1.0 - f.x) * (o.y > 0.5 ? f.y : 1.0 - f.y) + 0.02) / (0.02 + abs(q.g - z) / z);
      s += q.r * k; w += k;
    }
    ao = mix(1.0, s / w, uAO);
  }
  float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c *= mix(vec3(ao), vec3(1.0), smoothstep(1.2, 3.0, lum)) ;
  c += texture2D(tBloom, vUv).rgb * uBloom;
  c *= uExp * uTint;
  c = mix(neutral(c), aces(c * 1.25), 0.55);
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(l), c, uSat);
  c = clamp(c, 0.0, 1.0); c = mix(c, c * c * (3.0 - 2.0 * c), uCon);
  vec2 q = vUv - 0.5; c *= 1.0 - uVig * smoothstep(0.25, 0.95, dot(q, q) * 2.4);
  c = mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
  gl_FragColor = vec4(c, 1.0);
}`;

export class Post {
  constructor(renderer) {
    this.r = renderer;
    this.quad = new THREE.Mesh(new THREE.BufferGeometry()
      .setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3))
      .setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2)));
    this.quad.frustumCulled = false;
    this.cam = new THREE.Camera();
    this.ao = true;
    this.bloom = true;
    this.samples = 4;
    this.aoMat = mat(AO_FS, { tDepth: u(null), uPI: u(new THREE.Matrix4()), uRes: u(new THREE.Vector2()), uScale: u(1), uRad: u(1.1) });
    this.blurMat = mat(BLUR_FS, { tSrc: u(null), uDir: u(new THREE.Vector2()) });
    this.downMat = mat(DOWN_FS, { tSrc: u(null), uPx: u(new THREE.Vector2()), uThr: u(0) });
    this.upMat = mat(UP_FS, { tSrc: u(null), uPx: u(new THREE.Vector2()), uK: u(1) }, { blending: THREE.AdditiveBlending, transparent: true });
    this.fin = mat(FINAL_FS, {
      tCol: u(null), tAO: u(null), tBloom: u(null), tDepth: u(null), uARes: u(new THREE.Vector2()),
      uAO: u(0.9), uBloom: u(0.12), uExp: u(1), uVig: u(0.22), uSat: u(1.06), uCon: u(0.12), uNear: u(0.1), uFar: u(400), uTint: u(new THREE.Color(1, 1, 1)),
    });
    this.targets = [];
  }

  setSize(w, h) {
    for (const t of this.targets) t.dispose();
    const HF = { type: THREE.HalfFloatType, depthBuffer: false };
    const mk = (a, b, o = HF) => { const t = new THREE.WebGLRenderTarget(Math.max(1, a | 0), Math.max(1, b | 0), o); this.targets.push(t); return t; };
    this.targets = [];
    this.main = mk(w, h, { type: THREE.HalfFloatType, samples: this.samples });
    this.main.depthTexture = new THREE.DepthTexture(this.main.width, this.main.height, THREE.UnsignedIntType);
    this.ao1 = mk(w / 2, h / 2, { ...HF, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.ao2 = mk(w / 2, h / 2, { ...HF, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.mips = [];
    for (let i = 1; i <= 6; i++) this.mips.push(mk(w >> i, h >> i));
  }

  pass(m, target, clear = false) {
    this.quad.material = m;
    this.r.setRenderTarget(target);
    this.r.autoClear = clear;
    this.r.render(this.quad, this.cam);
  }

  render(scene, camera) {
    const r = this.r, U = this.fin.uniforms;
    r.setRenderTarget(this.main);
    r.autoClear = true;
    r.render(scene, camera);
    const auto = r.shadowMap.autoUpdate;
    if (this.ao) {
      const a = this.aoMat.uniforms;
      a.tDepth.value = this.main.depthTexture;
      a.uPI.value.copy(camera.projectionMatrixInverse);
      a.uRes.value.set(this.ao1.width, this.ao1.height);
      a.uScale.value = camera.projectionMatrix.elements[5] * 0.5;
      this.pass(this.aoMat, this.ao1);
      const b = this.blurMat.uniforms;
      b.tSrc.value = this.ao1.texture; b.uDir.value.set(1 / this.ao1.width, 0);
      this.pass(this.blurMat, this.ao2);
      b.tSrc.value = this.ao2.texture; b.uDir.value.set(0, 1 / this.ao1.height);
      this.pass(this.blurMat, this.ao1);
    }
    const d = this.downMat.uniforms;
    let src = this.main;
    this.mips.forEach((m, i) => {
      d.tSrc.value = src.texture; d.uPx.value.set(1 / src.width, 1 / src.height); d.uThr.value = i === 0 ? 1.15 : 0;
      this.pass(this.downMat, m);
      src = m;
    });
    const p = this.upMat.uniforms;
    for (let i = this.mips.length - 1; i > 0; i--) {
      const s = this.mips[i];
      p.tSrc.value = s.texture; p.uPx.value.set(1 / s.width, 1 / s.height); p.uK.value = 0.85;
      this.pass(this.upMat, this.mips[i - 1]);
    }
    U.tCol.value = this.main.texture; U.tDepth.value = this.main.depthTexture;
    U.tAO.value = this.ao1.texture; U.tBloom.value = this.mips[0].texture;
    U.uARes.value.set(this.ao1.width, this.ao1.height);
    U.uNear.value = camera.near; U.uFar.value = camera.far;
    const k = U.uAO.value;
    if (!this.ao) U.uAO.value = 0;
    this.pass(this.fin, null);
    U.uAO.value = k;
    r.autoClear = true;
    r.shadowMap.autoUpdate = auto;
  }
}
