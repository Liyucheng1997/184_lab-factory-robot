// 环氧地坪：底涂 + 分区色涂 + 划线胶带 + 二维码地标 + 喷涂文字。
// 所有线条都是几何体而非贴图，任意距离都保持锐利；各层通过 polygonOffset 分层。
import * as THREE from 'three';
import { CELL, COLS, ROWS, WORLD_W, WORLD_D, ASRS, WORKCELLS, CELL_ROWS, DOCK_ROWS, RECV, SHIP, CHARGER_COLS, PARKING, OFFICE } from '../config.js';
import { cx, cz } from '../core/grid.js';
import { Batcher } from '../core/batcher.js';
import { flatQuad, flatPoly, MeshBuilder } from '../core/geo.js';
import { paint, makeUber, mulberry } from '../core/paint.js';
import { canvasTex, decal } from '../core/materials.js';
import { L_MAIN } from '../core/stage.js';

const E = {
  base: paint(0x8a9196, 0.3, 0, 'epoxy'),
  lane: paint(0x5e7385, 0.28, 0, 'epoxy'),
  work: paint(0xa3a9ab, 0.3, 0, 'epoxy'),
  charge: paint(0x3f7391, 0.28, 0, 'epoxy'),
  walk: paint(0x2f7a55, 0.32, 0, 'epoxy'),
  service: paint(0x7c8387, 0.4, 0, 'epoxy'),
  joint: paint(0x3b4044, 0.7, 0, 'epoxy'),
  yellow: paint(0xf0b400, 0.42, 0, 'epoxy'),
  white: paint(0xf0f2f2, 0.42, 0, 'epoxy'),
  black: paint(0x1b1d1f, 0.42, 0, 'epoxy'),
  blue: paint(0x6fc3ff, 0.42, 0, 'epoxy'),
  red: paint(0xc8281f, 0.42, 0, 'epoxy'),
};
const X = (c) => cx(c) - CELL / 2, Z = (r) => cz(r) - CELL / 2; // 格边界

export function buildFloor(scene, grid) {
  const layers = [0, 1, 2, 3].map((layer) => new Batcher({ material: makeUber({ floor: true, layer }) }));
  const [B, Zn, Ln, Tp] = layers;
  const O = { cast: false };
  const rect = (b, p, x0, z0, x1, z1) => b.put(flatQuad(+(x1 - x0).toFixed(3), +(z1 - z0).toFixed(3)), p, (x0 + x1) / 2, 0, (z0 + z1) / 2, 0, 0, 0, O);
  const line = (p, x0, z0, x1, z1, w = 0.1, b = Ln) => {
    const L = Math.hypot(x1 - x0, z1 - z0);
    b.put(flatQuad(w, +L.toFixed(3)), p, (x0 + x1) / 2, 0, (z0 + z1) / 2, 0, Math.atan2(x1 - x0, z1 - z0), 0, O);
  };
  const frame = (p, x0, z0, x1, z1, w = 0.1, b = Ln) => {
    line(p, x0 - w / 2, z0, x1 + w / 2, z0, w, b); line(p, x0 - w / 2, z1, x1 + w / 2, z1, w, b);
    line(p, x0, z0, x0, z1, w, b); line(p, x1, z0, x1, z1, w, b);
  };
  const dash = (p, x0, z0, x1, z1, w, on, off) => {
    const L = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / L, uz = (z1 - z0) / L;
    for (let t = 0; t < L; t += on + off) { const e = Math.min(L, t + on); line(p, x0 + ux * t, z0 + uz * t, x0 + ux * e, z0 + uz * e, w); }
  };
  // 黄黑斜纹带（沿 x）
  const hatch = (x0, z0, x1, z1) => {
    rect(Ln, E.yellow, x0, z0, x1, z1);
    const h = z1 - z0, step = 0.3;
    for (let x = x0; x < x1 - 0.01; x += step) {
      const a = [Math.min(x1, x + h), Math.min(x1, x + h + 0.15), Math.min(x1, x + 0.15), x];
      Tp.put(flatPoly([[a[0], z0], [a[1], z0], [a[2], z1], [a[3], z1]]), E.black, 0, 0, 0, 0, 0, 0, O);
    }
  };

  // ---- 底涂与分区 ----
  rect(B, E.base, -WORLD_W / 2 - 0.3, -WORLD_D / 2 - 0.3, WORLD_W / 2 + 0.3, WORLD_D / 2 + 0.3);
  rect(Zn, E.lane, X(3), Z(15), X(45), Z(20));                       // 主通道
  rect(Zn, E.lane, X(0), Z(8) + 0.15, X(15) - 0.2, Z(13));            // 北侧通道
  rect(Zn, E.charge, X(0), Z(0), X(14) + 0.3, Z(2) + 0.15);
  rect(Zn, E.service, X(ASRS.colMin) - 0.1, Z(0), X(ASRS.colMax + 1) + 0.1, Z(ASRS.portRows[1] + 1));
  rect(Zn, E.work, X(4), Z(CELL_ROWS.portRow), X(40), Z(CELL_ROWS.last + 1));
  rect(Zn, E.walk, X(0), Z(29) + 0.12, X(48), Z(30) + 0.2);
  rect(Zn, E.walk, X(40) + 0.12, Z(OFFICE.r1 + 1), X(41) + 0.6, Z(29) + 0.12);
  rect(Zn, E.walk, X(28) + 0.3, Z(10) + 0.1, X(48), Z(11) + 0.3);
  // 伸缩缝
  for (let x = -22.5; x < 30; x += 7.5) line(E.joint, x, -WORLD_D / 2, x, WORLD_D / 2, 0.012, Zn);
  for (let z = -12.5; z < 18; z += 6.25) line(E.joint, -WORLD_W / 2, z, WORLD_W / 2, z, 0.012, Zn);

  // ---- 划线 ----
  for (const r of [15, 20]) line(E.yellow, X(3), Z(r), X(40), Z(r), 0.1);
  for (const r of [15, 20]) line(E.yellow, X(42), Z(r), X(45), Z(r), 0.1);
  dash(E.white, X(3) + 0.4, Z(17.5), X(40) - 0.3, Z(17.5), 0.08, 1.2, 0.9);
  for (const r of [8, 13]) line(E.yellow, X(0), Z(r) + (r === 8 ? 0.15 : 0), X(15) - 0.2, Z(r) + (r === 8 ? 0.15 : 0), 0.08);
  line(E.blue, X(0), Z(2) + 0.15, X(14) + 0.3, Z(2) + 0.15, 0.07); line(E.blue, X(14) + 0.3, Z(0), X(14) + 0.3, Z(2) + 0.15, 0.07);
  for (const x of [X(40) + 0.12, X(41) + 0.6]) line(E.white, x, Z(OFFICE.r1 + 1), x, Z(29) + 0.12, 0.08);
  line(E.white, X(0), Z(29) + 0.12, X(48), Z(29) + 0.12, 0.08);
  line(E.white, X(28) + 0.3, Z(11) + 0.3, X(40) + 0.12, Z(11) + 0.3, 0.08);
  // 斑马线
  for (let r = 0; r < 12; r++) rect(Tp, E.white, X(40) + 0.24, Z(15) + 0.12 + r * 0.52, X(41) + 0.48, Z(15) + 0.4 + r * 0.52);
  // 方向箭头
  const arrow = (x, z, d) => Tp.put(flatPoly([[-0.45, -0.06], [0.1, -0.06], [0.1, -0.2], [0.5, 0], [0.1, 0.2], [0.1, 0.06], [-0.45, 0.06]].map(([u, v]) => [u * d, v * d])), E.white, x, 0, z, 0, 0, 0, O);
  for (let c = 6; c < 40; c += 8) { arrow(cx(c) + 0.625, Z(16.25), 1); arrow(cx(c) + 0.625, Z(18.75), -1); }
  hatch(X(ASRS.colMin), Z(14) - 0.16, X(ASRS.colMax + 1), Z(14) - 0.01);
  for (const c0 of WORKCELLS) hatch(X(c0 - 0.4), Z(CELL_ROWS.portRow) - 0.13, X(c0 + 3.4), Z(CELL_ROWS.portRow) - 0.01);

  // 停靠位角标
  const corner = (c, r, p) => {
    const h = CELL / 2 - 0.09, l = 0.24, x = cx(c), z = cz(r);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      line(p, x + sx * h, z + sz * (h + 0.03), x + sx * h, z + sz * (h - l), 0.06, Tp);
      line(p, x + sx * h, z + sz * h, x + sx * (h - l), z + sz * h, 0.06, Tp);
    }
  };
  const labels = [];
  ASRS.aisles.forEach((ca, a) => { labels.push([ca - 1, ASRS.dockRow, `I${a + 1}`, 1], [ca + 1, ASRS.dockRow, `O${a + 1}`, 1]); });
  WORKCELLS.forEach((c0, i) => labels.push([c0, CELL_ROWS.dock, `C${i + 1}A`, 1], [c0 + 2, CELL_ROWS.dock, `C${i + 1}B`, 1]));
  DOCK_ROWS.forEach((r, i) => labels.push([RECV.dockCol, r, `R${i + 1}`, 1], [SHIP.dockCol, r, `S${i + 1}`, 1]));
  CHARGER_COLS.forEach((c, i) => labels.push([c, 1, `⚡${i + 1}`, 2]));
  PARKING.forEach((p, i) => labels.push([p.c, p.r, `P${i + 1}`, 3]));
  for (const [c, r, , k] of labels) {
    if (k === 3) frame(E.white, cx(c) - 0.53, cz(r) - 0.56, cx(c) + 0.53, cz(r) + 0.56, 0.05);
    else corner(c, r, k === 2 ? E.blue : E.yellow);
  }
  layers.forEach((b, i) => b.flush(scene).forEach((m) => { m.layers.set(L_MAIN); m.castShadow = false; m.renderOrder = i; }));

  // ---- 编号图集：一次 draw call ----
  const N = 8, S = 128;
  const atlas = canvasTex(N * S, N * S, (ctx) => {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    labels.forEach(([, , t, k], i) => {
      ctx.fillStyle = [0, '#f0b400', '#9adcff', '#f0f2f2'][k];
      ctx.font = `800 ${t.length > 2 ? 58 : 70}px "Segoe UI", sans-serif`;
      ctx.fillText(t, (i % N + 0.5) * S, (((i / N) | 0) + 0.5) * S);
    });
  });
  const mb = new MeshBuilder();
  const quad = (x, z, w, u0, v0, u1, v1) => {
    const h = w / 2;
    mb.quad(mb.v(x - h, 0, z + h, 0, 1, 0, u0, v0), mb.v(x + h, 0, z + h, 0, 1, 0, u1, v0), mb.v(x + h, 0, z - h, 0, 1, 0, u1, v1), mb.v(x - h, 0, z - h, 0, 1, 0, u0, v1));
  };
  labels.forEach(([c, r], i) => {
    const u = (i % N) / N, v = 1 - (((i / N) | 0) + 1) / N;
    quad(cx(c) - 0.33, cz(r) + 0.36, 0.34, u, v, u + 1 / N, v + 1 / N);
  });
  addDecal(scene, mb.build(), atlas, 4);

  // ---- 二维码地标 ----
  const rnd = mulberry(21), Q = 4;
  const qr = canvasTex(512, 512, (ctx) => {
    for (let k = 0; k < Q * Q; k++) {
      const ox = (k % Q) * 128, oy = ((k / Q) | 0) * 128, m = 8;
      ctx.fillStyle = '#eceeee';
      ctx.beginPath(); ctx.roundRect(ox + 4, oy + 4, 120, 120, 12); ctx.fill();
      ctx.fillStyle = '#121314';
      for (let j = 0; j < 12; j++) for (let i = 0; i < 12; i++) if (i === 0 || j === 11 || ((i === 11 || j === 0) && (i + j) % 2) || (i && j && rnd() > 0.52)) ctx.fillRect(ox + 16 + i * m, oy + 16 + j * m, m + 0.4, m + 0.4);
    }
  });
  const qb = new MeshBuilder();
  for (let r = 0; r < ROWS - 1; r++) for (let c = 0; c < COLS; c++) {
    if (grid.isBlocked(c, r) || c === 40 || (c === 41 && r > 9)) continue;
    const k = (c * 7 + r * 13) % 16, u = (k % Q) / Q, v = ((k / Q) | 0) / Q, h = 0.085, x = cx(c), z = cz(r);
    qb.quad(qb.v(x - h, 0, z + h, 0, 1, 0, u, v), qb.v(x + h, 0, z + h, 0, 1, 0, u + 1 / Q, v), qb.v(x + h, 0, z - h, 0, 1, 0, u + 1 / Q, v + 1 / Q), qb.v(x - h, 0, z - h, 0, 1, 0, u, v + 1 / Q));
  }
  addDecal(scene, qb.build(), qr, 5);

  // ---- 喷涂大字 ----
  const text = (t, sub, x, z, w, rot, color = '#f0f2f2', alpha = 0.82) => {
    const W = 1024, H = 192;
    const tex = canvasTex(W, H, (ctx) => {
      ctx.globalAlpha = alpha;
      ctx.fillStyle = color;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '800 96px "Microsoft YaHei", sans-serif';
      ctx.fillText(t, W / 2, 62);
      ctx.font = '700 46px "Segoe UI", sans-serif';
      ctx.fillText(sub, W / 2, 152);
      // 磨损
      ctx.globalCompositeOperation = 'destination-out';
      ctx.globalAlpha = 1;
      for (let i = 0; i < 900; i++) { ctx.fillStyle = `rgba(0,0,0,${rnd() * 0.5})`; ctx.fillRect(rnd() * W, rnd() * H, 1 + rnd() * 7, 1 + rnd() * 1.6); }
    });
    const m = decal(tex, w, w * H / W, { rough: 0.5, layer: 4 });
    m.rotation.set(-Math.PI / 2, 0, rot);
    m.position.set(x, 0, z);
    m.layers.set(L_MAIN);
    m.receiveShadow = true;
    m.renderOrder = 4;
    scene.add(m);
  };
  text('AMR 主通道', 'MAIN LANE · MAX 1.8 m/s', cx(20) + 0.625, Z(18), 4.6, 0);
  text('AMR 主通道', 'MAIN LANE · MAX 1.8 m/s', cx(33) + 0.625, Z(17), 4.6, 0);
  text('充电区', 'CHARGING BAY', cx(7), Z(3), 3.2, 0, '#9adcff');
  text('收货区', 'RECEIVING', X(4), cz(16.5), 3.2, Math.PI / 2, '#f0b400');
  text('发货区', 'SHIPPING', X(44), cz(21.5), 3.2, -Math.PI / 2, '#f0b400');
  text('待命区', 'STANDBY', cx(7), Z(6) + 0.0, 2.6, 0);
  for (const c of [4, 14, 24, 34, 45]) text('人行通道', 'PEDESTRIAN ONLY', cx(c), Z(29.5) + 0.12, 3.0, 0, '#f0f2f2', 0.9);
}

function addDecal(scene, geo, tex, layer) {
  const m = decal(tex, 1, 1, { rough: 0.45, layer });
  m.geometry = geo;
  m.layers.set(L_MAIN);
  m.receiveShadow = true;
  m.renderOrder = layer;
  scene.add(m);
}
