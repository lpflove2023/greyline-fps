import * as THREE from 'three';
import { clamp, rand, TAU, tintImageToCanvas, rayAABB } from './utils.js';

export const ROOM = { xMin: -16, xMax: 16, zMin: -26, zMax: 26, h: 8.2 };
export const PLAYER_START = new THREE.Vector3(0, 0, 21.5);

const FONT_DISPLAY = "'Rajdhani', 'Noto Sans SC', 'Noto Sans CJK SC', 'Microsoft YaHei', sans-serif";
const FONT_MONO = "'Share Tech Mono', 'DejaVu Sans Mono', monospace";

export class World {
  constructor(scene, renderer, assets) {
    this.scene = scene;
    this.renderer = renderer;
    this.assets = assets;
    this.colliders = [];
    this.timeUniforms = [];
    this.spotLights = [];
    this.dust = null;
    this.onThunder = null;
    this.time = 0;
    this.nextLightning = rand(12, 24);
    this.lightning = 0;
    this.beacon = null;
    this.bulbFlicker = null;
    this.glowTex = this._makeGlowTexture();
    this._initNav();
    this._build();
  }

  // ============================================================
  //  MATERIAL HELPERS
  // ============================================================
  _pbr(key, { rx = 1, ry = 1, color = 0xffffff, roughness = 1, metalness = 1, normalScale = 1, env = 0.7, aoIntensity = 1, side = THREE.FrontSide } = {}) {
    const s = this.assets.sets[key];
    const clone = (t) => { const c = t.clone(); c.repeat.set(rx, ry); c.needsUpdate = true; return c; };
    const map = clone(s.map), normalMap = clone(s.normalMap), armMap = clone(s.armMap);
    return new THREE.MeshStandardMaterial({
      map, normalMap, normalScale: new THREE.Vector2(normalScale, normalScale),
      roughnessMap: armMap, metalnessMap: armMap, aoMap: armMap, aoMapIntensity: aoIntensity,
      roughness, metalness, color, envMapIntensity: env, side,
    });
  }

  _containerMat(tint, rx, ry, rough = 0.92, env = 0.75) {
    const s = this.assets.sets.container;
    const canvas = tintImageToCanvas(s.map.image, tint, 1.08, 1.15);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.anisotropy = this.assets.maxAniso;
    map.repeat.set(rx, ry);
    const normalMap = s.normalMap.clone(); normalMap.repeat.set(rx, ry); normalMap.needsUpdate = true;
    const armMap = s.armMap.clone(); armMap.repeat.set(rx, ry); armMap.needsUpdate = true;
    return new THREE.MeshStandardMaterial({
      map, normalMap, normalScale: new THREE.Vector2(1.6, 1.6),
      roughnessMap: armMap, metalnessMap: armMap, aoMap: armMap, aoMapIntensity: 0.9,
      roughness: rough, metalness: 0.75, color: 0xffffff, envMapIntensity: env,
    });
  }

  _makeGlowTexture() {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const x = c.getContext('2d');
    const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.18, 'rgba(255,255,255,0.85)');
    g.addColorStop(0.45, 'rgba(255,255,255,0.25)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  _wearCanvas(ctx, w, h, amount = 0.55, n = 240) {
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < n; i++) {
      const a = rand(0.05, 0.5) * amount;
      ctx.fillStyle = `rgba(0,0,0,${a})`;
      if (Math.random() < 0.15) {
        ctx.save();
        ctx.translate(rand(w), rand(h)); ctx.rotate(rand(-0.25, 0.25));
        ctx.fillRect(0, 0, rand(20, 150), rand(1, 3));
        ctx.restore();
      } else {
        ctx.fillRect(rand(w), rand(h), rand(1, 9), rand(1, 6));
      }
    }
    // grime at lower edge
    const g = ctx.createLinearGradient(0, h * 0.55, 0, h);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,0,${0.35 * amount})`);
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }

  _textTexture(lines, { w = 1024, h = 256, bg = null, defaultColor = '#d9d6cc', wear = 0.5 } = {}) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d');
    if (bg) { x.fillStyle = bg; x.fillRect(0, 0, w, h); }
    x.textAlign = 'center'; x.textBaseline = 'middle';
    for (const ln of lines) {
      x.font = `${ln.weight || 700} ${ln.size || 110}px ${ln.font || FONT_DISPLAY}`;
      x.fillStyle = ln.color || defaultColor;
      if ('letterSpacing' in x) x.letterSpacing = `${ln.spacing ?? 4}px`;
      x.fillText(ln.text, (ln.x ?? 0.5) * w, (ln.y ?? 0.5) * h);
    }
    if ('letterSpacing' in x) x.letterSpacing = '0px';
    this._wearCanvas(x, w, h, wear, 180);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = this.assets.maxAniso;
    return t;
  }

  _hazardTexture(w = 512, h = 64, tint = '#d7a526') {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d');
    x.fillStyle = '#141310'; x.fillRect(0, 0, w, h);
    x.fillStyle = tint;
    const step = h * 1.6;
    for (let i = -h; i < w + h; i += step * 2) {
      x.beginPath();
      x.moveTo(i, h); x.lineTo(i + h, 0); x.lineTo(i + h + step, 0); x.lineTo(i + step, h); x.closePath(); x.fill();
    }
    this._wearCanvas(x, w, h, 0.75, 160);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.RepeatWrapping; t.anisotropy = this.assets.maxAniso;
    return t;
  }

  _stripeTexture(color = '#c99b2c') {
    const c = document.createElement('canvas'); c.width = 64; c.height = 1024;
    const x = c.getContext('2d');
    x.clearRect(0, 0, 64, 1024);
    x.fillStyle = color; x.fillRect(17, 0, 30, 1024);
    this._wearCanvas(x, 64, 1024, 0.9, 520);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = this.assets.maxAniso;
    return t;
  }

  _decalMat(tex, opts = {}) {
    return new THREE.MeshStandardMaterial({
      map: tex, transparent: true, roughness: opts.roughness ?? 0.86, metalness: opts.metalness ?? 0.0,
      depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      opacity: opts.opacity ?? 1, color: opts.color ?? 0xffffff, envMapIntensity: opts.env ?? 0.35,
      emissive: opts.emissive ?? 0x000000, emissiveIntensity: opts.emissiveIntensity ?? 0,
      emissiveMap: opts.emissiveMap ?? null,
    });
  }

  // ============================================================
  //  BUILD
  // ============================================================
  _build() {
    this._buildMaterials();
    this._buildLights();
    this._buildRoom();
    this._buildContainers();
    this._buildProps();
    this._buildDecals();
    this._buildAtmosphere();
    this.buildNav();
    this._bakeEnvironment();
  }

  _buildMaterials() {
    this.mats = {
      floor: this._pbr('floor', { rx: 7.5, ry: 12.2, color: 0xe8e4dc, roughness: 0.9, metalness: 0, normalScale: 1.15, env: 0.7 }),
      wall: this._pbr('wall', { rx: 8, ry: 2, color: 0x7f8890, roughness: 0.96, metalness: 0, normalScale: 1.15, env: 0.3 }),
      wallSide: this._pbr('wall', { rx: 13, ry: 2, color: 0x7a848c, roughness: 0.96, metalness: 0, normalScale: 1.15, env: 0.3 }),
      wainscot: this._pbr('metal', { rx: 14, ry: 1, color: 0x3a4744, roughness: 0.82, metalness: 0.55, normalScale: 0.9, env: 0.65 }),
      roof: this._pbr('corrugated', { rx: 20, ry: 30, color: 0x343a3e, roughness: 0.86, metalness: 0.55, normalScale: 1.35, env: 0.45 }),
      shutter: this._pbr('shutter', { rx: 1.6, ry: 1.1, color: 0x9aa1a5, roughness: 0.72, metalness: 0.75, normalScale: 1.25, env: 0.9 }),
      steel: new THREE.MeshStandardMaterial({ color: 0x2a3035, roughness: 0.58, metalness: 0.85, envMapIntensity: 0.85 }),
      steelDark: new THREE.MeshStandardMaterial({ color: 0x15191c, roughness: 0.62, metalness: 0.8, envMapIntensity: 0.7 }),
      concrete: this._pbr('wall', { rx: 0.5, ry: 2.0, color: 0x77818a, roughness: 0.94, metalness: 0, normalScale: 1.3, env: 0.3 }),
      hazard: null,
      pipe: this._pbr('rusty', { rx: 1, ry: 12, color: 0x7d8790, roughness: 0.78, metalness: 0.68, normalScale: 1.1, env: 0.75 }),
      pipeRed: new THREE.MeshStandardMaterial({ color: 0x7d241c, roughness: 0.55, metalness: 0.55, envMapIntensity: 0.8 }),
      yellow: new THREE.MeshStandardMaterial({ color: 0xc29a2d, roughness: 0.65, metalness: 0.35, envMapIntensity: 0.6 }),
      rubber: new THREE.MeshStandardMaterial({ color: 0x0d0e10, roughness: 0.94, metalness: 0.0 }),
      glassNight: null,
    };
  }

  _buildLights() {
    const s = this.scene;
    this.hemi = new THREE.HemisphereLight(0x415877, 0x0c0a08, 0.42);
    s.add(this.hemi);
    this.ambient = new THREE.AmbientLight(0x283646, 0.42);
    s.add(this.ambient);

    // Moonlight / overcast sky through skylights
    const moon = new THREE.DirectionalLight(0x9db9e6, 2.1);
    moon.position.set(-9, 17, 6.5);
    moon.target.position.set(1, 0, -2.5);
    moon.castShadow = true;
    moon.shadow.mapSize.set(2048, 2048);
    moon.shadow.camera.left = -21; moon.shadow.camera.right = 21;
    moon.shadow.camera.top = 28; moon.shadow.camera.bottom = -28;
    moon.shadow.camera.near = 1; moon.shadow.camera.far = 48;
    moon.shadow.bias = -0.0006; moon.shadow.normalBias = 0.035;
    s.add(moon); s.add(moon.target);
    this.moon = moon; this.moonBase = 2.1;

    // Hanging factory lamps
    this.lampDefs = [
      { x: -6.4, z: 10.4, color: 0xffd2a0, intensity: 230, shadow: true, angle: 0.98, flicker: false },
      { x: 6.6, z: -4.6, color: 0xdbe8ff, intensity: 275, shadow: true, angle: 0.95, flicker: false },
      { x: -4.8, z: -16.2, color: 0xffc68a, intensity: 190, shadow: false, angle: 0.92, flicker: true },
      { x: 10.4, z: 16.0, color: 0xcfe0ff, intensity: 110, shadow: false, angle: 0.9, flicker: false },
    ];
    this.lampLights = [];
    for (let i = 0; i < this.lampDefs.length; i++) {
      const d = this.lampDefs[i];
      const spot = new THREE.SpotLight(d.color, d.intensity, 30, d.angle, 0.72, 1.75);
      spot.position.set(d.x, 6.28, d.z);
      spot.target.position.set(d.x, 0, d.z);
      if (d.shadow) {
        spot.castShadow = true;
        spot.shadow.mapSize.set(1024, 1024);
        spot.shadow.camera.near = 0.8; spot.shadow.camera.far = 24;
        spot.shadow.bias = -0.0009; spot.shadow.normalBias = 0.035;
      }
      s.add(spot); s.add(spot.target);
      this.lampLights.push(spot); this.spotLights.push(spot);
    }

    // Emergency beacon over the north loading bay
    this.redBeacon = new THREE.PointLight(0xff2b18, 26, 20, 2);
    this.redBeacon.position.set(0.0, 6.55, -24.2);
    s.add(this.redBeacon);

    // Cold fill from the rainy windows
    this.windowFill = new THREE.PointLight(0x4d78b8, 36, 24, 2);
    this.windowFill.position.set(-12.4, 4.4, -1.5);
    s.add(this.windowFill);
    this.backFill = new THREE.PointLight(0xffa35c, 16, 17, 2);
    this.backFill.position.set(9.5, 3.4, -19.5);
    s.add(this.backFill);
    this.shelfFill = new THREE.PointLight(0xffc27a, 14, 12, 2);
    this.shelfFill.position.set(13.6, 3.3, 4.5);
    s.add(this.shelfFill);
  }

  _addBox(w, h, d, mat, x, y, z, parent = null, ry = 0, cast = true, recv = true) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z); m.rotation.y = ry;
    m.castShadow = cast; m.receiveShadow = recv;
    (parent || this.scene).add(m);
    return m;
  }

  _buildRoom() {
    const s = this.scene;
    const { h, xMin, xMax, zMin, zMax } = ROOM;
    const W = xMax - xMin, D = zMax - zMin;

    // ---- Colliders: shell ----
    this.addCollider(xMin - 1, -1, zMin - 1, xMax + 1, 0, zMax + 1, 'concrete', 'floor', { noPlayer: true, noNav: true });
    this.addCollider(xMin - 1, h, zMin - 1, xMax + 1, h + 1, zMax + 1, 'concrete', 'ceiling', { noPlayer: true, noNav: true });
    this.addCollider(xMin - 1, 0, zMin - 1, xMin, h, zMax + 1, 'concrete', 'wall-w', { noPlayer: true, noNav: true });
    this.addCollider(xMax, 0, zMin - 1, xMax + 1, h, zMax + 1, 'concrete', 'wall-e', { noPlayer: true, noNav: true });
    this.addCollider(xMin - 1, 0, zMin - 1, xMax + 1, h, zMin, 'concrete', 'wall-n', { noPlayer: true, noNav: true });
    this.addCollider(xMin - 1, 0, zMax, xMax + 1, h, zMax + 1, 'concrete', 'wall-s', { noPlayer: true, noNav: true });

    // ---- Floor ----
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D, 1, 1), this.mats.floor);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    s.add(floor);

    // ---- Walls ----
    const wallBack = new THREE.Mesh(new THREE.PlaneGeometry(W, h), this.mats.wall);
    wallBack.position.set(0, h / 2, zMin + 0.02); wallBack.receiveShadow = true; s.add(wallBack);
    const wallFront = new THREE.Mesh(new THREE.PlaneGeometry(W, h), this.mats.wall);
    wallFront.position.set(0, h / 2, zMax - 0.02); wallFront.rotation.y = Math.PI; wallFront.receiveShadow = true; s.add(wallFront);
    const wallL = new THREE.Mesh(new THREE.PlaneGeometry(D, h), this.mats.wallSide);
    wallL.position.set(xMin + 0.02, h / 2, 0); wallL.rotation.y = Math.PI / 2; wallL.receiveShadow = true; s.add(wallL);
    const wallR = new THREE.Mesh(new THREE.PlaneGeometry(D, h), this.mats.wallSide);
    wallR.position.set(xMax - 0.02, h / 2, 0); wallR.rotation.y = -Math.PI / 2; wallR.receiveShadow = true; s.add(wallR);

    // Wainscot (dark painted steel dado) on left & right walls
    for (const side of [-1, 1]) {
      const x = side < 0 ? xMin + 0.09 : xMax - 0.09;
      const ws = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.2, D), this.mats.wainscot);
      ws.position.set(x, 0.6, 0); ws.receiveShadow = true; ws.castShadow = true; s.add(ws);
      this._addBox(0.22, 0.08, D, this.mats.steel, side < 0 ? xMin + 0.14 : xMax - 0.14, 1.23, 0, null, 0, true, true);
    }

    // Back/front wall wainscot strips beside the main bay doors
    for (const zSide of [-1, 1]) {
      const z = zSide < 0 ? zMin + 0.08 : zMax - 0.08;
      for (const xc of [-11.0, 11.0]) {
        this._addBox(9.6, 1.2, 0.16, this.mats.wainscot, xc, 0.6, z);
        this._addBox(9.6, 0.08, 0.22, this.mats.steel, xc, 1.23, z);
      }
    }

    // ---- Concrete pilasters / columns ----
    const colShared = new THREE.BoxGeometry(0.78, h, 0.72);
    const colZ = [-22.75, -16.25, -9.75, -3.25, 3.25, 9.75, 16.25, 22.75];
    for (const side of [-1, 1]) {
      for (const z of colZ) {
        const x = side < 0 ? xMin + 0.24 : xMax - 0.24;
        const col = new THREE.Mesh(colShared, this.mats.concrete);
        col.position.set(x, h / 2, z); col.castShadow = true; col.receiveShadow = true; s.add(col);
        this.addCollider(x - 0.4, 0, z - 0.37, x + 0.4, h, z + 0.37, 'concrete', 'column');
        // steel base guard
        this._addBox(0.86, 0.28, 0.8, this.mats.steelDark, side < 0 ? x + 0.02 : x - 0.02, 0.14, z);
      }
    }

    // ---- Tall factory windows on the west wall (rainy night outside) ----
    const winCenters = [-19.5, -13, -6.5, 0, 6.5, 13, 19.5];
    this.windowMats = [];
    for (let i = 0; i < winCenters.length; i++) {
      const zc = winCenters[i];
      const mat = this._makeNightWindowMaterial(i * 7.31 + 1.7, 1.0);
      this.windowMats.push(mat);
      const ww = 4.65, wh = 3.15, wy = 4.6;
      const win = new THREE.Mesh(new THREE.PlaneGeometry(ww, wh), mat);
      win.position.set(xMin + 0.055, wy, zc); win.rotation.y = Math.PI / 2; s.add(win);
      // Frame
      const fx = xMin + 0.11;
      this._addBox(0.14, 0.12, ww + 0.28, this.mats.steelDark, fx, wy + wh / 2 + 0.06, zc);
      this._addBox(0.14, 0.12, ww + 0.28, this.mats.steelDark, fx, wy - wh / 2 - 0.06, zc);
      this._addBox(0.14, wh + 0.24, 0.12, this.mats.steelDark, fx, wy, zc - ww / 2 - 0.06);
      this._addBox(0.14, wh + 0.24, 0.12, this.mats.steelDark, fx, wy, zc + ww / 2 + 0.06);
      this._addBox(0.1, 0.08, ww, this.mats.steelDark, fx, wy, zc);
      this._addBox(0.1, 0.07, ww, this.mats.steelDark, fx, wy + 0.8, zc);
      this._addBox(0.1, 0.07, ww, this.mats.steelDark, fx, wy - 0.8, zc);
      for (const dz of [-ww / 4, 0, ww / 4]) {
        this._addBox(0.1, wh, 0.075, this.mats.steelDark, fx, wy, zc + dz);
      }
      // sill
      this._addBox(0.3, 0.1, ww + 0.4, this.mats.concrete, xMin + 0.18, wy - wh / 2 - 0.12, zc);
    }

    // ---- Roller shutters (north & south bay doors) ----
    for (const side of [-1, 1]) {
      const zWall = side < 0 ? zMin + 0.04 : zMax - 0.04;
      const doorW = 8.2, doorH = 5.5;
      const shutter = new THREE.Mesh(new THREE.PlaneGeometry(doorW, doorH), this.mats.shutter);
      shutter.position.set(0, doorH / 2, zWall + (side < 0 ? 0.06 : -0.06));
      shutter.rotation.y = side < 0 ? 0 : Math.PI;
      shutter.receiveShadow = true; shutter.castShadow = true; s.add(shutter);
      // horizontal slat shadow lines
      for (let k = 1; k < 5; k++) {
        this._addBox(doorW, 0.035, 0.06, this.mats.steelDark, 0, (doorH / 5) * k, zWall + (side < 0 ? 0.1 : -0.1), null, 0, false, false);
      }
      // Door frame columns
      for (const sx of [-1, 1]) {
        this._addBox(0.55, doorH + 0.7, 0.5, this.mats.steelDark, sx * (doorW / 2 + 0.3), (doorH + 0.7) / 2, zWall + (side < 0 ? 0.2 : -0.2));
      }
      this._addBox(doorW + 1.35, 0.62, 0.62, this.mats.steelDark, 0, doorH + 0.32, zWall + (side < 0 ? 0.22 : -0.22));
      // Bottom rubber seal
      this._addBox(doorW, 0.2, 0.14, this.mats.rubber, 0, 0.1, zWall + (side < 0 ? 0.14 : -0.14));
    }

    // ---- Roof, trusses, purlins ----
    const roof = new THREE.Mesh(new THREE.PlaneGeometry(W, D), this.mats.roof);
    roof.rotation.x = Math.PI / 2; roof.position.y = h; s.add(roof);
    for (let z = -23.4; z <= 23.6; z += 5.2) {
      this._addBox(W + 0.3, 0.075, 0.3, this.mats.steelDark, 0, 7.76, z);
      this._addBox(W + 0.3, 0.085, 0.34, this.mats.steelDark, 0, 7.05, z);
      this._addBox(W + 0.3, 0.65, 0.07, this.mats.steelDark, 0, 7.4, z);
    }
    for (const x of [-12, -6, 0, 6, 12]) {
      this._addBox(0.13, 0.13, D, this.mats.steel, x, 7.9, 0);
    }

    // skylights (night glass panels set into the roof)
    this.skylightDefs = [
      { x: -5.6, z: -0.2, w: 3.8, d: 5.6, seed: 31.4 },
      { x: 6.6, z: 10.2, w: 3.6, d: 5.2, seed: 77.2 },
    ];
    for (const sk of this.skylightDefs) {
      const mat = this._makeNightWindowMaterial(sk.seed, 1.45);
      mat.uniforms.uRoof.value = 1.0;
      this.windowMats.push(mat);
      const p = new THREE.Mesh(new THREE.PlaneGeometry(sk.w, sk.d), mat);
      p.rotation.x = Math.PI / 2; p.position.set(sk.x, h - 0.035, sk.z);
      s.add(p);
      // steel curb around
      this._addBox(sk.w + 0.35, 0.16, 0.16, this.mats.steelDark, sk.x, h - 0.09, sk.z - sk.d / 2 - 0.1);
      this._addBox(sk.w + 0.35, 0.16, 0.16, this.mats.steelDark, sk.x, h - 0.09, sk.z + sk.d / 2 + 0.1);
      this._addBox(0.16, 0.16, sk.d + 0.2, this.mats.steelDark, sk.x - sk.w / 2 - 0.1, h - 0.09, sk.z);
      this._addBox(0.16, 0.16, sk.d + 0.2, this.mats.steelDark, sk.x + sk.w / 2 + 0.1, h - 0.09, sk.z);
    }

    // ---- Hanging industrial lamps ----
    for (let i = 0; i < this.lampDefs.length; i++) {
      const d = this.lampDefs[i];
      const topY = 7.72;
      const lamp = this.assets.prop('hanging_industrial_lamp');
      if (lamp) {
        lamp.position.set(d.x, topY, d.z);
        lamp.scale.setScalar(1.05);
        s.add(lamp);
      }
      // cable to ceiling
      this._addBox(0.035, 0.55, 0.035, this.mats.rubber, d.x, topY + 0.25, d.z, null, 0, false, false);
      const bulbY = topY - 1.34 * 1.05;
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 10), new THREE.MeshBasicMaterial({ color: d.color, toneMapped: false }));
      bulb.position.set(d.x, bulbY - 0.02, d.z); s.add(bulb);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, color: d.color, blending: THREE.AdditiveBlending, transparent: true, opacity: 0.85, depthWrite: false }));
      glow.position.set(d.x, bulbY - 0.04, d.z); glow.scale.setScalar(2.4); s.add(glow);
      d.glow = glow; d.bulb = bulb; d.bulbY = bulbY;

      // fake volumetric light cone
      const coneH = bulbY - 0.15;
      const coneGeo = new THREE.ConeGeometry(4.7, coneH, 40, 1, true);
      const coneMat = this._makeConeMaterial(d.color, i * 5.13 + 2.2);
      if (i === 0) this._coneTemplateMat = coneMat;
      const cone = new THREE.Mesh(coneGeo, coneMat);
      cone.position.set(d.x, coneH / 2 + 0.1, d.z);
      cone.renderOrder = 4;
      s.add(cone);
    }

    // ---- Pipes along the east wall ----
    const pipeGeoLong = new THREE.CylinderGeometry(0.11, 0.11, D - 2, 12);
    const pipe1 = new THREE.Mesh(pipeGeoLong, this.mats.pipe);
    pipe1.rotation.x = Math.PI / 2; pipe1.position.set(15.52, 6.15, 0); pipe1.castShadow = true; s.add(pipe1);
    const pipe2 = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, D - 2, 10), this.mats.pipeRed);
    pipe2.rotation.x = Math.PI / 2; pipe2.position.set(15.68, 5.72, 0); pipe2.castShadow = true; s.add(pipe2);
    const pipe3 = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, D - 2, 10), this.mats.pipe);
    pipe3.rotation.x = Math.PI / 2; pipe3.position.set(15.6, 3.72, 0); pipe3.castShadow = true; s.add(pipe3);
    for (const z of [-21, -14.5, -8, -1.5, 5, 11.5, 18, 23]) {
      this._addBox(0.5, 0.12, 0.16, this.mats.steelDark, 15.7, 6.15, z);
      const bracket = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.03, 6, 14, Math.PI), this.mats.steelDark);
      bracket.rotation.y = Math.PI / 2; bracket.rotation.z = Math.PI; bracket.position.set(15.52, 6.18, z); s.add(bracket);
    }
    // vertical downpipes on the east wall
    for (const z of [-19.0, -7.2, 11.2, 20.5]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, h - 0.2, 10), this.mats.pipe);
      p.position.set(15.62, (h - 0.2) / 2, z); p.castShadow = true; s.add(p);
      this._addBox(0.2, 0.12, 0.26, this.mats.steelDark, 15.66, 2.2, z);
      this._addBox(0.2, 0.12, 0.26, this.mats.steelDark, 15.66, 5.0, z);
    }

    // ---- Steel personnel door on the east wall ----
    const doorZ = 13.2;
    this._addBox(0.12, 2.45, 1.55, this.mats.steelDark, 15.88, 1.225, doorZ);
    this._addBox(0.06, 2.28, 1.36, this._pbr('metal', { rx: 1, ry: 2, color: 0x586267, roughness: 0.72, metalness: 0.7, env: 0.8 }), 15.82, 1.14, doorZ);
    this._addBox(0.1, 0.16, 0.05, this.mats.steel, 15.76, 1.15, doorZ + 0.48);
    this._addBox(0.05, 0.22, 0.38, this.mats.steel, 15.78, 2.1, doorZ);

    // ---- Hanging cables / hoses ----
    this._addCable([[15.7, 4.9, -5.6], [14.9, 3.2, -5.2], [13.6, 0.6, -4.3], [12.4, 0.035, -4.8], [10.9, 0.03, -4.4]], 0.032, this.mats.rubber);
    this._addCable([[15.7, 4.9, 2.2], [14.6, 3.4, 2.8], [14.0, 0.05, 4.0], [12.7, 0.035, 4.9], [11.6, 0.03, 5.8]], 0.03, this.mats.rubber);
    this._addCable([[-15.6, 5.8, 8.2], [-14.6, 4.2, 8.4], [-13.9, 1.2, 9.8], [-12.5, 0.035, 10.4]], 0.028, this.mats.rubber);

    // Decorated north/south walls
    this._addDoorSigns();
  }

  _addCable(points, radius, mat) {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
    const geo = new THREE.TubeGeometry(curve, 40, radius, 6, false);
    const m = new THREE.Mesh(geo, mat); m.castShadow = true; this.scene.add(m);
  }

  _makeNightWindowMaterial(seed = 0, brightness = 1.0) {
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 }, uFlash: { value: 0 }, uSeed: { value: seed },
        uBright: { value: brightness }, uRoof: { value: 0.0 },
      },
      vertexShader: /* glsl */`
        varying vec2 vUv;
        void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
      `,
      fragmentShader: /* glsl */`
        precision highp float;
        uniform float uTime, uFlash, uSeed, uBright, uRoof;
        varying vec2 vUv;
        float hash(float n){ return fract(sin(n * 127.1 + 311.7) * 43758.5453123); }
        float hash2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
        float rain(vec2 uv, float t, float seed){
          float cols = mix(22.0, 15.0, uRoof);
          float x = uv.x * cols + uv.y * 1.6;
          float id = floor(x);
          float rnd = hash(id * 1.37 + seed);
          float speed = 0.55 + rnd * 1.1;
          float y = fract(uv.y * 0.55 + t * speed + rnd * 9.7);
          float len = 0.045 + rnd * 0.055;
          float streak = smoothstep(0.0, 0.012, y) * (1.0 - smoothstep(len, len + 0.02, y));
          float fx = fract(x);
          float line = smoothstep(0.085, 0.0, abs(fx - (0.3 + rnd * 0.4)));
          float active = step(0.42, hash(id * 3.17 + seed * 2.1));
          return streak * line * active;
        }
        float blob(vec2 p, vec2 c, float r){ return smoothstep(r, 0.0, length((p - c) * vec2(1.0, 1.45))); }
        void main(){
          vec2 uv = vUv;
          if (uRoof > 0.5) uv = vec2(uv.x * 1.6 + uSeed, uv.y) * vec2(0.5, 0.9);
          vec3 col = mix(vec3(0.012, 0.022, 0.040), vec3(0.035, 0.065, 0.105), uv.y);
          col += vec3(0.02, 0.04, 0.07) * pow(max(0.0, 1.0 - uv.y), 2.0);
          // Distant harbour / sodium lights (seen through dirty glass)
          float l1 = blob(uv, vec2(0.17, 0.48), 0.075);
          float l2 = blob(uv, vec2(0.31, 0.41), 0.045);
          float l3 = blob(uv, vec2(0.79, 0.53), 0.085);
          float l4 = blob(uv, vec2(0.62, 0.36), 0.05);
          float l5 = blob(uv, vec2(0.9, 0.44), 0.04);
          float l6 = blob(uv, vec2(0.48, 0.60), 0.03);
          col += vec3(1.0, 0.46, 0.14) * (l1 * 0.55 + l2 * 0.4 + l4 * 0.45 + l6 * 0.25);
          col += vec3(0.95, 0.86, 0.66) * (l3 * 0.55 + l5 * 0.38);
          // crane silhouettes
          float crane = smoothstep(0.012, 0.0, abs(uv.x - 0.47 - uv.y * 0.24)) * step(0.30, uv.y);
          crane += smoothstep(0.018, 0.0, abs(uv.y - (0.63 - (uv.x - 0.47) * 0.34))) * step(0.47, uv.x) * step(uv.x, 0.95);
          col *= 1.0 - clamp(crane, 0.0, 0.75) * 0.8;
          // Rain streaks, three layers
          float r = rain(uv, uTime, uSeed) + rain(uv * vec2(1.13, 1.0) + 0.37, uTime * 1.35, uSeed + 5.0) * 0.75
                  + rain(uv * vec2(0.87, 1.0) + 0.71, uTime * 0.8, uSeed + 11.0) * 0.5;
          col += vec3(0.42, 0.55, 0.74) * r * 0.24;
          // water running down glass
          float run = sin(uv.x * 44.0 + uSeed) * sin(uv.x * 17.0 - uSeed * 2.0) * 0.5 + 0.5;
          float flow = smoothstep(0.86, 1.0, sin(uv.y * 11.0 + uTime * 0.4 + run * 4.0) * 0.5 + 0.5);
          col += vec3(0.16, 0.22, 0.32) * flow * run * 0.08;
          // dirty / frosted border
          float edge = smoothstep(0.0, 0.085, uv.x) * smoothstep(0.0, 0.085, 1.0 - uv.x) * smoothstep(0.0, 0.06, uv.y) * smoothstep(0.0, 0.06, 1.0 - uv.y);
          col *= mix(0.3, 1.0, edge);
          col *= uBright;
          // Lightning
          col += vec3(0.75, 0.86, 1.0) * uFlash * (0.42 + 0.58 * edge);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
      toneMapped: true,
    });
    this.timeUniforms.push(mat.uniforms.uTime);
    this.flashUniforms = this.flashUniforms || [];
    this.flashUniforms.push(mat.uniforms.uFlash);
    return mat;
  }

  _makeConeMaterial(color, seed) {
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: {
        uColor: { value: new THREE.Color(color) }, uIntensity: { value: 0.085 }, uTime: { value: 0 },
        uSeed: { value: seed }, uMul: { value: 1.0 },
      },
      vertexShader: /* glsl */`
        varying vec2 vUv; varying vec3 vNormalV; varying vec3 vViewV;
        void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vNormalV = normalize(normalMatrix * normal); vViewV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }
      `,
      fragmentShader: /* glsl */`
        uniform vec3 uColor; uniform float uIntensity, uTime, uSeed, uMul; varying vec2 vUv; varying vec3 vNormalV; varying vec3 vViewV;
        void main(){
          float vert = pow(clamp(vUv.y, 0.0, 1.0), 1.35);
          float n = 0.72 + 0.28 * sin(vUv.x * 37.7 + uTime * 0.24 + uSeed) * sin(vUv.x * 18.85 - uTime * 0.17 + uSeed * 2.0);
          float facing = 0.35 + 0.65 * abs(dot(normalize(vNormalV), normalize(vViewV)));
          float a = uIntensity * uMul * vert * n * facing;
          gl_FragColor = vec4(uColor, a);
        }
      `,
    });
    mat.userData.timeUniform = mat.uniforms.uTime;
    this.timeUniforms.push(mat.uniforms.uTime);
    return mat;
  }

  _makeShaftMaterial() {
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uColor: { value: new THREE.Color(0x89a9e6) }, uIntensity: { value: 0.065 }, uTime: { value: 0 }, uFlash: { value: 0 } },
      vertexShader: /* glsl */`
        varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
      `,
      fragmentShader: /* glsl */`
        uniform vec3 uColor; uniform float uIntensity, uTime, uFlash; varying vec2 vUv;
        void main(){
          float edge = smoothstep(0.0, 0.3, vUv.x) * smoothstep(1.0, 0.7, vUv.x);
          float fade = pow(1.0 - clamp(vUv.y, 0.0, 1.0), 1.15);
          float n = 0.72 + 0.28 * sin(vUv.x * 13.0 + vUv.y * 21.0 + uTime * 0.14) * sin(vUv.x * 7.0 - vUv.y * 33.0 + uTime * 0.09);
          float a = uIntensity * edge * fade * n * (1.0 + uFlash * 2.2);
          gl_FragColor = vec4(uColor, a);
        }
      `,
    });
    this.timeUniforms.push(mat.uniforms.uTime);
    this.flashUniforms = this.flashUniforms || [];
    this.flashUniforms.push(mat.uniforms.uFlash);
    return mat;
  }

  _buildContainers() {
    const defs = [
      { x: -11.55, z: -4.6, rot: Math.PI / 2, color: 0x315f86, label: 'KESTREL' },
      { x: 8.8, z: -11.45, rot: 0, color: 0x983f2f, label: 'NORTHLINE' },
      { x: 11.45, z: 6.0, rot: Math.PI / 2, color: 0x476b46, label: 'KESTREL' },
      { x: -8.0, z: -19.55, rot: 0, color: 0x5f6a73, label: 'HANSA' },
    ];
    for (const d of defs) this._addContainer(d);
  }

  _addContainer({ x, z, rot = 0, color = 0x315f86, label = 'KESTREL' }) {
    const L = 6.06, H = 2.59, Wd = 2.44;
    const g = new THREE.Group();
    g.position.set(x, 0, z); g.rotation.y = rot; this.scene.add(g);
    const sideMat = this._containerMat(color, 3.0, 1.0);
    const endMat = this._containerMat(color, 1.35, 1.0);
    const topMat = this._containerMat(color, 3.0, 1.3, 0.82);
    const body = new THREE.Mesh(new THREE.BoxGeometry(L, H, Wd), [endMat, endMat, topMat, topMat, sideMat, sideMat]);
    body.position.y = H / 2 + 0.02; body.castShadow = true; body.receiveShadow = true; g.add(body);
    // frame rails
    const frameMat = this._containerMat(color, 1, 1, 0.75);
    frameMat.color.setHex(0x5d6468);
    for (const sy of [0.06, H - 0.06]) {
      for (const sz of [-Wd / 2, Wd / 2]) this._addBox(L + 0.06, 0.14, 0.12, frameMat, 0, sy, sz, g);
      for (const sx of [-L / 2, L / 2]) this._addBox(0.12, 0.14, Wd + 0.06, frameMat, sx, sy, 0, g);
    }
    for (const sx of [-L / 2, L / 2]) for (const sz of [-Wd / 2, Wd / 2]) {
      this._addBox(0.16, H, 0.16, frameMat, sx, H / 2, sz, g);
      for (const sy of [0.07, H - 0.07]) this._addBox(0.24, 0.2, 0.2, this.mats.steelDark, sx * 1.005, sy, sz * 1.005, g);
    }
    // door locking bars on +x end
    const rodMat = new THREE.MeshStandardMaterial({ color: 0x8b9196, roughness: 0.42, metalness: 0.9, envMapIntensity: 1.0 });
    for (const dz of [-0.82, -0.3, 0.3, 0.82]) {
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, H - 0.34, 8), rodMat);
      rod.position.set(L / 2 + 0.045, H / 2, dz); rod.castShadow = true; g.add(rod);
      for (const sy of [0.55, H - 0.55]) this._addBox(0.07, 0.09, 0.12, this.mats.steelDark, L / 2 + 0.04, sy, dz, g);
      // handle
      this._addBox(0.07, 0.045, 0.22, this.mats.steelDark, L / 2 + 0.085, H * 0.46, dz + 0.09, g);
    }
    // door seam + hinges
    this._addBox(0.02, H - 0.2, 0.025, this.mats.steelDark, L / 2 + 0.015, H / 2, 0, g, 0, false, false);
    for (const sz of [-Wd / 2 + 0.1, -0.04, 0.04, Wd / 2 - 0.1]) {
      for (const sy of [0.6, 1.3, 2.0]) this._addBox(0.05, 0.16, 0.09, this.mats.steelDark, L / 2 + 0.02, sy, sz, g);
    }
    // corner vents / placard
    this._addBox(0.03, 0.28, 0.5, new THREE.MeshStandardMaterial({ color: 0xd0c9b8, roughness: 0.85 }), L / 2 + 0.022, 1.55, -0.55, g, 0, false, false);
    // Brand lettering on both long sides
    for (const side of [-1, 1]) {
      const tex = this._textTexture([{ text: label, size: 120, color: '#d7d4c9', spacing: 10 }], { w: 1024, h: 192, wear: 0.72 });
      const mat = this._decalMat(tex, { roughness: 0.8, opacity: 0.82 });
      const p = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 0.52), mat);
      p.position.set(0.3, 1.78, side * (Wd / 2 + 0.012));
      p.rotation.y = side > 0 ? 0 : Math.PI;
      g.add(p);
    }
    this.scene.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(body);
    // use full body AABB (ignore lock rods) for stable collision
    this.addCollider(box.min.x, box.min.y, box.min.z, box.max.x, box.max.y, box.max.z, 'container', 'container');
  }

  _buildProps() {
    // ---------- Shipping crates & cover ----------
    // Cluster A — centre-left
    this._stack('old_military_crate', -4.25, -7.7, 0, 3, 'wood');
    this._place('wooden_military_crate', -2.35, -8.15, 0, { mat: 'wood' });
    this._place('wooden_military_crate', -2.5, -7.2, Math.PI / 2, { mat: 'wood' });
    this._stack('wooden_crate_02', -5.75, -6.75, 0, 2, 'wood', 1.08);
    this._place('wooden_crate_01', -5.8, -7.9, 0.2, { mat: 'wood', y: 0 });
    this._place('wooden_crate_01', -6.5, -6.6, -0.15, { mat: 'wood', y: 0 });
    this._place('cardboard_box_01', -4.25, -7.7, 0.3, { y: 0.93, collide: false });
    this._place('cardboard_box_01', -4.6, -7.55, -0.4, { y: 0.93, collide: false });

    // Cluster B — centre-right (near player's approach)
    this._stack('wooden_crate_02', 3.55, 1.25, 0, 2, 'wood');
    this._place('old_military_crate', 2.25, 0.55, 0.08, { mat: 'wood' });
    this._place('old_military_crate', 2.3, 0.55, -0.04, { mat: 'wood', y: 0.3 });
    this._place('wooden_crate_01', 3.75, 0.3, 0.1, { collide: false });
    this._place('plastic_crate_03', 3.0, 0.2, 0.4, { collide: false });

    // Cluster C — mid-right staging area
    this._place('wooden_military_crate', 4.3, 5.7, 0.05, { mat: 'wood' });
    this._place('wooden_crate_01', 4.25, 5.68, -0.1, { y: 0.46, collide: false });
    this._place('hand_truck', 5.7, 5.4, -0.65, { mat: 'metal' });
    this._place('cardboard_box_01', 5.65, 5.35, 0.2, { y: 0.02, collide: false });

    // Cluster D — far right, near the red container
    this._place('wooden_military_crate', 4.1, -13.8, 0.0, { mat: 'wood' });
    this._place('wooden_military_crate', 4.1, -13.8, 0.06, { mat: 'wood', y: 0.46 });
    this._place('old_military_crate', 5.55, -14.3, 0.1, { mat: 'wood' });
    this._place('hand_truck', 3.1, -14.6, 1.15, { mat: 'metal' });

    // Cluster E — far centre
    this._place('old_military_crate', 1.3, -18.9, 0.02, { mat: 'wood' });
    this._place('old_military_crate', 1.2, -18.85, -0.05, { mat: 'wood', y: 0.3 });
    this._place('old_military_crate', 1.35, -18.9, 0.12, { mat: 'wood', y: 0.6 });
    this._place('wooden_crate_02', -1.1, -20.1, 0.2, { mat: 'wood' });

    // Cluster F — left mid
    this._place('wooden_military_crate', -8.4, -13.4, 0.06, { mat: 'wood' });
    this._place('wooden_military_crate', -8.45, -13.4, -0.03, { mat: 'wood', y: 0.46 });
    this._place('concrete_road_barrier_02', -6.7, -12.55, 0, { mat: 'concrete' });

    // ---------- Concrete barriers (cover lines) ----------
    const barriers = [
      [-1.55, 11.5, 0], [1.35, 12.25, 0], [3.9, 13.8, Math.PI / 2],
      [-6.2, 16.6, Math.PI / 2], [7.3, 18.2, 0],
      [-2.2, 3.2, 0.06], [1.0, -1.8, Math.PI / 2],
      [1.6, -9.7, 0], [9.3, -3.4, Math.PI / 2], [-8.3, -17.2, 0.25],
      [-11.8, 8.6, Math.PI / 2], [6.4, 22.2, 0],
    ];
    for (const [bx, bz, br] of barriers) this._place('concrete_road_barrier_02', bx, bz, br, { mat: 'concrete' });

    // ---------- Barrels ----------
    const barrels = [
      [-6.9, -9.25], [-6.2, -9.95], [-7.15, -10.15], [-1.05, -3.9],
      [4.85, 2.25], [5.45, 2.0], [12.55, -13.5], [13.1, -12.9],
      [-2.6, -15.9], [13.95, 9.8], [14.45, 9.55], [-13.4, -10.6],
    ];
    for (const [bx, bz] of barrels) this._place('Barrel_01', bx, bz, rand(TAU), { mat: 'metal' });

    // ---------- Shelving along east wall ----------
    const shelfZ = [-8.2, -7.56, -6.92, -6.28, -5.64, 0.9, 1.54, 2.18, 2.82, 3.46];
    for (const sz of shelfZ) {
      this._place('steel_frame_shelves_02', 15.52, sz, -Math.PI / 2, { mat: 'metal' });
    }
    // goods stored on top of the racks
    const shelfGoods = [
      ['cardboard_box_01', 15.52, -8.15, 2.14, 0.25], ['cardboard_box_01', 15.5, -7.9, 2.48, -0.3],
      ['plastic_crate_03', 15.52, -6.3, 2.14, 0.1], ['cardboard_box_01', 15.52, -5.8, 2.14, -0.2],
      ['cardboard_box_01', 15.52, 1.55, 2.14, 0.15], ['plastic_crate_03', 15.5, 1.5, 2.41, 0.4],
      ['cardboard_box_01', 15.52, 3.2, 2.14, -0.15], ['cardboard_box_01', 15.52, 2.9, 2.48, 0.35],
      ['cardboard_box_01', 15.3, -6.9, 0.02, 0.5], ['plastic_crate_03', 15.3, 2.55, 0.02, 0.2],
    ];
    for (const [id, sx, sz, sy, ry] of shelfGoods) this._place(id, sx, sz, ry, { y: sy, collide: false });

    // ---------- Larger set-dressing props ----------
    this._place('industrial_storage_cart', 13.0, -2.0, 0.35, { mat: 'metal' });
    this._place('portable_generator', -13.9, 13.8, 0.55, { mat: 'metal' });
    this._place('metal_jerrycan_green', -13.1, 14.7, 0.5, { collide: false });
    this._place('metal_jerrycan_green', -12.8, 14.35, 1.2, { collide: false });
    this._place('propane_tank', 14.4, 11.2, 0.4, { collide: false });
    this._place('old_tyre', 14.55, 16.4, 1.1, { collide: false });
    this._place('old_tyre', 14.72, 16.55, 1.55, { collide: false });
    this._place('ammo_box', 2.55, 19.8, 0.4, { collide: false });
    this._place('ammo_box', -2.4, 20.3, -0.2, { collide: false });
    this._place('ammo_box', -3.0, 2.0, 0.6, { collide: false });
    this._place('portable_searchlight', 13.0, -2.0, 0.5, { collide: false, y: 1.39 });
    this._place('utility_box_01', 15.66, -9.9, -Math.PI / 2, { collide: false, y: 1.4 });
    this._place('utility_box_01', 15.66, 9.0, -Math.PI / 2, { collide: false, y: 1.3 });
    this._place('security_camera_01', 15.5, -17.8, Math.PI * 0.75, { collide: false, y: 6.3 });
    this._place('security_camera_01', -15.5, 19.0, -Math.PI * 0.25, { collide: false, y: 6.3 });
    this._place('caged_hanging_light', 15.7, -15.0, -Math.PI / 2, { collide: false, y: 4.1 });

    // scattered clutter near the south bay
    this._place('cardboard_box_01', 9.0, 21.2, 0.2, { collide: false });
    this._place('cardboard_box_01', 9.1, 21.25, -0.3, { y: 0.34, collide: false });
    this._place('pallet_stack_dummy', 0, 0, 0, { dummy: true });
    this._place('wooden_crate_01', 8.8, 20.4, 0.3, { collide: false });
    this._place('wooden_crate_01', 9.9, 20.9, -0.4, { collide: false });
    this._place('cardboard_box_01', -9.0, 22.5, 0.1, { collide: false });
    this._place('plastic_crate_03', -8.5, 22.9, 0.7, { collide: false });
    this._place('wooden_crate_02', -9.4, 21.6, Math.PI / 2, { collide: false });
  }

  _place(id, x, z, ry = 0, opts = {}) {
    if (opts.dummy) return null;
    const src = this.assets.models[id];
    if (!src) { console.warn('Missing model', id); return null; }
    const g = this.assets.prop(id);
    const scale = opts.scale ?? 1;
    g.scale.setScalar(scale);
    g.position.set(x, opts.y ?? 0, z);
    g.rotation.y = ry;
    if (opts.rx) g.rotation.x = opts.rx;
    this.scene.add(g);
    g.updateMatrixWorld(true);
    const collide = opts.collide !== false;
    if (collide) {
      const box = new THREE.Box3().setFromObject(g);
      // Slightly shrink to avoid unfairly fat colliders
      const pad = 0.02;
      const c = this.addCollider(box.min.x + pad, box.min.y, box.min.z + pad, box.max.x - pad, box.max.y, box.max.z - pad,
        opts.mat || 'metal', id, { noNav: opts.noNav });
      g.userData.collider = c;
    }
    return g;
  }

  _stack(id, x, z, ry, count, mat, scale = 1) {
    const h = this.assets.models[id].userData.size.y * scale;
    for (let i = 0; i < count; i++) {
      this._place(id, x, z, ry + (i ? (i % 2 ? 0.04 : -0.035) : 0), { y: i * h, mat, scale, collide: i === count - 1 });
    }
    // One combined collider for the whole stack
    const size = this.assets.models[id].userData.size;
    const sx = size.x * scale * 0.5, sz = size.z * scale * 0.5;
    const swap = Math.abs(Math.abs(ry % Math.PI) - Math.PI / 2) < 0.4;
    const hx = swap ? sz : sx, hz = swap ? sx : sz;
    this.addCollider(x - hx, 0, z - hz, x + hx, h * count, z + hz, mat, id + '_stack');
  }

  _addDoorSigns() {
    // North bay stencil
    const northSign = this._textTexture([
      { text: 'KESTREL LOGISTICS', size: 92, color: '#c8c3b6', y: 0.34, spacing: 14 },
      { text: '装卸区 03  ·  LOADING BAY 03', size: 52, color: '#d2a12f', y: 0.72, weight: 600, spacing: 5, font: FONT_DISPLAY },
    ], { w: 1400, h: 300, wear: 0.55 });
    this._wallDecal(northSign, 11.4, 2.1, 0, 6.82, ROOM.zMin + 0.075, 0);
    // South bay stencil
    const southSign = this._textTexture([
      { text: 'KESTREL LOGISTICS', size: 92, color: '#c8c3b6', y: 0.34, spacing: 14 },
      { text: '南侧月台  ·  SOUTH DOCK', size: 52, color: '#d2a12f', y: 0.72, weight: 600, spacing: 5 },
    ], { w: 1400, h: 300, wear: 0.55 });
    this._wallDecal(southSign, 11.4, 2.1, 0, 6.82, ROOM.zMax - 0.075, Math.PI);
    // Warning signs beside doors
    const warnTex = this._textTexture([
      { text: '⚠  限制区域', size: 64, color: '#d9a428', y: 0.3, weight: 700 },
      { text: 'RESTRICTED AREA', size: 46, color: '#d8d4c8', y: 0.68, weight: 600, spacing: 3 },
    ], { w: 512, h: 256, wear: 0.5 });
    this._wallDecal(warnTex, 1.6, 0.8, -9.6, 2.45, ROOM.zMin + 0.075, 0);
    this._wallDecal(warnTex, 1.6, 0.8, 9.6, 2.45, ROOM.zMin + 0.075, 0);

    // East wall signs — exit sign (emissive) over personnel door
    const exitTex = this._textTexture([
      { text: '安全出口  EXIT', size: 58, color: '#9dffc0', weight: 700, spacing: 5 },
    ], { w: 512, h: 160, bg: '#07180d', wear: 0.15 });
    const exitMat = this._decalMat(exitTex, { emissive: 0x2f8f56, emissiveIntensity: 1.6, emissiveMap: exitTex, opacity: 1, env: 0 });
    this._wallDecal(exitMat, 1.35, 0.42, ROOM.xMax - 0.22, 2.62, 13.2, -Math.PI / 2, true);
    const exitLight = new THREE.PointLight(0x46c07d, 6, 6, 2);
    exitLight.position.set(15.4, 2.6, 13.2); this.scene.add(exitLight);

    // East wall large painted bay numbers
    const eastTex = this._textTexture([
      { text: '03', size: 190, color: '#b9b6aa', weight: 700, spacing: 0 },
    ], { w: 512, h: 256, wear: 0.8 });
    this._wallDecal(eastTex, 2.8, 1.4, ROOM.xMax - 0.09, 5.1, 18.8, -Math.PI / 2);
    const eastTex2 = this._textTexture([
      { text: 'KESTREL', size: 96, color: '#9c9a90', weight: 700, spacing: 12 },
      { text: 'FREIGHT · 保税仓储', size: 38, color: '#c59a33', weight: 600, spacing: 4 },
    ], { w: 768, h: 256, wear: 0.7 });
    this._wallDecal(eastTex2, 3.6, 1.2, ROOM.xMax - 0.09, 4.6, 19.0 - 23.5, -Math.PI / 2);

    // High voltage sign on utility box zone
    const hvTex = this._textTexture([
      { text: '⚡ 高压危险', size: 60, color: '#dba82b', y: 0.32, weight: 700 },
      { text: 'HIGH VOLTAGE', size: 44, color: '#d6d2c7', y: 0.68, weight: 600, spacing: 3 },
    ], { w: 512, h: 256, wear: 0.45 });
    this._wallDecal(hvTex, 1.25, 0.62, ROOM.xMax - 0.1, 3.7, -9.9, -Math.PI / 2);

    // West wall — small safety plaques between windows
    const westTex = this._textTexture([
      { text: '必须佩戴安全帽', size: 44, color: '#d4a42e', y: 0.32, weight: 700 },
      { text: 'HARD HAT AREA', size: 36, color: '#c9c6bc', y: 0.68, weight: 600, spacing: 2 },
    ], { w: 512, h: 192, wear: 0.55 });
    for (const z of [-9.75, 9.75]) this._wallDecal(westTex, 1.3, 0.5, ROOM.xMin + 0.08, 2.3, z, Math.PI / 2);
  }

  _wallDecal(texOrMat, w, h, x, y, z, rotY, isMat = false) {
    const mat = isMat ? texOrMat : this._decalMat(texOrMat);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    m.position.set(x, y, z); m.rotation.y = rotY;
    this.scene.add(m);
    return m;
  }

  _buildDecals() {
    // Painted safety lines on the floor
    const stripeTex = this._stripeTexture('#c99b2c');
    const stripeMat = this._decalMat(stripeTex, { opacity: 0.72, roughness: 0.8 });
    const addLine = (x1, z1, x2, z2, width = 0.13) => {
      const dx = x2 - x1, dz = z2 - z1;
      const len = Math.hypot(dx, dz);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(width, len), stripeMat);
      m.rotation.x = -Math.PI / 2; m.rotation.z = -Math.atan2(dx, dz);
      m.position.set((x1 + x2) / 2, 0.012, (z1 + z2) / 2);
      m.renderOrder = 1; this.scene.add(m);
    };
    addLine(-4.2, 24.5, -4.2, -21.0);
    addLine(4.2, 24.5, 4.2, -21.0);
    addLine(-10.2, 9.0, -4.2, 9.0);
    addLine(4.2, 17.8, 10.2, 17.8);
    addLine(-4.2, 24.5, 4.2, 24.5);
    // dashed centre line
    for (let z = 22; z > -20; z -= 3.2) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 1.6), stripeMat);
      m.rotation.x = -Math.PI / 2; m.position.set(0, 0.012, z); this.scene.add(m);
    }
    // Hazard bands at the bay doors and around columns
    const hzTex = this._hazardTexture(512, 64);
    const hzMat = this._decalMat(hzTex, { opacity: 0.86, roughness: 0.8 });
    const addFloorStrip = (w, d, x, z, rot = 0) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), hzMat);
      m.rotation.x = -Math.PI / 2; m.rotation.z = rot; m.position.set(x, 0.013, z); m.renderOrder = 1; this.scene.add(m);
    };
    addFloorStrip(8.4, 0.34, 0, ROOM.zMin + 0.9);
    addFloorStrip(8.4, 0.34, 0, ROOM.zMax - 0.9);
    addFloorStrip(1.4, 0.28, -9.8, 16.5, 0.2);
    addFloorStrip(1.2, 0.26, 7.9, -6.2, -0.3);

    // Painted floor bay number
    const numTex = this._textTexture([{ text: '03', size: 205, color: '#c9a12f', weight: 700, spacing: 6 }], { w: 512, h: 256, wear: 0.82 });
    const num = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 1.4), this._decalMat(numTex, { opacity: 0.65 }));
    num.rotation.x = -Math.PI / 2; num.position.set(0, 0.014, -21.8); num.renderOrder = 1; this.scene.add(num);

    // Puddles — wet floor patches with clearcoat / env reflections
    const puddleMat = new THREE.MeshPhysicalMaterial({
      color: 0x05090e, roughness: 0.05, metalness: 0.0, clearcoat: 1.0, clearcoatRoughness: 0.03,
      transparent: true, opacity: 0.64, envMapIntensity: 2.2, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    });
    const puddleDefs = [
      [2.2, 11.6, 2.0, 0.85, 0], [-4.4, 2.6, 1.5, 1.0, 1], [7.4, -8.2, 2.3, 1.1, 2],
      [-9.6, 16.2, 1.5, 2.0, 3], [0.8, -15.2, 1.9, 0.95, 4], [10.8, 3.2, 1.15, 0.7, 5],
      [-1.8, 19.0, 1.1, 0.6, 6], [13.0, 18.4, 1.0, 0.75, 7], [-12.4, -14.2, 1.3, 0.9, 8],
    ];
    const pGeo = this._makePuddleGeometry(20);
    for (const [px, pz, rx, rz, seed] of puddleDefs) {
      const m = new THREE.Mesh(pGeo, puddleMat);
      m.scale.set(rx, rz, 1);
      m.rotation.x = -Math.PI / 2; m.rotation.z = seed * 1.31;
      m.position.set(px, 0.016, pz);
      m.renderOrder = 0;
      this.scene.add(m);
    }
    // small wet streaks near puddles (subtle sheen)
    for (const [px, pz, s, rot] of [[3.7, 10.2, 0.5, 0.2], [-6.4, 1.2, 0.6, -0.4], [8.7, -6.3, 0.7, 0.1], [-8.6, 17.9, 0.55, 0.3]]) {
      const m = new THREE.Mesh(pGeo, puddleMat);
      m.scale.set(s * 1.6, s * 0.5, 1);
      m.rotation.x = -Math.PI / 2; m.rotation.z = rot;
      m.position.set(px, 0.017, pz); m.renderOrder = 0; this.scene.add(m);
    }

    // Drain grates
    for (const [gx, gz] of [[-4.9, 4.4], [5.0, -6.0], [-8.9, -19.2], [8.6, 15.1]]) {
      const grate = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.025, 0.52), this.mats.steelDark);
      grate.position.set(gx, 0.012, gz); grate.receiveShadow = true; this.scene.add(grate);
      for (let k = 0; k < 6; k++) {
        this._addBox(0.045, 0.012, 0.46, new THREE.MeshStandardMaterial({ color: 0x050607, roughness: 0.9 }), gx - 0.2 + k * 0.08, 0.03, gz, null, 0, false, false);
      }
    }
  }

  _makePuddleGeometry(points = 18) {
    const shape = new THREE.Shape();
    const phases = [rand(TAU), rand(TAU), rand(TAU)];
    for (let i = 0; i < points; i++) {
      const a = (i / points) * TAU;
      const r = 1.0 - 0.10 + 0.10 * Math.sin(a * 2 + phases[0]) + 0.08 * Math.sin(a * 3 + phases[1]) + 0.06 * Math.sin(a * 5 + phases[2]) + rand(-0.045, 0.045);
      const x = Math.cos(a) * r, y = Math.sin(a) * r;
      if (i === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
    }
    shape.closePath();
    const geo = new THREE.ShapeGeometry(shape, 1);
    return geo;
  }

  _buildAtmosphere() {
    // ---- Dust motes ----
    const count = 750;
    const pos = new Float32Array(count * 3);
    const seeds = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = rand(ROOM.xMin + 1, ROOM.xMax - 1);
      pos[i * 3 + 1] = rand(0.25, 7.3);
      pos[i * 3 + 2] = rand(ROOM.zMin + 1, ROOM.zMax - 1);
      seeds[i] = rand(TAU);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
    this.dustUniforms = { uTime: { value: 0 }, uPixelRatio: { value: Math.min(2, this.renderer.getPixelRatio()) } };
    const dustMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { ...this.dustUniforms, uTex: { value: this.glowTex }, uFlash: { value: 0 } },
      vertexShader: /* glsl */`
        attribute float aSeed; uniform float uTime, uPixelRatio; varying float vAlpha;
        void main(){
          vec3 p = position;
          p.x += sin(uTime * 0.13 + aSeed) * 0.45;
          p.y += sin(uTime * 0.09 + aSeed * 2.0) * 0.35;
          p.z += cos(uTime * 0.11 + aSeed * 1.7) * 0.45;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(18.0 * uPixelRatio / max(1.0, -mv.z), 1.0, 5.0);
          vAlpha = 0.35 + 0.35 * sin(uTime * 0.7 + aSeed * 5.0);
        }
      `,
      fragmentShader: /* glsl */`
        uniform sampler2D uTex; uniform float uFlash; varying float vAlpha;
        void main(){
          vec4 t = texture2D(uTex, gl_PointCoord);
          gl_FragColor = vec4(vec3(0.72, 0.83, 1.0) * (1.0 + uFlash * 0.8), t.a * vAlpha * 0.42);
        }
      `,
    });
    this.flashUniforms = this.flashUniforms || [];
    this.flashUniforms.push(dustMat.uniforms.uFlash);
    this.dust = new THREE.Points(geo, dustMat);
    this.dust.frustumCulled = false;
    this.scene.add(this.dust);

    // ---- Volumetric moon shafts from the skylights ----
    const dir = new THREE.Vector3(10, -17, -9).normalize(); // keep in sync with moon light
    const shaftMat = this._makeShaftMaterial();
    for (const sk of this.skylightDefs) {
      const topY = ROOM.h - 0.1;
      const tDrop = topY / Math.abs(dir.y);
      const off = dir.clone().multiplyScalar(tDrop);
      this._addShaft(sk.x, sk.z, sk.w, sk.d, off, shaftMat);
    }

    // ---- Cool haze sprite near opposite skylight for bloom lift ----
    for (const sk of this.skylightDefs) {
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, color: 0x7ea3de, transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false }));
      glow.position.set(sk.x, ROOM.h - 0.4, sk.z); glow.scale.set(5.6, 5.6, 1); this.scene.add(glow);
    }
  }

  _addShaft(cx, cz, w, d, off, mat) {
    const topY = ROOM.h - 0.1;
    const p = (u, v, top) => {
      const x = cx + (u - 0.5) * w, z = cz + (v - 0.5) * d;
      return top ? new THREE.Vector3(x, topY, z) : new THREE.Vector3(x + off.x, 0.02, z + off.z);
    };
    // four side quads: [left,right], [front,back]
    const quads = [
      [p(0, 0, true), p(0, 1, true), p(0, 1, false), p(0, 0, false), 0, 1],
      [p(1, 1, true), p(1, 0, true), p(1, 0, false), p(1, 1, false), 0, 1],
      [p(1, 0, true), p(0, 0, true), p(0, 0, false), p(1, 0, false), 0, 1],
      [p(0, 1, true), p(1, 1, true), p(1, 1, false), p(0, 1, false), 0, 1],
    ];
    const positions = [], uvs = [], indices = [];
    let vi = 0;
    for (const [a, b, c, dd] of quads) {
      positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, dd.x, dd.y, dd.z);
      uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
      indices.push(vi, vi + 1, vi + 2, vi, vi + 2, vi + 3);
      vi += 4;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 5;
    this.scene.add(mesh);
    return mesh;
  }

  // ============================================================
  //  ENVIRONMENT CAPTURE (real PBR reflections of the room)
  // ============================================================
  _bakeEnvironment() {
    try {
      const rt = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
      const cubeCam = new THREE.CubeCamera(0.2, 60, rt);
      cubeCam.position.set(0.5, 2.2, 2.0);
      // hide dust/sprites? they are fine
      cubeCam.update(this.renderer, this.scene);
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.envRT = pmrem.fromCubemap(rt.texture);
      this.scene.environment = this.envRT.texture;
      rt.dispose();
      pmrem.dispose();
    } catch (e) {
      console.warn('Env capture failed', e);
    }
  }

  // ============================================================
  //  COLLIDERS / RAYCAST
  // ============================================================
  addCollider(minX, minY, minZ, maxX, maxY, maxZ, mat = 'concrete', name = '', opts = {}) {
    const c = {
      min: new THREE.Vector3(minX, minY, minZ), max: new THREE.Vector3(maxX, maxY, maxZ),
      mat, name, noPlayer: !!opts.noPlayer, noNav: !!opts.noNav, noBullet: !!opts.noBullet,
    };
    this.colliders.push(c);
    return c;
  }

  raycast(origin, dir, maxDist = 120, filter = null) {
    let best = null, bestT = maxDist;
    for (const c of this.colliders) {
      if (c.noBullet) continue;
      if (filter && !filter(c)) continue;
      const t = rayAABB(origin, dir, c, bestT);
      if (t >= 0 && t < bestT) {
        bestT = t;
        best = c;
      }
    }
    if (!best) return null;
    const p = new THREE.Vector3().copy(origin).addScaledVector(dir, bestT);
    // Estimate face normal from the box face nearest the hit point
    const eps = 0.012;
    let normal;
    if (Math.abs(p.x - best.min.x) < eps) normal = new THREE.Vector3(-1, 0, 0);
    else if (Math.abs(p.x - best.max.x) < eps) normal = new THREE.Vector3(1, 0, 0);
    else if (Math.abs(p.y - best.min.y) < eps) normal = new THREE.Vector3(0, -1, 0);
    else if (Math.abs(p.y - best.max.y) < eps) normal = new THREE.Vector3(0, 1, 0);
    else if (Math.abs(p.z - best.min.z) < eps) normal = new THREE.Vector3(0, 0, -1);
    else if (Math.abs(p.z - best.max.z) < eps) normal = new THREE.Vector3(0, 0, 1);
    else {
      // fallback: dominant axis of entry
      const d = [
        [Math.abs(p.x - best.min.x), p.x - best.min.x < best.max.x - p.x ? -1 : 1, 'x'],
        [Math.abs(p.y - best.min.y), p.y - best.min.y < best.max.y - p.y ? -1 : 1, 'y'],
        [Math.abs(p.z - best.min.z), p.z - best.min.z < best.max.z - p.z ? -1 : 1, 'z'],
      ].sort((a, b) => a[0] - b[0])[0];
      normal = new THREE.Vector3(d[2] === 'x' ? d[1] : 0, d[2] === 'y' ? d[1] : 0, d[2] === 'z' ? d[1] : 0);
      // make sure normal faces the shooter
      if (normal.dot(dir) > 0) normal.negate();
    }
    return { t: bestT, point: p, normal, collider: best, surface: best.mat };
  }

  // ============================================================
  //  NAVIGATION GRID
  // ============================================================
  _initNav() {
    this.nav = { cs: 0.5, minX: ROOM.xMin, minZ: ROOM.zMin, cols: Math.round((ROOM.xMax - ROOM.xMin) / 0.5), rows: Math.round((ROOM.zMax - ROOM.zMin) / 0.5), blocked: null };
  }

  buildNav() {
    const n = this.nav;
    n.blocked = new Uint8Array(n.cols * n.rows);
    const margin = 0.42;
    for (const c of this.colliders) {
      if (c.noNav || c.noPlayer) continue;
      if (c.max.y < 0.22 || c.min.y > 1.75) continue;
      const x0 = Math.max(0, Math.floor((c.min.x - margin - n.minX) / n.cs));
      const x1 = Math.min(n.cols - 1, Math.floor((c.max.x + margin - n.minX) / n.cs));
      const z0 = Math.max(0, Math.floor((c.min.z - margin - n.minZ) / n.cs));
      const z1 = Math.min(n.rows - 1, Math.floor((c.max.z + margin - n.minZ) / n.cs));
      for (let cz = z0; cz <= z1; cz++) {
        for (let cx = x0; cx <= x1; cx++) {
          const wx = n.minX + (cx + 0.5) * n.cs, wz = n.minZ + (cz + 0.5) * n.cs;
          if (wx > c.min.x - margin && wx < c.max.x + margin && wz > c.min.z - margin && wz < c.max.z + margin) {
            n.blocked[cz * n.cols + cx] = 1;
          }
        }
      }
    }
  }

  cellIndex(x, z) {
    const n = this.nav;
    const cx = Math.floor((x - n.minX) / n.cs), cz = Math.floor((z - n.minZ) / n.cs);
    if (cx < 0 || cz < 0 || cx >= n.cols || cz >= n.rows) return -1;
    return cz * n.cols + cx;
  }
  cellCenter(cx, cz) { return { x: this.nav.minX + (cx + 0.5) * this.nav.cs, z: this.nav.minZ + (cz + 0.5) * this.nav.cs }; }
  isWalkable(x, z) {
    const i = this.cellIndex(x, z);
    return i >= 0 && this.nav.blocked[i] === 0;
  }
  /** Checks a small footprint of cells (for enemy radius) */
  isWalkableArea(x, z, r = 0.25) {
    return this.isWalkable(x, z) && this.isWalkable(x + r, z) && this.isWalkable(x - r, z) && this.isWalkable(x, z + r) && this.isWalkable(x, z - r);
  }
  nearestWalkable(x, z, r = 0.25, maxRing = 10) {
    if (this.isWalkableArea(x, z, r)) return { x, z };
    for (let ring = 1; ring <= maxRing; ring++) {
      let best = null, bd = Infinity;
      for (let dz = -ring; dz <= ring; dz++) for (let dx = -ring; dx <= ring; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== ring) continue;
        const nx = x + dx * this.nav.cs, nz = z + dz * this.nav.cs;
        if (this.isWalkableArea(nx, nz, r)) {
          const d = dx * dx + dz * dz;
          if (d < bd) { bd = d; best = { x: nx, z: nz }; }
        }
      }
      if (best) return best;
    }
    return null;
  }

  // ============================================================
  //  UPDATE (flicker, lightning, animated glass)
  // ============================================================
  update(dt, t) {
    this.time = t;
    for (const u of this.timeUniforms) u.value = t;
    if (this.dustUniforms) this.dustUniforms.uTime.value = t;

    // Flickering broken lamp
    const flick = this.lampDefs[2];
    if (flick) {
      const f = 0.72 + 0.28 * (Math.sin(t * 31.0) * Math.sin(t * 7.3) > 0.25 ? 0.6 : 1.0) + (Math.random() < 0.012 ? -0.45 : 0);
      this.lampLights[2].intensity = flick.intensity * clamp(f, 0.25, 1.1);
      if (flick.glow) flick.glow.material.opacity = 0.55 + 0.35 * f;
    }
    // Emergency beacon pulse
    if (this.redBeacon) {
      const pulse = 0.55 + 0.45 * Math.sin(t * 2.1);
      this.redBeacon.intensity = 16 + 20 * pulse * pulse;
    }
    // Lightning
    this.nextLightning -= dt;
    if (this.nextLightning <= 0) {
      this.lightning = 1;
      this.nextLightning = rand(17, 36);
      if (this.onThunder) this.onThunder(rand(0.6, 1.6));
    }
    let flash = 0;
    if (this.lightning > 0) {
      this.lightning = Math.max(0, this.lightning - dt * 2.6);
      const l = this.lightning;
      flash = Math.pow(l, 1.7) * (0.55 + 0.45 * Math.abs(Math.sin(l * 34)));
    }
    for (const u of (this.flashUniforms || [])) u.value = flash;
    if (this.moon) this.moon.intensity = this.moonBase + flash * 5.5;
    if (this.hemi) this.hemi.intensity = 0.42 + flash * 0.55;
    // shadow map autoUpdate can stay on; dim lights animate fine
  }
}
