import * as THREE from 'three';

function hash2D(x: number, y: number, seed = 13): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

export interface PbrTextureSet {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  displacementMap: THREE.CanvasTexture;
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.max(1, anisotropy);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a linear normal map from a heightfield Float32Array.
 */
function buildNormalCanvas(height: Float32Array, size: number, strength = 2.5): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const d = img.data;

  const sample = (x: number, y: number) => {
    const wx = ((x % size) + size) % size;
    const wy = ((y % size) + size) % size;
    return height[wy * size + wx];
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const hL = sample(x - 1, y);
      const hR = sample(x + 1, y);
      const hD = sample(x, y - 1);
      const hU = sample(x, y + 1);
      const nx = (hL - hR) * strength;
      const ny = (hD - hU) * strength;
      const nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);
      const i = (y * size + x) * 4;
      d[i] = Math.round((nx * invLen * 0.5 + 0.5) * 255);
      d[i + 1] = Math.round((ny * invLen * 0.5 + 0.5) * 255);
      d[i + 2] = Math.round((nz * invLen * 0.5 + 0.5) * 255);
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

export function createRoadPbrSet(
  surface: 'aspal' | 'beton' | 'tambalan',
  anisotropy: number
): PbrTextureSet {
  const size = 256;
  const colorC = document.createElement('canvas');
  const roughC = document.createElement('canvas');
  const dispC = document.createElement('canvas');
  colorC.width = roughC.width = dispC.width = size;
  colorC.height = roughC.height = dispC.height = size;

  const cCtx = colorC.getContext('2d')!;
  const rCtx = roughC.getContext('2d')!;
  const dCtx = dispC.getContext('2d')!;
  const cImg = cCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const dImg = dCtx.createImageData(size, size);
  const height = new Float32Array(size * size);

  const seed = surface === 'aspal' ? 7 : surface === 'beton' ? 19 : 31;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = y * size + x;
      const i = idx * 4;
      const grain = hash2D(x, y, seed);
      const coarse = hash2D(Math.floor(x / 6), Math.floor(y / 6), seed + 3);
      let h = grain * 0.45 + coarse * 0.55;

      let base = 62;
      let tintR = 0;
      let tintG = 0;
      let tintB = 2;
      let rough = 195;

      if (surface === 'beton') {
        base = 128;
        tintR = 4;
        tintG = 3;
        tintB = -2;
        rough = 215;
        // Concrete expansion joints
        if (y % 128 < 2) {
          base -= 36;
          h -= 0.4;
          rough = 235;
        }
      } else if (surface === 'tambalan') {
        base = 76;
        tintR = 6;
        tintG = 3;
        tintB = -2;
        rough = 205;
        // Patched asphalt blotches
        const patch = hash2D(Math.floor(x / 36), Math.floor(y / 36), 47);
        if (patch > 0.65) {
          base = 46;
          rough = 150;
          h += 0.22;
        }
      }

      const v = Math.max(18, Math.min(240, Math.round(base + (grain - 0.5) * 28 + (coarse - 0.5) * 20)));
      cImg.data[i] = Math.max(0, Math.min(255, v + tintR));
      cImg.data[i + 1] = Math.max(0, Math.min(255, v + tintG));
      cImg.data[i + 2] = Math.max(0, Math.min(255, v + tintB));
      cImg.data[i + 3] = 255;

      const rv = Math.max(40, Math.min(255, Math.round(rough + (grain - 0.5) * 40)));
      rImg.data[i] = rImg.data[i + 1] = rImg.data[i + 2] = rv;
      rImg.data[i + 3] = 255;

      height[idx] = h;
      const dv = Math.max(0, Math.min(255, Math.round(h * 255)));
      dImg.data[i] = dImg.data[i + 1] = dImg.data[i + 2] = dv;
      dImg.data[i + 3] = 255;
    }
  }

  cCtx.putImageData(cImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  dCtx.putImageData(dImg, 0, 0);

  // Subtle dashed center line & solid edge markings on U axis (width across road)
  cCtx.fillStyle = 'rgba(241, 245, 249, 0.88)';
  cCtx.fillRect(10, 0, 5, size);
  cCtx.fillRect(size - 15, 0, 5, size);
  cCtx.fillStyle = surface === 'beton' ? 'rgba(251, 191, 36, 0.82)' : 'rgba(248, 250, 252, 0.9)';
  for (let y = 16; y < size; y += 64) {
    cCtx.fillRect(size / 2 - 3, y, 6, 34);
  }

  const normalC = buildNormalCanvas(height, size, 2.2);

  return {
    map: finalizeTexture(colorC, true, anisotropy, 1, 1),
    normalMap: finalizeTexture(normalC, false, anisotropy, 1, 1),
    roughnessMap: finalizeTexture(roughC, false, anisotropy, 1, 1),
    displacementMap: finalizeTexture(dispC, false, anisotropy, 1, 1),
  };
}

export function createTerrainPbrSet(anisotropy: number): PbrTextureSet {
  const size = 256;
  const colorC = document.createElement('canvas');
  const roughC = document.createElement('canvas');
  const dispC = document.createElement('canvas');
  colorC.width = roughC.width = dispC.width = size;
  colorC.height = roughC.height = dispC.height = size;

  const cCtx = colorC.getContext('2d')!;
  const rCtx = roughC.getContext('2d')!;
  const dCtx = dispC.getContext('2d')!;
  const cImg = cCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const dImg = dCtx.createImageData(size, size);
  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = y * size + x;
      const i = idx * 4;
      const g = hash2D(x, y, 91);
      const patch = hash2D(Math.floor(x / 8), Math.floor(y / 8), 97);
      const h = g * 0.4 + patch * 0.6;
      height[idx] = h;

      // Lush tropical Indonesian grass mixed with warm soil flecks
      const isSoil = patch > 0.78;
      const r = isSoil ? 112 + g * 24 : 74 + g * 26 + patch * 18;
      const gr = isSoil ? 96 + g * 18 : 118 + g * 34 + patch * 20;
      const b = isSoil ? 64 + g * 14 : 46 + g * 18;
      cImg.data[i] = Math.round(r);
      cImg.data[i + 1] = Math.round(gr);
      cImg.data[i + 2] = Math.round(b);
      cImg.data[i + 3] = 255;

      const rv = Math.round(215 + g * 35);
      rImg.data[i] = rImg.data[i + 1] = rImg.data[i + 2] = rv;
      rImg.data[i + 3] = 255;

      const dv = Math.round(h * 255);
      dImg.data[i] = dImg.data[i + 1] = dImg.data[i + 2] = dv;
      dImg.data[i + 3] = 255;
    }
  }

  cCtx.putImageData(cImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  dCtx.putImageData(dImg, 0, 0);
  const normalC = buildNormalCanvas(height, size, 2.0);

  return {
    map: finalizeTexture(colorC, true, anisotropy, 42, 42),
    normalMap: finalizeTexture(normalC, false, anisotropy, 42, 42),
    roughnessMap: finalizeTexture(roughC, false, anisotropy, 42, 42),
    displacementMap: finalizeTexture(dispC, false, anisotropy, 42, 42),
  };
}

export function createRoofPbrTexture(anisotropy: number): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
} {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const height = new Float32Array(size * size);

  ctx.fillStyle = '#a44a2a';
  ctx.fillRect(0, 0, size, size);

  for (let row = 0; row < 8; row++) {
    const y = row * 16;
    for (let col = 0; col < 8; col++) {
      const x = col * 16 + (row % 2 === 0 ? 0 : 8);
      const jitter = (hash2D(col, row, 123) - 0.5) * 28;
      const r = Math.min(255, Math.max(80, Math.round(176 + jitter)));
      const g = Math.min(255, Math.max(40, Math.round(78 + jitter * 0.6)));
      const b = Math.min(255, Math.max(20, Math.round(44 + jitter * 0.4)));
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(x, y, 15, 14);
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.fillRect(x, y + 14, 15, 2);
    }
  }

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const ridge = Math.sin((x / 16) * Math.PI * 2) * 0.5 + 0.5;
      const step = (y % 16) / 16;
      height[y * size + x] = ridge * 0.65 + step * 0.35;
    }
  }

  return {
    map: finalizeTexture(c, true, anisotropy, 2, 2),
    normalMap: finalizeTexture(buildNormalCanvas(height, size, 3.0), false, anisotropy, 2, 2),
  };
}

export function createCurbStripeTexture(anisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#f1f5f9' : '#1e293b';
    ctx.fillRect(i * 32, 0, 32, 64);
  }
  return finalizeTexture(c, true, anisotropy, 10, 1);
}

export function createSignTexture(
  title: string,
  subtitle: string | undefined,
  bgColor: string,
  fgColor: string,
  borderColor = '#f8fafc',
  width = 512,
  height = 192
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = borderColor;
  ctx.lineWidth = Math.max(6, Math.round(height * 0.055));
  ctx.strokeRect(10, 10, width - 20, height - 20);

  ctx.fillStyle = fgColor;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (subtitle) {
    ctx.font = `800 ${Math.round(height * 0.31)}px "Barlow Condensed", sans-serif`;
    ctx.fillText(title, width / 2, height * 0.39);
    ctx.font = `600 ${Math.round(height * 0.19)}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillStyle = fgColor;
    ctx.globalAlpha = 0.92;
    ctx.fillText(subtitle, width / 2, height * 0.71);
    ctx.globalAlpha = 1;
  } else {
    ctx.font = `800 ${Math.round(height * 0.42)}px "Barlow Condensed", sans-serif`;
    ctx.fillText(title, width / 2, height * 0.52);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createDirectionSignTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 320;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#0f6a40';
  ctx.fillRect(0, 0, 512, 320);
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 10;
  ctx.strokeRect(12, 12, 488, 296);

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 44px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('Teluknaga', 42, 88);
  ctx.fillText('Tangerang', 42, 172);
  ctx.fillText('Tanjung Pasir', 42, 256);
  ctx.textAlign = 'right';
  ctx.fillText('↑', 468, 88);
  ctx.fillText('↑', 468, 172);
  ctx.fillText('↑', 468, 256);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createPlateTexture(plate: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 72;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#facc15'; // Iconic yellow Indonesian public transport (angkot) plate!
  ctx.fillRect(0, 0, 256, 72);
  ctx.strokeStyle = '#111827';
  ctx.lineWidth = 5;
  ctx.strokeRect(4, 4, 248, 64);
  ctx.fillStyle = '#111827';
  ctx.font = '800 36px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(plate, 128, 38);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createSpeedSignTexture(limit: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.arc(128, 128, 118, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#dc2626';
  ctx.lineWidth = 28;
  ctx.beginPath();
  ctx.arc(128, 128, 102, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#0f172a';
  ctx.font = '800 108px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(limit), 128, 134);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createDashboardTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 160;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 512, 160);

  // Two analog dial clusters
  const drawDial = (cx: number, label: string, color: string) => {
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(cx, 84, 56, Math.PI * 0.75, Math.PI * 2.25);
    ctx.stroke();
    ctx.strokeStyle = color;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, 84, 56, Math.PI * 0.75, Math.PI * 1.65);
    ctx.stroke();
    for (let i = 0; i <= 8; i++) {
      const a = Math.PI * 0.75 + (i / 8) * Math.PI * 1.5;
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 44, 84 + Math.sin(a) * 44);
      ctx.lineTo(cx + Math.cos(a) * 53, 84 + Math.sin(a) * 53);
      ctx.stroke();
    }
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '700 18px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(label, cx, 128);
  };
  drawDial(150, 'KM/H', '#f59e0b');
  drawDial(362, 'RPM', '#38bdf8');

  // Center indicator lights strip
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(228, 52, 56, 62);
  ctx.fillStyle = '#22c55e';
  ctx.fillRect(238, 64, 14, 10);
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(260, 64, 14, 10);
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(238, 86, 36, 12);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 10, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(0,0,0,0.68)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.28)');
  grad.addColorStop(1, 'rgba(0,0,0,0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Procedural Indonesian residential house facade texture (SRGB):
 * plaster wall + ceramic base plinth + wooden door + framed windows + louver vents + subtle weathering.
 */
export function createHouseFacadeTexture(variantIdx: number, anisotropy = 1): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 192;
  const ctx = c.getContext('2d')!;

  const wallPalette = ['#d8d1c3', '#cfd6cc', '#d4c9be', '#c7d2dc', '#dbd0b8', '#d2c3c0'];
  const trimPalette = ['#5c4033', '#334155', '#4a5568', '#6b4226', '#2f4858', '#523a28'];
  const baseWall = wallPalette[variantIdx % wallPalette.length];
  const trim = trimPalette[variantIdx % trimPalette.length];

  // Plaster background
  ctx.fillStyle = baseWall;
  ctx.fillRect(0, 0, 256, 192);

  // Subtle vertical weathering streaks & damp lower base
  const stainGrad = ctx.createLinearGradient(0, 148, 0, 192);
  stainGrad.addColorStop(0, 'rgba(60, 55, 45, 0.0)');
  stainGrad.addColorStop(1, 'rgba(45, 42, 36, 0.34)');
  ctx.fillStyle = stainGrad;
  ctx.fillRect(0, 148, 256, 44);

  // Ceramic porch dado plinth
  ctx.fillStyle = '#8b8378';
  ctx.fillRect(0, 162, 256, 30);
  ctx.strokeStyle = 'rgba(0,0,0,0.18)';
  ctx.lineWidth = 1;
  for (let x = 0; x < 256; x += 24) {
    ctx.beginPath();
    ctx.moveTo(x, 162);
    ctx.lineTo(x, 192);
    ctx.stroke();
  }

  // Upper eave shadow band
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.fillRect(0, 0, 256, 14);

  // Wooden front door (left-center)
  ctx.fillStyle = trim;
  ctx.fillRect(98, 74, 52, 114);
  ctx.fillStyle = '#6f4c34';
  ctx.fillRect(104, 80, 40, 104);
  ctx.fillStyle = 'rgba(20,16,12,0.25)';
  ctx.fillRect(109, 88, 30, 38);
  ctx.fillRect(109, 134, 30, 42);
  // Door brass knob
  ctx.fillStyle = '#eab308';
  ctx.fillRect(137, 130, 4, 8);
  // Ventilation roster above door
  ctx.fillStyle = '#1f2937';
  ctx.fillRect(102, 54, 44, 13);

  // Helper to draw realistic framed Indonesian window with curtain tint & mullions
  const drawWin = (wx: number, wy: number, ww: number, wh: number) => {
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(wx - 4, wy - 4, ww + 8, wh + 8);
    ctx.fillStyle = trim;
    ctx.fillRect(wx, wy, ww, wh);
    ctx.fillStyle = '#172330';
    ctx.fillRect(wx + 4, wy + 4, ww - 8, wh - 8);
    // Subtle interior glass sheen
    ctx.fillStyle = 'rgba(148, 197, 255, 0.18)';
    ctx.fillRect(wx + 6, wy + 6, ww * 0.4, wh - 12);
    // Mullion crossbar
    ctx.fillStyle = trim;
    ctx.fillRect(wx + ww * 0.5 - 2, wy, 4, wh);
    ctx.fillRect(wx, wy + wh * 0.55 - 2, ww, 3);
    // Louver vent above window
    ctx.fillStyle = '#1f2937';
    ctx.fillRect(wx + 4, wy - 16, ww - 8, 9);
    // Window sill
    ctx.fillStyle = '#64748b';
    ctx.fillRect(wx - 6, wy + wh + 2, ww + 12, 6);
  };

  drawWin(24, 72, 52, 62);
  drawWin(176, 72, 52, 62);

  // Subtle decorative brick/stone accent strip beside door
  ctx.fillStyle = 'rgba(120, 82, 54, 0.28)';
  ctx.fillRect(86, 48, 8, 144);
  ctx.fillRect(156, 48, 8, 144);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, anisotropy);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Procedural 2-story Indonesian Ruko facade texture (SRGB):
 * concrete bands + aluminum glass windows + AC condenser + rolling gate ground accents.
 */
export function createRukoFacadeTexture(variantIdx: number, anisotropy = 1): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  const palette = ['#cbd2d9', '#d6cfc2', '#bfd0dc', '#d5c7be', '#c2cdc2'];
  const accent = ['#334155', '#7c2d12', '#1e3a8a', '#065f46', '#475569'];
  ctx.fillStyle = palette[variantIdx % palette.length];
  ctx.fillRect(0, 0, 256, 256);

  // Concrete horizontal cornice bands & weathering streaks
  ctx.fillStyle = accent[variantIdx % accent.length];
  ctx.fillRect(0, 0, 256, 18);
  ctx.fillRect(0, 126, 256, 12);
  ctx.fillStyle = 'rgba(0,0,0,0.12)';
  ctx.fillRect(0, 18, 256, 10);
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = 'rgba(35,40,48,0.06)';
    ctx.fillRect(18 + i * 42, 18, 8, 108);
  }

  // Second-floor twin aluminum windows
  [30, 146].forEach((wx) => {
    ctx.fillStyle = '#475569';
    ctx.fillRect(wx - 4, 42, 86, 66);
    ctx.fillStyle = '#111d2a';
    ctx.fillRect(wx, 46, 78, 58);
    ctx.fillStyle = 'rgba(130, 190, 250, 0.2)';
    ctx.fillRect(wx + 4, 48, 30, 52);
    ctx.fillStyle = '#64748b';
    ctx.fillRect(wx + 37, 46, 4, 58);
    // Concrete planter ledge
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(wx - 6, 108, 90, 7);
  });

  // Outdoor AC condenser unit box on 2nd floor
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(114, 72, 26, 18);
  ctx.fillStyle = '#334155';
  ctx.beginPath();
  ctx.arc(124, 81, 6, 0, Math.PI * 2);
  ctx.fill();

  // Ground-floor rolling shutter ridges
  ctx.fillStyle = '#4b5563';
  ctx.fillRect(22, 148, 212, 108);
  for (let y = 152; y < 256; y += 8) {
    ctx.fillStyle = y % 16 === 0 ? '#64748b' : '#374151';
    ctx.fillRect(22, y, 212, 4);
  }
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.fillRect(126, 148, 4, 108);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, anisotropy);
  tex.needsUpdate = true;
  return tex;
}

