// 立式加工中心外观模型。局部坐标：前面板 z=0，机身向 +z，操作者/机器人在 -z 侧
import * as THREE from 'three';
import { fillet, rrect, revolve, pipe, once } from '../core/geo.js';
import { P, mulberry } from '../core/paint.js';
import { M, lightMat, canvasTex, screenMat, decal } from '../core/materials.js';
import { bakeOnce, solid } from '../core/batcher.js';

export const MACH = { W: 3.5, D: 2.6, H: 2.65, DOOR_W: 1.4, TABLE_Y: 1.02, CHUCK_IN: 0.95 };
const { W, D, H, DOOR_W, TABLE_Y, CHUCK_IN } = MACH;
const HW = W / 2, DW = DOOR_W / 2, SILL = 0.87;

const shellGeo = () => bakeOnce('cncShell', (b) => {
  // ---- 底座与调平脚 ----
  b.plan(P.anthracite, fillet([[-HW + 0.05, 0.08], [HW - 0.05, 0.08], [HW - 0.05, D - 0.05], [-HW + 0.05, D - 0.05]], 0.05), 0.07, 0.34, { bevel: 0.015 });
  for (const x of [-1.5, -0.5, 0.5, 1.5]) for (const z of [0.2, D - 0.2]) {
    b.cyl(P.steelGrey, 0.07, 0.03, x, 0.015, z, 'y', 18);
    b.cyl(P.galv, 0.02, 0.06, x, 0.05, z, 'y', 8);
  }
  // ---- 罩壳：左右箱体（前角大圆弧）+ 门楣 + 后部 ----
  const y0 = 0.32, y1 = H;
  for (const s of [-1, 1]) {
    const pts = [[s * HW, 0.0, 0.2], [s * DW, 0.0, 0.015], [s * DW, D - 0.55, 0.02], [s * HW, D - 0.55, 0.02]];
    b.plan(P.white, fillet(pts, 0.02, 8), y0, y1, { bevel: 0.014 });
    // 前面深色饰面 + 观察窗
    const xc = s * (HW + DW) / 2 - s * 0.06;
    b.front(P.anthracite, rrect(0.78, 1.62, 0.05, 6, xc, 1.55), 0.0, 0.03, { bevel: 0.008 });
    b.front(P.glossBlack, rrect(0.62, 1.02, 0.05, 6, xc, 1.72), -0.012, 0.02, { bevel: 0.006 });
    b.front(P.steelGrey, rrect(0.66, 1.06, 0.06, 6, xc, 1.72), -0.008, 0.02, { bevel: 0.005, holes: [rrect(0.6, 1.0, 0.045, 6, xc, 1.72)] });
    // 检修小门 + 拉手 + 锁
    b.front(P.white, rrect(0.7, 0.36, 0.03, 5, xc, 0.56), -0.004, 0.024, { bevel: 0.005 });
    b.front(P.black, rrect(0.13, 0.034, 0.015, 5, xc, 0.67), -0.014, 0.012, { bevel: 0.002 });
    // 侧面：钣金分缝 + 百叶窗
    const sx = s * HW;
    for (const z of [0.72, 1.42]) b.box(P.midGrey, 0.004, y1 - y0 - 0.06, 0.008, sx, (y0 + y1) / 2, z, 0, { c: 0, cast: false });
    b.box(P.navy, 0.008, 0.07, D - 0.85, sx, H - 0.32, (D - 0.55) / 2 + 0.1, 0, { c: 0.001, cast: false });
    b.side(P.anthracite, rrect(0.5, 0.42, 0.02, 4, 1.72, 0.72), sx, 0.012, { bevel: 0.003 });
    for (let i = 0; i < 9; i++) b.box(P.steelDark, 0.02, 0.014, 0.44, sx + s * 0.007, 0.56 + i * 0.04, 1.72, 0, { rz: s * 0.5, c: 0.002, cast: false });
    b.side(P.white, rrect(0.56, 1.5, 0.02, 4, 0.36, 1.45), sx, 0.014, { bevel: 0.004 });
    b.box(P.black, 0.022, 0.16, 0.026, sx + s * 0.012, 1.45, 0.58, 0, { c: 0.006 });
  }
  // 门楣：前倾造型 + 品牌深色带
  b.side(P.white, fillet([[0.0, H], [0, 2.3], [0.1, 2.24], [0.55, 2.24], [0.55, H]], 0.015, 4), 0, DOOR_W + 0.04, { bevel: 0.01 });
  b.front(P.anthracite, rrect(W - 0.5, 0.2, 0.03, 5, 0, H - 0.155), -0.004, 0.03, { bevel: 0.006 });
  // 门槛裙板 + 踏板
  b.front(P.white, rrect(DOOR_W + 0.02, SILL - 0.34, 0.01, 2, 0, (SILL + 0.33) / 2), 0.02, 0.06, { bevel: 0.006 });
  b.box(P.steelGrey, DOOR_W, 0.02, 0.3, 0, SILL - 0.005, 0.16, 0, { c: 0.004 });
  // 门导轨
  for (const y of [SILL + 0.005, 2.225]) b.box(P.steelGrey, W - 0.35, 0.035, 0.05, 0, y, -0.05, 0, { c: 0.004 });

  // ---- 顶盖：分块盖板、检修口、管线（俯视角度的主要细节）----
  b.box(P.offWhite, W - 0.06, 0.03, D - 0.6, 0, H - 0.005, (D - 0.55) / 2 + 0.02, 0, { c: 0.008 });
  for (const x of [-0.72, 0.72]) b.box(P.midGrey, 0.008, 0.004, D - 0.7, x, H + 0.0115, (D - 0.55) / 2, 0, { c: 0, cast: false });
  b.plan(P.lightGrey, rrect(0.7, 0.6, 0.04, 4, -1.2, 0.8), H + 0.008, H + 0.03, { bevel: 0.006 });
  for (const s of [-1, 1]) b.box(P.black, 0.12, 0.02, 0.025, -1.2 + s * 0.2, H + 0.04, 0.8, 0, { c: 0.005 });
  // 立柱罩（Z 轴箱）与风琴护罩
  b.plan(P.white, rrect(1.05, 1.0, 0.06, 5, 0, 1.45), H, H + 0.42, { bevel: 0.03 });
  b.plan(P.anthracite, rrect(0.8, 0.12, 0.02, 3, 0, 0.93), H + 0.08, H + 0.34, { bevel: 0.006 });
  for (let i = 0; i < 6; i++) b.box(P.black, 0.7, 0.012, 0.02, 0, H + 0.12 + i * 0.036, 0.868, 0, { c: 0, cast: false });
  b.cyl(P.black, 0.13, 0.02, 0, H + 0.43, 1.5, 'y', 28);
  b.cyl(P.steelGrey, 0.045, 0.03, 0, H + 0.44, 1.5, 'y', 18);
  // 油雾收集器 + 风管
  b.at(1.18, H, 1.35, 0, () => {
    b.box(P.steelGrey, 0.5, 0.05, 0.5, 0, 0.035, 0);
    b.put(revolve([[0, 0.05], [0.2, 0.05], [0.205, 0.07], [0.205, 0.38], [0.19, 0.42], [0.12, 0.46], [0.12, 0.52], [0, 0.52]], 32), P.lightGrey);
    b.cyl(P.steelDark, 0.21, 0.03, 0, 0.2, 0, 'y', 32);
    b.cyl(P.blue, 0.207, 0.05, 0, 0.3, 0, 'y', 32);
    b.put(pipe([[0, 0.3, -0.2], [0, 0.3, -0.46], [0, 0.02, -0.46]], 0.075, { radial: 16, bend: 0.14, seg: 7 }), P.galv);
  });
  // 线缆桥与管束
  b.box(P.galv, 0.16, 0.06, 1.5, -0.62, H + 0.04, 1.25, 0, { c: 0.004 });
  for (let i = 0; i < 3; i++) b.put(pipe([[-0.66 + i * 0.04, H + 0.08, 0.6], [-0.66 + i * 0.04, H + 0.08, 1.9], [-0.66 + i * 0.04, H + 0.02, 2.12], [-0.66 + i * 0.04, 1.9, 2.14]], 0.014, { radial: 7, bend: 0.1 }), i === 1 ? P.blue : P.cable);
  for (const x of [-HW + 0.18, HW - 0.18]) for (const z of [0.25, 1.85]) b.put(pipe([[x - 0.035, H, z], [x - 0.035, H + 0.07, z], [x + 0.035, H + 0.07, z], [x + 0.035, H, z]], 0.011, { bend: 0.04, radial: 8 }), P.safetyYellow);

  // ---- 内腔 ----
  b.box(P.lightGrey, DOOR_W + 0.02, 1.9, 0.04, 0, 1.4, D - 0.62);
  b.side(P.steelGrey, fillet([[0.1, SILL - 0.02], [0.42, 0.62], [1.5, 0.62], [1.95, 0.9], [1.95, 0.55], [0.1, 0.55]], 0.01, 2), 0, DOOR_W, { bevel: 0 });
  // 十字工作台 + T 型槽
  b.box(P.castIron, 0.9, 0.2, 0.86, 0, 0.71, CHUCK_IN, 0, { c: 0.02 });
  b.box(P.brushed, 1.16, 0.07, 0.62, 0, 0.845, CHUCK_IN, 0, { c: 0.004 });
  for (let i = -2; i <= 2; i++) b.box(P.steelDark, 1.162, 0.012, 0.02, 0, 0.876, CHUCK_IN + i * 0.115, 0, { c: 0, cast: false });
  // 液压夹具
  b.box(P.steelGrey, 0.44, 0.07, 0.4, 0, 0.915, CHUCK_IN, 0, { c: 0.008 });
  b.box(P.chrome, 0.36, 0.068, 0.34, 0, TABLE_Y - 0.036, CHUCK_IN, 0, { c: 0.004 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    b.cyl(P.steelGrey, 0.026, 0.1, sx * 0.17, TABLE_Y - 0.01, CHUCK_IN + sz * 0.16, 'y', 14);
    b.box(P.steelDark, 0.06, 0.018, 0.026, sx * 0.15, TABLE_Y + 0.045, CHUCK_IN + sz * 0.16, 0, { c: 0.004 });
  }
  // 护板伸缩罩
  for (let i = 0; i < 5; i++) b.box(P.brushed, 1.1 - i * 0.02, 0.03, 0.12, 0, 0.8 + i * 0.012, CHUCK_IN + 0.38 + i * 0.1, 0, { c: 0.004 });
  // 立柱 + Z 轴直线导轨
  b.box(P.white, 0.86, 1.75, 0.34, 0, 1.5, D - 0.82, 0, { c: 0.02 });
  for (const s of [-1, 1]) b.box(P.chrome, 0.045, 1.4, 0.04, s * 0.24, 1.62, D - 1.0, 0, { c: 0.006 });
  // 斗笠式刀库
  b.at(-0.5, 1.95, 1.35, 0, () => {
    b.cyl(P.anthracite, 0.24, 0.05, 0, 0, 0, 'y', 36);
    b.cyl(P.safetyYellow, 0.1, 0.06, 0, 0.01, 0, 'y', 28);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2, x = Math.cos(a) * 0.205, z = Math.sin(a) * 0.205;
      b.cyl(P.chrome, 0.026, 0.06, x, -0.045, z, 'y', 14, { r2: 0.016 });
      b.cyl(P.steelGrey, 0.009 + (i % 4) * 0.004, 0.09 + (i % 3) * 0.025, x, -0.115, z, 'y', 10);
    }
  });
  // 冷却喷管
  for (const s of [-1, 1]) b.put(pipe([[s * 0.42, 2.2, 1.2], [s * 0.42, 1.85, 1.1], [s * 0.3, 1.68, 1.0]], 0.013, { curve: true, radial: 8 }), P.blue);

  // ---- 后部电柜 + 空调 + 液压站 ----
  b.plan(P.lightGrey, rrect(1.45, 0.52, 0.02, 3, -HW + 0.82, D - 0.26), 0.12, 2.2, { bevel: 0.01 });
  for (const x of [-HW + 0.46, -HW + 1.18]) {
    b.front(P.white, rrect(0.66, 1.9, 0.015, 3, x, 1.18), D + 0.002, 0.014, { bevel: 0.004 });
    b.box(P.black, 0.03, 0.2, 0.03, x + 0.24, 1.2, D + 0.018, 0, { c: 0.008 });
  }
  b.box(P.safetyYellow, 0.13, 0.115, 0.004, -HW + 0.36, 1.75, D + 0.011, 0, { cast: false });
  b.box(P.white, 0.44, 0.75, 0.2, -HW + 1.18, 1.35, D + 0.11, 0, { c: 0.02 });
  for (let i = 0; i < 8; i++) b.box(P.midGrey, 0.34, 0.012, 0.012, -HW + 1.18, 1.1 + i * 0.03, D + 0.212, 0, { c: 0, cast: false });
  b.cyl(P.black, 0.12, 0.012, -HW + 1.18, 1.53, D + 0.21, 'z', 28);
  b.box(P.galv, 0.12, 0.7, 0.1, -HW + 0.5, 2.53, D - 0.3, 0, { c: 0.004 });
  b.at(0.35, 0, D - 0.18, 0, () => {
    b.box(P.steelGrey, 0.62, 0.3, 0.42, 0, 0.25, 0, 0, { c: 0.012 });
    b.cyl(P.blue, 0.085, 0.3, 0, 0.56, 0, 'y', 24, { c: 0.02 });
    b.cyl(P.steelDark, 0.088, 0.04, 0, 0.73, 0, 'y', 24);
    b.box(P.steelGrey, 0.16, 0.12, 0.12, 0.2, 0.46, 0, 0, { c: 0.01 });
    for (let i = 0; i < 3; i++) b.put(pipe([[0.15 + i * 0.05, 0.5, 0.03], [0.15 + i * 0.05, 0.8, 0.02], [0.15 + i * 0.05, 0.95, -0.35]], 0.012, { radial: 7 }), P.cable);
    b.cyl(P.white, 0.035, 0.02, -0.2, 0.47, 0.17, 'z', 18);
  });

  // ---- 右侧排屑机 + 集屑车 ----
  const cx0 = HW + 0.25;
  b.side(P.lightGrey, fillet([[0.55, 0.14], [1.85, 0.14, 0.14], [D + 0.32, 1.02, 0.12], [D + 0.72, 1.02], [D + 0.72, 1.36], [D + 0.2, 1.36, 0.14], [1.7, 0.5, 0.14], [0.55, 0.5]], 0.015, 6), cx0, 0.42, { bevel: 0.01 });
  b.box(P.steelDark, 0.34, 0.02, 1.0, cx0, 0.505, 1.12, 0, { c: 0.003 });
  for (let i = 0; i < 9; i++) b.box(P.steelGrey, 0.34, 0.02, 0.02, cx0, 0.518, 0.68 + i * 0.11, 0, { c: 0.004, cast: false });
  b.cyl(P.midGrey, 0.07, 0.24, cx0 + 0.3, 1.2, D + 0.5, 'x', 22);
  b.box(P.steelGrey, 0.1, 0.16, 0.16, cx0 + 0.2, 1.2, D + 0.5, 0, { c: 0.02 });
  for (const z of [0.7, 1.6]) for (const s of [-1, 1]) b.box(P.steelDark, 0.04, 0.14, 0.05, cx0 + s * 0.17, 0.07, z);
  b.at(cx0 + 0.02, 0, D + 0.52, 0, () => {
    const out = [[-0.33, 0.78], [0.33, 0.78], [0.24, 0.16], [-0.24, 0.16]];
    b.front(P.green, fillet(out, 0.02, 3), -0.29, 0.02);
    b.front(P.green, fillet(out, 0.02, 3), 0.29, 0.02);
    for (const s of [-1, 1]) b.beam(P.green, [s * 0.24, 0.17, 0], [s * 0.33, 0.77, 0], 0.58, 0.02);
    b.box(P.green, 0.48, 0.02, 0.58, 0, 0.17, 0);
    b.box(P.green, 0.7, 0.03, 0.62, 0, 0.78, 0, 0, { c: 0.008 });
    b.box(P.steelDark, 0.6, 0.02, 0.54, 0, 0.788, 0);
    const rnd = mulberry(5);
    for (let i = 0; i < 70; i++) {
      const r = 0.012 + rnd() * 0.02;
      b.put(once('curl' + (i % 4), () => pipe(Array.from({ length: 7 }, (_, k) => [Math.cos(k * 1.3) * 0.02, k * 0.007, Math.sin(k * 1.3) * 0.02]), 0.0035, { curve: true, radial: 4, seg: 2 })), P.brushed,
        (rnd() - 0.5) * 0.5, 0.8 + rnd() * 0.05 * (1 + r), (rnd() - 0.5) * 0.44, rnd() * 3, rnd() * 3, rnd() * 3, { cast: false });
    }
    for (const x of [-0.18, 0.18]) for (const z of [-0.2, 0.2]) b.cyl(P.black, 0.06, 0.035, x, 0.06, z, 'x', 16);
  });

  // ---- 操作面板悬臂 ----
  b.put(pipe([[HW - 0.1, H - 0.25, 0.12], [HW - 0.05, H - 0.25, -0.24], [HW + 0.05, 2.0, -0.24]], 0.032, { radial: 14, bend: 0.12, seg: 7 }), P.lightGrey);
  b.cyl(P.steelDark, 0.05, 0.05, HW + 0.05, 2.0, -0.24, 'y', 20);
});

const panelGeo = () => bakeOnce('cncPanel', (b) => {
  b.front(P.anthracite, rrect(0.62, 0.84, 0.04, 6), 0.02, 0.1, { bevel: 0.014 });
  b.front(P.glossBlack, rrect(0.55, 0.36, 0.02, 5, 0, 0.18), -0.033, 0.01, { bevel: 0.003 });
  b.front(P.lightGrey, rrect(0.55, 0.36, 0.02, 5, 0, -0.21), -0.033, 0.01, { bevel: 0.003 });
  for (let r = 0; r < 4; r++) for (let c = 0; c < 8; c++) {
    b.box(r === 0 && c < 3 ? P.navy : P.white, 0.03, 0.024, 0.008, -0.235 + c * 0.04, -0.085 - r * 0.036, -0.041, 0, { c: 0.003, cast: false });
  }
  // 倍率旋钮、手轮、循环启动、急停
  for (const x of [0.13, 0.215]) { b.cyl(P.black, 0.026, 0.024, x, -0.11, -0.048, 'z', 20); b.box(P.white, 0.004, 0.02, 0.004, x, -0.1, -0.062, 0, { c: 0, cast: false }); }
  b.cyl(P.steelGrey, 0.055, 0.02, -0.17, -0.31, -0.046, 'z', 30);
  b.cyl(P.black, 0.047, 0.026, -0.17, -0.31, -0.05, 'z', 30);
  b.cyl(P.steelGrey, 0.01, 0.03, -0.145, -0.285, -0.07, 'z', 12);
  b.cyl(P.green, 0.018, 0.016, 0.0, -0.31, -0.044, 'z', 18);
  b.cyl(P.red, 0.018, 0.016, 0.055, -0.31, -0.044, 'z', 18);
  b.cyl(P.safetyYellow, 0.046, 0.01, 0.17, -0.3, -0.042, 'z', 26);
  b.put(revolve([[0, 0], [0.016, 0], [0.016, 0.014], [0.034, 0.02], [0.035, 0.03], [0.026, 0.038], [0, 0.04]], 24), P.red, 0.17, -0.3, -0.046, -Math.PI / 2);
  b.put(pipe([[-0.27, -0.44, 0.0], [-0.27, -0.47, -0.08], [0.27, -0.47, -0.08], [0.27, -0.44, 0]], 0.012, { radial: 10, bend: 0.05 }), P.steelGrey);
  b.box(P.steelDark, 0.14, 0.12, 0.1, 0, 0.4, 0.08, 0, { c: 0.02 });
});

const doorGeo = () => bakeOnce('cncDoor', (b) => { // 右扇；左扇旋转 180° 使用
  const w = DW + 0.03, h = 2.215 - SILL - 0.03;
  b.front(P.white, rrect(w, h, 0.03, 5), 0, 0.045, { bevel: 0.01, holes: [rrect(w - 0.2, h - 0.42, 0.05, 6, 0, 0.06)] });
  b.front(P.black, rrect(w - 0.17, h - 0.39, 0.06, 6, 0, 0.06), -0.018, 0.02, { bevel: 0.004, holes: [rrect(w - 0.22, h - 0.44, 0.045, 6, 0, 0.06)] });
  b.box(P.safetyYellow, w - 0.12, 0.03, 0.004, 0, -h / 2 + 0.075, -0.0235, 0, { cast: false });
});
const handleGeo = () => bakeOnce('cncHandle', (b) => {
  b.put(pipe([[0, -0.32, 0], [0, -0.32, -0.065], [0, 0.32, -0.065], [0, 0.32, 0]], 0.014, { radial: 12, bend: 0.03 }), P.chrome);
});
const headGeo = () => bakeOnce('cncHead', (b) => {
  b.box(P.white, 0.46, 0.62, 0.62, 0, 0.08, 0.24, 0, { c: 0.035 });
  b.box(P.steelGrey, 0.56, 0.34, 0.12, 0, 0.12, 0.6, 0, { c: 0.01 });
  b.box(P.navy, 0.464, 0.05, 0.5, 0, 0.22, 0.22, 0, { c: 0.004, cast: false });
  b.put(revolve([[0, -0.4], [0.06, -0.4], [0.085, -0.38], [0.105, -0.3], [0.13, -0.27], [0.13, -0.2], [0, -0.2]], 32), P.brushed);
  for (let i = 0; i < 6; i++) b.cyl(P.blue, 0.009, 0.05, Math.cos(i * 1.047) * 0.115, -0.3, Math.sin(i * 1.047) * 0.115, 'y', 8);
  b.cyl(P.black, 0.12, 0.26, 0, 0.5, 0.16, 'y', 28, { c: 0.015 });
});
const toolGeo = () => bakeOnce('cncTool', (b) => {
  b.put(revolve([[0, -0.03], [0.028, -0.03], [0.028, 0.03], [0.042, 0.04], [0.042, 0.06], [0.036, 0.065], [0.042, 0.07], [0.042, 0.09], [0, 0.09]], 24), P.chrome);
  b.cyl(P.steelGrey, 0.016, 0.14, 0, -0.09, 0, 'y', 14);
  for (let i = 0; i < 3; i++) b.box(P.brass, 0.012, 0.05, 0.006, Math.cos(i * 2.09) * 0.014, -0.135, Math.sin(i * 2.09) * 0.014, -i * 2.09, { c: 0.001 });
});
const lampSeg = () => once('towerSeg', () => revolve([[0, -0.046], [0.05, -0.046], [0.052, -0.04], [0.052, 0.04], [0.05, 0.046], [0, 0.046]], 24));

let badge = null;
const badgeTex = () => badge ??= canvasTex(1024, 128, (ctx) => {
  ctx.fillStyle = '#eef3f7';
  ctx.textBaseline = 'middle';
  ctx.font = '800 82px "Segoe UI", sans-serif';
  ctx.fillText('VORTEX', 20, 68);
  ctx.font = '300 74px "Segoe UI", sans-serif';
  ctx.fillText('VMC 850-5X', 370, 68);
});

export function buildMachine(scene, x, z) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  scene.add(g);
  solid(shellGeo(), g);

  const bd = decal(badgeTex(), 1.25, 0.156, { rough: 0.3, layer: 4 });
  bd.position.set(-0.72, H - 0.155, -0.0215);
  bd.rotation.y = Math.PI;
  g.add(bd);

  // 推拉门
  const w = DW + 0.03, h = 2.215 - SILL - 0.03;
  const doors = [-1, 1].map((s) => {
    const d = new THREE.Group();
    solid(doorGeo(), d);
    const win = new THREE.Mesh(once('cncWin', () => new THREE.PlaneGeometry(w - 0.18, h - 0.4)), M.glassDark);
    win.position.set(0, 0.06, -0.01);
    d.add(win);
    const hd = solid(handleGeo(), d);
    hd.position.set(-s * (w / 2 - 0.05), 0, -0.02);
    d.position.set(s * (DW / 2 + 0.012), SILL + 0.02 + h / 2, -0.055);
    d.userData = { closedX: s * (DW / 2 + 0.012), s };
    g.add(d);
    return d;
  });

  // 主轴
  const spindle = new THREE.Group();
  solid(headGeo(), spindle);
  const spindleTool = solid(toolGeo(), spindle);
  spindleTool.position.y = -0.46;
  g.add(spindle);

  // 机内照明
  const workLight = new THREE.Mesh(once('cncLight', () => new THREE.BoxGeometry(1.1, 0.02, 0.05)), lightMat(0xeaf4ff, 0.6));
  workLight.position.set(0, 2.225, 0.45);
  g.add(workLight);
  const glowLight = new THREE.PointLight(0xe6f1ff, 0, 2.6, 1.6);
  glowLight.position.set(0, 2.0, 0.62);

  // 三色灯塔
  const tx = HW - 0.22, tz = 0.3;
  const pole = solid(bakeOnce('towerPole', (b) => {
    b.cyl(P.steelDark, 0.055, 0.02, 0, 0.01, 0, 'y', 20);
    b.cyl(P.galv, 0.014, 0.28, 0, 0.15, 0, 'y', 12);
    b.cyl(P.black, 0.054, 0.05, 0, 0.3, 0, 'y', 24);
    b.cyl(P.black, 0.054, 0.024, 0, 0.625, 0, 'y', 24);
  }), g);
  pole.position.set(tx, H + 0.01, tz);
  const tower = {};
  ['red', 'amber', 'green'].forEach((k, i) => {
    const m = new THREE.Mesh(lampSeg(), lightMat({ red: 0xff2d20, amber: 0xffa800, green: 0x19d864 }[k], 0.05));
    m.position.set(tx, H + 0.575 - i * 0.094 + 0.005, tz);
    g.add(m);
    tower[k] = m;
  });

  // 操作面板
  const screenTex = canvasTex(512, 320, () => {});
  const panel = new THREE.Group();
  solid(panelGeo(), panel);
  const screen = new THREE.Mesh(once('cncScr', () => new THREE.PlaneGeometry(0.5, 0.3125)), screenMat(screenTex, 1.15));
  screen.position.set(0, 0.18, -0.0395);
  screen.rotation.y = Math.PI;
  panel.add(screen);
  panel.position.set(HW + 0.05, 1.55, -0.25);
  panel.rotation.y = -0.35;
  g.add(panel);

  return { group: g, doors, spindle, spindleTool, workLight, glowLight, tower, screenTex };
}
