// 厂内配套：三坐标质检区、维修保养区（叉车 / 工作台 / 工具柜）、备件货架、空托盘垛、消防与急救设施、现场人员
import * as THREE from 'three';
import { WORLD_W, WORLD_D } from '../config.js';
import { cx, cz } from '../core/grid.js';
import { Batcher, bakeOnce, solid } from '../core/batcher.js';
import { P, mulberry, paint } from '../core/paint.js';
import { fillet, once, pipe, revolve, rrect } from '../core/geo.js';
import { canvasTex, screenMat, signMesh } from '../core/materials.js';
import { Person } from './people.js';
import { chair, crew } from './office.js';

const HW = WORLD_W / 2, HD = WORLD_D / 2;

export function buildProps(scene, grid) {
  grid.blockRect(27, 0, 27, 4);     // 立库电控柜
  grid.blockRect(29, 1, 31, 7);     // 质检区
  grid.blockRect(43, 26, 47, 28);   // 维修区
  grid.blockRect(0, 3, 0, 8);       // 西墙备件架
  const b = new Batcher();
  const rnd = mulberry(99);
  quality(scene, b);
  service(scene, b);
  for (let i = 0; i < 3; i++) shelf(b, -HW + 0.62, cz(3.6 + i * 1.75), Math.PI / 2, rnd);
  // 空托盘垛
  for (const [x, z, n] of [[cx(32) + 0.2, cz(12.6), 9], [cx(33) + 0.35, cz(12.6), 6], [cx(34.6), cz(12.6), 11]]) for (let i = 0; i < n; i++) woodPallet(b, x + (rnd() - 0.5) * 0.04, i * 0.145, z + (rnd() - 0.5) * 0.04, (rnd() - 0.5) * 0.05);
  grid.blockRect(32, 12, 35, 13);
  fire(scene, b);
  b.flush(scene);

  // ---- 现场人员 ----
  const zS = HD - 0.72, xM = cx(40.55), zN = cz(10.15);
  crew.push(new Person(scene, 1, { path: [[-27, zS], [xM - 0.3, zS + 0.05], [xM - 0.25, cz(20.7)]] }));
  crew.push(new Person(scene, 2, { path: [[26.5, zS - 0.3], [6, zS - 0.3], [-14, zS - 0.25]], speed: 1.3 }));
  crew.push(new Person(scene, 4, { path: [[cx(46.5), zN], [xM, zN], [xM + 0.1, cz(14.1)]], speed: 1.05 }));
  crew.push(new Person(scene, 5, { path: [[cx(29), zN + 0.1], [cx(39), zN + 0.1]], pose: 'tablet', speed: 0.85 }));
  crew.push(new Person(scene, 7, { x: cx(30.9), z: cz(6.0), yaw: -2.3, pose: 'tablet' }));
  crew.push(new Person(scene, 6, { x: cx(44.15), z: cz(27.3), yaw: 0.1, pose: 'work' }));
  crew.push(new Person(scene, 9, { x: cx(8.15), z: cz(28.72), yaw: Math.PI - 0.3, pose: 'tablet' }));
  crew.push(new Person(scene, 8, { x: cx(26.4), z: cz(28.72), yaw: Math.PI + 0.35 }));
}

export function updateCrew(dt) {
  for (const p of crew) p.update(dt);
}

function woodPallet(b, x, y, z, ry) {
  b.at(x, y, z, ry, () => {
    for (let i = 0; i < 7; i++) b.box(P.wood, 1.2, 0.022, 0.095, 0, 0.133, -0.45 + i * 0.15, 0, { c: 0.002 });
    for (const zz of [-0.45, 0, 0.45]) { b.box(P.wood, 1.2, 0.02, 0.1, 0, 0.01, zz, 0, { c: 0.002 }); for (const xx of [-0.53, 0, 0.53]) b.box(P.wood, 0.14, 0.08, 0.1, xx, 0.06, zz, 0, { c: 0.003 }); }
    for (const xx of [-0.53, 0, 0.53]) b.box(P.wood, 0.1, 0.022, 1.0, xx, 0.112, 0, 0, { c: 0.002 });
  });
}

// 轻型备件架 + 周转箱/纸箱
function shelf(b, x, z, ry, rnd) {
  b.at(x, 0, z, ry, () => {
    const L = 2.0, D = 0.6;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { b.box(P.blue, 0.045, 2.3, 0.045, sx * L / 2, 1.15, sz * D / 2, 0, { c: 0.004 }); b.box(P.black, 0.07, 0.01, 0.07, sx * L / 2, 0.005, sz * D / 2); }
    for (let k = 0; k < 4; k++) {
      const y = 0.18 + k * 0.6;
      b.box(P.lightGrey, L - 0.05, 0.03, D, 0, y, 0, 0, { c: 0.004 });
      for (const sz of [-1, 1]) b.box(P.rackOrange, L, 0.06, 0.03, 0, y - 0.03, sz * D / 2, 0, { c: 0.003 });
      let u = -L / 2 + 0.08;
      while (u < L / 2 - 0.3) {
        const w = 0.24 + rnd() * 0.2, h = 0.16 + rnd() * 0.24, kind = rnd();
        if (kind < 0.14) { u += 0.2; continue; }
        if (kind < 0.62) bin(b, u + w / 2, y + 0.015, 0.0, w, 0.24, D - 0.1, [P.blue, P.red, P.safetyYellow, P.toteGrey][(rnd() * 4) | 0]);
        else { b.box(P.carton, w, h, D - 0.16, u + w / 2, y + 0.015 + h / 2, 0, (rnd() - 0.5) * 0.06, { c: 0.004 }); b.box(P.offWhite, w * 0.4, h * 0.35, 0.004, u + w / 2, y + h * 0.5, (D - 0.16) / 2 + 0.004, 0, { c: 0, cast: false }); }
        u += w + 0.03;
      }
    }
  });
}
function bin(b, x, y, z, w, h, d, p) {
  b.box(p, w, 0.012, d, x, y + 0.006, z, 0, { c: 0.002 });
  for (const s of [-1, 1]) { b.box(p, 0.012, h, d, x + s * (w / 2 - 0.006), y + h / 2, z, 0, { c: 0.003 }); b.box(p, w, s > 0 ? h * 0.6 : h, 0.012, x, y + (s > 0 ? h * 0.3 : h / 2), z + s * (d / 2 - 0.006), 0, { c: 0.003 }); }
  b.box(P.steelGrey, w - 0.03, h * 0.35, d - 0.04, x, y + h * 0.2, z, 0, { c: 0.02 });
}

// ================================================================ 质检区：桥式三坐标 + 检验台
function quality(scene, b) {
  const x = cx(30), z = cz(3.0);
  // 低矮玻璃围挡
  b.at(x, 0, z - 0.2, 0, () => {
    b.box(P.anthracite, 1.5, 0.5, 2.1, 0, 0.32, 0, 0, { c: 0.03 });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.cyl(P.black, 0.07, 0.08, sx * 0.62, 0.04, sz * 0.9, 'y', 18);
    b.box(paint(0x23272b, 0.14, 0.0, 'plastic'), 1.62, 0.2, 2.3, 0, 0.67, 0, 0, { c: 0.012 }); // 花岗岩台面
    // 龙门桥
    for (const s of [-1, 1]) {
      b.front(P.white, fillet([[s * 0.95 - 0.1, 0.72], [s * 0.95 + 0.1, 0.72], [s * 0.95 + 0.07, 1.75], [s * 0.95 - 0.07, 1.75]], 0.03, 4), 0.1, 0.36, { bevel: 0.02 });
      b.box(P.steelGrey, 0.16, 0.12, 2.2, s * 0.9, 0.72, 0, 0, { c: 0.012 });
    }
    b.box(P.white, 2.12, 0.3, 0.4, 0, 1.86, 0.1, 0, { c: 0.045 });
    b.box(P.blue, 2.125, 0.06, 0.405, 0, 1.86, 0.1, 0, { c: 0.01, cast: false });
    b.box(P.white, 0.34, 0.5, 0.34, 0.25, 1.92, -0.2, 0, { c: 0.04 });
    b.box(P.steelGrey, 0.12, 1.3, 0.12, 0.25, 1.95, -0.2, 0, { c: 0.01 });
    b.cyl(P.anthracite, 0.045, 0.1, 0.25, 1.25, -0.2, 'y', 20);
    b.cyl(P.steelGrey, 0.014, 0.12, 0.25, 1.15, -0.2, 'y', 12);
    b.cyl(P.red, 0.009, 0.018, 0.25, 1.085, -0.2, 'y', 12);
    b.put(pipe([[0.25, 2.55, -0.2], [0.1, 2.75, 0.0], [-0.5, 2.6, 0.1], [-0.9, 2.02, 0.1]], 0.025, { curve: true, radial: 10 }), P.cable);
    // 待测件与夹具
    b.box(P.alu, 0.5, 0.03, 0.5, 0.1, 0.785, -0.25, 0, { c: 0.004 });
    b.plan(P.brushed, rrect(0.25, 0.29, 0.03, 4, 0.1, -0.25), 0.8, 0.95, { bevel: 0.008 });
    b.cyl(P.chrome, 0.06, 0.05, 0.1, 0.97, -0.25, 'y', 24);
  });
  // 检验工作站
  const wz = cz(6.35);
  b.at(x, 0, wz, 0, () => {
    b.box(P.white, 2.6, 0.04, 0.8, 0, 0.78, 0, 0, { c: 0.008 });
    for (const s of [-1, 1]) for (const d of [-1, 1]) b.box(P.lightGrey, 0.05, 0.76, 0.05, s * 1.24, 0.38, d * 0.34);
    b.box(P.lightGrey, 0.46, 0.6, 0.6, -0.95, 0.46, 0, 0, { c: 0.012 });
    for (let i = 0; i < 3; i++) b.box(P.steelGrey, 0.2, 0.015, 0.02, -0.95, 0.3 + i * 0.19, 0.31);
    for (const s of [-0.35, 0.35]) { b.box(P.black, 0.6, 0.36, 0.03, s, 1.16, -0.18, 0, { c: 0.008 }); b.box(P.steelGrey, 0.05, 0.22, 0.03, s, 0.92, -0.2); b.box(P.steelGrey, 0.24, 0.012, 0.18, s, 0.806, -0.18); }
    b.box(P.black, 0.44, 0.018, 0.14, 0, 0.81, 0.14, 0, { c: 0.004 });
    // 显微镜 / 粗糙度仪
    b.box(P.white, 0.2, 0.05, 0.26, 0.98, 0.825, 0, 0, { c: 0.012 });
    b.box(P.white, 0.06, 0.32, 0.07, 0.98, 1.0, -0.08, 0, { c: 0.012 });
    b.cyl(P.anthracite, 0.035, 0.18, 0.98, 1.08, 0.02, 'y', 18);
  });
  chair(b, x, wz + 0.75, Math.PI);
  const tx = canvasTex(512, 300, (c, w, h) => {
    c.fillStyle = '#0a1420'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#dff2ff'; c.font = '700 26px "Microsoft YaHei"'; c.fillText('三坐标检测报告', 20, 38);
    c.strokeStyle = '#38d0ff'; c.lineWidth = 3; c.strokeRect(24, 66, 190, 190); c.beginPath(); c.arc(119, 161, 52, 0, 7); c.stroke(); c.beginPath(); c.arc(119, 161, 22, 0, 7); c.stroke();
    for (let i = 0; i < 7; i++) { c.fillStyle = '#7fa3bb'; c.font = '20px Consolas'; c.fillText(`D${i + 1}  ${(20 + i * 7.13).toFixed(3)}`, 250, 88 + i * 27); c.fillStyle = '#2fd57c'; c.fillText('OK', 450, 88 + i * 27); }
  });
  const sm = screenMat(tx, 1.1);
  for (const s of [-0.35, 0.35]) { const m = new THREE.Mesh(once('qcScr', () => new THREE.PlaneGeometry(0.57, 0.33)), sm); m.position.set(x + s, 1.16, wz - 0.163); scene.add(m); }
  const sg = signMesh([{ t: '质检中心', size: 92, weight: 800 }, { t: 'CMM INSPECTION', size: 42, color: '#8fd6ff', weight: 600 }], 1.9, 0.62, { w: 512, bg: '#10294a', bar: '#2fd57c' });
  sg.position.set(x, 2.95, z - 1.5);
  scene.add(sg);
  for (const s of [-1, 1]) b.box(P.steelGrey, 0.05, 3.2, 0.05, x + s * 0.9, 1.6, z - 1.53, 0, { c: 0.006 });
  // 隔离柱链
  const X0 = cx(29) - 0.5, X1 = cx(31) + 0.5, Z1 = cz(7) + 0.5;
  for (const [px, pz] of [[X0, Z1], [X0, cz(4)], [X0, cz(1)], [X1, Z1], [X1, cz(4)], [X1, cz(1)]]) { b.cyl(P.steelDark, 0.15, 0.025, px, 0.012, pz, 'y', 26); b.cyl(P.chrome, 0.028, 0.95, px, 0.5, pz, 'y', 16); b.cyl(P.black, 0.036, 0.08, px, 0.95, pz, 'y', 16); }
  for (const px of [X0, X1]) for (const [a, c] of [[Z1, cz(4)], [cz(4), cz(1)]]) b.box(P.blue, 0.004, 0.05, Math.abs(a - c) - 0.06, px, 0.93, (a + c) / 2, 0, { c: 0 });
}

// ================================================================ 维修区
function service(scene, b) {
  forklift(scene, cx(46.0), cz(26.6), -Math.PI / 2 - 0.12);
  // 工作台 + 洞洞板
  const z = cz(28) + 0.12;
  for (const x of [cx(43.9), cx(45.8)]) b.at(x, 0, z, 0, () => {
    b.box(P.wood, 2.1, 0.05, 0.75, 0, 0.88, 0, 0, { c: 0.008 });
    for (const s of [-1, 1]) b.box(P.navy, 0.45, 0.82, 0.68, s * 0.78, 0.45, 0, 0, { c: 0.012 });
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { b.box(P.blue, 0.41, 0.17, 0.012, s * 0.78, 0.17 + i * 0.19, -0.345, 0, { c: 0.004 }); b.box(P.steelGrey, 0.2, 0.014, 0.02, s * 0.78, 0.22 + i * 0.19, -0.357); }
    b.box(P.navy, 2.1, 1.0, 0.03, 0, 1.45, 0.36, 0, { c: 0.006 });
    for (let i = 0; i < 9; i++) { const u = -0.9 + i * 0.22; b.box([P.steelGrey, P.red, P.chrome][i % 3], 0.03, 0.26 + (i % 3) * 0.08, 0.02, u, 1.6, 0.33, 0, { c: 0.004 }); b.box([P.black, P.safetyYellow][i % 2], 0.045, 0.11, 0.03, u, 1.38, 0.33, 0, { c: 0.01 }); }
    // 台虎钳
    b.box(P.blue, 0.16, 0.12, 0.2, -0.62, 0.97, -0.18, 0, { c: 0.02 }); b.box(P.blue, 0.16, 0.12, 0.08, -0.62, 0.97, -0.36, 0, { c: 0.02 }); b.cyl(P.chrome, 0.012, 0.22, -0.62, 0.96, -0.44, 'x', 10);
    b.box(P.red, 0.4, 0.2, 0.22, 0.35, 1.0, 0.06, 0.2, { c: 0.02 });
  });
  // 移动工具车
  b.at(cx(43.2), 0, cz(26.3), 0.25, () => {
    b.box(P.red, 0.72, 0.72, 0.46, 0, 0.5, 0, 0, { c: 0.015 });
    for (let i = 0; i < 5; i++) { b.box(P.red, 0.66, 0.11, 0.012, 0, 0.24 + i * 0.13, 0.236, 0, { c: 0.004 }); b.box(P.chrome, 0.5, 0.014, 0.02, 0, 0.28 + i * 0.13, 0.248); }
    b.box(P.black, 0.74, 0.03, 0.48, 0, 0.875, 0, 0, { c: 0.01 });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.cyl(P.black, 0.06, 0.04, sx * 0.3, 0.06, sz * 0.17, 'x', 16);
    b.rod(P.chrome, [-0.42, 0.8, -0.18], [-0.42, 0.8, 0.18], 0.014, 10);
  });
  const sg = signMesh([{ t: '设备维修区', size: 84, weight: 800 }, { t: 'MAINTENANCE', size: 42, color: '#ffc233', weight: 600 }], 2.0, 0.62, { w: 512, bg: '#23303c', bar: '#f2b705' });
  sg.position.set(cx(44.9), 2.5, cz(28) + 0.5);
  sg.rotation.y = Math.PI;
  scene.add(sg);
  for (const s of [-1, 1]) b.box(P.steelGrey, 0.05, 2.8, 0.05, cx(44.9) + s * 0.92, 1.4, cz(28) + 0.53, 0, { c: 0.006 });
}

// 电动平衡重叉车
function forklift(scene, x, z, yaw) {
  const g = solid(bakeOnce('forklift', (b) => { // 前方 +z
    const Y = P.rackOrange, D = P.anthracite;
    b.side(D, fillet([[-1.0, 0.14], [0.72, 0.14], [0.72, 0.42], [0.45, 0.52], [-0.4, 0.52], [-1.0, 0.45]], 0.05, 5), 0, 1.02, { bevel: 0.02 });
    b.side(Y, fillet([[-1.14, 0.3, 0.12], [-0.2, 0.3], [-0.2, 0.78], [-0.36, 0.95, 0.1], [-0.98, 1.0, 0.14], [-1.2, 0.7, 0.12]], 0.05, 7), 0, 1.06, { bevel: 0.05 });
    b.side(Y, fillet([[0.3, 0.45], [0.72, 0.42], [0.66, 1.0, 0.08], [0.5, 1.12, 0.06], [0.4, 1.0]], 0.04, 5), 0, 0.98, { bevel: 0.03 });
    b.box(P.black, 0.94, 0.03, 0.55, 0, 0.53, 0.08, 0, { c: 0.008 });
    // 座椅
    b.box(P.black, 0.48, 0.12, 0.46, 0, 1.04, -0.55, 0, { c: 0.04 }); b.box(P.black, 0.46, 0.55, 0.12, 0, 1.36, -0.8, 0, { c: 0.05, rx: -0.14 });
    b.rod(P.black, [0, 1.0, 0.42], [0, 1.24, 0.24], 0.022, 10);
    b.put(once('wheelRing', () => new THREE.TorusGeometry(0.16, 0.014, 8, 28)), P.black, 0, 1.25, 0.235, -0.95);
    for (let i = 0; i < 3; i++) b.rod(P.black, [0.28 + i * 0.05, 1.05, 0.45], [0.28 + i * 0.05, 1.22, 0.4], 0.008, 6);
    // 护顶架
    for (const s of [-1, 1]) b.put(pipe([[s * 0.46, 0.95, 0.6], [s * 0.46, 2.1, 0.38], [s * 0.44, 2.14, -0.75], [s * 0.46, 0.98, -0.98]], 0.032, { radial: 10, bend: 0.12 }), D);
    for (let i = 0; i < 6; i++) b.box(D, 0.9, 0.03, 0.05, 0, 2.13, 0.3 - i * 0.19, 0, { c: 0.008 });
    b.cyl(paint(0xffa000, 0.3, 0, 'paint', 1.2), 0.045, 0.08, 0.3, 2.19, -0.7, 'y', 18);
    for (const s of [-1, 1]) { b.box(P.black, 0.1, 0.1, 0.06, s * 0.38, 2.02, 0.44, 0, { c: 0.015 }); b.box(P.glowWhite, 0.08, 0.08, 0.01, s * 0.38, 2.02, 0.475, 0, { c: 0.004, cast: false }); }
    // 门架
    for (const s of [-1, 1]) {
      b.box(P.steelDark, 0.08, 2.1, 0.12, s * 0.33, 1.15, 0.86, 0, { c: 0.008 });
      b.box(P.steelGrey, 0.06, 2.05, 0.08, s * 0.25, 1.16, 0.88, 0, { c: 0.006 });
      b.cyl(P.chrome, 0.028, 1.5, s * 0.2, 1.2, 0.8, 'y', 14);
      // 货叉
      b.side(P.steelDark, fillet([[1.0, 0.62], [1.04, 0.62], [1.05, 0.16, 0.03], [2.15, 0.125], [2.15, 0.11], [1.0, 0.1, 0.03]], 0.004, 3), s * 0.24, 0.12, { bevel: 0.004 });
      b.rod(P.cable, [s * 0.06, 0.6, 0.93], [s * 0.06, 2.1, 0.93], 0.012, 6);
    }
    for (const y of [0.3, 1.2, 2.16]) b.box(P.steelDark, 0.72, 0.08, 0.08, 0, y, 0.84, 0, { c: 0.01 });
    for (const y of [0.24, 0.56]) b.box(P.steelDark, 0.95, 0.08, 0.05, 0, y, 0.985, 0, { c: 0.01 });
    for (let i = 0; i < 7; i++) b.box(P.steelDark, 0.03, 0.75, 0.03, -0.42 + i * 0.14, 0.95, 0.985, 0, { c: 0.004 });
    b.box(P.steelDark, 0.9, 0.04, 0.03, 0, 1.33, 0.985);
    // 轮
    for (const s of [-1, 1]) {
      for (const [zz, r, w] of [[0.56, 0.31, 0.2], [-0.78, 0.25, 0.16]]) {
        b.cyl(P.rubber, r, w, s * 0.46, r, zz, 'x', 30, { c: 0.03 });
        b.cyl(Y, r * 0.55, w + 0.02, s * 0.46, r, zz, 'x', 24, { c: 0.01 });
        for (let i = 0; i < 6; i++) b.bolt(P.galv, s * (0.46 + w / 2 + 0.012), r + Math.sin(i * 1.047) * r * 0.32, zz + Math.cos(i * 1.047) * r * 0.32, 'x', 0.016);
      }
    }
    b.box(P.black, 0.006, 0.12, 0.42, 0.535, 0.75, -0.65, 0, { c: 0.002, cast: false }); b.box(P.black, 0.006, 0.12, 0.42, -0.535, 0.75, -0.65, 0, { c: 0.002, cast: false });
  }), scene);
  g.position.set(x, 0, z);
  g.rotation.y = yaw;
}

// ================================================================ 消防、急救、垃圾分类、公告板
function fire(scene, b) {
  const wall = (x, z, ry, fn) => b.at(x, 0, z, ry, fn); // +z 朝室内
  const spots = [[-HW + 0.12, cz(11.2), Math.PI / 2], [-HW + 0.12, cz(21.6), Math.PI / 2], [HW - 0.12, cz(21.6), -Math.PI / 2], [cx(10.4), HD - 0.12, Math.PI], [cx(28.4), HD - 0.12, Math.PI], [cx(29), -HD + 0.12, 0]];
  for (const [x, z, ry] of spots) wall(x, z, ry, () => {
    b.box(P.red, 0.75, 0.95, 0.22, 0, 1.15, 0.11, 0, { c: 0.012 });
    b.box(P.glossBlack, 0.55, 0.5, 0.01, 0, 1.24, 0.224, 0, { c: 0.004 });
    b.box(P.white, 0.55, 0.12, 0.008, 0, 0.84, 0.224, 0, { c: 0.002 });
    for (const s of [-0.7, 0.62]) {
      b.put(revolve([[0, 0.12], [0.075, 0.12], [0.08, 0.15], [0.08, 0.5], [0.06, 0.57], [0.025, 0.6], [0.025, 0.65], [0, 0.65]], 22), P.red, s, 0, 0.14);
      b.box(P.black, 0.03, 0.03, 0.13, s, 0.675, 0.16); b.put(pipe([[s + 0.03, 0.62, 0.14], [s + 0.12, 0.55, 0.16], [s + 0.09, 0.25, 0.18]], 0.012, { curve: true, radial: 7 }), P.black);
      b.box(P.white, 0.09, 0.13, 0.004, s, 0.36, 0.221, 0, { cast: false });
      b.box(P.steelDark, 0.22, 0.12, 0.24, s, 0.06, 0.14, 0, { c: 0.01 });
    }
  });
  // 分类垃圾桶
  [P.blue, P.green, P.midGrey, P.red].forEach((p, i) => {
    const x = cx(13.6 + i * 0.46), z = HD - 0.42;
    b.plan(p, rrect(0.46, 0.44, 0.05, 5, x, z), 0.05, 0.82, { bevel: 0.015 });
    b.plan(P.anthracite, rrect(0.49, 0.47, 0.05, 5, x, z), 0.82, 0.88, { bevel: 0.012 });
    b.box(P.white, 0.2, 0.2, 0.004, x, 0.55, z - 0.222, 0, { cast: false });
  });
  // 安全出口灯箱
  for (const [x, z, ry] of [[-HW + 0.16, cz(9.8), Math.PI / 2], [cx(14.6), HD - 0.14, Math.PI], [cx(32), HD - 0.14, Math.PI], [cx(27.6), -HD + 0.14, 0]]) {
    const s = signMesh([{ t: '安全出口  EXIT', size: 66, weight: 800 }], 1.3, 0.32, { w: 512, bg: '#0f8a45', glow: 1.1 });
    s.position.set(x, 3.0, z);
    s.rotation.y = ry;
    scene.add(s);
  }
  // 5S 看板
  const board = canvasTex(1024, 560, (c, w, h) => {
    c.fillStyle = '#f4f6f7'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#16314f'; c.fillRect(0, 0, w, 92);
    c.fillStyle = '#fff'; c.font = '800 52px "Microsoft YaHei"'; c.fillText('精益生产看板', 34, 64);
    ['整理', '整顿', '清扫', '清洁', '素养', '安全'].forEach((t, i) => { const x = 34 + (i % 3) * 328, y = 122 + ((i / 3) | 0) * 214; c.fillStyle = ['#1c62b8', '#1f8a4c', '#e85f10'][i % 3]; c.fillRect(x, y, 300, 46); c.fillStyle = '#fff'; c.font = '700 32px "Microsoft YaHei"'; c.fillText(t, x + 16, y + 35); c.fillStyle = '#c4ccd2'; for (let k = 0; k < 4; k++) c.fillRect(x, y + 64 + k * 30, 300 - (k * 53) % 120, 12); });
  });
  for (const px of [cx(20.2), cx(35.5)]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.2), new THREE.MeshStandardMaterial({ map: board, roughness: 0.5 }));
    m.position.set(px, 1.75, HD - 0.1);
    m.rotation.y = Math.PI;
    scene.add(m);
    b.box(P.alu, 2.3, 1.3, 0.04, px, 1.75, HD - 0.075, 0, { c: 0.008 });
  }
}
