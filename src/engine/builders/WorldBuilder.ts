import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import {
  COAST_Z,
  getNodeById,
  LANDMARKS,
  RIVER_Z,
  ROAD_SEGMENTS,
  STOPS,
} from '../../gis/teluknagaData';
import type { LandmarkDef } from '../../types/game';
import { REAL_BANTEN_SCHOOLS } from '../../gis/regions';
import {
  createCurbStripeTexture,
  createDirectionSignTexture,
  createHouseFacadeTexture,
  createRoadPbrSet,
  createRoofPbrTexture,
  createRukoFacadeTexture,
  createSignTexture,
  createSpeedSignTexture,
  createTerrainPbrSet,
} from '../pbrTextures';
import { createDisplacedWaterMaterial, createVolumetricConeMaterial } from '../materials';

export interface TrafficLightRig {
  redMat: THREE.MeshStandardMaterial;
  amberMat: THREE.MeshStandardMaterial;
  greenMat: THREE.MeshStandardMaterial;
  phaseOffset: number;
}

export interface WorldRefs {
  group: THREE.Group;
  waterUniforms: Array<{ uTime: { value: number }; uAmp: { value: number } }>;
  lampEmissiveMats: THREE.MeshStandardMaterial[];
  lampCones: THREE.Mesh[];
  volumetricMats: THREE.ShaderMaterial[];
  instancedGroups: THREE.Group;
  reflectors: THREE.Object3D[];
  wetPuddleMeshes: THREE.Mesh[];
  roadMaterials: THREE.MeshStandardMaterial[];
  colliders: Array<{ x: number; z: number; rx: number; rz: number }>;
  stopMarkers: Map<string, THREE.Mesh>;
  trafficLights: TrafficLightRig[];
  terrainMat: THREE.MeshStandardMaterial;
}

function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function isNearAnyRoad(x: number, z: number, margin: number): boolean {
  for (const seg of ROAD_SEGMENTS) {
    const a = getNodeById(seg.from);
    const b = getNodeById(seg.to);
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const lenSq = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / lenSq));
    const px = a.x + t * dx;
    const pz = a.z + t * dz;
    if (Math.hypot(x - px, z - pz) < seg.width * 0.5 + margin) return true;
  }
  return false;
}

function isNearLandmark(x: number, z: number, margin: number): boolean {
  for (const lm of LANDMARKS) {
    if (Math.hypot(x - lm.x, z - lm.z) < margin) return true;
  }
  return false;
}

export function buildTeluknagaWorld(
  anisotropy: number,
  isSoftwareGl: boolean
): WorldRefs {
  const group = new THREE.Group();
  group.name = 'teluknaga_world';

  const waterUniforms: Array<{ uTime: { value: number }; uAmp: { value: number } }> = [];
  const lampEmissiveMats: THREE.MeshStandardMaterial[] = [];
  const lampCones: THREE.Mesh[] = [];
  const volumetricMats: THREE.ShaderMaterial[] = [];
  const reflectors: THREE.Object3D[] = [];
  const wetPuddleMeshes: THREE.Mesh[] = [];
  const roadMaterials: THREE.MeshStandardMaterial[] = [];
  const colliders: Array<{ x: number; z: number; rx: number; rz: number }> = [];
  const stopMarkers = new Map<string, THREE.Mesh>();
  const trafficLights: TrafficLightRig[] = [];

  const rand = seededRand(202612);

  // ── 1. Natural Displaced Terrain (expanded 2200×2200m open world) ─────────
  const terrainPbr = createTerrainPbrSet(anisotropy);
  const terrainGeo = new THREE.PlaneGeometry(2200, 2200, 108, 108);
  terrainGeo.rotateX(-Math.PI / 2);
  const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vz = posAttr.getZ(i);
    let vy = 0;
    if (Math.abs(vz - RIVER_Z) < 16) {
      vy = -1.65 * Math.cos(((vz - RIVER_Z) / 16) * (Math.PI / 2));
    }
    if (vz < COAST_Z) {
      vy = Math.max(-3.5, -(COAST_Z - vz) * 0.08);
    }
    const dist = Math.hypot(vx, vz);
    if (dist > 640 && vz > COAST_Z + 10) {
      vy += Math.min(22, (dist - 640) * 0.04) * (0.6 + 0.4 * Math.sin(vx * 0.015) * Math.cos(vz * 0.012));
    }
    posAttr.setY(i, vy);
  }
  terrainGeo.computeVertexNormals();

  const terrainMat = new THREE.MeshStandardMaterial({
    color: 0x808770, // flatter coastal North Tangerang earthy tone (not lush Java hill grass)
    map: terrainPbr.map,
    normalMap: terrainPbr.normalMap,
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughnessMap: terrainPbr.roughnessMap,
    displacementMap: terrainPbr.displacementMap,
    displacementScale: 0.08,
    roughness: 0.96,
    metalness: 0.0,
  });
  const terrain = new THREE.Mesh(terrainGeo, terrainMat);
  terrain.receiveShadow = true;
  group.add(terrain);

  // ── 1b. Procedural fBM Noise Horizon Mountains & Foothill Forest (Inland E→S→W) ──
  const hash2 = (x: number, z: number): number => {
    const n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
    return n - Math.floor(n);
  };
  const valueNoise = (x: number, z: number): number => {
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    const fx = x - ix;
    const fz = z - iz;
    const ux = fx * fx * (3 - 2 * fx);
    const uz = fz * fz * (3 - 2 * fz);
    const a = hash2(ix, iz);
    const b = hash2(ix + 1, iz);
    const c = hash2(ix, iz + 1);
    const d = hash2(ix + 1, iz + 1);
    return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
  };
  const fbm = (x: number, z: number): number => {
    let val = 0;
    let amp = 0.5;
    let freq = 1.0;
    for (let o = 0; o < 5; o++) {
      val += amp * valueNoise(x * freq, z * freq);
      freq *= 2.04;
      amp *= 0.48;
    }
    return val;
  };

  {
    const segArc = 96;
    const segRad = 22;
    const positions: number[] = [];
    const colors: number[] = [];
    const indices: number[] = [];
    const colValley = new THREE.Color(0x365c3b);
    const colSlope = new THREE.Color(0x4b7444);
    const colCliff = new THREE.Color(0x6e7370);
    const colPeak = new THREE.Color(0x526b5c);
    const tmpC = new THREE.Color();
    const forestSpots: Array<[number, number, number, number]> = [];

    // Curve smoothly from West (-0.08*PI) around South (+0.5*PI) to East (1.08*PI)
    for (let ir = 0; ir <= segRad; ir++) {
      const rv = ir / segRad;
      const radius = 640 + rv * 360;
      // Smooth envelope: rises gently from valley floor, peaks near rv=0.58, drops softly on far side
      const ridgeEnv = Math.sin(rv * Math.PI) * (0.45 + 0.55 * Math.sin(rv * Math.PI * 0.85));
      for (let ia = 0; ia <= segArc; ia++) {
        const av = ia / segArc;
        const theta = -0.14 * Math.PI + av * 1.28 * Math.PI;
        const endFade = Math.sin(av * Math.PI);
        const wx = Math.cos(theta) * radius;
        const wz = Math.sin(theta) * radius + 120; // pushed inland away from north Java Sea coast

        const n1 = fbm(wx * 0.0038 + 3.1, wz * 0.0038 - 1.7);
        const ridge = 1.0 - Math.abs(fbm(wx * 0.0062 - 4.4, wz * 0.0062 + 2.2) * 2.0 - 1.0);
        const erosion = ridge * ridge;
        const coastalFade = Math.max(0, Math.min(1, (wz - (COAST_Z + 110)) / 180));
        const h = (12 + n1 * 92 + erosion * 68) * ridgeEnv * Math.pow(endFade, 0.55) * coastalFade;
        positions.push(wx, Math.max(-0.8, h - 1.2), wz);

        // Organic vertex shading: valley green -> sunlit slope -> exposed rocky cliff -> misty ridge
        const hNorm = Math.min(1, h / 115);
        tmpC.copy(colValley).lerp(colSlope, Math.min(1, hNorm * 1.6));
        if (erosion > 0.52 && hNorm > 0.34) {
          tmpC.lerp(colCliff, Math.min(0.85, (erosion - 0.52) * 2.1));
        }
        if (hNorm > 0.65) {
          tmpC.lerp(colPeak, (hNorm - 0.65) * 1.4);
        }
        colors.push(tmpC.r, tmpC.g, tmpC.b);

        if (rv > 0.06 && rv < 0.42 && h > 1.8 && h < 34 && rand() > 0.68 && forestSpots.length < 220) {
          forestSpots.push([wx, h - 0.9, wz, 5.5 + rand() * 5.2]);
        }
      }
    }
    const stride = segArc + 1;
    for (let ir = 0; ir < segRad; ir++) {
      for (let ia = 0; ia < segArc; ia++) {
        const a = ir * stride + ia;
        const b = a + 1;
        const c = a + stride;
        const d = c + 1;
        indices.push(a, b, c, b, d, c);
      }
    }
    const mtnGeo = new THREE.BufferGeometry();
    mtnGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    mtnGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    mtnGeo.setIndex(indices);
    mtnGeo.computeVertexNormals();
    const mtnMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.96,
      metalness: 0.0,
      fog: true,
    });
    const mtnMesh = new THREE.Mesh(mtnGeo, mtnMat);
    group.add(mtnMesh);

    if (forestSpots.length > 0) {
      const fGeo = new THREE.DodecahedronGeometry(1, 1);
      const fMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.94, metalness: 0.0 });
      const fInst = new THREE.InstancedMesh(fGeo, fMat, forestSpots.length);
      const dObj = new THREE.Object3D();
      const fTints = [0x2a5430, 0x356435, 0x3e6f38, 0x264b33];
      const fCol = new THREE.Color();
      forestSpots.forEach(([fx, fy, fz, fs], i) => {
        dObj.position.set(fx, fy + fs * 0.65, fz);
        dObj.rotation.set(i * 0.3, i * 1.1, 0);
        dObj.scale.set(fs * 1.15, fs * (0.9 + (i % 3) * 0.2), fs * 1.1);
        dObj.updateMatrix();
        fInst.setMatrixAt(i, dObj.matrix);
        fCol.setHex(fTints[i % fTints.length]);
        fInst.setColorAt(i, fCol);
      });
      fInst.instanceMatrix.needsUpdate = true;
      if (fInst.instanceColor) fInst.instanceColor.needsUpdate = true;
      fInst.computeBoundingSphere();
      group.add(fInst);
    }
  }

  const sandMat = new THREE.MeshStandardMaterial({ color: 0xb09a75, roughness: 0.96, metalness: 0.0 });
  const beach = new THREE.Mesh(new THREE.PlaneGeometry(1100, 62), sandMat);
  beach.rotation.x = -Math.PI / 2;
  beach.position.set(0, 0.02, COAST_Z + 14);
  beach.receiveShadow = true;
  group.add(beach);

  // Coastal Tambak / Empang (fishponds) characteristic of Muara, Lemo, Tanjung Burung & Tj. Pasir!
  const tambakWaterMat = new THREE.MeshStandardMaterial({
    color: 0x2a525c,
    roughness: 0.24,
    metalness: 0.25,
  });
  const bundMat = new THREE.MeshStandardMaterial({ color: 0x7c745c, roughness: 0.96 });
  const tambakSpots: Array<[number, number, number, number]> = [
    [-145, -245, 76, 52],
    [-195, -185, 62, 46],
    [118, -225, 78, 48],
    [225, -195, 68, 44],
    [35, -295, 64, 42],
    [-155, -310, 62, 36],
  ];
  for (const [tx, tz, tw, td] of tambakSpots) {
    const pond = new THREE.Mesh(new THREE.PlaneGeometry(tw, td), tambakWaterMat);
    pond.rotation.x = -Math.PI / 2;
    pond.position.set(tx, 0.04, tz);
    const bermN = new THREE.Mesh(new THREE.BoxGeometry(tw + 4, 0.35, 3.2), bundMat);
    bermN.position.set(tx, 0.14, tz - td * 0.5);
    const bermS = bermN.clone();
    bermS.position.set(tx, 0.14, tz + td * 0.5);
    const bermW = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.35, td + 4), bundMat);
    bermW.position.set(tx - tw * 0.5, 0.14, tz);
    const bermE = bermW.clone();
    bermE.position.set(tx + tw * 0.5, 0.14, tz);
    group.add(pond, bermN, bermS, bermW, bermE);
  }

  // Lush Indonesian Rice Paddies (Sawah) in outer southern/eastern/western zones for distinct scenery!
  const sawahColors = [0x6f9442, 0x7ca648, 0x5f8539, 0x4f7852];
  const sawahSpots: Array<[number, number, number, number]> = [
    [215, 185, 58, 44],
    [395, 225, 68, 52],
    [-225, 365, 74, 48],
    [165, 375, 66, 46],
    [-385, 245, 64, 52],
    [385, -18, 62, 46],
    [-395, -85, 60, 44],
    [340, 390, 72, 48],
  ];
  sawahSpots.forEach(([sx, sz, sw, sd], si) => {
    const plot = new THREE.Mesh(
      new THREE.PlaneGeometry(sw, sd),
      new THREE.MeshStandardMaterial({ color: sawahColors[si % sawahColors.length], roughness: 0.72, metalness: 0.08 })
    );
    plot.rotation.x = -Math.PI / 2;
    plot.position.set(sx, 0.045, sz);
    const bund = new THREE.Mesh(new THREE.BoxGeometry(sw + 2, 0.24, 1.4), bundMat);
    bund.position.set(sx, 0.1, sz - sd * 0.5);
    const bund2 = bund.clone();
    bund2.position.z = sz + sd * 0.5;
    group.add(plot, bund, bund2);
  });

  // Distant PIK 2 / Koridor Utara Tangerang Skyline Contrast (east/northeast horizon beyond Dadap & Muara)
  const towerMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.42, metalness: 0.25 });
  const towerGlassMat = new THREE.MeshStandardMaterial({ color: 0x3b6998, roughness: 0.25, metalness: 0.55 });
  const towers: Array<[number, number, number, number, number]> = [
    [615, -190, 28, 96, 24],
    [655, -140, 34, 126, 26],
    [635, -255, 26, 84, 22],
    [690, -210, 30, 112, 24],
    [675, -75, 26, 74, 22],
    [705, -15, 32, 92, 24],
  ];
  for (const [bx, bz, bw, bh, bd] of towers) {
    const body = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), towerMat);
    body.position.set(bx, bh * 0.5, bz);
    const band = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.6, bh * 0.72, bd * 0.7), towerGlassMat);
    band.position.set(bx, bh * 0.52, bz);
    group.add(body, band);
  }

  // ── 2. Displaced Water & Subtle Dark-Tinted Planar Reflection ─────────────
  const seaWater = createDisplacedWaterMaterial(true);
  waterUniforms.push(seaWater.uniforms);
  const seaMesh = new THREE.Mesh(new THREE.PlaneGeometry(2200, 680, 64, 32), seaWater.material);
  seaMesh.rotation.x = -Math.PI / 2;
  seaMesh.position.set(0, -0.32, COAST_Z - 310);
  group.add(seaMesh);

  const riverWater = createDisplacedWaterMaterial(false);
  waterUniforms.push(riverWater.uniforms);
  const riverMesh = new THREE.Mesh(new THREE.PlaneGeometry(2000, 26, 64, 8), riverWater.material);
  riverMesh.rotation.x = -Math.PI / 2;
  riverMesh.position.set(0, -0.45, RIVER_Z);
  group.add(riverMesh);

  if (!isSoftwareGl) {
    try {
      const riverReflector = new Reflector(new THREE.PlaneGeometry(160, 22), {
        clipBias: 0.005,
        textureWidth: 512,
        textureHeight: 512,
        color: 0x3b5364,
      });
      riverReflector.rotation.x = -Math.PI / 2;
      riverReflector.position.set(0, -0.42, RIVER_Z);
      group.add(riverReflector);
      reflectors.push(riverReflector);
    } catch {
      // gracefully skip if unavailable
    }
  }

  // Rain puddles (appear only during rain/storm)
  const puddleMat = new THREE.MeshPhysicalMaterial({
    color: 0x202b38,
    roughness: 0.08,
    metalness: 0.55,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  for (let i = 0; i < 10; i++) {
    const seg = ROAD_SEGMENTS[i % ROAD_SEGMENTS.length];
    const a = getNodeById(seg.from);
    const b = getNodeById(seg.to);
    const puddle = new THREE.Mesh(new THREE.CircleGeometry(3.8 + rand() * 3.0, 16), puddleMat);
    puddle.rotation.x = -Math.PI / 2;
    puddle.position.set((a.x + b.x) * 0.5 + (rand() - 0.5) * 6, 0.145, (a.z + b.z) * 0.5 + (rand() - 0.5) * 6);
    group.add(puddle);
    wetPuddleMeshes.push(puddle);
  }

  // ── 3. Road Network (deep anti-glare charcoal asphalt) ────────────────────
  const pbrAspal = createRoadPbrSet('aspal', anisotropy);
  const pbrBeton = createRoadPbrSet('beton', anisotropy);
  const pbrTambal = createRoadPbrSet('tambalan', anisotropy);
  const curbTex = createCurbStripeTexture(anisotropy);
  const curbMat = new THREE.MeshStandardMaterial({ color: 0xe8edf2, map: curbTex, roughness: 0.84 });
  const railMat = new THREE.MeshStandardMaterial({ color: 0x0369a1, roughness: 0.42, metalness: 0.55 });

  const makeRoadMat = (surface: 'aspal' | 'beton' | 'tambalan', repeatLen: number) => {
    const base = surface === 'aspal' ? pbrAspal : surface === 'beton' ? pbrBeton : pbrTambal;
    const map = base.map.clone();
    const norm = base.normalMap.clone();
    const rough = base.roughnessMap.clone();
    const disp = base.displacementMap.clone();
    [map, norm, rough, disp].forEach((t) => {
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(1, repeatLen);
      t.anisotropy = Math.max(1, anisotropy);
      t.needsUpdate = true;
    });
    const m = new THREE.MeshStandardMaterial({
      color: surface === 'beton' ? 0x9fa6af : 0x626973, // realistic dark road tint!
      map,
      normalMap: norm,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: rough,
      displacementMap: disp,
      displacementScale: 0.04,
      roughness: 0.94,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    roadMaterials.push(m);
    return m;
  };

  for (const seg of ROAD_SEGMENTS) {
    const a = getNodeById(seg.from);
    const b = getNodeById(seg.to);
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    const angle = Math.atan2(dx, dz);

    const segGroup = new THREE.Group();
    segGroup.position.set((a.x + b.x) * 0.5, 0, (a.z + b.z) * 0.5);
    segGroup.rotation.y = angle;

    const roadMat = makeRoadMat(seg.surface, Math.max(1, len / 18));
    const roadMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(seg.width, len + 10, 4, Math.max(4, Math.round(len / 8))),
      roadMat
    );
    roadMesh.rotation.x = -Math.PI / 2;
    roadMesh.position.y = seg.bridge ? 0.34 : 0.11;
    roadMesh.receiveShadow = true;
    segGroup.add(roadMesh);

    if (seg.hasCurb) {
      const curbGeo = new THREE.BoxGeometry(0.46, 0.24, len);
      [-1, 1].forEach((side) => {
        const curb = new THREE.Mesh(curbGeo, curbMat);
        curb.position.set(side * (seg.width * 0.5 + 0.23), 0.14, 0);
        curb.receiveShadow = true;
        segGroup.add(curb);
      });
    }

    if (seg.bridge) {
      const deck = new THREE.Mesh(
        new THREE.BoxGeometry(seg.width + 2.4, 0.42, len * 0.46),
        new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.88 })
      );
      deck.position.y = 0.12;
      segGroup.add(deck);
      [-1, 1].forEach((side) => {
        const rX = side * (seg.width * 0.5 + 0.72);
        const topRail = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.18, len * 0.45), railMat);
        topRail.position.set(rX, 1.32, 0);
        const midRail = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, len * 0.45), railMat);
        midRail.position.set(rX, 0.85, 0);
        segGroup.add(topRail, midRail);
        for (let p = -len * 0.22; p <= len * 0.22; p += 6) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.28, 1.25, 0.28), railMat);
          post.position.set(rX, 0.75, p);
          segGroup.add(post);
        }
      });
    }

    group.add(segGroup);
  }

  // Roundabout ring asphalt
  const roundaboutAsphalt = new THREE.Mesh(new THREE.RingGeometry(11.5, 22, 36), makeRoadMat('aspal', 1));
  roundaboutAsphalt.rotation.x = -Math.PI / 2;
  roundaboutAsphalt.position.y = 0.125;
  roundaboutAsphalt.receiveShadow = true;
  group.add(roundaboutAsphalt);

  // ── 4. Landmarks + Realistic Pertamina-style SPBU Pom Bensin ──────────────
  const roofPbr = createRoofPbrTexture(anisotropy);
  const roofMat = new THREE.MeshStandardMaterial({ map: roofPbr.map, normalMap: roofPbr.normalMap, roughness: 0.82 });

  const buildLandmarkMesh = (lm: LandmarkDef) => {
    const lg = new THREE.Group();
    lg.position.set(lm.x, 0, lm.z);
    lg.rotation.y = lm.rotationY;

    const wallCream = new THREE.MeshStandardMaterial({ color: 0xc8bfa8, roughness: 0.9 });
    const wallBlue = new THREE.MeshStandardMaterial({ color: 0x1e40af, roughness: 0.6 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xcfd6de, roughness: 0.82 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.2, metalness: 0.45 });
    const greenDomeMat = new THREE.MeshStandardMaterial({ color: 0x0f7640, roughness: 0.42, metalness: 0.2 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xd99b16, roughness: 0.3, metalness: 0.78 });

    if (lm.type === 'bundaran') {
      // Bold alternating black-white painted roundabout curb blocks (kanstin bundaran)
      const curbBlk = new THREE.MeshStandardMaterial({ color: 0x161b22, roughness: 0.85 });
      const curbWht = new THREE.MeshStandardMaterial({ color: 0xeef2f6, roughness: 0.82 });
      const blockGeo = new THREE.BoxGeometry(1.52, 0.44, 0.56);
      for (let i = 0; i < 48; i++) {
        const a = (i / 48) * Math.PI * 2;
        const blk = new THREE.Mesh(blockGeo, i % 2 === 0 ? curbWht : curbBlk);
        blk.position.set(Math.cos(a) * 11.4, 0.22, Math.sin(a) * 11.4);
        blk.rotation.y = -a + Math.PI / 2;
        blk.receiveShadow = true;
        lg.add(blk);
      }
      const grass = new THREE.Mesh(new THREE.CylinderGeometry(11.1, 11.1, 0.36, 36), new THREE.MeshStandardMaterial({ color: 0x3b8c42, roughness: 0.92 }));
      grass.position.y = 0.18;
      grass.receiveShadow = true;
      const plinth = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 4.3, 0.95, 24), whiteMat);
      plinth.position.y = 0.72;
      const base = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 3.1, 1.15, 20), whiteMat);
      base.position.y = 1.65;
      lg.add(grass, plinth, base);
      // Crisp tapered A-frame blue & white monument pillars leaning inward to top white collar
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
        const leg = new THREE.Group();
        leg.rotation.y = a;
        const outerRib = new THREE.Mesh(new THREE.BoxGeometry(0.95, 7.6, 0.92), whiteMat);
        outerRib.position.set(0, 5.45, 1.38);
        outerRib.rotation.x = -0.145;
        outerRib.castShadow = true;
        const innerBlue = new THREE.Mesh(new THREE.BoxGeometry(0.66, 7.45, 0.68), wallBlue);
        innerBlue.position.set(0, 5.38, 0.88);
        innerBlue.rotation.x = -0.115;
        innerBlue.castShadow = true;
        leg.add(outerRib, innerBlue);
        lg.add(leg);
      }
      const topCollar = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.38, 0.78, 18), whiteMat);
      topCollar.position.y = 9.05;
      const crownRing = new THREE.Mesh(new THREE.TorusGeometry(1.68, 0.3, 12, 32), goldMat);
      crownRing.position.y = 10.6;
      crownRing.castShadow = true;
      const crownNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.36, 0.85, 10), goldMat);
      crownNeck.position.y = 9.5;
      const spire = new THREE.Mesh(new THREE.ConeGeometry(0.32, 1.65, 10), goldMat);
      spire.position.y = 12.6;
      lg.add(topCollar, crownNeck, crownRing, spire);
      colliders.push({ x: lm.x, z: lm.z, rx: 11.4, rz: 11.4 });
      return lg;
    }

    if (lm.type === 'terminal') {
      const pad = new THREE.Mesh(new THREE.BoxGeometry(16, 0.25, 10), new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.9 }));
      pad.position.y = 0.12;
      const hall = new THREE.Mesh(new THREE.BoxGeometry(14, 4.2, 6.5), wallCream);
      hall.position.set(0, 2.2, -1.2);
      hall.castShadow = true;
      const awning = new THREE.Mesh(new THREE.BoxGeometry(16.6, 0.65, 10.6), roofMat);
      awning.position.set(0, 4.7, 0);
      const signTex = createSignTexture('TERMINAL TELUKNAGA', 'Angkot & Transit Desa', '#1e40af', '#f1f5f9');
      const sign = new THREE.Mesh(new THREE.BoxGeometry(9.2, 1.85, 0.28), new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.55 }));
      sign.position.set(0, 5.2, 5.35);
      lg.add(pad, hall, awning, sign);
      [-6.5, -2.2, 2.2, 6.5].forEach((px) => {
        const col = new THREE.Mesh(new THREE.BoxGeometry(0.42, 4.4, 0.42), wallBlue);
        col.position.set(px, 2.2, 4.2);
        lg.add(col);
      });
      colliders.push({ x: lm.x, z: lm.z, rx: 7.2, rz: 5.2 });
      return lg;
    }

    if (lm.type === 'masjid') {
      const base = new THREE.Mesh(new THREE.BoxGeometry(17.5, 0.5, 17.5), whiteMat);
      base.position.y = 0.25;
      const body = new THREE.Mesh(new THREE.BoxGeometry(13.8, 6.4, 13.8), wallCream);
      body.position.y = 3.45;
      body.castShadow = true;
      const trimBand = new THREE.Mesh(new THREE.BoxGeometry(14.3, 0.65, 14.3), greenDomeMat);
      trimBand.position.y = 6.55;
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(4.65, 4.95, 1.4, 20), wallCream);
      drum.position.y = 7.25;
      const dome = new THREE.Mesh(new THREE.SphereGeometry(4.9, 20, 14, 0, Math.PI * 2, 0, Math.PI / 2), greenDomeMat);
      dome.position.y = 7.8;
      const finial = new THREE.Mesh(new THREE.ConeGeometry(0.28, 2.2, 8), goldMat);
      finial.position.y = 13.6;
      // Front entrance portico & dark arched windows
      const portico = new THREE.Mesh(new THREE.BoxGeometry(5.6, 4.8, 2.4), wallCream);
      portico.position.set(0, 2.65, 7.6);
      const archDoor = new THREE.Mesh(new THREE.BoxGeometry(2.6, 3.2, 0.25), new THREE.MeshStandardMaterial({ color: 0x064e3b, roughness: 0.7 }));
      archDoor.position.set(0, 1.9, 8.75);
      [-3.8, 3.8].forEach((wx) => {
        const win = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.8, 0.2), glassMat);
        win.position.set(wx, 3.6, 6.96);
        lg.add(win);
      });
      // Twin minarets with golden finials (left & right!)
      [-8.2, 8.2].forEach((mx) => {
        const minaret = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 1.08, 16.0, 12), wallCream);
        minaret.position.set(mx, 8.0, 5.8);
        const balc = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.15, 0.45, 12), greenDomeMat);
        balc.position.set(mx, 13.4, 5.8);
        const minDome = new THREE.Mesh(new THREE.SphereGeometry(0.95, 12, 10), greenDomeMat);
        minDome.position.set(mx, 16.2, 5.8);
        const mf = new THREE.Mesh(new THREE.ConeGeometry(0.14, 1.3, 6), goldMat);
        mf.position.set(mx, 17.6, 5.8);
        lg.add(minaret, balc, minDome, mf);
      });
      const signTex = createSignTexture('MASJID AGUNG', 'TELUKNAGA', '#065f46', '#fde047', '#ffffff', 384, 80);
      const sign = new THREE.Mesh(new THREE.BoxGeometry(6.8, 1.1, 0.22), new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.5 }));
      sign.position.set(0, 5.5, 8.85);
      lg.add(base, body, trimBand, drum, dome, finial, portico, archDoor, sign);
      colliders.push({ x: lm.x, z: lm.z, rx: 8.8, rz: 8.8 });
      return lg;
    }

    if (lm.type === 'kecamatan') {
      const blueTrimMat = new THREE.MeshStandardMaterial({ color: 0x1e40af, roughness: 0.55 });
      const body = new THREE.Mesh(new THREE.BoxGeometry(17.5, 7.6, 9.8), whiteMat);
      body.position.y = 3.8;
      body.castShadow = true;
      const bandMid = new THREE.Mesh(new THREE.BoxGeometry(17.8, 0.45, 10.2), blueTrimMat);
      bandMid.position.y = 3.95;
      const balcony = new THREE.Mesh(new THREE.BoxGeometry(8.8, 0.9, 1.8), new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.65 }));
      balcony.position.set(0, 4.4, 5.6);
      [-5.6, -2.8, 2.8, 5.6].forEach((px) => {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 7.4, 10), whiteMat);
        col.position.set(px, 3.7, 5.55);
        lg.add(col);
      });
      const winTop = new THREE.Mesh(new THREE.BoxGeometry(14.6, 1.5, 0.16), glassMat);
      winTop.position.set(0, 5.8, 4.95);
      const winBot = new THREE.Mesh(new THREE.BoxGeometry(14.6, 1.4, 0.16), glassMat);
      winBot.position.set(0, 2.2, 4.95);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(12.2, 3.8, 4), new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.82 }));
      roof.position.y = 9.5;
      roof.rotation.y = Math.PI / 4;
      roof.scale.set(1.18, 1, 0.72);
      const signTex = createSignTexture('KANTOR KECAMATAN', 'TELUKNAGA • KAB. TANGERANG', '#1e3a8a', '#f8fafc');
      const sign = new THREE.Mesh(new THREE.BoxGeometry(9.8, 1.65, 0.25), new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.52 }));
      sign.position.set(0, 7.4, 5.15);
      const flagPole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 8.2, 8), new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.85, roughness: 0.28 }));
      flagPole.position.set(0, 4.1, 8.0);
      const flagR = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.58, 0.05), new THREE.MeshStandardMaterial({ color: 0xb91c1c }));
      flagR.position.set(0.95, 7.65, 8.0);
      const flagW = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.58, 0.05), whiteMat);
      flagW.position.set(0.95, 7.07, 8.0);
      lg.add(body, bandMid, balcony, winTop, winBot, roof, sign, flagPole, flagR, flagW);
      colliders.push({ x: lm.x, z: lm.z, rx: 8.8, rz: 5.8 });
      return lg;
    }

    if (lm.type === 'pasar') {
      const hall = new THREE.Mesh(new THREE.BoxGeometry(16.4, 4.8, 11.2), new THREE.MeshStandardMaterial({ color: 0xe6d2a4, roughness: 0.88 }));
      hall.position.y = 2.4;
      hall.castShadow = true;
      // Sloped hipped terracotta market roof (matching reference poster!)
      const r = new THREE.Mesh(new THREE.ConeGeometry(12.2, 3.6, 4), new THREE.MeshStandardMaterial({ color: 0xb4532b, roughness: 0.84 }));
      r.position.y = 6.55;
      r.rotation.y = Math.PI / 4;
      r.scale.set(1.16, 1, 0.82);
      [-5.5, -1.8, 1.8, 5.5].forEach((px) => {
        const pil = new THREE.Mesh(new THREE.BoxGeometry(0.6, 4.8, 0.6), new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.8 }));
        pil.position.set(px, 2.4, 5.8);
        lg.add(pil);
      });
      const signTex = createSignTexture('PASAR TELUKNAGA', 'Pusat Belanja Warga', '#991b1b', '#fef08a');
      const sign = new THREE.Mesh(new THREE.BoxGeometry(8.8, 1.6, 0.25), new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.52 }));
      sign.position.set(0, 4.9, 6.25);
      // Colorful striped market stalls + umbrellas out front
      [[-5.5, 7.6, 0x1d4ed8], [-1.8, 7.8, 0xb91c1c], [2.2, 7.7, 0x15803d], [5.8, 7.5, 0xf59e0b]].forEach(([sx, sz, col]) => {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.8, 6), new THREE.MeshStandardMaterial({ color: 0x475569 }));
        pole.position.set(sx as number, 1.4, sz as number);
        const umb = new THREE.Mesh(new THREE.ConeGeometry(1.75, 0.65, 8), new THREE.MeshStandardMaterial({ color: col as number, roughness: 0.78 }));
        umb.position.set(sx as number, 2.85, sz as number);
        const cart = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.05, 1.05), new THREE.MeshStandardMaterial({ color: 0x7c4a1d, roughness: 0.9 }));
        cart.position.set(sx as number, 0.52, sz as number);
        lg.add(pole, umb, cart);
      });
      lg.add(hall, r, sign);
      colliders.push({ x: lm.x, z: lm.z, rx: 8.5, rz: 6.4 });
      return lg;
    }

    if (lm.type === 'sekolah' || lm.type === 'puskesmas') {
      const isSchool = lm.type === 'sekolah';
      const body = new THREE.Mesh(new THREE.BoxGeometry(16.4, 4.8, 8.8), whiteMat);
      body.position.y = 2.4;
      body.castShadow = true;
      const roofCol = isSchool ? 0xb4532b : 0x0f766e;
      const r = new THREE.Mesh(new THREE.ConeGeometry(11.8, 3.2, 4), new THREE.MeshStandardMaterial({ color: roofCol, roughness: 0.84 }));
      r.position.y = 6.3;
      r.rotation.y = Math.PI / 4;
      r.scale.set(1.18, 1, 0.68);
      const win = new THREE.Mesh(new THREE.BoxGeometry(13.8, 1.65, 0.15), glassMat);
      win.position.set(0, 2.55, 4.45);
      [-5.6, -2.0, 2.0, 5.6].forEach((px) => {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 4.6, 8), whiteMat);
        col.position.set(px, 2.3, 4.95);
        lg.add(col);
      });
      const signTex = isSchool
        ? createSignTexture('SD / SMP / SMA', 'TELUKNAGA • TANGERANG', '#1e40af', '#f1f5f9')
        : createSignTexture('PUSKESMAS', 'TELUKNAGA · UGD 24 JAM', '#0f766e', '#f1f5f9');
      const sign = new THREE.Mesh(new THREE.BoxGeometry(7.6, 1.45, 0.22), new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.5 }));
      sign.position.set(0, 4.65, 5.05);
      if (!isSchool) {
        // Iconic green medical cross emblem (+) on Puskesmas front facade!
        const crossMat = new THREE.MeshStandardMaterial({ color: 0x16a34a, emissive: 0x15803d, emissiveIntensity: 0.35, roughness: 0.4 });
        const hBar = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.42, 0.26), crossMat);
        hBar.position.set(-5.6, 4.65, 5.08);
        const vBar = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.4, 0.26), crossMat);
        vBar.position.set(-5.6, 4.65, 5.08);
        lg.add(hBar, vBar);
      }
      lg.add(body, r, win, sign);
      colliders.push({ x: lm.x, z: lm.z, rx: 8.4, rz: 4.8 });
      return lg;
    }

    if (lm.type === 'spbu') {
      // Realistic Indonesian Pertamina-style Gas Station (Pom Bensin)
      const pad = new THREE.Mesh(new THREE.BoxGeometry(18, 0.18, 12), new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.92 }));
      pad.position.y = 0.09;
      const redMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.48, metalness: 0.15 });
      const blueMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.5 });
      const canopy = new THREE.Mesh(new THREE.BoxGeometry(16, 0.9, 10.2), whiteMat);
      canopy.position.y = 5.0;
      canopy.castShadow = true;
      const fascia = new THREE.Mesh(new THREE.BoxGeometry(16.25, 0.55, 10.45), redMat);
      fascia.position.y = 5.38;
      const trimBlue = new THREE.Mesh(new THREE.BoxGeometry(16.28, 0.16, 10.48), blueMat);
      trimBlue.position.y = 4.95;

      const signTex = createSignTexture('POM BENSIN', 'PERTALITE · PERTAMAX · SOLAR', '#b91c1c', '#ffffff');
      const sign = new THREE.Mesh(new THREE.BoxGeometry(8.4, 1.45, 0.22), new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.45 }));
      sign.position.set(0, 5.35, 5.35);

      // Steel canopy pillars + fuel islands with dispenser pumps, screens, and hoses!
      [-5.6, 5.6].forEach((px) => {
        const col = new THREE.Mesh(new THREE.BoxGeometry(0.55, 5.0, 0.55), whiteMat);
        col.position.set(px, 2.5, -2.5);
        const colF = col.clone();
        colF.position.z = 2.5;
        lg.add(col, colF);
        // Physical pillar colliders so player can't drive through canopy posts!
        const island = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.22, 6.2), new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.85 }));
        island.position.set(px * 0.52, 0.2, 0);
        const pump = new THREE.Mesh(new THREE.BoxGeometry(0.88, 1.85, 0.52), redMat);
        pump.position.set(px * 0.52, 1.2, 0);
        const screen = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.44, 0.56), new THREE.MeshStandardMaterial({ color: 0x0f172a, emissive: 0x22c55e, emissiveIntensity: 0.35 }));
        screen.position.set(px * 0.52, 1.56, 0);
        const nozzle = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.45, 0.14), new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.4 }));
        nozzle.position.set(px * 0.52 + 0.5, 1.15, 0);
        lg.add(island, pump, screen, nozzle);
      });

      // Warm overhead canopy downlights glowing automatically at dusk/night/rain!
      const canopyGlowMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, emissive: 0xffe9b5, emissiveIntensity: 0.0, roughness: 0.25 });
      lampEmissiveMats.push(canopyGlowMat);
      [-3.5, 0, 3.5].forEach((cx) => {
        const panel = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.08, 1.2), canopyGlowMat);
        panel.position.set(cx, 4.52, 0);
        lg.add(panel);
      });

      // Price Totem Pylon outside SPBU
      const totem = new THREE.Mesh(new THREE.BoxGeometry(1.3, 5.8, 0.45), redMat);
      totem.position.set(-8.8, 2.9, 5.2);
      const priceTex = createSignTexture('PERTALITE 10.000', 'PERTAMAX 12.950', '#0f172a', '#22c55e', '#f1f5f9', 256, 160);
      const priceBoard = new THREE.Mesh(new THREE.BoxGeometry(1.18, 1.6, 0.48), new THREE.MeshStandardMaterial({ map: priceTex, roughness: 0.45 }));
      priceBoard.position.set(-8.8, 4.2, 5.2);
      lg.add(pad, canopy, fascia, trimBlue, sign, totem, priceBoard);
      // Solid collider for fuel islands (leave drive-through lanes open!)
      colliders.push({ x: lm.x - 2.9, z: lm.z, rx: 0.9, rz: 1.4 });
      colliders.push({ x: lm.x + 2.9, z: lm.z, rx: 0.9, rz: 1.4 });
      return lg;
    }

    if (lm.type === 'pantai') {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.55, 32), new THREE.MeshStandardMaterial({ color: 0x6f5136, roughness: 0.92 }));
      pier.position.set(0, 0.78, -16);
      const seawall = new THREE.Mesh(new THREE.BoxGeometry(58, 1.2, 2.6), new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.92 }));
      seawall.position.set(0, 0.45, 0.8);
      const signTex = createSignTexture('DERMAGA TANJUNG PASIR', 'Penyeberangan Kepulauan Seribu', '#0369a1', '#ffffff');
      const sign = new THREE.Mesh(new THREE.BoxGeometry(7.8, 1.75, 0.24), new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.55 }));
      sign.position.set(0, 3.8, 0.5);
      [-3.5, 3.5].forEach((px) => {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 3.8, 8), new THREE.MeshStandardMaterial({ color: 0x334155 }));
        pole.position.set(px, 1.9, 0.5);
        lg.add(pole);
      });
      // Moored wooden fishing boats (perahu nelayan Tanjung Pasir)
      const hullColors = [0x1d4ed8, 0x0f766e, 0xb91c1c];
      [-8.5, 8.5, -15].forEach((bx, bi) => {
        const boat = new THREE.Group();
        boat.position.set(bx, -0.05, -18 - bi * 5);
        const hull = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.75, 6.2), new THREE.MeshStandardMaterial({ color: hullColors[bi % hullColors.length], roughness: 0.75 }));
        const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.95, 2.1), new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.82 }));
        cabin.position.set(0, 0.8, 0.4);
        const prow = new THREE.Mesh(new THREE.ConeGeometry(1.05, 1.8, 4), new THREE.MeshStandardMaterial({ color: hullColors[bi % hullColors.length], roughness: 0.75 }));
        prow.rotation.x = -Math.PI / 2;
        prow.rotation.y = Math.PI / 4;
        prow.position.set(0, 0.12, -3.9);
        boat.add(hull, cabin, prow);
        lg.add(boat);
      });
      // Beach saung (bamboo gazebos) & colorful umbrellas for coastal atmosphere
      const bambooMat = new THREE.MeshStandardMaterial({ color: 0x8b6b42, roughness: 0.92 });
      const thatchMat = new THREE.MeshStandardMaterial({ color: 0x6f5432, roughness: 0.96 });
      [-14, 14].forEach((gx) => {
        const deck = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.25, 3.0), bambooMat);
        deck.position.set(gx, 0.55, 5.5);
        const roof = new THREE.Mesh(new THREE.ConeGeometry(2.7, 1.5, 4), thatchMat);
        roof.rotation.y = Math.PI / 4;
        roof.position.set(gx, 3.25, 5.5);
        lg.add(deck, roof);
        [[-1.4, -1.2], [1.4, -1.2], [-1.4, 1.2], [1.4, 1.2]].forEach(([px, pz]) => {
          const p = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.3, 5), bambooMat);
          p.position.set(gx + px, 1.65, 5.5 + pz);
          lg.add(p);
        });
      });
      lg.add(pier, seawall, sign);
      return lg;
    }

    // Warung Makan
    const wBody = new THREE.Mesh(new THREE.BoxGeometry(7.2, 3.2, 5.2), new THREE.MeshStandardMaterial({ color: 0xb98552, roughness: 0.9 }));
    wBody.position.y = 1.6;
    const wRoof = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.55, 6.2), roofMat);
    wRoof.position.y = 3.45;
    const wSignTex = createSignTexture('WARUNG MAKAN', 'BAKSO • KOPI • ES TEH', '#7c2d12', '#fef08a');
    const wSign = new THREE.Mesh(new THREE.BoxGeometry(5.6, 1.25, 0.2), new THREE.MeshStandardMaterial({ map: wSignTex, roughness: 0.55 }));
    wSign.position.set(0, 3.55, 3.2);
    const awning = new THREE.Mesh(new THREE.BoxGeometry(7.4, 0.14, 1.8), new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.78 }));
    awning.position.set(0, 2.55, 3.4);
    awning.rotation.x = 0.22;
    lg.add(wBody, wRoof, wSign, awning);
    colliders.push({ x: lm.x, z: lm.z, rx: 3.9, rz: 3.2 });
    return lg;
  };

  for (const lm of LANDMARKS) {
    group.add(buildLandmarkMesh(lm));
  }

  // Verified Real Schools in Kecamatan Teluknaga, Tangerang, Banten (SDN Tegalangus, MIS Hidayaturrohman, YPI Al Hikma Pangkalan, etc.)
  const schWallMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.88 });
  const schAccentMat = new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.72 });
  const flagPoleMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.7, roughness: 0.3 });
  for (const sch of REAL_BANTEN_SCHOOLS) {
    if (sch.id === 'sch_sman1_teluknaga') continue; // already rendered via LANDMARKS
    const sg = new THREE.Group();
    sg.position.set(sch.x, 0, sch.z);
    sg.rotation.y = sch.rotationY;
    const isMadrasah = /MIS|AL HIKMA/i.test(sch.name);
    const body = new THREE.Mesh(new THREE.BoxGeometry(11.5, 4.2, 6.2), schWallMat);
    body.position.y = 2.1;
    const trim = new THREE.Mesh(
      new THREE.BoxGeometry(11.8, 0.5, 6.5),
      isMadrasah ? schAccentMat : new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.7 })
    );
    trim.position.y = 4.35;
    const roof = new THREE.Mesh(new THREE.BoxGeometry(12.2, 0.65, 7.0), new THREE.MeshStandardMaterial({ color: 0x6b4238, roughness: 0.85 }));
    roof.position.y = 4.85;
    const signBg = isMadrasah ? '#065f46' : '#1e3a8a';
    const subText = sch.npsn ? `NPSN ${sch.npsn} • Teluknaga` : 'Teluknaga, Kab. Tangerang';
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(8.2, 1.35, 0.2),
      new THREE.MeshStandardMaterial({ map: createSignTexture(sch.name, subText, signBg, '#ffffff', '#fde047', 384, 80), roughness: 0.52 })
    );
    board.position.set(0, 3.6, 3.3);
    // Red-white Indonesian flagpole (Tiang Bendera Merah Putih)
    const fp = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 6.5, 6), flagPoleMat);
    fp.position.set(-4.6, 3.25, 4.6);
    const redFlag = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.36, 0.04), new THREE.MeshBasicMaterial({ color: 0xdc2626 }));
    redFlag.position.set(-4.05, 6.1, 4.6);
    const whiteFlag = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.36, 0.04), new THREE.MeshBasicMaterial({ color: 0xf8fafc }));
    whiteFlag.position.set(-4.05, 5.74, 4.6);
    sg.add(body, trim, roof, board, fp, redFlag, whiteFlag);
    group.add(sg);
    colliders.push({ x: sch.x, z: sch.z, rx: 6.2, rz: 3.6 });
  }

  // ── 5. Indonesian Traffic Signs & Cycling Traffic Lights (Lampu Merah) ─────
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.72, roughness: 0.4 });
  const addRoadSign = (x: number, z: number, rotY: number, tex: THREE.CanvasTexture, w: number, h: number) => {
    const sg = new THREE.Group();
    sg.position.set(x, 0, z);
    sg.rotation.y = rotY;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 3.8, 8), poleMat);
    pole.position.y = 1.9;
    const board = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.12), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.58 }));
    board.position.y = 3.8;
    sg.add(pole, board);
    group.add(sg);
    colliders.push({ x, z, rx: 0.45, rz: 0.45 });
  };

  addRoadSign(11, -30, 0, createDirectionSignTexture(), 3.8, 2.4);
  addRoadSign(-12, 92, 0, createSignTexture('SELAMAT DATANG', 'Kec. Teluknaga, Tangerang', '#065f46', '#f1f5f9'), 4.4, 2.0);
  addRoadSign(9.5, -18, 0, createSpeedSignTexture(40), 1.25, 1.25);
  addRoadSign(-9.5, 42, Math.PI, createSpeedSignTexture(40), 1.25, 1.25);
  addRoadSign(8.8, -110, 0, createSignTexture('KALI CISADANE', 'JEMBATAN TELUKNAGA', '#ca8a04', '#0f172a', '#0f172a'), 3.0, 1.35);
  addRoadSign(-10.5, 118, Math.PI, createSignTexture('STOP', 'ARAH KAMPUNG MELAYU', '#b91c1c', '#f8fafc'), 1.8, 1.5);
  addRoadSign(-9.2, -310, 0, createSignTexture('TANJUNG PASIR', 'DERMAGA KEP. SERIBU', '#0369a1', '#f8fafc'), 3.2, 1.35);
  addRoadSign(9.5, 250, Math.PI, createSignTexture('BOJONG RENGED', '← BABAKAN ASEM', '#065f46', '#f8fafc'), 3.0, 1.35);
  addRoadSign(18, -11, Math.PI / 2, createSignTexture('ARAH PIK 2', 'DADAP • KOSAMBI →', '#0f172a', '#facc15', '#facc15'), 3.4, 1.45);
  addRoadSign(-11, -68, 0, createSignTexture('JL. RAYA', 'TANJUNG PASIR', '#0369a1', '#f8fafc'), 2.8, 1.3);

  const addTrafficLight = (x: number, z: number, rotY: number, phaseOffset: number) => {
    const tl = new THREE.Group();
    tl.position.set(x, 0, z);
    tl.rotation.y = rotY;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 5.2, 8), poleMat);
    post.position.y = 2.6;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.16, 0.16), poleMat);
    arm.position.set(-1.5, 4.9, 0);
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.55, 0.42), new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.6 }));
    box.position.set(-2.6, 4.75, 0);

    const redMat = new THREE.MeshStandardMaterial({ color: 0x450a0a, emissive: 0xef4444, emissiveIntensity: 0 });
    const amberMat = new THREE.MeshStandardMaterial({ color: 0x451a03, emissive: 0xf59e0b, emissiveIntensity: 0 });
    const greenMat = new THREE.MeshStandardMaterial({ color: 0x052e16, emissive: 0x22c55e, emissiveIntensity: 1.6 });

    const rLamp = new THREE.Mesh(new THREE.CircleGeometry(0.17, 12), redMat);
    rLamp.position.set(-2.6, 5.22, 0.22);
    const aLamp = new THREE.Mesh(new THREE.CircleGeometry(0.17, 12), amberMat);
    aLamp.position.set(-2.6, 4.75, 0.22);
    const gLamp = new THREE.Mesh(new THREE.CircleGeometry(0.17, 12), greenMat);
    gLamp.position.set(-2.6, 4.28, 0.22);

    tl.add(post, arm, box, rLamp, aLamp, gLamp);
    group.add(tl);
    trafficLights.push({ redMat, amberMat, greenMat, phaseOffset });
    colliders.push({ x, z, rx: 0.45, rz: 0.45 });
  };

  addTrafficLight(8.6, -24, 0, 0);
  addTrafficLight(-8.6, 24, Math.PI, Math.PI);
  addTrafficLight(8.6, 122, 0, 1.4);
  addTrafficLight(-8.6, -124, Math.PI, 3.1);

  // Stop / Halte pickup beacons
  const halteBlueMat = new THREE.MeshStandardMaterial({ color: 0x0369a1, roughness: 0.5, metalness: 0.35 });
  for (const st of STOPS) {
    const sg = new THREE.Group();
    sg.position.set(st.x, 0, st.z);
    sg.rotation.y = st.roadAngle;
    if (!st.isFuelStation) {
      const roof = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.16, 1.6), halteBlueMat);
      roof.position.set(2.4, 2.55, 0);
      const p1 = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 2.5, 6), halteBlueMat);
      p1.position.set(1.0, 1.25, 0);
      const p2 = p1.clone();
      p2.position.set(3.8, 1.25, 0);
      sg.add(roof, p1, p2);
    }
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(2.5, 3.3, 28),
      new THREE.MeshBasicMaterial({ color: st.isFuelStation ? 0xf59e0b : 0x22c55e, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.17;
    sg.add(ring);
    stopMarkers.set(st.id, ring);
    group.add(sg);
  }

  // ── 6. Realistic Clustered Trees, Coconut Palms, Rukos & Indonesian Houses ─
  const instancedGroups = new THREE.Group();
  instancedGroups.name = 'instanced_props';
  group.add(instancedGroups);

  const treeTransforms: Array<{ x: number; z: number; s: number; rot: number; tint: number }> = [];
  const palmTransforms: Array<{ x: number; z: number; s: number; rot: number }> = [];
  const houseTransforms: Array<{ x: number; z: number; s: number; rot: number; variant: number }> = [];

  for (let i = 0; i < 680; i++) {
    const x = (rand() - 0.5) * 1120;
    const z = (rand() - 0.5) * 1020 + 40;
    if (z < COAST_Z + 14 || Math.abs(z - RIVER_Z) < 16) continue;
    if (isNearAnyRoad(x, z, 9.5) || isNearLandmark(x, z, 22)) continue;
    if (z < -260 || rand() < 0.24) {
      if (palmTransforms.length < 130) palmTransforms.push({ x, z, s: 0.85 + rand() * 0.45, rot: rand() * Math.PI * 2 });
    } else if (treeTransforms.length < 280) {
      treeTransforms.push({ x, z, s: 0.82 + rand() * 0.52, rot: rand() * Math.PI * 2, tint: rand() });
    }
  }

  for (let i = 0; i < 290; i++) {
    const x = (rand() - 0.5) * 1040;
    const z = (rand() - 0.5) * 940 + 45;
    if (z < COAST_Z + 38 || Math.abs(z - RIVER_Z) < 22) continue;
    if (isNearAnyRoad(x, z, 11.8) || isNearLandmark(x, z, 22)) continue;
    houseTransforms.push({ x, z, s: 0.9 + rand() * 0.28, rot: Math.floor(rand() * 4) * (Math.PI / 2), variant: Math.floor(rand() * 6) });
  }

  const dummy = new THREE.Object3D();
  const colorTmp = new THREE.Color();

  // Multi-cluster tropical shade trees (trunk + 3 organic layered foliage puffs per tree!)
  const trunkInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.22, 0.38, 3.8, 7), new THREE.MeshStandardMaterial({ color: 0x563922, roughness: 0.94 }), treeTransforms.length);
  const crownGeo = new THREE.DodecahedronGeometry(1.9, 1);
  const crownInst = new THREE.InstancedMesh(crownGeo, new THREE.MeshStandardMaterial({ color: 0x356e35, roughness: 0.9 }), treeTransforms.length * 3);
  const treeTints = [0x265e2d, 0x327038, 0x1f5228, 0x417a32, 0x2c663b];
  treeTransforms.forEach((tr, i) => {
    dummy.position.set(tr.x, 1.9 * tr.s, tr.z);
    dummy.rotation.set(0.03, tr.rot, 0.02);
    dummy.scale.set(tr.s, tr.s, tr.s);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(i, dummy.matrix);

    const offsets: Array<[number, number, number, number, number]> = [
      [0, 4.6, 0, 1.15, 0.85],
      [Math.cos(tr.rot) * 1.15, 4.1, Math.sin(tr.rot) * 1.15, 0.86, 0.72],
      [-Math.cos(tr.rot + 0.9) * 1.05, 4.25, -Math.sin(tr.rot + 0.9) * 1.05, 0.82, 0.7],
    ];
    offsets.forEach(([ox, oy, oz, sx, sy], k) => {
      dummy.position.set(tr.x + ox * tr.s, oy * tr.s, tr.z + oz * tr.s);
      dummy.rotation.set(k * 0.4, tr.rot + k * 1.2, k * 0.3);
      dummy.scale.set(tr.s * sx, tr.s * sy, tr.s * sx);
      dummy.updateMatrix();
      const idx = i * 3 + k;
      crownInst.setMatrixAt(idx, dummy.matrix);
      colorTmp.setHex(treeTints[(Math.floor(tr.tint * treeTints.length) + k) % treeTints.length]);
      crownInst.setColorAt(idx, colorTmp);
    });
    colliders.push({ x: tr.x, z: tr.z, rx: 0.9 * tr.s, rz: 0.9 * tr.s });
  });
  trunkInst.instanceMatrix.needsUpdate = true;
  crownInst.instanceMatrix.needsUpdate = true;
  if (crownInst.instanceColor) crownInst.instanceColor.needsUpdate = true;
  crownInst.castShadow = !isSoftwareGl;
  trunkInst.computeBoundingSphere();
  crownInst.computeBoundingSphere();
  instancedGroups.add(trunkInst, crownInst);

  // Curved multi-frond coconut palms (6 drooping fronds radiating from each crown!)
  const palmTrunkInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.15, 0.3, 8.2, 6), new THREE.MeshStandardMaterial({ color: 0x6b4e34, roughness: 0.94 }), palmTransforms.length);
  const frondGeo = new THREE.BoxGeometry(0.68, 0.08, 3.6);
  frondGeo.translate(0, 0, 1.65);
  const palmFrondInst = new THREE.InstancedMesh(frondGeo, new THREE.MeshStandardMaterial({ color: 0x337a36, roughness: 0.86 }), palmTransforms.length * 6);
  palmTransforms.forEach((tr, i) => {
    const leanX = Math.sin(tr.rot) * 0.45;
    const leanZ = Math.cos(tr.rot) * 0.45;
    dummy.position.set(tr.x + leanX * 0.4, 4.1 * tr.s, tr.z + leanZ * 0.4);
    dummy.rotation.set(0.08 * Math.cos(tr.rot), tr.rot, -0.08 * Math.sin(tr.rot));
    dummy.scale.set(tr.s, tr.s, tr.s);
    dummy.updateMatrix();
    palmTrunkInst.setMatrixAt(i, dummy.matrix);

    const topX = tr.x + leanX * tr.s;
    const topY = 8.1 * tr.s;
    const topZ = tr.z + leanZ * tr.s;
    for (let f = 0; f < 6; f++) {
      const ang = tr.rot + (f / 6) * Math.PI * 2;
      dummy.position.set(topX, topY, topZ);
      dummy.rotation.set(0.42 + (f % 2) * 0.14, ang, 0);
      dummy.scale.set(tr.s, tr.s, tr.s * (0.85 + (f % 2) * 0.22));
      dummy.updateMatrix();
      palmFrondInst.setMatrixAt(i * 6 + f, dummy.matrix);
    }
    colliders.push({ x: tr.x, z: tr.z, rx: 0.7 * tr.s, rz: 0.7 * tr.s });
  });
  palmTrunkInst.instanceMatrix.needsUpdate = true;
  palmFrondInst.instanceMatrix.needsUpdate = true;
  palmTrunkInst.computeBoundingSphere();
  palmFrondInst.computeBoundingSphere();
  instancedGroups.add(palmTrunkInst, palmFrondInst);

  // Authentic 2-Story Indonesian RUKO (Rumah Toko) rows lining EVERY district!
  const rukoFacadeMats = [0, 1, 2, 3, 4].map(
    (idx) => new THREE.MeshStandardMaterial({ map: createRukoFacadeTexture(idx, anisotropy), roughness: 0.84 })
  );
  const rukoGlowMat = new THREE.MeshStandardMaterial({ color: 0x262626, emissive: 0xffd27d, emissiveIntensity: 0.0, roughness: 0.35 });
  lampEmissiveMats.push(rukoGlowMat);
  const rukoSideMat = new THREE.MeshStandardMaterial({ color: 0xc2c8cf, roughness: 0.9 });
  const rukoTrimMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.82 });
  const torenMat = new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.5 });

  const addRukoRow = (
    startX: number,
    startZ: number,
    stepX: number,
    stepZ: number,
    count: number,
    rotY: number,
    startIdx: number
  ) => {
    const shopNames: Array<[string, string, string, string]> = [
      ['MINIMARKET', 'BUKA 24 JAM', '#b91c1c', '#fef08a'],
      ['BENGKEL MOTOR', 'TAMBAL BAN • OLI', '#1e3a8a', '#f8fafc'],
      ['APOTEK SEHAT', 'TELUKNAGA', '#065f46', '#f8fafc'],
      ['SEAFOOD MUARA', 'IKAN BAKAR • KEPITING', '#0369a1', '#fef08a'],
      ['TOKO BANGUNAN', 'SEMEN • CAT • PIPA', '#9a3412', '#f8fafc'],
      ['LAUNDRY KILOAN', 'CUCI SETRIKA', '#4338ca', '#f8fafc'],
      ['KONTER PULSA', 'KUOTA • TOKEN PLN', '#be185d', '#f8fafc'],
      ['WARUNG PADANG', 'RENDANG • AYAM POP', '#7c2d12', '#fef08a'],
      ['FOTOCOPY & ATK', 'PRINT • LAMINATING', '#0f766e', '#f8fafc'],
      ['BARBERSHOP', 'POTONG RAMBUT PRIA', '#1e293b', '#facc15'],
    ];
    const awningCols = [0x991b1b, 0x1d4ed8, 0x065f46, 0x334155, 0x92400e];

    for (let i = 0; i < count; i++) {
      const rx = startX + stepX * i;
      const rz = startZ + stepZ * i;
      if (isNearLandmark(rx, rz, 14) || isNearAnyRoad(rx, rz, 3.8)) continue;
      const rg = new THREE.Group();
      rg.position.set(rx, 0, rz);
      rg.rotation.y = rotY;
      const fMat = rukoFacadeMats[(startIdx + i) % rukoFacadeMats.length];
      // Multi-material box puts crisp detailed windows/shutters on +Z front face!
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(5.8, 7.0, 7.8),
        [rukoSideMat, rukoSideMat, rukoTrimMat, rukoTrimMat, fMat, rukoSideMat]
      );
      body.position.y = 3.5;
      body.castShadow = !isSoftwareGl && i % 2 === 0;
      const parapet = new THREE.Mesh(new THREE.BoxGeometry(6.05, 0.6, 8.15), rukoTrimMat);
      parapet.position.y = 7.15;
      // Slanted corrugated zinc awning + side concrete fin divider
      const awning = new THREE.Mesh(
        new THREE.BoxGeometry(5.75, 0.14, 1.9),
        new THREE.MeshStandardMaterial({ color: awningCols[(startIdx + i) % awningCols.length], roughness: 0.72 })
      );
      awning.position.set(0, 3.25, 4.75);
      awning.rotation.x = 0.22;
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.18, 6.8, 0.55), rukoTrimMat);
      fin.position.set(-2.92, 3.4, 4.0);
      // Warm night-glowing storefront lamp bar under awning
      const storeLight = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.16, 0.22), rukoGlowMat);
      storeLight.position.set(0, 2.95, 4.08);
      // Rooftop orange Indonesian water tank (toren air)
      if ((startIdx + i) % 2 === 0) {
        const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 1.15, 8), torenMat);
        tank.position.set(1.3, 7.95, -1.6);
        rg.add(tank);
      }
      const [title, sub, bg, fg] = shopNames[(startIdx + i) % shopNames.length];
      const sign = new THREE.Mesh(
        new THREE.BoxGeometry(5.4, 1.1, 0.18),
        new THREE.MeshStandardMaterial({ map: createSignTexture(title, sub, bg, fg, fg, 256, 72), roughness: 0.52 })
      );
      sign.position.set(0, 3.85, 4.08);
      rg.add(body, parapet, awning, fin, storeLight, sign);
      group.add(rg);
      colliders.push({ x: rx, z: rz, rx: 3.5, rz: 4.2 });
    }
  };

  // Town center & commercial corridors in EVERY district across the expanded map!
  addRukoRow(-16.5, -108, 0, 6.2, 5, Math.PI / 2, 0);
  addRukoRow(16.5, -102, 0, 6.2, 5, -Math.PI / 2, 3);
  addRukoRow(16.5, 28, 0, 6.2, 5, -Math.PI / 2, 5);
  addRukoRow(-16.5, 62, 0, 6.2, 4, Math.PI / 2, 1);
  addRukoRow(26, -16.5, 6.2, 0, 5, 0, 2);
  addRukoRow(-46, 16.5, 6.2, 0, 5, Math.PI, 4);
  // Bojong Renged & Babakan Asem
  addRukoRow(-102, 266, 6.4, 0, 4, Math.PI, 6);
  addRukoRow(36, 266, 6.4, 0, 4, Math.PI, 1);
  // Kebon Cau & Lemo
  addRukoRow(136, 118, 0, 6.4, 4, Math.PI / 2, 7);
  addRukoRow(296, 10, 0, 6.4, 4, Math.PI / 2, 3);
  // Pangkalan & Tanjung Pasir
  addRukoRow(-284, 152, 6.4, 0, 4, 0, 2);
  addRukoRow(-66, -310, 0, 6.4, 4, Math.PI / 2, 3);
  // Expanded Outer Districts: Dadap, Sepatan, Pakuhaji, Salembaran!
  addRukoRow(464, 48, 0, 6.4, 5, Math.PI / 2, 0);
  addRukoRow(22, 434, 6.4, 0, 5, 0, 4);
  addRukoRow(-444, -8, 0, 6.4, 4, Math.PI / 2, 8);
  addRukoRow(442, 316, 6.4, 0, 3, Math.PI, 9);

  // Realistic Indonesian Residential Houses (textured plaster facades + pitched genteng/slate roofs + porch + fence!)
  const houseFacadeMats = [0, 1, 2, 3, 4, 5].map(
    (idx) => new THREE.MeshStandardMaterial({ map: createHouseFacadeTexture(idx, anisotropy), roughness: 0.88 })
  );
  const houseSideWallMat = new THREE.MeshStandardMaterial({ color: 0xcfc8bc, roughness: 0.92 });
  const houseRoofGeo = new THREE.ConeGeometry(5.6, 2.35, 4);
  houseRoofGeo.rotateY(Math.PI / 4);
  houseRoofGeo.scale(1.12, 1, 1.0);
  const houseRoofs = new THREE.InstancedMesh(
    houseRoofGeo,
    new THREE.MeshStandardMaterial({ color: 0xffffff, map: roofPbr.map, normalMap: roofPbr.normalMap, roughness: 0.82 }),
    houseTransforms.length
  );
  const houseWalls = new THREE.InstancedMesh(
    new THREE.BoxGeometry(7.2, 3.6, 6.6),
    [houseSideWallMat, houseSideWallMat, houseSideWallMat, houseSideWallMat, houseFacadeMats[0], houseSideWallMat],
    houseTransforms.length
  );
  const fenceGeo = new THREE.BoxGeometry(7.4, 1.15, 0.25);
  const fenceInst = new THREE.InstancedMesh(
    fenceGeo,
    new THREE.MeshStandardMaterial({ color: 0x7c7468, roughness: 0.92 }),
    houseTransforms.length
  );
  const winGlowGeo = new THREE.PlaneGeometry(1.15, 0.85);
  const winGlowMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, emissive: 0xffd27d, emissiveIntensity: 0.0, roughness: 0.35 });
  lampEmissiveMats.push(winGlowMat);
  const houseWinGlows = new THREE.InstancedMesh(winGlowGeo, winGlowMat, houseTransforms.length);

  // Authentic Indonesian roof colors: terracotta genteng, dark clay, slate zinc, mossy green
  const roofTintPalette = [0x9e4b32, 0x85402c, 0x4b5563, 0x6f402a, 0x3b5266, 0x5c3d2e];
  const wallTints = [0xe8e2d6, 0xdce3d8, 0xe4d7cc, 0xd4dfe8, 0xe8dfc8, 0xe0d1cf];

  houseTransforms.forEach((tr, i) => {
    const isTwoStory = i % 4 === 0;
    const hScaleY = isTwoStory ? 1.72 : 1.0;
    const wallH = 3.6 * hScaleY * tr.s;
    dummy.position.set(tr.x, wallH * 0.5, tr.z);
    dummy.rotation.set(0, tr.rot, 0);
    dummy.scale.set(tr.s, tr.s * hScaleY, tr.s);
    dummy.updateMatrix();
    houseWalls.setMatrixAt(i, dummy.matrix);
    colorTmp.setHex(wallTints[tr.variant % wallTints.length]);
    houseWalls.setColorAt(i, colorTmp);

    // Pitched hip roof sitting cleanly atop walls with slight overhanging eaves
    dummy.position.set(tr.x, wallH + 1.12 * tr.s, tr.z);
    dummy.rotation.set(0, tr.rot, 0);
    dummy.scale.set(tr.s * 1.04, tr.s, tr.s * 1.04);
    dummy.updateMatrix();
    houseRoofs.setMatrixAt(i, dummy.matrix);
    colorTmp.setHex(roofTintPalette[i % roofTintPalette.length]);
    houseRoofs.setColorAt(i, colorTmp);

    // Front yard low concrete fence (pagar rumah)
    const fx = Math.sin(tr.rot) * 4.4 * tr.s;
    const fz = Math.cos(tr.rot) * 4.4 * tr.s;
    dummy.position.set(tr.x + fx, 0.58 * tr.s, tr.z + fz);
    dummy.rotation.set(0, tr.rot, 0);
    dummy.scale.set(tr.s, tr.s, tr.s);
    dummy.updateMatrix();
    fenceInst.setMatrixAt(i, dummy.matrix);

    // Warm glowing front window decal facing outward (+Z local) for dusk/night life!
    const wx = Math.sin(tr.rot) * 3.36 * tr.s;
    const wz = Math.cos(tr.rot) * 3.36 * tr.s;
    dummy.position.set(tr.x + wx, (isTwoStory ? 4.4 : 1.78) * tr.s, tr.z + wz);
    dummy.rotation.set(0, tr.rot, 0);
    dummy.scale.set(tr.s, tr.s, 1);
    dummy.updateMatrix();
    houseWinGlows.setMatrixAt(i, dummy.matrix);

    colliders.push({ x: tr.x, z: tr.z, rx: 3.9 * tr.s, rz: 3.7 * tr.s });
  });
  [houseWalls, houseRoofs, fenceInst, houseWinGlows].forEach((inst) => {
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
  });
  if (houseWalls.instanceColor) houseWalls.instanceColor.needsUpdate = true;
  if (houseRoofs.instanceColor) houseRoofs.instanceColor.needsUpdate = true;
  houseWalls.receiveShadow = true;
  houseRoofs.castShadow = !isSoftwareGl;
  instancedGroups.add(houseWalls, houseRoofs, fenceInst, houseWinGlows);

  // Also add ~12 bespoke hero textured residential houses right near Pasar Anyar / Teluknaga / Bojong!
  const heroHouseSpots: Array<[number, number, number, number]> = [
    [-26, 68, Math.PI / 2, 0],
    [-26, 80, Math.PI / 2, 1],
    [28, 86, -Math.PI / 2, 2],
    [28, 100, -Math.PI / 2, 3],
    [-34, -84, Math.PI / 2, 4],
    [36, -64, -Math.PI / 2, 5],
    [-124, 244, 0, 1],
    [74, 250, 0, 2],
  ];
  for (const [hx, hz, hrot, hv] of heroHouseSpots) {
    if (isNearAnyRoad(hx, hz, 6.2) || isNearLandmark(hx, hz, 12)) continue;
    const hg = new THREE.Group();
    hg.position.set(hx, 0, hz);
    hg.rotation.y = hrot;
    const walls = new THREE.Mesh(
      new THREE.BoxGeometry(7.2, 3.6, 6.4),
      [houseSideWallMat, houseSideWallMat, houseSideWallMat, houseSideWallMat, houseFacadeMats[hv % houseFacadeMats.length], houseSideWallMat]
    );
    walls.position.y = 1.8;
    const roof = new THREE.Mesh(
      houseRoofGeo,
      new THREE.MeshStandardMaterial({ color: roofTintPalette[hv % roofTintPalette.length], map: roofPbr.map, roughness: 0.82 })
    );
    roof.position.y = 4.65;
    const porch = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.14, 1.8), new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.78 }));
    porch.position.set(0, 2.75, 3.9);
    const colL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.7, 0.24), houseSideWallMat);
    colL.position.set(-1.95, 1.35, 4.6);
    const colR = colL.clone();
    colR.position.x = 1.95;
    hg.add(walls, roof, porch, colL, colR);
    group.add(hg);
    colliders.push({ x: hx, z: hz, rx: 3.9, rz: 3.8 });
  }

  // Icon Alfamart-style Minimarket corner shop right off Bundaran northeast vista!
  {
    const mg = new THREE.Group();
    mg.position.set(22, 0, -28);
    mg.rotation.y = -Math.PI / 4;
    const mBody = new THREE.Mesh(new THREE.BoxGeometry(10.5, 5.2, 7.2), new THREE.MeshStandardMaterial({ color: 0xeef2f6, roughness: 0.85 }));
    mBody.position.y = 2.6;
    mBody.castShadow = !isSoftwareGl;
    const mRed = new THREE.Mesh(new THREE.BoxGeometry(10.7, 0.72, 7.4), new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.55 }));
    mRed.position.y = 4.95;
    const mYellow = new THREE.Mesh(new THREE.BoxGeometry(10.72, 0.22, 7.42), new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.5 }));
    mYellow.position.y = 4.48;
    const mBlue = new THREE.Mesh(new THREE.BoxGeometry(10.72, 0.24, 7.42), new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.55 }));
    mBlue.position.y = 4.24;
    const mSign = new THREE.Mesh(
      new THREE.BoxGeometry(6.8, 1.15, 0.22),
      new THREE.MeshStandardMaterial({ map: createSignTexture('Alfamart', 'Belanja Puas · Harga Pas', '#dc2626', '#fef08a', '#ffffff', 384, 96), roughness: 0.42 })
    );
    mSign.position.set(0, 4.95, 3.8);
    const mGlass = new THREE.Mesh(new THREE.BoxGeometry(7.2, 2.55, 0.14), new THREE.MeshStandardMaterial({ color: 0x162b3d, roughness: 0.16, metalness: 0.55 }));
    mGlass.position.set(0, 1.32, 3.65);
    const mGlow = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.16, 0.25), rukoGlowMat);
    mGlow.position.set(0, 3.05, 3.92);
    mg.add(mBody, mRed, mYellow, mBlue, mSign, mGlass, mGlow);
    group.add(mg);
    colliders.push({ x: 22, z: -28, rx: 5.8, rz: 4.5 });
  }

  // Roadside lush leafy shrubs / bushes (tanaman semak) flanking boulevard verges & Bundaran!
  const bushSpots: Array<[number, number, number]> = [];
  for (let bz = 18; bz <= 98; bz += 9.5) {
    bushSpots.push([-10.2 - rand() * 1.4, bz, 0.7 + rand() * 0.45]);
    bushSpots.push([10.2 + rand() * 1.4, bz, 0.7 + rand() * 0.45]);
  }
  for (let bz = -98; bz <= -18; bz += 10.5) {
    bushSpots.push([-10.2 - rand() * 1.4, bz, 0.72 + rand() * 0.45]);
    bushSpots.push([10.2 + rand() * 1.4, bz, 0.72 + rand() * 0.45]);
  }
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    bushSpots.push([Math.cos(a) * 9.4, Math.sin(a) * 9.4, 0.55 + rand() * 0.35]);
  }
  const bushGeo = new THREE.DodecahedronGeometry(0.92, 1);
  const bushMat = new THREE.MeshStandardMaterial({ color: 0x357a34, roughness: 0.92 });
  const bushInst = new THREE.InstancedMesh(bushGeo, bushMat, bushSpots.length);
  const bushTints = [0x2a692b, 0x3a8238, 0x458b32, 0x2f7539];
  bushSpots.forEach(([bx, bz, bs], i) => {
    dummy.position.set(bx, 0.42 * bs + (Math.hypot(bx, bz) < 10 ? 0.32 : 0.08), bz);
    dummy.rotation.set(i * 0.5, i * 1.1, 0);
    dummy.scale.set(bs * 1.25, bs * 0.72, bs * 1.15);
    dummy.updateMatrix();
    bushInst.setMatrixAt(i, dummy.matrix);
    colorTmp.setHex(bushTints[i % bushTints.length]);
    bushInst.setColorAt(i, colorTmp);
  });
  bushInst.instanceMatrix.needsUpdate = true;
  if (bushInst.instanceColor) bushInst.instanceColor.needsUpdate = true;
  bushInst.castShadow = !isSoftwareGl;
  bushInst.computeBoundingSphere();
  instancedGroups.add(bushInst);

  // Colorful tropical flowers (bougainvillea pink, yellow, coral-orange) around Bundaran & boulevard!
  const flowerSpots: Array<[number, number, number]> = [];
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2 + 0.15;
    flowerSpots.push([Math.cos(a) * 8.4, Math.sin(a) * 8.4, i]);
  }
  for (let fz = -62; fz <= 62; fz += 15.5) {
    if (Math.abs(fz) < 16) continue;
    flowerSpots.push([-10.4, fz, fz + 3]);
    flowerSpots.push([10.4, fz, fz + 7]);
  }
  const flowerColors = [0xec4899, 0xfacc15, 0xf97316, 0xa855f7];
  const flGeo = new THREE.DodecahedronGeometry(0.42, 0);
  const flMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 });
  const flInst = new THREE.InstancedMesh(flGeo, flMat, flowerSpots.length);
  flowerSpots.forEach(([fx, fz, seed], i) => {
    dummy.position.set(fx, 0.5 + (Math.hypot(fx, fz) < 10 ? 0.34 : 0.08), fz);
    dummy.rotation.set(i * 0.4, i * 1.2, 0);
    dummy.scale.set(1.25, 0.72, 1.15);
    dummy.updateMatrix();
    flInst.setMatrixAt(i, dummy.matrix);
    colorTmp.setHex(flowerColors[Math.abs(Math.floor(seed)) % flowerColors.length]);
    flInst.setColorAt(i, colorTmp);
  });
  flInst.instanceMatrix.needsUpdate = true;
  if (flInst.instanceColor) flInst.instanceColor.needsUpdate = true;
  instancedGroups.add(flInst);

  // Authentic Teluknaga Street Props: Traffic cones, striped barricades, gerobak pushcarts, drums, crates, trash bins & benches!
  const coneOrange = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.5 });
  const coneWhite = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45 });
  const addCone = (x: number, z: number) => {
    const cg = new THREE.Group();
    cg.position.set(x, 0.14, z);
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.06, 0.46), new THREE.MeshStandardMaterial({ color: 0x1e293b }));
    const body = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.72, 8), coneOrange);
    body.position.y = 0.39;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 0.14, 8), coneWhite);
    band.position.y = 0.48;
    cg.add(base, body, band);
    group.add(cg);
  };
  [[9.2, -16], [9.2, -14.2], [-9.2, 16], [-9.2, 18], [9.4, 58], [-9.4, 62]].forEach(([x, z]) => addCone(x, z));

  const addBarricade = (x: number, z: number, rotY = 0) => {
    const bg = new THREE.Group();
    bg.position.set(x, 0.14, z);
    bg.rotation.y = rotY;
    const legMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7 });
    const l1 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.9, 0.55), legMat);
    l1.position.set(-0.95, 0.45, 0);
    const l2 = l1.clone();
    l2.position.x = 0.95;
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(2.2, 0.48, 0.12),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.55 })
    );
    board.position.set(0, 0.85, 0);
    [-0.75, 0, 0.75].forEach((sx) => {
      const st = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.5, 0.14), legMat);
      st.position.set(sx, 0.85, 0);
      st.rotation.z = 0.32;
      bg.add(st);
    });
    bg.add(l1, l2, board);
    group.add(bg);
  };
  addBarricade(10.6, -15, Math.PI / 2);
  addBarricade(-10.8, 56, Math.PI / 2);

  // Wooden Indonesian gerobak kaki lima pushcarts along Terminal & Pasar
  const addGerobak = (x: number, z: number, rotY: number, awningCol: number) => {
    const gg = new THREE.Group();
    gg.position.set(x, 0.14, z);
    gg.rotation.y = rotY;
    const wood = new THREE.MeshStandardMaterial({ color: 0x8b5a2b, roughness: 0.88 });
    const awMat = new THREE.MeshStandardMaterial({ color: awningCol, roughness: 0.76 });
    const box = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.9, 0.88), wood);
    box.position.y = 0.88;
    const top = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.12, 1.25), awMat);
    top.position.y = 2.02;
    top.rotation.x = 0.12;
    [[-0.7, -0.36], [0.7, -0.36], [-0.7, 0.36], [0.7, 0.36]].forEach(([px, pz]) => {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.8, 0.06), wood);
      p.position.set(px, 1.62, pz);
      gg.add(p);
    });
    [-0.56, 0.56].forEach((wx) => {
      const wh = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.04, 6, 12), new THREE.MeshStandardMaterial({ color: 0x1e293b }));
      wh.rotation.y = Math.PI / 2;
      wh.position.set(wx, 0.36, 0.38);
      gg.add(wh);
    });
    gg.add(box, top);
    group.add(gg);
  };
  addGerobak(13.8, -33, -Math.PI / 2, 0xfacc15);
  addGerobak(13.8, 62, -Math.PI / 2, 0x0284c7);
  addGerobak(-13.8, 68, Math.PI / 2, 0xdc2626);

  // Oil drums (blue/red), wooden crates, blue trash bins & park benches
  const blueDrum = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.48, metalness: 0.35 });
  const redDrum = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.48, metalness: 0.35 });
  const binMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.5 });
  const crateMat = new THREE.MeshStandardMaterial({ color: 0xb47b44, roughness: 0.9 });
  [
    [13.4, -36.5], [13.9, -20.5], [-13.4, 24], [13.4, 34], [-13.6, -50],
  ].forEach(([bx, bz], i) => {
    const bin = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.22, 0.72, 10), binMat);
    bin.position.set(bx, 0.5, bz);
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.92, 10), i % 2 === 0 ? blueDrum : redDrum);
    drum.position.set(bx + 0.75, 0.6, bz + 0.35);
    const crate = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.58, 0.62), crateMat);
    crate.position.set(bx - 0.1, 0.43, bz + 0.95);
    group.add(bin, drum, crate);
  });
  // Park benches near Bundaran & Terminal
  [[13.5, -43, -Math.PI / 2], [-13.5, -24, Math.PI / 2], [13.5, 22, -Math.PI / 2]].forEach(([bx, bz, ry]) => {
    const bench = new THREE.Group();
    bench.position.set(bx, 0.14, bz);
    bench.rotation.y = ry;
    const seat = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.1, 0.48), crateMat);
    seat.position.y = 0.48;
    const back = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.38, 0.08), crateMat);
    back.position.set(0, 0.76, -0.2);
    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.48, 0.44), new THREE.MeshStandardMaterial({ color: 0x334155 }));
    legL.position.set(-0.68, 0.24, 0);
    const legR = legL.clone();
    legR.position.x = 0.68;
    bench.add(seat, back, legL, legR);
    group.add(bench);
  });

  // Blue steel river bridge railings along Kali Cisadane (RIVER_Z) at x=0!
  [-8.6, 8.6].forEach((bx) => {
    const rLen = 30;
    const railTop = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, rLen), railMat);
    railTop.position.set(bx, 1.32, RIVER_Z);
    const railMid = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, rLen), railMat);
    railMid.position.set(bx, 0.78, RIVER_Z);
    const curb = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.46, rLen), new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.88 }));
    curb.position.set(bx, 0.26, RIVER_Z);
    group.add(railTop, railMid, curb);
    for (let rz = RIVER_Z - 14; rz <= RIVER_Z + 14; rz += 4.6) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.26, 1.24, 0.26), railMat);
      post.position.set(bx, 0.84, rz);
      group.add(post);
    }
  });

  // Low white-gray decorative concrete fence (pagar taman) along left corner behind green sign
  const fenceWallMat = new THREE.MeshStandardMaterial({ color: 0xcbd2d9, roughness: 0.88 });
  for (let fz = -44; fz <= -18; fz += 3.2) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.32, 1.35, 0.32), fenceWallMat);
    post.position.set(-14.2, 0.68, fz);
    const railTop = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.2, 3.2), fenceWallMat);
    railTop.position.set(-14.2, 1.15, fz + 1.6);
    const railBot = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.42, 3.2), fenceWallMat);
    railBot.position.set(-14.2, 0.26, fz + 1.6);
    group.add(post, railTop, railBot);
  }

  // Concrete utility poles (tiang listrik) with crossbars & sagging black overhead power cables!
  const wireMat = new THREE.LineBasicMaterial({ color: 0x1e242c, transparent: true, opacity: 0.78 });
  const poleRuns: Array<Array<[number, number]>> = [
    [[-10.2, -110], [-10.2, -74], [-10.2, -38], [-10.2, 22], [-10.2, 58], [-10.2, 94]],
    [[10.2, -110], [10.2, -74], [10.2, -38], [10.2, 22], [10.2, 58], [10.2, 94]],
  ];
  const utilPoleMat = new THREE.MeshStandardMaterial({ color: 0x5c6670, roughness: 0.86 });
  for (const run of poleRuns) {
    for (let i = 0; i < run.length; i++) {
      const [px, pz] = run[i];
      const pg = new THREE.Group();
      pg.position.set(px, 0, pz);
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.14, 7.6, 6), utilPoleMat);
      shaft.position.y = 3.8;
      const bar = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.12, 0.12), utilPoleMat);
      bar.position.y = 7.15;
      pg.add(shaft, bar);
      group.add(pg);
      if (i < run.length - 1) {
        const [nx, nz] = run[i + 1];
        [-0.55, 0.55].forEach((ox) => {
          const curve = new THREE.QuadraticBezierCurve3(
            new THREE.Vector3(px + ox, 7.15, pz),
            new THREE.Vector3((px + nx) * 0.5 + ox, 6.25, (pz + nz) * 0.5),
            new THREE.Vector3(nx + ox, 7.15, nz)
          );
          const geo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(10));
          group.add(new THREE.Line(geo, wireMat));
        });
      }
    }
  }

  // Street lamps with restrained night bloom & volumetric cones across inner + outer roads
  const lampBulbMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, emissive: 0xffd27d, emissiveIntensity: 0.0, roughness: 0.25 });
  lampEmissiveMats.push(lampBulbMat);
  const lampConeMat = createVolumetricConeMaterial(0xffd27d, 0.11);
  volumetricMats.push(lampConeMat);

  const lampPositions: Array<[number, number]> = [];
  for (const seg of ROAD_SEGMENTS) {
    const a = getNodeById(seg.from);
    const b = getNodeById(seg.to);
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    const nx = -dz / len;
    const nz = dx / len;
    for (let d = 26; d < len - 22; d += 68) {
      lampPositions.push([a.x + (dx / len) * d + nx * (seg.width * 0.5 + 1.6), a.z + (dz / len) * d + nz * (seg.width * 0.5 + 1.6)]);
    }
  }

  for (const [lx, lz] of lampPositions.slice(0, 56)) {
    const lg = new THREE.Group();
    lg.position.set(lx, 0, lz);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 6.2, 6), poleMat);
    pole.position.y = 3.1;
    const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.18, 0.32), lampBulbMat);
    bulb.position.y = 6.2;
    lg.add(pole, bulb);
    const coneGeo = new THREE.ConeGeometry(3.0, 6.2, 10, 1, true);
    coneGeo.translate(0, -3.1, 0);
    const cone = new THREE.Mesh(coneGeo, lampConeMat);
    cone.position.y = 6.1;
    cone.visible = false;
    lg.add(cone);
    lampCones.push(cone);
    group.add(lg);
    colliders.push({ x: lx, z: lz, rx: 0.4, rz: 0.4 });
  }

  return {
    group, waterUniforms, lampEmissiveMats, lampCones, volumetricMats,
    instancedGroups, reflectors, wetPuddleMeshes, roadMaterials, colliders,
    stopMarkers, trafficLights, terrainMat,
  };
}
