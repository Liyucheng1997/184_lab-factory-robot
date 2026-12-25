// 厂区室外：沥青场地、混凝土装卸区、划线、绿化带、行道树、围栏、路灯、停车场与远处厂房。
// 距厂区中心越远越融入天际色（着色器内的径向雾），避免场景边缘生硬截断。
import * as THREE from 'three';
import { WORLD_W, WORLD_D, DOCK_ROWS } from '../config.js';
import { cz } from '../core/grid.js';
import { Batcher, bakeOnce } from '../core/batcher.js';
import { P, U, UBER, makeUber, mulberry, paint } from '../core/paint.js';
import { MeshBuilder, fillet, flatPoly, flatQuad, once, pipe, revolve, rrect } from '../core/geo.js';
import { L_MAIN } from '../core/stage.js';

const HW = WORLD_W / 2, HD = WORLD_D / 2;

export function buildYard(scene) {
  const O = { cast: false };
  const lay = [0, 1, 2].map((layer) => new Batcher({ material: makeUber({ layer }) }));
  const quad = (b, p, x, z, w, d, y = -0.05) => b.put(flatQuad(w, d), p, x, y, z, 0, 0, 0, O);
  const slab = paint(0x8f918f, 0.88, 0, 'concrete'), white = paint(0xe4e6e6, 0.7, 0), yellow = paint(0xeab308, 0.7, 0);

  lay[0].put(flatPoly(Array.from({ length: 72 }, (_, i) => [Math.cos(i / 36 * Math.PI) * 260, Math.sin(i / 36 * Math.PI) * 260])), P.asphalt, 0, -0.06, 0, 0, 0, 0, O);
  for (const s of [-1, 1]) {
    quad(lay[1], slab, s * (HW + 12.3), cz(19), 24, 20, -0.055);
    for (let i = 0; i < 5; i++) quad(lay[2], P.steelDark, s * (HW + 0.6 + i * 6), cz(19), 0.04, 20);
    // 车位引导线
    for (const r of DOCK_ROWS) {
      for (const dz of [-1.95, 1.95]) quad(lay[2], white, s * (HW + 11), cz(r) + dz, 21, 0.13);
      for (let k = 0; k < 4; k++) quad(lay[2], yellow, s * (HW + 19 + k * 0.7), cz(r), 0.25, 3.6);
    }
    // 厂区道路边线与中心虚线
    quad(lay[2], white, s * (HW + 29), 0, 0.16, 110);
    quad(lay[2], white, s * (HW + 41), 0, 0.16, 110);
    for (let z = -54; z < 54; z += 6) quad(lay[2], yellow, s * (HW + 35), z, 0.16, 3);
  }
  for (const z of [-HD - 14, HD + 10]) { quad(lay[2], white, 0, z, 116, 0.16); quad(lay[2], white, 0, z + (z > 0 ? 9 : -9), 116, 0.16); for (let x = -54; x < 54; x += 6) quad(lay[2], yellow, x + 1.5, z + (z > 0 ? 4.5 : -4.5), 3, 0.16); }

  const b = new Batcher();
  // 绿化岛：路缘石 + 草皮
  const island = (x, z, w, d, r = 1.2) => {
    b.plan(P.concrete, rrect(w, d, r, 6, x, z), -0.1, 0.1, { bevel: 0.03 });
    b.plan(P.grass, rrect(w - 0.4, d - 0.4, r - 0.1, 6, x, z), 0.0, 0.15, { bevel: 0.05 });
  };
  const trees = [], shrubs = [], pools = [];
  const rnd = mulberry(4);
  const row = (x0, z0, x1, z1, n) => { for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; trees.push([x0 + (x1 - x0) * t + (rnd() - 0.5) * 0.8, z0 + (z1 - z0) * t + (rnd() - 0.5) * 0.8, 0.8 + rnd() * 0.5, rnd() * 6]); } };
  island(0, -HD - 5, 62, 5); row(-29, -HD - 5, 29, -HD - 5, 9);
  island(0, HD + 5.3, 62, 4.6); row(-29, HD + 5.3, 29, HD + 5.3, 9);
  for (let i = 0; i < 60; i++) shrubs.push([-30 + rnd() * 60, (rnd() > 0.5 ? HD + 4 + rnd() * 2.6 : -HD - 4 - rnd() * 2.4), 0.3 + rnd() * 0.35]);
  for (const s of [-1, 1]) {
    island(s * (HW + 14), -8, 22, 7, 2.5); row(s * (HW + 6), -8, s * (HW + 22), -8, 4);
    island(s * (HW + 48), 0, 8, 108, 3); row(s * (HW + 48), -50, s * (HW + 48), 50, 15);
    for (let i = 0; i < 26; i++) shrubs.push([s * (HW + 5 + rnd() * 18), -8 + (rnd() - 0.5) * 5, 0.3 + rnd() * 0.4]);
  }
  for (const s of [-1, 1]) { const z = s * (HD + (s > 0 ? 27 : 31)); island(0, z, 150, 9, 3); row(-70, z, 70, z, 20); }
  // 散水、排水沟、护栏柱
  for (const z of [-HD - 0.9, HD + 0.9]) b.box(P.concrete, WORLD_W + 3, 0.12, 1.3, 0, -0.03, z, 0, { cast: false });
  for (const s of [-1, 1]) for (const z of [cz(11.4), cz(27)]) for (let i = 0; i < 4; i++) { b.cyl(P.safetyYellow, 0.09, 1.0, s * (HW + 1.6 + i * 1.2), 0.48, z, 'y', 16, { c: 0.03 }); b.cyl(P.black, 0.092, 0.14, s * (HW + 1.6 + i * 1.2), 0.72, z, 'y', 16, { c: 0.003 }); }
  // 路灯
  for (const [x, z, d] of [[-HW - 26.5, -12, 1], [-HW - 26.5, 20, 1], [HW + 26.5, -12, -1], [HW + 26.5, 20, -1], [-18, HD + 8.6, 0], [18, HD + 8.6, 0], [-18, -HD - 8.4, 0], [18, -HD - 8.4, 0]]) {
    b.cyl(P.steelGrey, 0.16, 0.5, x, 0.25, z, 'y', 16); b.cyl(P.steelGrey, 0.085, 8, x, 4, z, 'y', 14, { r2: 0.055 });
    const s = d || 0, dz = d ? 0 : (z > 0 ? 1 : -1);
    b.put(pipe([[x, 7.9, z], [x, 8.3, z], [x + s * 1.4, 8.5, z + dz * 1.4]], 0.045, { radial: 10, bend: 0.3 }), P.steelGrey);
    b.box(P.anthracite, 0.26 + Math.abs(s) * 0.4, 0.08, 0.66 - Math.abs(s) * 0.4, x + s * 1.6, 8.5, z + dz * 1.6, 0, { c: 0.02 });
    pools.push([x + s * 2.4, z + dz * 2.4]);
    b.box(P.lamp, 0.2 + Math.abs(s) * 0.36, 0.02, 0.56 - Math.abs(s) * 0.36, x + s * 1.6, 8.455, z + dz * 1.6, 0, { c: 0.004 });
  }
  // 远处厂房（低对比度体块，融入雾色）
  for (const [x, z, w, d, h, p] of [[-60, -86, 58, 34, 11, P.offWhite], [22, -92, 74, 36, 14, P.lightGrey], [-46, 88, 66, 32, 12, P.lightGrey], [40, 84, 52, 28, 10, P.offWhite], [-118, -10, 34, 66, 13, P.offWhite], [118, 8, 34, 72, 12, P.lightGrey]]) {
    b.box(p, w, h, d, x, h / 2, z, 0, { c: 0.12 });
    b.box(P.claddingDark, w + 0.3, 0.8, d + 0.3, x, h - 0.6, z, 0, { c: 0.05 });
    for (const s of [-1, 1]) { b.box(P.tinted, w - 4, 1.4, 0.1, x, h * 0.58, z + s * d / 2, 0, { c: 0.01 }); b.box(P.tinted, 0.1, 1.4, d - 4, x + s * w / 2, h * 0.58, z, 0, { c: 0.01 }); }
    for (let i = 0; i < 6; i++) b.box(P.midGrey, 2.4, 1.2, 1.8, x - w / 2 + (i + 0.6) * w / 6.4, h + 0.6, z + ((i % 3) - 1) * d / 4, 0, { c: 0.05 });
  }
  // 停车场
  const colors = [0xd9dcdf, 0x23282d, 0x8b9197, 0x9e1b1b, 0x1d4e89, 0xf0f1f2, 0x3f4a44];
  for (let i = 0; i < 18; i++) {
    const x = -27 + i * 2.9;
    quad(lay[2], white, x - 1.45, -HD - 11.0, 0.1, 4.8);
    if ((i * 7) % 5 !== 2) b.at(x, -0.05, -HD - 11.1, i % 3 ? 0 : Math.PI, () => car(b, paint(colors[i % 7], 0.24, 0.1)));
  }
  lay.forEach((l, i) => l.flush(scene).forEach((m) => { m.layers.set(L_MAIN); m.renderOrder = -6 + i; m.castShadow = false; }));
  b.flush(scene).forEach((m) => m.layers.set(L_MAIN));

  // 路灯光斑：仅入夜后可见
  const pg = new Batcher();
  const poolMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uNight: U.uNight }, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8,
    vertexShader: 'varying vec2 vU; void main(){ vU = uv - 0.5; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec2 vU; uniform float uNight; void main(){ float r = length(vU) * 2.0; float a = pow(max(0.0, 1.0 - r), 2.2); gl_FragColor = vec4(vec3(1.0, 0.84, 0.6) * a * 0.24 * uNight, 1.0); }',
  });
  for (const [x, z] of [...pools, ...[-1, 1].flatMap((s) => DOCK_ROWS.map((r) => [s * (HW + 3), cz(r)]))]) pg.put(flatQuad(20, 20), poolMat, x, 0.0, z, 0, 0, 0, O);
  pg.flush(scene).forEach((m) => { m.layers.set(L_MAIN); m.receiveShadow = false; m.renderOrder = 1; });

  // 树与灌木：实例化
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  const inst = (geo, list, fn) => {
    const im = new THREE.InstancedMesh(geo, UBER, list.length);
    list.forEach((e, i) => im.setMatrixAt(i, fn(e)));
    im.castShadow = im.receiveShadow = true;
    im.layers.set(L_MAIN);
    im.frustumCulled = false;
    scene.add(im);
  };
  for (const v of [0, 1]) inst(treeGeo(v), trees.filter((_, i) => i % 2 === v), ([x, z, s, a]) => m4.compose(new THREE.Vector3(x, 0.05, z), q.setFromAxisAngle(up, a), new THREE.Vector3(s, s, s)));
  inst(bakeOnce('shrub', (b2) => { for (let i = 0; i < 4; i++) foliage(b2, Math.cos(i * 1.7) * 0.45 * (i > 0), 0.4 + (i % 2) * 0.1, Math.sin(i * 1.7) * 0.45 * (i > 0), 0.6, 70 + i, i % 2 ? P.leaf : P.leafB, 44); }), shrubs, ([x, z, s]) => m4.compose(new THREE.Vector3(x, 0.2, z), q.setFromAxisAngle(up, x), new THREE.Vector3(s * 1.3, s, s * 1.3)));
}

// 叶簇：内部一团深色体块压住透光，外面铺满朝外的小叶片；法线取球向，整体明暗柔和
function foliage(b, x, y, z, r, seed, p, n = 64) {
  const rnd = mulberry(seed);
  b.put(once('core' + r.toFixed(2), () => revolve(Array.from({ length: 7 }, (_, i) => { const a = -Math.PI / 2 + (i / 6) * Math.PI; return [Math.max(0, Math.cos(a) * r * 0.74), Math.sin(a) * r * 0.66]; }), 9, { crease: 2 })), CORE, x, y, z);
  const M = new MeshBuilder();
  for (let i = 0; i < n; i++) {
    const cy = 1 - 2 * (i + 0.5) / n, s = Math.sqrt(1 - cy * cy), a = i * 2.39996 + rnd() * 0.5;
    const d = new THREE.Vector3(Math.cos(a) * s, cy, Math.sin(a) * s), k = r * (0.8 + rnd() * 0.28);
    const t = new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).cross(d).normalize(), u = t.clone().cross(d);
    d.y *= 0.9;
    const q = 0.11 + rnd() * 0.08, tilt = (rnd() - 0.5) * 1.1;
    const e = u.clone().addScaledVector(d, tilt).normalize();
    const v = (fu, ft) => { const c = d.clone().multiplyScalar(k).addScaledVector(e, fu * q * 1.5).addScaledVector(t, ft * q); const m = c.clone().normalize(); return M.v(c.x, c.y, c.z, m.x, m.y + 0.2, m.z); };
    const v0 = v(-1, 0), v1 = v(-0.1, 0.8), v2 = v(1, 0), v3 = v(-0.1, -0.8);
    M.quad(v0, v1, v2, v3); M.quad(v3, v2, v1, v0);
  }
  b.put(M.build(), p, x, y, z);
}
const CORE = paint(0x5f7b4b, 0.95, 0, 'foliage');
const treeGeo = (v) => bakeOnce('tree' + v, (b) => {
  const rnd = mulberry(30 + v);
  b.put(revolve([[0.16, 0], [0.11, 0.4], [0.085, 1.6], [0.06, 2.9], [0, 3.3]], 10, { crease: 1 }), P.bark);
  for (let i = 0; i < 5; i++) { const a = i * 1.26; b.rod(P.bark, [0, 1.5 + i * 0.22, 0], [Math.cos(a) * 0.75, 2.5 + i * 0.25, Math.sin(a) * 0.75], 0.03, 6); }
  for (let i = 0; i < 13; i++) {
    const a = i * 2.4, k = i / 12, r = (v ? 1.0 : 0.82) * Math.sin(0.5 + k * 2.3);
    foliage(b, Math.cos(a) * r, 2.2 + k * (v ? 2.2 : 3.0), Math.sin(a) * r, 0.58 + rnd() * 0.26, i + v * 20, (i + v) % 3 ? P.leaf : P.leafB);
  }
});

function car(b, body) {
  b.side(body, fillet([[-2.2, 0.28], [2.2, 0.28], [2.25, 0.62, 0.12], [1.9, 0.78, 0.2], [1.0, 0.92, 0.3], [-1.85, 0.98, 0.2], [-2.22, 0.8, 0.14]], 0.08, 6), 0, 1.78, { bevel: 0.07 });
  b.side(P.glossBlack, fillet([[1.15, 0.86], [0.35, 1.38, 0.25], [-1.0, 1.42, 0.3], [-1.85, 0.92]], 0.05, 7), 0, 1.52, { bevel: 0.12 });
  b.side(body, fillet([[0.3, 1.36], [0.1, 1.42, 0.1], [-0.95, 1.45, 0.1], [-1.1, 1.38]], 0.03, 4), 0, 1.3, { bevel: 0.04 });
  for (const s of [-1, 1]) {
    for (const z of [1.38, -1.35]) { b.cyl(P.rubber, 0.33, 0.22, s * 0.8, 0.33, z, 'x', 24, { c: 0.03 }); b.cyl(P.alu, 0.21, 0.23, s * 0.8, 0.33, z, 'x', 18); }
    b.box(P.white, 0.36, 0.1, 0.05, s * 0.64, 0.66, 2.18, 0, { c: 0.02 }); b.box(P.red, 0.36, 0.1, 0.05, s * 0.64, 0.76, -2.17, 0, { c: 0.02 });
    b.box(body, 0.16, 0.1, 0.1, s * 0.93, 0.98, 0.75, 0, { c: 0.03 });
  }
}
