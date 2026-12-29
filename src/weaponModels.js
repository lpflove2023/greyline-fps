import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { rand, TAU } from './utils.js';

// ---------------------------------------------------------------------------
//  Materials
// ---------------------------------------------------------------------------
function makeNoiseTex(base = 200, amp = 35, streak = 0) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const x = c.getContext('2d');
  x.fillStyle = `rgb(${base},${base},${base})`; x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 26000; i++) {
    const v = base + Math.floor(rand(-amp, amp));
    x.fillStyle = `rgba(${v},${v},${v},0.5)`;
    const s = rand(0.6, 1.8);
    x.fillRect(rand(256), rand(256), s, s);
  }
  if (streak) {
    for (let i = 0; i < streak; i++) {
      const v = base + Math.floor(rand(-amp, amp) * 0.7);
      x.strokeStyle = `rgba(${v},${v},${v},0.35)`; x.lineWidth = rand(0.5, 1.6);
      const y = rand(256), xx = rand(256), l = rand(20, 110);
      x.beginPath(); x.moveTo(xx, y); x.lineTo(xx + l, y + rand(-2, 2)); x.stroke();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export function createGunMaterials() {
  const metalRough = makeNoiseTex(128, 36, 70);
  const polyRough = makeNoiseTex(185, 30, 0);
  const tanRough = makeNoiseTex(175, 34, 0);
  metalRough.repeat.set(2, 2); polyRough.repeat.set(3, 3); tanRough.repeat.set(3, 3);
  return {
    metal: new THREE.MeshStandardMaterial({ color: 0x17191c, roughness: 0.46, metalness: 0.88, roughnessMap: metalRough, envMapIntensity: 1.7 }),
    metalEdge: new THREE.MeshStandardMaterial({ color: 0x262a2e, roughness: 0.34, metalness: 0.92, roughnessMap: metalRough, envMapIntensity: 2.0 }),
    steel: new THREE.MeshStandardMaterial({ color: 0x5b6066, roughness: 0.3, metalness: 0.95, roughnessMap: metalRough, envMapIntensity: 2.0 }),
    darkSteel: new THREE.MeshStandardMaterial({ color: 0x0c0d0f, roughness: 0.5, metalness: 0.8, envMapIntensity: 1.2 }),
    polymer: new THREE.MeshStandardMaterial({ color: 0x141517, roughness: 0.72, metalness: 0.06, roughnessMap: polyRough, envMapIntensity: 1.0 }),
    polymerGrey: new THREE.MeshStandardMaterial({ color: 0x222528, roughness: 0.66, metalness: 0.08, roughnessMap: polyRough, envMapIntensity: 1.0 }),
    tan: new THREE.MeshStandardMaterial({ color: 0x8d7c5d, roughness: 0.68, metalness: 0.08, roughnessMap: tanRough, envMapIntensity: 1.15 }),
    tanDark: new THREE.MeshStandardMaterial({ color: 0x6d5f47, roughness: 0.72, metalness: 0.08, roughnessMap: tanRough, envMapIntensity: 1.0 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x0b0b0c, roughness: 0.94, metalness: 0.0, envMapIntensity: 0.5 }),
    brass: new THREE.MeshStandardMaterial({ color: 0xb98b3e, roughness: 0.32, metalness: 0.95, envMapIntensity: 1.8 }),
    glove: new THREE.MeshStandardMaterial({ color: 0x24231f, roughness: 0.9, metalness: 0.0, roughnessMap: polyRough, envMapIntensity: 0.55 }),
    glovePad: new THREE.MeshStandardMaterial({ color: 0x131313, roughness: 0.8, metalness: 0.02, envMapIntensity: 0.6 }),
    sleeve: new THREE.MeshStandardMaterial({ color: 0x242823, roughness: 0.96, metalness: 0.0, roughnessMap: polyRough, envMapIntensity: 0.45 }),
    sleeveDark: new THREE.MeshStandardMaterial({ color: 0x161817, roughness: 0.96, metalness: 0.0, envMapIntensity: 0.4 }),
    lens: new THREE.MeshPhysicalMaterial({ color: 0x1a2a33, roughness: 0.06, metalness: 0.25, transparent: true, opacity: 0.22, envMapIntensity: 2.2, clearcoat: 1 }),
    lensDark: new THREE.MeshStandardMaterial({ color: 0x05080b, roughness: 0.12, metalness: 0.6, envMapIntensity: 2.0 }),
    lensGreen: new THREE.MeshBasicMaterial({ color: 0x3dff86, toneMapped: false }),
    sightDot: new THREE.MeshBasicMaterial({ color: 0x8affb0, toneMapped: false }),
  };
}

// ---------------------------------------------------------------------------
//  Geometry helpers
// ---------------------------------------------------------------------------
function add(parent, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}
function rbox(parent, w, h, d, r, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, seg = 2) {
  const rad = Math.max(0.0008, Math.min(r, w * 0.48, h * 0.48, d * 0.48));
  return add(parent, new RoundedBoxGeometry(w, h, d, seg, rad), mat, x, y, z, rx, ry, rz);
}
function cylZ(parent, r, len, mat, x, y, z, seg = 18, r2 = null) {
  const g = new THREE.CylinderGeometry(r2 ?? r, r, len, seg);
  return add(parent, g, mat, x, y, z, Math.PI / 2, 0, 0);
}
function cylX(parent, r, len, mat, x, y, z, seg = 12, r2 = null) {
  const g = new THREE.CylinderGeometry(r2 ?? r, r, len, seg);
  return add(parent, g, mat, x, y, z, 0, 0, Math.PI / 2);
}
function cylY(parent, r, len, mat, x, y, z, seg = 12, r2 = null) {
  const g = new THREE.CylinderGeometry(r2 ?? r, r, len, seg);
  return add(parent, g, mat, x, y, z);
}
function ringZ(parent, r, tube, mat, x, y, z) {
  return add(parent, new THREE.TorusGeometry(r, tube, 8, 22), mat, x, y, z);
}
function dot(parent, r, mat, x, y, z) {
  return add(parent, new THREE.SphereGeometry(r, 8, 6), mat, x, y, z);
}

/** Picatinny rail teeth running along Z. */
function railTeeth(parent, mat, zStart, zEnd, y, pitch = 0.0205, w = 0.023, h = 0.006, d = 0.0105) {
  const n = Math.floor((zStart - zEnd) / pitch);
  const geo = new RoundedBoxGeometry(w, h, d, 1, 0.0015);
  const inst = new THREE.InstancedMesh(geo, mat, n);
  const m = new THREE.Matrix4();
  for (let i = 0; i < n; i++) {
    m.makeTranslation(0, y, zStart - i * pitch);
    inst.setMatrixAt(i, m);
  }
  inst.instanceMatrix.needsUpdate = true;
  parent.add(inst);
  return inst;
}

function addSleeve(parent, from, dir, len, rTop, rBottom, mat) {
  const d = dir.clone().normalize();
  const geo = new THREE.CylinderGeometry(rTop, rBottom, len, 14, 4, false);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
  mesh.position.copy(from).addScaledVector(d, len / 2);
  parent.add(mesh);
  // fabric folds
  for (let i = 0; i < 3; i++) {
    const t = 0.25 + i * 0.24;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(rTop + (rBottom - rTop) * (len * t / len) + 0.004, 0.007, 6, 16), mat);
    ring.quaternion.copy(mesh.quaternion).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2));
    ring.position.copy(from).addScaledVector(d, len * t);
    parent.add(ring);
  }
  return mesh;
}

function addGloveHand(parent, M, pos, rotZ = 0, scale = 1) {
  const g = new THREE.Group();
  g.position.copy(pos); g.rotation.z = rotZ;
  rbox(g, 0.082 * scale, 0.048 * scale, 0.10 * scale, 0.02 * scale, M.glove, 0, 0, 0);
  rbox(g, 0.062 * scale, 0.016 * scale, 0.072 * scale, 0.007 * scale, M.glovePad, 0, 0.026 * scale, 0.005, 0, 0, 0, 1);
  parent.add(g);
  return g;
}

// ---------------------------------------------------------------------------
//  MK18 carbine
// ---------------------------------------------------------------------------
export function buildRifle(M) {
  const gun = new THREE.Group();

  // ---- Receivers ----
  rbox(gun, 0.052, 0.058, 0.285, 0.006, M.metal, 0, 0.032, -0.038);         // upper
  rbox(gun, 0.048, 0.07, 0.20, 0.006, M.metalEdge, 0, -0.032, 0.02);          // lower
  rbox(gun, 0.023, 0.012, 0.068, 0.004, M.metalEdge, 0, 0.05, 0.06);          // upper rear shoulder
  // magwell
  rbox(gun, 0.054, 0.09, 0.09, 0.006, M.metalEdge, 0, -0.082, -0.082, 0.14, 0, 0);
  rbox(gun, 0.058, 0.014, 0.096, 0.004, M.metal, 0, -0.128, -0.09, 0.14, 0, 0);
  // ejection port & brass deflector
  rbox(gun, 0.006, 0.03, 0.075, 0.003, M.darkSteel, 0.0255, 0.04, -0.035);
  rbox(gun, 0.004, 0.018, 0.06, 0.002, M.steel, 0.029, 0.042, -0.035);
  rbox(gun, 0.018, 0.022, 0.024, 0.006, M.metal, 0.031, 0.038, 0.014, 0, 0, -0.5);
  rbox(gun, 0.004, 0.05, 0.072, 0.002, M.metal, 0.049, 0.022, -0.042, 0, 0, 1.0); // open dust cover
  // forward assist
  cylZ(gun, 0.012, 0.034, M.metal, 0.021, 0.047, 0.095, 12);
  cylZ(gun, 0.014, 0.012, M.darkSteel, 0.021, 0.047, 0.118, 12);
  // bolt catch (left) & mag release (right)
  rbox(gun, 0.006, 0.036, 0.016, 0.003, M.metal, -0.027, 0.005, 0.034);
  rbox(gun, 0.007, 0.012, 0.022, 0.003, M.metal, -0.03, 0.022, 0.034);
  cylX(gun, 0.011, 0.008, M.metal, 0.027, -0.02, -0.045, 12);
  rbox(gun, 0.007, 0.032, 0.018, 0.003, M.metal, 0.026, -0.025, -0.045);
  // selector
  cylX(gun, 0.009, 0.01, M.steel, 0.026, -0.018, 0.075, 12);
  rbox(gun, 0.008, 0.009, 0.03, 0.003, M.metal, 0.03, -0.018, 0.064, 0, 0, 0);
  rbox(gun, 0.008, 0.009, 0.03, 0.003, M.metal, -0.03, -0.018, 0.064);
  // takedown pins
  cylX(gun, 0.006, 0.058, M.steel, 0, -0.012, 0.072, 10);
  cylX(gun, 0.006, 0.058, M.steel, 0, -0.008, -0.105, 10);
  // trigger guard + trigger
  rbox(gun, 0.012, 0.006, 0.092, 0.002, M.metalEdge, 0, -0.09, 0.015);
  rbox(gun, 0.012, 0.038, 0.006, 0.002, M.metalEdge, 0, -0.072, -0.03, -0.25, 0, 0);
  rbox(gun, 0.007, 0.03, 0.008, 0.002, M.steel, 0, -0.06, 0.005, -0.28, 0, 0);
  // charging handle
  rbox(gun, 0.048, 0.011, 0.012, 0.004, M.metal, 0, 0.069, 0.108);
  rbox(gun, 0.018, 0.013, 0.026, 0.004, M.metal, -0.031, 0.069, 0.103);
  rbox(gun, 0.012, 0.01, 0.05, 0.003, M.metal, 0, 0.063, 0.095);
  // receiver markings
  const markCv = document.createElement('canvas'); markCv.width = 512; markCv.height = 96;
  const mx = markCv.getContext('2d');
  mx.fillStyle = 'rgba(0,0,0,0)'; mx.fillRect(0, 0, 512, 96);
  mx.fillStyle = 'rgba(196,196,188,0.85)'; mx.font = "700 44px 'Rajdhani', sans-serif"; mx.textBaseline = 'middle';
  mx.fillText('MK18 MOD 0', 14, 34);
  mx.font = "600 27px 'Share Tech Mono', monospace"; mx.fillStyle = 'rgba(180,180,172,0.75)';
  mx.fillText('CAL 5.56×45  SN 4471-K', 14, 72);
  const markTex = new THREE.CanvasTexture(markCv); markTex.colorSpace = THREE.SRGBColorSpace;
  const markMat = new THREE.MeshBasicMaterial({ map: markTex, transparent: true, opacity: 0.72, depthWrite: false, toneMapped: false });
  add(gun, new THREE.PlaneGeometry(0.1, 0.019), markMat, 0.0266, 0.028, 0.01, 0, Math.PI / 2, 0);
  // serial plate left
  add(gun, new THREE.PlaneGeometry(0.07, 0.014), markMat, -0.0266, 0.012, 0.02, 0, -Math.PI / 2, 0);

  // ---- Top rail ----
  rbox(gun, 0.022, 0.012, 0.64, 0.002, M.metal, 0, 0.064, -0.20);
  railTeeth(gun, M.metalEdge, 0.118, -0.515, 0.0735);

  // ---- Handguard ----
  const hgLen = 0.35, hgZ = -0.355;
  rbox(gun, 0.054, 0.06, hgLen, 0.014, M.metal, 0, 0.022, hgZ, 0, 0, 0, 3);
  rbox(gun, 0.058, 0.022, 0.03, 0.006, M.metalEdge, 0, 0.022, -0.182);
  ringZ(gun, 0.03, 0.006, M.metalEdge, 0, 0.022, -0.17);
  // M-LOK slots
  for (let i = 0; i < 6; i++) {
    const z = -0.225 - i * 0.05;
    rbox(gun, 0.004, 0.013, 0.03, 0.002, M.darkSteel, 0.0272, 0.024, z, 0, 0, 0, 1);
    rbox(gun, 0.004, 0.013, 0.03, 0.002, M.darkSteel, -0.0272, 0.024, z, 0, 0, 0, 1);
    rbox(gun, 0.015, 0.004, 0.03, 0.002, M.darkSteel, 0, -0.0085, z, 0, 0, 0, 1);
  }
  // handguard screws
  for (const sx of [-0.018, 0.018]) cylX(gun, 0.0045, 0.004, M.steel, sx, 0.038, -0.195, 8);
  // QD sling socket
  cylX(gun, 0.011, 0.008, M.darkSteel, 0.028, 0.04, -0.2, 12);
  cylX(gun, 0.007, 0.01, M.steel, -0.028, 0.04, -0.2, 12);

  // ---- Barrel, gas system, muzzle device ----
  cylZ(gun, 0.024, 0.04, M.metalEdge, 0, 0.004, -0.54, 18);
  cylZ(gun, 0.0115, 0.28, M.steel, 0, 0.0, -0.67, 16);
  cylZ(gun, 0.0155, 0.035, M.metal, 0, 0.0, -0.63, 14); // gas block
  rbox(gun, 0.02, 0.038, 0.032, 0.004, M.metal, 0, 0.012, -0.632);
  cylZ(gun, 0.0032, 0.34, M.steel, 0, 0.032, -0.39, 8); // gas tube
  // muzzle brake
  cylZ(gun, 0.017, 0.032, M.metalEdge, 0, 0, -0.798, 18);
  for (let i = 0; i < 3; i++) ringZ(gun, 0.0175, 0.0034, M.metal, 0, 0, -0.792 - i * 0.021);
  cylZ(gun, 0.0185, 0.014, M.metalEdge, 0, 0, -0.845, 18);
  cylZ(gun, 0.007, 0.01, M.darkSteel, 0, 0, -0.851, 12);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 2; i++) rbox(gun, 0.004, 0.013, 0.018, 0.002, M.darkSteel, side * 0.0165, 0, -0.812 - i * 0.021, 0, 0, 0, 1);
  }

  // ---- Buffer tube & stock ----
  cylZ(gun, 0.019, 0.21, M.metalEdge, 0, 0.027, 0.20, 18);
  cylZ(gun, 0.024, 0.016, M.metal, 0, 0.027, 0.112, 18);
  ringZ(gun, 0.026, 0.006, M.metal, 0, 0.027, 0.102);
  // stock body
  rbox(gun, 0.044, 0.07, 0.165, 0.014, M.polymerGrey, 0, 0.018, 0.252, 0, 0, 0, 3);
  rbox(gun, 0.046, 0.036, 0.15, 0.012, M.polymerGrey, 0, 0.062, 0.25, 0, 0, 0, 3);
  rbox(gun, 0.042, 0.022, 0.12, 0.009, M.polymer, 0, -0.022, 0.25);
  rbox(gun, 0.036, 0.07, 0.045, 0.012, M.polymer, 0, 0.004, 0.172, 0.25, 0, 0);
  rbox(gun, 0.05, 0.122, 0.022, 0.008, M.rubber, 0, 0.012, 0.342, 0, 0, 0, 3);
  // stock adjustment lever + sling slot
  rbox(gun, 0.03, 0.012, 0.045, 0.004, M.polymer, 0, -0.037, 0.228);
  rbox(gun, 0.048, 0.016, 0.036, 0.006, M.darkSteel, 0, 0.02, 0.282, 0.1, 0, 0);
  // castle nut wrench notches
  for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; rbox(gun, 0.006, 0.008, 0.008, 0.002, M.darkSteel, Math.cos(a) * 0.022, 0.027 + Math.sin(a) * 0.022, 0.102, 0, 0, 0, 1); }

  // ---- Pistol grip ----
  const grip = new THREE.Group(); grip.position.set(0, -0.042, 0.075); grip.rotation.x = -0.30; gun.add(grip);
  rbox(grip, 0.036, 0.108, 0.052, 0.012, M.polymer, 0, -0.052, 0, 0, 0, 0, 3);
  rbox(grip, 0.04, 0.012, 0.056, 0.004, M.polymer, 0, -0.108, 0);
  for (let i = 0; i < 5; i++) rbox(grip, 0.039, 0.006, 0.03, 0.002, M.polymerGrey, 0, -0.02 - i * 0.018, 0.012, 0, 0, 0, 1);
  rbox(grip, 0.039, 0.07, 0.014, 0.005, M.rubber, 0, -0.055, 0.022);

  // ---- Magazine (separate so it can drop during reload) ----
  const mag = new THREE.Group();
  gun.add(mag);
  const shape = new THREE.Shape();
  const pts = [[-0.116, -0.098], [-0.048, -0.098], [-0.036, -0.165], [-0.05, -0.235], [-0.092, -0.272], [-0.118, -0.264], [-0.086, -0.225], [-0.076, -0.165]];
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], pts[i][1]);
  shape.closePath();
  const mg = new THREE.ExtrudeGeometry(shape, { depth: 0.028, bevelEnabled: true, bevelSize: 0.0025, bevelThickness: 0.0025, bevelSegments: 2, steps: 1 });
  mg.translate(0, 0, -0.014); mg.rotateY(-Math.PI / 2);
  const magMesh = new THREE.Mesh(mg, M.tan); mag.add(magMesh);
  // ribs on mag sides
  for (const sx of [-0.0155, 0.0155]) {
    for (let i = 0; i < 4; i++) rbox(mag, 0.004, 0.007, 0.04, 0.002, M.tanDark, sx, -0.13 - i * 0.032, -0.093 + i * 0.008, 0.15, 0, 0, 1);
  }
  rbox(mag, 0.034, 0.014, 0.076, 0.004, M.tanDark, 0, -0.274, -0.105, 0.24, 0, 0);
  rbox(mag, 0.02, 0.015, 0.012, 0.004, M.metal, 0, -0.258, -0.064, 0.15, 0, 0); // mag catch notch
  // top cartridge hint
  cylZ(mag, 0.005, 0.036, M.brass, 0, -0.088, -0.08, 8);

  // ---- Holographic sight ----
  const sight = new THREE.Group(); gun.add(sight);
  rbox(sight, 0.052, 0.026, 0.096, 0.005, M.metal, 0, 0.091, -0.058);       // mount base
  rbox(sight, 0.06, 0.014, 0.07, 0.004, M.metalEdge, 0, 0.098, -0.055);
  // protective hood
  const hoodMat = M.metalEdge;
  rbox(sight, 0.008, 0.068, 0.098, 0.004, hoodMat, -0.036, 0.135, -0.056);  // left pillar
  rbox(sight, 0.008, 0.068, 0.098, 0.004, hoodMat, 0.036, 0.135, -0.056);   // right pillar
  rbox(sight, 0.08, 0.009, 0.098, 0.004, hoodMat, 0, 0.170, -0.056);        // top bridge
  rbox(sight, 0.072, 0.008, 0.036, 0.003, hoodMat, 0, 0.102, -0.036);       // bottom shelf
  rbox(sight, 0.082, 0.022, 0.026, 0.006, M.metal, 0, 0.105, -0.012);       // rear battery housing
  // QD lever & windage knobs
  rbox(sight, 0.012, 0.03, 0.07, 0.003, M.metal, 0.032, 0.088, -0.055);
  rbox(sight, 0.014, 0.014, 0.024, 0.003, M.steel, 0.04, 0.085, -0.035);
  for (const zz of [-0.03, -0.075]) cylX(sight, 0.009, 0.008, M.rubber, -0.031, 0.094, zz, 12);
  // glass (front & rear)
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x3a6170, roughness: 0.04, metalness: 0.15, transparent: true, opacity: 0.16, envMapIntensity: 2.2, side: THREE.DoubleSide, depthWrite: false });
  add(sight, new THREE.PlaneGeometry(0.062, 0.06), glassMat, 0, 0.133, -0.1);
  add(sight, new THREE.PlaneGeometry(0.062, 0.06), glassMat, 0, 0.133, -0.012);
  rbox(sight, 0.07, 0.008, 0.012, 0.003, M.metal, 0, 0.1645, -0.106);
  rbox(sight, 0.07, 0.008, 0.012, 0.003, M.metal, 0, 0.1645, -0.006);
  // Reticle
  const ret = makeReticleTexture();
  const retMat = new THREE.MeshBasicMaterial({ map: ret, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, opacity: 0.95, side: THREE.DoubleSide });
  const reticle = add(gun, new THREE.PlaneGeometry(0.052, 0.052), retMat, 0, 0.133, -0.035);
  reticle.renderOrder = 8;

  // folded back-up sights
  rbox(gun, 0.026, 0.014, 0.036, 0.004, M.metal, 0, 0.086, 0.09);
  rbox(gun, 0.026, 0.014, 0.036, 0.004, M.metal, 0, 0.086, -0.476);

  // ---- Laser / illuminator box (PEQ style) ----
  rbox(gun, 0.046, 0.03, 0.088, 0.006, M.tanDark, 0.0, 0.098, -0.31, 0, 0, 0, 2);
  rbox(gun, 0.05, 0.012, 0.04, 0.004, M.tan, -0.002, 0.085, -0.29);
  cylZ(gun, 0.011, 0.012, M.metalEdge, -0.012, 0.1, -0.356, 14);
  cylZ(gun, 0.011, 0.012, M.metalEdge, 0.013, 0.1, -0.356, 14);
  cylZ(gun, 0.008, 0.004, M.lensDark, -0.012, 0.1, -0.363, 12);
  cylZ(gun, 0.008, 0.004, M.lensGreen, 0.013, 0.1, -0.363, 12);
  rbox(gun, 0.014, 0.012, 0.018, 0.003, M.rubber, -0.005, 0.108, -0.272, 0, 0, 0, 1);
  rbox(gun, 0.014, 0.012, 0.018, 0.003, M.rubber, 0.016, 0.108, -0.272, 0, 0, 0, 1);

  // ---- Weapon light on right rail ----
  cylZ(gun, 0.0155, 0.105, M.tan, 0.042, 0.03, -0.385, 16);
  cylZ(gun, 0.019, 0.024, M.tanDark, 0.042, 0.03, -0.44, 16);
  cylZ(gun, 0.0165, 0.004, M.lensDark, 0.042, 0.03, -0.453, 14);
  ringZ(gun, 0.0165, 0.003, M.metalEdge, 0.042, 0.03, -0.435);
  rbox(gun, 0.012, 0.022, 0.04, 0.004, M.metal, 0.031, 0.016, -0.385);
  rbox(gun, 0.01, 0.014, 0.014, 0.003, M.rubber, 0.042, 0.046, -0.36, 0, 0, 0, 1);

  // ---- Stubby vertical foregrip ----
  const vfg = new THREE.Group(); vfg.position.set(0, -0.028, -0.36); vfg.rotation.x = -0.12; gun.add(vfg);
  rbox(vfg, 0.034, 0.086, 0.042, 0.01, M.polymer, 0, -0.036, 0, 0, 0, 0, 3);
  for (let i = 0; i < 4; i++) rbox(vfg, 0.036, 0.005, 0.044, 0.002, M.polymerGrey, 0, -0.012 - i * 0.018, 0, 0, 0, 0, 1);
  rbox(vfg, 0.038, 0.012, 0.046, 0.004, M.metal, 0, 0.01, 0);

  // ---- Left hand + arm (supports the handguard) ----
  const armL = new THREE.Group(); gun.add(armL);
  // palm under handguard
  rbox(armL, 0.086, 0.05, 0.115, 0.022, M.glove, 0.002, -0.07, -0.355, 0.03, 0, -0.1, 3);
  rbox(armL, 0.062, 0.014, 0.075, 0.007, M.glovePad, 0.004, -0.094, -0.355, 0, 0, -0.1, 1);
  // fingers wrapping up the right side of handguard
  for (let i = 0; i < 4; i++) {
    const z = -0.402 + i * 0.0235;
    rbox(armL, 0.022, 0.058, 0.021, 0.0095, M.glove, 0.031, -0.038, z, 0, 0, 0.22, 2);
    rbox(armL, 0.022, 0.026, 0.02, 0.009, M.glove, 0.004, -0.066, z, 0, 0, 0.05, 2);
    rbox(armL, 0.02, 0.012, 0.018, 0.006, M.glovePad, 0.036, -0.02, z, 0, 0, 0.2, 1);
  }
  // thumb up the left side
  rbox(armL, 0.022, 0.05, 0.024, 0.01, M.glove, -0.031, -0.022, -0.335, 0.35, 0, -0.35, 2);
  rbox(armL, 0.022, 0.02, 0.05, 0.009, M.glove, -0.028, -0.04, -0.31, 0.1, 0.3, -0.1, 2);
  // wrist & sleeve
  const wrist = new THREE.Vector3(-0.006, -0.085, -0.305);
  cylZ(armL, 0.043, 0.07, M.glove, wrist.x, wrist.y, wrist.z + 0.015, 16);
  rbox(armL, 0.07, 0.012, 0.036, 0.004, M.glovePad, wrist.x, wrist.y + 0.028, wrist.z + 0.04, 0.5, 0, 0);
  const dirL = new THREE.Vector3(-0.5, -0.42, 0.58).normalize();
  addSleeve(armL, wrist.clone().add(new THREE.Vector3(0, 0, 0.02)), dirL, 0.37, 0.046, 0.063, M.sleeve);
  // wrist watch
  const wdir = dirL;
  const wpos = wrist.clone().addScaledVector(wdir, -0.015);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.047, 0.047, 0.03, 16, 1, true), M.rubber);
  band.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), wdir); band.position.copy(wpos); armL.add(band);
  const face = rbox(armL, 0.036, 0.011, 0.046, 0.006, M.metalEdge, wpos.x + 0.006, wpos.y + 0.046, wpos.z + 0.006, 0.35, 0, 0.05);
  const faceGlow = add(armL, new THREE.PlaneGeometry(0.027, 0.032), new THREE.MeshBasicMaterial({ color: 0x1b2a26, toneMapped: false }), wpos.x + 0.006, wpos.y + 0.052, wpos.z + 0.004, -Math.PI / 2 + 0.35, 0, 0.05);

  // ---- Right hand on the grip ----
  const armR = new THREE.Group(); gun.add(armR);
  rbox(armR, 0.064, 0.084, 0.09, 0.025, M.glove, 0.012, -0.104, 0.088, -0.3, 0.08, 0, 3);
  // trigger finger along receiver
  rbox(armR, 0.022, 0.022, 0.072, 0.01, M.glove, 0.032, -0.062, 0.042, 0.08, -0.18, 0, 2);
  // fingers around grip front
  for (let i = 0; i < 3; i++) rbox(armR, 0.058, 0.021, 0.023, 0.01, M.glove, -0.002, -0.075 - i * 0.024, 0.062, -0.3, 0, 0.08, 2);
  // knuckle guard
  rbox(armR, 0.04, 0.016, 0.06, 0.007, M.glovePad, 0.038, -0.088, 0.095, -0.3, 0.25, 0, 2);
  const wr = new THREE.Vector3(0.04, -0.142, 0.128);
  const dirR = new THREE.Vector3(0.46, -0.52, 0.62).normalize();
  addSleeve(armR, wr, dirR, 0.32, 0.042, 0.06, M.sleeve);

  // markers
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0, -0.865); gun.add(muzzle);
  const eject = new THREE.Object3D(); eject.position.set(0.04, 0.05, -0.02); gun.add(eject);
  const lightPos = new THREE.Object3D(); lightPos.position.set(0.042, 0.03, -0.46); gun.add(lightPos);

  return { gun, mag, muzzle, eject, reticle, lightPos, sightCenter: new THREE.Vector3(0, 0.133, -0.035) };
}

function makeReticleTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const x = c.getContext('2d');
  x.clearRect(0, 0, 256, 256);
  x.translate(128, 128);
  x.strokeStyle = '#ff2d1a'; x.fillStyle = '#ff3a22';
  // glow pass
  x.shadowColor = 'rgba(255,45,20,0.95)'; x.shadowBlur = 14;
  x.lineWidth = 6;
  x.beginPath(); x.arc(0, 0, 74, 0, TAU); x.stroke();
  x.beginPath(); x.arc(0, 0, 8, 0, TAU); x.fill();
  // ticks
  x.lineWidth = 5;
  const tick = (ang, r0, r1) => { x.beginPath(); x.moveTo(Math.cos(ang) * r0, Math.sin(ang) * r0); x.lineTo(Math.cos(ang) * r1, Math.sin(ang) * r1); x.stroke(); };
  tick(0, 60, 88); tick(Math.PI, 60, 88); tick(Math.PI / 2, 75, 94); tick(-Math.PI / 2, 78, 96);
  // lower ballistic ticks
  x.lineWidth = 4;
  for (let i = 1; i <= 2; i++) { const y = 102 + i * 18; x.beginPath(); x.moveTo(-10 + i * 3, y); x.lineTo(10 - i * 3, y); x.stroke(); }
  // crisp pass
  x.shadowBlur = 0;
  x.strokeStyle = '#ff5a3c'; x.fillStyle = '#ff6a4a'; x.lineWidth = 3.2;
  x.beginPath(); x.arc(0, 0, 74, 0, TAU); x.stroke();
  x.beginPath(); x.arc(0, 0, 5.5, 0, TAU); x.fill();
  x.lineWidth = 2.6;
  tick(0, 62, 86); tick(Math.PI, 62, 86); tick(Math.PI / 2, 77, 92); tick(-Math.PI / 2, 80, 93);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------------------------------------------------------------------------
//  P226-style sidearm
// ---------------------------------------------------------------------------
export function buildPistol(M) {
  const gun = new THREE.Group();

  // Slide
  rbox(gun, 0.031, 0.04, 0.205, 0.006, M.metalEdge, 0, 0.036, -0.055, 0, 0, 0, 3);
  rbox(gun, 0.029, 0.012, 0.17, 0.004, M.metal, 0, 0.059, -0.05);            // slide top rib
  rbox(gun, 0.008, 0.014, 0.062, 0.003, M.darkSteel, 0.0152, 0.046, -0.045); // ejection port
  rbox(gun, 0.004, 0.01, 0.04, 0.002, M.steel, 0.0175, 0.044, -0.045, 0, 0, 0, 1);
  // front & rear cocking serrations
  for (let i = 0; i < 7; i++) {
    const z = 0.012 + i * 0.008;
    for (const sx of [-0.0157, 0.0157]) rbox(gun, 0.0022, 0.03, 0.0035, 0.001, M.metal, sx, 0.034, z, 0.22, 0, 0, 1);
  }
  for (let i = 0; i < 5; i++) {
    const z = -0.128 - i * 0.008;
    for (const sx of [-0.0157, 0.0157]) rbox(gun, 0.0022, 0.03, 0.0035, 0.001, M.metal, sx, 0.036, z, 0.22, 0, 0, 1);
  }
  // barrel & recoil guide
  cylZ(gun, 0.0088, 0.03, M.steel, 0, 0.036, -0.164, 16);
  cylZ(gun, 0.0065, 0.004, M.lensDark, 0, 0.036, -0.18, 14);
  cylZ(gun, 0.004, 0.02, M.metalEdge, 0, 0.016, -0.16, 10);
  // sights — 3-dot night sights
  rbox(gun, 0.008, 0.012, 0.014, 0.002, M.metal, 0, 0.063, -0.146);
  dot(gun, 0.0026, M.sightDot, 0, 0.065, -0.143);
  rbox(gun, 0.024, 0.012, 0.016, 0.002, M.metal, 0, 0.0635, 0.036);
  rbox(gun, 0.006, 0.006, 0.018, 0.001, M.darkSteel, 0, 0.068, 0.036);
  dot(gun, 0.0024, M.sightDot, -0.0085, 0.0655, 0.03);
  dot(gun, 0.0024, M.sightDot, 0.0085, 0.0655, 0.03);
  // hammer + decocker
  rbox(gun, 0.012, 0.022, 0.014, 0.003, M.metal, 0, 0.045, 0.052, -0.35, 0, 0);
  rbox(gun, 0.032, 0.009, 0.012, 0.003, M.metal, 0, 0.048, 0.048);
  cylX(gun, 0.007, 0.036, M.metal, 0, 0.018, 0.02, 10);

  // Frame
  rbox(gun, 0.029, 0.03, 0.18, 0.007, M.polymer, 0, 0.0, -0.045, 0, 0, 0, 3);
  rbox(gun, 0.026, 0.016, 0.045, 0.004, M.polymer, 0, -0.014, -0.115);
  // dust cover rail
  rbox(gun, 0.014, 0.008, 0.06, 0.002, M.polymer, 0, -0.022, -0.11);
  // trigger guard
  rbox(gun, 0.013, 0.006, 0.068, 0.002, M.polymer, 0, -0.062, -0.016);
  rbox(gun, 0.013, 0.036, 0.006, 0.002, M.polymer, 0, -0.044, -0.048, -0.25, 0, 0);
  rbox(gun, 0.013, 0.038, 0.006, 0.002, M.polymer, 0, -0.043, 0.018, 0.25, 0, 0);
  // trigger
  rbox(gun, 0.008, 0.03, 0.008, 0.002, M.metalEdge, 0, -0.034, -0.002, -0.3, 0, 0);
  // slide release & takedown lever (left)
  rbox(gun, 0.005, 0.007, 0.05, 0.002, M.metal, -0.0165, 0.047, -0.015);
  rbox(gun, 0.005, 0.014, 0.036, 0.003, M.metal, -0.017, 0.018, -0.06);
  cylX(gun, 0.007, 0.004, M.metal, -0.017, 0.012, 0.005, 10);
  // magazine release button
  rbox(gun, 0.006, 0.012, 0.012, 0.003, M.metal, -0.017, -0.018, 0.018);

  // Grip frame
  const grip = new THREE.Group(); grip.position.set(0, -0.01, 0.035); grip.rotation.x = -0.22; gun.add(grip);
  rbox(grip, 0.034, 0.125, 0.058, 0.013, M.polymer, 0, -0.062, 0, 0, 0, 0, 3);
  rbox(grip, 0.038, 0.022, 0.03, 0.008, M.polymer, 0, -0.025, 0.02, 0.1, 0, 0);
  rbox(grip, 0.03, 0.06, 0.01, 0.004, M.rubber, 0, -0.065, 0.028);
  rbox(grip, 0.03, 0.06, 0.01, 0.004, M.rubber, 0, -0.065, -0.028);
  // back strap checkering
  for (let i = 0; i < 6; i++) rbox(grip, 0.036, 0.005, 0.012, 0.002, M.polymerGrey, 0, -0.03 - i * 0.015, 0.025, 0, 0, 0, 1);

  // Magazine (separate for reload drop) — sits inside grip
  const mag = new THREE.Group(); gun.add(mag);
  rbox(mag, 0.024, 0.124, 0.04, 0.006, M.steel, 0, -0.078, 0.025, -0.22, 0, 0, 2);
  rbox(mag, 0.03, 0.012, 0.062, 0.004, M.polymer, 0, -0.147, 0.04, -0.22, 0, 0);
  rbox(mag, 0.022, 0.01, 0.02, 0.003, M.steel, 0, -0.015, 0.008, -0.22, 0, 0);
  for (let i = 0; i < 3; i++) rbox(mag, 0.027, 0.005, 0.042, 0.002, M.polymerGrey, 0, -0.1 - i * 0.012, 0.025 + i * 0.0025, -0.22, 0, 0, 1);
  // top round hint
  cylZ(mag, 0.0045, 0.03, M.brass, 0, -0.004, 0.002, 8);

  // ---- Right hand / arm ----
  const armR = new THREE.Group(); gun.add(armR);
  rbox(armR, 0.068, 0.092, 0.09, 0.026, M.glove, 0.004, -0.092, 0.062, -0.24, 0.05, 0, 3);
  // fingers wrapping front of grip
  for (let i = 0; i < 3; i++) {
    const y = -0.055 - i * 0.025, z = 0.022 - i * 0.004;
    rbox(armR, 0.062, 0.023, 0.025, 0.011, M.glove, -0.005, y, z, -0.22, 0, 0.05, 2);
    rbox(armR, 0.019, 0.023, 0.03, 0.009, M.glovePad, -0.036, y, z + 0.003, -0.22, 0, 0.05, 1);
  }
  // trigger finger
  rbox(armR, 0.022, 0.022, 0.062, 0.01, M.glove, 0.027, -0.042, 0.008, 0.05, -0.1, 0, 2);
  // thumb
  rbox(armR, 0.022, 0.056, 0.026, 0.01, M.glove, -0.026, -0.05, 0.068, 0.15, 0, 0.28, 2);
  rbox(armR, 0.038, 0.016, 0.06, 0.007, M.glovePad, 0.027, -0.062, 0.088, -0.24, 0.25, 0, 2);
  const wrR = new THREE.Vector3(0.014, -0.14, 0.1);
  addSleeve(armR, wrR, new THREE.Vector3(0.42, -0.54, 0.62).normalize(), 0.32, 0.043, 0.06, M.sleeve);

  // ---- Left support hand / arm ----
  const armL = new THREE.Group(); gun.add(armL);
  rbox(armL, 0.08, 0.056, 0.092, 0.024, M.glove, -0.035, -0.098, 0.038, -0.22, 0.2, -0.45, 3);
  rbox(armL, 0.056, 0.014, 0.064, 0.007, M.glovePad, -0.062, -0.084, 0.04, -0.22, 0.2, -0.45, 1);
  for (let i = 0; i < 3; i++) {
    rbox(armL, 0.024, 0.026, 0.066, 0.011, M.glove, -0.008, -0.088 - i * 0.011, 0.018 - i * 0.004, -0.3, -0.1, 0.25, 2);
  }
  rbox(armL, 0.02, 0.022, 0.048, 0.009, M.glove, 0.006, -0.058, 0.04, -0.2, 0.15, 0.4, 2);
  const wrL = new THREE.Vector3(-0.058, -0.118, 0.068);
  addSleeve(armL, wrL, new THREE.Vector3(-0.52, -0.46, 0.56).normalize(), 0.33, 0.043, 0.06, M.sleeve);

  const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.036, -0.195); gun.add(muzzle);
  const eject = new THREE.Object3D(); eject.position.set(0.026, 0.05, -0.01); gun.add(eject);
  return { gun, mag, muzzle, eject, reticle: null, sightCenter: new THREE.Vector3(0, 0.064, 0.024) };
}
