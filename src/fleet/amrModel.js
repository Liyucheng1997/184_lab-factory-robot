// 辊筒移载式 AMR（1050 × 820 × 620 mm）
// 底盘四角开口嵌入安全激光雷达，前脸深色传感面板，环形灯带，铝型材辊筒台面
import * as THREE from 'three';
import { AMR, TRANSFER_H } from '../config.js';
import { rrect, fillet, cyl, revolve, pipe, circle, once } from '../core/geo.js';
import { P, makeUber } from '../core/paint.js';
import { canvasTex, screenMat, decal } from '../core/materials.js';
import { Batcher, bakeOnce, solid } from '../core/batcher.js';
import { L_MAIN } from '../core/stage.js';

const L = AMR.length, W = AMR.width, HL = L / 2, HW = W / 2;

// 底盘平面轮廓：右前 / 左后 两角内凹，容纳激光雷达
function chassisPlan(g = 0) {
  const w = HW - 0.012 - g, l = HL - 0.012 - g, n = 0.15;
  return fillet([
    [-w, l, 0.07], [w - n, l, 0.02], [w - n, l - n * 0.55, 0.04], [w - n * 0.55, l - n, 0.04], [w, l - n, 0.02], [w, -l, 0.07],
    [-w + n, -l, 0.02], [-w + n, -l + n * 0.55, 0.04], [-w + n * 0.55, -l + n, 0.04], [-w, -l + n, 0.02],
  ], 0.03, 5);
}
const shell = (g, r = 0.085) => rrect(W - g * 2, L - g * 2, r, 7);

const bodyGeo = () => bakeOnce('amr', (b) => {
  // ---- 底盘 ----
  b.plan(P.anthracite, chassisPlan(), 0.045, 0.205, { bevel: 0.012 });
  b.plan(P.steelDark, chassisPlan(0.05), 0.03, 0.05, { bevel: 0 });
  // 激光雷达 ×2（黄色外壳 + 黑色扫描窗）
  for (const s of [1, -1]) {
    const x = s * (HW - 0.078), z = s * (HL - 0.078);
    b.put(revolve([[0, 0.05], [0.058, 0.05], [0.062, 0.056], [0.062, 0.1], [0.052, 0.108], [0.05, 0.112]], 28), P.safetyYellow, x, 0, z);
    b.put(revolve([[0.05, 0.112], [0.046, 0.15], [0.05, 0.152]], 28), P.glossBlack, x, 0, z);
    b.put(revolve([[0.05, 0.152], [0.06, 0.158], [0.06, 0.188], [0.05, 0.196], [0, 0.198]], 28), P.safetyYellow, x, 0, z);
  }
  // 前后安全触边（橡胶）
  for (const s of [-1, 1]) {
    b.plan(P.rubber, fillet([[-0.27 * s, s * (HL - 0.02)], [0.2 * s, s * (HL - 0.02)], [0.2 * s, s * (HL + 0.022), 0.02], [-0.27 * s, s * (HL + 0.022), 0.02]], 0.004), 0.07, 0.15, { bevel: 0.008 });
    b.box(P.safetyYellow, 0.09, 0.012, 0.004, -0.13 * s, 0.11, s * (HL + 0.024));
    b.box(P.safetyYellow, 0.09, 0.012, 0.004, 0.05 * s, 0.11, s * (HL + 0.024));
  }
  // 底盘侧面：驱动轮检修盖、格栅、螺钉
  for (const s of [-1, 1]) {
    const x = s * (HW - 0.012);
    b.side(P.steelDark, rrect(0.26, 0.1, 0.02, 4, 0, 0.122), x, 0.012, { bevel: 0.003 });
    for (let i = 0; i < 6; i++) b.box(P.black, 0.008, 0.066, 0.012, x + s * 0.007, 0.122, -0.075 + i * 0.03, 0, { cast: false });
    for (const z of [-0.112, 0.112]) for (const y of [0.09, 0.155]) b.bolt(P.galv, x + s * 0.007, y, z, 'x', 0.006);
  }

  // ---- 上壳 ----
  b.plan(P.black, shell(0.02), 0.2, 0.236, { bevel: 0 });
  b.plan(P.white, shell(0), 0.236, 0.432, { bevel: 0.016 });
  b.plan(P.accent, shell(0.006, 0.08), 0.43, 0.458, { bevel: 0.007 });
  b.plan(P.steelDark, shell(0.03, 0.06), 0.455, 0.478, { bevel: 0.004 });
  // 侧面：检修门缝、把手槽、散热孔
  for (const s of [-1, 1]) {
    const x = s * HW;
    b.side(P.lightGrey, rrect(0.36, 0.128, 0.016, 4, -0.1, 0.33), x, 0.005, { bevel: 0.0015 });
    b.side(P.white, rrect(0.352, 0.12, 0.014, 4, -0.1, 0.33), x + s * 0.001, 0.007, { bevel: 0.002 });
    b.side(P.black, rrect(0.09, 0.024, 0.012, 5, 0.01, 0.375), x + s * 0.002, 0.008, { bevel: 0.001 });
    for (let i = 0; i < 7; i++) b.side(P.black, rrect(0.008, 0.05, 0.004, 3, -0.4 + i * 0.017, 0.33), x, 0.006, { bevel: 0.001, cast: false });
    // 急停：黄色底座 + 红色蘑菇头
    b.side(P.safetyYellow, circle(0.034, 24, 0.33, 0.335), x + s * 0.004, 0.01, { bevel: 0.002 });
    b.put(revolve([[0, 0], [0.013, 0], [0.013, 0.012], [0.024, 0.016], [0.025, 0.024], [0.018, 0.03], [0, 0.032]], 20), P.red, x + s * 0.008, 0.335, 0.33, 0, 0, -s * Math.PI / 2);
    // 复位/启动按钮
    b.cyl(P.blue, 0.009, 0.012, x + s * 0.003, 0.36, 0.42, 'x', 14);
    b.cyl(P.green, 0.009, 0.012, x + s * 0.003, 0.335, 0.42, 'x', 14);
    b.cyl(P.galv, 0.009, 0.012, x + s * 0.003, 0.31, 0.42, 'x', 14);
  }
  // 前脸：黑色传感面板 + 深度相机双目 + 前照灯
  b.front(P.glossBlack, fillet([[-0.27, 0.3], [0.27, 0.3], [0.3, 0.405], [-0.3, 0.405]], 0.022, 5), HL - 0.002, 0.014, { bevel: 0.004 });
  for (const x of [-0.055, 0.055]) {
    b.cyl(P.steelDark, 0.017, 0.012, x, 0.355, HL + 0.007, 'z', 20);
    b.cyl(P.glossBlack, 0.012, 0.012, x, 0.355, HL + 0.01, 'z', 18);
  }
  b.cyl(P.glowBlue, 0.004, 0.012, 0, 0.355, HL + 0.007, 'z', 10);
  for (const s of [-1, 1]) b.front(P.glowWhite, rrect(0.11, 0.012, 0.006, 4, s * 0.2, 0.33), HL + 0.005, 0.006, { bevel: 0.001, cast: false });
  // 尾部：充电触点、屏框、天线、吊环
  b.front(P.black, rrect(0.4, 0.05, 0.01, 4, 0, 0.268), -HL + 0.002, 0.014, { bevel: 0.003 });
  for (const s of [-1, 1]) b.box(P.copper, 0.11, 0.026, 0.01, s * 0.12, 0.268, -HL - 0.008);
  b.front(P.glossBlack, rrect(0.28, 0.115, 0.014, 5, 0, 0.36), -HL + 0.002, 0.012, { bevel: 0.003 });
  b.cyl(P.black, 0.02, 0.018, HW - 0.075, 0.485, -HL + 0.065, 'y', 18);
  b.cyl(P.black, 0.006, 0.13, HW - 0.075, 0.55, -HL + 0.065, 'y', 8, { r2: 0.004 });
  b.cyl(P.steelDark, 0.026, 0.012, -HW + 0.075, 0.483, HL - 0.065, 'y', 18);

  // ---- 辊筒台面 ----
  const R = TRANSFER_H;
  for (const s of [-1, 1]) {
    const x = s * (HW - 0.035);
    // 型材侧梁（带 T 型槽阴影线）+ 链条罩
    b.box(P.alu, 0.042, 0.115, L - 0.05, x, 0.545, 0, 0, { c: 0.004 });
    b.box(P.black, 0.004, 0.01, L - 0.06, x + s * 0.021, 0.525, 0, 0, { cast: false });
    b.box(P.black, 0.004, 0.01, L - 0.06, x + s * 0.021, 0.565, 0, 0, { cast: false });
    b.box(P.accent, 0.05, 0.014, L - 0.052, x, 0.608, 0, 0, { c: 0.004 });
    for (let i = 0; i < 8; i++) b.bolt(P.galv, x + s * 0.024, 0.588, -0.4375 + i * 0.125, 'x', 0.009);
    // 侧导向：圆管 + 立柱
    b.rod(P.galv, [s * (HW - 0.003), 0.668, -HL + 0.1], [s * (HW - 0.003), 0.668, HL - 0.1], 0.011, 12);
    for (const z of [-0.36, 0, 0.36]) b.box(P.steelDark, 0.012, 0.075, 0.026, s * (HW - 0.002), 0.638, z);
  }
  for (const s of [-1, 1]) {
    b.box(P.alu, W - 0.12, 0.09, 0.03, 0, 0.53, s * (HL - 0.04), 0, { c: 0.004 });
    b.box(P.black, 0.05, 0.035, 0.028, -HW + 0.09, 0.6, s * (HL - 0.045)); // 对射光电
    b.box(P.red, 0.006, 0.02, 0.018, -HW + 0.116, 0.603, s * (HL - 0.045), 0, { cast: false });
  }
  // 电动辊筒驱动卡 + 线束
  b.box(P.blue, 0.2, 0.028, 0.09, 0.12, 0.496, 0.2);
  b.put(pipe([[0.2, 0.5, 0.2], [0.3, 0.5, 0.05], [0.3, 0.5, -0.3], [0.1, 0.5, -0.42]], 0.007, { radial: 6 }), P.cable);
  b.put(pipe([[0.02, 0.5, 0.24], [-0.25, 0.5, 0.3], [-0.3, 0.5, 0.0]], 0.006, { radial: 6 }), P.cable);

  // 万向轮
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    if (sx === sz) continue;
    b.cyl(P.rubber, 0.04, 0.03, sx * 0.29, 0.04, sz * 0.4, 'x', 18);
  }
  for (const sz of [-1, 1]) b.cyl(P.rubber, 0.04, 0.03, sz * 0.18, 0.04, sz * 0.36, 'x', 18);
});

const wheelGeo = () => bakeOnce('amrWheel', (b) => {
  b.cyl(P.rubber, 0.092, 0.05, 0, 0, 0, 'x', 28, { c: 0.01 });
  b.cyl(P.alu, 0.058, 0.054, 0, 0, 0, 'x', 20);
  for (let i = 0; i < 5; i++) b.bolt(P.steelDark, 0.028, Math.sin(i * 1.2566) * 0.035, Math.cos(i * 1.2566) * 0.035, 'x', 0.007);
});
const stopperGeo = () => bakeOnce('amrStop', (b) => {
  b.box(P.safetyYellow, 0.38, 0.05, 0.014, 0, 0.062, 0);
  for (const x of [-0.14, 0.14]) b.box(P.steelDark, 0.03, 0.06, 0.02, x, 0.02, 0);
  b.box(P.rubber, 0.3, 0.02, 0.018, 0, 0.066, 0);
});

// 辊筒：一圈细微明暗纹让转动可见
export function rollerTexture() {
  return canvasTex(128, 4, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, w, 0);
    for (let i = 0; i <= 8; i++) g.addColorStop(i / 8, i % 2 ? '#a9aeb3' : '#d4d8dc');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#5f666d';
    ctx.fillRect(4, 0, 3, h);
  }, { repeat: true });
}
export function rollerGeometry(r, len, zs, y) {
  return once(`roll${r},${len},${zs.length},${zs[0]},${y}`, () => {
    const b = new Batcher();
    const host = new THREE.Group();
    const g = new THREE.CylinderGeometry(r, r, len, 18, 1, true);
    for (const z of zs) b.put(g, DUMMY, 0, y, z, 0, 0, Math.PI / 2);
    return b.flush(host)[0].geometry;
  });
}
const DUMMY = new THREE.MeshBasicMaterial();

// 安全场贴图：边界亮线 + 向外渐隐
const fieldTex = canvasTex(128, 256, (ctx, w, h) => {
  const g = ctx.createLinearGradient(0, h, 0, 0);
  g.addColorStop(0, 'rgba(255,255,255,0.75)');
  g.addColorStop(1, 'rgba(255,255,255,0.16)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, 5); ctx.fillRect(0, 0, 3, h); ctx.fillRect(w - 3, 0, 3, h);
});
const FIELD_GEO = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).rotateY(Math.PI).translate(0, 0, 0.5);

const glowTex = canvasTex(128, 160, (ctx, w, h) => {
  ctx.filter = 'blur(13px)';
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.roundRect(24, 24, w - 48, h - 48, 14); ctx.fill();
});
const ringGeo = new THREE.RingGeometry(0.84, 0.89, 72).rotateX(-Math.PI / 2);

export function buildAMR(id, accent) {
  const g = new THREE.Group();
  g.name = `AMR-${id}`;
  const mat = makeUber({ accent });
  solid(bodyGeo(), g, { material: mat });

  // 环形灯带
  const ledMat = new THREE.MeshStandardMaterial({ color: 0x3fb6ff, emissive: 0x3fb6ff, emissiveIntensity: 2, roughness: 0.4 });
  const led = new THREE.Mesh(bakeOnce('amrLed', (b) => b.plan(P.white, shell(0.008), 0.211, 0.229, { bevel: 0.003 })), ledMat);
  g.add(led);
  // 地面灯晕：与灯带共用同一颜色对象
  const glowMat = new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, opacity: 0.3, depthWrite: false, blending: THREE.AdditiveBlending });
  glowMat.color = ledMat.emissive;
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(W * 1.75, L * 1.6).rotateX(-Math.PI / 2), glowMat);
  glow.position.y = 0.01;
  glow.renderOrder = 2;
  glow.layers.set(L_MAIN);
  g.add(glow);

  // 辊筒
  const rollerTex = rollerTexture();
  const rollers = new THREE.Mesh(
    rollerGeometry(0.03, W - 0.11, Array.from({ length: 8 }, (_, i) => -0.4375 + i * 0.125), TRANSFER_H - 0.03),
    new THREE.MeshStandardMaterial({ map: rollerTex, roughness: 0.24, metalness: 1 }),
  );
  rollers.castShadow = rollers.receiveShadow = true;
  g.add(rollers);

  // 端部挡停
  const stoppers = [];
  for (const s of [-1, 1]) {
    const pv = new THREE.Group();
    pv.position.set(0, 0.6, s * (HL - 0.012));
    pv.userData.s = s;
    solid(stopperGeo(), pv);
    g.add(pv);
    stoppers.push(pv);
  }
  const wheels = [-1, 1].map((s) => {
    const w = solid(wheelGeo(), g);
    w.position.set(s * 0.33, 0.092, 0);
    if (s < 0) w.rotation.y = Math.PI;
    return w;
  });

  // 警示灯
  const beaconMat = new THREE.MeshStandardMaterial({ color: 0x5a3500, emissive: 0xffa000, emissiveIntensity: 0.2, roughness: 0.3 });
  const beacon = new THREE.Mesh(once('amrBeacon', () => revolve([[0.022, 0], [0.022, 0.024], [0.016, 0.036], [0, 0.04]], 18)), beaconMat);
  beacon.position.set(-HW + 0.075, 0.488, HL - 0.065);
  g.add(beacon);

  // 侧面编号
  const idTex = canvasTex(512, 160, (ctx) => {
    ctx.fillStyle = '#23292f';
    ctx.font = '800 104px "Segoe UI", sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(id).padStart(2, '0'), 8, 84);
    ctx.fillStyle = '#5c666f';
    ctx.font = '700 40px "Segoe UI", sans-serif';
    ctx.fillText('AMR-600R', 150, 62);
    ctx.fillStyle = '#' + accent.toString(16).padStart(6, '0');
    ctx.fillRect(152, 94, 190, 12);
  });
  for (const s of [-1, 1]) {
    const d = decal(idTex, 0.27, 0.084, { rough: 0.4 });
    d.position.set(s * (HW + 0.006), 0.318, s > 0 ? -0.115 : -0.115);
    d.rotation.y = s * Math.PI / 2;
    g.add(d);
  }

  // 尾部状态屏
  const screenCv = document.createElement('canvas');
  screenCv.width = 256;
  screenCv.height = 96;
  const screenTex = new THREE.CanvasTexture(screenCv);
  screenTex.colorSpace = THREE.SRGBColorSpace;
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.25, 0.092), screenMat(screenTex, 1.2));
  screen.position.set(0, 0.36, -HL - 0.0045);
  screen.rotation.y = Math.PI;
  g.add(screen);

  // 安全防护场
  const field = (color, opacity, y) => {
    const m = new THREE.Mesh(FIELD_GEO, new THREE.MeshBasicMaterial({ map: fieldTex, color, transparent: true, opacity, depthWrite: false }));
    m.position.set(0, y, HL);
    m.renderOrder = 2;
    m.layers.set(L_MAIN);
    g.add(m);
    return m;
  };
  const warnField = field(0xffc107, 0.2, 0.012);
  const protField = field(0xff3d00, 0.32, 0.014);

  const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.95, depthWrite: false }));
  ring.position.y = 0.016;
  ring.visible = false;
  ring.layers.set(L_MAIN);
  g.add(ring);

  return { group: g, ledMat, rollerTex, stoppers, wheels, beaconMat, ring, warnField, protField, screenCv, screenTex };
}

export function drawAMRScreen(parts, id, soc, text) {
  const ctx = parts.screenCv.getContext('2d');
  ctx.fillStyle = '#05080b';
  ctx.fillRect(0, 0, 256, 96);
  ctx.fillStyle = '#8fdcff';
  ctx.font = '700 34px Consolas, monospace';
  ctx.fillText(String(id).padStart(2, '0'), 12, 42);
  ctx.font = '600 24px Consolas, monospace';
  ctx.fillStyle = '#d5e6f0';
  ctx.fillText(text, 66, 40);
  ctx.fillStyle = '#1b2832';
  ctx.beginPath(); ctx.roundRect(12, 60, 190, 18, 5); ctx.fill();
  ctx.fillStyle = soc > 30 ? '#35d07f' : soc > 15 ? '#ffc400' : '#ff3b30';
  ctx.beginPath(); ctx.roundRect(12, 60, Math.max(10, 190 * soc / 100), 18, 5); ctx.fill();
  ctx.font = '600 20px Consolas, monospace';
  ctx.fillText(Math.round(soc), 212, 76);
  parts.screenTex.needsUpdate = true;
}
