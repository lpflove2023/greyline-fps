import * as THREE from 'three';
import { clamp, lerp, damp, rand, smoothstep, easeInOut, easeIn, easeOut, TAU } from './utils.js';
import { createGunMaterials, buildRifle, buildPistol } from './weaponModels.js';

export const WEAPON_DEFS = {
  rifle: {
    key: 'rifle', name: 'MK18 MOD 0', short: 'MK18', caliber: '5.56×45 mm NATO', fireMode: 'AUTO', rpm: 760, auto: true,
    magSize: 30, reserveStart: 150, reserveMax: 270, damage: 38, headMult: 3.7, limbMult: 0.78,
    reloadTime: 2.42, adsFov: 44, adsSpeed: 15, hipSpread: 0.0145, adsSpread: 0.0017, moveSpread: 0.018, sprintSpread: 0.05, bloom: 0.0022,
    recoilPitch: 0.0125, recoilYaw: 0.0046, kickBack: 0.024, kickPitch: 0.036, kickRoll: 0.022, muzzleFlash: 0.44, flashLight: 46,
    reload: { roll: 0.52, pitch: 0.13, yaw: -0.07, dx: -0.022, dy: -0.04, dz: 0.02, magOut: 0.18, magOutEnd: 0.36, magIn: 0.44, magInEnd: 0.585, transfer: 0.585, bolt: 0.665, magDrop: 0.5, jolt: 0.59 },
  },
  pistol: {
    key: 'pistol', name: 'P226 MK25', short: 'P226', caliber: '9×19 mm Parabellum', fireMode: 'SEMI', rpm: 430, auto: false,
    magSize: 15, reserveStart: 60, reserveMax: 105, damage: 29, headMult: 3.3, limbMult: 0.8,
    reloadTime: 1.82, adsFov: 58, adsSpeed: 17, hipSpread: 0.02, adsSpread: 0.003, moveSpread: 0.018, sprintSpread: 0.05, bloom: 0.006,
    recoilPitch: 0.019, recoilYaw: 0.007, kickBack: 0.032, kickPitch: 0.065, kickRoll: 0.03, muzzleFlash: 0.3, flashLight: 30,
    reload: { roll: 0.32, pitch: 0.08, yaw: -0.05, dx: -0.018, dy: -0.028, dz: 0.015, magOut: 0.17, magOutEnd: 0.33, magIn: 0.43, magInEnd: 0.555, transfer: 0.555, bolt: 0.69, magDrop: 0.34, jolt: 0.56 },
  },
};

const POSES = {
  rifle: {
    hip: { p: new THREE.Vector3(0.152, -0.195, -0.335), r: new THREE.Euler(-0.012, 0.072, 0.025, 'YXZ') },
    ads: { p: new THREE.Vector3(0.0, -0.133, -0.125), r: new THREE.Euler(0.0, 0.0, 0.0, 'YXZ') },
  },
  pistol: {
    hip: { p: new THREE.Vector3(0.13, -0.15, -0.355), r: new THREE.Euler(0.02, 0.052, 0.02, 'YXZ') },
    ads: { p: new THREE.Vector3(0.0, -0.064, -0.235), r: new THREE.Euler(0.0, 0.0, 0.0, 'YXZ') },
  },
};

export class WeaponSystem {
  constructor(camera, effects, audio, settings) {
    this.camera = camera;
    this.effects = effects;
    this.audio = audio;
    this.settings = settings;
    this.onFire = null;
    this.defs = WEAPON_DEFS;
    this.M = createGunMaterials();

    this.root = new THREE.Group();
    this.root.rotation.order = 'YXZ';
    camera.add(this.root);

    // Separate groups so both models can live in the rig; only the active one is visible
    this.rifleParts = buildRifle(this.M);
    this.pistolParts = buildPistol(this.M);
    this.parts = { rifle: this.rifleParts, pistol: this.pistolParts };
    for (const k of Object.keys(this.parts)) {
      const P = this.parts[k];
      P.gun.visible = false;
      this.root.add(P.gun);
      P.gun.traverse((o) => { if (o.isMesh || o.isInstancedMesh) { o.castShadow = false; o.receiveShadow = false; o.frustumCulled = false; } });
    }

    // Subtle camera-mounted equipment fill so the weapon reads in dark corners
    this.fill = new THREE.PointLight(0xd6e2ff, 0.42, 2.6, 2.0);
    this.fill.position.set(0.18, 0.22, 0.1);
    camera.add(this.fill);

    // Tactical weapon light (toggled with F)
    this.lightOn = false;
    this.flashlight = new THREE.SpotLight(0xe4eeff, 0, 38, 0.47, 0.62, 1.7);
    this.flashlight.position.set(0.1, -0.08, -0.1);
    this.flashlight.target.position.set(0.03, -0.03, -10);
    camera.add(this.flashlight); camera.add(this.flashlight.target);

    this.ammo = { rifle: WEAPON_DEFS.rifle.magSize, pistol: WEAPON_DEFS.pistol.magSize };
    this.reserveAmmo = { rifle: WEAPON_DEFS.rifle.reserveStart, pistol: WEAPON_DEFS.pistol.reserveStart };
    this.current = 'rifle';
    this.reset();
  }

  get def() { return this.defs[this.current]; }
  get ammoInMag() { return this.ammo[this.current]; }
  get reserve() { return this.reserveAmmo[this.current]; }
  get partsNow() { return this.parts[this.current]; }

  reset() {
    this.ammo.rifle = WEAPON_DEFS.rifle.magSize; this.ammo.pistol = WEAPON_DEFS.pistol.magSize;
    this.reserveAmmo.rifle = WEAPON_DEFS.rifle.reserveStart; this.reserveAmmo.pistol = WEAPON_DEFS.pistol.reserveStart;
    this.current = 'rifle';
    this.parts.rifle.gun.visible = true; this.parts.pistol.gun.visible = false;
    this.switching = null; this.reload = null;
    this.ads = 0; this.wantAds = false; this.triggerHeld = false; this.semiQueued = false;
    this.fireCooldown = 0; this.dryCooldown = 0; this.bloom = 0;
    this.kick = { back: 0, pitch: 0, roll: 0, yaw: 0 };
    this.sway = { x: 0, y: 0, tx: 0, ty: 0 };
    this.phase = 0; this.sprintPose = 0; this.reloadFlags = {};
    this.lastState = { speed: 0, sprinting: false, crouched: false, lowHealth: 0 };
    this.lightOn = false; if (this.flashlight) this.flashlight.intensity = 0;
    this._resetMags();
    // Pose the rig once so the weapon is correctly placed before the first update().
    // (Pose composition lives inline in update(); call it with an idle state.)
    this.update(0.016, 0, { speed: 0, sprinting: false, crouched: false, lowHealth: 0 });
  }

  _resetMags() {
    for (const k of Object.keys(this.parts)) {
      const P = this.parts[k];
      P.mag.visible = true;
      P.mag.position.set(0, 0, 0); P.mag.rotation.set(0, 0, 0);
      if (P.reticle) P.reticle.material.opacity = 0.94;
    }
  }

  // ---------------- input API ----------------
  pullTrigger() {
    this.triggerHeld = true; this.semiQueued = true;
  }
  releaseTrigger() { this.triggerHeld = false; this.semiQueued = false; }
  setAds(v) { this.wantAds = !!v; }
  addLook(dx, dy) {
    this.sway.tx = clamp(this.sway.tx + dx * 0.00052, -0.075, 0.075);
    this.sway.ty = clamp(this.sway.ty + dy * 0.00046, -0.06, 0.06);
  }
  toggleLight() {
    this.lightOn = !this.lightOn;
    this.audio.uiClick();
  }
  addReserve(rifle, pistol) {
    this.reserveAmmo.rifle = clamp(this.reserveAmmo.rifle + rifle, 0, WEAPON_DEFS.rifle.reserveMax);
    this.reserveAmmo.pistol = clamp(this.reserveAmmo.pistol + pistol, 0, WEAPON_DEFS.pistol.reserveMax);
  }

  switchWeapon(key) {
    if (!this.defs[key] || key === this.current || this.switching) return;
    if (this.reload) { this._cancelReload(); }
    this.switching = { target: key, t: 0, dur: 0.56, swapped: false };
    this.triggerHeld = false; this.semiQueued = false;
    this.audio.weaponSwitch();
  }
  switchTo(key) { this.switchWeapon(key); }

  startReload() {
    if (this.reload || this.switching) return false;
    const d = this.def;
    if (this.ammo[this.current] >= d.magSize) return false;
    if (this.reserveAmmo[this.current] <= 0) return false;
    const need = Math.min(d.magSize - this.ammo[this.current], this.reserveAmmo[this.current]);
    this.reload = { key: this.current, t: 0, dur: d.reloadTime, need, done: false };
    this.reloadFlags = {};
    this.semiQueued = false; this.triggerHeld = false;
    this.audio.cloth();
    return true;
  }
  _cancelReload() {
    if (!this.reload) return;
    this.reload = null;
    this._resetMags();
  }

  // ---------------- queries ----------------
  get adsAmount() { return this.ads; }
  isAiming() { return this.ads > 0.55; }
  getFov(baseFov) {
    return lerp(baseFov, this.def.adsFov, easeInOut(clamp(this.ads, 0, 1)));
  }
  getSpread() {
    const w = this.def, st = this.lastState || {};
    const a = this.ads;
    let sp = lerp(w.hipSpread, w.adsSpread, a);
    const speedN = clamp((st.speed || 0) / 5.5, 0, 1);
    sp += w.moveSpread * speedN * lerp(1, 0.3, a);
    if (st.crouched) sp *= 0.72;
    if (st.sprinting) sp = w.sprintSpread;
    sp += this.bloom * lerp(1, 0.32, a);
    return sp;
  }

  // ---------------- update ----------------
  update(dt, t, state) {
    this.lastState = state;
    const prevCur = this.current;

    // Switching
    let switchFold = 0;
    if (this.switching) {
      const sw = this.switching;
      sw.t += dt;
      const p = clamp(sw.t / sw.dur, 0, 1);
      switchFold = p < 0.5 ? easeInOut(p * 2) : 1 - easeInOut((p - 0.5) * 2);
      if (!sw.swapped && p >= 0.5) {
        sw.swapped = true;
        this.parts[this.current].gun.visible = false;
        this.current = sw.target;
        this.parts[this.current].gun.visible = true;
        this._resetMags();
        this.ads = 0;
      }
      if (p >= 1) { this.switching = null; switchFold = 0; }
    }
    const w = this.def, cur = this.current;

    // ADS target
    const canAds = this.wantAds && !state.sprinting && !this.reload && !this.switching;
    if (this.ads < 0.02 && !canAds) this.ads = 0;
    this.ads = damp(this.ads, canAds ? 1 : 0, w.adsSpeed, dt);
    const adsE = smoothstep(0, 1, clamp(this.ads, 0, 1));

    // Reload progression
    if (this.reload) {
      const r = this.reload, d = w.reload;
      r.t += dt;
      const q = clamp(r.t / r.dur, 0, 1);
      if (!r.done) {
        if (q >= d.magOut && !this.reloadFlags.magOut) { this.reloadFlags.magOut = true; this.audio.magOut(); }
        if (q >= d.magIn && !this.reloadFlags.magIn) { this.reloadFlags.magIn = true; this.audio.magIn(); }
        if (q >= d.transfer && !this.reloadFlags.transfer) {
          this.reloadFlags.transfer = true;
          this.ammo[r.key] += r.need; this.reserveAmmo[r.key] -= r.need;
        }
        if (q >= d.bolt && !this.reloadFlags.bolt) { this.reloadFlags.bolt = true; this.audio.bolt(); }
      }
      if (q >= 1) {
        r.done = true; this.reload = null; this._resetMags();
      }
    }

    // Firing control
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    this.dryCooldown = Math.max(0, this.dryCooldown - dt);
    this.bloom = Math.max(0, this.bloom - dt * (0.006 + this.bloom * 7));
    const ready = !this.switching && !this.reload;
    if (ready) {
      const wantsShot = w.auto ? this.triggerHeld : this.semiQueued;
      if (wantsShot && this.fireCooldown <= 0) {
        if (this.ammo[cur] > 0) {
          this._shoot();
        } else {
          if (this.dryCooldown <= 0) {
            this.audio.dryFire(); this.dryCooldown = 0.28;
            if (this.reserveAmmo[cur] > 0) this.startReload();
          }
          if (!w.auto) this.semiQueued = false;
        }
      }
      if (w.auto && !this.triggerHeld) this.semiQueued = false;
    }
    if (!w.auto && !this.triggerHeld) this.semiQueued = false;

    // ---------------- Pose composition ----------------
    const P = POSES[cur];
    const pos = new THREE.Vector3().lerpVectors(P.hip.p, P.ads.p, adsE);
    const rx = lerp(P.hip.r.x, P.ads.r.x, adsE), ry = lerp(P.hip.r.y, P.ads.r.y, adsE), rz = lerp(P.hip.r.z, P.ads.r.z, adsE);

    // Sprint posture
    this.sprintPose = damp(this.sprintPose, (state.sprinting && !this.switching) ? 1 : 0, 9, dt);
    const sp = this.sprintPose * (1 - adsE);
    pos.x += -0.03 * sp; pos.y += -0.055 * sp; pos.z += 0.02 * sp;
    let rotX = rx - 0.26 * sp, rotY = ry + 0.44 * sp, rotZ = rz + 0.12 * sp;

    // Reload posture & magazine
    if (this.reload) {
      const q = clamp(this.reload.t / w.reloadTime, 0, 1), d = w.reload;
      const tilt = smoothstep(0, 0.16, q) * (1 - smoothstep(0.84, 1, q));
      pos.x += d.dx * tilt; pos.y += d.dy * tilt; pos.z += d.dz * tilt;
      rotZ += d.roll * tilt; rotX += d.pitch * tilt; rotY += d.yaw * tilt;
      // magazine out/in
      const mag = this.parts[this.reload.key].mag;
      let my = 0, mrx = 0, mvis = true;
      if (q < d.magOut) { my = 0; }
      else if (q < d.magOutEnd) { const k = (q - d.magOut) / (d.magOutEnd - d.magOut); my = -easeIn(k) * d.magDrop; mrx = k * 0.22; }
      else if (q < d.magIn) { mvis = false; my = -d.magDrop; }
      else if (q < d.magInEnd) { const k = (q - d.magIn) / (d.magInEnd - d.magIn); my = -(1 - easeOut(k)) * d.magDrop; mrx = (1 - k) * 0.16; }
      else { my = 0; }
      mag.position.set(0, my, 0); mag.rotation.set(mrx, 0, 0); mag.visible = mvis;
      // insertion jolt
      const j = Math.exp(-Math.pow((q - d.jolt) / 0.035, 2));
      pos.y += 0.011 * j; rotX -= 0.035 * j;
      // slight hand fidget after bolt release
      const post = smoothstep(d.bolt, d.bolt + 0.08, q) * (1 - smoothstep(0.86, 1.0, q));
      rotY += Math.sin(q * 44) * 0.008 * post;
    }

    // Weapon switch fold
    if (this.switching) {
      pos.y -= 0.32 * switchFold; pos.x += 0.02 * switchFold;
      rotX -= 0.42 * switchFold; rotZ += 0.3 * switchFold;
      this.ads = Math.min(this.ads, 1 - switchFold);
    }

    // Sway from mouse movement (weapon lags the camera)
    this.sway.tx = damp(this.sway.tx, 0, 17, dt);
    this.sway.ty = damp(this.sway.ty, 0, 17, dt);
    this.sway.x = damp(this.sway.x, this.sway.tx, 14, dt);
    this.sway.y = damp(this.sway.y, this.sway.ty, 14, dt);
    const swayMul = 1 - 0.75 * adsE;
    pos.x += this.sway.x * 0.035 * swayMul;
    pos.y += this.sway.y * 0.03 * swayMul;
    rotY += this.sway.x * 0.55 * swayMul;
    rotX += this.sway.y * 0.6 * swayMul;
    rotZ += -this.sway.x * 0.35 * swayMul;

    // Idle breathing
    const breathMul = (1 - 0.78 * adsE) * (1 - 0.35 * this.sprintPose);
    pos.x += Math.sin(t * 1.21) * 0.0022 * breathMul;
    pos.y += Math.sin(t * 1.73 + 0.6) * 0.0034 * breathMul;
    rotX += Math.sin(t * 1.6) * 0.0045 * breathMul;
    rotY += Math.sin(t * 0.83) * 0.004 * breathMul;
    rotZ += Math.sin(t * 1.1 + 1.2) * 0.0045 * breathMul;

    // Low health tremor
    const low = state.lowHealth || 0;
    if (low > 0) {
      pos.x += Math.sin(t * 5.3) * 0.0035 * low; pos.y += Math.sin(t * 7.1 + 1.0) * 0.004 * low;
      rotZ += Math.sin(t * 4.2) * 0.012 * low; rotX += Math.sin(t * 6.3) * 0.008 * low;
    }

    // Walking bob
    const speed = state.speed || 0;
    if (speed > 0.15) this.phase += dt * (3.4 + speed * 1.65) * (state.sprinting ? 1.06 : 1);
    else this.phase = damp(this.phase % TAU, 0, 4, dt);
    const bobAmp = (speed > 0.15 ? lerp(0.0075, 0.0012, adsE) : 0.0012) * (state.sprinting ? 1.8 : 1) * (state.crouched ? 0.65 : 1);
    const ph = this.phase;
    pos.x += Math.sin(ph) * bobAmp;
    pos.y += -Math.abs(Math.cos(ph)) * bobAmp * 0.85 + bobAmp * 0.4;
    rotZ += Math.sin(ph) * bobAmp * 1.25;
    rotY += Math.sin(ph) * bobAmp * 0.5 * (1 - adsE);

    // Recoil spring (viewmodel kick)
    const k = this.kick, kd = 16;
    k.back = damp(k.back, 0, kd, dt); k.pitch = damp(k.pitch, 0, kd, dt); k.roll = damp(k.roll, 0, kd, dt); k.yaw = damp(k.yaw, 0, kd, dt);
    pos.z += k.back; pos.y += k.pitch * 0.12;
    rotX += k.pitch; rotY += k.yaw; rotZ += k.roll;

    this.root.position.copy(pos);
    this.root.rotation.set(rotX, rotY, rotZ);

    // Reticle / light / flashlight
    const ret = this.parts[cur].reticle;
    if (ret) {
      const target = clamp(0.82 + 0.18 * adsE, 0, 1);
      ret.material.opacity = damp(ret.material.opacity, target, 12, dt);
    }
    this.flashlight.intensity = damp(this.flashlight.intensity, this.lightOn && !this.switching ? 58 : 0, 14, dt);
    this.fill.intensity = damp(this.fill.intensity, 0.38 + 0.1 * adsE, 5, dt);

    // Guarantee matrices are fresh for muzzle markers (used by _shoot during next frame too)
    if (prevCur !== this.current || this.onAfterFrame) { /* visibility handled above */ }
  }

  _shoot() {
    const w = this.def, cur = this.current, P = this.partsNow;
    this.ammo[cur]--;
    this.fireCooldown = 60 / w.rpm;
    this.semiQueued = false;
    const adsE = smoothstep(0, 1, clamp(this.ads, 0, 1));
    // viewmodel kick
    this.kick.back += w.kickBack * (1 - 0.35 * adsE) * rand(0.85, 1.15);
    this.kick.pitch += w.kickPitch * (1 - 0.3 * adsE) * rand(0.85, 1.2);
    this.kick.roll += rand(-1, 1) * w.kickRoll * (1 - 0.4 * adsE);
    this.kick.yaw += rand(-1, 1) * w.kickRoll * 0.55 * (1 - 0.4 * adsE);
    this.bloom = Math.min(this.bloom + w.bloom * (1 - 0.45 * adsE), 0.035);

    // effects at world-space markers
    this.root.updateWorldMatrix(true, true);
    const mp = P.muzzle.getWorldPosition(new THREE.Vector3());
    const ep = P.eject.getWorldPosition(new THREE.Vector3());
    const fwd = this.camera.getWorldDirection(new THREE.Vector3());
    this.effects.muzzleFlash(mp, w.muzzleFlash * rand(0.85, 1.25) * (1 - 0.2 * adsE), w.flashLight * (1 - 0.25 * adsE), 0xffb45c);
    this.effects.spawnShell(ep, this.camera.quaternion);
    this.effects.muzzleSmoke(mp.clone().addScaledVector(fwd, 0.05), fwd, this.ammo[cur] % 3 === 0 ? 2 : 1);
    this.audio.gunshot(cur === 'rifle' ? 'rifle' : 'pistol', { gain: 0.95 - 0.1 * adsE });
    this.audio.casing(0.25);
    if (this.onFire) this.onFire(cur, w);
  }
}
