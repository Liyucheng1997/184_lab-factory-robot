// 半挂车模型：平头牵引车（4×2 + 随动桥）+ 侧帘厢式半挂。局部坐标 +x 为车头方向，x=0 为月台门面
import * as THREE from 'three';
import { fillet, rrect, revolve, pipe, once } from '../core/geo.js';
import { P, makeUber } from '../core/paint.js';
import { canvasTex, lightMat, litTexture } from '../core/materials.js';
import { bakeOnce, solid } from '../core/batcher.js';
import { TRUCK } from '../config.js';

export const TRAILER = { L: 12.6, W: 2.55, H: 2.72, floor: TRUCK.floorH };
const { L, W, H, floor } = TRAILER;
const X0 = 0.15, TX = X0 + L - 1.6, HW = W / 2, WR = 0.5;

// ---------------------------------------------------------------- 挂车
const trailerGeo = () => bakeOnce('trailer', (b) => {
  const top = floor + H;
  // 双纵梁 + 横梁 + 木地板
  for (const s of [-1, 1]) {
    b.box(P.steelDark, L - 0.3, 0.3, 0.1, X0 + L / 2, floor - 0.27, s * 0.45, 0, { c: 0.01 });
    b.box(P.lightGrey, L, 0.16, 0.05, X0 + L / 2, floor - 0.05, s * (HW - 0.025), 0, { c: 0.008 });
  }
  for (let i = 0; i < 22; i++) b.box(P.steelDark, 0.06, 0.08, W - 0.1, X0 + 0.3 + i * 0.57, floor - 0.08, 0, 0, { c: 0, cast: false });
  b.box(P.wood, L - 0.05, 0.03, W - 0.08, X0 + L / 2, floor - 0.015, 0, 0, { c: 0.002 });
  for (let i = 1; i < 9; i++) b.box(P.steelDark, L - 0.1, 0.002, 0.006, X0 + L / 2, floor + 0.0005, -HW + i * W / 9, 0, { c: 0, cast: false });
  // 顶棚（半透明白）、前墙、角柱
  b.box(P.white, L, 0.05, W, X0 + L / 2, top, 0, 0, { c: 0.012 });
  for (let i = 0; i < 9; i++) b.box(P.lightGrey, 0.05, 0.03, W - 0.1, X0 + 0.7 + i * 1.4, top - 0.04, 0, 0, { cast: false });
  for (let i = 0; i < 9; i++) b.box(P.lightGrey, 0.03, 0.008, W - 0.06, X0 + 0.7 + i * 1.4, top + 0.028, 0, 0, { c: 0.002, cast: false });
  b.box(P.white, 0.06, H, W, X0 + L - 0.03, floor + H / 2, 0, 0, { c: 0.012 });
  for (const s of [-1, 1]) {
    b.box(P.lightGrey, L, 0.1, 0.06, X0 + L / 2, top - 0.06, s * (HW - 0.02), 0, { c: 0.01 });
    for (const x of [X0 + 0.05, X0 + L - 0.05]) b.box(P.lightGrey, 0.1, H, 0.08, x, floor + H / 2, s * (HW - 0.03), 0, { c: 0.01 });
    // 帘布收紧带 + 棘轮扣
    for (let i = 0; i < 20; i++) {
      const x = X0 + 0.4 + i * 0.622;
      b.box(P.steelDark, 0.045, 0.2, 0.006, x, floor + 0.02, s * (HW + 0.012), 0, { c: 0.001, cast: false });
      b.box(P.steelGrey, 0.05, 0.05, 0.014, x, floor + 0.0, s * (HW + 0.014), 0, { c: 0.004, cast: false });
    }
    // 侧防护栏 + 反光条 + 工具箱
    for (const y of [0.45, 0.72]) b.box(P.alu, 4.6, 0.1, 0.03, X0 + 7.3, y, s * (HW - 0.05), 0, { c: 0.008 });
    for (const x of [X0 + 5.2, X0 + 7.3, X0 + 9.4]) b.box(P.steelDark, 0.06, 0.5, 0.05, x, 0.68, s * (HW - 0.09));
    for (let i = 0; i < 8; i++) b.box(P.safetyYellow, 0.7, 0.045, 0.004, X0 + 0.6 + i * 1.6, floor - 0.055, s * (HW + 0.003), 0, { c: 0, cast: false });
    // 开启并贴靠两侧的后门
    b.box(P.white, W / 2 - 0.02, H - 0.1, 0.045, X0 + W / 4 + 0.05, floor + H / 2, s * (HW + 0.065), 0, { c: 0.012 });
    for (const dx of [0.35, 0.85]) {
      b.rod(P.chrome, [X0 + dx, floor + 0.12, s * (HW + 0.105)], [X0 + dx, top - 0.12, s * (HW + 0.105)], 0.014, 8);
      b.box(P.steelGrey, 0.14, 0.04, 0.03, X0 + dx + 0.06, floor + 0.75, s * (HW + 0.115));
    }
    for (const y of [0.3, 1.2, 2.3]) b.box(P.steelGrey, 0.1, 0.08, 0.05, X0 + 0.06, floor + y, s * (HW + 0.06));
    // 挡泥板、支腿
    for (const ax of [1.5, 2.85, 4.2]) b.at(X0 + ax, 0.485, s * 1.02, 0, () => b.put(once('fender', () => revolve([[0.515, -0.2], [0.53, -0.2], [0.53, 0.2], [0.515, 0.2]], 18, { arc: Math.PI })), P.black, 0, 0, 0, -Math.PI / 2));
    b.box(P.steelGrey, 0.12, floor - 0.45, 0.12, X0 + L - 3.4, (floor - 0.35) / 2 + 0.12, s * 0.62, 0, { c: 0.01 });
    b.box(P.steelDark, 0.26, 0.04, 0.26, X0 + L - 3.4, 0.14, s * 0.62, 0, { c: 0.01 });
  }
  // 后防撞梁 + 车牌
  b.box(P.steelGrey, 0.1, 0.13, W - 0.1, X0 + 0.12, 0.52, 0, 0, { c: 0.012 });
  for (let i = 0; i < 8; i++) b.box(i % 2 ? P.white : P.red, 0.004, 0.08, (W - 0.2) / 8, X0 + 0.068, 0.52, -HW + 0.24 + i * (W - 0.2) / 8, 0, { c: 0, cast: false });
  b.box(P.steelDark, 1.4, 0.35, 0.6, X0 + 5.9, 0.62, 0.0, 0, { c: 0.02 });
  for (const ax of [1.5, 2.85, 4.2]) { b.cyl(P.steelDark, 0.07, 1.8, X0 + ax, WR, 0, 'z', 14); for (const s of [-1, 1]) b.cyl(P.rubber, 0.13, 0.22, X0 + ax + 0.25, 0.62, s * 0.45, 'y', 18, { c: 0.05 }); }
});

// ---------------------------------------------------------------- 牵引车
const tractorGeo = () => bakeOnce('tractor', (b) => {
  const cx0 = TX + 2.3;                    // 驾驶室后壁
  const A = P.accent, CW = 2.44;
  for (const s of [-1, 1]) b.box(P.steelDark, 5.0, 0.26, 0.09, TX + 1.6, 0.78, s * 0.42, 0, { c: 0.01 });
  for (const x of [-0.6, 0.55, 1.9]) b.box(P.steelDark, 0.12, 0.2, 0.86, TX + x, 0.78, 0);
  // 鞍座
  b.at(TX + 0.5, 0.95, 0, 0, () => {
    b.plan(P.steelGrey, rrect(0.9, 0.84, 0.16, 6), 0, 0.07, { bevel: 0.012 });
    b.box(P.steelDark, 0.4, 0.1, 0.9, 0, -0.03, 0);
  });
  // 驾驶室：侧面轮廓挤出，前风挡前倾
  const cab = [[cx0, 0.95, 0.06], [cx0 + 0.55, 0.95, 0.03], [cx0 + 0.72, 1.28, 0.3], [cx0 + 1.68, 1.28, 0.3], [cx0 + 1.86, 0.95, 0.03], [cx0 + 2.2, 0.95, 0.06],
    [cx0 + 2.24, 1.75, 0.12], [cx0 + 2.0, 2.98, 0.22], [cx0 + 1.75, 3.2, 0.2], [cx0 + 0.02, 3.2, 0.12]];
  b.front(A, fillet(cab, 0.05, 6), 0, CW, { bevel: 0.07 });
  // 高顶导流罩
  b.front(A, fillet([[cx0 + 0.05, 3.15], [cx0 + 1.85, 3.12, 0.1], [cx0 + 1.45, 3.45, 0.4], [cx0 + 0.05, 3.86, 0.1]], 0.05, 7), 0, CW - 0.22, { bevel: 0.09 });
  for (const s of [-1, 1]) b.front(A, fillet([[cx0 - 0.42, 1.0], [cx0 + 0.04, 1.0], [cx0 + 0.04, 3.7], [cx0 - 0.42, 3.45]], 0.05, 4), s * (CW / 2 - 0.03), 0.04, { bevel: 0.012 });
  // 风挡、侧窗、遮阳板
  b.beam(P.glossBlack, [cx0 + 2.235, 1.98, 0], [cx0 + 2.045, 2.92, 0], CW - 0.16, 0.03);
  b.front(P.black, fillet([[cx0 + 1.95, 2.93], [cx0 + 2.3, 2.82], [cx0 + 2.32, 2.86], [cx0 + 1.95, 3.03]], 0.01, 2), 0, CW - 0.2, { bevel: 0.006 });
  for (const s of [-1, 1]) {
    const z = s * (CW / 2 + 0.001);
    b.front(P.glossBlack, fillet([[cx0 + 0.95, 2.0], [cx0 + 2.02, 1.86], [cx0 + 1.84, 2.84], [cx0 + 0.95, 2.84]], 0.07, 5), z, 0.014, { bevel: 0.004 });
    b.front(P.glossBlack, fillet([[cx0 + 0.2, 2.2], [cx0 + 0.72, 2.2], [cx0 + 0.72, 2.75], [cx0 + 0.2, 2.75]], 0.07, 5), z, 0.012, { bevel: 0.004 });
    for (const x of [0.84, 2.12]) b.box(P.steelDark, 0.008, 1.45, 0.004, cx0 + x, 1.95 - (x > 1 ? 0.25 : 0), z + s * 0.004, 0, { c: 0, cast: false });
    b.box(P.black, 0.18, 0.035, 0.03, cx0 + 1.0, 1.72, z + s * 0.012, 0, { c: 0.01 });
    // 后视镜
    b.box(P.black, 0.1, 0.52, 0.24, cx0 + 2.16, 2.45, s * (CW / 2 + 0.2), 0, { c: 0.03 });
    b.box(P.black, 0.06, 0.04, 0.2, cx0 + 2.12, 2.68, s * (CW / 2 + 0.06));
    // 踏板、轮眉、侧裙、油箱
    for (const y of [0.42, 0.75]) b.box(P.steelDark, 0.44, 0.05, 0.3, cx0 + 2.02, y, s * (CW / 2 - 0.16), 0, { c: 0.01 });
    b.box(P.black, 0.5, 0.62, 0.28, cx0 + 2.02, 0.68, s * (CW / 2 - 0.19), 0, { c: 0.04 });
    b.cyl(P.alu, 0.31, 1.15, TX + 2.15, 0.72, s * 0.86, 'x', 30, { c: 0.05 });
    for (const x of [-0.35, 0.35]) b.cyl(P.steelDark, 0.316, 0.05, TX + 2.15 + x, 0.72, s * 0.86, 'x', 30, { c: 0.004 });
    for (const ax of [-0.15, 1.15]) b.at(TX + ax, 0.52, s * 0.95, 0, () => b.put(once('fenderB', () => revolve([[0.57, -0.3], [0.585, -0.3], [0.585, 0.3], [0.57, 0.3]], 18, { arc: Math.PI })), P.black, 0, 0, 0, -Math.PI / 2));
  }
  // 前脸：格栅、保险杠、车标、雨刮
  const fx = cx0 + 2.21;
  b.box(P.glossBlack, 0.05, 0.62, 1.7, fx + 0.02, 1.5, 0, 0, { c: 0.016 });
  for (let i = 0; i < 5; i++) b.box(P.steelGrey, 0.03, 0.03, 1.62, fx + 0.045, 1.26 + i * 0.12, 0, 0, { c: 0.008 });
  b.put(revolve([[0, 0], [0.1, 0], [0.1, 0.012], [0, 0.03]], 26), P.chrome, fx + 0.05, 1.5, 0, 0, 0, -Math.PI / 2);
  b.plan(A, fillet([[fx - 0.4, -CW / 2], [fx + 0.05, -CW / 2, 0.16], [fx + 0.09, 0, 0], [fx + 0.05, CW / 2, 0.16], [fx - 0.4, CW / 2]], 0.02, 6), 0.72, 1.12, { bevel: 0.03 });
  b.plan(P.black, fillet([[fx - 0.4, -CW / 2 + 0.03], [fx + 0.02, -CW / 2 + 0.03, 0.14], [fx + 0.05, 0, 0], [fx + 0.02, CW / 2 - 0.03, 0.14], [fx - 0.4, CW / 2 - 0.03]], 0.02, 6), 0.36, 0.74, { bevel: 0.03 });
  for (const s of [-1, 1]) {
    b.box(P.glossBlack, 0.05, 0.2, 0.46, fx + 0.055, 0.93, s * 0.88, s * -0.12, { c: 0.02 });
    b.rod(P.black, [cx0 + 2.27, 1.98, s * 0.2], [cx0 + 2.17, 2.45, s * 0.75], 0.012, 6);
  }
  b.box(P.white, 0.01, 0.12, 0.5, fx + 0.075, 0.55, 0, 0, { c: 0.002 });
  // 后部：气管电缆、排气、尾梁
  for (let i = 0; i < 3; i++) b.put(pipe([[cx0 - 0.02, 1.8, -0.2 + i * 0.2], [cx0 - 0.35, 1.35, -0.2 + i * 0.2], [TX + 1.66, 1.75, -0.2 + i * 0.2]], 0.016, { curve: true, radial: 7 }), [P.red, P.blue, P.cable][i]);
  b.cyl(P.chrome, 0.07, 1.7, cx0 - 0.16, 2.0, -0.86, 'y', 18);
  b.box(P.steelDark, 0.1, 0.16, 2.2, TX - 0.9, 0.72, 0, 0, { c: 0.02 });
  for (const ax of [-0.15, 1.15, 3.55]) b.cyl(P.steelDark, 0.07, 1.8, TX + ax, WR, 0, 'z', 14);
});

const wheelSet = (dual) => bakeOnce('axle' + dual, (b) => {
  const wheel = (z, w, out) => {
    b.put(revolve([[0.3, -w / 2 + 0.02], [0.42, -w / 2], [0.475, -w / 2 + 0.02], [0.5, -w / 2 + 0.06], [0.5, w / 2 - 0.06], [0.475, w / 2 - 0.02], [0.42, w / 2], [0.3, w / 2 - 0.02]], 36, { crease: 0.9 }), P.rubber, 0, 0, z, Math.PI / 2);
    for (let k = 0; k < 3; k++) b.put(once('groove', () => revolve([[0.5015, -0.008], [0.5015, 0.008]], 36)), P.black, 0, 0, z + (k - 1) * w * 0.22, Math.PI / 2, 0, 0, { cast: false });
    b.put(once('rim', () => revolve([[0.0, 0.03], [0.1, 0.03], [0.12, 0.0], [0.2, -0.02], [0.27, 0.05], [0.3, 0.08], [0.31, 0.1]], 32, { crease: 0.9 })), P.alu, 0, 0, z + out * (w / 2 - 0.1), out > 0 ? Math.PI / 2 : -Math.PI / 2);
    b.cyl(P.steelGrey, 0.085, 0.1, 0, 0, z + out * (w / 2 - 0.07), 'z', 22, { c: 0.02 });
    for (let i = 0; i < 10; i++) b.bolt(P.chrome, Math.cos(i * 0.628) * 0.155, Math.sin(i * 0.628) * 0.155, z + out * (w / 2 - 0.1), 'z', 0.018);
  };
  for (const s of [-1, 1]) {
    if (dual) { wheel(s * 1.1, 0.27, s); wheel(s * 0.8, 0.27, s); } else wheel(s * 1.04, 0.36, s);
  }
});

// ---------------------------------------------------------------- 侧帘涂装
const LIVERY = [['#0f4c8a', '#f06a08'], ['#a3161a', '#f2b705'], ['#0c6b52', '#c9e265'], ['#2b3440', '#38b6e8'], ['#c65a00', '#23303c'], ['#4a2a86', '#f0a800']];
const liveryTex = (i) => once('liv' + i, () => canvasTex(2048, 448, (ctx, w, h) => {
  const [a, c] = LIVERY[i];
  ctx.fillStyle = '#eef0f1';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = a;
  ctx.beginPath(); ctx.moveTo(w * 0.6, 0); ctx.lineTo(w, 0); ctx.lineTo(w, h); ctx.lineTo(w * 0.46, h); ctx.fill();
  ctx.fillStyle = c;
  ctx.beginPath(); ctx.moveTo(w * 0.57, 0); ctx.lineTo(w * 0.6, 0); ctx.lineTo(w * 0.46, h); ctx.lineTo(w * 0.43, h); ctx.fill();
  ctx.fillStyle = a;
  ctx.textBaseline = 'middle';
  ctx.font = 'italic 900 170px "Segoe UI", sans-serif';
  ctx.fillText(['TRANSLINK', 'RED ARROW', 'GREENWAY', 'NORDFRACHT', 'SUNROUTE', 'VIOLA'][i], 330, 170, 760);
  ctx.font = '600 66px "Microsoft YaHei", sans-serif';
  ctx.fillText('智造物流 · 全程可视', 336, 320);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 150px "Segoe UI", sans-serif';
  ctx.fillText('24H', w * 0.74, 220);
  // 帘布竖褶
  for (let k = 0; k < 41; k++) {
    const x = (k / 40) * w, g = ctx.createLinearGradient(x - 14, 0, x + 14, 0);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.45, 'rgba(0,0,0,0.13)'); g.addColorStop(0.55, 'rgba(255,255,255,0.16)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - 14, 0, 28, h);
  }
}));

export function buildTruckModel(idx, color) {
  const g = new THREE.Group();
  const mat = makeUber({ accent: color });
  solid(trailerGeo(), g, { material: mat });
  solid(tractorGeo(), g, { material: mat });
  const curtainMat = litTexture(new THREE.MeshStandardMaterial({ map: liveryTex(idx % LIVERY.length), roughness: 0.55, transparent: true, side: THREE.DoubleSide }));
  for (const s of [-1, 1]) {
    const c = new THREE.Mesh(once('curtain', () => new THREE.PlaneGeometry(L - 0.2, H - 0.1)), curtainMat);
    c.position.set(X0 + L / 2, floor + H / 2 - 0.02, s * (HW + 0.004));
    c.rotation.y = s > 0 ? 0 : Math.PI;
    c.receiveShadow = true;
    g.add(c);
  }
  const head = lightMat(0xfff4dc, 1.6), tail = lightMat(0xff1a2a, 1.0), side = lightMat(0xffa000, 1.0);
  for (const s of [-1, 1]) {
    const h = new THREE.Mesh(once('hl', () => new THREE.BoxGeometry(0.02, 0.09, 0.3)), head);
    h.position.set(TX + 4.59, 0.94, s * 0.88);
    h.rotation.y = -s * 0.12;
    const t = new THREE.Mesh(once('tl', () => new THREE.BoxGeometry(0.03, 0.1, 0.36)), tail);
    t.position.set(X0 + 0.06, 0.66, s * 0.98);
    g.add(h, t);
  }
  const mk = new THREE.InstancedMesh(once('mkr', () => new THREE.BoxGeometry(0.1, 0.03, 0.02)), side, 12);
  const m = new THREE.Matrix4();
  for (let i = 0; i < 12; i++) mk.setMatrixAt(i, m.makeTranslation(X0 + 0.9 + (i % 6) * 2.2, floor - 0.12, (i < 6 ? 1 : -1) * (HW + 0.005)));
  g.add(mk);

  const wheels = [];
  for (const [x, dual] of [[X0 + 1.5, 1], [X0 + 2.85, 1], [X0 + 4.2, 1], [TX - 0.15, 1], [TX + 1.15, 1], [TX + 3.55, 0]]) {
    const w = solid(wheelSet(dual), g, { material: mat });
    w.position.set(x, WR, 0);
    wheels.push(w);
  }
  return { group: g, wheels, setFade: (k) => { mat.u.uFade.value = k; curtainMat.opacity = k; g.visible = k > 0.01; } };
}
