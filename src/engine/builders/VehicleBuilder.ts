import * as THREE from 'three';
import type { AngkotVariantSpec } from '../../types/game';
import {
  createContactShadowTexture,
  createDashboardTexture,
  createPlateTexture,
  createSignTexture,
} from '../pbrTextures';
import { createVolumetricConeMaterial } from '../materials';
import { buildCharacter, type AnimatedCharacter } from './CharacterBuilder';

export type TrafficVehicleType = 'motor' | 'mobil' | 'bus' | 'angkot' | 'becak' | 'pickup';

export interface AngkotRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  wheels: THREE.Object3D[];
  frontSteerPivots: THREE.Group[];
  steeringWheel: THREE.Group;
  slidingDoor: THREE.Group;
  doorProgress: number;
  headlightMeshes: THREE.Mesh[];
  headlightCones: THREE.Mesh[];
  headlightSpot: THREE.SpotLight;
  brakeLightMats: THREE.MeshStandardMaterial[];
  leftSignalMats: THREE.MeshStandardMaterial[];
  rightSignalMats: THREE.MeshStandardMaterial[];
  reverseLightMats: THREE.MeshStandardMaterial[];
  topPaintMat: THREE.MeshPhysicalMaterial;
  bottomPaintMat: THREE.MeshPhysicalMaterial;
  stripeMat: THREE.MeshStandardMaterial;
  routeSignMesh: THREE.Mesh;
  plateFrontMesh: THREE.Mesh;
  plateRearMesh: THREE.Mesh;
  driver: AnimatedCharacter;
  volumetricMats: THREE.ShaderMaterial[];
}

function roundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  const hw = w * 0.5;
  const hh = h * 0.5;
  const cr = Math.min(r, hw * 0.9, hh * 0.9);
  s.moveTo(-hw + cr, -hh);
  s.lineTo(hw - cr, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + cr);
  s.lineTo(hw, hh - cr);
  s.quadraticCurveTo(hw, hh, hw - cr, hh);
  s.lineTo(-hw + cr, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - cr);
  s.lineTo(-hw, -hh + cr);
  s.quadraticCurveTo(-hw, -hh, -hw + cr, -hh);
  return s;
}

function roundedRectPath(w: number, h: number, r: number): THREE.Path {
  const p = new THREE.Path();
  const hw = w * 0.5;
  const hh = h * 0.5;
  const cr = Math.min(r, hw * 0.9, hh * 0.9);
  p.moveTo(-hw + cr, -hh);
  p.lineTo(hw - cr, -hh);
  p.quadraticCurveTo(hw, -hh, hw, -hh + cr);
  p.lineTo(hw, hh - cr);
  p.quadraticCurveTo(hw, hh, hw - cr, hh);
  p.lineTo(-hw + cr, hh);
  p.quadraticCurveTo(-hw, hh, -hw, hh - cr);
  p.lineTo(-hw, -hh + cr);
  p.quadraticCurveTo(-hw, -hh, -hw + cr, -hh);
  return p;
}

/**
 * Framed dark-tinted automotive window with black rubber weatherstrip molding.
 * Glass pane is strictly offset inside the rubber bezel to eliminate Z-fighting.
 */
function buildFramedWindow(
  w: number,
  h: number,
  r: number,
  frameThick: number,
  glassMat: THREE.Material,
  rubberMat: THREE.Material
): THREE.Group {
  const g = new THREE.Group();
  const frameShape = roundedRectShape(w, h, r);
  frameShape.holes.push(
    roundedRectPath(w - frameThick * 2, h - frameThick * 2, Math.max(0.015, r - frameThick))
  );
  const frameGeo = new THREE.ExtrudeGeometry(frameShape, {
    depth: 0.032,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.005,
    bevelSegments: 2,
    curveSegments: 8,
  });
  frameGeo.translate(0, 0, -0.016);
  const frame = new THREE.Mesh(frameGeo, rubberMat);
  g.add(frame);

  const glassGeo = new THREE.ShapeGeometry(
    roundedRectShape(w - frameThick * 1.6, h - frameThick * 1.6, Math.max(0.015, r - frameThick * 0.8)),
    8
  );
  const glass = new THREE.Mesh(glassGeo, glassMat);
  glass.position.z = 0.002;
  glass.renderOrder = 4;
  g.add(glass);
  return g;
}

/**
 * Connects two 3D points with a sculpted tapered pillar oriented along the vector.
 */
function buildPillarBetween(
  a: THREE.Vector3,
  b: THREE.Vector3,
  widthX: number,
  depthZ: number,
  mat: THREE.Material
): THREE.Mesh {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const geo = new THREE.BoxGeometry(widthX, len, depthZ);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  const up = new THREE.Vector3(0, 1, 0);
  mesh.quaternion.setFromUnitVectors(up, dir.normalize());
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Realistic radial tire (LatheGeometry with rounded tread shoulders & sidewall bulge)
 * paired with a concave 5-spoke silver alloy rim, brake disc rotor, caliper, hub cap & lug nuts.
 */
function buildWheelMesh(radius = 0.34, width = 0.22): THREE.Group {
  const g = new THREE.Group();
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x16191e, roughness: 0.9, metalness: 0.04 });
  const sidewallMat = new THREE.MeshStandardMaterial({ color: 0x1d2128, roughness: 0.82, metalness: 0.06 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.28, metalness: 0.84 });
  const rimDarkMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.72 });
  const discMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.42, metalness: 0.82 });
  const caliperMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.48, metalness: 0.25 });

  const hw = width * 0.5;
  const rInner = radius * 0.59;
  const rShoulder = radius * 0.94;

  // Sculpted tire cross-section revolved around Y, then rotated so axle runs along X
  const profile: THREE.Vector2[] = [
    new THREE.Vector2(rInner, -hw * 0.82),
    new THREE.Vector2(rInner + 0.04, -hw * 0.96),
    new THREE.Vector2(radius * 0.78, -hw),
    new THREE.Vector2(rShoulder, -hw * 0.86),
    new THREE.Vector2(radius, -hw * 0.62),
    new THREE.Vector2(radius, hw * 0.62),
    new THREE.Vector2(rShoulder, hw * 0.86),
    new THREE.Vector2(radius * 0.78, hw),
    new THREE.Vector2(rInner + 0.04, hw * 0.96),
    new THREE.Vector2(rInner, hw * 0.82),
    new THREE.Vector2(rInner, -hw * 0.82),
  ];
  const tireGeo = new THREE.LatheGeometry(profile, 24);
  tireGeo.rotateZ(Math.PI / 2);
  const tire = new THREE.Mesh(tireGeo, tireMat);
  tire.castShadow = true;
  tire.receiveShadow = true;
  g.add(tire);

  // Subtle tread center grooves ring
  [-0.045, 0.045].forEach((gx) => {
    const groove = new THREE.Mesh(new THREE.TorusGeometry(radius - 0.002, 0.009, 6, 24), sidewallMat);
    groove.rotation.y = Math.PI / 2;
    groove.position.x = gx;
    g.add(groove);
  });

  // Recessed dark alloy barrel
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(rInner + 0.006, rInner + 0.006, width * 0.74, 20), rimDarkMat);
  barrel.rotation.z = Math.PI / 2;
  g.add(barrel);

  // Outer machined alloy lip rings (both sides)
  [-1, 1].forEach((side) => {
    const lip = new THREE.Mesh(new THREE.TorusGeometry(rInner - 0.004, 0.018, 8, 22), rimMat);
    lip.rotation.y = Math.PI / 2;
    lip.position.x = side * (hw * 0.72);
    g.add(lip);
  });

  // Brake disc rotor & caliper tucked inside barrel
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(rInner * 0.72, rInner * 0.72, 0.032, 16), discMat);
  disc.rotation.z = Math.PI / 2;
  g.add(disc);
  const caliper = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.09, 0.075), caliperMat);
  caliper.position.set(0, rInner * 0.56, 0.035);
  g.add(caliper);

  // 5 sculpted concave alloy spokes + center hub cap + 4 lug nuts (on outward faces)
  const spokeGeo = new THREE.BoxGeometry(0.032, rInner * 0.94, 0.044);
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2;
    [-1, 1].forEach((side) => {
      const sp = new THREE.Mesh(spokeGeo, rimMat);
      sp.position.set(
        side * (hw * 0.58),
        Math.cos(angle) * rInner * 0.48,
        Math.sin(angle) * rInner * 0.48
      );
      sp.rotation.x = angle;
      sp.rotation.z = side * -0.1;
      g.add(sp);
    });
  }

  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.075, width * 0.74, 12), rimMat);
  hub.rotation.z = Math.PI / 2;
  g.add(hub);

  const nutGeo = new THREE.CylinderGeometry(0.011, 0.011, 0.02, 6);
  nutGeo.rotateZ(Math.PI / 2);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    [-1, 1].forEach((side) => {
      const nut = new THREE.Mesh(nutGeo, rimDarkMat);
      nut.position.set(side * (hw * 0.73), Math.cos(a) * 0.042, Math.sin(a) * 0.042);
      g.add(nut);
    });
  }

  return g;
}

/**
 * Helper: build a curved lower body side quarter profile with semicircular wheel-arch cutouts.
 * Drawn in side view (x = car +Z forward, y = car +Y up), extruded along X, rotated -PI/2 around Y.
 */
function buildSideSkirtGeometry(
  zStart: number,
  zEnd: number,
  yBottom: number,
  yTop: number,
  wheelZ: number | null,
  archRadius: number,
  thickness: number
): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  s.moveTo(zStart, yBottom);

  if (wheelZ !== null && wheelZ > zStart + archRadius && wheelZ < zEnd - archRadius) {
    s.lineTo(wheelZ - archRadius, yBottom);
    s.absarc(wheelZ, 0.34, archRadius, Math.PI - Math.asin(Math.max(-0.99, Math.min(0.99, (yBottom - 0.34) / archRadius))), Math.asin(Math.max(-0.99, Math.min(0.99, (yBottom - 0.34) / archRadius))), true);
  }

  s.lineTo(zEnd, yBottom);
  // Subtle rounded front/rear lower nose curl
  if (zEnd > 1.8) {
    s.lineTo(zEnd + 0.05, yBottom + 0.16);
    s.quadraticCurveTo(zEnd + 0.05, yTop - 0.08, zEnd - 0.06, yTop);
  } else {
    s.lineTo(zEnd, yTop);
  }

  if (zStart < -1.8) {
    s.lineTo(zStart + 0.04, yTop);
    s.quadraticCurveTo(zStart - 0.06, yTop - 0.08, zStart - 0.06, yBottom + 0.18);
    s.lineTo(zStart, yBottom);
  } else {
    s.lineTo(zStart, yTop);
    s.lineTo(zStart, yBottom);
  }

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: 0.032,
    bevelSize: 0.025,
    bevelSegments: 3,
    curveSegments: 16,
  });
  geo.translate(0, 0, -thickness * 0.5);
  geo.rotateY(-Math.PI / 2);
  return geo;
}

/**
 * Helper: build a sculpted rubber wheel-arch flare eyebrow hugging a tire.
 */
function buildWheelArchFlare(radius: number, mat: THREE.Material): THREE.Mesh {
  const geo = new THREE.TorusGeometry(radius, 0.046, 8, 18, Math.PI * 1.06);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.y = Math.PI / 2;
  mesh.rotation.x = -0.03;
  return mesh;
}

/**
 * Completely rebuilt, multi-part sculpted 3D Indonesian Angkot Minibus
 * (Suzuki Carry / Daihatsu Gran Max / Futura style).
 * Forward axis: +Z | RHD driver: -X | Left-curb sliding passenger door: +X.
 */
export function buildAngkot(variant: AngkotVariantSpec): AngkotRig {
  const root = new THREE.Group();
  root.name = 'player_angkot';

  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(2.75, 5.1),
    new THREE.MeshBasicMaterial({
      map: createContactShadowTexture(),
      transparent: true,
      depthWrite: false,
      opacity: 0.56,
    })
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.025;
  root.add(shadowPlane);

  // Calibrated satin automotive PBR paint — rich natural color, ZERO white roof glare!
  const topPaintMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(variant.topColor),
    roughness: 0.44,
    metalness: 0.14,
    clearcoat: 0.28,
    clearcoatRoughness: 0.28,
    envMapIntensity: 0.5,
  });
  const bottomPaintMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(variant.bottomColor),
    roughness: 0.42,
    metalness: 0.12,
    clearcoat: 0.3,
    clearcoatRoughness: 0.26,
    envMapIntensity: 0.48,
  });
  const stripeMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(variant.stripeColor),
    roughness: 0.48,
    metalness: 0.06,
    envMapIntensity: 0.4,
  });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x1e242d, roughness: 0.72, metalness: 0.14 });
  const rubberMat = new THREE.MeshStandardMaterial({ color: 0x16191e, roughness: 0.88, metalness: 0.04 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xc8d0da, roughness: 0.24, metalness: 0.86, envMapIntensity: 0.8 });
  const darkMetalMat = new THREE.MeshStandardMaterial({ color: 0x262e39, roughness: 0.52, metalness: 0.58 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b1c2a,
    roughness: 0.08,
    metalness: 0.28,
    clearcoat: 0.78,
    clearcoatRoughness: 0.08,
    transparent: true,
    opacity: 0.52,
    side: THREE.DoubleSide,
    depthWrite: false,
    envMapIntensity: 0.85,
  });
  const interiorMat = new THREE.MeshStandardMaterial({ color: 0x232830, roughness: 0.88, metalness: 0.04 });
  const seatVinylMat = new THREE.MeshStandardMaterial({ color: 0x5c2614, roughness: 0.82, metalness: 0.02 });
  const seatTrimMat = new THREE.MeshStandardMaterial({ color: 0x38190e, roughness: 0.86, metalness: 0.02 });

  // ── 1. UNDERBODY CHASSIS, FLOOR PAN & INNER WHEEL WELL LINERS ──────────────
  const chassisMain = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.16, 3.84), darkMetalMat);
  chassisMain.position.set(0, 0.44, -0.02);
  chassisMain.castShadow = true;
  chassisMain.receiveShadow = true;
  bodyGroup.add(chassisMain);

  // Dark inner wheel well liners so looking through arches never sees empty sky
  const linerGeo = new THREE.CylinderGeometry(0.41, 0.41, 0.34, 16, 1, false, 0, Math.PI);
  linerGeo.rotateZ(Math.PI / 2);
  [[ -0.68, 1.34], [0.68, 1.34], [-0.68, -1.26], [0.68, -1.26]].forEach(([wx, wz]) => {
    const liner = new THREE.Mesh(linerGeo, rubberMat);
    liner.position.set(wx, 0.34, wz);
    bodyGroup.add(liner);
  });

  // Interior ribbed cabin floor pan + engine hump + passenger door step well (+X)
  const floorPan = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.08, 3.45), interiorMat);
  floorPan.position.set(0, 0.56, -0.2);
  floorPan.receiveShadow = true;
  bodyGroup.add(floorPan);
  const stepWell = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.1, 1.18), trimMat);
  stepWell.position.set(0.75, 0.45, -0.06);
  bodyGroup.add(stepWell);
  const consoleTunnel = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, 1.05), interiorMat);
  consoleTunnel.position.set(0, 0.68, 0.92);
  bodyGroup.add(consoleTunnel);

  // ── 2. SCULPTED LOWER BODY (Yellow lower section with real wheel cutouts!) ─
  // Left (-X) continuous driver side skirt with BOTH front & rear arch cutouts
  const leftSkirtRear = new THREE.Mesh(
    buildSideSkirtGeometry(-2.0, -0.66, 0.46, 1.12, -1.26, 0.415, 0.12),
    bottomPaintMat
  );
  leftSkirtRear.position.x = -0.82;
  leftSkirtRear.castShadow = true;
  leftSkirtRear.receiveShadow = true;

  const leftSkirtMid = new THREE.Mesh(
    buildSideSkirtGeometry(-0.68, 0.72, 0.46, 1.12, null, 0.415, 0.12),
    bottomPaintMat
  );
  leftSkirtMid.position.x = -0.82;
  leftSkirtMid.castShadow = true;
  leftSkirtMid.receiveShadow = true;

  const leftSkirtFront = new THREE.Mesh(
    buildSideSkirtGeometry(0.7, 1.98, 0.46, 1.12, 1.34, 0.415, 0.12),
    bottomPaintMat
  );
  leftSkirtFront.position.x = -0.82;
  leftSkirtFront.castShadow = true;
  leftSkirtFront.receiveShadow = true;

  // Right (+X) curb side lower body split around the real open sliding doorway!
  const rightSkirtRear = new THREE.Mesh(
    buildSideSkirtGeometry(-2.0, -0.66, 0.46, 1.12, -1.26, 0.415, 0.12),
    bottomPaintMat
  );
  rightSkirtRear.position.x = 0.82;
  rightSkirtRear.castShadow = true;
  rightSkirtRear.receiveShadow = true;

  const rightSkirtFront = new THREE.Mesh(
    buildSideSkirtGeometry(0.6, 1.98, 0.46, 1.12, 1.34, 0.415, 0.12),
    bottomPaintMat
  );
  rightSkirtFront.position.x = 0.82;
  rightSkirtFront.castShadow = true;
  rightSkirtFront.receiveShadow = true;

  bodyGroup.add(leftSkirtRear, leftSkirtMid, leftSkirtFront, rightSkirtRear, rightSkirtFront);

  // Sculpted lower rocker sill beneath sliding door
  const doorSill = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 1.28), trimMat);
  doorSill.position.set(0.82, 0.44, -0.04);
  bodyGroup.add(doorSill);

  // Sculpted wheel-arch eyebrow flares hugging all 4 tires
  [[-0.895, 1.34], [0.895, 1.34], [-0.895, -1.26], [0.895, -1.26]].forEach(([ax, az]) => {
    const flare = buildWheelArchFlare(0.41, rubberMat);
    flare.position.set(ax, 0.34, az);
    flare.scale.set(1, 1, 1.0);
    bodyGroup.add(flare);
  });

  // ── 3. SCULPTED FRONT NOSE & SLOPED HOOD (Extruded curved side profile!) ───
  const noseShape = new THREE.Shape();
  noseShape.moveTo(1.36, 0.56);
  noseShape.lineTo(2.04, 0.56);
  noseShape.quadraticCurveTo(2.12, 0.72, 2.07, 0.94);
  noseShape.quadraticCurveTo(2.03, 1.09, 1.88, 1.14);
  noseShape.quadraticCurveTo(1.66, 1.2, 1.46, 1.22);
  noseShape.lineTo(1.36, 1.18);
  noseShape.lineTo(1.36, 0.56);
  const noseGeo = new THREE.ExtrudeGeometry(noseShape, {
    depth: 1.62,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.04,
    bevelSegments: 4,
    curveSegments: 14,
  });
  noseGeo.translate(0, 0, -0.81);
  noseGeo.rotateY(-Math.PI / 2);
  const noseBody = new THREE.Mesh(noseGeo, bottomPaintMat);
  noseBody.castShadow = true;
  noseBody.receiveShadow = true;
  bodyGroup.add(noseBody);

  // Hood green top overlay cap with gentle character creases & wiper cowl vent
  const hoodCapShape = new THREE.Shape();
  hoodCapShape.moveTo(1.48, 1.205);
  hoodCapShape.quadraticCurveTo(1.69, 1.185, 1.9, 1.115);
  hoodCapShape.lineTo(1.94, 1.08);
  hoodCapShape.lineTo(1.48, 1.17);
  hoodCapShape.lineTo(1.48, 1.205);
  const hoodCapGeo = new THREE.ExtrudeGeometry(hoodCapShape, {
    depth: 1.56,
    bevelEnabled: true,
    bevelThickness: 0.035,
    bevelSize: 0.02,
    bevelSegments: 3,
    curveSegments: 12,
  });
  hoodCapGeo.translate(0, 0, -0.78);
  hoodCapGeo.rotateY(-Math.PI / 2);
  const hoodCap = new THREE.Mesh(hoodCapGeo, topPaintMat);
  hoodCap.castShadow = true;
  hoodCap.receiveShadow = true;
  bodyGroup.add(hoodCap);

  // Wiper cowl black intake vent strip at base of windshield
  const cowlVent = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.04, 0.14), trimMat);
  cowlVent.position.set(0, 1.225, 1.62);
  cowlVent.rotation.x = 0.24;
  bodyGroup.add(cowlVent);

  // ── 4. SCULPTED REAR LOWER TAILGATE PANEL ──────────────────────────────────
  const rearLowerGeo = new THREE.ExtrudeGeometry(roundedRectShape(1.66, 0.62, 0.1), {
    depth: 0.14,
    bevelEnabled: true,
    bevelThickness: 0.045,
    bevelSize: 0.035,
    bevelSegments: 3,
    curveSegments: 10,
  });
  rearLowerGeo.translate(0, 0, -0.07);
  const rearLower = new THREE.Mesh(rearLowerGeo, bottomPaintMat);
  rearLower.position.set(0, 0.81, -1.96);
  rearLower.castShadow = true;
  rearLower.receiveShadow = true;
  bodyGroup.add(rearLower);

  // Green upper beltline shoulder panel right across rear tailgate below window
  const rearUpperShoulder = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.14, 0.15), topPaintMat);
  rearUpperShoulder.position.set(0, 1.18, -1.96);
  bodyGroup.add(rearUpperShoulder);

  // ── 5. WHITE HORIZONTAL SIDE & WRAP-AROUND STRIPE ──────────────────────────
  const leftStripe = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.115, 3.86), stripeMat);
  leftStripe.position.set(-0.924, 1.105, -0.02);
  const rightStripeRear = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.115, 1.32), stripeMat);
  rightStripeRear.position.set(0.924, 1.105, -1.32);
  const rightStripeFront = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.115, 1.3), stripeMat);
  rightStripeFront.position.set(0.924, 1.105, 1.24);
  const rearStripe = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.115, 0.032), stripeMat);
  rearStripe.position.set(0, 1.105, -2.078);
  const frontStripe = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.07, 0.032), stripeMat);
  frontStripe.position.set(0, 1.07, 2.085);
  frontStripe.rotation.x = -0.25;
  bodyGroup.add(leftStripe, rightStripeRear, rightStripeFront, rearStripe, frontStripe);

  // ── 6. GREEN UPPER BELTLINE RAILS, PILLARS & ROUNDED ROOF SHELL ────────────
  // Upper window-sill shoulder rails along left/right sides (Green main body!)
  const leftBelt = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.14, 3.55), topPaintMat);
  leftBelt.position.set(-0.835, 1.21, -0.18);
  const rightBeltRear = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.14, 1.28), topPaintMat);
  rightBeltRear.position.set(0.835, 1.21, -1.31);
  const rightBeltFront = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.14, 1.02), topPaintMat);
  rightBeltFront.position.set(0.835, 1.21, 1.08);
  bodyGroup.add(leftBelt, rightBeltRear, rightBeltFront);

  // Upper side header rails connecting pillar tops cleanly to roof arch
  [-0.765, 0.765].forEach((rx) => {
    const header = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 3.16), topPaintMat);
    header.position.set(rx, 1.94, -0.32);
    header.castShadow = true;
    bodyGroup.add(header);
  });

  // Sculpted tapered A, B, C, D pillars with real inward automotive tumblehome!
  [-1, 1].forEach((side) => {
    // Sloped Front A-pillar connecting cowl cleanly to roof brow
    bodyGroup.add(
      buildPillarBetween(
        new THREE.Vector3(side * 0.82, 1.22, 1.56),
        new THREE.Vector3(side * 0.755, 1.95, 1.2),
        0.095,
        0.11,
        topPaintMat
      )
    );
    // B-pillar
    bodyGroup.add(
      buildPillarBetween(
        new THREE.Vector3(side * 0.83, 1.22, 0.57),
        new THREE.Vector3(side * 0.76, 1.95, 0.56),
        0.095,
        0.11,
        topPaintMat
      )
    );
    // C-pillar
    bodyGroup.add(
      buildPillarBetween(
        new THREE.Vector3(side * 0.83, 1.22, -0.68),
        new THREE.Vector3(side * 0.76, 1.95, -0.68),
        0.095,
        0.13,
        topPaintMat
      )
    );
    // Thick rounded rear corner D-pillar
    bodyGroup.add(
      buildPillarBetween(
        new THREE.Vector3(side * 0.815, 1.2, -1.9),
        new THREE.Vector3(side * 0.75, 1.95, -1.84),
        0.15,
        0.16,
        topPaintMat
      )
    );
  });

  // Ultra-smooth curved cross-section extruded ROOF SHELL (NOT a box!)
  const roofShape = new THREE.Shape();
  roofShape.moveTo(-0.78, 1.91);
  roofShape.quadraticCurveTo(-0.78, 2.02, -0.64, 2.05);
  roofShape.quadraticCurveTo(0, 2.13, 0.64, 2.05);
  roofShape.quadraticCurveTo(0.78, 2.02, 0.78, 1.91);
  roofShape.lineTo(-0.78, 1.91);
  const roofGeo = new THREE.ExtrudeGeometry(roofShape, {
    depth: 2.94,
    bevelEnabled: true,
    bevelThickness: 0.13,
    bevelSize: 0.04,
    bevelSegments: 5,
    curveSegments: 16,
  });
  roofGeo.translate(0, 0, -1.47);
  const roofShell = new THREE.Mesh(roofGeo, topPaintMat);
  roofShell.position.set(0, 0, -0.32);
  roofShell.castShadow = true;
  roofShell.receiveShadow = true;
  bodyGroup.add(roofShell);

  // Subtle roof stamping drip gutters, lengthwise stamped ribs & front windshield upper header brow
  [-0.78, 0.78].forEach((gx) => {
    const gutter = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.035, 3.06), darkMetalMat);
    gutter.position.set(gx, 1.94, -0.32);
    bodyGroup.add(gutter);
  });
  [-0.36, -0.12, 0.12, 0.36].forEach((rx) => {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.028, 2.74), topPaintMat);
    const crownBoost = (1 - Math.abs(rx) / 0.8) * 0.045;
    rib.position.set(rx, 2.095 + crownBoost, -0.36);
    bodyGroup.add(rib);
  });
  const frontHeader = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.11, 0.14), topPaintMat);
  frontHeader.position.set(0, 1.95, 1.2);
  bodyGroup.add(frontHeader);
  const rearHeader = new THREE.Mesh(new THREE.BoxGeometry(1.46, 0.13, 0.16), topPaintMat);
  rearHeader.position.set(0, 1.93, -1.85);
  bodyGroup.add(rearHeader);

  // Sleek aerodynamic rear roof lip spoiler + high-mount third brake light
  const spoiler = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.07, 0.22), topPaintMat);
  spoiler.position.set(0, 2.02, -1.97);
  spoiler.rotation.x = 0.12;
  bodyGroup.add(spoiler);
  const thirdBrakeMat = new THREE.MeshStandardMaterial({
    color: 0x7f1d1d,
    emissive: 0xef4444,
    emissiveIntensity: 0.12,
    roughness: 0.3,
  });
  const thirdBrake = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.038, 0.04), thirdBrakeMat);
  thirdBrake.position.set(0, 2.02, -2.085);
  bodyGroup.add(thirdBrake);

  // Compact roof destination light box ("TELUKNAGA" / "TJ. PASIR")
  const signHousing = new THREE.Mesh(
    new THREE.ExtrudeGeometry(roundedRectShape(1.04, 0.25, 0.04), {
      depth: 0.12,
      bevelEnabled: true,
      bevelThickness: 0.018,
      bevelSize: 0.015,
      bevelSegments: 2,
    }),
    trimMat
  );
  signHousing.position.set(0, 2.15, 1.04);
  signHousing.rotation.x = -0.18;
  bodyGroup.add(signHousing);

  const signTex = createSignTexture(variant.routeLabel, undefined, '#0f172a', '#facc15', '#e2e8f0', 384, 96);
  const routeSignMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.94, 0.2, 0.06),
    [
      trimMat,
      trimMat,
      trimMat,
      trimMat,
      new THREE.MeshStandardMaterial({
        map: signTex,
        emissive: 0xfacc15,
        emissiveMap: signTex,
        emissiveIntensity: 0.22,
        roughness: 0.55,
      }),
      trimMat,
    ]
  );
  routeSignMesh.position.set(0, 2.15, 1.19);
  routeSignMesh.rotation.x = -0.18;
  bodyGroup.add(routeSignMesh);

  // Subtle roof luggage rails
  [-0.58, 0.58].forEach((rx) => {
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 2.25, 6), darkMetalMat);
    rail.rotation.x = Math.PI / 2;
    rail.position.set(rx, 2.13, -0.52);
    bodyGroup.add(rail);
  });
  [-1.42, -0.52, 0.38].forEach((rz) => {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.022, 0.036), darkMetalMat);
    bar.position.set(0, 2.13, rz);
    bodyGroup.add(bar);
  });

  // ── 7. DARK TRANSPARENT FRAMED WINDOWS (ZERO Z-fighting!) ──────────────────
  // Sloped front windshield (fits seamlessly between A-pillars, tilted -0.45 rad)
  const frontWindshield = buildFramedWindow(1.5, 0.82, 0.08, 0.048, glassMat, rubberMat);
  frontWindshield.position.set(0, 1.59, 1.405);
  frontWindshield.rotation.x = -0.455;
  bodyGroup.add(frontWindshield);

  // Windshield subtle top dark sun-visor strip + twin wipers + washer nozzles
  const sunStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(1.4, 0.14),
    new THREE.MeshBasicMaterial({ color: 0x0f172a, transparent: true, opacity: 0.52, side: THREE.DoubleSide })
  );
  sunStrip.position.set(0, 1.855, 1.285);
  sunStrip.rotation.x = -0.455;
  sunStrip.renderOrder = 5;
  bodyGroup.add(sunStrip);

  [-0.36, 0.24].forEach((wx) => {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.026, 0.34), rubberMat);
    arm.position.set(wx + 0.08, 1.31, 1.585);
    arm.rotation.set(-0.42, -0.32, 0);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.022, 0.022), rubberMat);
    blade.position.set(wx, 1.345, 1.56);
    blade.rotation.set(-0.44, 0, 0.14);
    bodyGroup.add(arm, blade);
  });

  // Rear tailgate framed window — pushed CLEANLY proud to z = -2.025 (D-pillar ends at -1.98!)
  const rearWin = buildFramedWindow(1.38, 0.64, 0.08, 0.046, glassMat, rubberMat);
  rearWin.position.set(0, 1.585, -2.025);
  rearWin.rotation.y = Math.PI;
  rearWin.rotation.x = 0.075; // matches rear tailgate inward lean
  bodyGroup.add(rearWin);

  // Rear wiper arm resting cleanly on lower glass
  const rWiper = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.024, 0.024), rubberMat);
  rWiper.position.set(0.18, 1.325, -2.065);
  rWiper.rotation.z = -0.14;
  bodyGroup.add(rWiper);

  // Driver side (-X) — 3 distinct individual framed windows with inward tumblehome tilt
  const winTilt = -0.095;
  const leftWinFront = buildFramedWindow(0.86, 0.6, 0.055, 0.036, glassMat, rubberMat);
  leftWinFront.position.set(-0.805, 1.585, 1.01);
  leftWinFront.rotation.order = 'YXZ';
  leftWinFront.rotation.y = -Math.PI / 2;
  leftWinFront.rotation.x = winTilt;

  const leftWinMid = buildFramedWindow(1.14, 0.6, 0.055, 0.036, glassMat, rubberMat);
  leftWinMid.position.set(-0.805, 1.585, -0.05);
  leftWinMid.rotation.order = 'YXZ';
  leftWinMid.rotation.y = -Math.PI / 2;
  leftWinMid.rotation.x = winTilt;

  const leftWinRear = buildFramedWindow(1.06, 0.6, 0.055, 0.036, glassMat, rubberMat);
  leftWinRear.position.set(-0.805, 1.585, -1.28);
  leftWinRear.rotation.order = 'YXZ';
  leftWinRear.rotation.y = -Math.PI / 2;
  leftWinRear.rotation.x = winTilt;
  bodyGroup.add(leftWinFront, leftWinMid, leftWinRear);

  // Curb passenger side (+X) — front door window + rear quarter window (middle is sliding door!)
  const rightWinFront = buildFramedWindow(0.86, 0.6, 0.055, 0.036, glassMat, rubberMat);
  rightWinFront.position.set(0.805, 1.585, 1.01);
  rightWinFront.rotation.order = 'YXZ';
  rightWinFront.rotation.y = Math.PI / 2;
  rightWinFront.rotation.x = winTilt;

  const rightWinRear = buildFramedWindow(1.06, 0.6, 0.055, 0.036, glassMat, rubberMat);
  rightWinRear.position.set(0.805, 1.585, -1.28);
  rightWinRear.rotation.order = 'YXZ';
  rightWinRear.rotation.y = Math.PI / 2;
  rightWinRear.rotation.x = winTilt;
  bodyGroup.add(rightWinFront, rightWinRear);

  // Exterior steel sliding door track rail along +X rear quarter panel
  const doorTrack = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.042, 1.24), darkMetalMat);
  doorTrack.position.set(0.928, 1.24, -1.32);
  bodyGroup.add(doorTrack);

  // ── 8. FUNCTIONAL SLIDING PASSENGER DOOR (+X curb side) ────────────────────
  const slidingDoor = new THREE.Group();
  slidingDoor.position.set(0.865, 0.88, -0.05);

  const sdLower = new THREE.Mesh(
    new THREE.ExtrudeGeometry(roundedRectShape(1.18, 0.68, 0.04), {
      depth: 0.075,
      bevelEnabled: true,
      bevelThickness: 0.014,
      bevelSize: 0.012,
      bevelSegments: 2,
    }),
    bottomPaintMat
  );
  sdLower.rotation.y = Math.PI / 2;
  sdLower.position.set(-0.037, -0.08, 0);
  sdLower.castShadow = true;

  const sdStripe = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.115, 1.2), stripeMat);
  sdStripe.position.set(0.058, 0.225, 0);

  const sdBelt = new THREE.Mesh(new THREE.BoxGeometry(0.082, 0.13, 1.18), topPaintMat);
  sdBelt.position.set(0, 0.33, 0);

  const sdTop = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.1, 1.16), topPaintMat);
  sdTop.position.set(-0.05, 1.03, 0);

  const sdFrameL = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.66, 0.09), topPaintMat);
  sdFrameL.position.set(-0.025, 0.68, -0.54);
  sdFrameL.rotation.z = 0.09;
  const sdFrameR = sdFrameL.clone();
  sdFrameR.position.z = 0.54;

  const sdGlass = buildFramedWindow(1.02, 0.58, 0.05, 0.035, glassMat, rubberMat);
  sdGlass.position.set(-0.02, 0.7, 0);
  sdGlass.rotation.order = 'YXZ';
  sdGlass.rotation.y = Math.PI / 2;
  sdGlass.rotation.x = winTilt;

  // Chrome pull door handle & lower rubber rub-strip
  const sdHandleRecess = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.075, 0.18), trimMat);
  sdHandleRecess.position.set(0.064, 0.14, 0.42);
  const sdHandle = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.032, 0.15), chromeMat);
  sdHandle.position.set(0.084, 0.14, 0.42);
  const sdRubStrip = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.05, 1.18), rubberMat);
  sdRubStrip.position.set(0.062, -0.18, 0);

  slidingDoor.add(sdLower, sdStripe, sdBelt, sdTop, sdFrameL, sdFrameR, sdGlass, sdHandleRecess, sdHandle, sdRubStrip);
  bodyGroup.add(slidingDoor);

  // Driver door (-X) seam lines, rub-strip, chrome handle & fuel filler cap
  [-0.916, 0.916].forEach((mx) => {
    const rub = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.048, 1.05), rubberMat);
    rub.position.set(mx, 0.72, 1.02);
    bodyGroup.add(rub);
  });
  const drvHandleRecess = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.07, 0.18), trimMat);
  drvHandleRecess.position.set(-0.912, 1.01, 0.74);
  const drvHandle = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.03, 0.14), chromeMat);
  drvHandle.position.set(-0.932, 1.01, 0.74);
  const paxFHandle = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.03, 0.14), chromeMat);
  paxFHandle.position.set(0.932, 1.01, 0.74);
  const fuelCap = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.015, 12), trimMat);
  fuelCap.rotation.z = Math.PI / 2;
  fuelCap.position.set(-0.918, 0.92, -1.56);
  bodyGroup.add(drvHandleRecess, drvHandle, paxFHandle, fuelCap);

  // ── 9. REALISTIC SIDE WING MIRRORS (both sides) ────────────────────────────
  [-1, 1].forEach((side) => {
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.12, 0.11), rubberMat);
    base.position.set(side * 0.88, 1.32, 1.38);
    const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.038, 0.042), rubberMat);
    stalk.position.set(side * 0.94, 1.36, 1.38);
    const housingGeo = new THREE.ExtrudeGeometry(roundedRectShape(0.14, 0.24, 0.04), {
      depth: 0.09,
      bevelEnabled: true,
      bevelThickness: 0.015,
      bevelSize: 0.012,
      bevelSegments: 2,
    });
    const housing = new THREE.Mesh(housingGeo, rubberMat);
    housing.position.set(side * 1.03, 1.44, 1.33);
    const mGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.105, 0.195), chromeMat);
    mGlass.position.set(side * 1.03, 1.44, 1.312);
    mGlass.rotation.y = Math.PI;
    bodyGroup.add(base, stalk, housing, mGlass);
  });

  // ── 10. DETAILED FRONT GRILLE, HEADLIGHTS, FOG LAMPS & WRAP-AROUND BUMPER ──
  // Dark recessed grille pocket + 3 horizontal chrome slats + central oval badge
  const grilleHousing = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.26, 0.07), rubberMat);
  grilleHousing.position.set(0, 0.86, 2.09);
  bodyGroup.add(grilleHousing);
  [0.79, 0.86, 0.93].forEach((gy) => {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.026, 0.04), chromeMat);
    slat.position.set(0, gy, 2.125);
    bodyGroup.add(slat);
  });
  const badge = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.03, 14), chromeMat);
  badge.rotation.x = Math.PI / 2;
  badge.scale.set(1.25, 1, 0.9);
  badge.position.set(0, 0.86, 2.142);
  bodyGroup.add(badge);

  // Sculpted wrap-around front bumper with lower mesh air dam
  const fBumperGeo = new THREE.ExtrudeGeometry(roundedRectShape(1.86, 0.24, 0.07), {
    depth: 0.28,
    bevelEnabled: true,
    bevelThickness: 0.032,
    bevelSize: 0.024,
    bevelSegments: 3,
  });
  fBumperGeo.translate(0, 0, -0.14);
  const fBumper = new THREE.Mesh(fBumperGeo, trimMat);
  fBumper.position.set(0, 0.49, 2.04);
  fBumper.castShadow = true;
  bodyGroup.add(fBumper);
  const lowerDam = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.11, 0.05), rubberMat);
  lowerDam.position.set(0, 0.45, 2.205);
  bodyGroup.add(lowerDam);

  // Yellow fog lamps inside dark recessed bumper pods
  const fogLensMat = new THREE.MeshStandardMaterial({
    color: 0xfde047,
    emissive: 0xfacc15,
    emissiveIntensity: 0.28,
    roughness: 0.24,
  });
  [-0.64, 0.64].forEach((fx) => {
    const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.082, 0.05, 12), rubberMat);
    pod.rotation.x = Math.PI / 2;
    pod.position.set(fx, 0.49, 2.205);
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.04, 12), fogLensMat);
    lens.rotation.x = Math.PI / 2;
    lens.position.set(fx, 0.49, 2.222);
    bodyGroup.add(pod, lens);
  });

  // Two realistic multi-part headlights (housing + chrome reflector + bulb + clear lens)
  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    emissive: 0xffe8a3,
    emissiveIntensity: 0.16,
    roughness: 0.14,
    metalness: 0.1,
  });
  const headlightMeshes: THREE.Mesh[] = [];
  const headlightCones: THREE.Mesh[] = [];
  const volumetricMats: THREE.ShaderMaterial[] = [];

  [-0.65, 0.65].forEach((lx) => {
    const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.2, 0.08), rubberMat);
    bezel.position.set(lx, 0.87, 2.08);
    const reflector = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.055, 0.04, 14), chromeMat);
    reflector.rotation.x = Math.PI / 2;
    reflector.position.set(lx, 0.87, 2.11);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.046, 10, 8), headlightMat);
    bulb.scale.set(1, 1, 0.55);
    bulb.position.set(lx, 0.87, 2.118);
    const hlGlass = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.165, 0.018), glassMat);
    hlGlass.position.set(lx, 0.87, 2.148);
    bodyGroup.add(bezel, reflector, bulb, hlGlass);
    headlightMeshes.push(bulb);

    const coneMat = createVolumetricConeMaterial(0xffe9b5, 0.11);
    volumetricMats.push(coneMat);
    const coneGeo = new THREE.ConeGeometry(1.9, 12.0, 14, 1, true);
    coneGeo.translate(0, -6.0, 0);
    const cone = new THREE.Mesh(coneGeo, coneMat);
    cone.position.set(lx, 0.86, 2.18);
    // Translated cone spans local -Y [0..-12]; rotate -PI/2 + 0.08 to project forward (+Z) and slightly downward onto the road.
    cone.rotation.x = -Math.PI / 2 + 0.08;
    cone.visible = false;
    bodyGroup.add(cone);
    headlightCones.push(cone);
  });

  const headlightSpot = new THREE.SpotLight(0xffe9b5, 0.0, 38, Math.PI / 4.2, 0.6, 1.5);
  headlightSpot.position.set(0, 1.15, 2.12);
  headlightSpot.target.position.set(0, 0.15, 18);
  bodyGroup.add(headlightSpot, headlightSpot.target);

  // ── 11. DETAILED REAR BUMPER, TAILLIGHTS, SIGNALS, EXHAUST & MUDFLAPS ──────
  const rBumperGeo = new THREE.ExtrudeGeometry(roundedRectShape(1.86, 0.24, 0.07), {
    depth: 0.26,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.022,
    bevelSegments: 3,
  });
  rBumperGeo.translate(0, 0, -0.13);
  const rBumper = new THREE.Mesh(rBumperGeo, bottomPaintMat);
  rBumper.position.set(0, 0.49, -2.02);
  rBumper.castShadow = true;
  bodyGroup.add(rBumper);
  const rStepPad = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.035, 0.14), trimMat);
  rStepPad.position.set(0, 0.635, -2.095);
  bodyGroup.add(rStepPad);
  const rDiffuser = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.075, 0.04), rubberMat);
  rDiffuser.position.set(0, 0.4, -2.172);
  bodyGroup.add(rDiffuser);

  // Tailgate chrome lift handle & rear reflector strips
  const rearHandle = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.04, 0.045), chromeMat);
  rearHandle.position.set(0, 0.9, -2.085);
  bodyGroup.add(rearHandle);
  const refMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, emissive: 0x7f1d1d, emissiveIntensity: 0.2, roughness: 0.28 });
  [-0.68, 0.68].forEach((rx) => {
    const refl = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.055, 0.025), refMat);
    refl.position.set(rx, 0.49, -2.175);
    bodyGroup.add(refl);
  });

  // License plates (Indonesian yellow public angkot plates — cleared well proud of bumpers)
  const plateTex = createPlateTexture(variant.plate);
  const plateMat = new THREE.MeshStandardMaterial({ map: plateTex, roughness: 0.58 });
  const plateFrontMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.48, 0.135), plateMat);
  plateFrontMesh.position.set(0, 0.56, 2.236);
  const plateRearMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.48, 0.135), plateMat);
  plateRearMesh.position.set(0, 0.72, -2.096);
  plateRearMesh.rotation.y = Math.PI;
  bodyGroup.add(plateFrontMesh, plateRearMesh);

  // Multi-chamber taillights (brake + reverse + turn signal inside dark housing)
  const brakeLightMats: THREE.MeshStandardMaterial[] = [thirdBrakeMat];
  const leftSignalMats: THREE.MeshStandardMaterial[] = [];
  const rightSignalMats: THREE.MeshStandardMaterial[] = [];
  const reverseLightMats: THREE.MeshStandardMaterial[] = [];

  [-0.78, 0.78].forEach((bx) => {
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.36, 0.065), rubberMat);
    housing.position.set(bx, 0.87, -2.055);
    const bMat = new THREE.MeshStandardMaterial({ color: 0x991b1b, emissive: 0xef4444, emissiveIntensity: 0.14, roughness: 0.26 });
    brakeLightMats.push(bMat);
    const brake = new THREE.Mesh(new THREE.BoxGeometry(0.135, 0.135, 0.03), bMat);
    brake.position.set(bx, 0.96, -2.09);
    const revMat = new THREE.MeshStandardMaterial({ color: 0xd1d5db, emissive: 0xffffff, emissiveIntensity: 0.0, roughness: 0.24 });
    reverseLightMats.push(revMat);
    const rev = new THREE.Mesh(new THREE.BoxGeometry(0.135, 0.075, 0.03), revMat);
    rev.position.set(bx, 0.75, -2.09);
    bodyGroup.add(housing, brake, rev);
  });

  const mkSignal = (x: number, isLeft: boolean) => {
    const sMat = new THREE.MeshStandardMaterial({ color: 0x92400e, emissive: 0xf59e0b, emissiveIntensity: 0, roughness: 0.28 });
    (isLeft ? leftSignalMats : rightSignalMats).push(sMat);
    // Front corner amber lamp
    const f = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.16, 0.09), sMat);
    f.position.set(x, 0.87, 2.065);
    // Rear chamber amber lamp (middle of vertical taillight housing)
    const r = new THREE.Mesh(new THREE.BoxGeometry(0.135, 0.085, 0.03), sMat);
    r.position.set(x * 0.918, 0.845, -2.09);
    bodyGroup.add(f, r);
  };
  mkSignal(0.85, true);
  mkSignal(-0.85, false);

  // Exhaust pipe & beveled chrome muffler tip under rear-left chassis
  const exhaustPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.82, 8), darkMetalMat);
  exhaustPipe.rotation.x = Math.PI / 2;
  exhaustPipe.position.set(-0.56, 0.34, -1.8);
  const exhaustTip = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.045, 0.16, 12), chromeMat);
  exhaustTip.rotation.x = Math.PI / 2;
  exhaustTip.position.set(-0.56, 0.34, -2.21);
  bodyGroup.add(exhaustPipe, exhaustTip);

  // 4 sculpted rubber mudflaps behind each tire
  [[-0.84, 0.96], [0.84, 0.96], [-0.84, -1.62], [0.84, -1.62]].forEach(([mx, mz]) => {
    const flap = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 0.025), rubberMat);
    flap.position.set(mx, 0.32, mz);
    bodyGroup.add(flap);
  });

  // ── 12. REALISTIC INTERIOR CABIN (Dashboard, Wheel, Seats, Benches, Rails) ──
  const dashBase = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.32, 0.48), interiorMat);
  dashBase.position.set(0, 1.14, 1.38);
  const dashCowl = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.56, 12, 1, false, 0, Math.PI), interiorMat);
  dashCowl.rotation.z = Math.PI / 2;
  dashCowl.position.set(-0.42, 1.27, 1.28);
  const dashScreen = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.12, 0.04), darkMetalMat);
  dashScreen.position.set(0, 1.2, 1.14);
  const gaugeTex = createDashboardTexture();
  const gaugeCluster = new THREE.Mesh(
    new THREE.PlaneGeometry(0.46, 0.145),
    new THREE.MeshStandardMaterial({
      map: gaugeTex,
      emissive: 0x38bdf8,
      emissiveMap: gaugeTex,
      emissiveIntensity: 0.28,
      roughness: 0.45,
    })
  );
  gaugeCluster.position.set(-0.42, 1.23, 1.135);
  gaugeCluster.rotation.y = Math.PI;
  gaugeCluster.rotation.x = 0.22;
  bodyGroup.add(dashBase, dashCowl, dashScreen, gaugeCluster);

  // Tilted steering column + 3-spoke rotary steering wheel
  const colTube = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 0.38, 8), trimMat);
  colTube.rotation.x = 1.08;
  colTube.position.set(-0.42, 1.17, 1.15);
  bodyGroup.add(colTube);

  const steeringWheel = new THREE.Group();
  steeringWheel.position.set(-0.42, 1.26, 0.99);
  steeringWheel.rotation.x = 0.48;
  const swRim = new THREE.Mesh(new THREE.TorusGeometry(0.175, 0.023, 10, 24), rubberMat);
  const swHub = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.035, 12), trimMat);
  swHub.rotation.x = Math.PI / 2;
  const swSpokeH = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.038, 0.025), darkMetalMat);
  const swSpokeV = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.16, 0.025), darkMetalMat);
  swSpokeV.position.y = -0.075;
  steeringWheel.add(swRim, swHub, swSpokeH, swSpokeV);
  bodyGroup.add(steeringWheel);

  // Interior rearview mirror, gear shifter & handbrake lever
  const rvStalk = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.12, 0.022), rubberMat);
  rvStalk.position.set(0, 1.88, 1.26);
  const rvMirror = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.068, 0.03), chromeMat);
  rvMirror.position.set(0, 1.81, 1.24);
  const shifterRod = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.018, 0.34, 8), chromeMat);
  shifterRod.position.set(-0.08, 0.88, 1.0);
  shifterRod.rotation.x = -0.18;
  const shifterKnob = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 8), rubberMat);
  shifterKnob.position.set(-0.08, 1.05, 0.97);
  const handbrake = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.22, 0.045), rubberMat);
  handbrake.position.set(-0.18, 0.72, 0.56);
  handbrake.rotation.x = -0.5;
  bodyGroup.add(rvStalk, rvMirror, shifterRod, shifterKnob, handbrake);

  // Front sculpted bucket seats with headrests
  [-0.42, 0.42].forEach((sx) => {
    const cushion = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.12, 0.44), seatVinylMat);
    cushion.position.set(sx, 0.72, 0.72);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.54, 0.11), seatVinylMat);
    back.position.set(sx, 1.02, 0.5);
    back.rotation.x = -0.12;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.15, 0.09), seatTrimMat);
    head.position.set(sx, 1.35, 0.46);
    bodyGroup.add(cushion, back, head);
  });

  // Authentic facing Indonesian angkot rear passenger benches with chrome armrests
  const benchLCush = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.11, 2.02), seatVinylMat);
  benchLCush.position.set(-0.56, 0.78, -0.82);
  const benchLBack = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.36, 2.02), seatTrimMat);
  benchLBack.position.set(-0.74, 0.98, -0.82);

  const benchRCush = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.11, 1.24), seatVinylMat);
  benchRCush.position.set(0.56, 0.78, -1.22);
  const benchRBack = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.36, 1.24), seatTrimMat);
  benchRBack.position.set(0.74, 0.98, -1.22);
  bodyGroup.add(benchLCush, benchLBack, benchRCush, benchRBack);

  // Overhead interior chrome passenger grab rails
  [-0.5, 0.5].forEach((rx) => {
    const grab = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 1.85, 6), chromeMat);
    grab.rotation.x = Math.PI / 2;
    grab.position.set(rx, 1.86, -0.58);
    bodyGroup.add(grab);
  });

  // Realistic RHD Driver inside cockpit (-X)
  const driver = buildCharacter('supir', true);
  driver.group.position.set(-0.42, 0.36, 0.74);
  driver.baseY = 0.36;
  bodyGroup.add(driver.group);

  // ── 13. FOUR REALISTIC RUBBER TIRES & CONCAVE ALLOY RIMS ───────────────────
  const wheels: THREE.Object3D[] = [];
  const frontSteerPivots: THREE.Group[] = [];
  const wheelCoords: Array<[number, number, boolean]> = [
    [-0.84, 1.34, true],
    [0.84, 1.34, true],
    [-0.84, -1.26, false],
    [0.84, -1.26, false],
  ];
  for (const [wx, wz, isFront] of wheelCoords) {
    const pivot = new THREE.Group();
    pivot.position.set(wx, 0.34, wz);
    const w = buildWheelMesh(0.34, 0.22);
    pivot.add(w);
    root.add(pivot);
    wheels.push(w);
    if (isFront) frontSteerPivots.push(pivot);
  }

  return {
    root,
    bodyGroup,
    wheels,
    frontSteerPivots,
    steeringWheel,
    slidingDoor,
    doorProgress: 0,
    headlightMeshes,
    headlightCones,
    headlightSpot,
    brakeLightMats,
    leftSignalMats,
    rightSignalMats,
    reverseLightMats,
    topPaintMat,
    bottomPaintMat,
    stripeMat,
    routeSignMesh,
    plateFrontMesh,
    plateRearMesh,
    driver,
    volumetricMats,
  };
}

export function applyAngkotVariant(rig: AngkotRig, variant: AngkotVariantSpec): void {
  rig.topPaintMat.color.set(variant.topColor);
  rig.bottomPaintMat.color.set(variant.bottomColor);
  rig.stripeMat.color.set(variant.stripeColor);
  const signTex = createSignTexture(variant.routeLabel, undefined, '#0f172a', '#facc15', '#e2e8f0', 384, 96);
  const mats = rig.routeSignMesh.material as THREE.MeshStandardMaterial[];
  if (mats[4]) {
    mats[4].map?.dispose();
    mats[4].map = signTex;
    mats[4].emissiveMap = signTex;
    mats[4].needsUpdate = true;
  }
  const plateTex = createPlateTexture(variant.plate);
  const pMat = rig.plateFrontMesh.material as THREE.MeshStandardMaterial;
  pMat.map?.dispose();
  pMat.map = plateTex;
  pMat.needsUpdate = true;
  (rig.plateRearMesh.material as THREE.MeshStandardMaterial).map = plateTex;
  (rig.plateRearMesh.material as THREE.MeshStandardMaterial).needsUpdate = true;
}

/**
 * Helper for sculpted beveled profile boxes using ExtrudeGeometry along X axis (centered).
 */
function extrudeSideProfile(points: Array<[number, number]>, width: number, bevel = 0.04): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) {
    shape.lineTo(points[i][0], points[i][1]);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 6,
  });
  geo.translate(0, 0, -width * 0.5);
  // Rotate so 2D X -> world +Z (forward) and extrusion depth runs along world X (width)
  geo.rotateY(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Richer composite AI Traffic builders: Motor (matic/bebek), Becak Teluknaga,
 * Pickup (Colt/Carry bak terbuka + muatan), Mobil MPV, Bus Jetbus Trans Tangerang, & Angkot!
 */
export function buildTrafficVehicle(type: TrafficVehicleType): THREE.Group {
  const g = new THREE.Group();
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x171a20, roughness: 0.9, metalness: 0.04 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.28, metalness: 0.85 });
  const rimDarkMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.72 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.18, metalness: 0.92 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x1e242c, roughness: 0.68, metalness: 0.15 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f1c2b,
    roughness: 0.1,
    metalness: 0.32,
    clearcoat: 0.75,
    envMapIntensity: 0.8,
  });
  const headMat = new THREE.MeshStandardMaterial({ color: 0xfffbeb, emissive: 0xfff1c2, emissiveIntensity: 0.55, roughness: 0.2 });
  const drlMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, emissive: 0xe0f2fe, emissiveIntensity: 0.65, roughness: 0.2 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0x991b1b, emissive: 0xef4444, emissiveIntensity: 0.55, roughness: 0.25 });
  const amberMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xf59e0b, emissiveIntensity: 0.32, roughness: 0.3 });
  const plateMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.55 });
  const plateBlackMat = new THREE.MeshStandardMaterial({ color: 0x181c22, roughness: 0.55 });
  const plateYellowMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.52 });

  // Detailed automotive wheel (rounded tire shoulder + recessed barrel + alloy lip + 5 spokes + hub!)
  const addWheel = (x: number, y: number, z: number, r: number, w: number, spoked = false) => {
    const wg = new THREE.Group();
    wg.position.set(x, y, z);
    const tread = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w * 0.72, 16), tireMat);
    tread.rotation.z = Math.PI / 2;
    tread.castShadow = true;
    const sidewall = new THREE.Mesh(new THREE.TorusGeometry(r * 0.77, r * 0.23, 8, 16), tireMat);
    sidewall.rotation.y = Math.PI / 2;
    sidewall.scale.set(1, 1, Math.max(0.45, (w * 0.5) / (r * 0.23)));
    wg.add(tread, sidewall);

    if (spoked) {
      // Classic bicycle / becak / motorcycle spoked wire wheel
      const rimRing = new THREE.Mesh(new THREE.TorusGeometry(r * 0.74, 0.018, 6, 18), chromeMat);
      rimRing.rotation.y = Math.PI / 2;
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, w + 0.04, 8), chromeMat);
      hub.rotation.z = Math.PI / 2;
      wg.add(rimRing, hub);
      for (let s = 0; s < 6; s++) {
        const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, r * 1.46, 4), rimMat);
        sp.rotation.x = (s / 6) * Math.PI;
        wg.add(sp);
      }
    } else {
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.58, r * 0.58, w * 0.78, 14), rimDarkMat);
      barrel.rotation.z = Math.PI / 2;
      const outerSide = x >= 0 ? 1 : -1;
      const lip = new THREE.Mesh(new THREE.TorusGeometry(r * 0.56, Math.max(0.014, r * 0.05), 6, 16), rimMat);
      lip.rotation.y = Math.PI / 2;
      lip.position.x = outerSide * (w * 0.38);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.16, r * 0.16, w + 0.025, 10), chromeMat);
      hub.rotation.z = Math.PI / 2;
      wg.add(barrel, lip, hub);
      for (let s = 0; s < 5; s++) {
        const ang = (s / 5) * Math.PI * 2;
        const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.022, r * 0.44, r * 0.095), rimMat);
        spoke.position.set(outerSide * (w * 0.37), Math.cos(ang) * r * 0.31, Math.sin(ang) * r * 0.31);
        spoke.rotation.x = ang;
        wg.add(spoke);
      }
    }
    g.add(wg);
  };

  if (type === 'motor') {
    const cols = [0xb91c1c, 0x0f172a, 0x0369a1, 0xca8a04, 0x15803d, 0xf1f5f9, 0x7e22ce];
    const bodyCol = cols[Math.floor(Math.random() * cols.length)];
    const bodyMat = new THREE.MeshPhysicalMaterial({ color: bodyCol, roughness: 0.32, metalness: 0.28, clearcoat: 0.65, clearcoatRoughness: 0.18 });

    // Sculpted Indonesian matic silhouette (lower deck + rear body tail)
    const lowerGeo = extrudeSideProfile(
      [[-0.78, 0.54], [-0.36, 0.38], [0.22, 0.35], [0.56, 0.48], [0.7, 0.86], [0.52, 0.94], [0.34, 0.62], [-0.08, 0.54], [-0.42, 0.68], [-0.76, 0.72]],
      0.34,
      0.035
    );
    const lowerBody = new THREE.Mesh(lowerGeo, bodyMat);
    lowerBody.castShadow = true;

    // Floorboard mat
    const floorboard = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.06, 0.52), trimMat);
    floorboard.position.set(0, 0.4, 0.1);

    // Front apron & mudguard fender
    const frontFender = new THREE.Mesh(new THREE.CylinderGeometry(0.285, 0.285, 0.16, 10, 1, true, -0.9, 1.8), bodyMat);
    frontFender.rotation.z = Math.PI / 2;
    frontFender.position.set(0, 0.26, 0.58);
    const forkL = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.022, 0.58, 6), chromeMat);
    forkL.position.set(-0.09, 0.54, 0.5);
    forkL.rotation.x = -0.32;
    const forkR = forkL.clone();
    forkR.position.x = 0.09;

    // Handlebar cowl + grips + mirrors
    const cowl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.18, 0.24), bodyMat);
    cowl.position.set(0, 1.03, 0.4);
    cowl.rotation.x = -0.15;
    const handleBar = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.72, 6), trimMat);
    handleBar.rotation.z = Math.PI / 2;
    handleBar.position.set(0, 1.04, 0.36);
    [-0.24, 0.24].forEach((sx) => {
      const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.18, 5), trimMat);
      stalk.position.set(sx, 1.15, 0.4);
      stalk.rotation.z = sx < 0 ? 0.35 : -0.35;
      const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.075, 0.03), trimMat);
      mirror.position.set(sx + (sx < 0 ? -0.05 : 0.05), 1.24, 0.4);
      g.add(stalk, mirror);
    });

    // Stepped double seat + rear grab rail
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.13, 0.74), tireMat);
    seat.position.set(0, 0.75, -0.2);
    const grabRail = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.022, 6, 12, Math.PI), chromeMat);
    grabRail.rotation.x = Math.PI / 2;
    grabRail.rotation.z = Math.PI;
    grabRail.position.set(0, 0.8, -0.6);

    // Exhaust muffler + heat shield
    const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.055, 0.62, 8), rimDarkMat);
    exhaust.rotation.x = Math.PI / 2 - 0.12;
    exhaust.position.set(-0.23, 0.36, -0.44);
    const exTip = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.12, 8), chromeMat);
    exTip.rotation.x = Math.PI / 2 - 0.12;
    exTip.position.set(-0.23, 0.39, -0.74);

    // Headlight (angled dual LED) + taillights + license plate
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.11, 0.05), headMat);
    hl.position.set(0, 0.84, 0.73);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, 0.045), tailMat);
    tl.position.set(0, 0.72, -0.82);
    const rPlate = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.09, 0.02), plateBlackMat);
    rPlate.position.set(0, 0.56, -0.8);

    addWheel(0, 0.25, 0.58, 0.25, 0.1, true);
    addWheel(0, 0.25, -0.58, 0.25, 0.12, true);

    const rider = buildCharacter(Math.random() > 0.45 ? 'bapak' : 'siswa', true);
    rider.group.position.set(0, 0.54, -0.06);
    rider.group.scale.setScalar(0.92);
    const helmCol = cols[Math.floor(Math.random() * cols.length)];
    const helmet = new THREE.Mesh(
      new THREE.SphereGeometry(0.15, 12, 10),
      new THREE.MeshPhysicalMaterial({ color: helmCol, roughness: 0.25, metalness: 0.15, clearcoat: 0.7 })
    );
    helmet.position.set(0, 0.18, 0);
    const visor = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.145, 0.09, 10, 1, true, -0.85, 1.7), glassMat);
    visor.position.set(0, 0.17, 0.02);
    rider.headPivot.add(helmet, visor);

    g.add(lowerBody, floorboard, frontFender, forkL, forkR, cowl, handleBar, seat, grabRail, exhaust, exTip, hl, tl, rPlate, rider.group);
  } else if (type === 'becak') {
    const frameColors = [0x0f766e, 0x1d4ed8, 0x15803d, 0x991b1b];
    const fCol = frameColors[Math.floor(Math.random() * frameColors.length)];
    const frameMat = new THREE.MeshPhysicalMaterial({ color: fCol, roughness: 0.42, metalness: 0.35, clearcoat: 0.35 });
    const canopyMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.88 });
    const canopyTrimMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.72 });
    const cushionMat = new THREE.MeshStandardMaterial({ color: 0x3b1f14, roughness: 0.78 });

    // Sculpted passenger carriage tub (side-curved backrest + armrests + footrest deck!)
    const tubGeo = extrudeSideProfile(
      [[-0.08, 0.34], [0.84, 0.34], [0.92, 0.48], [0.76, 0.56], [0.68, 0.42], [0.16, 0.42], [0.06, 0.92], [-0.14, 0.92]],
      1.06,
      0.03
    );
    const tub = new THREE.Mesh(tubGeo, frameMat);
    tub.castShadow = true;

    const seatBase = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.14, 0.48), cushionMat);
    seatBase.position.set(0, 0.52, 0.36);
    const seatBack = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.46, 0.12), cushionMat);
    seatBack.position.set(0, 0.76, 0.08);
    seatBack.rotation.x = -0.14;

    // Ornate side armrests & front fender mudguards
    [-0.55, 0.55].forEach((sx) => {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.24, 0.62), frameMat);
      arm.position.set(sx, 0.62, 0.36);
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.66, 6), chromeMat);
      rail.rotation.x = Math.PI / 2;
      rail.position.set(sx, 0.76, 0.38);
      const fender = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.12, 10, 1, true, -0.85, 1.7), frameMat);
      fender.rotation.z = Math.PI / 2;
      fender.position.set(sx > 0 ? 0.64 : -0.64, 0.34, 0.42);
      g.add(arm, rail, fender);
    });

    // Curved arched folding canvas canopy with yellow front valence & chrome bows
    const canopy = new THREE.Mesh(new THREE.CylinderGeometry(0.57, 0.59, 1.12, 14, 1, false, 0, Math.PI), canopyMat);
    canopy.rotation.z = Math.PI / 2;
    canopy.scale.set(0.65, 1, 1);
    canopy.position.set(0, 1.24, 0.26);
    canopy.castShadow = true;
    const valence = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.08, 0.05), canopyTrimMat);
    valence.position.set(0, 1.22, 0.81);
    [-0.52, 0.52].forEach((sx) => {
      const poleF = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.74, 6), chromeMat);
      poleF.position.set(sx, 1.0, 0.6);
      poleF.rotation.x = 0.24;
      const poleR = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.62, 6), chromeMat);
      poleR.position.set(sx, 1.0, -0.02);
      g.add(poleF, poleR);
    });

    // Rear bicycle tubular frame + chain guard + seat + handlebars
    const topTube = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.78, 6), frameMat);
    topTube.rotation.x = Math.PI / 2 + 0.12;
    topTube.position.set(0, 0.68, -0.38);
    const downTube = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.82, 6), frameMat);
    downTube.rotation.x = Math.PI / 2 - 0.32;
    downTube.position.set(0, 0.44, -0.36);
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.68, 6), chromeMat);
    handle.rotation.z = Math.PI / 2;
    handle.position.set(0, 0.94, -0.14);
    const frontLamp = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), headMat);
    frontLamp.position.set(0, 0.56, 0.88);
    const rearRef = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.07, 0.03), tailMat);
    rearRef.position.set(0, 0.44, -1.08);

    addWheel(-0.64, 0.34, 0.42, 0.34, 0.065, true);
    addWheel(0.64, 0.34, 0.42, 0.34, 0.065, true);
    addWheel(0, 0.34, -0.78, 0.34, 0.065, true);

    const driver = buildCharacter('pedagang', true);
    driver.group.position.set(0, 0.54, -0.42);
    driver.group.scale.setScalar(0.9);
    g.add(tub, seatBase, seatBack, canopy, valence, topTube, downTube, handle, frontLamp, rearRef, driver.group);
  } else if (type === 'pickup') {
    const cabColors = [0x1e293b, 0x0369a1, 0xf1f5f9, 0x7c2d12, 0x3f6212];
    const cabCol = cabColors[Math.floor(Math.random() * cabColors.length)];
    const cabMat = new THREE.MeshPhysicalMaterial({ color: cabCol, roughness: 0.36, metalness: 0.25, clearcoat: 0.48 });
    const bedMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.68, metalness: 0.32 });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.88 });
    const tarpMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.82 });
    const sackMat = new THREE.MeshStandardMaterial({ color: 0xd6d3d1, roughness: 0.94 });

    // Sculpted Colt T120SS / Carry pickup cab with sloped windshield!
    const cabGeo = extrudeSideProfile(
      [[0.22, 0.46], [1.76, 0.46], [1.82, 0.62], [1.78, 1.04], [1.46, 1.72], [1.34, 1.78], [0.28, 1.78], [0.22, 1.66]],
      1.68,
      0.045
    );
    const cab = new THREE.Mesh(cabGeo, cabMat);
    cab.castShadow = true;
    const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.56, 0.06), glassMat);
    windshield.position.set(0, 1.41, 1.67);
    windshield.rotation.x = -0.44;
    const sideWin = new THREE.Mesh(new THREE.BoxGeometry(1.81, 0.48, 0.86), glassMat);
    sideWin.position.set(0, 1.42, 0.82);

    // Front bumper, grille, twin headlights, side mirrors, license plate
    const bumperF = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.24, 0.22), trimMat);
    bumperF.position.set(0, 0.46, 1.88);
    const grille = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.22, 0.06), chromeMat);
    grille.position.set(0, 0.78, 1.86);
    [-0.64, 0.64].forEach((sx) => {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.18, 0.06), headMat);
      hl.position.set(sx, 0.78, 1.86);
      const mir = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.22, 0.08), trimMat);
      mir.position.set(sx < 0 ? -0.96 : 0.96, 1.24, 1.38);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.04, 0.04), trimMat);
      arm.position.set(sx < 0 ? -0.88 : 0.88, 1.24, 1.38);
      g.add(hl, mir, arm);
    });
    const fPlate = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.12, 0.03), plateYellowMat);
    fPlate.position.set(0, 0.48, 1.96);

    // Ribbed cargo bed + headache rack + varied market cargo!
    const bedFloor = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.22, 2.28), bedMat);
    bedFloor.position.set(0, 0.62, -0.96);
    const wallL = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.56, 2.28), bedMat);
    wallL.position.set(-0.85, 0.98, -0.96);
    const wallR = wallL.clone();
    wallR.position.x = 0.85;
    const wallB = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.56, 0.09), bedMat);
    wallB.position.set(0, 0.98, -2.06);
    const rack = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.62, 0.06), trimMat);
    rack.position.set(0, 1.48, 0.16);
    // Horizontal bed ribs
    [-0.89, 0.89].forEach((sx) => {
      for (const ry of [0.84, 1.04, 1.18]) {
        const rib = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.045, 2.24), rimDarkMat);
        rib.position.set(sx, ry, -0.96);
        g.add(rib);
      }
    });

    const crate1 = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.56, 0.88), woodMat);
    crate1.position.set(-0.24, 1.0, -0.58);
    const tarpBox = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.52, 0.92), tarpMat);
    tarpBox.position.set(0.28, 0.98, -1.36);
    const sack = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 6), sackMat);
    sack.scale.set(1.2, 0.68, 1.0);
    sack.position.set(-0.34, 0.92, -1.5);

    // Rear bumper, taillights & plate
    const bumperR = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.18, 0.16), trimMat);
    bumperR.position.set(0, 0.46, -2.08);
    [-0.68, 0.68].forEach((sx) => {
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.14, 0.05), tailMat);
      tl.position.set(sx, 0.64, -2.11);
      g.add(tl);
    });
    const rPlate = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.12, 0.03), plateYellowMat);
    rPlate.position.set(0, 0.54, -2.14);

    addWheel(-0.82, 0.34, 1.1, 0.34, 0.21);
    addWheel(0.82, 0.34, 1.1, 0.34, 0.21);
    addWheel(-0.82, 0.34, -1.16, 0.34, 0.21);
    addWheel(0.82, 0.34, -1.16, 0.34, 0.21);
    g.add(cab, windshield, sideWin, bumperF, grille, fPlate, bedFloor, wallL, wallR, wallB, rack, crate1, tarpBox, sack, bumperR, rPlate);
  } else if (type === 'mobil') {
    // Realistic sculpted Indonesian MPV / SUV (Avanza / Xenia / Innova proportions!)
    const cols = [0xf8fafc, 0xfacc15, 0xdbeafe, 0x334155, 0xb91c1c, 0x94a3b8, 0x1e293b];
    const bodyMat = new THREE.MeshPhysicalMaterial({
      color: cols[Math.floor(Math.random() * cols.length)],
      roughness: 0.28,
      metalness: 0.32,
      clearcoat: 0.72,
      clearcoatRoughness: 0.14,
    });
    const mpvGeo = extrudeSideProfile(
      [
        [-1.96, 0.34], [1.96, 0.34], [2.04, 0.54], [1.94, 0.88], [1.34, 1.0],
        [0.72, 1.56], [0.5, 1.62], [-1.52, 1.62], [-1.86, 1.48], [-1.98, 0.94],
      ],
      1.68,
      0.06
    );
    const body = new THREE.Mesh(mpvGeo, bodyMat);
    body.castShadow = true;

    // Sloped front windshield + rear hatch glass + side window band with dark pillars
    const ws = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.66, 0.05), glassMat);
    ws.position.set(0, 1.32, 1.04);
    ws.rotation.x = -0.78;
    const rw = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.52, 0.05), glassMat);
    rw.position.set(0, 1.28, -1.78);
    rw.rotation.x = 0.44;
    const sideGlass = new THREE.Mesh(new THREE.BoxGeometry(1.81, 0.44, 2.28), glassMat);
    sideGlass.position.set(0, 1.28, -0.44);
    // B & C pillars slicing cleanly across sideGlass
    [-0.91, 0.91].forEach((sx) => {
      for (const pz of [0.16, -0.72]) {
        const pil = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.46, 0.1), trimMat);
        pil.position.set(sx, 1.28, pz);
        g.add(pil);
      }
      const mir = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.16), bodyMat);
      mir.position.set(sx < 0 ? -0.94 : 0.94, 1.04, 0.78);
      g.add(mir);
    });

    // Front grille, headlights, lower intake, rear taillights & plates
    const grille = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.18, 0.06), trimMat);
    grille.position.set(0, 0.74, 2.02);
    const chromeBar = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.04, 0.07), chromeMat);
    chromeBar.position.set(0, 0.8, 2.03);
    [-0.64, 0.64].forEach((sx) => {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.07), headMat);
      hl.position.set(sx, 0.78, 2.01);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.18, 0.06), tailMat);
      tl.position.set(sx, 0.92, -2.01);
      g.add(hl, tl);
    });
    const fPlate = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.12, 0.03), plateMat);
    fPlate.position.set(0, 0.48, 2.07);
    const rPlate = fPlate.clone();
    rPlate.position.set(0, 0.64, -2.02);

    addWheel(-0.82, 0.32, 1.26, 0.32, 0.2);
    addWheel(0.82, 0.32, 1.26, 0.32, 0.2);
    addWheel(-0.82, 0.32, -1.24, 0.32, 0.2);
    addWheel(0.82, 0.32, -1.24, 0.32, 0.2);
    g.add(body, ws, rw, sideGlass, grille, chromeBar, fPlate, rPlate);
  } else if (type === 'bus') {
    // Authentic Indonesian Coach / Trans Tangerang Jetbus-style!
    const liveries: Array<[number, number, number]> = [
      [0x0369a1, 0xf8fafc, 0xfacc15],
      [0xdc2626, 0xf8fafc, 0x0f172a],
      [0x15803d, 0xe2e8f0, 0xf59e0b],
      [0x1e3a8a, 0x38bdf8, 0xf8fafc],
    ];
    const [bMain, bStripe, bAcc] = liveries[Math.floor(Math.random() * liveries.length)];
    const busMat = new THREE.MeshPhysicalMaterial({ color: bMain, roughness: 0.32, metalness: 0.22, clearcoat: 0.58 });
    const stripeMat = new THREE.MeshStandardMaterial({ color: bStripe, roughness: 0.42 });
    const accMat = new THREE.MeshStandardMaterial({ color: bAcc, roughness: 0.4 });

    // Sculpted beveled coach shell with sloped Jetbus front forehead
    const busGeo = extrudeSideProfile(
      [[-4.4, 0.54], [4.38, 0.54], [4.54, 0.9], [4.56, 1.6], [4.42, 2.86], [4.16, 3.16], [-4.22, 3.16], [-4.45, 2.85]],
      2.34,
      0.08
    );
    const hull = new THREE.Mesh(busGeo, busMat);
    hull.castShadow = true;

    // Two-tone livery bands & side luggage bay seams
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.52, 0.42, 8.65), stripeMat);
    stripe.position.set(0, 1.18, -0.02);
    const accStripe = new THREE.Mesh(new THREE.BoxGeometry(2.53, 0.14, 8.62), accMat);
    accStripe.position.set(0, 1.44, -0.02);
    const sideGlass = new THREE.Mesh(new THREE.BoxGeometry(2.52, 1.02, 7.65), glassMat);
    sideGlass.position.set(0, 2.24, -0.08);
    // Window frame mullions along sides
    [-1.265, 1.265].forEach((sx) => {
      for (let z = -3.1; z <= 3.1; z += 1.55) {
        const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.03, 1.06, 0.12), trimMat);
        mullion.position.set(sx, 2.24, z);
        g.add(mullion);
      }
      // Luggage bay seam lines
      for (const lz of [-1.2, 0.2, 1.5]) {
        const seam = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.62, 0.04), trimMat);
        seam.position.set(sx, 0.84, lz);
        g.add(seam);
      }
      // Horn-style coach side mirrors!
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.06, 0.08), trimMat);
      arm.position.set(sx < 0 ? -1.32 : 1.32, 2.52, 4.35);
      const mir = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.42, 0.12), trimMat);
      mir.position.set(sx < 0 ? -1.44 : 1.44, 2.34, 4.44);
      g.add(arm, mir);
    });

    // Split panoramic Jetbus front windshield + upper LED route board + cowl
    const frontWsBot = new THREE.Mesh(new THREE.BoxGeometry(2.18, 0.94, 0.07), glassMat);
    frontWsBot.position.set(0, 1.98, 4.6);
    frontWsBot.rotation.x = -0.08;
    const frontWsTop = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.42, 0.07), glassMat);
    frontWsTop.position.set(0, 2.74, 4.52);
    frontWsTop.rotation.x = -0.18;
    const browBar = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.16, 0.14), accMat);
    browBar.position.set(0, 2.48, 4.59);
    const ledSign = new THREE.Mesh(
      new THREE.BoxGeometry(1.36, 0.22, 0.04),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, emissive: 0xf59e0b, emissiveIntensity: 0.72 })
    );
    ledSign.position.set(0, 2.94, 4.49);

    // Dual roof AC pods
    [-1.4, 1.4].forEach((az) => {
      const ac = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.34, 1.9), stripeMat);
      ac.position.set(0, 3.36, az);
      const acVent = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.08, 1.45), trimMat);
      acVent.position.set(0, 3.54, az);
      g.add(ac, acVent);
    });

    // Sculpted rear glass, quad projector headlights, vertical tail LEDs & yellow plates
    const rearGlass = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.88, 0.06), glassMat);
    rearGlass.position.set(0, 2.28, -4.53);
    const rearVent = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.56, 0.05), trimMat);
    rearVent.position.set(0, 1.0, -4.53);
    [-0.86, 0.86].forEach((sx) => {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.2, 0.08), headMat);
      hl.position.set(sx, 0.96, 4.63);
      const drl = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.06, 0.09), drlMat);
      drl.position.set(sx, 1.1, 4.63);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.62, 0.08), tailMat);
      tl.position.set(sx * 1.18, 1.38, -4.53);
      const turn = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.08), amberMat);
      turn.position.set(sx * 1.18, 0.96, -4.53);
      g.add(hl, drl, tl, turn);
    });
    const fPlate = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.15, 0.03), plateYellowMat);
    fPlate.position.set(0, 0.78, 4.67);
    const rPlate = fPlate.clone();
    rPlate.position.set(0, 0.78, -4.56);

    addWheel(-1.14, 0.48, 2.68, 0.48, 0.28);
    addWheel(1.14, 0.48, 2.68, 0.48, 0.28);
    addWheel(-1.14, 0.48, -2.52, 0.48, 0.34);
    addWheel(1.14, 0.48, -2.52, 0.48, 0.34);
    g.add(hull, stripe, accStripe, sideGlass, frontWsBot, frontWsTop, browBar, ledSign, rearGlass, rearVent, fPlate, rPlate);
  } else {
    // Sculpted AI Angkot matching the player's Indonesian minibus silhouette & regional palettes!
    const cols = [0x16a34a, 0xb91c1c, 0x1d4ed8, 0xc2410c];
    const topCol = [0xeab308, 0xf1f5f9, 0xdbeafe, 0xfed7aa];
    const idx = Math.floor(Math.random() * cols.length);
    const loMat = new THREE.MeshPhysicalMaterial({ color: cols[idx], roughness: 0.34, metalness: 0.18, clearcoat: 0.56 });
    const upMat = new THREE.MeshPhysicalMaterial({ color: topCol[idx], roughness: 0.38, metalness: 0.1, clearcoat: 0.45 });
    g.userData.angkotLoMat = loMat;
    g.userData.angkotUpMat = upMat;

    const loGeo = extrudeSideProfile(
      [[-1.96, 0.38], [1.98, 0.38], [2.04, 0.62], [1.98, 1.04], [-1.96, 1.04]],
      1.66,
      0.045
    );
    const lo = new THREE.Mesh(loGeo, loMat);
    lo.castShadow = true;

    const upGeo = extrudeSideProfile(
      [[-1.92, 1.0], [1.72, 1.0], [1.42, 1.88], [1.28, 1.98], [-1.84, 1.98], [-1.96, 1.82]],
      1.62,
      0.045
    );
    const up = new THREE.Mesh(upGeo, upMat);
    up.castShadow = true;

    // White horizontal beltline stripe
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.77, 0.1, 3.84), new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.48 }));
    stripe.position.set(0, 1.04, -0.02);

    // Roof ribs & trayek sign board
    for (const rx of [-0.48, -0.16, 0.16, 0.48]) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.03, 2.75), upMat);
      rib.position.set(rx, 2.025, -0.26);
      g.add(rib);
    }
    const routeBox = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.16, 0.12), trimMat);
    routeBox.position.set(0, 2.08, 0.98);

    // Sloped front windshield, rear window & framed side windows
    const ws = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.68, 0.05), glassMat);
    ws.position.set(0, 1.5, 1.65);
    ws.rotation.x = -0.32;
    const rw = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.54, 0.05), glassMat);
    rw.position.set(0, 1.5, -1.99);
    const sideGlass = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.52, 3.0), glassMat);
    sideGlass.position.set(0, 1.52, -0.22);
    [-0.885, 0.885].forEach((sx) => {
      for (const pz of [0.55, -0.28, -1.08]) {
        const pil = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.56, 0.09), upMat);
        pil.position.set(sx, 1.52, pz);
        g.add(pil);
      }
      const mir = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.18, 0.06), trimMat);
      mir.position.set(sx < 0 ? -0.94 : 0.94, 1.32, 1.38);
      g.add(mir);
    });

    // Bumpers, headlights, vertical tail lamps, yellow angkot plates
    const bumperF = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.2, 0.16), trimMat);
    bumperF.position.set(0, 0.44, 2.02);
    const bumperR = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.2, 0.16), loMat);
    bumperR.position.set(0, 0.44, -1.98);
    [-0.64, 0.64].forEach((sx) => {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.18, 0.06), headMat);
      hl.position.set(sx, 0.82, 2.06);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.34, 0.06), tailMat);
      tl.position.set(sx * 1.12, 0.78, -2.01);
      g.add(hl, tl);
    });
    const fPlate = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.12, 0.03), plateYellowMat);
    fPlate.position.set(0, 0.46, 2.11);
    const rPlate = fPlate.clone();
    rPlate.position.set(0, 0.68, -2.03);

    addWheel(-0.82, 0.33, 1.24, 0.33, 0.2);
    addWheel(0.82, 0.33, 1.24, 0.33, 0.2);
    addWheel(-0.82, 0.33, -1.24, 0.33, 0.2);
    addWheel(0.82, 0.33, -1.24, 0.33, 0.2);
    g.add(lo, up, stripe, routeBox, ws, rw, sideGlass, bumperF, bumperR, fPlate, rPlate);
  }
  return g;
}

const REGIONAL_ANGKOT_PALETTES: Record<'teluknaga' | 'tangerang' | 'banten', Array<[number, number]>> = {
  teluknaga: [
    [0x1d4ed8, 0xdbeafe],
    [0xd4a017, 0x15803d],
    [0xb91c1c, 0xe2e8f0],
    [0xc2410c, 0xfed7aa],
  ],
  tangerang: [
    [0xdc2626, 0x38bdf8],
    [0xd4a017, 0x38bdf8],
    [0x1e3a8a, 0x2563eb],
    [0x16a34a, 0x2563eb],
  ],
  banten: [
    [0xdc2626, 0x1d4ed8],
    [0x94a3b8, 0xe2e8f0],
    [0x64748b, 0xcbd5e1],
    [0xb91c1c, 0x2563eb],
  ],
};

export function applyRegionalAngkotLivery(
  mesh: THREE.Group,
  levelId: 'teluknaga' | 'tangerang' | 'banten',
  seed: number
): void {
  const loMat = mesh.userData.angkotLoMat as THREE.MeshPhysicalMaterial | undefined;
  const upMat = mesh.userData.angkotUpMat as THREE.MeshStandardMaterial | undefined;
  if (!loMat || !upMat) return;
  const list = REGIONAL_ANGKOT_PALETTES[levelId];
  const [loCol, upCol] = list[Math.abs(seed) % list.length];
  loMat.color.setHex(loCol);
  upMat.color.setHex(upCol);
}
