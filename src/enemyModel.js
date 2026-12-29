import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { rand } from './utils.js';

const uniformColors = {
  olive: { uniform: 0x3b4230, vest: 0x252a22, pouch: 0x30342a, helmet: 0x2d3128, accent: 0x4a4a38 },
  black: { uniform: 0x1b1d20, vest: 0x16181a, pouch: 0x202326, helmet: 0x1c1f22, accent: 0x2a2d30 },
  coyote: { uniform: 0x574b37, vest: 0x2d2b25, pouch: 0x4a3f2d, helmet: 0x393327, accent: 0x6a5c44 },
  grey: { uniform: 0x343a3e, vest: 0x202528, pouch: 0x2c3236, helmet: 0x2b3034, accent: 0x454b4f },
};

let sharedMats = null;
const matCache = {};

function getMats(variant) {
  const v = uniformColors[variant] || uniformColors.olive;
  if (matCache[variant]) return matCache[variant];
  const std = (color, rough = 0.9, metal = 0.0, env = 0.45) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, envMapIntensity: env });
  const m = {
    uniform: std(v.uniform, 0.94), vest: std(v.vest, 0.88), pouch: std(v.pouch, 0.9), helmet: std(v.helmet, 0.76, 0.08),
    accent: std(v.accent, 0.92), gear: std(0x121314, 0.72, 0.15, 0.6), boot: std(0x0d0e0f, 0.82), glove: std(0x181918, 0.9),
    balaclava: std(0x0c0d0e, 0.96), pad: std(0x0d0e0f, 0.8, 0.05), skin: std(0x7a5c49, 0.85),
    goggle: new THREE.MeshStandardMaterial({ color: 0x0b1519, roughness: 0.1, metalness: 0.85, envMapIntensity: 2.6 }),
    gun: std(0x141618, 0.46, 0.85, 1.1), gunPoly: std(0x1a1c1e, 0.72, 0.05, 0.7), gunSteel: std(0x555a60, 0.32, 0.94, 1.4),
    mag: std(0x6e624b, 0.7, 0.05, 0.6), lights: new THREE.MeshBasicMaterial({ color: 0xbcd7ff, toneMapped: false }),
  };
  matCache[variant] = m;
  return m;
}

function add(parent, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); parent.add(m); return m;
}
function rb(parent, w, h, d, r, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, seg = 2) {
  const rad = Math.max(0.002, Math.min(r, w * 0.48, h * 0.48, d * 0.48));
  return add(parent, new RoundedBoxGeometry(w, h, d, seg, rad), mat, x, y, z, rx, ry, rz);
}
function capsule(parent, r, len, mat, x, y, z, rx = 0, ry = 0, rz = 0) {
  return add(parent, new THREE.CapsuleGeometry(r, len, 4, 9), mat, x, y, z, rx, ry, rz);
}
function limb(parent, a, b, r, mat) {
  const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b);
  const d = vb.clone().sub(va); const len = d.length(); d.normalize();
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.92, r, len, 9), mat);
  mesh.position.copy(va).addScaledVector(d, len / 2);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
  parent.add(mesh);
  return mesh;
}
function cylZ(parent, r, len, mat, x, y, z, seg = 12, r2 = null) {
  return add(parent, new THREE.CylinderGeometry(r2 ?? r, r, len, seg), mat, x, y, z, Math.PI / 2, 0, 0);
}
function cylY(parent, r, len, mat, x, y, z, seg = 12) {
  return add(parent, new THREE.CylinderGeometry(r, r, len, seg), mat, x, y, z);
}
function cylX(parent, r, len, mat, x, y, z, seg = 12) {
  return add(parent, new THREE.CylinderGeometry(r, r, len, seg), mat, x, y, z, 0, 0, Math.PI / 2);
}

export function buildOperator(variant, flashTex, beamMatTemplate) {
  const M = getMats(variant);
  const root = new THREE.Group();
  const tilt = new THREE.Group(); root.add(tilt);

  // ---------------- Legs ----------------
  const legL = new THREE.Group(); legL.position.set(-0.105, 0.94, 0); tilt.add(legL);
  const legR = new THREE.Group(); legR.position.set(0.105, 0.94, 0); tilt.add(legR);
  for (const leg of [legL, legR]) {
    capsule(leg, 0.078, 0.28, M.uniform, 0, -0.2, 0);                 // thigh
    rb(leg, 0.135, 0.13, 0.09, 0.03, M.pad, 0, -0.4, -0.055);        // knee pad
    rb(leg, 0.1, 0.04, 0.035, 0.012, M.gear, 0, -0.4, -0.095, 0, 0, 0, 1);
    capsule(leg, 0.062, 0.28, M.uniform, 0, -0.62, 0.015);            // shin
    rb(leg, 0.115, 0.2, 0.09, 0.025, M.gear, 0, -0.76, -0.015);      // boot upper
    rb(leg, 0.12, 0.095, 0.275, 0.035, M.boot, 0, -0.892, -0.06);    // boot
    rb(leg, 0.125, 0.035, 0.285, 0.014, M.gear, 0, -0.93, -0.06, 0, 0, 0, 1); // sole
    rb(leg, 0.13, 0.07, 0.03, 0.012, M.accent, 0.0, -0.56, -0.06, 0.1, 0, 0, 1); // strap
  }

  // ---------------- Torso ----------------
  const torso = new THREE.Group(); torso.position.set(0, 0.92, 0); tilt.add(torso);
  rb(torso, 0.33, 0.19, 0.225, 0.055, M.uniform, 0, 0.035, 0);                     // pelvis / trousers
  rb(torso, 0.35, 0.065, 0.24, 0.025, M.gear, 0, 0.105, 0);                       // duty belt
  rb(torso, 0.085, 0.095, 0.055, 0.02, M.pouch, -0.105, 0.095, -0.115);           // belt pouches
  rb(torso, 0.075, 0.08, 0.05, 0.02, M.pouch, 0.01, 0.09, -0.12);
  rb(torso, 0.07, 0.12, 0.1, 0.025, M.gear, 0.165, 0.085, 0.03);                  // dump pouch
  rb(torso, 0.36, 0.26, 0.23, 0.065, M.uniform, 0, 0.235, 0);                     // abdomen
  rb(torso, 0.41, 0.30, 0.255, 0.075, M.uniform, 0, 0.45, 0);                     // chest
  // plate carrier
  rb(torso, 0.335, 0.33, 0.065, 0.028, M.vest, 0, 0.425, -0.145);                 // front plate
  rb(torso, 0.33, 0.36, 0.065, 0.028, M.vest, 0, 0.425, 0.145);                   // back plate
  rb(torso, 0.07, 0.27, 0.30, 0.025, M.vest, -0.185, 0.41, 0);                    // cummerbund L
  rb(torso, 0.07, 0.27, 0.30, 0.025, M.vest, 0.185, 0.41, 0);                     // cummerbund R
  rb(torso, 0.335, 0.05, 0.032, 0.014, M.vest, 0, 0.55, -0.175);                  // upper strap
  rb(torso, 0.072, 0.05, 0.34, 0.022, M.vest, -0.135, 0.598, 0.0, 0.1, 0, 0);     // shoulder strap L
  rb(torso, 0.072, 0.05, 0.34, 0.022, M.vest, 0.135, 0.598, 0.0, 0.1, 0, 0);      // shoulder strap R
  // magazine pouches (three across the front)
  for (let i = 0; i < 3; i++) {
    const px = -0.105 + i * 0.105;
    rb(torso, 0.088, 0.135, 0.06, 0.02, M.pouch, px, 0.315, -0.195, 0.04, 0, 0);
    rb(torso, 0.09, 0.035, 0.065, 0.014, M.vest, px, 0.377, -0.198, 0.04, 0, 0, 1);
    rb(torso, 0.03, 0.085, 0.015, 0.006, M.gear, px, 0.33, -0.226, 0, 0, 0, 1);
  }
  // radio on left cummerbund
  rb(torso, 0.055, 0.135, 0.09, 0.018, M.gear, -0.2, 0.37, -0.01);
  cylY(torso, 0.006, 0.16, M.gear, -0.212, 0.52, 0.01, 7);
  rb(torso, 0.02, 0.03, 0.02, 0.006, M.gear, -0.225, 0.44, -0.035, 0, 0, 0, 1);
  // admin pouch / tourniquet / chemlight
  rb(torso, 0.15, 0.07, 0.035, 0.014, M.pouch, 0, 0.5, -0.185);
  rb(torso, 0.032, 0.11, 0.03, 0.01, M.accent, 0.145, 0.23, -0.13, 0, 0, 0.25, 1);
  // hydration / back panel
  rb(torso, 0.25, 0.26, 0.085, 0.035, M.pouch, 0, 0.44, 0.19);
  rb(torso, 0.16, 0.07, 0.03, 0.012, M.vest, 0, 0.34, 0.225, 0, 0, 0, 1);

  // red IFF strobe on right shoulder (per-enemy material so it can blink)
  const strobeMat = new THREE.MeshBasicMaterial({ color: 0x4a0906, toneMapped: false });
  rb(torso, 0.04, 0.022, 0.06, 0.008, strobeMat, 0.15, 0.632, -0.105, 0, 0, 0, 1);
  rb(torso, 0.028, 0.028, 0.048, 0.008, M.gear, 0.15, 0.625, -0.07, 0, 0, 0, 1);

  // ---------------- Head ----------------
  cylY(torso, 0.058, 0.11, M.balaclava, 0, 0.64, 0, 10);
  const head = new THREE.Group(); head.position.set(0, 0.67, 0); torso.add(head);
  rb(head, 0.185, 0.22, 0.205, 0.078, M.balaclava, 0, 0.065, 0, 0, 0, 0, 3);       // covered head
  rb(head, 0.17, 0.09, 0.075, 0.03, M.balaclava, 0, 0.005, -0.085);               // neck gaiter
  // goggles
  rb(head, 0.19, 0.076, 0.045, 0.024, M.gear, 0, 0.10, -0.083);
  rb(head, 0.16, 0.05, 0.022, 0.014, M.goggle, 0, 0.102, -0.11);
  rb(head, 0.028, 0.036, 0.02, 0.008, M.gear, 0, 0.102, -0.118, 0, 0, 0, 1);
  // high-cut helmet
  rb(head, 0.235, 0.135, 0.26, 0.068, M.helmet, 0, 0.178, 0.006, 0, 0, 0, 3);
  rb(head, 0.21, 0.04, 0.075, 0.02, M.helmet, 0, 0.14, -0.118);                   // front lip
  rb(head, 0.026, 0.04, 0.14, 0.01, M.gear, -0.123, 0.148, 0.0);                  // side rail L
  rb(head, 0.026, 0.04, 0.14, 0.01, M.gear, 0.123, 0.148, 0.0);                   // side rail R
  rb(head, 0.06, 0.05, 0.034, 0.012, M.gear, 0, 0.19, -0.13);                     // NVG shroud
  rb(head, 0.032, 0.035, 0.03, 0.008, M.gear, 0, 0.196, -0.148, 0, 0, 0, 1);
  // headset
  cylX(head, 0.056, 0.045, M.gear, -0.12, 0.068, 0.012, 14);
  cylX(head, 0.056, 0.045, M.gear, 0.12, 0.068, 0.012, 14);
  rb(head, 0.025, 0.04, 0.09, 0.012, M.gear, -0.105, 0.145, 0.02, 0.25, 0, 0.2, 1);
  limb(head, [-0.108, 0.045, -0.02], [-0.03, -0.015, -0.105], 0.006, M.gear);
  rb(head, 0.03, 0.018, 0.035, 0.008, M.gear, -0.025, -0.015, -0.108, 0, 0, 0, 1);
  // helmet strobe
  rb(head, 0.05, 0.02, 0.065, 0.008, M.gear, 0.075, 0.245, 0.055, 0, 0, 0, 1);
  rb(head, 0.032, 0.022, 0.04, 0.008, strobeMat, 0.075, 0.257, 0.055, 0, 0, 0, 1);
  // goggles retention strap
  rb(head, 0.2, 0.03, 0.24, 0.02, M.gear, 0, 0.103, 0.02, 0, 0, 0, 1);

  // ---------------- Aim group: arms + carbine ----------------
  const aim = new THREE.Group(); aim.position.set(0, 0.585, -0.02); torso.add(aim);
  const gx = 0.06;
  // carbine
  rb(aim, 0.048, 0.075, 0.30, 0.01, M.gun, gx, -0.105, -0.29, 0, 0, 0, 2);       // receiver
  rb(aim, 0.052, 0.058, 0.27, 0.013, M.gunPoly, gx, -0.095, -0.55, 0, 0, 0, 2);   // handguard
  rb(aim, 0.03, 0.014, 0.32, 0.004, M.gun, gx, -0.062, -0.5, 0, 0, 0, 1);         // top rail
  cylZ(aim, 0.011, 0.22, M.gunSteel, gx, -0.085, -0.79, 12);                     // barrel
  cylZ(aim, 0.017, 0.075, M.gun, gx, -0.085, -0.91, 14);                         // muzzle device
  cylZ(aim, 0.0095, 0.01, M.gear, gx, -0.085, -0.951, 10);
  rb(aim, 0.045, 0.075, 0.17, 0.022, M.gunPoly, gx, -0.11, 0.01);                // stock
  rb(aim, 0.05, 0.105, 0.025, 0.01, M.gear, gx, -0.115, 0.1);                    // butt pad
  rb(aim, 0.04, 0.085, 0.055, 0.012, M.gunPoly, gx, -0.175, -0.155, -0.32, 0, 0, 1); // grip
  rb(aim, 0.072, 0.032, 0.14, 0.008, M.gunPoly, gx, -0.026, -0.275);             // optic body
  rb(aim, 0.05, 0.05, 0.08, 0.014, M.gun, gx, -0.012, -0.29, 0, 0, 0, 1);
  const retDot = add(aim, new THREE.CircleGeometry(0.005, 8), M.lights, gx, -0.005, -0.25);
  // magazine
  rb(aim, 0.03, 0.15, 0.068, 0.01, M.mag, gx, -0.215, -0.335, 0.18, 0, 0, 2);
  rb(aim, 0.034, 0.016, 0.075, 0.006, M.gear, gx, -0.288, -0.347, 0.18, 0, 0, 1);
  // weapon light on right rail
  cylZ(aim, 0.016, 0.1, M.gear, gx + 0.042, -0.095, -0.62, 12);
  cylZ(aim, 0.014, 0.006, M.lights, gx + 0.042, -0.095, -0.672, 12);
  // vertical grip
  rb(aim, 0.034, 0.08, 0.04, 0.01, M.gunPoly, gx, -0.158, -0.56, 0.15, 0, 0, 1);
  // arms
  // shoulder pads
  rb(aim, 0.13, 0.13, 0.17, 0.045, M.uniform, -0.225, 0.03, 0.01, 0, 0, 0.18, 2);
  rb(aim, 0.13, 0.13, 0.17, 0.045, M.uniform, 0.225, 0.03, 0.01, 0, 0, -0.18, 2);
  // right arm (fires trigger)
  limb(aim, [0.23, 0.02, 0.02], [0.255, -0.17, -0.09], 0.058, M.uniform);
  limb(aim, [0.255, -0.17, -0.09], [0.085, -0.18, -0.16], 0.05, M.uniform);
  rb(aim, 0.075, 0.07, 0.075, 0.028, M.glove, 0.075, -0.185, -0.165, -0.25, 0, 0, 2);
  rb(aim, 0.05, 0.025, 0.07, 0.012, M.pad, 0.03, -0.145, -0.17, -0.2, 0, 0, 1);
  // left arm (supports handguard)
  limb(aim, [-0.23, 0.02, 0.02], [-0.235, -0.17, -0.27], 0.058, M.uniform);
  limb(aim, [-0.235, -0.17, -0.27], [0.01, -0.15, -0.545], 0.05, M.uniform);
  rb(aim, 0.078, 0.06, 0.105, 0.028, M.glove, 0.012, -0.15, -0.56, 0.1, 0, -0.12, 2);
  rb(aim, 0.065, 0.022, 0.08, 0.01, M.pad, 0.016, -0.118, -0.56, 0, 0, -0.1, 1);
  for (let i = 0; i < 4; i++) rb(aim, 0.024, 0.055, 0.02, 0.01, M.glove, 0.047, -0.12, -0.6 + i * 0.023, 0, 0, 0.2, 1);
  // shoulder patch
  rb(aim, 0.012, 0.07, 0.085, 0.004, M.accent, -0.288, 0.035, 0.01, 0, 0, 0.18, 1);

  // muzzle marker & flash sprite
  const muzzle = new THREE.Object3D(); muzzle.position.set(gx, -0.085, -0.96); aim.add(muzzle);
  const flashMat = new THREE.SpriteMaterial({ map: flashTex, color: 0xffcf8f, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  const flash = new THREE.Sprite(flashMat); flash.position.set(gx, -0.085, -1.0); flash.scale.setScalar(0.62); flash.visible = false; aim.add(flash);
  // weapon light cone beam
  let beam = null;
  if (beamMatTemplate) {
    const beamMat = beamMatTemplate.clone();
    beamMat.uniforms.uSeed.value = rand(100);
    beamMat.uniforms.uIntensity.value = 0.11;
    const geo = new THREE.ConeGeometry(1.25, 8.0, 22, 1, true);
    beam = new THREE.Mesh(geo, beamMat);
    beam.rotation.x = Math.PI / 2;               // apex at +Z (towards muzzle), base forward (-Z)
    beam.position.set(gx + 0.042, -0.095, -0.675 - 4.0);
    beam.renderOrder = 5; beam.frustumCulled = false;
    aim.add(beam);
  }
  // tiny light glow
  const glowMat = new THREE.SpriteMaterial({ map: flashTex, color: 0xb8d6ff, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false });
  const lensGlow = new THREE.Sprite(glowMat); lensGlow.position.set(gx + 0.042, -0.095, -0.69); lensGlow.scale.setScalar(0.22); aim.add(lensGlow);

  root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  flash.castShadow = false;

  return { root, tilt, torso, head, legL, legR, aim, muzzle, flash, flashMat, strobeMat, beam };
}
