// 厂房本体：门式钢架、夹芯墙板 + 压型外板、采光带、屋面天窗、风管/桥架/消防管网、充电站；支持视角剖切（平滑淡出）
import * as THREE from 'three';
import { WORLD_W, WORLD_D, BUILDING, DOCK_ROWS, CHARGER_COLS, OFFICE, ROWS } from '../config.js';
import { cx, cz } from '../core/grid.js';
import { Batcher, bakeOnce, solid } from '../core/batcher.js';
import { P, makeUber, LAMP_GRID } from '../core/paint.js';
import { fillet, once, pipe, prism, revolve, rrect } from '../core/geo.js';
import { M, lightMat, signMesh, canvasTex, screenMat } from '../core/materials.js';
import { DOOR } from './docks.js';
import { buildOffice } from './office.js';
import { buildProps } from './props.js';
import { buildYard } from './yard.js';

const HW = WORLD_W / 2, HD = WORLD_D / 2;
const T = BUILDING.wallT, EH = BUILDING.eaveH, RH = BUILDING.ridgeH;
const PL = 1.3;             // 预制混凝土墙裙高度
const WIN0 = 6.2, WIN1 = 7.7; // 采光带

export function buildBuilding(scene, grid) {
  grid.blockRect(OFFICE.c0, OFFICE.r0, OFFICE.c1, OFFICE.r1);
  for (const c of CHARGER_COLS) grid.block(c, 0);
  // 人行道与 AMR 分流（主通道斑马线处仍可通行）
  grid.blockRect(0, ROWS - 1, 47, ROWS - 1);
  grid.blockRect(28, 10, 47, 10);
  grid.blockRect(40, 11, 41, 14);
  grid.blockRect(40, 20, 41, ROWS - 1);

  const cut = buildWalls(scene);
  cut.push(buildRoof(scene));
  cut.push(...buildOffice(scene));
  buildFrame(scene);
  const chargers = buildChargers(scene);
  buildProps(scene, grid);
  buildYard(scene);
  return { walls: cut, chargers };
}

// 可淡出的分组：漆面件共用一个带 uFade 的材质
export class Cut {
  constructor(scene, test) {
    this.mat = makeUber();
    this.group = new THREE.Group();
    this.glass = new THREE.Group();
    scene.add(this.group, this.glass);
    this.b = new Batcher({ material: this.mat });
    this.test = test;
    this.k = 1;
  }

  done({ cast = false } = {}) {
    this.b.flush(this.group).forEach((m) => { m.castShadow = cast; });
    return this;
  }

  update(cam, dt, on) {
    const goal = !on || this.test(cam) ? 1 : 0;
    if (this.k === goal) return;
    this.k = dt < 0 ? goal : Math.max(0, Math.min(1, this.k + Math.sign(goal - this.k) * dt * 3.2));
    this.mat.u.uFade.value = this.k;
    this.group.visible = this.k > 0.01;
    this.glass.visible = this.k > 0.55;
  }
}

export function updateWallCutaway(cuts, camera, dt, on = true) {
  for (const c of cuts) c.update(camera.position, dt, on);
}

// ================================================================ 墙体
// 夹芯板平面轮廓：外侧梯形波纹、内侧浅肋。沿 u 方向长 L
const panelProfile = (L) => {
  const pts = [];
  const n = Math.max(1, Math.round(L / 0.3)), p = L / n;
  for (let i = 0; i < n; i++) { const x = -L / 2 + i * p; pts.push([x, 0.0], [x + p * 0.32, 0.0], [x + p * 0.42, 0.045], [x + p * 0.86, 0.045], [x + p * 0.96, 0.0]); }
  pts.push([L / 2, 0]);
  pts.push([L / 2, -0.12]);
  const m = Math.max(1, Math.round(L / 1.0)), q = L / m;
  for (let i = m - 1; i >= 0; i--) { const x = -L / 2 + i * q; pts.push([x + q - 0.02, -0.12], [x + q - 0.03, -0.112], [x + 0.03, -0.112], [x + 0.02, -0.12]); }
  pts.push([-L / 2, -0.12]);
  return pts;
};
const panelGeo = (L, h) => once(`wp${L.toFixed(2)},${h.toFixed(2)}`, () => prism(panelProfile(L), h, { bevel: 0, crease: 0.2 }));

function buildWalls(scene) {
  const low = new Batcher();
  const cuts = [];
  // 每面墙在局部坐标搭建：u 沿墙长，+z 朝室外
  const wall = (test, x, z, ry, L, openings) => {
    const c = new Cut(scene, test);
    const segs = [];
    let u0 = -L / 2;
    for (const [a, b] of openings) { segs.push([u0, a]); u0 = b; }
    segs.push([u0, L / 2]);
    const panel = (u0_, u1, y0, y1, paint = P.cladding) => {
      const w = u1 - u0_;
      c.b.put(panelGeo(w, y1 - y0), paint, (u0_ + u1) / 2, (y0 + y1) / 2, T - 0.05, Math.PI / 2, 0, 0);
    };
    low.at(x, 0, z, ry, () => {
      for (const [a, b] of segs) {
        const n = Math.max(1, Math.round((b - a) / 3)), p = (b - a) / n;
        for (let i = 0; i < n; i++) low.box(P.precast, p - 0.015, PL, 0.22, a + (i + 0.5) * p, PL / 2, 0.12, 0, { c: 0.018, cast: false });
        low.box(P.claddingDark, b - a, 0.03, 0.3, (a + b) / 2, PL + 0.01, 0.13, 0, { cast: false });
        low.box(P.anthracite, b - a, 0.12, 0.02, (a + b) / 2, 0.06, 0.0, 0, { cast: false });
      }
    });
    c.b.at(x, 0, z, ry, () => {
      for (const [a, b] of segs) panel(a, b, PL + 0.02, WIN0);
      for (const [a, b] of openings) panel(a, b, DOOR.h + 0.16, WIN0);
      panel(-L / 2, L / 2, WIN1, EH);
      // 外立面深色横带 + 檐沟 + 落水管
      c.b.box(P.claddingDark, L + 0.1, 0.36, 0.06, 0, EH - 0.1, T + 0.02);
      c.b.box(P.claddingDark, L + 0.1, 0.05, 0.22, 0, WIN0 - 0.02, T - 0.06);
      c.b.box(P.claddingDark, L + 0.1, 0.05, 0.22, 0, WIN1 + 0.02, T - 0.06);
      // 窗梃
      const m = Math.round(L / 1.5);
      for (let i = 0; i <= m; i++) c.b.box(P.claddingDark, i % 5 ? 0.05 : 0.1, WIN1 - WIN0, 0.12, -L / 2 + i * L / m, (WIN0 + WIN1) / 2, 0.14, 0, { c: 0.006 });
      c.b.box(P.claddingDark, L, 0.04, 0.08, 0, (WIN0 + WIN1) / 2, 0.14, 0, { c: 0.004 });
      // 室内 C 型墙檩
      for (const y of [2.6, 4.2, 8.9, 10.4]) {
        if (y < 4 && openings.length) { for (const [a, b] of segs) c.b.box(P.lightGrey, b - a, 0.18, 0.05, (a + b) / 2, y, 0.03, 0, { c: 0.008 }); } else c.b.box(P.lightGrey, L, 0.18, 0.05, 0, y, 0.03, 0, { c: 0.008 });
      }
    });
    const gl = new THREE.Mesh(new THREE.PlaneGeometry(L, WIN1 - WIN0), M.windowPane);
    gl.position.set(x + Math.sin(ry) * 0.14, (WIN0 + WIN1) / 2, z + Math.cos(ry) * 0.14);
    gl.rotation.y = ry;
    c.glass.add(gl);
    cuts.push(c);
    return c;
  };
  const m = 2.5;
  const north = wall((p) => p.z > -HD - m, 0, -HD, Math.PI, WORLD_W + 0.5, []);
  const south = wall((p) => p.z < HD + m, 0, HD, 0, WORLD_W + 0.5, []);
  const dz = DOCK_ROWS.map((r) => cz(r));
  // 西墙：u = z；东墙：u = -z
  const west = wall((p) => p.x > -HW - m, -HW, 0, -Math.PI / 2, WORLD_D, dz.map((z) => [z - DOOR.w / 2, z + DOOR.w / 2]));
  const east = wall((p) => p.x < HW + m, HW, 0, Math.PI / 2, WORLD_D, [...dz].reverse().map((z) => [-z - DOOR.w / 2, -z + DOOR.w / 2]));

  // 山墙三角 + 月台雨棚
  for (const [c, s] of [[west, -1], [east, 1]]) {
    const tri = prism([[-HD, 0], [HD, 0], [0, RH - EH]], 0.14, { bevel: 0 });
    c.b.put(tri, P.cladding, s * (HW + 0.13), EH, 0, 0, Math.PI / 2, 0);
    for (const z of dz) {
      c.b.box(P.claddingDark, 2.6, 0.14, DOOR.w + 2.4, s * (HW + 1.5), DOOR.h + 1.75, z, 0, { c: 0.02, rz: -s * 0.05 });
      for (const d of [-1, 1]) c.b.rod(P.steelGrey, [s * (HW + 0.25), DOOR.h + 3.1, z + d * 2], [s * (HW + 2.5), DOOR.h + 1.85, z + d * 2], 0.025, 8);
      c.b.box(P.lamp, 0.12, 0.04, 1.6, s * (HW + 1.7), DOOR.h + 1.65, z, 0, { c: 0.004 });
    }
  }
  // 外墙标识
  const brand = (c, x, y, z, ry, w) => {
    const s = signMesh([{ t: 'NEXA 智能制造', size: 150, weight: 800, color: '#ffffff' }], w, w * 0.18, { w: 1024, bg: '#16314f', bar: '#f06a08', glow: 0.55 });
    s.position.set(x, y, z);
    s.rotation.y = ry;
    c.glass.add(s);
  };
  brand(south, -16, 9.5, HD + T + 0.08, 0, 11);
  brand(east, HW + T + 0.08, 9.4, -9, Math.PI / 2, 9);
  brand(west, -HW - T - 0.08, 9.4, -9, -Math.PI / 2, 9);
  for (const c of cuts) c.done();
  low.flush(scene);
  return cuts;
}

// ================================================================ 门式钢架柱（常驻，柱脚与地面节点）
function buildFrame(scene) {
  const b = new Batcher();
  const cutS = new Cut(scene, () => true);
  const S = P.structWhite;
  for (let x = -HW; x <= HW + 0.01; x += 7.5) {
    const xi = Math.max(-HW + 0.3, Math.min(HW - 0.3, x));
    for (const s of [-1, 1]) {
      const z = s * (HD - 0.26);
      const h = s > 0 ? 1.3 : EH;                                  // 南侧柱在剖切视角只保留柱脚，不挡加工区
      b.hBeam(S, xi, 0.03, h, z, 0.36, Math.PI / 2);
      if (s > 0) cutS.b.hBeam(S, xi, 1.3, EH, z, 0.36, Math.PI / 2);
      b.box(P.steelGrey, 0.54, 0.03, 0.54, xi, 0.015, z);
      for (const a of [-1, 1]) for (const c of [-1, 1]) { b.cyl(P.galv, 0.014, 0.09, xi + a * 0.22, 0.06, z + c * 0.22, 'y', 8); b.bolt(P.galv, xi + a * 0.22, 0.045, z + c * 0.22, 'y', 0.026); }
      // 柱脚防撞护角
      for (const y of [0.25, 0.5, 0.75, 1.0]) b.box((y * 4) % 2 ? P.safetyYellow : P.black, 0.4, 0.25, 0.4, xi, y - 0.08, z, 0, { c: 0.02 });
    }
  }
  for (const s of [-1, 1]) for (const z of [-15.2, -12, -8.5, 7.9 - 3.4, 15.8]) {
    if (DOCK_ROWS.some((r) => Math.abs(cz(r) - z) < DOOR.w / 2 + 0.5)) continue;
    if (s > 0 && z < -6) continue; // 东北角为中控楼
    b.hBeam(S, s * (HW - 0.2), 0.03, EH, z, 0.28, 0);
    b.box(P.steelGrey, 0.44, 0.03, 0.44, s * (HW - 0.2), 0.015, z);
  }
  // 北墙柱间支撑
  for (const x of [-26.25, 3.75]) for (const d of [-1, 1]) b.rod(S, [x - d * 3.4, 0.5, -HD + 0.2], [x + d * 3.4, EH - 0.6, -HD + 0.2], 0.04, 10);
  b.flush(scene);
  cutS.test = (p) => p.z < HD - 1 && p.y < 45;
  cutS.done({ cast: false });
  buildFrame.cut = cutS;
}
export const frameCut = () => buildFrame.cut;

// ================================================================ 屋面层：桁架、檩条、屋面板 + 天窗、灯具、风管、桥架
function buildRoof(scene) {
  const c = new Cut(scene, (p) => p.y < EH - 1.4);
  const b = c.b, S = P.structWhite;
  const roofY = (z) => EH + (RH - EH) * (1 - Math.abs(z) / HD);
  const BC = EH - 0.7;
  for (let x = -HW; x <= HW + 0.01; x += 7.5) {
    const xi = Math.max(-HW + 0.3, Math.min(HW - 0.3, x));
    const n = 14;
    b.box(S, 0.12, 0.12, WORLD_D - 0.5, xi, BC, 0, 0, { c: 0.01 });
    for (let i = 0; i < n; i++) {
      const za = -HD + (i * WORLD_D) / n, zb = -HD + ((i + 1) * WORLD_D) / n;
      b.beam(S, [xi, roofY(za), za], [xi, roofY(zb), zb], 0.14, 0.16);
      b.rod(S, [xi, BC, i % 2 ? zb : za], [xi, roofY(i % 2 ? za : zb), i % 2 ? za : zb], 0.045, 10);
      b.rod(S, [xi, BC, zb], [xi, roofY(zb), zb], 0.035, 10);
    }
  }
  const pn = 14;
  for (let i = 0; i <= pn; i++) { const z = -HD + (i * WORLD_D) / pn; b.box(P.galv, WORLD_W, 0.2, 0.06, 0, roofY(z) + 0.18, z, 0, { c: 0.006 }); }
  // 屋面板与天窗条
  const slope = Math.atan2(RH - EH, HD), SL = HD / Math.cos(slope);
  for (const s of [-1, 1]) for (let i = 0; i < 16; i++) {
    const x = -HW + (i + 0.5) * 3.75, sky = i % 4 === 1;
    b.box(sky ? P.skylight : P.roofDeck, 3.74, 0.05, SL, x, (EH + RH) / 2 + 0.32, s * HD / 2, 0, { rx: s * slope, c: 0.004 });
    if (!sky) for (let k = 0; k < 9; k++) b.box(P.offWhite, 0.06, 0.05, SL, x - 1.7 + k * 0.42, (EH + RH) / 2 + 0.285, s * HD / 2, 0, { rx: s * slope, c: 0.004 });
  }
  // LED 工矿灯
  const G = LAMP_GRID;
  for (let i = 0; i < G.nx; i++) for (let j = 0; j < G.nz; j++) {
    const x = G.x0 + i * G.dx, z = G.z0 + j * G.dz;
    b.box(P.lightGrey, 1.5, 0.07, 0.46, x, G.y + 0.07, z, 0, { c: 0.015 });
    for (let k = 0; k < 4; k++) b.box(P.lamp, 1.42, 0.02, 0.07, x, G.y + 0.03, z - 0.165 + k * 0.11, 0, { c: 0.004 });
    b.box(P.anthracite, 0.4, 0.07, 0.16, x, G.y + 0.14, z);
    for (const d of [-0.6, 0.6]) b.rod(P.galv, [x + d, G.y + 0.1, z], [x + d, BC + 0.05, z], 0.006, 5);
  }
  // 螺旋风管 + 布袋风口
  for (const z of [-12.9, 12.9]) {
    b.cyl(P.galv, 0.42, WORLD_W - 4, 0, 9.35, z, 'x', 32, { c: 0.02 });
    for (let x = -27; x <= 27; x += 1.5) b.put(once('ductRing', () => revolve([[0.42, -0.02], [0.435, -0.012], [0.435, 0.012], [0.42, 0.02]], 32)), P.galv, x, 9.35, z, 0, 0, Math.PI / 2);
    for (let x = -24; x <= 24; x += 6) {
      b.cyl(P.galv, 0.16, 0.3, x, 8.85, z, 'y', 20);
      b.put(once('diff', () => revolve([[0.0, 0], [0.34, 0], [0.34, 0.03], [0.16, 0.16]], 28)), P.white, x, 8.55, z);
    }
  }
  // 电缆桥架 + 消防干管 + 压缩空气环管
  for (const z of [-6.2, 6.2]) {
    b.box(P.galv, WORLD_W - 1, 0.012, 0.42, 0, 9.5, z);
    for (const d of [-1, 1]) b.box(P.galv, WORLD_W - 1, 0.1, 0.012, 0, 9.55, z + d * 0.21);
    for (let k = 0; k < 5; k++) b.rod(k % 2 ? P.cable : P.blue, [-HW + 1, 9.53, z - 0.14 + k * 0.07], [HW - 1, 9.53, z - 0.14 + k * 0.07], 0.018, 6);
  }
  for (const [z, p, r] of [[-9.6, P.pipeRed, 0.075], [9.4, P.pipeRed, 0.075], [3.1, P.blue, 0.05]]) {
    b.rod(p, [-HW + 0.6, 9.95, z], [HW - 0.6, 9.95, z], r, 14);
    for (let x = -HW + 3.75; x < HW; x += 3.75) b.cyl(P.steelGrey, r + 0.014, 0.05, x, 9.95, z, 'x', 14);
  }
  c.done();
  return c;
}

// ================================================================ 充电站
function buildChargers(scene) {
  const chargers = [];
  const geo = bakeOnce('charger', (b) => { // 原点在桩位格心，AMR 在 +z 侧
    const zc = -0.36;
    b.plan(P.anthracite, rrect(0.74, 0.44, 0.05, 5, 0, zc), 0.0, 0.1, { bevel: 0.01 });
    b.plan(P.white, rrect(0.7, 0.4, 0.06, 6, 0, zc), 0.1, 1.5, { bevel: 0.022 });
    b.plan(P.navy, rrect(0.704, 0.404, 0.06, 6, 0, zc), 1.28, 1.36, { bevel: 0.004 });
    b.front(P.glossBlack, rrect(0.52, 0.34, 0.03, 5, 0, 1.04), zc + 0.2, 0.014, { bevel: 0.004 });
    b.front(P.lightGrey, rrect(0.56, 0.46, 0.02, 4, 0, 0.46), zc + 0.2, 0.012, { bevel: 0.003 });
    for (let i = 0; i < 10; i++) b.box(P.steelDark, 0.44, 0.01, 0.014, 0, 0.36 + i * 0.026, zc + 0.205, 0, { c: 0.002, cast: false });
    b.cyl(P.red, 0.024, 0.03, 0.27, 1.17, zc + 0.215, 'z', 18);
    for (const s of [-1, 1]) for (let i = 0; i < 7; i++) b.box(P.steelDark, 0.012, 0.012, 0.24, s * 0.35, 0.5 + i * 0.04, zc, 0, { c: 0.002, cast: false });
    // 伸缩充电臂 + 弹性刷块
    b.box(P.steelGrey, 0.44, 0.03, 0.9, 0, 0.018, 0.22, 0, { c: 0.006 });
    b.box(P.anthracite, 0.36, 0.2, 0.34, 0, 0.24, -0.02, 0, { c: 0.02 });
    for (const s of [-1, 1]) b.rod(P.chrome, [s * 0.1, 0.268, 0.1], [s * 0.1, 0.268, 0.58], 0.018, 12);
    for (let i = 0; i < 9; i++) b.put(once('spring', () => revolve([[0.024, -0.006], [0.03, 0], [0.024, 0.006]], 14)), P.steelDark, 0, 0.268, 0.2 + i * 0.03, Math.PI / 2);
    b.box(P.black, 0.5, 0.13, 0.12, 0, 0.268, 0.62, 0, { c: 0.02 });
    for (const s of [-1, 1]) b.box(P.copper, 0.12, 0.03, 0.03, s * 0.12, 0.268, 0.685, 0, { c: 0.005 });
    for (const s of [-1, 1]) b.put(pipe([[s * 0.16, 0.52, zc + 0.2], [s * 0.2, 0.46, 0.0], [s * 0.2, 0.36, 0.3], [s * 0.16, 0.29, 0.56]], 0.02, { curve: true, radial: 10 }), s > 0 ? P.red : P.cable);
    // 地面导向槽
    for (const s of [-1, 1]) b.plan(P.safetyYellow, fillet([[s * 0.47, 0.5], [s * 0.53, 0.5], [s * 0.53, 1.0], [s * 0.6, 1.25], [s * 0.54, 1.25], [s * 0.47, 1.0]], 0.01, 2), 0, 0.05, { bevel: 0.01 });
    // 电源管
    b.rod(P.galv, [0.2, 1.48, zc - 0.1], [0.2, 5.8, zc - 0.1], 0.03, 10);
    b.rod(P.galv, [0.1, 1.48, zc - 0.1], [0.1, 5.8, zc - 0.1], 0.02, 10);
  });
  const barGeo = once('chgBar', () => prism(rrect(0.6, 0.03, 0.014, 5), 0.012, { bevel: 0.003 }));
  CHARGER_COLS.forEach((c, i) => {
    const x = cx(c), z = cz(0);
    solid(geo, scene).position.set(x, 0, z);
    const led = new THREE.Mesh(barGeo, lightMat(0x42a5f5, 1.2));
    led.position.set(x, 1.24, z - 0.158);
    scene.add(led);
    const tex = canvasTex(320, 200, (ctx) => {
      ctx.fillStyle = '#071019'; ctx.fillRect(0, 0, 320, 200);
      ctx.fillStyle = '#ffffff'; ctx.font = '800 62px "Segoe UI"'; ctx.fillText(`CH-${String(i + 1).padStart(2, '0')}`, 22, 74);
      ctx.fillStyle = '#38d0ff'; ctx.font = '600 32px "Segoe UI"'; ctx.fillText('48V / 100A', 22, 122);
      for (let k = 0; k < 10; k++) { ctx.fillStyle = k < 7 ? '#2fd57c' : '#17303a'; ctx.fillRect(22 + k * 28, 148, 22, 24); }
    });
    const scr = new THREE.Mesh(once('chgScr', () => new THREE.PlaneGeometry(0.48, 0.3)), screenMat(tex, 1.0));
    scr.position.set(x, 1.04, z - 0.1515);
    scene.add(scr);
    chargers.push({ c, r: 1, cell: { c, r: 1 }, led, robot: null, reserved: null, id: `CH-${(c + 1) / 2}` });
  });
  // 充电母线桥架
  const b = new Batcher();
  const xa = cx(CHARGER_COLS[0]) - 0.6, xb = cx(CHARGER_COLS[CHARGER_COLS.length - 1]) + 0.9;
  b.box(P.galv, xb - xa, 0.14, 0.24, (xa + xb) / 2, 5.85, -HD + 0.3, 0, { c: 0.006 });
  b.flush(scene);
  return chargers;
}
