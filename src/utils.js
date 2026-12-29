import * as THREE from 'three';

export const TAU = Math.PI * 2;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));
export const rand = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
export const randInt = (a, b) => Math.floor(rand(a, b + 1));
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
export const chance = (p) => Math.random() < p;
export const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
export const easeOut = (t) => 1 - Math.pow(1 - t, 3);
export const easeIn = (t) => t * t * t;

/** Ray vs axis aligned box. Returns distance along ray or -1. */
export function rayAABB(origin, dir, box, maxDist = Infinity) {
  let tmin = 0;
  let tmax = maxDist;
  const axes = ['x', 'y', 'z'];
  for (let i = 0; i < 3; i++) {
    const a = axes[i];
    const o = origin[a];
    const d = dir[a];
    const mn = box.min[a];
    const mx = box.max[a];
    if (Math.abs(d) < 1e-8) {
      if (o < mn || o > mx) return -1;
    } else {
      let t1 = (mn - o) / d;
      let t2 = (mx - o) / d;
      if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
      if (t1 > tmin) tmin = t1;
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return -1;
    }
  }
  return tmin;
}

/** Ray vs sphere, returns distance or -1 */
export function raySphere(origin, dir, center, radius) {
  const ox = origin.x - center.x, oy = origin.y - center.y, oz = origin.z - center.z;
  const b = ox * dir.x + oy * dir.y + oz * dir.z;
  const c = ox * ox + oy * oy + oz * oz - radius * radius;
  const disc = b * b - c;
  if (disc < 0) return -1;
  const s = Math.sqrt(disc);
  const t = -b - s;
  if (t >= 0) return t;
  const t2 = -b + s;
  return t2 >= 0 ? t2 : -1;
}

/** Distance between ray (o + t*d, t in [0,maxT]) and a vertical segment at (px,pz) from y0 to y1. Returns {t, dist} to closest point on ray. */
export function rayVerticalCapsule(origin, dir, px, pz, y0, y1, radius) {
  // Sample-free approximation: closest approach in XZ, then solve vertical fit.
  const ox = origin.x - px, oz = origin.z - pz;
  const dx = dir.x, dz = dir.z;
  const a = dx * dx + dz * dz;
  let t = a > 1e-8 ? -(ox * dx + oz * dz) / a : 0;
  if (t < 0) t = 0;
  // Closest point on vertical segment to ray at parameter t.
  const py = clamp(origin.y + dir.y * t, y0, y1);
  // Refine t for full 3D closest point to that y.
  const dy = origin.y - py;
  const denom = dir.lengthSq() || 1;
  t = clamp(-(ox * dx + dy * dir.y + oz * dz) / denom, 0, Infinity);
  const rx = ox + dir.x * t, ry = origin.y + dir.y * t - clamp(origin.y + dir.y * t, y0, y1), rz = oz + dir.z * t;
  const dist = Math.sqrt(rx * rx + ry * ry + rz * rz);
  return { t, dist, hit: dist <= radius };
}

/** Minimum distance from point to segment AB and the parameter. */
export function closestPointOnSegment(p, a, b) {
  const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z;
  const apx = p.x - a.x, apy = p.y - a.y, apz = p.z - a.z;
  const len2 = abx * abx + aby * aby + abz * abz || 1;
  const t = clamp((apx * abx + apy * aby + apz * abz) / len2, 0, 1);
  return new THREE.Vector3(a.x + abx * t, a.y + aby * t, a.z + abz * t);
}

/** Push a 2D circle (x,z) out of a list of AABBs. Mutates pos. */
export function resolveCircle(pos, radius, feetY, height, colliders, stepHeight = 0.28) {
  for (let iter = 0; iter < 3; iter++) {
    let moved = false;
    for (const c of colliders) {
      if (c.noPlayer) continue;
      // Can we step over it? (small low objects are still solid to avoid clipping)
      if (c.max.y <= feetY + stepHeight) continue;
      if (c.min.y >= feetY + height) continue;
      const minX = c.min.x - radius, maxX = c.max.x + radius;
      const minZ = c.min.z - radius, maxZ = c.max.z + radius;
      if (pos.x > minX && pos.x < maxX && pos.z > minZ && pos.z < maxZ) {
        const dxL = pos.x - minX, dxR = maxX - pos.x;
        const dzL = pos.z - minZ, dzR = maxZ - pos.z;
        const m = Math.min(dxL, dxR, dzL, dzR);
        if (m === dxL) pos.x = minX;
        else if (m === dxR) pos.x = maxX;
        else if (m === dzL) pos.z = minZ;
        else pos.z = maxZ;
        moved = true;
      }
    }
    if (!moved) break;
  }
  return pos;
}

/** Convert an image element to a tinted canvas texture (for container variants). */
export function tintImageToCanvas(img, tintHex, contrast = 1.0, brightness = 1.0) {
  const w = img.width || img.naturalWidth, h = img.height || img.naturalHeight;
  const cv = document.createElement('canvas');
  cv.width = Math.min(w, 1024); cv.height = Math.min(h, 1024);
  const ctx = cv.getContext('2d');
  ctx.drawImage(img, 0, 0, cv.width, cv.height);
  const data = ctx.getImageData(0, 0, cv.width, cv.height);
  const d = data.data;
  const tr = (tintHex >> 16) & 255, tg = (tintHex >> 8) & 255, tb = tintHex & 255;
  const tl = Math.sqrt(0.299 * tr * tr + 0.587 * tg * tg + 0.114 * tb * tb) || 1;
  for (let i = 0; i < d.length; i += 4) {
    const lum = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255;
    const l = Math.pow(clamp(lum * 1.15, 0, 1), contrast) * brightness / (tl / 255);
    d[i] = clamp(tr * l, 0, 255);
    d[i + 1] = clamp(tg * l, 0, 255);
    d[i + 2] = clamp(tb * l, 0, 255);
  }
  ctx.putImageData(data, 0, 0);
  return cv;
}

export function formatTime(sec) {
  const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}
