import * as THREE from 'three';
import { clamp, rand, randInt, pick, damp, TAU } from './utils.js';
import { buildOperator } from './enemyModel.js';
import { raySphere, rayVerticalCapsule } from './utils.js';

const TYPES = {
  grunt: { label: '武装分子', hp: 100, speed: 2.35, scale: 1.0, burst: [3, 4], damage: [10, 14], strobe: 0xff2a18, alertRange: 34 },
  elite: { label: '突击手', hp: 145, speed: 2.75, scale: 1.02, burst: [4, 5], damage: [12, 17], strobe: 0xff7a1a, alertRange: 40 },
  commander: { label: '指挥官', hp: 185, speed: 2.45, scale: 1.05, burst: [5, 6], damage: [14, 19], strobe: 0xff1f6a, alertRange: 45 },
};

// ---------- A* pathfinding on the world nav grid ----------
class MinHeap {
  constructor() { this.a = []; }
  get size() { return this.a.length; }
  push(node) {
    const a = this.a; a.push(node); let i = a.length - 1;
    while (i > 0) { const p = (i - 1) >> 1; if (a[p].f <= a[i].f) break; [a[p], a[i]] = [a[i], a[p]]; i = p; }
  }
  pop() {
    const a = this.a; const top = a[0]; const last = a.pop();
    if (a.length) {
      a[0] = last; let i = 0;
      for (;;) {
        const l = i * 2 + 1, r = l + 1; let m = i;
        if (l < a.length && a[l].f < a[m].f) m = l;
        if (r < a.length && a[r].f < a[m].f) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]]; i = m;
      }
    }
    return top;
  }
}

function findPath(world, sx, sz, gx, gz, footR = 0.3) {
  const nav = world.nav;
  const start = world.nearestWalkable(sx, sz, footR);
  const goal = world.nearestWalkable(gx, gz, footR);
  if (!start || !goal) return null;
  const sc = { cx: Math.floor((start.x - nav.minX) / nav.cs), cz: Math.floor((start.z - nav.minZ) / nav.cs) };
  const gc = { cx: Math.floor((goal.x - nav.minX) / nav.cs), cz: Math.floor((goal.z - nav.minZ) / nav.cs) };
  const cols = nav.cols, rows = nav.rows;
  const idx = (cx, cz) => cz * cols + cx;
  const sI = idx(sc.cx, sc.cz), gI = idx(gc.cx, gc.cz);
  if (sI === gI) return [{ x: goal.x, z: goal.z }];
  const blocked = nav.blocked;
  // clearance check: cell + orthogonal neighbours walkable
  const walk = (cx, cz) => {
    if (cx < 1 || cz < 1 || cx >= cols - 1 || cz >= rows - 1) return false;
    if (blocked[cz * cols + cx]) return false;
    return true;
  };
  const gScore = new Float32Array(cols * rows).fill(Infinity);
  const came = new Int32Array(cols * rows).fill(-1);
  const closed = new Uint8Array(cols * rows);
  const heap = new MinHeap();
  const h = (cx, cz) => { const dx = Math.abs(cx - gc.cx), dz = Math.abs(cz - gc.cz); return (dx + dz) + (Math.SQRT2 - 2) * Math.min(dx, dz); };
  gScore[sI] = 0; heap.push({ i: sI, f: h(sc.cx, sc.cz) });
  let expansions = 0;
  let found = false;
  while (heap.size && expansions < 6000) {
    const cur = heap.pop();
    if (closed[cur.i]) continue;
    closed[cur.i] = 1; expansions++;
    if (cur.i === gI) { found = true; break; }
    const cx = cur.i % cols, cz = (cur.i / cols) | 0;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dz) continue;
      const nx = cx + dx, nz = cz + dz;
      if (!walk(nx, nz)) continue;
      if (dx && dz) { if (!walk(cx + dx, cz) || !walk(cx, cz + dz)) continue; } // no corner cutting
      const ni = idx(nx, nz);
      if (closed[ni]) continue;
      const cost = dx && dz ? 1.4142 : 1;
      const tentative = gScore[cur.i] + cost;
      if (tentative < gScore[ni]) {
        gScore[ni] = tentative; came[ni] = cur.i;
        heap.push({ i: ni, f: tentative + h(nx, nz) });
      }
    }
  }
  if (!found) return null;
  const pts = [];
  let ci = gI, guard = 0;
  while (ci !== -1 && guard++ < 5000) {
    const cx = ci % cols, cz = (ci / cols) | 0;
    pts.push({ x: nav.minX + (cx + 0.5) * nav.cs, z: nav.minZ + (cz + 0.5) * nav.cs });
    if (ci === sI) break;
    ci = came[ci];
  }
  pts.reverse();
  if (pts.length > 1) pts.shift(); // first point is where we already stand
  if (pts.length) { pts[pts.length - 1] = { x: goal.x, z: goal.z }; }
  return pts;
}

// ============================================================================
export class Enemy {
  constructor(game, { x, z, type = 'grunt', variant = null, yaw = 0, wave = 1 }) {
    this.game = game;
    this.world = game.world;
    this.effects = game.effects;
    this.audio = game.audio;
    this.typeKey = type;
    this.def = TYPES[type] || TYPES.grunt;
    this.wave = wave;
    this.variant = variant || pick(type === 'commander' ? ['black'] : ['olive', 'coyote', 'grey', 'black']);
    this.isElite = type !== 'grunt';

    this.maxHp = this.def.hp;
    this.hp = this.maxHp;
    this.alive = true;
    this.removed = false;
    this.pos = new THREE.Vector3(x, 0, z);       // feet position
    this.vel = new THREE.Vector3();
    this.yaw = yaw;
    this.state = 'spawn';
    this.stateT = 0;
    this.spawnDelay = rand(0.35, 1.1);
    this.radius = 0.34 * this.def.scale;
    this.eyeHeight = 1.56 * this.def.scale;

    // AI timing
    this.path = null; this.pathIdx = 0; this.pathT = 0; this.pathTarget = new THREE.Vector3(999, 0, 999);
    this.los = false; this.losT = 0; this.losTarget = false;
    this.reactT = rand(0.35, 0.8);
    this.burstLeft = 0; this.shotT = 0; this.burstCd = rand(0.4, 1.2);
    this.strafeDir = pick([-1, 1]); this.strafeT = rand(1.2, 2.8); this.moving = false;
    this.flankT = rand(3, 7); this.flankSide = pick([-1, 1]);
    this.alerted = false;
    this.suppressed = 0;
    this.hitFlash = 0;
    this.walkPhase = rand(TAU);
    this.deathT = 0; this.deathDir = 1; this.deathY = 0;
    this.lastSeen = new THREE.Vector3(x, 1.2, z);
    this.footT = 0;
    this.aimPitch = 0;
    this.shotsFired = 0;

    // Model
    const M = buildOperator(this.variant, this.effects.flashTex, this.world._coneTemplateMat || null);
    this.model = M;
    this.root = M.root;
    this.root.position.copy(this.pos);
    this.root.scale.setScalar(this.def.scale);
    this.root.rotation.y = yaw;
    this.world.scene.add(this.root);
    // per-enemy strobe colour
    const strobeCol = new THREE.Color(this.def.strobe);
    M.strobeMat.color.copy(strobeCol).multiplyScalar(0.25);
    this.strobeCol = strobeCol;
    // Red enemy shoulder light (helps readability in the dark)
    this.markerLight = new THREE.PointLight(this.def.strobe, 0, 3.2, 2);
    this.markerLight.position.set(0, 1.5 * this.def.scale, 0);
    this.root.add(this.markerLight);

    // cache local hit spheres
    this._v = new THREE.Vector3();
  }

  // ---------------------------------------------------------------- queries
  get chest() { return this._v.set(this.pos.x, 1.12 * this.def.scale, this.pos.z); }
  get headPos() { return new THREE.Vector3(this.pos.x, 1.64 * this.def.scale + this.bobY(), this.pos.z); }

  bobY() { return this.alive ? Math.abs(Math.sin(this.walkPhase)) * 0.022 * (this.moving ? 1 : 0) : 0; }

  /** Ray vs this enemy's hit zones. Returns { t, zone, point } or null. */
  rayHit(origin, dir, maxDist) {
    if (!this.alive) return null;
    const s = this.def.scale;
    let best = null;
    // head (slightly generous for playability)
    const hc = this.headPos;
    const th = raySphere(origin, dir, hc, 0.155 * s);
    if (th >= 0 && th <= maxDist) best = { t: th, zone: 'head', point: origin.clone().addScaledVector(dir, th) };
    // torso
    const torso = rayVerticalCapsule(origin, dir, this.pos.x, this.pos.z, 0.92 * s, 1.48 * s, 0.235 * s);
    if (torso.hit && torso.t <= maxDist && (!best || torso.t < best.t)) {
      best = { t: torso.t, zone: 'torso', point: origin.clone().addScaledVector(dir, torso.t) };
    }
    // legs
    const legs = rayVerticalCapsule(origin, dir, this.pos.x, this.pos.z, 0.06 * s, 0.9 * s, 0.2 * s);
    if (legs.hit && legs.t <= maxDist && (!best || legs.t < best.t)) {
      best = { t: legs.t, zone: 'limb', point: origin.clone().addScaledVector(dir, legs.t) };
    }
    // arms (wide, around chest)
    const arm = rayVerticalCapsule(origin, dir, this.pos.x - Math.sin(this.yaw) * 0.22, this.pos.z - Math.cos(this.yaw) * 0.22, 1.05 * s, 1.38 * s, 0.14 * s);
    if (arm.hit && arm.t <= maxDist && (!best || arm.t < best.t)) {
      best = { t: arm.t, zone: 'limb', point: origin.clone().addScaledVector(dir, arm.t) };
    }
    return best;
  }

  // ---------------------------------------------------------------- damage
  takeDamage(amount, zone, dir, point, byPlayer = true) {
    if (!this.alive) return { killed: false, damage: 0 };
    const dmg = Math.round(amount);
    this.hp -= dmg;
    this.hitFlash = 1;
    this.alerted = true;
    this.suppressed = Math.min(1, this.suppressed + 0.35);
    if (this.state === 'spawn' && this.spawnDelay > 0.15) this.spawnDelay = 0.05;
    // flinch
    this.stateT = Math.min(this.stateT, 0.1);
    if (byPlayer) this.game.onEnemyHit(this, dmg, zone, point, dir);
    if (this.hp <= 0) {
      this.die(dir, zone);
      return { killed: true, damage: dmg };
    }
    // react: turn toward shooter quickly
    if (zone === 'head') this.reactT = Math.min(this.reactT, 0.18);
    return { killed: false, damage: dmg };
  }

  die(dir, zone) {
    this.alive = false;
    this.state = 'dead';
    this.deathT = 0;
    this.deathY = 0;
    this.deathDir = (dir && (dir.x * Math.cos(this.yaw) - dir.z * Math.sin(this.yaw)) > 0) ? -1 : 1;
    // fall away from shooter
    if (dir) {
      const localRight = dir.x * Math.cos(this.yaw) - dir.z * Math.sin(this.yaw);
      this.deathDir = localRight > 0 ? -1 : 1;
      this.fallForward = dir.x * -Math.sin(this.yaw) + dir.z * -Math.cos(this.yaw) < 0 ? 1 : -1;
    } else { this.fallForward = 1; this.deathDir = 1; }
    if (this.model.beam) this.model.beam.visible = false;
    if (this.model.flash) { this.model.flash.visible = false; this.model.flashMat.opacity = 0; }
    this.markerLight.intensity = 0;
    this.game.onEnemyKilled(this, zone, dir);
  }

  alert() {
    if (!this.alive) return;
    this.alerted = true;
    if (this.reactT > 0.2) this.reactT = rand(0.2, 0.45);
  }

  // ---------------------------------------------------------------- update
  update(dt, t) {
    if (this.state === 'dead') { this._updateDead(dt, t); return; }
    const game = this.game, player = game.player, def = this.def;
    this.stateT += dt;
    this.hitFlash = Math.max(0, this.hitFlash - dt * 6);
    this.suppressed = Math.max(0, this.suppressed - dt * 0.8);

    // -------- spawn rise animation --------
    if (this.state === 'spawn') {
      this.spawnDelay -= dt;
      const k = clamp(1 - this.spawnDelay / 0.6, 0, 1);
      this.root.position.set(this.pos.x, 0, this.pos.z);
      this.model.tilt.rotation.x = 0;
      // subtle flicker-in of the strobe
      this.model.strobeMat.color.copy(this.strobeCol).multiplyScalar(0.25 + 0.75 * (Math.sin(t * 14 + this.pos.x) > 0.2 ? 1 : 0.1));
      this.markerLight.intensity = 2.2;
      this._syncModel(dt, t, 0);
      if (this.spawnDelay <= 0) {
        this.state = 'advance'; this.stateT = 0;
        this.reactT = rand(0.4, 0.85) * game.diff.enemyReaction;
        this.alerted = true;
      }
      return;
    }

    if (!player.alive) {
      // idle guard stance after player dies
      this.model.tilt.rotation.x = damp(this.model.tilt.rotation.x, 0, 6, dt);
      this._syncModel(dt, t, 0);
      return;
    }

    // -------- perception --------
    this.losT -= dt;
    if (this.losT <= 0) {
      this.losT = rand(0.11, 0.18);
      this.los = this._checkLOS(player);
    }
    if (this.los) {
      this.lastSeen.set(player.pos.x, 1.2, player.pos.z);
      this.alerted = true;
    }
    const dx = player.pos.x - this.pos.x, dz = player.pos.z - this.pos.z;
    const dist = Math.hypot(dx, dz);
    const toPlayerYaw = Math.atan2(dx, dz);

    // -------- state logic --------
    let desiredSpeed = 0;
    let moveTarget = null;

    if (!this.alerted) {
      // Unaware: face spawn direction, slowly look around
      this.yaw = damp(this.yaw, this.spawnYaw ?? this.yaw, 2, dt);
    } else if (this.los) {
      // Combat: face player
      this.yaw = this._turnToward(this.yaw, toPlayerYaw, 6.5, dt);
      this.reactT -= dt;
      // movement: keep distance if too close, strafe occasionally
      this.strafeT -= dt;
      if (this.strafeT <= 0) {
        this.strafeT = rand(1.6, 3.4);
        this.strafeDir = pick([-1, 1, 0, 0]);
      }
      if (dist < 4.2) {
        // back off
        moveTarget = { x: this.pos.x - Math.sin(toPlayerYaw) * 2.2 + Math.cos(toPlayerYaw) * this.strafeDir * 1.2,
                       z: this.pos.z - Math.cos(toPlayerYaw) * 2.2 - Math.sin(toPlayerYaw) * this.strafeDir * 1.2 };
        desiredSpeed = def.speed * 0.72;
      } else if (dist > 17 || this.strafeDir !== 0) {
        const side = this.strafeDir === 0 ? 1 : this.strafeDir;
        const fwd = dist > 17 ? 1 : 0;
        const ang = toPlayerYaw + side * 0.9;
        moveTarget = { x: this.pos.x + Math.sin(ang) * 2.6 + Math.sin(toPlayerYaw) * fwd * 1.8,
                       z: this.pos.z + Math.cos(ang) * 2.6 + Math.cos(toPlayerYaw) * fwd * 1.8 };
        desiredSpeed = def.speed * (this.strafeDir === 0 ? 0.62 : 0.5);
      }
      // shooting control
      this.burstCd -= dt;
      if (this.burstLeft > 0) {
        this.shotT -= dt;
        if (this.shotT <= 0 && this.los) {
          this._fireShot(player, dist);
          this.burstLeft--;
          this.shotT = rand(0.095, 0.125);
          if (this.burstLeft <= 0) {
            this.burstCd = rand(1.0, 2.0) * game.diff.enemyBurstCd;
          }
        }
      } else if (this.burstCd <= 0 && this.reactT <= 0 && this.state !== 'spawn') {
        // start burst
        this.burstLeft = randInt(def.burst[0], def.burst[1]);
        if (this.isElite) this.burstLeft += 1;
        if (this.typeKey === 'commander' && this.hp < this.maxHp * 0.5) this.burstLeft += 1;
        this.shotT = 0.02;
        this.burstCd = 0.05;
        this.game.onEnemyEngage && this.game.onEnemyEngage(this);
      }
      // flank occasionally when suppressed (suppression makes them relocate)
      if (this.suppressed > 0.6) {
        this.suppressed = 0.2;
        this.flankT = Math.min(this.flankT, 0.1);
      }
    } else {
      // No LOS: advance along path toward the player (or last seen)
      const target = this.alerted ? player.pos : this.lastSeen;
      this.flankT -= dt;
      this.pathT -= dt;
      const movedFar = Math.hypot(target.x - this.pathTarget.x, target.z - this.pathTarget.z) > 1.6;
      if (!this.path || this.pathT <= 0 || movedFar) {
        this.pathT = rand(0.55, 0.95);
        this.pathTarget.copy(target);
        const goal = this._flankGoal(target, dist);
        this.path = findPath(this.world, this.pos.x, this.pos.z, goal.x, goal.z, this.radius + 0.02);
        this.pathIdx = 0;
      }
      if (this.path && this.pathIdx < this.path.length) {
        const wp = this.path[this.pathIdx];
        const wdx = wp.x - this.pos.x, wdz = wp.z - this.pos.z;
        if (Math.hypot(wdx, wdz) < 0.38) {
          this.pathIdx++;
        } else {
          const wyaw = Math.atan2(wdx, wdz);
          this.yaw = this._turnToward(this.yaw, wyaw, 5.5, dt);
          moveTarget = { x: wp.x, z: wp.z };
          desiredSpeed = def.speed * (this.alerted ? 1 : 0.8);
        }
      }
      // got LOS while moving up: react
      if (this.los) this.reactT = Math.min(this.reactT, rand(0.28, 0.5) * game.diff.enemyReaction);
    }

    // -------- movement integration --------
    const cfg = game.diff;
    let vx = 0, vz = 0;
    if (moveTarget && desiredSpeed > 0) {
      let mx = moveTarget.x - this.pos.x, mz = moveTarget.z - this.pos.z;
      const ml = Math.hypot(mx, mz);
      if (ml > 0.05) {
        mx /= ml; mz /= ml;
        vx = mx * desiredSpeed; vz = mz * desiredSpeed;
      }
    }
    // separation from other enemies
    for (const o of game.enemies) {
      if (o === this || !o.alive) continue;
      const ox = this.pos.x - o.pos.x, oz = this.pos.z - o.pos.z;
      const d2 = ox * ox + oz * oz, minD = this.radius + o.radius + 0.25;
      if (d2 < minD * minD && d2 > 1e-5) {
        const d = Math.sqrt(d2), push = (minD - d) / minD;
        vx += (ox / d) * push * 2.6; vz += (oz / d) * push * 2.6;
      }
    }
    this.vel.x = damp(this.vel.x, vx, 9, dt);
    this.vel.z = damp(this.vel.z, vz, 9, dt);
    let nx = this.pos.x + this.vel.x * dt, nz = this.pos.z + this.vel.z * dt;
    // keep inside room bounds
    nx = clamp(nx, -15.4, 15.4); nz = clamp(nz, -25.4, 25.4);
    // avoid walking into static colliders using nav walkability (cheap & robust)
    const okX = this.world.isWalkableArea(nx, this.pos.z, this.radius * 0.72);
    const okZ = this.world.isWalkableArea(this.pos.x, nz, this.radius * 0.72);
    if (okX) this.pos.x = nx; else this.vel.x = 0;
    if (okZ) this.pos.z = nz; else this.vel.z = 0;
    // if either blocked fully, stop
    const speed = Math.hypot(this.vel.x, this.vel.z);
    this.moving = speed > 0.35;
    if (this.moving) {
      this.walkPhase += dt * (3.6 + speed * 1.9);
      this.footT -= dt;
      if (this.footT <= 0) {
        this.footT = clamp(0.62 - speed * 0.09, 0.3, 0.6);
        const pan = this._pan();
        this.audio.footstep(clamp(0.42 - dist * 0.012, 0.08, 0.42), pan, false);
      }
    } else {
      this.walkPhase = damp(this.walkPhase % TAU, 0, 3, dt);
    }
    // sync root & animation
    this.root.position.set(this.pos.x, this.bobY() * 0, this.pos.z);
    this.root.rotation.y = this.yaw;
    this.model.tilt.rotation.x = damp(this.model.tilt.rotation.x, 0, 8, dt);
    this._syncModel(dt, t, speed, dist, toPlayerYaw);

    // strobes: double-pulse IR style
    const pulse = (Math.sin(t * 5.5 + this.phase0) > 0.82 ? 1 : 0.12) + (Math.sin(t * 11 + this.phase0 * 2) > 0.94 ? 0.8 : 0);
    const base = this.isElite ? 1.0 : 0.62;
    this.model.strobeMat.color.copy(this.strobeCol).multiplyScalar(0.22 + clamp(pulse, 0, 1) * base * 1.6);
    this.markerLight.intensity = (this.isElite ? 3.2 : 2.0) * (0.3 + clamp(pulse, 0, 1) * 0.9);
  }

  get phase0() { return (this._phase0 ??= rand(TAU)); }

  _flankGoal(target, dist) {
    // When far, choose a nearby offset point around the player so squads fan out instead of stacking
    if (!this.alerted || dist > 13) {
      const ang = rand(TAU), r = rand(1.5, 4.0);
      const gx = target.x + Math.cos(ang) * r, gz = target.z + Math.sin(ang) * r;
      if (this.world.isWalkable(gx, gz)) return { x: gx, z: gz };
    }
    return { x: target.x, z: target.z };
  }

  _turnToward(cur, target, rate, dt) {
    let d = target - cur;
    while (d > Math.PI) d -= TAU;
    while (d < -Math.PI) d += TAU;
    const step = clamp(d, -rate * dt, rate * dt);
    return cur + step;
  }

  _checkLOS(player) {
    const ex = this.pos.x, ey = this.eyeHeight, ez = this.pos.z;
    const px = player.pos.x, py = player.eyeY - 0.18, pz = player.pos.z;
    const dx = px - ex, dy = py - ey, dz = pz - ez;
    const len = Math.hypot(dx, dy, dz);
    if (len > 60) return false;
    const dir = this._losDir || (this._losDir = new THREE.Vector3());
    dir.set(dx / len, dy / len, dz / len);
    const origin = this._losOrigin || (this._losOrigin = new THREE.Vector3());
    origin.set(ex, ey, ez);
    const hit = this.world.raycast(origin, dir, len - 0.25);
    return !hit;
  }

  _syncModel(dt, t, speed, dist = 10, toPlayerYaw = 0) {
    const M = this.model;
    // legs swing
    const swing = this.moving ? Math.sin(this.walkPhase) * clamp(speed / 2.6, 0, 1) * 0.62 : 0;
    const swing2 = this.moving ? Math.sin(this.walkPhase + Math.PI) * clamp(speed / 2.6, 0, 1) * 0.62 : 0;
    M.legL.rotation.x = damp(M.legL.rotation.x, swing, 18, dt);
    M.legR.rotation.x = damp(M.legR.rotation.x, swing2, 18, dt);
    // torso lean & bob
    const bob = this.moving ? Math.abs(Math.sin(this.walkPhase)) * 0.03 : 0;
    M.torso.position.y = 0.92 + bob;
    M.torso.rotation.z = this.moving ? Math.sin(this.walkPhase) * 0.028 : 0;
    M.torso.rotation.x = damp(M.torso.rotation.x, this.los && this.alerted ? 0.06 : 0.01, 6, dt);
    // aim: raise/lower weapon smoothly based on whether shooting
    const aiming = this.los && this.alerted && (this.burstLeft > 0 || this.state !== 'spawn');
    const targetAim = aiming ? 0 : -0.55;
    M.aim.rotation.x = damp(M.aim.rotation.x, targetAim, 6, dt);
    // head scans when idle
    if (!this.los || !this.alerted) M.head.rotation.y = Math.sin(t * 0.7 + this.phase0) * 0.28;
    else M.head.rotation.y = damp(M.head.rotation.y, 0, 6, dt);
    // muzzle flash sprite decay
    if (M.flash.visible) {
      M.flashMat.opacity -= dt * 22;
      if (M.flashMat.opacity <= 0) { M.flashMat.opacity = 0; M.flash.visible = false; }
    }
    // weapon light beam visibility: on when alerted / has target area
    if (M.beam) M.beam.visible = this.alerted;
    // hit flash on uniform? emissive tint (cheap: strobe shimmer)
    if (this.hitFlash > 0) {
      M.flash.visible = false;
    }
  }

  _pan() {
    const cam = this.game.camera;
    const dx = this.pos.x - cam.position.x, dz = this.pos.z - cam.position.z;
    const len = Math.hypot(dx, dz) || 1;
    const rx = Math.cos(this.game.camYaw), rz = -Math.sin(this.game.camYaw);
    return clamp((dx * rx + dz * rz) / len, -0.85, 0.85);
  }

  _fireShot(player, dist) {
    const M = this.model, cfg = this.game.diff, def = this.def;
    this.root.updateWorldMatrix(true, true);
    const muzzleW = M.muzzle.getWorldPosition(new THREE.Vector3());
    // visual flash
    M.flash.visible = true;
    M.flashMat.opacity = 1;
    M.flash.scale.setScalar(rand(0.5, 0.72));
    M.flash.material.rotation = rand(TAU);
    // light flash on pooled effects light
    this.effects.muzzleFlash(muzzleW, 0.3 * def.scale, 20, 0xffb060, false);
    // audio
    const pan = this._pan();
    this.audio.gunshot('enemy', { pan, gain: clamp(0.9 - dist * 0.01, 0.35, 0.9), distance: dist });
    this.shotsFired++;
    this.game.onEnemyShot && this.game.onEnemyShot(this, muzzleW);

    // ---- ballistic resolution ----
    const origin = this._v.set(this.pos.x, 1.42 * def.scale, this.pos.z);
    const aimY = player.eyeY - 0.22; // upper chest
    // accuracy calculation
    const moving = clamp(player.speed / 5.0, 0, 1);
    const spreadDeg = cfg.enemySpread * (1 + 0.45 * moving) * (player.crouched ? 0.86 : 1) * (dist > 14 ? 1.22 : 1) * (this.suppressed > 0.2 ? 1.35 : 1) * (1 - 0.12 * this.wave * 0.18);
    const spreadRad = (spreadDeg * Math.PI) / 180;
    // gaussian-ish random offset on target plane
    const dx = player.pos.x - origin.x, dz = player.pos.z - origin.z, dy = aimY - origin.y;
    const horiz = Math.hypot(dx, dz) || 1;
    const fwdX = dx / horiz, fwdZ = dz / horiz;
    const rightX = -fwdZ, rightZ = fwdX;
    const g = () => (Math.random() + Math.random() + Math.random() + Math.random() - 2) * 0.85;
    const offR = g() * horiz * Math.tan(spreadRad);
    const offY = g() * horiz * Math.tan(spreadRad) * 0.8;
    const end = new THREE.Vector3(player.pos.x + rightX * offR, aimY + offY, player.pos.z + rightZ * offR);
    const dir = end.clone().sub(muzzleW);
    const len = dir.length(); dir.divideScalar(len);
    // world occlusion
    const hit = this.world.raycast(muzzleW, dir, len + 0.5);
    let endPoint = end;
    if (hit && hit.t < len - 0.05) {
      endPoint = hit.point;
      this.effects.impact(hit.point, hit.normal, hit.surface, dir);
      this.audio.impact(hit.surface, pan, 0.5);
      // suppression near miss
      if (hit.point.distanceTo(new THREE.Vector3(player.pos.x, aimY, player.pos.z)) < 1.3) this.game.onSuppressedBy(this);
    } else {
      // check player capsule roughly (body radius 0.3 horizontally, torso height)
      const px = end.x - origin.x, pz = end.z - origin.z;
      const perp = Math.abs(end.x - player.pos.x) < 0.34 && Math.abs(end.z - player.pos.z) < 0.34 && end.y > 0.45 && end.y < player.eyeY + 0.2;
      if (perp) {
        // hit!
        const falloff = clamp(1 - dist / 46, 0.55, 1);
        let dmg = rand(def.damage[0], def.damage[1]) * falloff;
        if (this.typeKey === 'elite') dmg *= 1.12;
        if (this.typeKey === 'commander') dmg *= 1.22;
        // headshot if high offset hit head area
        let head = false;
        if (end.y > player.eyeY - 0.14 && Math.random() < 0.35) { head = true; dmg *= 1.5; }
        this.game.damagePlayer(dmg, { source: this, dir, head, point: end });
        this.effects.bloodHit(end, dir, head, false);
      } else {
        // miss; if the ray was aimed poorly it may hit a wall behind
        const farHit = this.world.raycast(muzzleW, dir, 90);
        if (farHit) {
          endPoint = farHit.point;
          if (farHit.t < 30) {
            this.effects.impact(farHit.point, farHit.normal, farHit.surface, dir);
            this.audio.impact(farHit.surface, pan, 0.42);
          }
        } else if (len > 60) endPoint = muzzleW.clone().addScaledVector(dir, 60);
      }
    }
    this.effects.spawnTracer(muzzleW, endPoint || end, true);
    this.effects.muzzleSmoke(muzzleW, dir, 1);
  }

  _updateDead(dt, t) {
    this.deathT += dt;
    const M = this.model;
    // ragdoll-ish collapse: rotate tilt forward or backward around X/Z to lie on the floor
    const fall = clamp(this.deathT / 0.62, 0, 1);
    const e = 1 - Math.pow(1 - fall, 3);
    if (this.fallForward >= 0) {
      M.tilt.rotation.x = e * (Math.PI / 2) * 0.97;
    } else {
      M.tilt.rotation.x = -e * (Math.PI / 2) * 0.97;
    }
    M.tilt.position.y = -e * 0.06;
    M.aim.rotation.x = damp(M.aim.rotation.x, -0.8, 6, dt);
    M.legL.rotation.x = damp(M.legL.rotation.x, rand(-0.2, 0.2), 3, dt);
    M.legR.rotation.x = damp(M.legR.rotation.x, 0.15, 3, dt);
    M.head.rotation.y = damp(M.head.rotation.y, 0.4, 3, dt);
    // slow sink after some seconds so bodies don't stack up forever
    if (this.deathT > 14) {
      this.root.position.y -= dt * 0.12;
      if (this.deathT > 22) this.removed = true;
    }
  }

  dispose() {
    this.root.removeFromParent();
    this.root.traverse((o) => {
      if (o.isMesh) {
        // geometries are per-enemy; dispose those to free memory (materials are shared/cached)
        if (o.geometry) o.geometry.dispose();
      }
    });
    if (this.markerLight) this.markerLight.dispose && this.markerLight.dispose();
  }
}

export { TYPES as ENEMY_TYPES, findPath };
