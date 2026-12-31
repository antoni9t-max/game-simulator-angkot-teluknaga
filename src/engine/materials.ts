import * as THREE from 'three';

/**
 * Custom GLSL volumetric light cone material with soft Fresnel edge falloff and axial attenuation.
 * Used for angkot headlight beams, street lamp cones, warung light halos, and sun rays.
 */
export function createVolumetricConeMaterial(
  colorHex: number,
  opacity = 0.22
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: opacity },
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPosition.xyz;
        vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        vec3 viewDir = normalize(vViewPos);
        float edgeFade = pow(abs(dot(vNormalView, viewDir)), 1.55);
        // vUv.y = 1 near tip/source, 0 near far base
        float axialFade = smoothstep(0.0, 0.85, vUv.y) * smoothstep(1.0, 0.82, vUv.y);
        float dustShimmer = 0.9 + 0.1 * sin(vUv.y * 18.0 - uTime * 1.4 + vUv.x * 6.283);
        float alpha = edgeFade * axialFade * uOpacity * dustShimmer;
        gl_FragColor = vec4(uColor * (1.2 + edgeFade * 0.4), alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

/**
 * Water PBR material extended with real-time vertex wave displacement via onBeforeCompile.
 * Keeps full Three.js lighting, Fresnel reflections, and fog.
 */
export function createDisplacedWaterMaterial(isSea = false): {
  material: THREE.MeshPhysicalMaterial;
  uniforms: { uTime: { value: number }; uAmp: { value: number } };
} {
  const uniforms = {
    uTime: { value: 0 },
    uAmp: { value: isSea ? 0.34 : 0.12 },
  };

  const material = new THREE.MeshPhysicalMaterial({
    color: isSea ? 0x0b5f8a : 0x16718c,
    roughness: isSea ? 0.12 : 0.18,
    metalness: 0.12,
    clearcoat: 0.85,
    clearcoatRoughness: 0.08,
    transparent: true,
    opacity: isSea ? 0.84 : 0.78,
  });

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uAmp = uniforms.uAmp;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform float uAmp;
        varying float vWaveH;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 worldPosW = modelMatrix * vec4(transformed, 1.0);
        float wave1 = sin(worldPosW.x * 0.14 + uTime * 1.8) * cos(worldPosW.z * 0.11 + uTime * 1.3);
        float wave2 = sin(worldPosW.x * 0.28 - uTime * 2.2 + worldPosW.z * 0.21) * 0.45;
        float wH = (wave1 + wave2) * uAmp;
        transformed.z += wH;
        vWaveH = wH;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying float vWaveH;`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float foam = smoothstep(0.18, 0.36, vWaveH);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.84, 0.94, 0.99), foam * 0.42);`
      );
  };

  return { material, uniforms };
}
