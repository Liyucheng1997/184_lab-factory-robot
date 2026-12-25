// 机加工单元：立式加工中心 + 六轴上下料机器人 + 两条双向托盘辊道 + 安全围栏
import * as THREE from 'three';
import { CELL, TRANSFER_H, CELL_ROWS, PROCESS } from '../config.js';
import { cx, cz } from '../core/grid.js';
import { Batcher } from '../core/batcher.js';
import { P } from '../core/paint.js';
import { M, signMesh, tiledPlane } from '../core/materials.js';
import { buildMachine, MACH } from './machine.js';
import { Proc, tween } from '../core/proc.js';
import { Conveyor } from './conveyor.js';
import { RobotArm } from './arm.js';

const { H: MACH_H, DOOR_W, TABLE_Y, CHUCK_IN } = MACH;

export class Workcell {
  constructor(scene, grid, index, c0, events) {
    this.scene = scene;
    this.index = index;
    this.name = `加工单元 ${index + 1}`;
    this.code = `CNC-0${index + 1}`;
    this.events = events;
    this.state = 'IDLE';       // IDLE / LOADING / RUN / TOOL / WAIT
    this.runTime = 0;
    this.parts = 0;
    this.pallets = 0;
    this.toolLife = 18 + Math.floor(Math.random() * 10);

    grid.blockRect(c0 - 1, CELL_ROWS.portRow, c0 + 4, CELL_ROWS.last); // 含单元间隔（防止死胡同）

    this.xc = cx(c0 + 1);
    this.zFront = cz(23.75);
    this.chuck = new THREE.Vector3(this.xc, TABLE_Y, this.zFront + CHUCK_IN);

    this.buildMachine(scene);
    this.buildFence(scene, c0);
    this.lanes = [c0, c0 + 2].map((c, i) => this.buildLane(scene, c, i));
    this.arm = new RobotArm(scene, new THREE.Vector3(cx(c0 + 1), 0, cz(CELL_ROWS.armR)));
    this.arm.setGrip(1);
    this.home = new THREE.Vector3(this.xc, 1.75, cz(CELL_ROWS.armR) - 0.9);
    this.armHome();

    // 单元吊牌：前后双面
    for (const f of [0, 1]) {
      const sign = signMesh([{ t: this.code, size: 92, weight: 800 }, { t: this.name, size: 44, color: '#9fd0f2', weight: 600 }],
        1.5, 0.56, { w: 512, bg: '#13283c', bar: '#f06a08' });
      sign.position.set(this.xc, MACH_H + 0.78, this.zFront + 0.35 + (f ? 0.012 : -0.012));
      sign.rotation.y = f ? 0 : Math.PI;
      scene.add(sign);
    }
    const sb = new Batcher();
    for (const s of [-1, 1]) sb.box(P.galv, 0.03, 0.56, 0.03, this.xc + s * 0.62, MACH_H + 0.28, this.zFront + 0.35);
    sb.box(P.steelDark, 1.54, 0.6, 0.02, this.xc, MACH_H + 0.78, this.zFront + 0.35);
    sb.flush(scene);

    this.proc = new Proc(this.run());
  }

  armHome() {
    const c = this.arm.toCyl(this.home);
    this.arm.cyl = c;
    this.arm.solveCyl(c.th, c.rho, c.y, 0);
  }

  // ---------------------------------------------------------------- 机床
  buildMachine(scene) {
    const m = buildMachine(scene, this.xc, this.zFront);
    this.machineGroup = m.group;
    this.doors = m.doors;
    this.spindle = m.spindle;
    this.spindleTool = m.spindleTool;
    this.workLight = m.workLight;
    this.tower = m.tower;
    this.screenTex = m.screenTex;
    this.screenCtx = this.screenTex.image.getContext('2d');
    this.spindleY = { up: 2.12, down: TABLE_Y + 0.79 };
    this.spindle.position.set(0, this.spindleY.up, CHUCK_IN);
    this.doorOpen = 1;
    this.setDoor(1);
    this.drawScreen();
  }

  setDoor(k) {
    this.doorOpen = k;
    for (const d of this.doors) {
      d.position.x = d.userData.closedX + d.userData.s * k * (DOOR_W / 2 - 0.02);
    }
  }

  setTower(state) {
    const blink = Math.sin(performance.now() / 180) > 0;
    const on = { red: 0.05, amber: 0.05, green: 0.05 };
    if (state === 'RUN') on.green = 2.4;
    else if (state === 'LOADING') on.green = blink ? 2.0 : 0.3;
    else if (state === 'TOOL') on.amber = blink ? 2.4 : 0.2;
    else if (state === 'WAIT') on.amber = 2.0;
    else on.amber = 0.9;
    for (const k in on) this.tower[k].material.emissiveIntensity = on[k];
  }

  drawScreen(progress = 0) {
    const c = this.screenCtx;
    const color = { RUN: '#35d07f', LOADING: '#4fc3ff', TOOL: '#ffb300', WAIT: '#ffb300', IDLE: '#9aa4ad' }[this.state];
    const text = (t, x, y, font, fill) => { c.font = font; c.fillStyle = fill; c.fillText(t, x, y); };
    c.fillStyle = '#0a1016';
    c.fillRect(0, 0, 512, 320);
    c.fillStyle = '#152431';
    c.fillRect(0, 0, 512, 46);
    text(this.code, 16, 33, '700 28px "Segoe UI"', '#ffffff');
    text('O1024 / N' + String(10 + Math.floor(progress * 480)).padStart(4, '0'), 330, 31, '600 22px Consolas', '#8fb4cc');
    c.fillStyle = color;
    c.fillRect(0, 46, 512, 5);
    text({ RUN: '自动运行', LOADING: '机器人上下料', TOOL: '自动换刀', WAIT: '等待来料', IDLE: '就绪' }[this.state], 16, 96, '700 34px "Microsoft YaHei"', color);
    const ax = [['X', Math.sin(progress * 40) * 80], ['Y', Math.cos(progress * 31) * 60], ['Z', -progress * 42]];
    ax.forEach(([n, v], i) => {
      text(n, 16, 150 + i * 38, '700 28px Consolas', '#7fa3bb');
      text(v.toFixed(3).padStart(9), 48, 150 + i * 38, '600 30px Consolas', '#e8f3fa');
    });
    text('S', 270, 150, '700 24px Consolas', '#7fa3bb');
    text(this.state === 'RUN' ? '12000' : '0', 304, 150, '600 26px Consolas', '#e8f3fa');
    text('F', 270, 188, '700 24px Consolas', '#7fa3bb');
    text(this.state === 'RUN' ? '3200' : '0', 304, 188, '600 26px Consolas', '#e8f3fa');
    text('件数', 270, 226, '600 22px "Microsoft YaHei"', '#7fa3bb');
    text(String(this.parts), 330, 227, '600 26px Consolas', '#e8f3fa');
    c.fillStyle = '#1d3140';
    c.fillRect(16, 268, 480, 20);
    c.fillStyle = color;
    c.fillRect(16, 268, 480 * progress, 20);
    this.screenTex.needsUpdate = true;
  }

  // ---------------------------------------------------------------- 围栏
  buildFence(scene, c0) {
    const b = new Batcher();
    const x0 = cx(c0 - 0.72), x1 = cx(c0 + 2.72);
    const zN = cz(CELL_ROWS.portRow) - CELL / 2 + 0.08, zS = this.zFront - 0.02;
    const FH = 2.0;
    const Y = P.safetyYellow, K = P.black;
    // 立柱 + 黑色框焊接网片
    const run = (ax, az, bx, bz, posts = [1, 1]) => {
      const len = Math.hypot(bx - ax, bz - az);
      const yaw = Math.atan2(bx - ax, bz - az);
      const n = Math.max(1, Math.round(len / 1.25));
      b.at(ax, 0, az, yaw, () => {
        for (let i = 0; i <= n; i++) {
          if ((i === 0 && !posts[0]) || (i === n && !posts[1])) continue;
          const z = (i / n) * len;
          b.box(Y, 0.06, FH, 0.06, 0, FH / 2, z, 0, { c: 0.006 });
          b.box(K, 0.064, 0.02, 0.064, 0, FH + 0.008, z, 0, { c: 0.004 });
          b.box(Y, 0.15, 0.012, 0.15, 0, 0.006, z, 0, { c: 0.003 });
          for (const s of [-1, 1]) b.bolt(P.galv, s * 0.052, 0.016, z + s * 0.052, 'y', 0.011);
        }
        for (let i = 0; i < n; i++) {
          const za = (i / n) * len + 0.045, zb = ((i + 1) / n) * len - 0.045, zc = (za + zb) / 2, L = zb - za;
          for (const y of [0.15, FH - 0.06]) b.box(K, 0.022, 0.022, L, 0, y, zc, 0, { c: 0.003 });
          for (const z of [za, zb]) b.box(K, 0.022, FH - 0.21, 0.022, 0, 0.15 + (FH - 0.21) / 2, z, 0, { c: 0.003 });
          b.add(tiledPlane(L, FH - 0.21, 0.24), M.fenceMesh, new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(0, 0.15 + (FH - 0.21) / 2, zc), { cast: false });
          for (const z of [za + 0.02, zb - 0.02]) for (const y of [0.4, 1.6]) b.box(P.steelGrey, 0.05, 0.03, 0.05, 0, y, z, 0, { cast: false });
        }
      });
    };
    run(x0, zN, x0, zS);
    run(x1, zN, x1, zS);
    // 北侧：给两条辊道留口，口部立柱装安全光幕与静音灯
    const lanesX = [cx(c0), cx(c0 + 2)];
    const gap = 0.6;
    run(x0, zN, lanesX[0] - gap, zN, [0, 0]);
    run(lanesX[0] + gap, zN, lanesX[1] - gap, zN, [0, 0]);
    run(lanesX[1] + gap, zN, x1, zN, [0, 0]);
    for (const lx of lanesX) {
      for (const s of [-1, 1]) {
        const x = lx + s * gap;
        b.box(Y, 0.08, FH, 0.08, x, FH / 2, zN, 0, { c: 0.008 });
        b.box(Y, 0.17, 0.012, 0.17, x, 0.006, zN, 0, { c: 0.003 });
        b.box(P.safetyYellow, 0.04, 1.05, 0.05, x - s * 0.055, 1.32, zN - 0.02, 0, { c: 0.008 });
        b.box(P.glossBlack, 0.006, 0.98, 0.026, x - s * 0.076, 1.32, zN - 0.02, 0, { c: 0.002, cast: false });
        b.box(P.glowBlue, 0.004, 0.02, 0.02, x - s * 0.078, 1.79, zN - 0.02, 0, { c: 0, cast: false });
      }
      b.box(Y, gap * 2, 0.08, 0.06, lx, FH - 0.04, zN, 0, { c: 0.006 });
      const cur = new THREE.Mesh(new THREE.PlaneGeometry(gap * 2 - 0.14, 0.98), M.curtain);
      cur.position.set(lx, 1.32, zN - 0.02);
      scene.add(cur);
    }
    // 围栏门锁、确认按钮盒
    b.box(P.anthracite, 0.12, 0.2, 0.09, (lanesX[0] + lanesX[1]) / 2, 1.25, zN - 0.05, 0, { c: 0.01 });
    for (const [i, p] of [P.green, P.blue, P.red].entries()) b.cyl(p, 0.013, 0.014, (lanesX[0] + lanesX[1]) / 2, 1.31 - i * 0.05, zN - 0.1, 'z', 14);
    b.flush(scene);

    // 警示牌
    const warn = signMesh([{ t: '⚠ 机器人作业区', size: 50, color: '#17191b' }, { t: '运行中禁止进入', size: 38, color: '#17191b', weight: 600 }],
      0.62, 0.26, { w: 512, bg: '#f2b705' });
    warn.position.set((lanesX[0] + lanesX[1]) / 2, 1.66, zN - 0.02);
    warn.rotation.y = Math.PI;
    scene.add(warn);
  }

  // ---------------------------------------------------------------- 辊道（站台）
  buildLane(scene, c, i) {
    const zA = cz(CELL_ROWS.portRow) - CELL / 2 + 0.03;
    const zB = cz(CELL_ROWS.procR) + 0.52;
    const conv = new Conveyor(scene, { x: cx(c), z: zA }, { x: cx(c), z: zB }, { guides: true });
    const tHand = (cz(CELL_ROWS.portRow) - zA) / (zB - zA);
    const tProc = (cz(CELL_ROWS.procR) - zA) / (zB - zA);
    const lane = {
      id: `${this.code}-${i === 0 ? 'A' : 'B'}`,
      name: `${this.name}${i === 0 ? 'A' : 'B'}位`,
      kind: 'lane', cell: this, conv,
      dock: { c, r: CELL_ROWS.dock }, yaw: 0,
      handoff: new THREE.Vector3(cx(c), TRANSFER_H, cz(CELL_ROWS.portRow)), loadYaw: 0,
      state: 'empty', load: null, pendingPick: null, reservedIn: null,
      tHand, tProc, move: null,
      canAccept: () => lane.state === 'requested' && !lane.load,
      accept: (load) => {
        lane.load = load;
        load.group.position.copy(lane.handoff);
        load.group.rotation.set(0, 0, 0);
        lane.state = 'conveyIn';
        lane.move = { from: tHand, to: tProc, k: 0 };
        this.events.log('cell', `${load.id} 上料到 ${lane.name}`);
      },
      ready: () => (lane.state === 'done' ? lane.load : null),
      take: () => {
        const l = lane.load;
        lane.load = null;
        lane.state = 'empty';
        return l;
      },
      setRoll: (on) => { lane.roll = on; },
    };
    return lane;
  }

  updateLane(lane, dt) {
    const conv = lane.conv;
    if (lane.move) {
      const m = lane.move;
      const span = Math.abs(m.to - m.from) * conv.length;
      m.k = Math.min(1, m.k + (0.4 * dt) / span);
      conv.pointAt(m.from + (m.to - m.from) * m.k, lane.load.group.position);
      conv.speed = 0.4 * Math.sign(m.to - m.from);
      if (m.k >= 1) {
        lane.move = null;
        if (lane.state === 'conveyIn') lane.state = 'ready';
        else if (lane.state === 'conveyOut') {
          lane.state = 'done';
          this.events.log('cell', `${lane.name} 成品 ${lane.load.id} 待下线`);
        }
      }
    } else {
      conv.speed = lane.roll ? 0.4 : 0;
    }
    conv.update(dt);
  }

  // ---------------------------------------------------------------- 工艺流程
  *run() {
    const arm = this.arm;
    while (true) {
      const lane = this.lanes.find((l) => l.state === 'ready');
      if (!lane) {
        this.state = this.lanes.some((l) => l.state !== 'empty' && l.state !== 'requested') ? 'IDLE' : 'WAIT';
        yield;
        continue;
      }
      lane.state = 'processing';
      const load = lane.load;
      load.explode();
      for (let i = 0; i < load.parts.length; i++) {
        const part = load.parts[i];
        const slot = load.group.localToWorld(load.partLocal(i));
        const grasp = slot.clone().setY(slot.y + 0.17);
        const above = grasp.clone().setY(grasp.y + 0.35);

        this.state = 'LOADING';
        yield* arm.moveTo(above);
        yield* arm.moveLinear(grasp);
        yield* arm.gripTo(0);
        arm.tcpAnchor.attach(part);
        yield* arm.moveLinear(above);

        // 送入机床
        const doorPt = new THREE.Vector3(this.xc, 1.55, this.zFront - 0.25);
        const inPt = new THREE.Vector3(this.xc, TABLE_Y + 0.2 + 0.25, this.chuck.z);
        const placePt = new THREE.Vector3(this.xc, TABLE_Y + 0.17, this.chuck.z);
        if (this.doorOpen < 1) yield* tween(0.8, (k) => this.setDoor(k));
        yield* arm.moveTo(doorPt, { yaw: 0 });
        yield* arm.moveLinear(inPt, { speed: 1.2 });
        yield* arm.moveLinear(placePt, { speed: 0.6 });
        yield* arm.gripTo(1);
        this.machineGroup.attach(part);
        yield* arm.moveLinear(inPt, { speed: 0.9 });
        yield* arm.moveLinear(doorPt, { speed: 1.2 });

        // 关门加工（机器人在门外待命）
        yield* tween(0.8, (k) => this.setDoor(1 - k));
        this.state = 'RUN';
        yield* this.machining(part, load);

        // 取出成品
        this.state = 'LOADING';
        yield* tween(0.8, (k) => this.setDoor(k));
        yield* arm.moveTo(doorPt, { yaw: 0 });
        yield* arm.moveLinear(inPt, { speed: 1.2 });
        yield* arm.moveLinear(placePt, { speed: 0.6 });
        yield* arm.gripTo(0);
        arm.tcpAnchor.attach(part);
        yield* arm.moveLinear(inPt, { speed: 0.6 });
        yield* arm.moveLinear(doorPt, { speed: 1.2 });
        yield* arm.moveTo(above);
        yield* arm.moveLinear(grasp, { speed: 0.4 });
        yield* arm.gripTo(1);
        load.group.attach(part);
        part.position.copy(load.partLocal(i));
        part.rotation.set(0, 0, 0);
        yield* arm.moveLinear(above);
        this.parts++;
        this.events.count('parts');

        // 刀具寿命管理：到寿命自动换刀
        if (--this.toolLife <= 0) {
          this.state = 'TOOL';
          this.events.log('cell', `${this.code} 刀具寿命到期，自动换刀`, 'warn');
          yield* arm.moveTo(this.home);
          yield* this.toolChange();
          this.toolLife = 18 + Math.floor(Math.random() * 10);
        }
      }
      yield* arm.moveTo(this.home);
      load.implode('done');
      load.history.push('machined');
      this.pallets++;
      lane.state = 'conveyOut';
      lane.move = { from: lane.tProc, to: lane.tHand, k: 0 };
    }
  }

  *machining(part, load) {
    const T = PROCESS.machiningTime * (0.92 + Math.random() * 0.16);
    let t = 0;
    while (t < T) {
      const dt = yield;
      t += dt;
      this.runTime += dt;
      const k = t / T;
      // 主轴下探 → 往复走刀 → 抬起
      const dip = k < 0.12 ? k / 0.12 : k > 0.88 ? (1 - k) / 0.12 : 1;
      this.spindle.position.y = this.spindleY.up + (this.spindleY.down - this.spindleY.up) * dip;
      this.spindle.position.x = dip >= 1 ? Math.sin(t * 1.7) * 0.08 : 0;
      this.spindleTool.rotation.y += dt * 60;
      this.workLight.material.emissiveIntensity = 1.4;
      if (Math.random() < dt * 4) this.drawScreen(k);
    }
    load.finishPart(part);
    this.spindle.position.set(0, this.spindleY.up, CHUCK_IN);
    this.workLight.material.emissiveIntensity = 0.6;
  }

  *toolChange() {
    let t = 0;
    while (t < 9) {
      const dt = yield;
      t += dt;
      this.spindleTool.visible = t < 3 || t > 6;
      this.spindle.position.y = this.spindleY.up + 0.15 * Math.sin(Math.min(t / 9, 1) * Math.PI);
    }
    this.spindleTool.visible = true;
  }

  update(dt) {
    for (const lane of this.lanes) this.updateLane(lane, dt);
    this.proc.step(dt);
    this.setTower(this.state);
    if (this.state !== this._lastScreen) {
      this._lastScreen = this.state;
      this.drawScreen(0);
    }
  }
}
