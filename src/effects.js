import * as THREE from 'three';
import { rand, randInt, pick, clamp, TAU } from './utils.js';

/**
 * Visual combat effects: decals, tracers, brass casings, impact dust/sparks, smoke, muzzle flashes & pooled lights.
 */
export class Effects {
  constructor(scene, audio) {
    this.scene = scene;
    this.audio = audio;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.softTex = this._makeSoftTexture();
    this.flashTex = this._makeFlashTexture();
    this.holeTex = this._makeHoleTexture(false);
    this.metalHoleTex = this._makeHoleTexture(true);
    this._initDecals();
    this._initTracers();
    this._initShells();
    this._initParticles();
    this._initLights();
    this._initMuzzleSprites();
    this._tmpV = new THREE.Vector3();
    this._tmpQ = new THREE.Quaternion();
    this._up = new THREE.Vector3(0, 1, 0);
  }

  _makeSoftTexture() {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const x = c.getContext('2d');
    const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.55)');
    g.addColorStop(0.7, 'rgba(255,255,255,0.18)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  _makeFlashTexture() {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const x = c.getContext('2d');
    x.translate(128, 128);
    // core glow
    const g = x.createRadialGradient(0, 0, 0, 0, 0, 92);
    g.addColorStop(0, 'rgba(255,250,225,1)');
    g.addColorStop(0.18, 'rgba(255,205,110,0.95)');
    g.addColorStop(0.45, 'rgba(255,130,35,0.45)');
    g.addColorStop(1, 'rgba(255,90,10,0)');
    x.fillStyle = g; x.beginPath(); x.arc(0, 0, 95, 0, TAU); x.fill();
    // star spikes
    for (let i = 0; i < 7; i++) {
      const a = rand(TAU), len = rand(70, 124), wid = rand(8, 20);
      x.save(); x.rotate(a);
      const lg = x.createLinearGradient(0, 0, len, 0);
      lg.addColorStop(0, 'rgba(255,240,190,0.95)'); lg.addColorStop(1, 'rgba(255,140,40,0)');
      x.fillStyle = lg; x.beginPath(); x.moveTo(0, -wid); x.lineTo(len, 0); x.lineTo(0, wid); x.closePath(); x.fill();
      x.restore();
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  _makeHoleTexture(metal) {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const x = c.getContext('2d');
    x.clearRect(0, 0, 128, 128);
    if (metal) {
      // chipped paint ring
      const g = x.createRadialGradient(64, 64, 8, 64, 64, 58);
      g.addColorStop(0, 'rgba(5,5,5,1)');
      g.addColorStop(0.22, 'rgba(10,10,10,1)');
      g.addColorStop(0.3, 'rgba(190,190,185,0.9)');
      g.addColorStop(0.5, 'rgba(120,120,118,0.45)');
      g.addColorStop(1, 'rgba(80,80,80,0)');
      x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    } else {
      const g = x.createRadialGradient(64, 64, 4, 64, 64, 60);
      g.addColorStop(0, 'rgba(0,0,0,0.95)');
      g.addColorStop(0.18, 'rgba(10,9,8,0.92)');
      g.addColorStop(0.27, 'rgba(42,37,32,0.8)');
      g.addColorStop(0.55, 'rgba(86,80,72,0.35)');
      g.addColorStop(1, 'rgba(90,85,80,0)');
      x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    }
    // radial cracks / dust flecks
    x.strokeStyle = metal ? 'rgba(200,200,195,0.5)' : 'rgba(20,18,16,0.6)';
    for (let i = 0; i < 7; i++) {
      const a = rand(TAU), r0 = rand(10, 18), r1 = rand(26, 56);
      x.lineWidth = rand(0.6, 2.0); x.beginPath();
      x.moveTo(64 + Math.cos(a) * r0, 64 + Math.sin(a) * r0);
      x.lineTo(64 + Math.cos(a + rand(-0.15, 0.15)) * r1, 64 + Math.sin(a + rand(-0.15, 0.15)) * r1);
      x.stroke();
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  _initDecals() {
    this.decals = [];
    this.decalIdx = 0;
    const geo = new THREE.PlaneGeometry(1, 1);
    const mat = new THREE.MeshStandardMaterial({
      map: this.holeTex, transparent: true, depthWrite: false, roughness: 0.92, metalness: 0.0,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, color: 0xffffff, envMapIntensity: 0.0,
    });
    for (let i = 0; i < 72; i++) {
      const m = new THREE.Mesh(geo, mat.clone());
      m.visible = false; m.renderOrder = 2; m.frustumCulled = false;
      this.group.add(m); this.decals.push(m);
    }
  }

  addDecal(point, normal, surface = 'concrete', scale = 1) {
    const d = this.decals[this.decalIdx];
    this.decalIdx = (this.decalIdx + 1) % this.decals.length;
    const isMetal = surface === 'metal' || surface === 'container';
    d.material.map = isMetal ? this.metalHoleTex : this.holeTex;
    d.material.roughness = isMetal ? 0.45 : 0.95;
    d.material.metalness = isMetal ? 0.4 : 0.0;
    d.position.copy(point).addScaledVector(normal, 0.012);
    d.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
    d.rotateZ(rand(TAU));
    const s = (surface === 'wood' ? 0.085 : surface === 'metal' || surface === 'container' ? 0.1 : 0.13) * rand(0.85, 1.25) * scale;
    d.scale.set(s, s, 1);
    d.visible = true;
  }

  _initTracers() {
    this.tracers = [];
    const geo = new THREE.CylinderGeometry(0.011, 0.011, 1, 5, 1, true);
    geo.translate(0, 0.5, 0); // origin at tail, extends +Y
    for (let i = 0; i < 14; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffd28c, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
      const m = new THREE.Mesh(geo, mat);
      m.visible = false; m.frustumCulled = false; m.renderOrder = 6;
      this.group.add(m);
      this.tracers.push({ mesh: m, active: false, start: new THREE.Vector3(), dir: new THREE.Vector3(), dist: 0, travelled: 0, speed: 160, length: 2.6, color: new THREE.Color(0xffd28c), enemy: false });
    }
    this.tracerIdx = 0;
  }

  spawnTracer(start, end, enemy = false) {
    const tr = this.tracers[this.tracerIdx];
    this.tracerIdx = (this.tracerIdx + 1) % this.tracers.length;
    tr.active = true;
    tr.start.copy(start);
    tr.dir.copy(end).sub(start);
    tr.dist = tr.dir.length();
    if (tr.dist < 0.2) { tr.active = false; return; }
    tr.dir.divideScalar(tr.dist);
    tr.travelled = 0;
    tr.started = false;
    tr.speed = enemy ? 115 : 165;
    tr.length = enemy ? 2.0 : 2.9;
    tr.enemy = enemy;
    tr.color.setHex(enemy ? 0xff9a52 : 0xffd695);
    tr.mesh.material.color.copy(tr.color);
    tr.mesh.visible = true;
    tr.mesh.material.opacity = 0;
  }

  _initShells() {
    this.shells = [];
    this.shellIdx = 0;
    const geo = new THREE.CylinderGeometry(0.0062, 0.0068, 0.032, 6);
    const mat = new THREE.MeshStandardMaterial({ color: 0xc39a48, metalness: 0.95, roughness: 0.28, envMapIntensity: 1.6 });
    for (let i = 0; i < 20; i++) {
      const m = new THREE.Mesh(geo, mat);
      m.visible = false; m.castShadow = false;
      this.group.add(m);
      this.shells.push({ mesh: m, active: false, vel: new THREE.Vector3(), ang: new THREE.Vector3(), life: 0, bounced: 0, rest: false });
    }
  }

  spawnShell(pos, camQuat) {
    const s = this.shells[this.shellIdx];
    this.shellIdx = (this.shellIdx + 1) % this.shells.length;
    s.active = true; s.life = 0; s.bounced = 0; s.rest = false;
    s.mesh.visible = true;
    s.mesh.position.copy(pos);
    s.mesh.rotation.set(rand(TAU), rand(TAU), rand(TAU));
    const right = this._tmpV.set(1, 0, 0).applyQuaternion(camQuat);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camQuat);
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camQuat);
    s.vel.set(0, 0, 0).addScaledVector(right, rand(1.5, 2.3)).addScaledVector(up, rand(0.8, 1.45)).addScaledVector(fwd, rand(-0.45, 0.15));
    s.ang.set(rand(-22, 22), rand(-22, 22), rand(-22, 22));
  }

  _initParticles() {
    this.particles = [];
    for (let i = 0; i < 84; i++) {
      const mat = new THREE.SpriteMaterial({ map: this.softTex, transparent: true, opacity: 0, depthWrite: false, blending: THREE.NormalBlending });
      const sp = new THREE.Sprite(mat);
      sp.visible = false; sp.frustumCulled = false; sp.renderOrder = 7;
      this.group.add(sp);
      this.particles.push({ sprite: sp, active: false, life: 0, maxLife: 1, vel: new THREE.Vector3(), grav: 0, drag: 0, s0: 0.1, s1: 0.4, op: 0.4, fadeIn: 0.02, spin: 0, additive: false });
    }
    this.particleIdx = 0;
  }

  spawnParticle(pos, vel, { color = 0x9a9a9a, s0 = 0.08, s1 = 0.4, opacity = 0.4, life = 0.7, gravity = 0, drag = 1.5, additive = false, fadeIn = 0.03 } = {}) {
    const p = this.particles[this.particleIdx];
    this.particleIdx = (this.particleIdx + 1) % this.particles.length;
    p.active = true; p.life = 0; p.maxLife = life; p.s0 = s0; p.s1 = s1; p.op = opacity; p.grav = gravity; p.drag = drag; p.additive = additive; p.fadeIn = fadeIn;
    p.vel.copy(vel);
    p.sprite.position.copy(pos);
    p.sprite.material.color.setHex(color);
    p.sprite.material.blending = additive ? THREE.AdditiveBlending : THREE.NormalBlending;
    p.sprite.material.opacity = 0;
    p.sprite.scale.setScalar(s0);
    p.sprite.material.rotation = rand(TAU);
    p.sprite.visible = true;
  }

  _initLights() {
    this.lights = [];
    for (let i = 0; i < 4; i++) {
      const l = new THREE.PointLight(0xffb060, 0, 10, 2);
      l.position.set(0, -10, 0);
      this.scene.add(l);
      this.lights.push({ light: l, life: 0, dur: 0.06, peak: 0 });
    }
    this.lightIdx = 0;
  }

  _initMuzzleSprites() {
    this.flashes = [];
    for (let i = 0; i < 8; i++) {
      const mat = new THREE.SpriteMaterial({ map: this.flashTex, color: 0xffd9a0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true });
      const sp = new THREE.Sprite(mat);
      sp.visible = false; sp.renderOrder = 9; sp.frustumCulled = false;
      this.group.add(sp);
      this.flashes.push({ sprite: sp, life: 0, dur: 0.05, s: 0.4 });
    }
    this.flashIdx = 0;
  }

  muzzleFlash(pos, scale = 0.42, lightPeak = 35, lightColor = 0xffb060, sprite = true) {
    const f = this.flashes[this.flashIdx]; this.flashIdx = (this.flashIdx + 1) % this.flashes.length;
    if (sprite) {
      f.sprite.position.copy(pos);
      f.sprite.material.rotation = rand(TAU);
      f.sprite.material.opacity = 1;
      f.sprite.scale.setScalar(scale * rand(0.85, 1.25));
      f.sprite.visible = true;
      f.life = f.dur; f.s = scale;
    }
    const l = this.lights[this.lightIdx]; this.lightIdx = (this.lightIdx + 1) % this.lights.length;
    l.light.position.copy(pos);
    l.light.color.setHex(lightColor);
    l.light.intensity = lightPeak;
    l.peak = lightPeak; l.life = l.dur = 0.065;
  }

  /** Bullet impact on world geometry */
  impact(point, normal, surface, dir, audioGain = 1) {
    // Audio panning is handled by caller-provided pan if wanted; default no pan here
    this.addDecal(point, normal, surface, 1);
    const n = normal;
    const d = dir || n;
    if (surface === 'metal' || surface === 'container') {
      // sparks
      for (let i = 0; i < 6; i++) {
        const v = new THREE.Vector3(
          n.x * rand(1.5, 4.5) + rand(-1.8, 1.8),
          n.y * rand(1.5, 4.5) + rand(0.2, 2.2),
          n.z * rand(1.5, 4.5) + rand(-1.8, 1.8)
        ).addScaledVector(d, -rand(0.3, 1.4));
        this.spawnParticle(this._tmpV.copy(point).addScaledVector(n, 0.03), v, { color: 0xffb04a, s0: 0.055, s1: 0.012, opacity: 0.95, life: rand(0.18, 0.45), gravity: -7, drag: 0.6, additive: true, fadeIn: 0.001 });
      }
      // tiny metallic smoke
      this.spawnParticle(this._tmpV.copy(point).addScaledVector(n, 0.05), new THREE.Vector3(n.x * 0.4 + rand(-0.15, 0.15), 0.45, n.z * 0.4 + rand(-0.15, 0.15)), { color: 0x777777, s0: 0.05, s1: 0.28, opacity: 0.16, life: 0.55, gravity: 0.15, drag: 1.6 });
    } else if (surface === 'wood') {
      for (let i = 0; i < 4; i++) {
        const v = new THREE.Vector3(n.x * rand(0.4, 1.5) + rand(-0.5, 0.5), n.y * rand(0.4, 1.5) + rand(0.1, 0.8), n.z * rand(0.4, 1.5) + rand(-0.5, 0.5));
        this.spawnParticle(this._tmpV.copy(point).addScaledVector(n, 0.04), v, { color: 0x9c7c53, s0: 0.055, s1: 0.22, opacity: 0.45, life: rand(0.35, 0.65), gravity: -0.6, drag: 2.2 });
      }
    } else {
      // concrete dust
      for (let i = 0; i < 4; i++) {
        const v = new THREE.Vector3(
          n.x * rand(0.5, 1.7) + rand(-0.55, 0.55) - d.x * rand(0.2, 0.9),
          n.y * rand(0.5, 1.4) + rand(0.05, 0.55),
          n.z * rand(0.5, 1.7) + rand(-0.55, 0.55) - d.z * rand(0.2, 0.9)
        );
        this.spawnParticle(this._tmpV.copy(point).addScaledVector(n, 0.04), v, { color: pick([0x9a9690, 0x87837d, 0xa8a29a]), s0: 0.06, s1: rand(0.28, 0.5), opacity: rand(0.22, 0.38), life: rand(0.5, 1.0), gravity: 0.12, drag: 2.4 });
      }
      // chips
      for (let i = 0; i < 2; i++) {
        const v = new THREE.Vector3(n.x * rand(1, 2.5) + rand(-1, 1), rand(0.6, 2.2), n.z * rand(1, 2.5) + rand(-1, 1));
        this.spawnParticle(this._tmpV.copy(point).addScaledVector(n, 0.03), v, { color: 0x5b5852, s0: 0.03, s1: 0.02, opacity: 0.8, life: rand(0.35, 0.6), gravity: -7, drag: 0.4 });
      }
    }
  }

  /** Blood / gear hit mist on a human target */
  bloodHit(point, dir, head = false, heavy = false) {
    const n = dir ? this._tmpV.copy(dir).negate() : new THREE.Vector3(0, 1, 0);
    const count = head ? 5 : heavy ? 5 : 3;
    for (let i = 0; i < count; i++) {
      const v = new THREE.Vector3(
        dir.x * -rand(0.2, 1.0) + rand(-0.55, 0.55),
        rand(0.15, 0.85) + dir.y * -0.3,
        dir.z * -rand(0.2, 1.0) + rand(-0.55, 0.55)
      );
      this.spawnParticle(this._tmpV.copy(point).addScaledVector(n, 0.08), v, { color: pick([0x4a0d0b, 0x5e1310, 0x390a08]), s0: 0.045, s1: rand(0.2, 0.34), opacity: rand(0.5, 0.72), life: rand(0.25, 0.5), gravity: -2.0, drag: 2.8 });
    }
    // small bright droplets
    for (let i = 0; i < (head ? 3 : 1); i++) {
      const v = new THREE.Vector3(rand(-1.3, 1.3), rand(0.4, 1.6), rand(-1.3, 1.3));
      this.spawnParticle(this._tmpV.copy(point), v, { color: 0x7a1814, s0: 0.025, s1: 0.02, opacity: 0.9, life: 0.35, gravity: -7, drag: 0.5 });
    }
  }

  /** Lingering propellant smoke at the muzzle */
  muzzleSmoke(pos, dir, amount = 1, cameraQuat = null) {
    for (let i = 0; i < amount; i++) {
      const v = new THREE.Vector3(dir.x * rand(0.8, 2.2) + rand(-0.15, 0.15), dir.y * rand(0.8, 2.2) + rand(0.12, 0.4), dir.z * rand(0.8, 2.2) + rand(-0.15, 0.15));
      this.spawnParticle(pos, v, { color: 0xaab0b8, s0: 0.08, s1: rand(0.55, 0.95), opacity: rand(0.06, 0.12), life: rand(1.0, 2.1), gravity: 0.22, drag: 1.5, fadeIn: 0.05 });
    }
  }

  update(dt) {
    // Tracers
    for (const tr of this.tracers) {
      if (!tr.active) continue;
      if (!tr.started) { tr.travelled = 0; tr.started = true; }
      tr.travelled += tr.speed * dt;
      const head = Math.min(tr.travelled, tr.dist);
      const tail = Math.max(0, head - tr.length);
      if (tail >= tr.dist) { tr.active = false; tr.mesh.visible = false; continue; }
      const segLen = Math.max(0.01, head - tail);
      // head and tail positions
      tr.mesh.position.copy(tr.start).addScaledVector(tr.dir, tail);
      tr.mesh.quaternion.setFromUnitVectors(this._up, tr.dir);
      tr.mesh.scale.set(1, segLen, 1);
      tr.mesh.material.opacity = clamp(1 - head / tr.dist, 0.15, 1) * 0.9;
    }
    // Shells
    for (const s of this.shells) {
      if (!s.active) continue;
      s.life += dt;
      if (!s.rest) {
        s.vel.y -= 9.8 * dt;
        s.mesh.position.addScaledVector(s.vel, dt);
        s.mesh.rotation.x += s.ang.x * dt; s.mesh.rotation.y += s.ang.y * dt; s.mesh.rotation.z += s.ang.z * dt;
        if (s.mesh.position.y < 0.012) {
          s.mesh.position.y = 0.012;
          if (s.bounced < 2 && Math.abs(s.vel.y) > 0.4) {
            s.vel.y = -s.vel.y * 0.32; s.vel.x *= 0.55; s.vel.z *= 0.55;
            s.ang.multiplyScalar(0.6); s.bounced++;
          } else {
            s.rest = true; s.vel.set(0, 0, 0);
            s.mesh.rotation.x = Math.PI / 2; s.mesh.rotation.z = rand(TAU);
          }
        }
        // walls
        if (Math.abs(s.mesh.position.x) > 15.9) { s.mesh.position.x = Math.sign(s.mesh.position.x) * 15.9; s.vel.x *= -0.3; }
        if (Math.abs(s.mesh.position.z) > 25.9) { s.mesh.position.z = Math.sign(s.mesh.position.z) * 25.9; s.vel.z *= -0.3; }
      }
      if (s.life > 12) { s.active = false; s.mesh.visible = false; }
    }
    // Particles
    for (const p of this.particles) {
      if (!p.active) continue;
      p.life += dt;
      const t = p.life / p.maxLife;
      if (t >= 1) { p.active = false; p.sprite.visible = false; continue; }
      p.vel.y -= p.grav * dt;
      p.sprite.position.addScaledVector(p.vel, dt);
      if (p.drag > 0) p.vel.multiplyScalar(Math.exp(-p.drag * dt));
      const s = p.s0 + (p.s1 - p.s0) * (1 - Math.pow(1 - t, 2));
      p.sprite.scale.setScalar(s);
      let op = p.op * (1 - t) * (1 - t * 0.3);
      if (t < p.fadeIn) op *= t / p.fadeIn;
      p.sprite.material.opacity = op;
    }
    // Dynamic lights
    for (const l of this.lights) {
      if (l.life > 0) {
        l.life -= dt;
        const k = Math.max(0, l.life / l.dur);
        l.light.intensity = l.peak * k * k;
      } else l.light.intensity = 0;
    }
    // Muzzle flash sprites
    for (const f of this.flashes) {
      if (f.life > 0) {
        f.life -= dt;
        const k = Math.max(0, f.life / f.dur);
        f.sprite.material.opacity = k;
        f.sprite.visible = k > 0;
      }
    }
  }
}
