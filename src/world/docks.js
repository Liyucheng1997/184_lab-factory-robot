// 收货 / 发货月台：半挂车（倒车靠台、离场）、门封、滑升门、月台灯、坡道输送线
import * as THREE from 'three';
import { WORLD_W, TRANSFER_H, TRUCK, DOCK_ROWS, RECV, SHIP } from '../config.js';
import { cx, cz } from '../core/grid.js';
import { Batcher, bakeOnce, solid } from '../core/batcher.js';
import { P } from '../core/paint.js';
import { once, pipe, prism, revolve, rrect } from '../core/geo.js';
import { M, lightMat, signMesh } from '../core/materials.js';
import { Proc, wait, waitUntil, tween } from '../core/proc.js';
import { Conveyor } from './conveyor.js';
import { Load } from './load.js';
import { buildTruckModel, TRAILER } from './truck.js';

const prismSide = (pts, holes) => prism(pts, 0.055, { bevel: 0.006, holes });

export const DOOR = { w: 3.0, h: 3.3 };
const LEAF_Y0 = 0.98, LEAF_H = DOOR.h - LEAF_Y0;   // 门扇下沿高于辊道
const CAB_COLORS = [0x155fae, 0xb71c1c, 0x1d7a4f, 0xdfe3e6, 0xd96a00, 0x2b3440];

// ============================================================ 半挂车
class Truck {
  constructor(scene, side, z, idx) {
    this.side = side; // 'W' | 'E'
    const xWall = side === 'W' ? -WORLD_W / 2 - 0.45 : WORLD_W / 2 + 0.45;
    this.dockPos = new THREE.Vector3(xWall, 0, z);
    this.dir = side === 'W' ? -1 : 1;
    this.offset = 30; // 离场距离
    this.loads = [];
    const m = buildTruckModel(idx, CAB_COLORS[idx % CAB_COLORS.length]);
    this.group = m.group;
    this.wheels = m.wheels;
    this.setFade = m.setFade;
    this.group.rotation.y = side === 'W' ? Math.PI : 0;
    this.setOffset(this.offset);
    this.group.visible = false;
    scene.add(this.group);
  }

  slotLocal(k) {
    return new THREE.Vector3(0.95 + k * 1.32, TRAILER.floor + 0.002, 0);
  }

  setOffset(o) {
    const d = o - (this.offset ?? o);
    this.offset = o;
    this.group.position.copy(this.dockPos).x += this.dir * o;
    for (const w of this.wheels) w.rotation.z -= d / 0.5;
    this.setFade(Math.min(1, (30 - o) / 5)); // 远端淡入淡出
  }

  *arrive() {
    this.group.visible = true;
    yield* tween(9, (k) => this.setOffset(30 * (1 - k)), (k) => 1 - Math.pow(1 - k, 3));
    this.setFade(1);
  }

  *depart() {
    yield* tween(8, (k) => this.setOffset(30 * k), (k) => k * k);
    this.group.visible = false;
    for (const l of this.loads) l.dispose();
    this.loads = [];
  }
}

// ============================================================ 月台
export class Docks {
  constructor(scene, grid, asrs, events) {
    this.scene = scene;
    this.asrs = asrs;
    this.events = events;
    this.recv = [];
    this.ship = [];
    this.shipped = 0;
    this.received = 0;
    const b = new Batcher();
    DOCK_ROWS.forEach((r, i) => {
      this.recv.push(this.buildDock(scene, grid, b, 'W', r, i));
      this.ship.push(this.buildDock(scene, grid, b, 'E', r, i));
    });
    b.flush(scene);
  }

  buildDock(scene, grid, b, side, r, i) {
    const west = side === 'W';
    const z = cz(r);
    const xw = west ? -WORLD_W / 2 : WORLD_W / 2;
    const s = west ? -1 : 1; // 指向室外
    const portCol = west ? RECV.portCol : SHIP.portCol;
    const dockCol = west ? RECV.dockCol : SHIP.dockCol;
    const outerCol = west ? 0 : 47;
    grid.block(portCol, r);
    grid.block(outerCol, r);

    const hz = DOOR.w / 2;
    // ---- 室外：充气门封、防撞胶、登车桥、引导灯、限位柱 ----
    const xo = xw + s * 0.27;
    for (const d of [-1, 1]) {
      b.box(P.rubber, 0.62, DOOR.h + 0.55, 0.4, xo + s * 0.31, (DOOR.h + 0.55) / 2 + 0.05, z + d * (hz + 0.12), 0, { c: 0.05 });
      b.box(P.safetyYellow, 0.006, DOOR.h - 0.4, 0.08, xo + s * 0.624, DOOR.h / 2 + 0.2, z + d * (hz + 0.12), 0, { c: 0, cast: false });
      b.box(P.rubber, 0.16, 0.5, 0.26, xw + s * 0.33, 0.8, z + d * 0.95, 0, { c: 0.03 });
      b.cyl(P.safetyYellow, 0.1, 0.95, xw + s * 1.4, 0.47, z + d * (hz + 0.5), 'y', 20, { c: 0.03 });
      b.cyl(P.black, 0.102, 0.12, xw + s * 1.4, 0.72, z + d * (hz + 0.5), 'y', 20, { c: 0.004 });
    }
    b.box(P.rubber, 0.62, 0.5, DOOR.w + 0.64, xo + s * 0.31, DOOR.h + 0.4, z, 0, { c: 0.05 });
    b.box(P.steelGrey, 0.72, 0.03, DOOR.w - 0.3, xw + s * 0.3, TRUCK.floorH - 0.2, z, 0, { c: 0.006, rz: s * 0.18 });
    // ---- 门洞：下槛墙、门框、竖向提升导轨 ----
    b.box(P.precast, 0.24, 0.68, DOOR.w, xw + s * 0.125, 0.34, z, 0, { c: 0.01 });
    b.box(P.steelGrey, 0.26, 0.02, DOOR.w, xw + s * 0.125, 0.69, z);
    for (const d of [-1, 1]) {
      b.box(P.anthracite, 0.34, DOOR.h + 0.1, 0.14, xw + s * 0.1, (DOOR.h + 0.1) / 2, z + d * (hz + 0.05), 0, { c: 0.01 });
      b.box(P.galv, 0.08, DOOR.h * 2 - 0.6, 0.06, xw - s * 0.09, DOOR.h - 0.3, z + d * (hz - 0.02), 0, { c: 0.004 });
      // 黄黑防撞立柱
      const bx = xw - s * 0.32, bz = z + d * (hz + 0.12);
      b.cyl(P.safetyYellow, 0.075, 1.1, bx, 0.55, bz, 'y', 20, { c: 0.02 });
      for (const y of [0.3, 0.62, 0.94]) b.cyl(P.black, 0.0765, 0.1, bx, y, bz, 'y', 20, { c: 0.002 });
      b.cyl(P.steelDark, 0.13, 0.02, bx, 0.01, bz, 'y', 20);
    }
    b.box(P.anthracite, 0.34, 0.16, DOOR.w + 0.24, xw + s * 0.1, DOOR.h + 0.08, z, 0, { c: 0.01 });
    // 提升轴 + 扭簧 + 门机
    b.cyl(P.galv, 0.025, DOOR.w + 0.2, xw - s * 0.14, DOOR.h * 2 - 0.65, z, 'z', 12);
    for (const d of [-0.7, 0.7]) b.cyl(P.steelDark, 0.06, 0.7, xw - s * 0.14, DOOR.h * 2 - 0.65, z + d, 'z', 18);
    // 控制箱
    b.box(P.lightGrey, 0.14, 0.42, 0.3, xw - s * 0.09, 1.45, z + hz + 0.62, 0, { c: 0.012 });
    b.box(P.glossBlack, 0.01, 0.1, 0.2, xw - s * 0.165, 1.56, z + hz + 0.62, 0, { c: 0.003 });
    [P.green, P.safetyYellow, P.red].forEach((p, k) => b.cyl(p, 0.018, 0.02, xw - s * 0.168, 1.4, z + hz + 0.55 + k * 0.07, 'x', 14));
    b.put(pipe([[xw - s * 0.06, 1.66, z + hz + 0.62], [xw - s * 0.06, 4.6, z + hz + 0.62], [xw - s * 0.06, 4.9, z + hz + 0.2]], 0.016, { radial: 8 }), P.galv);

    // 坡道输送（车厢地板 → 交接高度）+ 水平输送
    const xIn = xw + s * 0.42;
    const x0c = cx(outerCol) - s * 0.08;
    const xEnd = cx(portCol) - s * 0.58;
    const incl = new Conveyor(scene, { x: xIn, z }, { x: x0c, z }, { h0: TRUCK.floorH, h1: TRANSFER_H, motor: false, sensors: false });
    const flat = new Conveyor(scene, { x: x0c, z }, { x: xEnd, z }, { guides: true });

    // 竖向提升分节门：四节保温门板，第二节带视窗
    const door = new THREE.Group();
    solid(bakeOnce('dockLeaf', (d) => {
      const n = 4, ph = LEAF_H / n;
      for (let k = 0; k < n; k++) {
        const y = (k + 0.5) * ph;
        const holes = k === 1 ? [-0.9, 0, 0.9].map((u) => rrect(0.56, 0.26, 0.05, 4, u, y)) : [];
        d.put(prismSide(rrect(DOOR.w - 0.06, ph - 0.012, 0.012, 2, 0, y), holes), P.offWhite, 0, 0, 0, 0, Math.PI / 2, 0);
        for (const v of [-0.12, 0.12]) if (k !== 1) d.box(P.lightGrey, 0.062, 0.01, DOOR.w - 0.12, 0, y + v, 0, 0, { c: 0.002, cast: false });
        for (const v of [-1, 1]) d.box(P.galv, 0.03, 0.08, 0.05, 0.04, (k + 1) * ph - 0.03, v * (DOOR.w / 2 - 0.1), 0, { cast: false });
      }
      d.box(P.rubber, 0.05, 0.05, DOOR.w - 0.08, 0, -0.01, 0, 0, { c: 0.01 });
      d.box(P.safetyYellow, 0.064, 0.07, DOOR.w - 0.08, 0, 0.055, 0, 0, { c: 0.004 });
    }), door);
    const pane = new THREE.Mesh(once('dockPane', () => new THREE.PlaneGeometry(DOOR.w - 0.4, 0.3).rotateY(Math.PI / 2)), M.windowPane);
    pane.position.y = LEAF_H * 0.375;
    door.add(pane);
    door.position.set(xw - s * 0.07, LEAF_Y0, z);
    scene.add(door);

    // 月台编号牌：室内 + 室外
    const code = `${west ? 'R' : 'S'}${i + 1}`;
    for (const out of [0, 1]) {
      const no = signMesh([{ t: code, size: 150, weight: 800 }], 0.95, 0.7, { w: 256, bg: west ? '#0f4c8a' : '#0c6b52' });
      no.position.set(xw + (out ? s * 0.33 : -s * 0.14), out ? DOOR.h + 1.15 : 2.6, out ? z : z - hz - 0.85);
      no.rotation.y = (out ? s : -s) * Math.PI / 2;
      scene.add(no);
    }

    // 室外红绿灯
    const lens = once('tlLens', () => revolve([[0, 0], [0.075, 0], [0.07, 0.02], [0, 0.045]], 22));
    b.box(P.black, 0.12, 0.52, 0.26, xw + s * 0.31, 2.6, z + hz + 0.7, 0, { c: 0.02 });
    b.box(P.black, 0.1, 0.52, 0.22, xw - s * 0.06, 2.3, z + hz + 0.62, 0, { c: 0.02 });
    const redM = lightMat(0xff1f2e, 2), greenM = lightMat(0x13e07a, 0.1);
    for (const [mt, dy] of [[redM, 0.12], [greenM, -0.12]]) for (const o of [1, -1]) {
      const l = new THREE.Mesh(lens, mt);
      l.position.set(o > 0 ? xw + s * 0.37 : xw - s * 0.11, (o > 0 ? 2.6 : 2.3) + dy, z + hz + (o > 0 ? 0.7 : 0.62));
      l.rotation.z = -s * o * Math.PI / 2;
      scene.add(l);
    }
    const red = { material: redM }, green = { material: greenM };

    const truck = new Truck(scene, side, z, i * 2 + (west ? 0 : 1));

    const dock = {
      id: `${west ? 'RCV' : 'SHP'}-${i + 1}`,
      name: `${west ? '收货' : '发货'}月台 ${i + 1}`,
      kind: west ? 'recv' : 'ship',
      dock: { c: dockCol, r }, yaw: west ? -Math.PI / 2 : Math.PI / 2,
      handoff: new THREE.Vector3(cx(portCol), TRANSFER_H, z), loadYaw: Math.PI / 2,
      truck, door, red, green, incl, flat,
      status: 'empty', docked: false, handLoad: null, moving: null, pendingPick: null,
      reserved: 0, transit: 0, timer: 0,
      path: [new THREE.Vector3(xIn, TRUCK.floorH, z), new THREE.Vector3(x0c, TRANSFER_H, z), new THREE.Vector3(cx(portCol), TRANSFER_H, z)],
    };
    if (west) {
      dock.ready = () => (dock.moving ? null : dock.handLoad);
      dock.take = () => {
        const l = dock.handLoad;
        dock.handLoad = null;
        return l;
      };
      dock.setRoll = (on) => { flat.speed = on ? 0.5 : 0; };
    } else {
      dock.canAccept = () => dock.docked && !dock.handLoad && !dock.moving;
      dock.accept = (load) => {
        dock.handLoad = load;
        dock.reserved--;
        load.group.position.copy(dock.handoff);
        load.group.rotation.set(0, Math.PI / 2, 0);
      };
      dock.setRoll = (on) => { flat.speed = on ? 0.5 : 0; };
      // 发货：可接受新订单 = 车辆在位/即将到位 且 未满
      dock.capacityLeft = () => TRUCK.capacity - truck.loads.length - dock.reserved - (dock.handLoad ? 1 : 0) - (dock.moving ? 1 : 0);
    }
    dock.proc = new Proc(west ? this.recvLoop(dock) : this.shipLoop(dock));
    return dock;
  }

  setDoor(dock, k) {
    dock.door.position.y = LEAF_Y0 + (LEAF_H - 0.05) * k;
  }

  setSignal(dock, go) {
    dock.red.material.emissiveIntensity = go ? 0.1 : 2.2;
    dock.green.material.emissiveIntensity = go ? 2.2 : 0.1;
  }

  // 沿折线移动托盘（世界坐标），驱动沿途输送线
  *conveyPath(dock, load, pts, speed = 0.55) {
    dock.moving = load;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const T = a.distanceTo(b) / speed;
      dock.incl.speed = dock.flat.speed = speed;
      yield* tween(T, (k) => load.group.position.lerpVectors(a, b, k), (k) => k);
    }
    dock.incl.speed = dock.flat.speed = 0;
    dock.moving = null;
  }

  *recvLoop(dock) {
    const truck = dock.truck;
    let first = true;
    while (true) {
      // 等待库容：在库 + 在途 + 本车 不超过 85%
      dock.status = 'waiting';
      if (!first) yield* wait(TRUCK.recvGap[0] + Math.random() * (TRUCK.recvGap[1] - TRUCK.recvGap[0]));
      yield* waitUntil(() => this.asrs.occupied + this.inboundPending() + TRUCK.capacity < this.asrs.capacity * 0.85);
      first = false;
      for (let k = 0; k < TRUCK.capacity; k++) {
        const l = new Load('raw');
        l.created = this.events.time;
        l.group.position.copy(truck.slotLocal(k));
        l.group.rotation.y = Math.PI / 2;
        truck.group.add(l.group);
        truck.loads.push(l);
      }
      dock.status = 'arriving';
      this.events.log('dock', `${dock.name}：来料车辆到达（${TRUCK.capacity} 托）`);
      yield* truck.arrive();
      yield* tween(2.2, (k) => this.setDoor(dock, k));
      dock.docked = true;
      dock.status = 'unloading';
      this.setSignal(dock, false);
      // 卸货：车厢 → 坡道 → 交接位
      while (truck.loads.length) {
        yield* waitUntil(() => !dock.handLoad);
        const load = truck.loads.shift();
        const start = load.group.getWorldPosition(new THREE.Vector3());
        this.scene.attach(load.group);
        const doorPt = dock.path[0].clone();
        yield* this.conveyPath(dock, load, [start, doorPt, dock.path[1], dock.path[2]]);
        dock.handLoad = load;
        this.received++;
        this.events.count('received');
      }
      yield* waitUntil(() => !dock.handLoad);
      dock.docked = false;
      dock.status = 'leaving';
      yield* tween(2.2, (k) => this.setDoor(dock, 1 - k));
      this.setSignal(dock, true);
      yield* truck.depart();
      this.setSignal(dock, false);
    }
  }

  *shipLoop(dock) {
    const truck = dock.truck;
    while (true) {
      dock.status = 'arriving';
      yield* truck.arrive();
      yield* tween(2.2, (k) => this.setDoor(dock, k));
      dock.docked = true;
      dock.status = 'loading';
      this.setSignal(dock, false);
      this.events.log('dock', `${dock.name}：空车靠台，等待装车`);
      while (truck.loads.length < TRUCK.capacity) {
        yield* waitUntil(() => dock.handLoad && !dock.moving);
        const load = dock.handLoad;
        const k = truck.loads.length;
        const slotW = truck.group.localToWorld(truck.slotLocal(TRUCK.capacity - 1 - k));
        yield* this.conveyPath(dock, load, [dock.path[2], dock.path[1], dock.path[0], slotW]);
        dock.handLoad = null;
        truck.group.attach(load.group);
        truck.loads.push(load);
        this.shipped++;
        this.events.count('shipped');
        load.history.push('shipped');
      }
      dock.docked = false;
      dock.status = 'leaving';
      this.events.log('dock', `${dock.name}：满载 ${TRUCK.capacity} 托发车`, 'ok');
      yield* tween(2.2, (k) => this.setDoor(dock, 1 - k));
      this.setSignal(dock, true);
      yield* truck.depart();
      this.setSignal(dock, false);
      dock.status = 'empty';
      yield* wait(TRUCK.shipGap[0] + Math.random() * (TRUCK.shipGap[1] - TRUCK.shipGap[0]));
    }
  }

  inboundPending() {
    let n = 0;
    for (const d of this.recv) n += d.truck.loads.length + (d.handLoad ? 1 : 0) + (d.moving ? 1 : 0);
    return n;
  }

  update(dt) {
    for (const d of this.recv) {
      d.proc.step(dt);
      d.incl.update(dt);
      d.flat.update(dt);
    }
    for (const d of this.ship) {
      d.proc.step(dt);
      d.incl.update(dt);
      d.flat.update(dt);
    }
  }
}
