// 托盘单元（LPN）：塑料川字托盘 + 定位工装 + 4 件减速机壳体（铸件毛坯 / 加工成品）
// 局部坐标：+z 为移载方向(长 1.0 m)，x 为宽(0.8 m)，原点在托盘底面中心
// 几百个托盘用实例化网格绘制：Load.group 只是一个坐标节点，LoadPool 每帧收集矩阵。
import * as THREE from 'three';
import { LOAD } from '../config.js';
import { rrect, circle, cyl, revolve, fillet } from '../core/geo.js';
import { P, paint, UBER } from '../core/paint.js';
import { bakeOnce } from '../core/batcher.js';

const PH = LOAD.PALLET_H, FIX_H = 0.05;
export const PART_BASE_Y = PH + FIX_H;
export const PART_SLOTS = [[-0.19, -0.24], [0.19, -0.24], [-0.19, 0.24], [0.19, 0.24]];
const TINT = paint(0xffffff, 0.6, 0, 'tint');
const TINT_D = paint(0xbbbbbb, 0.68, 0, 'tint');
const PALLET_COLORS = [0x1b4f93, 0x1b4f93, 0x1b4f93, 0x1d5fa8, 0x39424c, 0x2a6f5b].map((c) => new THREE.Color(c));

const baseGeo = bakeOnce('pallet', (b) => {
  // 面板带镂空条缝，周边加强唇边
  const holes = [];
  for (const x of [-0.27, -0.09, 0.09, 0.27]) for (const z of [-0.36, 0.36]) holes.push(rrect(0.12, 0.16, 0.02, 2, x, z));
  b.plan(TINT, rrect(LOAD.W, LOAD.L, 0.03, 4), PH - 0.026, PH, { bevel: 0.004, holes });
  b.plan(TINT_D, rrect(LOAD.W - 0.012, LOAD.L - 0.012, 0.028, 4), PH - 0.05, PH - 0.026, { bevel: 0, holes });
  for (const x of [-0.325, 0, 0.325]) {
    b.box(TINT_D, 0.13, 0.018, LOAD.L - 0.02, x, 0.009, 0, 0, { c: 0.004 });
    for (const z of [-0.42, 0, 0.42]) {
      b.plan(TINT, rrect(0.125, 0.14, 0.02, 3, x, z), 0.016, PH - 0.048, { bevel: 0.003 });
      b.box(TINT_D, 0.128, 0.05, 0.05, x, 0.055, z, 0, { c: 0.002, cast: false });
    }
  }
  // 工装板 + 定位销
  b.box(P.anthracite, 0.7, FIX_H - 0.012, 0.92, 0, PH + 0.019, 0, 0, { c: 0.005 });
  b.box(P.steelGrey, 0.68, 0.012, 0.9, 0, PH + FIX_H - 0.006, 0, 0, { c: 0.003 });
  for (const [x, z] of PART_SLOTS) for (const [sx, sz] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
    b.cyl(P.brass, 0.012, 0.045, x + sx * 0.146, PART_BASE_Y + 0.02, z + sz * 0.166, 'y', 10);
  }
  b.box(P.white, 0.13, 0.05, 0.003, 0.2, 0.082, LOAD.L / 2 - 0.007, 0, { cast: false });
  b.box(P.black, 0.1, 0.022, 0.004, 0.2, 0.088, LOAD.L / 2 - 0.006, 0, { cast: false });
});

// 工件：顶部留有 110 mm 宽夹持凸台，供机器人两指夹取
function part(b, done, x = 0, z = 0) {
  const A = done ? P.brushed : P.aluCast, B = done ? P.chrome : P.aluCast;
  b.at(x, 0, z, 0, () => {
    const bv = done ? 0.003 : 0.01;
    b.plan(A, rrect(0.25, 0.29, 0.03, 4), 0, 0.024, { bevel: bv, holes: done ? [[-0.1, -0.12], [0.1, -0.12], [-0.1, 0.12], [0.1, 0.12]].map(([u, v]) => circle(0.009, 10, u, v)) : [] });
    b.plan(A, fillet([[-0.1, -0.115], [0.1, -0.115], [0.1, 0.115], [-0.1, 0.115]], 0.045, 5), 0.02, 0.132, { bevel: done ? 0.006 : 0.014 });
    // 加强筋
    for (const s of [-1, 1]) for (const v of [-0.06, 0.06]) b.box(A, 0.034, 0.09, 0.012, s * 0.104, 0.065, v, 0, { c: 0.003 });
    // 输入/输出轴承座
    for (const s of [-1, 1]) {
      b.cyl(B, 0.052, 0.03, 0, 0.076, s * 0.122, 'z', 24, { c: done ? 0.003 : 0.008 });
      if (done) b.cyl(P.black, 0.034, 0.004, 0, 0.076, s * 0.1365, 'z', 20, { c: 0, cast: false });
    }
    // 夹持凸台
    b.plan(A, rrect(0.108, 0.17, 0.022, 4), 0.125, 0.196, { bevel: done ? 0.003 : 0.008 });
    if (done) {
      b.put(revolve([[0.026, 0.196], [0.026, 0.2], [0.04, 0.2], [0.04, 0.196]], 22), P.chrome);
      b.cyl(P.black, 0.026, 0.002, 0, 0.1968, 0, 'y', 20, { c: 0, cast: false });
      for (const v of [-0.065, 0.065]) b.bolt(P.steelDark, 0, 0.198, v, 'y', 0.009);
    } else b.cyl(P.aluCast, 0.02, 0.012, 0.03, 0.2, 0.04, 'y', 12);
  });
}
const PART_GEO = { raw: bakeOnce('partRaw', (b) => part(b, false)), done: bakeOnce('partDone', (b) => part(b, true)) };
const MERGED = Object.fromEntries(['raw', 'done'].map((k) => [k, bakeOnce('parts4' + k, (b) => {
  b.at(0, PART_BASE_Y, 0, 0, () => PART_SLOTS.forEach(([x, z]) => part(b, k === 'done', x, z)));
})]));

// 远景简模：只留轮廓，几百托货物也不拖慢画面
const FAR_BASE = bakeOnce('palletFar', (b) => {
  const c = { c: 0 };
  b.box(TINT, LOAD.W, 0.05, LOAD.L, 0, PH - 0.025, 0, 0, c);
  for (const x of [-0.325, 0, 0.325]) { b.box(TINT_D, 0.13, 0.018, LOAD.L, x, 0.009, 0, 0, c); for (const z of [-0.42, 0, 0.42]) b.box(TINT, 0.125, 0.08, 0.14, x, 0.055, z, 0, c); }
  b.box(P.steelGrey, 0.7, FIX_H, 0.92, 0, PH + FIX_H / 2, 0, 0, c);
});
const FAR_PARTS = Object.fromEntries(['raw', 'done'].map((k) => [k, bakeOnce('partsFar' + k, (b) => {
  const p = k === 'done' ? P.brushed : P.aluCast, c = { c: 0 };
  for (const [x, z] of PART_SLOTS) {
    b.box(p, 0.25, 0.024, 0.29, x, PART_BASE_Y + 0.012, z, 0, c);
    b.plan(p, fillet([[x - 0.1, z - 0.115], [x + 0.1, z - 0.115], [x + 0.1, z + 0.115], [x - 0.1, z + 0.115]], 0.04, 1), PART_BASE_Y + 0.02, PART_BASE_Y + 0.132, { bevel: 0.012 });
    b.box(p, 0.108, 0.07, 0.17, x, PART_BASE_Y + 0.161, z, 0, c);
    b.put(cyl(0.052, 0.27, 10, 0), p, x, PART_BASE_Y + 0.076, z, Math.PI / 2);
  }
})]));
const LIVE = new Set();
let SEQ = 1;

export class Load {
  constructor(kind = 'raw') {
    this.id = 'LPN' + String(100000 + SEQ);
    this.tint = PALLET_COLORS[(SEQ * 7) % PALLET_COLORS.length];
    SEQ++;
    this.kind = kind;
    this.group = new THREE.Group();
    this.group.name = this.id;
    this.parts = null;
    this.created = 0;
    this.history = [];
    LIVE.add(this);
  }

  // 拆分为 4 个独立工件（供机器人逐件抓取）
  explode() {
    if (this.parts) return;
    this.parts = PART_SLOTS.map(([x, z]) => {
      const m = new THREE.Mesh(PART_GEO[this.kind], UBER);
      m.position.set(x, PART_BASE_Y, z);
      m.castShadow = m.receiveShadow = true;
      this.group.add(m);
      return m;
    });
  }

  finishPart(mesh) {
    mesh.geometry = PART_GEO.done;
  }

  implode(kind) {
    this.kind = kind;
    if (this.parts) for (const p of this.parts) p.removeFromParent();
    this.parts = null;
  }

  partLocal(i) {
    const [x, z] = PART_SLOTS[i];
    return new THREE.Vector3(x, PART_BASE_Y, z);
  }

  dispose() {
    LIVE.delete(this);
    this.group.removeFromParent();
  }
}

export class LoadPool {
  constructor(scene, max = 760) {
    const mk = (geo, colored) => {
      const m = new THREE.InstancedMesh(geo, UBER, max);
      m.castShadow = m.receiveShadow = true;
      m.frustumCulled = false;
      m.count = 0;
      if (colored) m.setColorAt(0, new THREE.Color());
      scene.add(m);
      return m;
    };
    this.lod = [[baseGeo, MERGED], [FAR_BASE, FAR_PARTS]].map(([base, parts]) => ({
      base: mk(base, true), raw: mk(parts.raw), done: mk(parts.done),
    }));
    this.max = max;
  }

  // 需在 scene.updateMatrixWorld() 之后调用；按与相机的距离分到近/远两组
  sync(scene, cam, near = 10) {
    const n = this.lod.map(() => ({ base: 0, raw: 0, done: 0 }));
    for (const l of LIVE) {
      let o = l.group, ok = true;
      while (o) { if (!o.visible) { ok = false; break; } if (!o.parent) { ok = o === scene; break; } o = o.parent; }
      if (!ok) continue;
      const mw = l.group.matrixWorld, e = mw.elements;
      const i = Math.hypot(e[12] - cam.x, e[13] - cam.y, e[14] - cam.z) < near ? 0 : 1;
      const L = this.lod[i], c = n[i];
      if (c.base >= this.max) continue;
      L.base.setMatrixAt(c.base, mw);
      L.base.setColorAt(c.base++, l.tint);
      if (!l.parts) L[l.kind].setMatrixAt(c[l.kind]++, mw);
    }
    this.lod.forEach((L, i) => {
      for (const k in L) { L[k].count = n[i][k]; L[k].instanceMatrix.needsUpdate = true; }
      L.base.instanceColor.needsUpdate = true;
    });
  }
}
