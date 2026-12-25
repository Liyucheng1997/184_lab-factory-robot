// 舞台：渲染器、环境反射、日/昏/夜光照、跟随阴影、地坪平面反射、画质分级
import * as THREE from 'three';
import { U, LAMP_GRID } from './paint.js';
import { Post } from './post.js';

export const L_MAIN = 1;     // 只在主画面出现（地坪、贴花、叠加层）
export const L_REFLECT = 2;  // 只在地坪倒影出现（剖切视角下仍倒映天棚灯）

const C = (h, k = 1) => new THREE.Color(h).multiplyScalar(k);
const MODES = {
  day: {
    sun: C(0xfff0da, 3.3), dir: [22, 40, 20], sky: C(0xdfeaf6), ground: C(0x8b8880), hemi: 0.3, lamp: C(0xf3f6ff, 0.9), env: 0.74,
    fog: C(0xb7c4d0), zenith: C(0x5f8fc4), exp: 0.92, glow: 1, bloom: 0.1, refl: 1.25, ceil: C(0x6b737b, 0.6), lampRef: 3.2, tint: C(0xffffff), envMap: 'day',
  },
  dusk: {
    sun: C(0xff9a55, 2.4), dir: [40, 21, 16], sky: C(0x8f9fc8), ground: C(0x4a3f3c), hemi: 0.34, lamp: C(0xffe2b8, 1.5), env: 0.6,
    fog: C(0x8a6c6c), zenith: C(0x2c3f6b), exp: 1.18, glow: 1.15, bloom: 0.16, refl: 1.1, ceil: C(0x3a3438, 0.5), lampRef: 4, tint: C(0xfff4ec), envMap: 'day',
  },
  night: {
    sun: C(0x7f9fdc, 0.4), dir: [-18, 40, 22], sky: C(0x3a4d74), ground: C(0x14161b), hemi: 0.22, lamp: C(0xf1f5ff, 2.5), env: 0.85,
    fog: C(0x0c131d), zenith: C(0x04070d), exp: 1.0, glow: 1.3, bloom: 0.2, refl: 1.25, ceil: C(0x14171b), lampRef: 6, tint: C(0xf6f9ff), envMap: 'night',
  },
};
const TIERS = {
  high: { pr: 1.75, refl: 0.5, ao: true, shadow: 4096, samples: 4 },
  mid: { pr: 1.25, refl: 0.35, ao: true, shadow: 2048, samples: 4 },
  low: { pr: 1, refl: 0, ao: false, shadow: 2048, samples: 2 },
};

export class Stage {
  constructor(canvas, scene, camera) {
    this.scene = scene;
    this.camera = camera;
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.shadowMap.autoUpdate = false;
    r.toneMapping = THREE.NoToneMapping;
    r.info.autoReset = false;
    this.post = new Post(r);
    camera.layers.enable(L_MAIN);

    this.hemi = new THREE.HemisphereLight();
    this.sun = new THREE.DirectionalLight();
    this.sun.castShadow = true;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    this.sun.shadow.radius = 1.6;
    scene.add(this.hemi, this.sun, this.sun.target);

    this.envs = { day: this.buildEnv(false), night: this.buildEnv(true) };
    this.buildSky();
    this.buildReflectLamps();
    this.vcam = new THREE.PerspectiveCamera();
    this.vcam.layers.set(0);
    this.vcam.layers.enable(L_REFLECT);

    this.cur = clone(MODES.day);
    this.mode = 'day';
    this.k = 1;
    this.applyLook(this.cur);
    this.setQuality('high');
  }

  // 程序化室内环境：顶部灯带 + 侧向采光带，让金属和漆面有条状高光可映
  buildEnv(night) {
    const s = new THREE.Scene();
    const box = (w, h, d, x, y, z, c, k) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: C(c, k), side: THREE.DoubleSide }));
      m.position.set(x, y, z);
      s.add(m);
    };
    const A = night ? 0.1 : 0.62;
    box(80, 0.1, 50, 0, 14, 0, 0xc3ccd6, A * 0.8);
    box(80, 0.1, 50, 0, -5, 0, 0x8d8a86, A * 0.55);
    box(0.1, 20, 50, -40, 4, 0, 0xd2d6da, A); box(0.1, 20, 50, 40, 4, 0, 0xd2d6da, A);
    box(80, 20, 0.1, 0, 4, -25, 0xd2d6da, A * 0.9); box(80, 20, 0.1, 0, 4, 25, 0xd2d6da, A * 1.1);
    for (let i = -3; i <= 3; i++) box(1.1, 0.1, 40, i * 10, 13.2, 0, 0xffffff, night ? 7 : 9);
    if (!night) { box(70, 2.2, 0.1, 0, 7, -24.5, 0xdcebff, 5); box(70, 2.2, 0.1, 0, 7, 24.5, 0xfff2de, 7); box(0.1, 5, 30, 39, 6, 0, 0xfff2de, 3); }
    const g = new THREE.PMREMGenerator(this.renderer);
    const t = g.fromScene(s, 0.015, 0.1, 200).texture;
    g.dispose();
    return t;
  }

  buildSky() {
    this.skyU = { uZ: { value: new THREE.Color() }, uH: U.uFogCol, uNight: { value: 0 } };
    const m = new THREE.Mesh(new THREE.SphereGeometry(330, 32, 24), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, uniforms: this.skyU,
      vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec3 vD; uniform vec3 uZ, uH; uniform float uNight;
        float h(vec3 p){ return fract(sin(dot(p, vec3(12.9, 78.2, 37.7))) * 43758.5); }
        void main(){ vec3 d = normalize(vD); float t = pow(clamp(d.y, 0.0, 1.0), 0.6);
          vec3 c = mix(uH, uZ, t); vec3 q = floor(d * 170.0);
          float r = length(fract(d * 170.0) - 0.5);
          c += uNight * step(0.996, h(q)) * smoothstep(0.3, 0.05, r) * smoothstep(0.05, 0.4, d.y) * 0.9 * h(q + 3.0);
          gl_FragColor = vec4(c, 1.0); }`,
    }));
    m.layers.set(L_MAIN);
    m.renderOrder = -10;
    m.frustumCulled = false;
    this.scene.add(m);
    this.sky = m;
  }

  buildReflectLamps() {
    this.lampMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const n = LAMP_GRID.nx * LAMP_GRID.nz;
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1.5, 0.05, 0.5), this.lampMat, n);
    const m = new THREE.Matrix4();
    for (let i = 0; i < n; i++) {
      im.setMatrixAt(i, m.makeTranslation(LAMP_GRID.x0 + (i % LAMP_GRID.nx) * LAMP_GRID.dx, LAMP_GRID.y, LAMP_GRID.z0 + ((i / LAMP_GRID.nx) | 0) * LAMP_GRID.dz));
    }
    im.layers.set(L_REFLECT);
    im.frustumCulled = false;
    this.scene.add(im);
  }

  setMode(name, instant = false) {
    this.mode = name;
    this.from = clone(this.cur);
    this.to = MODES[name];
    this.k = instant ? 0.999 : 0;
  }

  applyLook(o) {
    this.sun.color.copy(o.sun); this.sun.intensity = 1;
    this.dir = o.dir;
    this.hemi.color.copy(o.sky); this.hemi.groundColor.copy(o.ground); this.hemi.intensity = o.hemi;
    U.uLampCol.value.copy(o.lamp);
    U.uGlow.value = o.glow;
    U.uFogCol.value.copy(o.fog);
    U.uReflK.value = this.tier && !this.tier.refl ? 0 : o.refl;
    this.skyU.uZ.value.copy(o.zenith);
    this.skyU.uNight.value = U.uNight.value = Math.max(0, 1 - o.fog.r * 8);
    this.scene.environment = this.envs[o.envMap];
    this.scene.environmentIntensity = o.env;
    this.lampMat.color.setScalar(o.lampRef);
    this.ceil = o.ceil;
    const f = this.post.fin.uniforms;
    f.uExp.value = o.exp; f.uBloom.value = o.bloom; f.uTint.value.copy(o.tint);
  }

  setQuality(name) {
    this.quality = name;
    const t = this.tier = TIERS[name];
    this.post.ao = t.ao;
    this.post.samples = t.samples;
    if (this.sun.shadow.mapSize.x !== t.shadow) {
      this.sun.shadow.mapSize.set(t.shadow, t.shadow);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    this.applyLook(this.cur);
    this.resize();
  }

  resize() {
    const w = window.innerWidth, h = Math.max(1, window.innerHeight);
    const pr = Math.min(window.devicePixelRatio || 1, this.tier.pr);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h);
    this.post.setSize(w * pr, h * pr);
    this.reflRT?.dispose();
    this.reflRT = null;
    if (this.tier.refl) {
      this.reflRT = new THREE.WebGLRenderTarget(Math.max(2, (w * pr * this.tier.refl) | 0), Math.max(2, (h * pr * this.tier.refl) | 0), {
        type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
      });
      U.uRefl.value = this.reflRT.texture;
    }
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  // 阴影范围随镜头远近收放，近景自动变清晰
  fitShadow(target) {
    const d = this.camera.position.distanceTo(target);
    const s = d < 12 ? 11 : d < 22 ? 18 : d < 40 ? 30 : 54;
    const c = this.sun.shadow.camera;
    if (c.right !== s) {
      Object.assign(c, { left: -s, right: s, top: s, bottom: -s, near: 1, far: 190 });
      c.updateProjectionMatrix();
    }
    const q = s / 16;
    const lim = s > 40 ? 0 : 1;
    const x = Math.round(target.x / q) * q * lim, z = Math.round(target.z / q) * q * lim;
    this.sun.target.position.set(x, 0, z);
    const v = new THREE.Vector3(...this.dir).normalize().multiplyScalar(95);
    this.sun.position.set(x + v.x, v.y, z + v.z);
    this.sun.shadow.radius = s > 40 ? 1.1 : s > 20 ? 1.8 : 3;
  }

  renderReflection() {
    const cam = this.camera, v = this.vcam, r = this.renderer;
    if (cam.position.y < 0.05) return;
    const p = cam.position, look = cam.getWorldDirection(new THREE.Vector3());
    v.position.set(p.x, -p.y, p.z);
    v.up.set(0, 1, 0).applyQuaternion(cam.quaternion);
    v.up.y *= -1;
    // lookAt 需要右手系：镜像后的 up 取反射方向
    v.lookAt(p.x + look.x, -p.y - look.y, p.z + look.z);
    v.near = cam.near; v.far = cam.far;
    v.updateMatrixWorld();
    v.projectionMatrix.copy(cam.projectionMatrix);
    U.uReflMat.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
      .multiply(v.projectionMatrix).multiply(v.matrixWorldInverse);
    // 斜近裁剪面贴合地面
    const pl = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.004).applyMatrix4(v.matrixWorldInverse);
    const cp = new THREE.Vector4(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant);
    const e = v.projectionMatrix.elements;
    const q = new THREE.Vector4((Math.sign(cp.x) + e[8]) / e[0], (Math.sign(cp.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
    cp.multiplyScalar(2 / cp.dot(q));
    e[2] = cp.x; e[6] = cp.y; e[10] = cp.z + 1; e[14] = cp.w;
    v.projectionMatrixInverse.copy(v.projectionMatrix).invert();
    U.uRefl.value = null; // 避免反馈环
    r.setRenderTarget(this.reflRT);
    r.setClearColor(this.ceil, 1);
    r.autoClear = true;
    r.render(this.scene, v);
    U.uRefl.value = this.reflRT.texture;
  }

  update(dt) {
    U.uTime.value += dt;
    if (this.k < 1) {
      this.k = Math.min(1, this.k + dt / 1.6);
      const e = this.k * this.k * (3 - 2 * this.k), a = this.from, b = this.to, o = this.cur;
      for (const key in b) {
        if (b[key].isColor) o[key].copy(a[key]).lerp(b[key], e);
        else if (typeof b[key] === 'number') o[key] = a[key] + (b[key] - a[key]) * e;
        else if (Array.isArray(b[key])) o[key] = b[key].map((v, i) => a[key][i] + (v - a[key][i]) * e);
        else if (e > 0.5) o[key] = b[key];
      }
      this.applyLook(o);
    }
  }

  render(target) {
    this.renderer.info.reset();
    this.fitShadow(target);
    this.scene.updateMatrixWorld();
    this.scene.matrixWorldAutoUpdate = false;
    this.sky.position.copy(this.camera.position);
    this.sky.updateMatrixWorld();
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.setClearColor(0x000000, 1);
    this.post.render(this.scene, this.camera);
    // 倒影供下一帧使用；投影矩阵与贴图同步更新，因此移动镜头时不会错位
    if (this.reflRT) this.renderReflection();
  }
}

function clone(o) {
  const r = {};
  for (const k in o) r[k] = o[k].isColor ? o[k].clone() : Array.isArray(o[k]) ? [...o[k]] : o[k];
  return r;
}
