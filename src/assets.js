import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export const TEXTURE_DEFS = {
  floor: { id: 'hangar_concrete_floor', res: '2k' },
  wall: { id: 'concrete_wall_008', res: '2k' },
  container: { id: 'container_side', res: '2k' },
  shutter: { id: 'painted_metal_shutter', res: '2k' },
  corrugated: { id: 'corrugated_iron_02', res: '1k' },
  rusty: { id: 'rusty_metal_02', res: '1k' },
  metal: { id: 'metal_plate', res: '1k' },
};

export const MODEL_IDS = [
  'Barrel_01', 'old_military_crate', 'wooden_crate_01', 'wooden_crate_02', 'wooden_military_crate',
  'concrete_road_barrier', 'concrete_road_barrier_02', 'portable_generator', 'hand_truck',
  'steel_frame_shelves_02', 'caged_hanging_light', 'hanging_industrial_lamp', 'cardboard_box_01',
  'plastic_crate_03', 'ammo_box', 'metal_jerrycan_green', 'propane_tank', 'old_tyre',
  'security_camera_01', 'industrial_storage_cart', 'portable_searchlight', 'utility_box_01',
];

export class Assets {
  constructor(renderer) {
    this.renderer = renderer;
    this.maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    this.sets = {};
    this.models = {};
    this.texLoader = new THREE.TextureLoader();
    this.gltfLoader = new GLTFLoader();
  }

  async _loadTex(url, srgb) {
    const t = await this.texLoader.loadAsync(url);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = this.maxAniso;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  }

  async load(onProgress = () => {}) {
    const total = Object.keys(TEXTURE_DEFS).length * 3 + MODEL_IDS.length;
    let done = 0;
    const tick = (label) => { done++; onProgress(done / total, label); };

    const texJobs = Object.entries(TEXTURE_DEFS).map(async ([key, def]) => {
      const base = `./assets/textures/${def.id}`;
      const [map, normalMap, armMap] = await Promise.all([
        this._loadTex(`${base}_diff_${def.res}.jpg`, true).then((t) => { tick(def.id); return t; }),
        this._loadTex(`${base}_nor_${def.res}.jpg`, false).then((t) => { tick(def.id + ' normal'); return t; }),
        this._loadTex(`${base}_arm_${def.res}.jpg`, false).then((t) => { tick(def.id + ' arm'); return t; }),
      ]);
      this.sets[key] = { map, normalMap, armMap, id: def.id, res: def.res };
    });

    const modelJobs = MODEL_IDS.map(async (id) => {
      const gltf = await this.gltfLoader.loadAsync(`./assets/models/${id}/${id}_1k.gltf`);
      const root = gltf.scene;
      root.traverse((o) => {
        if (o.isMesh) {
          o.castShadow = true;
          o.receiveShadow = true;
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          for (const m of mats) {
            if (!m) continue;
            m.envMapIntensity = 0.7;
            if (m.map) m.map.anisotropy = this.maxAniso;
            if (m.normalMap) m.normalMap.anisotropy = this.maxAniso;
          }
        }
      });
      // Normalize: origin at bottom-centre of bounding box.
      root.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(root);
      const center = box.getCenter(new THREE.Vector3());
      const wrap = new THREE.Group();
      const inner = root.clone(true);
      inner.position.set(-center.x, -box.min.y, -center.z);
      wrap.add(inner);
      wrap.userData.size = box.getSize(new THREE.Vector3());
      this.models[id] = wrap;
      tick(id);
    });

    await Promise.all([...texJobs, ...modelJobs]);
  }

  /** Create a fresh clone of a normalized prop (origin at bottom-centre). */
  prop(id) {
    const src = this.models[id];
    if (!src) return null;
    const g = src.clone(true);
    g.userData.size = src.userData.size.clone();
    return g;
  }
}
