// 东北角两层中控楼：一层设备间 + 楼梯，二层玻璃幕墙调度大厅（大屏墙、弧形控制台、会议室）
// 俯视时二层顶板淡出，可直接看到室内
import * as THREE from 'three';
import { CELL, WORLD_W, WORLD_D, OFFICE } from '../config.js';
import { cx, cz } from '../core/grid.js';
import { Batcher, bakeOnce, solid } from '../core/batcher.js';
import { P, paint } from '../core/paint.js';
import { fillet, once, pipe, prism, revolve, rrect } from '../core/geo.js';
import { M, signMesh, canvasTex, screenMat } from '../core/materials.js';
import { Cut } from './building.js';
import { Person } from './people.js';

export const crew = [];

export function chair(b, x, z, ry) {
  b.at(x, b.oy || 0, z, ry, () => {
    for (let i = 0; i < 5; i++) { const a = i * 1.2566; b.beam(P.black, [0, 0.08, 0], [Math.cos(a) * 0.28, 0.06, Math.sin(a) * 0.28], 0.035, 0.03); b.cyl(P.black, 0.028, 0.03, Math.cos(a) * 0.28, 0.028, Math.sin(a) * 0.28, 'x', 10); }
    b.cyl(P.chrome, 0.025, 0.34, 0, 0.25, 0, 'y', 12);
    b.plan(P.anthracite, rrect(0.48, 0.46, 0.1, 5), 0.42, 0.5, { bevel: 0.025 });
    b.put(backGeo(), P.anthracite, 0, 0.82, -0.23, -0.12);
    for (const s of [-1, 1]) { b.box(P.black, 0.05, 0.03, 0.26, s * 0.27, 0.68, 0.0, 0, { c: 0.01 }); b.box(P.black, 0.03, 0.2, 0.03, s * 0.27, 0.58, 0); }
  });
}
const backGeo = () => once('chairBackG', () => prism(rrect(0.44, 0.56, 0.1, 6), 0.06, { bevel: 0.02 }));

export function buildOffice(scene) {
  const x0 = cx(OFFICE.c0) - CELL / 2 + 0.15, x1 = WORLD_W / 2 - 0.1;
  const z0 = -WORLD_D / 2 + 0.1, z1 = cz(OFFICE.r1) + CELL / 2 - 0.55;
  const W = x1 - x0, D = z1 - z0, xc = (x0 + x1) / 2, zc = (z0 + z1) / 2;
  const F = 3.7, F2 = F + 3.5;
  const b = new Batcher();
  const carpet = paint(0x39434d, 0.95, 0, 'fiber'), woodP = paint(0x9a774d, 0.5, 0, 'fiber');

  // ---- 一层外墙：深浅金属幕墙板 + 横向长窗 ----
  const facade = (len, x, z, ry, door) => b.at(x, 0, z, ry, () => {
    const n = Math.round(len / 1.5), p = len / n;
    b.box(P.anthracite, len, 0.2, 0.24, 0, 0.1, 0);
    for (let i = 0; i < n; i++) {
      const u = -len / 2 + (i + 0.5) * p;
      if (door === i) {
        b.box(P.anthracite, p, F - 2.5, 0.2, u, 2.5 + (F - 2.5) / 2, 0, 0, { c: 0.01 });
        b.box(P.glossBlack, p - 0.12, 2.25, 0.05, u, 1.32, 0.02, 0, { c: 0.01 });
        for (const s of [-1, 1]) b.box(P.steelGrey, 0.06, 2.3, 0.14, u + s * (p / 2 - 0.03), 1.35, 0.02);
        b.rod(P.chrome, [u - 0.1, 0.9, 0.09], [u - 0.1, 1.7, 0.09], 0.016, 10);
        continue;
      }
      b.box(P.white, p - 0.015, 0.95, 0.2, u, 0.68, 0, 0, { c: 0.012 });
      b.box(P.tinted, p - 0.05, 1.45, 0.06, u, 1.9, 0.02, 0, { c: 0.008 });
      b.box(P.anthracite, 0.05, 1.5, 0.16, u - p / 2, 1.9, 0.02, 0, { c: 0.006 });
      b.box(P.white, p - 0.015, F - 2.68, 0.2, u, 2.66 + (F - 2.68) / 2, 0, 0, { c: 0.012 });
    }
  });
  facade(W, xc, z1, 0, 9);
  facade(D, x0, zc, -Math.PI / 2, 2);

  // ---- 楼板、收边、灯槽 ----
  b.box(P.lightGrey, W + 0.5, 0.3, D + 0.5, xc - 0.15, F + 0.12, zc + 0.15, 0, { c: 0.02 });
  b.box(P.claddingDark, W + 0.56, 0.18, 0.04, xc - 0.15, F + 0.12, z1 + 0.42);
  b.box(P.claddingDark, 0.04, 0.18, D + 0.56, x0 - 0.42, F + 0.12, zc + 0.15);
  b.box(P.glowWhite, W, 0.015, 0.04, xc, F - 0.045, z1 + 0.24, 0, { c: 0.002 });
  const fy = F + 0.275;
  b.box(carpet, W - 0.1, 0.02, D - 0.1, xc, fy, zc, 0, { c: 0 });

  // ---- 二层幕墙 ----
  const gz = z1 + 0.18, gx = x0 - 0.18;
  for (let i = 0, n = Math.round(W / 1.56); i <= n; i++) b.box(P.anthracite, 0.06, F2 - F - 0.25, 0.12, x0 + (i * W) / n - 0.1 * (i === 0), (F + F2) / 2 + 0.12, gz, 0, { c: 0.006 });
  for (let i = 0, n = Math.round(D / 1.56); i <= n; i++) b.box(P.anthracite, 0.12, F2 - F - 0.25, 0.06, gx, (F + F2) / 2 + 0.12, z0 + (i * D) / n, 0, { c: 0.006 });
  for (const y of [F + 0.32, F + 1.3]) { b.box(P.anthracite, W + 0.2, 0.05, 0.08, xc, y, gz); b.box(P.anthracite, 0.08, 0.05, D + 0.2, gx, y, zc); }
  for (const [w, x, z, ry] of [[W + 0.2, xc, gz, 0], [D + 0.2, gx, zc, -Math.PI / 2]]) {
    const g = new THREE.Mesh(new THREE.PlaneGeometry(w, F2 - F - 0.3), M.glass);
    g.position.set(x, (F + F2) / 2 + 0.12, z);
    g.rotation.y = ry;
    scene.add(g);
  }

  // ---- 顶板（可剖切）----
  const roof = new Cut(scene, (p) => p.y < F2 + 0.6);
  roof.b.box(P.white, W + 0.9, 0.26, D + 0.9, xc - 0.25, F2 + 0.18, zc + 0.25, 0, { c: 0.03 });
  roof.b.box(P.claddingDark, W + 0.96, 0.2, 0.04, xc - 0.25, F2 + 0.18, z1 + 0.71);
  roof.b.box(P.claddingDark, 0.04, 0.2, D + 0.96, x0 - 0.71, F2 + 0.18, zc + 0.25);
  for (let i = 0; i < 6; i++) roof.b.box(P.glowWhite, 0.09, 0.02, D - 2, x0 + 1.6 + i * (W - 3.2) / 5, F2 + 0.045, zc, 0, { c: 0.002 });
  // 屋顶空调机组
  for (const dx of [-5, 0.5, 5.5]) roof.b.at(xc + dx, F2 + 0.31, zc - 1.5, 0, (r) => {
    r.box(P.lightGrey, 2.2, 1.0, 1.2, 0, 0.58, 0, 0, { c: 0.03 });
    for (const s of [-1, 1]) { r.cyl(P.black, 0.42, 0.04, s * 0.52, 1.09, 0, 'y', 30); r.cyl(P.steelGrey, 0.1, 0.05, s * 0.52, 1.11, 0, 'y', 18); for (let k = 0; k < 6; k++) r.box(P.steelGrey, 0.8, 0.01, 0.014, s * 0.52, 1.12, 0, k * 0.52, { c: 0, cast: false }); }
    for (let k = 0; k < 12; k++) r.box(P.midGrey, 2.0, 0.02, 0.02, 0, 0.25 + k * 0.06, 0.605, 0, { c: 0.003, cast: false });
  });
  const sign = signMesh([{ t: '中央控制室', size: 96, weight: 800 }, { t: 'FLEET CONTROL CENTER', size: 40, color: '#8fd6ff', weight: 600 }], 5.2, 1.0, { w: 1024, bg: '#0f2236', bar: '#f06a08', glow: 0.5 });
  sign.position.set(xc - 4.3, F - 0.28, z1 + 0.455);
  scene.add(sign);
  roof.done();

  // ---- 调度大厅 ----
  const room = new Batcher();
  const px = x0 + W * 0.68; // 会议室隔断
  const hx = (x0 + px) / 2;
  room.box(P.anthracite, px - x0 - 0.2, 3.1, 0.12, hx, fy + 1.55, z0 + 0.35, 0, { c: 0.02 });
  const wallTex = canvasTex(2048, 560, (c, w, h) => paintVideoWall(c, w, h));
  const vw = new THREE.Mesh(new THREE.PlaneGeometry(9.6, 2.62), screenMat(wallTex, 1.25));
  vw.position.set(hx, fy + 1.72, z0 + 0.42);
  scene.add(vw);
  const deskTex = [0, 1, 2].map((k) => canvasTex(256, 144, (c, w, h) => paintDesk(c, w, h, k)));
  const scrG = once('deskScr', () => new THREE.PlaneGeometry(0.56, 0.32));
  const scrM = deskTex.map((t) => screenMat(t, 1.15));
  const deskG = bakeOnce('ctrlDesk', (d) => { // 操作员面向 -z
    d.plan(P.white, fillet([[-0.98, -0.38], [0.98, -0.38], [0.9, 0.42, 0.1], [-0.9, 0.42, 0.1]], 0.04, 4), 0.71, 0.75, { bevel: 0.01 });
    d.box(P.anthracite, 1.8, 0.62, 0.04, 0, 0.4, -0.3);
    for (const s of [-1, 1]) d.box(P.anthracite, 0.05, 0.72, 0.62, s * 0.88, 0.36, 0.0);
    d.box(P.glowBlue, 1.7, 0.012, 0.012, 0, 0.69, -0.33, 0, { c: 0.001, cast: false });
    for (const s of [-1, 0, 1]) d.at(s * 0.6, 0.75, -0.16 + Math.abs(s) * 0.07, -s * 0.28, () => {
      d.box(P.black, 0.6, 0.355, 0.03, 0, 0.35, 0, 0, { c: 0.008 });
      d.box(P.steelGrey, 0.05, 0.2, 0.03, 0, 0.12, -0.03); d.box(P.steelGrey, 0.24, 0.012, 0.16, 0, 0.006, -0.02);
    });
    d.box(P.black, 0.44, 0.018, 0.14, 0, 0.76, 0.18, 0, { c: 0.004 });
    d.box(P.black, 0.06, 0.02, 0.1, 0.32, 0.76, 0.2, 0, { c: 0.008 });
    d.cyl(P.white, 0.035, 0.09, -0.62, 0.795, 0.22, 'y', 16);
  });
  let k = 0;
  room.oy = fy;
  for (const [row, n, z] of [[0, 4, z0 + 4.3], [1, 5, z0 + 7.0]]) for (let i = 0; i < n; i++) {
    const u = i - (n - 1) / 2, a = u * -0.09;
    const x = hx + u * 2.12, zz = z - u * u * 0.09;
    const g = solid(deskG, scene);
    g.position.set(x, fy, zz);
    g.rotation.y = a;
    for (const s of [-1, 0, 1]) {
      const m = new THREE.Mesh(scrG, scrM[(i + s + row + 3) % 3]);
      m.position.set(s * 0.6 + Math.sin(-s * 0.28) * 0.0165, 1.1, -0.16 + Math.abs(s) * 0.07 + Math.cos(s * 0.28) * 0.0165);
      m.rotation.y = -s * 0.28;
      g.add(m);
    }
    const sx = x + Math.sin(a) * 0.78, sz = zz + Math.cos(a) * 0.78;
    chair(room, sx, sz, Math.PI + a);
    if ((i * 3 + row) % 4 !== 1) crew.push(new Person(scene, 3 + k++, { office: true, pose: 'sit', x: sx, y: fy, z: sz - 0.06, yaw: Math.PI + a }));
  }
  crew.push(new Person(scene, 11, { office: true, pose: 'tablet', x: hx - 3.6, y: fy, z: z0 + 2.4, yaw: 2.6 }));
  // ---- 会议室 ----
  const mx = (px + x1) / 2;
  for (let i = 0; i <= 6; i++) room.box(P.anthracite, 0.05, 2.9, 0.05, px, fy + 1.45, z0 + 0.4 + i * (D - 0.6) / 6);
  room.box(P.anthracite, 0.06, 0.06, D - 0.5, px, fy + 2.9, zc);
  const pg = new THREE.Mesh(new THREE.PlaneGeometry(D - 0.6, 2.8), M.glass);
  pg.position.set(px, fy + 1.45, zc); pg.rotation.y = Math.PI / 2;
  scene.add(pg);
  room.at(mx, fy, zc - 0.3, 0, () => {
    room.plan(woodP, rrect(1.5, 4.4, 0.5, 8), 0.71, 0.76, { bevel: 0.012 });
    for (const s of [-1, 1]) room.box(P.anthracite, 0.5, 0.7, 0.12, 0, 0.36, s * 1.3, 0, { c: 0.02 });
    for (let i = 0; i < 4; i++) room.box(P.steelGrey, 0.22, 0.012, 0.32, i % 2 ? 0.4 : -0.4, 0.768, -1.4 + i * 0.9, 0.2 * i, { c: 0.003 });
  });
  for (let i = 0; i < 4; i++) for (const s of [-1, 1]) chair(room, mx + s * 1.12, zc - 1.8 + i * 1.02, -s * Math.PI / 2);
  room.box(P.black, 2.3, 1.32, 0.05, mx, fy + 1.7, z0 + 0.3, 0, { c: 0.01 });
  const tv = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.22), scrM[1]);
  tv.position.set(mx, fy + 1.7, z0 + 0.33);
  scene.add(tv);
  // 绿植
  for (const [x, z] of [[x0 + 0.7, z1 - 0.5], [px - 0.6, z1 - 0.5], [px + 0.6, z0 + 0.9]]) room.at(x, fy, z, 0, () => {
    room.put(once('pot', () => revolve([[0, 0], [0.15, 0], [0.2, 0.42], [0.17, 0.42], [0.16, 0.38], [0, 0.38]], 22)), P.white);
    for (let i = 0; i < 16; i++) {
      const a = i * 2.4, r = 0.18 + (i % 5) * 0.06, h = 0.75 + (i % 4) * 0.2;
      room.put(pipe([[0, 0.36, 0], [Math.cos(a) * r * 0.4, 0.36 + h * 0.6, Math.sin(a) * r * 0.4], [Math.cos(a) * r, 0.36 + h, Math.sin(a) * r]], 0.012, { curve: true, radial: 4, seg: 2 }), i % 2 ? P.leaf : P.leafB);
      room.put(once('leafBlade', () => { const g = prism(fillet([[0, -0.16], [0.055, 0], [0, 0.2], [-0.055, 0]], 0.02, 3), 0.006, { bevel: 0.002 }); return g; }), i % 2 ? P.leaf : P.leafB, Math.cos(a) * r * 1.1, 0.36 + h, Math.sin(a) * r * 1.1, 0.5, -a + Math.PI / 2, 0);
    }
  });
  room.flush(scene);

  // ---- 外挂钢楼梯 ----
  const N = 20, rise = (F + 0.27) / N, run = 0.28, sx = x0 - 1.02, sz = z1 - 0.4;
  for (let i = 0; i < N; i++) {
    b.box(P.steelGrey, 1.05, 0.035, 0.29, sx, rise * (i + 1) - 0.02, sz - i * run, 0, { c: 0.005 });
    b.box(P.safetyYellow, 1.05, 0.037, 0.03, sx, rise * (i + 1) - 0.0195, sz - i * run + 0.133, 0, { c: 0.004, cast: false });
  }
  const top = [F + 0.27, sz - N * run];
  b.box(P.steelGrey, 1.4, 0.06, 1.3, sx + 0.1, F + 0.24, top[1] - 0.45, 0, { c: 0.008 });
  for (const s of [-1, 1]) {
    const x = sx + s * 0.55;
    b.beam(P.anthracite, [x, 0.02, sz + 0.2], [x, F + 0.14, top[1] + 0.1], 0.05, 0.26);
    b.put(pipe([[x, 0.0, sz + 0.14], [x, 1.0, sz + 0.14], [x, F + 1.27, top[1]], [x, F + 1.27, top[1] - 1.05]], 0.022, { radial: 10, bend: 0.12 }), P.safetyYellow);
    b.put(pipe([[x, 0.55, sz + 0.14], [x, F + 0.82, top[1]], [x, F + 0.82, top[1] - 1.05]], 0.014, { radial: 8, bend: 0.12 }), P.safetyYellow);
    for (let i = 2; i < N; i += 3) b.rod(P.safetyYellow, [x, rise * i, sz - i * run + 0.14], [x, rise * i + 1.0, sz - i * run + 0.14], 0.016, 8);
  }
  for (const dz of [0.1, -1.0]) for (const s of [-1, 1]) b.box(P.anthracite, 0.1, F + 0.2, 0.1, sx + s * 0.5, (F + 0.2) / 2, top[1] + dz - 0.0);
  b.flush(scene);
  return [roof];
}

function paintVideoWall(c, w, h) {
  c.fillStyle = '#050d16'; c.fillRect(0, 0, w, h);
  const t = (s, x, y, f, col) => { c.font = f; c.fillStyle = col; c.fillText(s, x, y); };
  const box = (x, y, a, b) => { c.fillStyle = '#0a1a2a'; c.fillRect(x, y, a, b); c.strokeStyle = '#174466'; c.lineWidth = 2; c.strokeRect(x, y, a, b); };
  // 中央：厂区平面 + AMR 点位
  box(520, 20, 1008, 520);
  t('厂区实时态势', 544, 60, '700 30px "Microsoft YaHei"', '#dff2ff');
  c.strokeStyle = '#1f5f8c';
  for (let i = 0; i < 4; i++) { c.fillStyle = '#12466e'; c.fillRect(800 + i * 66, 90, 44, 200); }
  for (let i = 0; i < 6; i++) { c.fillStyle = '#134d3b'; c.fillRect(600 + i * 130, 400, 96, 110); }
  c.strokeStyle = 'rgba(56,208,255,0.55)'; c.lineWidth = 3;
  for (let i = 0; i < 9; i++) { c.beginPath(); const x = 570 + Math.random() * 850, y = 310 + Math.random() * 60; c.moveTo(x, y); c.lineTo(x + 90 - Math.random() * 180, y); c.lineTo(x + 90 - Math.random() * 180, y + 60); c.stroke(); }
  for (let i = 0; i < 16; i++) { c.fillStyle = ['#38d0ff', '#2fd57c', '#ffc233'][i % 3]; c.beginPath(); c.arc(570 + Math.random() * 900, 306 + Math.random() * 80, 9, 0, 7); c.fill(); }
  for (const [x, title, col] of [[20, '产线稼动', '#2fd57c'], [1548, 'AMR 车队', '#38d0ff']]) {
    box(x, 20, 480, 250); box(x, 290, 480, 250);
    t(title, x + 22, 60, '700 30px "Microsoft YaHei"', '#dff2ff');
    for (let i = 0; i < 12; i++) { const v = 50 + Math.random() * 120; c.fillStyle = col; c.globalAlpha = 0.85; c.fillRect(x + 24 + i * 37, 250 - v, 24, v); c.globalAlpha = 1; }
    t(title === '产线稼动' ? '92.4%' : '16 / 16', x + 24, 390, '800 76px "Segoe UI"', col);
    c.strokeStyle = '#ffc233'; c.lineWidth = 4; c.beginPath();
    for (let i = 0; i < 24; i++) c.lineTo(x + 24 + i * 19, 500 - 35 * Math.sin(i * 0.5) - Math.random() * 20);
    c.stroke();
  }
}
function paintDesk(c, w, h, k) {
  c.fillStyle = ['#071521', '#0a1a14', '#160f1e'][k]; c.fillRect(0, 0, w, h);
  c.fillStyle = '#123047'; c.fillRect(0, 0, w, 16);
  for (let i = 0; i < 7; i++) { c.fillStyle = ['#38d0ff', '#2fd57c', '#ffc233'][(i + k) % 3]; c.globalAlpha = 0.8; c.fillRect(10, 26 + i * 16, 40 + Math.random() * 70, 8); }
  c.globalAlpha = 1; c.strokeStyle = ['#38d0ff', '#2fd57c', '#ff7ab6'][k]; c.lineWidth = 3; c.beginPath();
  for (let i = 0; i < 14; i++) c.lineTo(136 + i * 8.5, 120 - Math.random() * 80);
  c.stroke();
}
