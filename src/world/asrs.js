// 自动化立体仓库 AS/RS：横梁式高位货架 + 单立柱巷道堆垛机 + 出入库站台
import * as THREE from 'three';
import { ASRS, CELL, TRANSFER_H } from '../config.js';
import { cx, cz } from '../core/grid.js';
import { Batcher, bakeOnce, solid } from '../core/batcher.js';
import { P } from '../core/paint.js';
import { fillet, flatQuad, once, pipe, prism, revolve, rrect } from '../core/geo.js';
import { M, lightMat, signMesh, tiledPlane } from '../core/materials.js';
import { Proc, moveAxis, all } from '../core/proc.js';
import { Conveyor, Accumulator, gearMotor } from './conveyor.js';
import { Load } from './load.js';

const DEPTH = 1.0;        // 货架进深(立柱前后距)
const BEAM_H = 0.12;
const FORK_EXT = CELL;    // 货叉伸出距离（巷道中心 → 货位中心）

export const levelY = (l) => ASRS.level0Y + l * ASRS.levelPitch;

export class ASRSSystem {
  constructor(scene, grid, events) {
    this.scene = scene;
    this.events = events;
    this.slots = [];
    this.cranes = [];
    this.inPorts = [];
    this.outPorts = [];
    this.retrieveQueue = [];  // 尚未分配到巷道的出库需求

    // 阻挡：货架区 + 站台
    grid.blockRect(ASRS.colMin, 0, ASRS.colMax, ASRS.portRows[1]);

    const b = new Batcher();
    this.buildRacks(b);
    this.buildRails(b);
    b.flush(scene);

    ASRS.aisles.forEach((ca, a) => {
      this.cranes.push(new StackerCrane(scene, this, a, ca));
      this.buildPorts(scene, a, ca);
    });
    this.fillInitial();
  }

  get capacity() {
    return this.slots.length;
  }

  get stock() {
    let n = 0;
    for (const s of this.slots) if (s.load && !s.reserved) n++;
    return n;
  }

  get occupied() {
    let n = 0;
    for (const s of this.slots) if (s.load || s.incoming) n++;
    return n;
  }

  // ---------------------------------------------------------------- 静态货架
  buildRacks(b) {
    const H = ASRS.rackH;
    const noCast = { cast: false };
    const post = fillet([[-0.045, -0.035], [0.045, -0.035], [0.045, 0.035], [0.024, 0.035], [0.024, 0.012], [-0.024, 0.012], [-0.024, 0.035], [-0.045, 0.035]], 0.005, 2);
    const postGeo = prism(post, H, { bevel: 0 });
    const hole = flatQuad(0.014, 0.026);
    const beamGeo = prism(rrect(0.045, BEAM_H, 0.01, 2), CELL - 0.1, { bevel: 0.002 });
    const rackCols = [];
    ASRS.aisles.forEach((ca, a) => rackCols.push({ col: ca - 1, aisle: a, side: -1 }, { col: ca + 1, aisle: a, side: 1 }));

    for (const rc of rackCols) {
      const X = cx(rc.col);
      for (let r = 0; r <= ASRS.bays; r++) {
        const z = cz(r) - CELL / 2;
        for (const sx of [-1, 1]) {
          const x = X + sx * DEPTH / 2;
          // Ω 型冲孔立柱（开口朝货架内侧）
          b.put(postGeo, P.rackBlue, x, H / 2, z, Math.PI / 2, 0, sx > 0 ? Math.PI / 2 : -Math.PI / 2);
          for (let y = 0.25; y < H - 0.1; y += 0.15) for (const dz of [-0.022, 0.022]) b.put(hole, P.steelDark, x + sx * 0.0362, y, z + dz, 0, 0, -sx * Math.PI / 2, noCast);
          b.box(P.steelGrey, 0.15, 0.012, 0.13, x, 0.006, z, 0, { c: 0.003 });
          b.bolt(P.galv, x + 0.055, 0.016, z - 0.045, 'y', 0.01);
          b.bolt(P.galv, x - 0.055, 0.016, z + 0.045, 'y', 0.01);
        }
        // 框架 C 型撑：水平 + Z 字斜撑
        let y = 0.18, s = 1;
        while (y < H - 0.6) {
          const y2 = Math.min(y + 1.1, H - 0.15);
          b.beam(P.rackBlue, [X - s * (DEPTH / 2 - 0.05), y, z], [X + s * (DEPTH / 2 - 0.05), y2, z], 0.03, 0.036);
          y = y2;
          s = -s;
        }
        for (const yy of [0.14, H - 0.12]) b.box(P.rackBlue, DEPTH - 0.06, 0.036, 0.03, X, yy, z);
      }
      for (let r = 0; r < ASRS.bays; r++) {
        const zc = cz(r);
        for (let l = 0; l < ASRS.levels; l++) {
          const y = levelY(l) - BEAM_H / 2;
          for (const sx of [-1, 1]) {
            const x = X + sx * (DEPTH / 2 - 0.02);
            b.put(beamGeo, P.rackOrange, x, y, zc);
            // 挂片
            for (const sz of [-1, 1]) b.box(P.rackOrange, 0.012, 0.2, 0.05, x + sx * 0.024, y - 0.015, zc + sz * (CELL / 2 - 0.065), 0, { c: 0.002, cast: false });
          }
          for (const sz of [-0.33, 0, 0.33]) b.box(P.galv, DEPTH - 0.08, 0.03, 0.055, X, levelY(l) - 0.017, zc + sz, 0, { c: 0.003 });
          // 货位条码标签
          b.box(P.white, 0.004, 0.05, 0.13, X - rc.side * (DEPTH / 2 + 0.004), y, zc + 0.3, 0, { c: 0, cast: false });
          for (let k = 0; k < 5; k++) b.box(P.black, 0.005, 0.028, 0.004 + (k % 3) * 0.003, X - rc.side * (DEPTH / 2 + 0.0045), y - 0.004, zc + 0.262 + k * 0.018, 0, { c: 0, cast: false });
        }
      }
      // 端部防撞护脚（弧形钢板）
      const zEnd = cz(ASRS.bays) - CELL / 2;
      for (const sx of [-1, 1]) {
        b.plan(P.safetyYellow, fillet([[X + sx * 0.5 - 0.09, zEnd + 0.03], [X + sx * 0.5 - 0.09, zEnd + 0.13], [X + sx * 0.5 + 0.09, zEnd + 0.13], [X + sx * 0.5 + 0.09, zEnd + 0.03], [X + sx * 0.5 + 0.07, zEnd + 0.03], [X + sx * 0.5 + 0.07, zEnd + 0.11], [X + sx * 0.5 - 0.07, zEnd + 0.11], [X + sx * 0.5 - 0.07, zEnd + 0.03]], 0.012, 3), 0.01, 0.42, { bevel: 0.004 });
        b.box(P.black, 0.183, 0.05, 0.104, X + sx * 0.5, 0.3, zEnd + 0.081, 0, { c: 0.01, cast: false });
      }
      // 端架封板（巷道编号大牌挂在此处）
      b.box(P.rackBlue, DEPTH + 0.06, 1.7, 0.03, X, H - 1.35, zEnd + 0.06, 0, { c: 0.008 });
      // 背拉斜撑
      for (let r = 1; r < ASRS.bays; r += 4) {
        const xb = X + rc.side * (DEPTH / 2 + 0.045);
        for (let l = 0; l < ASRS.levels; l += 2) b.rod(P.galv, [xb, levelY(l), cz(r) - CELL / 2], [xb, Math.min(H - 0.2, levelY(l + 2)), cz(r + 1) - CELL / 2], 0.008, 6);
      }
    }

    // 巷道顶部门架梁 + 喷淋主管/支管/喷头 + 火灾探测吸气管
    ASRS.aisles.forEach((ca) => {
      const X = cx(ca);
      for (let r = 0; r <= ASRS.bays; r += 2) {
        b.box(P.rackBlue, CELL * 2 + DEPTH, 0.1, 0.07, X, H + 0.02, cz(r) - CELL / 2, 0, { c: 0.006 });
      }
      for (const sx of [-1, 1]) {
        const px = X + sx * CELL;
        b.rod(P.pipeRed, [px, H + 0.24, cz(0) - CELL / 2], [px, H + 0.24, cz(ASRS.bays) - CELL / 2], 0.04, 12);
        for (let r = 0; r < ASRS.bays; r += 2) {
          b.cyl(P.pipeRed, 0.052, 0.05, px, H + 0.24, cz(r), 'z', 12);
          b.cyl(P.brass, 0.014, 0.09, px, H + 0.17, cz(r), 'y', 8);
        }
      }
    });
    const xa = cx(ASRS.colMin), xb = cx(ASRS.colMax), zb = cz(0) - CELL / 2 + 0.08;
    b.put(pipe([[xa - 0.9, 0.2, zb], [xa - 0.9, H + 0.24, zb], [xb, H + 0.24, zb]], 0.06, { bend: 0.16, radial: 14 }), P.pipeRed);
    b.cyl(P.red, 0.11, 0.1, xa - 0.9, 1.2, zb + 0.16, 'z', 22);
    b.cyl(P.pipeRed, 0.09, 0.2, xa - 0.9, 1.2, zb, 'y', 18);
  }

  buildRails(b) {
    const H = ASRS.rackH;
    for (const ca of ASRS.aisles) {
      const X = cx(ca);
      const z0 = cz(0) - CELL / 2 + 0.05, z1 = cz(ASRS.portRows[0]) + CELL / 2;
      const L = z1 - z0, zc = (z0 + z1) / 2;
      // 地轨：轨底 + 腹板 + 轨头，扣件等距
      b.box(P.steelDark, 0.26, 0.02, L, X, 0.01, zc);
      b.box(P.steelGrey, 0.02, 0.08, L, X, 0.055, zc);
      b.box(P.chrome, 0.06, 0.03, L, X, 0.115, zc, 0, { c: 0.006 });
      for (let z = z0 + 0.3; z < z1; z += 0.6) for (const s of [-1, 1]) {
        b.box(P.steelGrey, 0.05, 0.022, 0.07, X + s * 0.07, 0.03, z, 0, { cast: false });
        b.bolt(P.galv, X + s * 0.075, 0.046, z, 'y', 0.012);
      }
      // 滑触线
      b.box(P.safetyYellow, 0.04, 0.05, L, X - CELL / 2 + 0.2, 0.2, zc, 0, { c: 0.008 });
      // 天轨（工字钢）
      b.box(P.steelGrey, 0.1, 0.014, L, X, H + 0.13, zc);
      b.box(P.steelGrey, 0.014, 0.12, L, X, H + 0.07, zc);
      // 端部液压缓冲器
      for (const [z, d] of [[z0 + 0.05, 1], [z1 - 0.05, -1]]) {
        b.box(P.safetyYellow, 0.3, 0.42, 0.1, X, 0.22, z, 0, { c: 0.012 });
        b.cyl(P.chrome, 0.03, 0.16, X, 0.3, z + d * 0.12, 'z', 14);
        b.cyl(P.rubber, 0.055, 0.05, X, 0.3, z + d * 0.22, 'z', 18);
      }
      // 巷道口安全门
      const zf = cz(ASRS.portRows[1]) + CELL / 2 - 0.05;
      for (const s of [-1, 1]) {
        b.box(P.safetyYellow, 0.07, 2.1, 0.07, X + s * (CELL / 2 - 0.06), 1.05, zf, 0, { c: 0.008 });
        b.box(P.safetyYellow, 0.16, 0.012, 0.16, X + s * (CELL / 2 - 0.06), 0.006, zf);
        b.box(P.black, 0.024, 1.8, 0.024, X + s * (CELL / 2 - 0.13), 1.1, zf);
        b.box(P.safetyYellow, 0.06, 2.1, 0.06, X + s * (CELL / 2 - 0.03), 1.05, cz(ASRS.portRows[0]) - CELL / 2, 0, { c: 0.006 });
      }
      b.box(P.safetyYellow, CELL - 0.05, 0.07, 0.07, X, 2.12, zf, 0, { c: 0.008 });
      for (const y of [0.2, 1.1, 2.0]) b.box(P.black, CELL - 0.26, 0.024, 0.024, X, y, zf);
      b.add(tiledPlane(CELL - 0.28, 1.8, 0.24), M.fenceMesh, new THREE.Matrix4().makeTranslation(X, 1.1, zf), { cast: false });
      b.box(P.anthracite, 0.09, 0.16, 0.06, X + CELL / 2 - 0.13, 1.15, zf + 0.05, 0, { c: 0.01 });
      b.cyl(P.red, 0.018, 0.02, X + CELL / 2 - 0.13, 1.19, zf + 0.09, 'z', 14);
      b.cyl(P.glowBlue, 0.01, 0.01, X + CELL / 2 - 0.13, 1.12, zf + 0.085, 'z', 10);
    }
    // 巷道电控柜（货架西侧靠墙）
    for (let i = 0; i < 4; i++) {
      const x = cx(ASRS.colMax) + 1.15, z = cz(1.2 + i * 0.72);
      b.box(P.lightGrey, 0.5, 2.0, 0.86, x, 1.1, z, 0, { c: 0.01 });
      b.box(P.anthracite, 0.52, 0.1, 0.88, x, 0.05, z);
      b.box(P.white, 0.012, 1.86, 0.8, x + 0.25, 1.12, z, 0, { c: 0.004 });
      b.box(P.black, 0.03, 0.18, 0.03, x + 0.265, 1.15, z + 0.3, 0, { c: 0.006 });
      b.box(P.glossBlack, 0.01, 0.2, 0.32, x + 0.257, 1.62, z, 0, { c: 0.003 });
      for (let k = 0; k < 3; k++) b.cyl([P.green, P.safetyYellow, P.red][k], 0.014, 0.014, x + 0.262, 1.42, z - 0.1 + k * 0.08, 'x', 12);
    }
  }

  // ---------------------------------------------------------------- 站台
  buildPorts(scene, a, ca) {
    const [rCrane, rHand] = ASRS.portRows;
    const zA = cz(rHand) + CELL / 2 - 0.02, zB = cz(rCrane) - CELL / 2 + 0.06;
    const tHand = (zA - cz(rHand)) / (zA - zB);
    const tCrane = (zA - cz(rCrane)) / (zA - zB);

    // 入库口（西侧）：AMR → 站台 → 堆垛机取货位
    const cin = new Conveyor(scene, { x: cx(ca - 1), z: zA }, { x: cx(ca - 1), z: zB }, { guides: true });
    const accIn = new Accumulator(cin, [tHand, tCrane], { loadYaw: 0 });
    // 出库口（东侧）：堆垛机放货位 → 站台 → AMR
    const cout = new Conveyor(scene, { x: cx(ca + 1), z: zB }, { x: cx(ca + 1), z: zA }, { guides: true });
    const accOut = new Accumulator(cout, [1 - tCrane, 1 - tHand], { loadYaw: 0 });

    const inPort = {
      id: `IN-${a + 1}`, name: `立库${a + 1}#入库口`, kind: 'asrsIn', aisle: a,
      dock: { c: ca - 1, r: ASRS.dockRow }, yaw: Math.PI,
      handoff: new THREE.Vector3(cx(ca - 1), TRANSFER_H, cz(rHand)), loadYaw: 0,
      acc: accIn, reservedIn: null,
      canAccept: () => accIn.canEnter(),
      accept: (load) => {
        accIn.put(load);
        this.events.log('asrs', `${load.id} 到达 ${inPort.name}`);
      },
      setRoll: (on) => { accIn.roll = on; },
    };
    const outPort = {
      id: `OUT-${a + 1}`, name: `立库${a + 1}#出库口`, kind: 'asrsOut', aisle: a,
      dock: { c: ca + 1, r: ASRS.dockRow }, yaw: Math.PI,
      handoff: new THREE.Vector3(cx(ca + 1), TRANSFER_H, cz(rHand)), loadYaw: 0,
      acc: accOut, pendingPick: null,
      ready: () => (accOut.moving ? null : accOut.head()),
      take: () => accOut.takeHead(),
      setRoll: (on) => { accOut.roll = on; },
    };
    this.inPorts.push(inPort);
    this.outPorts.push(outPort);

    // 巷道口标牌 + 端架大号编号
    const sign = signMesh([{ t: `巷道 ${a + 1}`, size: 84, weight: 800 }, { t: `AISLE ${a + 1}`, size: 44, color: '#ffc233' }],
      1.1, 0.46, { w: 384, bg: '#10294a', bar: '#e85f10' });
    sign.position.set(cx(ca), 2.42, cz(ASRS.portRows[1]) + CELL / 2 - 0.02);
    scene.add(sign);
    for (const s of [-1, 1]) {
      const no = signMesh([{ t: `${a + 1}${s < 0 ? 'L' : 'R'}`, size: 210, weight: 800 }], 0.86, 1.2, { w: 256, bg: '#144a94' });
      no.position.set(cx(ca + s), ASRS.rackH - 1.35, cz(ASRS.bays) - CELL / 2 + 0.0785);
      scene.add(no);
    }
  }

  // ---------------------------------------------------------------- 库存
  fillInitial() {
    ASRS.aisles.forEach((ca, a) => {
      for (const side of [-1, 1]) {
        for (let bay = 0; bay < ASRS.bays; bay++) {
          for (let l = 0; l < ASRS.levels; l++) {
            const slot = {
              aisle: a, side, bay, level: l, load: null, reserved: false, incoming: false,
              pos: new THREE.Vector3(cx(ca + side), levelY(l), cz(bay)),
              code: `${a + 1}-${side < 0 ? 'L' : 'R'}-${String(bay + 1).padStart(2, '0')}-${l + 1}`,
            };
            this.slots.push(slot);
          }
        }
      }
    });
    for (const s of this.slots) {
      if (Math.random() < ASRS.initialFill) {
        const load = new Load('raw');
        load.created = -Math.random() * 3600;
        load.group.position.copy(s.pos);
        this.scene.add(load.group);
        s.load = load;
      }
    }
  }

  // 为出库需求选择货位：先进先出，兼顾堆垛机负载
  requestRetrieval(dest) {
    let best = null, bestScore = Infinity;
    for (const s of this.slots) {
      if (!s.load || s.reserved) continue;
      const crane = this.cranes[s.aisle];
      const score = s.load.created + crane.workload * 60;
      if (score < bestScore) {
        bestScore = score;
        best = s;
      }
    }
    if (!best) return false;
    best.reserved = true;
    best.load.dest = dest;
    this.cranes[best.aisle].jobs.push({ type: 'retrieve', slot: best });
    return true;
  }

  // 为入库选择货位：靠近站台、低层优先（行程时间最短）
  chooseSlot(aisle) {
    let best = null, bestT = Infinity;
    const zPort = cz(ASRS.portRows[0]);
    for (const s of this.slots) {
      if (s.aisle !== aisle || s.load || s.incoming) continue;
      const tz = Math.abs(s.pos.z - zPort) / ASRS.crane.vTravel;
      const ty = Math.abs(s.pos.y - TRANSFER_H) / ASRS.crane.vLift;
      const t = Math.max(tz, ty) + Math.random() * 0.4;
      if (t < bestT) {
        bestT = t;
        best = s;
      }
    }
    return best;
  }

  freeSlots(aisle) {
    let n = 0;
    for (const s of this.slots) if (s.aisle === aisle && !s.load && !s.incoming) n++;
    return n;
  }

  update(dt) {
    for (const p of this.inPorts) p.acc.update(dt);
    for (const p of this.outPorts) p.acc.update(dt);
    for (const c of this.cranes) c.update(dt);
  }
}

// ==================================================================== 堆垛机
class StackerCrane {
  constructor(scene, asrs, aisle, col) {
    this.asrs = asrs;
    this.aisle = aisle;
    this.x = cx(col);
    this.jobs = [];
    this.state = '空闲';
    this.busyTime = 0;
    this.cycles = 0;
    this.lastType = 'retrieve';
    this.travel = { pos: cz(ASRS.portRows[0]), vel: 0 };
    this.lift = { pos: TRANSFER_H - 0.06, vel: 0 };
    this.fork = { pos: 0, vel: 0 };
    this.proc = null;
    this.build(scene);
    this.sync();
  }

  get workload() {
    return this.jobs.length + (this.proc ? 1 : 0);
  }

  build(scene) {
    const H = ASRS.rackH;
    const g = new THREE.Group();
    this.group = g;
    solid(bakeOnce('crane', (b) => {
      const Y = P.craneYellow, D = P.steelDark;
      // ---- 下横梁：箱形梁 + 两端轮箱 ----
      b.side(Y, fillet([[-0.68, 0.2], [1.2, 0.2], [1.2, 0.46], [0.95, 0.52], [-0.45, 0.42], [-0.68, 0.36]], 0.03, 4), 0, 0.26, { bevel: 0.012 });
      for (const z of [-0.5, 1.0]) {
        for (const s of [-1, 1]) b.side(D, fillet([[z - 0.2, 0.12], [z + 0.2, 0.12], [z + 0.17, 0.42], [z - 0.17, 0.42]], 0.03, 4), s * 0.12, 0.05, { bevel: 0.008 });
        b.cyl(P.chrome, 0.125, 0.09, 0, 0.255, z, 'x', 30, { c: 0.012 });
        for (const s of [-1, 1]) { b.cyl(P.steelGrey, 0.055, 0.02, s * 0.152, 0.255, z, 'x', 20); b.cyl(P.rubber, 0.03, 0.03, s * 0.05, 0.13, z + 0.24, 'y', 12); }
      }
      for (const [z, d] of [[-0.72, -1], [1.24, 1]]) { b.cyl(P.steelGrey, 0.03, 0.08, 0, 0.3, z, 'z', 14); b.cyl(P.rubber, 0.055, 0.05, 0, 0.3, z + d * 0.05, 'z', 18); }
      // 行走减速电机
      gearMotor(b, 0.26, 0.26, 1.0, -1);
      // ---- 立柱：箱形截面、拼接法兰、导轨、齿条 ----
      const m0 = 0.5, mH = H - 0.62;
      b.box(Y, 0.3, mH, 0.36, 0, m0 + mH / 2, 0.64, 0, { c: 0.02 });
      b.side(Y, fillet([[0.36, 0.46], [1.05, 0.46], [0.84, 0.95, 0.1], [0.44, 0.95, 0.1]], 0.02, 5), 0, 0.2, { bevel: 0.01 });
      for (const s of [-1, 1]) b.box(P.chrome, 0.03, mH - 0.2, 0.05, s * 0.12, m0 + mH / 2, 0.448, 0, { c: 0.005 });
      for (let i = 0; i < 40; i++) b.box(P.steelGrey, 0.05, 0.03, 0.018, 0, 0.7 + i * ((mH - 0.5) / 40), 0.452, 0, { c: 0.004, cast: false });
      for (const f of [0.34, 0.67]) {
        b.box(Y, 0.4, 0.05, 0.46, 0, m0 + mH * f, 0.64, 0, { c: 0.008 });
        for (const s of [-1, 1]) for (const z of [0.46, 0.64, 0.82]) b.bolt(P.galv, s * 0.176, m0 + mH * f + 0.03, z, 'y', 0.012);
      }
      // 钢丝绳 + 顶部滑轮组 + 卷扬
      for (const s of [-1, 1]) b.rod(P.steelDark, [s * 0.05, 0.9, 0.405], [s * 0.05, H - 0.2, 0.405], 0.006, 6);
      b.cyl(D, 0.13, 0.05, 0.04, H - 0.18, 0.5, 'x', 28);
      b.cyl(P.steelGrey, 0.1, 0.3, 0, 0.72, 0.98, 'x', 26);
      gearMotor(b, 0.23, 0.72, 0.98, -1);
      // 爬梯 + 护笼
      for (const s of [-1, 1]) b.box(P.safetyYellow, 0.025, mH - 0.2, 0.03, s * 0.15, 0.7 + mH / 2, 0.9, 0, { c: 0.004 });
      for (let y = 0.95; y < mH + 0.4; y += 0.28) b.rod(P.safetyYellow, [-0.15, y, 0.9], [0.15, y, 0.9], 0.009, 6);
      for (let y = 2.4; y < H - 0.3; y += 0.9) b.put(pipe([[-0.17, y, 0.9], [-0.22, y, 1.12], [-0.12, y, 1.3], [0.12, y, 1.3], [0.22, y, 1.12], [0.17, y, 0.9]], 0.009, { radial: 6, bend: 0.08 }), P.safetyYellow);
      for (const x of [-0.12, 0.12]) b.box(P.safetyYellow, 0.03, H - 2.9, 0.006, x, 2.4 + (H - 2.9) / 2, 1.3, 0, { c: 0, cast: false });
      // ---- 上横梁 + 导向轮 ----
      b.side(Y, fillet([[0.1, H - 0.16], [1.0, H - 0.16], [1.0, H - 0.02], [0.1, H - 0.02]], 0.03, 4), 0, 0.22, { bevel: 0.01 });
      for (const z of [0.2, 0.9]) for (const s of [-1, 1]) {
        b.cyl(P.rubber, 0.045, 0.04, s * 0.06, H + 0.04, z, 'y', 18);
        b.cyl(P.steelGrey, 0.02, 0.06, s * 0.06, H + 0.03, z, 'y', 12);
      }
      // ---- 车载电控柜 ----
      b.box(P.lightGrey, 0.38, 1.1, 0.24, 0, 1.55, 1.06, 0, { c: 0.012 });
      b.box(P.white, 0.34, 1.04, 0.012, 0, 1.55, 1.183, 0, { c: 0.004 });
      b.box(P.glossBlack, 0.2, 0.13, 0.01, 0, 1.88, 1.19, 0, { c: 0.003 });
      b.box(P.glowBlue, 0.15, 0.08, 0.004, 0, 1.88, 1.196, 0, { c: 0, cast: false });
      for (let i = 0; i < 5; i++) b.box(P.midGrey, 0.22, 0.01, 0.01, 0, 1.2 + i * 0.03, 1.192, 0, { c: 0, cast: false });
      b.box(P.white, 0.16, 0.16, 0.03, 0, 0.62, -0.62, 0, { c: 0.006 });
      b.box(P.steelGrey, 0.03, 0.2, 0.03, 0, 0.5, -0.62);
    }), g);

    const warn = new THREE.Mesh(once('craneWarn', () => revolve([[0, 0], [0.055, 0], [0.055, 0.02], [0.05, 0.1], [0.03, 0.13], [0, 0.135]], 20)), lightMat(0xffa000, 1.2));
    warn.position.set(0, H + 0.0, 0.62);
    g.add(warn);
    this.beacon = warn;

    // ---- 载货台 ----
    const car = new THREE.Group();
    this.carriage = car;
    solid(bakeOnce('craneCar', (b) => {
      const Y = P.craneYellow;
      b.box(Y, 0.46, 0.82, 0.1, 0, 0.34, 0.4, 0, { c: 0.014 });
      for (const s of [-1, 1]) {
        b.side(Y, fillet([[-0.62, -0.13], [0.45, -0.13], [0.45, 0.72], [0.36, 0.72, 0.04], [0.2, 0.06, 0.16], [-0.62, -0.03]], 0.02, 5), s * 0.5, 0.05, { bevel: 0.008 });
        for (const y of [0.02, 0.66]) { b.cyl(P.rubber, 0.05, 0.035, s * 0.12, y, 0.455, 'x', 18); b.box(P.steelDark, 0.06, 0.1, 0.08, s * 0.19, y, 0.45); }
        b.rod(P.safetyYellow, [s * 0.53, 0.2, -0.6], [s * 0.53, 0.2, 0.3], 0.013, 8);
        b.rod(P.safetyYellow, [s * 0.53, -0.05, -0.6], [s * 0.53, 0.2, -0.6], 0.013, 8);
        b.box(P.black, 0.04, 0.05, 0.05, s * 0.535, 0.26, 0.3, 0, { c: 0.006 });
      }
      b.box(P.steelDark, 0.96, 0.05, 1.04, 0, -0.105, -0.08, 0, { c: 0.008 });
      b.box(Y, 1.0, 0.1, 0.05, 0, -0.08, -0.62, 0, { c: 0.01 });
      b.cyl(P.midGrey, 0.055, 0.2, 0.18, -0.03, -0.35, 'x', 18);
      b.cyl(P.steelGrey, 0.045, 0.7, 0, -0.045, 0.32, 'x', 14);
    }), car);
    g.add(car);

    // ---- 伸缩货叉（两级）----
    this.forkStages = [0, 1].map((i) => {
      const st = solid(bakeOnce('fork' + i, (b) => {
        for (const z of [-0.3, 0.2]) {
          if (i === 0) {
            b.box(P.steelGrey, 0.98, 0.04, 0.15, 0, -0.045, z, 0, { c: 0.006 });
            for (let k = 0; k < 5; k++) b.cyl(P.chrome, 0.016, 0.006, -0.4 + k * 0.2, -0.045, z + 0.077, 'z', 12, { cast: false });
          } else {
            b.box(P.chrome, 1.0, 0.024, 0.11, 0, -0.012, z, 0, { c: 0.005 });
            for (const x of [-0.3, 0.3]) b.box(P.rubber, 0.2, 0.004, 0.07, x, 0.001, z, 0, { c: 0.001, cast: false });
          }
        }
      }));
      car.add(st);
      return st;
    });
    this.forkTip = this.forkStages[1];
    scene.add(g);
  }

  sync() {
    this.group.position.set(this.x, 0, this.travel.pos);
    this.carriage.position.y = this.lift.pos;
    this.forkStages[0].position.x = this.fork.pos * 0.5;
    this.forkStages[1].position.x = this.fork.pos;
  }

  *pick(z, y, side, take) {
    const C = ASRS.crane;
    yield* all(
      moveAxis(this.travel, z, C.vTravel, C.aTravel),
      moveAxis(this.lift, y - 0.05, C.vLift, C.aLift),
    );
    yield* moveAxis(this.fork, side * FORK_EXT, C.vFork, C.aFork);
    const load = take();
    yield* moveAxis(this.lift, y + 0.07, 0.25, 0.6);
    this.forkTip.attach(load.group);
    yield* moveAxis(this.fork, 0, C.vFork, C.aFork);
    return load;
  }

  *place(load, z, y, side) {
    const C = ASRS.crane;
    yield* all(
      moveAxis(this.travel, z, C.vTravel, C.aTravel),
      moveAxis(this.lift, y + 0.07, C.vLift, C.aLift),
    );
    yield* moveAxis(this.fork, side * FORK_EXT, C.vFork, C.aFork);
    yield* moveAxis(this.lift, y - 0.05, 0.25, 0.6);
    this.asrs.scene.attach(load.group);
    load.group.position.y = y;
    yield* moveAxis(this.fork, 0, C.vFork, C.aFork);
  }

  *storeJob(port) {
    this.state = '入库作业';
    const load = port.acc.head();
    const slot = this.asrs.chooseSlot(this.aisle);
    if (!slot) return;
    slot.incoming = true;
    const zp = cz(ASRS.portRows[0]);
    yield* this.pick(zp, TRANSFER_H, -1, () => port.acc.takeHead());
    yield* this.place(load, slot.pos.z, slot.pos.y, slot.side);
    slot.incoming = false;
    slot.load = load;
    load.history.push('stored');
    this.asrs.events.log('asrs', `堆垛机${this.aisle + 1} 入库 ${load.id} → 货位 ${slot.code}`);
    this.asrs.events.count('stored');
  }

  *retrieveJob(job) {
    this.state = '出库作业';
    const slot = job.slot;
    const port = this.asrs.outPorts[this.aisle];
    const load = yield* this.pick(slot.pos.z, slot.pos.y, slot.side, () => slot.load);
    slot.load = null;
    slot.reserved = false;
    // 等待出库口空位
    while (!port.acc.canEnter()) yield;
    const zp = cz(ASRS.portRows[0]);
    yield* this.place(load, zp, TRANSFER_H, 1);
    port.acc.put(load);
    this.asrs.events.log('asrs', `堆垛机${this.aisle + 1} 出库 ${load.id} ← 货位 ${slot.code}`);
    this.asrs.events.count('retrieved');
  }

  *idleHome() {
    this.state = '待机';
    const C = ASRS.crane;
    yield* all(
      moveAxis(this.travel, cz(ASRS.portRows[0]) - CELL * 0.5, C.vTravel, C.aTravel),
      moveAxis(this.lift, TRANSFER_H + 0.3, C.vLift, C.aLift),
    );
  }

  nextJob() {
    const inPort = this.asrs.inPorts[this.aisle];
    const outPort = this.asrs.outPorts[this.aisle];
    const storeReady = inPort.acc.head() && !inPort.acc.moving && this.asrs.freeSlots(this.aisle) > 0;
    const retrieve = this.jobs.length > 0 && outPort.acc.count < 2 ? this.jobs[0] : null;
    // 出入库交替（复合作业），避免任一方向饥饿
    let pick = null;
    if (storeReady && retrieve) pick = this.lastType === 'store' ? 'retrieve' : 'store';
    else if (storeReady) pick = 'store';
    else if (retrieve) pick = 'retrieve';
    if (pick === 'store') {
      this.lastType = 'store';
      return this.storeJob(inPort);
    }
    if (pick === 'retrieve') {
      this.lastType = 'retrieve';
      this.jobs.shift();
      return this.retrieveJob(retrieve);
    }
    return null;
  }

  update(dt) {
    if (this.proc && this.proc.step(dt)) {
      if (this.state !== '待机') this.cycles++;
      this.proc = null;
    }
    if (!this.proc) {
      const job = this.nextJob();
      if (job) this.proc = new Proc(job);
      else if (this.state !== '待机' && this.state !== '空闲') this.proc = new Proc(this.idleHome());
      else this.state = '空闲';
    }
    if (this.state !== '空闲' && this.state !== '待机') this.busyTime += dt;
    this.sync();
    const moving = Math.abs(this.travel.vel) + Math.abs(this.lift.vel) + Math.abs(this.fork.vel) > 0.01;
    this.beacon.material.emissiveIntensity = moving ? (Math.sin(performance.now() / 120) > 0 ? 2.2 : 0.2) : 0.3;
  }
}
