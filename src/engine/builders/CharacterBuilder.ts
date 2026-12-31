import * as THREE from 'three';

export type NpcArchetype =
  | 'supir'
  | 'bapak'
  | 'ibu'
  | 'siswa'
  | 'siswi'
  | 'polisi'
  | 'pedagang';

export interface AnimatedCharacter {
  group: THREE.Group;
  torsoPivot: THREE.Group;
  headPivot: THREE.Group;
  leftArmPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  leftLegPivot: THREE.Group;
  rightLegPivot: THREE.Group;
  phase: number;
  baseY: number;
  /** Reaction Beat: nengok dulu, baru kaget */
  reactionTimer: number;
  reactionTargetYaw: number;
  /** Optional sidewalk patrol walking */
  walkA?: { x: number; z: number };
  walkB?: { x: number; z: number };
  walkT?: number;
  walkDir?: number;
  walkSpeed?: number;
}

const ARCHETYPE_PALETTES: Record<
  NpcArchetype,
  { skin: number; shirt: number; pants: number; hair: number; hat?: number; hijab?: number; vest?: number; skirt?: boolean; bag?: number }
> = {
  supir: { skin: 0xc28a62, shirt: 0x1d4ed8, pants: 0x1f2937, hair: 0x1c1917, hat: 0x1e3a8a },
  polisi: { skin: 0xbf865f, shirt: 0x5d5342, pants: 0x2d2922, hair: 0x1c1917, hat: 0x18181b, vest: 0xa3e635 },
  bapak: { skin: 0xb67e56, shirt: 0x7c4d35, pants: 0x27272a, hair: 0x262626 },
  ibu: { skin: 0xc7926d, shirt: 0x6b3a7f, pants: 0x3b224a, hair: 0x1c1917, hijab: 0x8b4da8, skirt: true },
  siswa: { skin: 0xc58e66, shirt: 0xe2e8f0, pants: 0x334155, hair: 0x18181b, bag: 0x1e293b },
  siswi: { skin: 0xc99672, shirt: 0xe2e8f0, pants: 0x1e3a8a, hair: 0x18181b, hijab: 0xdbeafe, skirt: true },
  pedagang: { skin: 0xb47952, shirt: 0x15803d, pants: 0x1e293b, hair: 0x1c1917, hat: 0x166534 },
};

/**
 * More realistic proportioned multi-part Indonesian NPC (~1.72m tall, natural 1:7 head-to-body ratio)
 * matching uploaded reference sheets (Supir, Polisi/Dishub, Bapak, Ibu Hijab, Siswa/Siswi SMA, Pedagang).
 */
export function buildCharacter(archetype: NpcArchetype, seated = false): AnimatedCharacter {
  const p = ARCHETYPE_PALETTES[archetype];
  const group = new THREE.Group();
  group.name = `npc_${archetype}`;

  const skinMat = new THREE.MeshStandardMaterial({ color: p.skin, roughness: 0.72, metalness: 0.0 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: p.shirt, roughness: 0.86, metalness: 0.0 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: p.pants, roughness: 0.9, metalness: 0.0 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: 0x141619, roughness: 0.55, metalness: 0.06 });
  const hairMat = new THREE.MeshStandardMaterial({ color: p.hair, roughness: 0.88, metalness: 0.0 });

  // Natural hips height (~0.84m)
  const hipY = seated ? 0.42 : 0.84;

  // Tapered thighs/calves legs with rounded shoes
  const buildLeg = (x: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, hipY, 0);
    if (p.skirt && !seated) {
      const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.044, 0.36, 10), skinMat);
      shin.position.y = -0.6;
      const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.065, 0.2), shoeMat);
      shoe.position.set(0, -0.8, 0.045);
      pivot.add(shin, shoe);
    } else {
      const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.068, 0.42, 10), pantsMat);
      thigh.position.y = -0.2;
      thigh.castShadow = !seated;
      const calf = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.05, 0.38, 10), pantsMat);
      calf.position.y = -0.57;
      calf.castShadow = !seated;
      const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.075, 0.22), shoeMat);
      shoe.position.set(0, -0.8, 0.045);
      pivot.add(thigh, calf, shoe);
    }
    if (seated) pivot.rotation.x = -Math.PI / 2.2;
    return pivot;
  };

  const leftLegPivot = buildLeg(-0.095);
  const rightLegPivot = buildLeg(0.095);
  group.add(leftLegPivot, rightLegPivot);

  // Pelvis / Skirt
  if (p.skirt && !seated) {
    const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.21, 0.68, 14), pantsMat);
    skirt.position.set(0, hipY - 0.26, 0);
    skirt.castShadow = true;
    group.add(skirt);
  } else {
    const pelvis = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.14, 0.14, 12), pantsMat);
    pelvis.position.set(0, hipY + 0.02, 0);
    group.add(pelvis);
  }

  // Torso pivoted at waist
  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, hipY + 0.06, 0);

  // Slightly tapered realistic chest & waist
  const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.14, 0.46, 12), shirtMat);
  chest.position.y = 0.25;
  chest.scale.set(1.18, 1.0, 0.72);
  chest.castShadow = !seated;
  torsoPivot.add(chest);

  // Collar / shoulder bridge
  const shoulders = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.26, 6, 10), shirtMat);
  shoulders.rotation.z = Math.PI / 2;
  shoulders.position.y = 0.44;
  shoulders.scale.set(1, 1, 0.86);
  torsoPivot.add(shoulders);

  // Vest for Polisi / Dishub
  if (p.vest) {
    const vestMat = new THREE.MeshStandardMaterial({ color: p.vest, roughness: 0.58, metalness: 0.0 });
    const vest = new THREE.Mesh(new THREE.CylinderGeometry(0.178, 0.15, 0.34, 12), vestMat);
    vest.position.y = 0.26;
    vest.scale.set(1.18, 1.0, 0.75);
    const refl = new THREE.Mesh(
      new THREE.BoxGeometry(0.36, 0.035, 0.26),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.25, metalness: 0.65 })
    );
    refl.position.y = 0.22;
    torsoPivot.add(vest, refl);
  }

  // Backpack for Siswa SMA
  if (p.bag) {
    const bag = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.32, 0.12),
      new THREE.MeshStandardMaterial({ color: p.bag, roughness: 0.88 })
    );
    bag.position.set(0, 0.29, -0.15);
    torsoPivot.add(bag);
  }

  // Head pivoted at neck (realistic smaller head ratio!)
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.52, 0);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.06, 0.09, 10), skinMat);
  neck.position.y = 0.03;
  headPivot.add(neck);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.118, 14, 12), skinMat);
  head.position.y = 0.16;
  head.scale.set(0.88, 1.08, 0.94);
  head.castShadow = !seated;
  headPivot.add(head);

  // Nose & ears for natural profile silhouette
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.042, 6), skinMat);
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, 0.155, 0.115);
  headPivot.add(nose);

  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.22 });
  const eyeGeo = new THREE.SphereGeometry(0.014, 8, 8);
  [-0.038, 0.038].forEach((ex) => {
    const eye = new THREE.Mesh(eyeGeo, eyeMat);
    eye.position.set(ex, 0.178, 0.098);
    headPivot.add(eye);
  });

  // Hair / Hijab / Hat
  if (p.hijab) {
    const hijabMat = new THREE.MeshStandardMaterial({ color: p.hijab, roughness: 0.85 });
    const wrap = new THREE.Mesh(
      new THREE.SphereGeometry(0.132, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.72),
      hijabMat
    );
    wrap.position.set(0, 0.165, -0.014);
    wrap.rotation.x = -0.22;
    const drape = new THREE.Mesh(new THREE.CylinderGeometry(0.098, 0.165, 0.22, 12), hijabMat);
    drape.position.set(0, 0.015, -0.018);
    headPivot.add(wrap, drape);
  } else {
    const hair = new THREE.Mesh(
      new THREE.SphereGeometry(0.124, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.56),
      hairMat
    );
    hair.position.set(0, 0.185, -0.008);
    hair.rotation.x = -0.18;
    headPivot.add(hair);
  }

  if (p.hat) {
    const hatMat = new THREE.MeshStandardMaterial({ color: p.hat, roughness: 0.62 });
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.122, 0.128, 0.072, 14), hatMat);
    crown.position.y = 0.25;
    const brim = new THREE.Mesh(new THREE.BoxGeometry(0.165, 0.018, 0.12), hatMat);
    brim.position.set(0, 0.228, 0.115);
    brim.rotation.x = 0.12;
    headPivot.add(crown, brim);
  }

  torsoPivot.add(headPivot);

  // Arms pivoted at shoulders
  const buildArm = (x: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, 0.43, 0);
    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.044, 0.26, 8), shirtMat);
    upper.position.y = -0.13;
    upper.castShadow = !seated;
    const fore = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.036, 0.24, 8), skinMat);
    fore.position.y = -0.36;
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.038, 8, 8), skinMat);
    hand.position.y = -0.49;
    pivot.add(upper, fore, hand);
    if (seated) {
      pivot.rotation.x = -0.95;
      pivot.rotation.z = x < 0 ? -0.14 : 0.14;
    }
    return pivot;
  };

  const leftArmPivot = buildArm(-0.225);
  const rightArmPivot = buildArm(0.225);
  torsoPivot.add(leftArmPivot, rightArmPivot);
  group.add(torsoPivot);

  return {
    group,
    torsoPivot,
    headPivot,
    leftArmPivot,
    rightArmPivot,
    leftLegPivot,
    rightLegPivot,
    phase: Math.random() * Math.PI * 2,
    baseY: 0,
    reactionTimer: 0,
    reactionTargetYaw: 0,
  };
}

export function triggerReactionBeat(npc: AnimatedCharacter, sourceWorldX: number, sourceWorldZ: number): void {
  const worldPos = npc.group.position;
  const dx = sourceWorldX - worldPos.x;
  const dz = sourceWorldZ - worldPos.z;
  const desiredWorldYaw = Math.atan2(dx, dz);
  let rel = desiredWorldYaw - npc.group.rotation.y;
  while (rel > Math.PI) rel -= Math.PI * 2;
  while (rel < -Math.PI) rel += Math.PI * 2;
  npc.reactionTargetYaw = THREE.MathUtils.clamp(rel, -1.25, 1.25);
  npc.reactionTimer = 1.6;
}

export function updateCharacterAnimation(
  npc: AnimatedCharacter,
  elapsed: number,
  dt: number,
  idleEnabled: boolean,
  reactionEnabled: boolean,
  seated = false
): void {
  // Optional sidewalk patrol walking
  let walkSpeed = 0;
  if (!seated && npc.walkA && npc.walkB && npc.reactionTimer <= 0.1) {
    const sp = npc.walkSpeed ?? 1.2;
    const len = Math.hypot(npc.walkB.x - npc.walkA.x, npc.walkB.z - npc.walkA.z) || 1;
    let t = (npc.walkT ?? 0) + ((npc.walkDir ?? 1) * sp * dt) / len;
    if (t >= 1) {
      t = 1;
      npc.walkDir = -1;
    } else if (t <= 0) {
      t = 0;
      npc.walkDir = 1;
    }
    npc.walkT = t;
    const nx = THREE.MathUtils.lerp(npc.walkA.x, npc.walkB.x, t);
    const nz = THREE.MathUtils.lerp(npc.walkA.z, npc.walkB.z, t);
    const dx = (npc.walkB.x - npc.walkA.x) * (npc.walkDir ?? 1);
    const dz = (npc.walkB.z - npc.walkA.z) * (npc.walkDir ?? 1);
    npc.group.position.x = nx;
    npc.group.position.z = nz;
    npc.group.rotation.y = Math.atan2(dx, dz);
    walkSpeed = sp;
  }

  const t = elapsed + npc.phase;
  const breath = idleEnabled ? Math.sin(t * 2.1) : 0;
  const sway = idleEnabled ? Math.sin(t * 0.9) : 0;

  let targetHeadYaw = idleEnabled ? sway * 0.14 : 0;
  let targetHeadPitch = idleEnabled ? breath * 0.04 : 0;
  let targetTorsoX = idleEnabled ? breath * 0.024 : 0;
  let targetTorsoZ = idleEnabled ? sway * 0.02 : 0;
  let targetTorsoScaleY = idleEnabled ? 1 + breath * 0.026 : 1;
  let targetArmRaise = seated ? -0.95 : 0;
  let hopY = 0;

  if (reactionEnabled && npc.reactionTimer > 0) {
    npc.reactionTimer = Math.max(0, npc.reactionTimer - dt);
    const e = 1.6 - npc.reactionTimer;
    if (e < 0.32) {
      // Phase 1: nengok dulu!
      const p = e / 0.32;
      const ease = 1 - Math.pow(1 - p, 3);
      targetHeadYaw = npc.reactionTargetYaw * ease;
      targetHeadPitch = -0.06 * ease;
    } else if (e < 1.05) {
      // Phase 2: baru kaget!
      const p = (e - 0.32) / 0.73;
      const shock = Math.sin(p * Math.PI);
      const decay = 1 - p * 0.5;
      targetHeadYaw = npc.reactionTargetYaw * decay;
      targetHeadPitch = -0.2 * shock;
      targetTorsoX = -0.22 * shock;
      targetArmRaise = seated ? -1.25 * shock - 0.65 * (1 - shock) : -1.75 * shock;
      if (!seated) hopY = Math.max(0, Math.sin(p * Math.PI * 1.4)) * 0.24;
    } else {
      const rem = 1 - (e - 1.05) / 0.55;
      targetHeadYaw = npc.reactionTargetYaw * 0.4 * rem;
      targetTorsoX = -0.04 * rem;
      targetArmRaise = seated ? -0.95 : -0.22 * rem;
    }
  }

  const damp = 1 - Math.exp(-12 * Math.min(dt, 0.05));
  npc.headPivot.rotation.y = THREE.MathUtils.lerp(npc.headPivot.rotation.y, targetHeadYaw, damp);
  npc.headPivot.rotation.x = THREE.MathUtils.lerp(npc.headPivot.rotation.x, targetHeadPitch, damp);
  npc.torsoPivot.rotation.x = THREE.MathUtils.lerp(npc.torsoPivot.rotation.x, targetTorsoX, damp);
  npc.torsoPivot.rotation.z = THREE.MathUtils.lerp(npc.torsoPivot.rotation.z, targetTorsoZ, damp);
  npc.torsoPivot.scale.y = THREE.MathUtils.lerp(npc.torsoPivot.scale.y, targetTorsoScaleY, damp);
  npc.group.position.y = npc.baseY + hopY;

  if (!seated && walkSpeed > 0.05) {
    const g = Math.sin(elapsed * walkSpeed * 3.1 + npc.phase);
    npc.leftLegPivot.rotation.x = g * 0.52;
    npc.rightLegPivot.rotation.x = -g * 0.52;
    npc.leftArmPivot.rotation.x = -g * 0.42;
    npc.rightArmPivot.rotation.x = g * 0.42;
  } else if (!seated) {
    npc.leftLegPivot.rotation.x = THREE.MathUtils.lerp(npc.leftLegPivot.rotation.x, 0, damp);
    npc.rightLegPivot.rotation.x = THREE.MathUtils.lerp(npc.rightLegPivot.rotation.x, 0, damp);
    npc.leftArmPivot.rotation.x = THREE.MathUtils.lerp(npc.leftArmPivot.rotation.x, targetArmRaise + breath * 0.03, damp);
    npc.rightArmPivot.rotation.x = THREE.MathUtils.lerp(npc.rightArmPivot.rotation.x, targetArmRaise - breath * 0.03, damp);
  } else {
    npc.leftArmPivot.rotation.x = THREE.MathUtils.lerp(npc.leftArmPivot.rotation.x, targetArmRaise, damp);
    npc.rightArmPivot.rotation.x = THREE.MathUtils.lerp(npc.rightArmPivot.rotation.x, targetArmRaise, damp);
  }
}
