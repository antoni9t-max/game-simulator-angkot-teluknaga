import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import type {
  AngkotVariantId,
  CameraShot,
  DriverActivity,
  GameSettings,
  LevelId,
  RadioStationId,
  ScreenMode,
  TelemetrySnapshot,
  TimeOfDay,
  WeatherMode,
} from '../types/game';
import {
  ANGKOT_VARIANTS,
  buildAdjacency,
  COAST_Z,
  findNearestNode,
  findRoadPath,
  getNodeById,
  getVillageAt,
  LANDMARKS,
  ROAD_NODES,
  ROUTES,
  STOPS,
  WORLD_BOUNDS,
} from '../gis/teluknagaData';
import {
  getDisplayStopName,
  getDisplayVillageName,
  getRegionSpec,
  REAL_BANTEN_SCHOOLS,
} from '../gis/regions';
import { AudioManager, RADIO_STATIONS } from './AudioManager';
import {
  buildCharacter,
  type AnimatedCharacter,
  type NpcArchetype,
  triggerReactionBeat,
  updateCharacterAnimation,
} from './builders/CharacterBuilder';
import {
  applyAngkotVariant,
  applyRegionalAngkotLivery,
  buildAngkot,
  buildTrafficVehicle,
  type AngkotRig,
  type TrafficVehicleType,
} from './builders/VehicleBuilder';
import { buildTeluknagaWorld, type WorldRefs } from './builders/WorldBuilder';

export interface EngineCallbacks {
  onTelemetry: (snap: TelemetrySnapshot) => void;
  onFareEarned: (amount: number, passengersDropped: number, stopName: string) => void;
  onFuelRefilled: (cost: number) => void;
  onBalanceDelta?: (delta: number, reason: string) => void;
  onWebglError: (msg: string) => void;
}

interface TrafficAgent {
  mesh: THREE.Group;
  type: TrafficVehicleType;
  fromId: string;
  toId: string;
  progress: number;
  baseSpeed: number;
  currentSpeed: number;
  laneOffset: number;
  radius: number;
  stopTimer: number;
  stopCooldown: number;
  enabled: boolean;
}

export interface ControlInput {
  throttle: boolean;
  brake: boolean;
  reverse: boolean;
  left: boolean;
  right: boolean;
  steerAxis: number; // -1..1 for touch steering wheel
}

// Pre-allocated math helpers (zero GC inside render loop!)
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _camGoal = new THREE.Vector3();
const _lookGoal = new THREE.Vector3();

function detectSoftwareGl(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class AngkotEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private isSoftwareGl: boolean;
  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private motionBlurPass: ShaderPass | null = null;
  private world!: WorldRefs;
  private angkot!: AngkotRig;
  private audio = new AudioManager();

  // Lighting
  private hemiLight!: THREE.HemisphereLight;
  private sunLight!: THREE.DirectionalLight;
  private rimLight!: THREE.DirectionalLight;
  private lightningLight!: THREE.DirectionalLight;
  private skyMat!: THREE.ShaderMaterial;

  // Rain particles (InstancedMesh!)
  private rainMesh!: THREE.InstancedMesh;
  private rainData: Float32Array = new Float32Array(0);
  private rainCount = 320;
  private rainDummy = new THREE.Object3D();

  // NPCs & AI Traffic
  private npcs: AnimatedCharacter[] = [];
  private doorWalkers: Array<{
    npc: AnimatedCharacter;
    fromX: number;
    fromZ: number;
    toX: number;
    toZ: number;
    progress: number;
    delay: number;
    linger: number;
    speed: number;
    kind: 'alight' | 'board';
  }> = [];
  private traffic: TrafficAgent[] = [];
  private adj = buildAdjacency();

  // Vehicle state (spawn cleanly on Jl. Raya Tanjung Pasir asphalt lane beside Terminal Teluknaga!)
  private posX = 3.2;
  private posZ = -48;
  private heading = 0; // radians; 0 = facing +Z (south toward Bundaran!)
  private speed = 0; // m/s
  private steerAngle = 0;
  private wheelSpin = 0;
  private bodyRoll = 0;
  private bodyPitch = 0;
  private gear = 1;
  private rpm = 850;
  private fuel = 92;
  private doorOpen = false;
  private lightsOn = false;
  private leftSignal = false;
  private rightSignal = false;
  private hazardOn = false;
  private signalTimer = 0;
  private signalBlink = false;

  // Gameplay state
  private mode: ScreenMode = 'menu';
  private variantId: AngkotVariantId = 'biru';
  private routeId = 'rt_wisata';
  private routeStopIndex = 1;
  private passengers = 2;
  private distanceAccum = 0;
  private settings: GameSettings;
  private osmSyncedCount = 0;

  // Camera & Cinematic FX state
  private cameraShot: CameraShot = 'sedang';
  private orbitYaw = 0.55;
  private orbitPitch = 0.24;
  private orbitDragging = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private manualOrbitCooldown = 0;
  private shakeIntensity = 0;
  private shakeTime = 0;

  // Weather & Continuous Game-Clock Time state (auto by default!)
  private weather: WeatherMode = 'cerah';
  private timeOfDay: TimeOfDay = 'siang';
  private clockMinutes = 9 * 60 + 25; // 09:25 morning daylight start
  private autoTimeCycle = true;
  private autoWeather = true;
  private weatherTimer = 46;
  private weatherRainSmooth = 0; // 0..1 damped rain level (gerimis≈0.38, hujan≈1.0)
  private weatherDimSmooth = 1; // 1.0 cerah -> 0.56 hujan
  private readonly _skyTopCol = new THREE.Color();
  private readonly _skyHorCol = new THREE.Color();
  private readonly _sunCol = new THREE.Color();
  private readonly _tmpColA = new THREE.Color();
  private readonly _tmpColB = new THREE.Color();
  private lightningTimer = -1; // >=0 while double-flash sequence runs
  private nextAutoLightning = 12.0;
  private reactionAlertTimer = 0;
  private reactionAlertText: string | null = null;
  private toastTimer = 0;
  private toastText: string | null = null;
  private voiceSubtitle: { speaker: string; text: string } | null = null;
  private voiceSubtitleTimer = 0;
  private globalVoiceCooldown = 3.0;
  private stopCallCooldowns = new Map<string, number>();
  private alightAnnouncedStopId: string | null = null;
  private radioStation: RadioStationId = 'off';
  private radioVolume = 0.55;
  private voiceEnabled = true;
  private activeLevelId: LevelId = 'teluknaga';
  private onFoot = false;
  private driverActor!: AnimatedCharacter;
  private driverX = 3.2;
  private driverZ = -48;
  private driverYaw = 0;
  private hunger = 88;
  private energy = 92;
  private mood = 90;
  private activityTimer = 0;
  private activityKind: DriverActivity | null = null;
  private trafficLightIsRed: boolean[] = [false, false, false, false];
  private fuelEmptyToastCooldown = 0;

  // Ultimate Edition simulator systems
  private handbrakeOn = false;
  private manualGear = 1;
  private lastGear = 1;
  private brakeScreechCooldown = 0;
  private potholes: Array<{ x: number; z: number; r: number }> = [];
  private potholeCooldown = 0;
  private potholeJoltY = 0;
  private vehicleHealth = 100;
  private skyRefreshAccum = 0;
  private cloudsGroup: THREE.Group | null = null;
  private cloudShaderMat: THREE.ShaderMaterial | null = null;
  private readonly _sunDir = new THREE.Vector3(0.45, 0.72, 0.35).normalize();

  // GPU-accelerated multi-purpose particle system (exhaust puffs, dust, wet rain spray, collision sparks, surf mist!)
  private fxPoints!: THREE.Points;
  private fxMax = 900;
  private fxPos!: Float32Array;
  private fxVel!: Float32Array;
  private fxCol!: Float32Array;
  private fxLife!: Float32Array;
  private fxMaxLife!: Float32Array;
  private fxSize!: Float32Array;
  private fxCursor = 0;
  private fxEmitAccum = 0;
  private garageShowcase = false;

  // Loop & lifecycle
  private input: ControlInput = {
    throttle: false,
    brake: false,
    reverse: false,
    left: false,
    right: false,
    steerAxis: 0,
  };
  private frameId = 0;
  private disposed = false;
  private lastTime = 0;
  private elapsed = 0;
  private telemetryTimer = 0;
  private cachedRoutePath: Array<{ x: number; z: number }> = [];
  private currentRouteKey = '';

  constructor(
    container: HTMLElement,
    initialSettings: GameSettings,
    initialVariant: AngkotVariantId,
    initialRouteId: string,
    initialFuel: number,
    callbacks: EngineCallbacks
  ) {
    this.container = container;
    this.settings = structuredClone(initialSettings);
    this.variantId = initialVariant;
    this.routeId = initialRouteId;
    this.fuel = initialFuel;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareGl();
    this.autoTimeCycle = initialSettings.autoTimeCycle ?? true;
    this.autoWeather = initialSettings.autoWeather ?? true;
    this.radioVolume = initialSettings.radioVolume ?? 0.55;
    this.audio.setVolume(initialSettings.volume, initialSettings.muted);
    this.audio.setRadioVolume(this.radioVolume);
    this.audio.setFmFallbackHandler((msg) => {
      this.radioStation = 'dangdut';
      this.showToast(msg);
    });

    try {
      this.initScene();
      this.attachEvents();
      this.applyTimeAndWeather();
      this.applySettingsEffects();
      this.updateRoutePath();
      this.lastTime = performance.now();
      this.tick(this.lastTime);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'WebGL tidak tersedia di perangkat ini.';
      callbacks.onWebglError(msg);
    }
  }

  private initScene(): void {
    const width = Math.max(1, this.container.clientWidth || window.innerWidth);
    const height = Math.max(1, this.container.clientHeight || window.innerHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.96;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.container.innerHTML = '';
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x7aaed6);
    this.scene.fog = new THREE.FogExp2(0x9ed4fa, 0.0014);

    // Calibrated PBR Environment Map for natural automotive reflections without washing out paint
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.32;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(58, width / height, 0.15, 1450);

    // Atmospheric Scattering Sky Dome (Rayleigh gradient, Mie solar aureole, golden-hour warmth & subtle god rays!)
    this.skyMat = new THREE.ShaderMaterial({
      uniforms: {
        uTop: { value: new THREE.Color(0x1f62b5) },
        uHorizon: { value: new THREE.Color(0xc5e1f5) },
        uSunColor: { value: new THREE.Color(0xfff1d6) },
        uSunDir: { value: new THREE.Vector3(0.45, 0.65, 0.35).normalize() },
        uGolden: { value: 0.0 },
        uWeatherDim: { value: 1.0 },
        uFlash: { value: 0 },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uTop;
        uniform vec3 uHorizon;
        uniform vec3 uSunColor;
        uniform vec3 uSunDir;
        uniform float uGolden;
        uniform float uWeatherDim;
        uniform float uFlash;
        varying vec3 vWorldPos;

        void main() {
          vec3 dir = normalize(vWorldPos);
          float h = clamp(dir.y, 0.0, 1.0);
          float rayleigh = pow(h, 0.52);
          vec3 col = mix(uHorizon, uTop, rayleigh);

          // Atmospheric Mie scattering halo & warm horizon band during golden hour
          vec3 sunD = normalize(uSunDir);
          float sunDot = max(dot(dir, sunD), 0.0);
          float horizonBand = exp(-h * 6.2);
          col = mix(col, mix(uHorizon, vec3(0.98, 0.56, 0.28), 0.65), horizonBand * uGolden * 0.72 * uWeatherDim);

          // Soft Mie forward glow + sun disk + subtle diagonal crepuscular god rays
          float mieHalo = pow(sunDot, 7.0) * 0.34 + pow(sunDot, 48.0) * 0.45;
          float sunDisk = smoothstep(0.9985, 0.9996, sunDot) * 1.15;
          float rayAng = atan(dir.x - sunD.x, dir.y - sunD.y + 0.001);
          float shafts = pow(max(0.0, sin(rayAng * 9.0 + 0.6) * 0.5 + 0.5), 3.0) * pow(sunDot, 4.0) * 0.14;
          col += uSunColor * (mieHalo + sunDisk + shafts * (0.4 + 0.6 * uGolden)) * smoothstep(0.25, 0.95, uWeatherDim);

          // Subtle aerial scattering haze softening near horizon line
          col = mix(col, uHorizon * 1.02, smoothstep(0.14, 0.0, h) * 0.28);

          // Double-flash lightning sky illumination
          col += vec3(0.85, 0.92, 1.0) * uFlash;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
      side: THREE.BackSide,
      depthWrite: false,
    });
    const skyDome = new THREE.Mesh(new THREE.SphereGeometry(1220, 32, 20), this.skyMat);
    this.scene.add(skyDome);

    // Balanced Outdoor Lighting Rig (Warm Sun Key + Sky Hemi + Cool Rim + Lightning)
    this.hemiLight = new THREE.HemisphereLight(0xaad4ff, 0x556644, 0.56);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff5e4, 1.45);
    this.sunLight.position.set(72, 84, 48);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(this.isSoftwareGl ? 1024 : 2048, this.isSoftwareGl ? 1024 : 2048);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 260;
    const d = 56;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.normalBias = 0.025;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.rimLight = new THREE.DirectionalLight(0x9bd0ff, 0.26);
    this.rimLight.position.set(-55, 42, -65);
    this.scene.add(this.rimLight);

    this.lightningLight = new THREE.DirectionalLight(0xdbeafe, 0);
    this.lightningLight.position.set(10, 120, -40);
    this.scene.add(this.lightningLight);

    // Build Teluknaga Open World
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.world = buildTeluknagaWorld(maxAniso, this.isSoftwareGl);
    this.scene.add(this.world.group);

    // Build Player Angkot
    const variantSpec = ANGKOT_VARIANTS.find((v) => v.id === this.variantId) ?? ANGKOT_VARIANTS[0];
    this.angkot = buildAngkot(variantSpec);
    this.angkot.root.position.set(this.posX, 0.11, this.posZ);
    this.angkot.root.rotation.y = this.heading;
    this.scene.add(this.angkot.root);

    // On-foot adventure driver avatar (hidden while seated inside the angkot)
    this.driverActor = buildCharacter('supir', false);
    this.driverActor.group.visible = false;
    this.driverActor.baseY = 0.14;
    this.scene.add(this.driverActor.group);

    // Populate Indonesian NPCs near Terminal, Bundaran, Pasar, Stops (Idle Motion + Reaction Beat!)
    this.spawnNpcs();

    // Populate AI Traffic on the road graph
    this.spawnTraffic();

    // Build Instanced Rain particles
    this.initRain();

    // Dynamic drifting volumetric-style 3D cumulus clouds, GPU particle system & road potholes
    this.initClouds();
    this.initGpuParticles();
    this.initPotholes();

    // Post-Processing Emissive Bloom + Speed-Scaled Directional Radial Motion Blur + REQUIRED OutputPass!
    if (!this.isSoftwareGl) {
      try {
        this.composer = new EffectComposer(this.renderer);
        this.composer.addPass(new RenderPass(this.scene, this.camera));
        this.bloomPass = new UnrealBloomPass(
          new THREE.Vector2(width, height),
          0.14, // subtle halo on true glowing bulbs & sun highlights only
          0.18,
          2.1 // high threshold prevents yellow/white paint & roof glare!
        );
        this.composer.addPass(this.bloomPass);

        // Directional radial motion blur pass (scales with angkot speed, sharp center, soft outer streaks)
        this.motionBlurPass = new ShaderPass({
          uniforms: {
            tDiffuse: { value: null },
            uStrength: { value: 0.0 },
            uCenter: { value: new THREE.Vector2(0.5, 0.52) },
          },
          vertexShader: `
            varying vec2 vUv;
            void main() {
              vUv = uv;
              gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
          `,
          fragmentShader: `
            uniform sampler2D tDiffuse;
            uniform float uStrength;
            uniform vec2 uCenter;
            varying vec2 vUv;
            void main() {
              if (uStrength < 0.001) {
                gl_FragColor = texture2D(tDiffuse, vUv);
                return;
              }
              vec2 dir = vUv - uCenter;
              float dist = length(dir);
              float mask = smoothstep(0.16, 0.72, dist);
              vec2 stepUv = dir * uStrength * mask * 0.14;
              vec4 acc = texture2D(tDiffuse, vUv) * 0.28;
              acc += texture2D(tDiffuse, vUv - stepUv * 0.4) * 0.20;
              acc += texture2D(tDiffuse, vUv - stepUv * 0.8) * 0.16;
              acc += texture2D(tDiffuse, vUv - stepUv * 1.2) * 0.13;
              acc += texture2D(tDiffuse, vUv - stepUv * 1.6) * 0.12;
              acc += texture2D(tDiffuse, vUv - stepUv * 2.0) * 0.11;
              gl_FragColor = acc;
            }
          `,
        });
        this.composer.addPass(this.motionBlurPass);
        this.composer.addPass(new OutputPass());
      } catch {
        this.composer = null;
        this.bloomPass = null;
        this.motionBlurPass = null;
      }
      this.renderer.compile(this.scene, this.camera);
    }
  }

  private spawnNpcs(): void {
    const archetypes: NpcArchetype[] = ['bapak', 'ibu', 'siswa', 'siswi', 'polisi', 'pedagang'];
    let idx = 0;

    // Stand a few memorable NPCs right along the opening vista near Terminal & Bundaran!
    const heroSpots: Array<[number, number, number, NpcArchetype]> = [
      [15.5, -36, -Math.PI / 2, 'polisi'],
      [16.2, -41, -Math.PI / 2, 'siswa'],
      [16.5, -43.2, -Math.PI / 2, 'siswi'],
      [15.8, -46.5, -Math.PI / 2, 'ibu'],
      [15.6, -24, -Math.PI / 2, 'pedagang'],
      [-15.2, -32, Math.PI / 2, 'bapak'],
    ];

    for (const [x, z, rot, arch] of heroSpots) {
      const npc = buildCharacter(arch, false);
      npc.group.position.set(x, 0.14, z);
      npc.baseY = 0.14;
      npc.group.rotation.y = rot;
      this.scene.add(npc.group);
      this.npcs.push(npc);
    }

    // Sidewalk walking pedestrians along Jl. Raya Teluknaga shoulders so streets feel alive!
    const walkers: Array<[number, number, number, number, NpcArchetype, number]> = [
      [14.2, -52, 14.2, -22, 'siswa', 1.25],
      [14.9, -20, 14.9, -54, 'ibu', 1.1],
      [-14.2, -48, -14.2, -16, 'bapak', 1.18],
      [-14.8, 22, -14.8, 52, 'siswi', 1.3],
      [14.2, 24, 14.2, 58, 'pedagang', 1.05],
      [14.4, -75, 14.4, -110, 'siswa', 1.22],
      [-14.4, -72, -14.4, -108, 'ibu', 1.12],
      [26, -11.5, 58, -11.5, 'bapak', 1.15],
      [-26, 11.5, -58, 11.5, 'siswi', 1.28],
    ];

    for (const [ax, az, bx, bz, arch, speed] of walkers) {
      const npc = buildCharacter(arch, false);
      npc.group.position.set(ax, 0.14, az);
      npc.baseY = 0.14;
      npc.walkA = { x: ax, z: az };
      npc.walkB = { x: bx, z: bz };
      npc.walkT = Math.random();
      npc.walkDir = Math.random() > 0.5 ? 1 : -1;
      npc.walkSpeed = speed;
      this.scene.add(npc.group);
      this.npcs.push(npc);
    }

    for (const st of STOPS) {
      if (st.isFuelStation) continue;
      for (let k = 0; k < 2; k++) {
        const arch = archetypes[idx++ % archetypes.length];
        const npc = buildCharacter(arch, false);
        const side = 4.6 + k * 1.4;
        const ox = Math.cos(st.roadAngle) * side;
        const oz = -Math.sin(st.roadAngle) * side;
        npc.group.position.set(st.x + ox, 0.14, st.z + oz);
        npc.baseY = 0.14;
        npc.group.rotation.y = st.roadAngle - Math.PI / 2;
        this.scene.add(npc.group);
        this.npcs.push(npc);
      }
    }
  }

  private spawnTraffic(): void {
    // Rich mix of 58 vehicles so streets feel bustling with authentic Teluknaga macet!
    const palette: TrafficVehicleType[] = [
      'motor', 'motor', 'mobil', 'angkot', 'becak', 'pickup', 'motor', 'mobil',
      'bus', 'angkot', 'motor', 'mobil', 'becak', 'pickup',
    ];
    const types: TrafficVehicleType[] = [];
    for (let i = 0; i < 58; i++) types.push(palette[i % palette.length]);

    const speedMap: Record<TrafficVehicleType, number> = {
      becak: 4.3,
      bus: 6.8,
      pickup: 8.2,
      angkot: 8.6,
      mobil: 10.0,
      motor: 11.8,
    };
    const radiusMap: Record<TrafficVehicleType, number> = {
      motor: 0.78,
      becak: 1.02,
      mobil: 1.75,
      angkot: 1.82,
      pickup: 1.85,
      bus: 2.75,
    };

    // Prioritize busy central Teluknaga corridors so opening view & Pasar immediately feel crowded!
    const hotPairs: Array<[string, string]> = [
      ['tn_n', 'bundaran'],
      ['bundaran', 'tn_n'],
      ['bundaran', 'tn_s'],
      ['tn_s', 'bundaran'],
      ['bundaran', 'tn_e'],
      ['tn_e', 'bundaran'],
      ['bundaran', 'tn_w'],
      ['tn_w', 'bundaran'],
      ['tn_s', 'kc_c'],
      ['tn_e', 'kc_c'],
      ['tn_n', 'tp_entry'],
      ['tn_e', 'kb_n'],
    ];

    for (let i = 0; i < types.length; i++) {
      const type = types[i];
      let fromId: string;
      let toId: string;
      if (i < 34) {
        // 34 vehicles packed right into the main Teluknaga / Bundaran / Pasar corridors!
        const pair = hotPairs[i % hotPairs.length];
        fromId = pair[0];
        toId = pair[1];
      } else {
        const startNode = ROAD_NODES[(i * 3) % ROAD_NODES.length];
        const nbrs = this.adj.get(startNode.id) ?? [];
        if (nbrs.length === 0) continue;
        fromId = startNode.id;
        toId = nbrs[i % nbrs.length];
      }
      let prog = 0.1 + ((i * 0.23) % 0.8);
      const na = getNodeById(fromId);
      const nb = getNodeById(toId);
      const laneOff = type === 'motor' || type === 'becak' ? 3.55 : 2.75; // Left-hand Indonesian traffic!
      const dx = nb.x - na.x;
      const dz = nb.z - na.z;
      const len = Math.hypot(dx, dz) || 1;
      const sx = THREE.MathUtils.lerp(na.x, nb.x, prog) + (dz / len) * laneOff;
      const sz = THREE.MathUtils.lerp(na.z, nb.z, prog) + (-dx / len) * laneOff;
      if (Math.hypot(sx - this.posX, sz - this.posZ) < 24) {
        prog = (prog + 0.42) % 0.92;
      }
      const mesh = buildTrafficVehicle(type);
      this.scene.add(mesh);
      const baseSpeed = speedMap[type] * (0.86 + (i % 4) * 0.08);
      this.traffic.push({
        mesh,
        type,
        fromId,
        toId,
        progress: prog,
        baseSpeed,
        currentSpeed: baseSpeed * 0.7,
        laneOffset: laneOff,
        radius: radiusMap[type],
        stopTimer: 0,
        stopCooldown: 4 + (i % 6) * 2,
        enabled: true,
      });
    }
  }

  private initClouds(): void {
    const grp = new THREE.Group();
    // Volumetric-style 3D cumulus cloud shader: internal density noise, sunlit top rim & cool self-shadowed base!
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uLitColor: { value: new THREE.Color(0xffffff) },
        uShadowColor: { value: new THREE.Color(0x88a4c2) },
        uSunDir: { value: new THREE.Vector3(0.45, 0.72, 0.35).normalize() },
        uOpacity: { value: 0.88 },
      },
      vertexShader: `
        varying vec3 vNormalW;
        varying vec3 vLocalPos;
        varying vec3 vWorldPos;
        void main() {
          vLocalPos = position;
          vNormalW = normalize(mat3(modelMatrix) * normal);
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uLitColor;
        uniform vec3 uShadowColor;
        uniform vec3 uSunDir;
        uniform float uOpacity;
        varying vec3 vNormalW;
        varying vec3 vLocalPos;
        varying vec3 vWorldPos;

        float hash3(vec3 p) {
          p = fract(p * 0.3183099 + 0.1);
          p *= 17.0;
          return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
        }
        float noise3(vec3 x) {
          vec3 i = floor(x);
          vec3 f = fract(x);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(mix(hash3(i), hash3(i + vec3(1,0,0)), f.x),
                mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
            mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x),
                mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y),
            f.z
          );
        }

        void main() {
          vec3 n = normalize(vNormalW);
          vec3 viewDir = normalize(cameraPosition - vWorldPos);
          float fresnel = pow(1.0 - abs(dot(n, viewDir)), 1.6);

          // Internal drifting cloud density variation
          vec3 np = vWorldPos * 0.045 + vec3(uTime * 0.04, 0.0, uTime * 0.012);
          float d = noise3(np) * 0.6 + noise3(np * 2.2) * 0.4;

          // Self-shadowing: cool shadowed underside vs warm sunlit top + forward silver lining
          float ndl = clamp(dot(n, normalize(uSunDir)) * 0.5 + 0.5, 0.0, 1.0);
          float topMask = smoothstep(-0.35, 0.72, n.y);
          float silver = pow(max(dot(-viewDir, normalize(uSunDir)), 0.0), 4.0) * fresnel * 0.55;
          vec3 col = mix(uShadowColor, uLitColor, clamp(ndl * 0.72 + topMask * 0.42 + d * 0.15, 0.0, 1.0));
          col += uLitColor * silver;

          float alpha = uOpacity * smoothstep(0.05, 0.68, 1.0 - fresnel * 0.85) * (0.68 + d * 0.35);
          if (alpha < 0.04) discard;
          gl_FragColor = vec4(col, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
    });
    this.cloudShaderMat = mat;

    const puffGeo = new THREE.SphereGeometry(1, 14, 10);
    for (let i = 0; i < 30; i++) {
      const cloud = new THREE.Group();
      const puffs = 5 + (i % 3);
      for (let p = 0; p < puffs; p++) {
        const m = new THREE.Mesh(puffGeo, mat);
        const ox = (p - puffs * 0.5) * 11.5;
        const arch = 1.0 - Math.abs(p - (puffs - 1) * 0.5) / (puffs * 0.5);
        m.position.set(ox, arch * 7.5 + (p % 2) * 2.0, (Math.random() - 0.5) * 7.5);
        m.scale.set(11 + Math.random() * 9, 4.8 + arch * 5.2 + Math.random() * 2.2, 8.5 + Math.random() * 6.5);
        cloud.add(m);
      }
      cloud.position.set(
        (Math.random() - 0.5) * 1120,
        106 + Math.random() * 52,
        (Math.random() - 0.5) * 1120
      );
      cloud.userData.drift = 2.2 + Math.random() * 2.8;
      grp.add(cloud);
    }
    this.cloudsGroup = grp;
    this.scene.add(grp);
  }

  private initGpuParticles(): void {
    const n = this.fxMax;
    this.fxPos = new Float32Array(n * 3);
    this.fxVel = new Float32Array(n * 3);
    this.fxCol = new Float32Array(n * 3);
    this.fxLife = new Float32Array(n);
    this.fxMaxLife = new Float32Array(n);
    this.fxSize = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      this.fxPos[i * 3 + 1] = -999;
      this.fxMaxLife[i] = 1;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.fxPos, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(this.fxCol, 3));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(new Float32Array(n), 1));
    geo.setAttribute('aSize', new THREE.BufferAttribute(this.fxSize, 1));

    const mat = new THREE.ShaderMaterial({
      vertexShader: `
        attribute vec3 aColor;
        attribute float aAlpha;
        attribute float aSize;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vColor = aColor;
          vAlpha = aAlpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = clamp(aSize * (280.0 / max(-mv.z, 1.0)), 1.0, 42.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          if (vAlpha <= 0.01) discard;
          vec2 c = gl_PointCoord - 0.5;
          float d = length(c) * 2.0;
          if (d > 1.0) discard;
          float soft = pow(1.0 - d, 1.8);
          gl_FragColor = vec4(vColor, vAlpha * soft);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

    this.fxPoints = new THREE.Points(geo, mat);
    this.fxPoints.frustumCulled = false;
    this.scene.add(this.fxPoints);
  }

  private emitFxParticle(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    r: number,
    g: number,
    b: number,
    size: number,
    life: number
  ): void {
    const i = this.fxCursor;
    this.fxCursor = (this.fxCursor + 1) % this.fxMax;
    const i3 = i * 3;
    this.fxPos[i3] = x;
    this.fxPos[i3 + 1] = y;
    this.fxPos[i3 + 2] = z;
    this.fxVel[i3] = vx;
    this.fxVel[i3 + 1] = vy;
    this.fxVel[i3 + 2] = vz;
    this.fxCol[i3] = r;
    this.fxCol[i3 + 1] = g;
    this.fxCol[i3 + 2] = b;
    this.fxSize[i] = size;
    this.fxLife[i] = life;
    this.fxMaxLife[i] = Math.max(0.05, life);
  }

  private spawnImpactBurst(x: number, y: number, z: number, count = 18): void {
    for (let k = 0; k < count; k++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 2.2 + Math.random() * 6.5;
      const isSpark = k < count * 0.65;
      if (isSpark) {
        this.emitFxParticle(x, y, z, Math.cos(ang) * spd, 2.0 + Math.random() * 4.5, Math.sin(ang) * spd, 1.0, 0.72 + Math.random() * 0.25, 0.18, 0.9, 0.28 + Math.random() * 0.22);
      } else {
        this.emitFxParticle(x, y, z, Math.cos(ang) * spd * 0.4, 1.2 + Math.random() * 1.8, Math.sin(ang) * spd * 0.4, 0.34, 0.36, 0.38, 2.8, 0.8 + Math.random() * 0.45);
      }
    }
  }

  private initPotholes(): void {
    // Authentic weathered road pothole patches along busy Teluknaga & village roads
    this.potholes = [
      { x: 3.1, z: -18, r: 1.5 },
      { x: 3.2, z: 38, r: 1.6 },
      { x: -3.2, z: 82, r: 1.5 },
      { x: 3.0, z: -96, r: 1.6 },
      { x: 3.1, z: -162, r: 1.5 },
      { x: -3.2, z: -265, r: 1.6 },
      { x: 42, z: 2.8, r: 1.5 },
      { x: -64, z: -2.8, r: 1.5 },
      { x: 146, z: 68, r: 1.5 },
      { x: -120, z: 271, r: 1.6 },
      { x: 185, z: 271, r: 1.6 },
    ];
    const holeGeo = new THREE.CircleGeometry(1.15, 12);
    const holeMat = new THREE.MeshStandardMaterial({
      color: 0x1e1f22,
      roughness: 0.98,
      metalness: 0.0,
    });
    for (const ph of this.potholes) {
      const m = new THREE.Mesh(holeGeo, holeMat);
      m.rotation.x = -Math.PI / 2;
      m.scale.set(1.0 + Math.random() * 0.35, 0.72 + Math.random() * 0.25, 1);
      m.position.set(ph.x, 0.132, ph.z);
      this.scene.add(m);
    }
  }

  private initRain(): void {
    const geo = new THREE.BoxGeometry(0.035, 1.35, 0.035);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xcbe6ff,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    });
    this.rainMesh = new THREE.InstancedMesh(geo, mat, this.rainCount);
    this.rainMesh.frustumCulled = false;
    this.rainMesh.visible = false;
    this.rainData = new Float32Array(this.rainCount * 4);
    for (let i = 0; i < this.rainCount; i++) {
      this.rainData[i * 4] = (Math.random() - 0.5) * 76;
      this.rainData[i * 4 + 1] = Math.random() * 28;
      this.rainData[i * 4 + 2] = (Math.random() - 0.5) * 76;
      this.rainData[i * 4 + 3] = 22 + Math.random() * 14;
    }
    this.scene.add(this.rainMesh);
  }

  private attachEvents(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);

    const canvas = this.renderer.domElement;
    canvas.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    canvas.addEventListener('webglcontextlost', this.handleContextLost);
    canvas.addEventListener('webglcontextrestored', this.handleContextRestored);
  }

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
  };

  private handleContextRestored = (): void => {
    this.lastTime = performance.now();
    this.tick(this.lastTime);
  };

  private handleResize = (): void => {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth || window.innerWidth);
    const height = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    if (this.composer) {
      this.composer.setSize(width, height);
      this.bloomPass?.resolution.set(width, height);
    }
  };

  private handlePointerDown = (e: PointerEvent): void => {
    this.audio.unlock();
    this.orbitDragging = true;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (!this.orbitDragging) return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.orbitYaw -= dx * 0.0065;
    this.orbitPitch = THREE.MathUtils.clamp(this.orbitPitch + dy * 0.0045, 0.06, 1.05);
    this.manualOrbitCooldown = 2.6;
  };

  private handlePointerUp = (): void => {
    this.orbitDragging = false;
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (this.mode !== 'playing') return;
    this.audio.unlock();
    const k = e.key.toLowerCase();
    if (k === 'w' || k === 'arrowup') this.input.throttle = true;
    if (k === 's' || k === 'arrowdown') this.input.brake = true;
    if (k === 'a' || k === 'arrowleft') this.input.left = true;
    if (k === 'd' || k === 'arrowright') this.input.right = true;
    if (k === ' ') {
      e.preventDefault();
      this.input.brake = true;
    }
    if (k === 'r') this.input.reverse = true;
    if (k === 'h') this.triggerHorn();
    if (k === 'p') this.toggleDoor();
    if (k === 'l') this.toggleLights();
    if (k === 'c') this.cycleCameraShot();
    if (k === 'q') this.toggleLeftSignal();
    if (k === 'e') this.toggleRightSignal();
    if (k === 't') this.triggerLightningNow();
    if (k === 'f') this.toggleExitAngkot();
    if (k === 'b') this.toggleHandbrake();
    if (k === ']') this.shiftUp();
    if (k === '[') this.shiftDown();
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    const k = e.key.toLowerCase();
    if (k === 'w' || k === 'arrowup') this.input.throttle = false;
    if (k === 's' || k === 'arrowdown' || k === ' ') this.input.brake = false;
    if (k === 'a' || k === 'arrowleft') this.input.left = false;
    if (k === 'd' || k === 'arrowright') this.input.right = false;
    if (k === 'r') this.input.reverse = false;
  };

  // ── Public API for React UI ────────────────────────────────────────────────
  setMode(mode: ScreenMode): void {
    this.mode = mode;
    if (mode === 'playing') {
      this.audio.unlock();
      this.manualOrbitCooldown = 0;
    }
  }

  setInput(patch: Partial<ControlInput>): void {
    Object.assign(this.input, patch);
  }

  setVariant(id: AngkotVariantId): void {
    this.variantId = id;
    const spec = ANGKOT_VARIANTS.find((v) => v.id === id) ?? ANGKOT_VARIANTS[0];
    applyAngkotVariant(this.angkot, spec);
    this.showToast(`Memakai ${spec.name}`);
  }

  setRoute(routeId: string): void {
    this.routeId = routeId;
    this.routeStopIndex = 0;
    this.currentRouteKey = '';
    this.updateRoutePath();
    const rt = ROUTES.find((r) => r.id === routeId);
    if (rt) this.showToast(`Trayek dipilih: ${rt.name}`);
  }

  teleportToVillage(villageId: string): void {
    const node = ROAD_NODES.find((n) => n.villageId === villageId) ?? ROAD_NODES[0];
    this.onFoot = false;
    this.driverActor.group.visible = false;
    this.angkot.driver.group.visible = true;
    this.posX = node.x;
    this.posZ = node.z;
    this.speed = 0;
    const rawV = getVillageAt(node.x, node.z);
    this.showToast(`Pindah ke ${getDisplayVillageName(rawV.id, rawV.name, this.activeLevelId)}`);
    this.currentRouteKey = '';
    this.updateRoutePath();
  }

  teleportToSchool(schoolId: string): void {
    const sch = REAL_BANTEN_SCHOOLS.find((s) => s.id === schoolId);
    if (!sch) return;
    this.onFoot = false;
    this.driverActor.group.visible = false;
    this.angkot.driver.group.visible = true;
    // Place gently beside the school road frontage
    const nearestNode = findNearestNode(sch.x, sch.z);
    this.posX = nearestNode.x;
    this.posZ = nearestNode.z;
    this.speed = 0;
    this.showToast(`Menuju ${sch.name}`);
    this.currentRouteKey = '';
    this.updateRoutePath();
  }

  setLevel(levelId: LevelId, teleportToHub = true): void {
    this.activeLevelId = levelId;
    const spec = getRegionSpec(levelId);
    if (this.world?.terrainMat) {
      this.world.terrainMat.color.setHex(spec.terrainTint);
    }
    // Repaint AI angkot traffic with authentic regional trayek liveries (R.01/R.03/R.05 Tangerang, 08 Serang/A01 Anyer Banten!)
    this.traffic.forEach((t, idx) => {
      if (t.type === 'angkot') {
        applyRegionalAngkotLivery(t.mesh, levelId, idx);
      }
    });
    this.applyTimeAndWeather();
    if (teleportToHub) {
      this.onFoot = false;
      this.driverActor.group.visible = false;
      this.angkot.driver.group.visible = true;
      this.posX = 3.2;
      this.posZ = -48;
      this.heading = 0;
      this.speed = 0;
      this.currentRouteKey = '';
      this.updateRoutePath();
    }
    this.showToast(`Peta aktif: ${spec.name} (Tarif ${spec.fareMultiplier.toFixed(2)}x)`);
    if (teleportToHub) {
      const greeting =
        levelId === 'tangerang'
          ? 'Selamat datang di Kota Tangerang! Tarif naik jadi hampir dua kali lipat!'
          : levelId === 'banten'
          ? 'Selamat datang di Provinsi Banten! Gaspol Serang sampai Pantai Anyer!'
          : 'Kembali ke jalur Teluknaga!';
      this.triggerVoiceLine('Supir', greeting, 'supir', 3.4);
    }
  }

  setNeeds(hunger: number, energy: number, mood: number): void {
    this.hunger = THREE.MathUtils.clamp(hunger, 0, 100);
    this.energy = THREE.MathUtils.clamp(energy, 0, 100);
    this.mood = THREE.MathUtils.clamp(mood, 0, 100);
  }

  getNeeds(): { hunger: number; energy: number; mood: number } {
    return {
      hunger: Math.round(this.hunger),
      energy: Math.round(this.energy),
      mood: Math.round(this.mood),
    };
  }

  toggleExitAngkot(): void {
    if (this.activityTimer > 0) {
      this.showToast('Selesaikan aktivitas sebentar ya, Bang!');
      return;
    }
    if (!this.onFoot) {
      if (Math.abs(this.speed) > 4.5) {
        this.showToast('Berhenti dulu untuk turun dari angkot!');
        return;
      }
      this.speed = 0;
      this.onFoot = true;
      // Right-hand drive driver door is local -X
      const fwdX = Math.sin(this.heading);
      const fwdZ = Math.cos(this.heading);
      this.driverX = this.posX - fwdZ * 1.9;
      this.driverZ = this.posZ + fwdX * 1.9;
      this.driverYaw = this.heading;
      this.driverActor.group.position.set(this.driverX, 0.14, this.driverZ);
      this.driverActor.group.rotation.y = this.driverYaw;
      this.driverActor.group.visible = true;
      this.angkot.driver.group.visible = false;
      this.audio.playDoorToggle(true);
      this.showToast('Turun dari angkot! WASD/GAS untuk jalan, F masuk lagi.');
    } else {
      const dist = Math.hypot(this.driverX - this.posX, this.driverZ - this.posZ);
      if (dist > 28) {
        this.showToast('Kembali langsung ke angkot...');
      }
      this.onFoot = false;
      this.driverActor.group.visible = false;
      this.angkot.driver.group.visible = true;
      this.audio.playDoorToggle(false);
      this.showToast('Masuk kembali ke angkot. Siap narik!');
    }
  }

  performActivity(type: DriverActivity): void {
    if (this.activityTimer > 0) return;
    if (type === 'makan') {
      const cost = 12000;
      this.callbacks.onBalanceDelta?.(-cost, 'Makan di warung');
      this.hunger = Math.min(100, this.hunger + 45);
      this.mood = Math.min(100, this.mood + 18);
      this.activityKind = 'makan';
      this.activityTimer = 2.6;
      this.audio.playFareChime();
      this.showToast('Makan kenyang! Lapar +45, Mood +18 (-Rp12.000)');
      this.triggerVoiceLine('Supir', 'Mantap banget makanannya, kenyang lagi!', 'supir');
    } else if (type === 'ngopi') {
      const cost = 5000;
      this.callbacks.onBalanceDelta?.(-cost, 'Ngopi & istirahat');
      this.energy = Math.min(100, this.energy + 42);
      this.mood = Math.min(100, this.mood + 14);
      this.activityKind = 'ngopi';
      this.activityTimer = 2.2;
      this.audio.playFareChime();
      this.showToast('Ngopi santai! Energi +42, Mood +14 (-Rp5.000)');
      this.triggerVoiceLine('Supir', 'Ah, mantap kopinya, mata melek lagi!', 'supir');
    } else if (type === 'olahraga') {
      if (!this.onFoot) {
        this.toggleExitAngkot();
        if (!this.onFoot) return;
      }
      this.callbacks.onBalanceDelta?.(5000, 'Bonus sehat olahraga');
      this.mood = Math.min(100, this.mood + 24);
      this.energy = Math.max(20, this.energy - 8);
      this.hunger = Math.max(15, this.hunger - 5);
      this.activityKind = 'olahraga';
      this.activityTimer = 2.8;
      this.audio.playFareChime();
      this.showToast('Olahraga & jogging! Mood +24, Bonus sehat +Rp5.000');
      this.triggerVoiceLine('Supir', 'Wah, badan jadi enteng dan seger banget!', 'supir');
    } else if (type === 'mandi_pantai') {
      if (!this.onFoot) {
        this.toggleExitAngkot();
        if (!this.onFoot) return;
      }
      this.audio.playWaterSplash();
      this.energy = 100;
      this.mood = 100;
      this.activityKind = 'mandi_pantai';
      this.activityTimer = 3.2;
      const beachName = this.activeLevelId === 'banten' ? 'Pantai Anyer' : 'Pantai Tanjung Pasir';
      this.showToast(`Mandi di ${beachName}! Energi & Mood 100%!`);
      this.triggerVoiceLine('Supir', `Segar banget air ${beachName}!`, 'supir');
    }
  }

  setCameraShot(shot: CameraShot): void {
    this.cameraShot = shot;
    if (shot === 'bebas') {
      this.manualOrbitCooldown = 999;
    } else {
      this.manualOrbitCooldown = 0;
    }
    this.showToast(`Kamera: ${shot.toUpperCase()}`);
  }

  cycleCameraShot(): void {
    const order: CameraShot[] = ['sedang', 'jauh', 'dekat', 'depan', 'kokpit', 'samping', 'bebas'];
    const next = order[(order.indexOf(this.cameraShot) + 1) % order.length];
    this.setCameraShot(next);
  }

  toggleHandbrake(): void {
    this.handbrakeOn = !this.handbrakeOn;
    this.audio.playDoorToggle(!this.handbrakeOn);
    this.showToast(this.handbrakeOn ? 'Rem tangan AKTIF (B)' : 'Rem tangan dilepas');
  }

  toggleTransmission(): void {
    this.settings.transmission = this.settings.transmission === 'auto' ? 'manual' : 'auto';
    if (this.settings.transmission === 'manual') {
      this.manualGear = Math.max(1, this.gear);
    }
    this.showToast(`Transmisi: ${this.settings.transmission === 'manual' ? 'MANUAL ( [ / ] )' : 'OTOMATIS'}`);
  }

  shiftUp(): void {
    if (this.settings.transmission !== 'manual') return;
    if (this.manualGear < 5) {
      this.manualGear++;
      this.audio.playGearShift();
      this.showToast(`Gigi ${this.manualGear}`);
    }
  }

  shiftDown(): void {
    if (this.settings.transmission !== 'manual') return;
    if (this.manualGear > -1) {
      this.manualGear = this.manualGear === 1 ? -1 : this.manualGear - 1;
      if (this.manualGear === 0) this.manualGear = -1;
      this.audio.playGearShift();
      this.showToast(this.manualGear < 0 ? 'Gigi R (Mundur)' : `Gigi ${this.manualGear}`);
    }
  }

  toggleAutoTimeCycle(): void {
    this.autoTimeCycle = !this.autoTimeCycle;
    this.autoWeather = this.autoTimeCycle;
    this.settings.autoTimeCycle = this.autoTimeCycle;
    this.settings.autoWeather = this.autoWeather;
    this.showToast(this.autoTimeCycle ? 'Jam & cuaca otomatis AKTIF' : 'Jam & cuaca dijeda (manual)');
  }

  setGarageShowcase(active: boolean): void {
    this.garageShowcase = active;
    if (active) {
      this.manualOrbitCooldown = 0;
    }
  }

  rotateGarage(deltaX: number): void {
    this.orbitYaw -= deltaX * 0.0085;
  }

  repairVehicle(): void {
    this.vehicleHealth = 100;
    this.audio.playFareChime();
    this.showToast('Servis selesai! Kondisi angkot kembali 100%.');
  }

  setVehicleHealth(val: number): void {
    this.vehicleHealth = THREE.MathUtils.clamp(val, 20, 100);
  }

  getVehicleHealth(): number {
    return Math.round(this.vehicleHealth);
  }

  setWeather(weather: WeatherMode): void {
    this.weather = weather;
    this.weatherTimer = 65;
    this.applyTimeAndWeather();
    if (weather === 'hujan') {
      this.nextAutoLightning = 10 + Math.random() * 14;
    }
  }

  setTimeOfDay(tod: TimeOfDay): void {
    const todMinutes: Record<TimeOfDay, number> = {
      pagi: 6 * 60 + 45,
      siang: 12 * 60 + 15,
      sore: 17 * 60 + 25,
      malam: 20 * 60 + 30,
    };
    this.clockMinutes = todMinutes[tod];
    this.timeOfDay = tod;
    if (tod === 'malam') this.lightsOn = true;
    this.applyTimeAndWeather();
  }

  updateSettings(next: GameSettings): void {
    this.settings = structuredClone(next);
    this.radioVolume = next.radioVolume ?? this.radioVolume;
    this.audio.setVolume(next.volume, next.muted);
    this.audio.setRadioVolume(this.radioVolume);
    this.applySettingsEffects();
  }

  setRadioVolume(vol: number): void {
    this.radioVolume = THREE.MathUtils.clamp(vol, 0, 1);
    this.audio.setRadioVolume(this.radioVolume);
  }

  setOsmSyncedCount(count: number): void {
    this.osmSyncedCount = count;
  }

  triggerHorn(): void {
    this.audio.playHorn();
    this.shakeIntensity = Math.max(this.shakeIntensity, 0.22);
    // Trigger 2-phase Reaction Beat on driver + nearby NPCs ("nengok dulu -> baru kaget"!)
    if (this.settings.effects.reactionBeat) {
      triggerReactionBeat(this.angkot.driver, this.posX + 5, this.posZ + 2);
      let startled = 0;
      for (const npc of this.npcs) {
        if (Math.hypot(npc.group.position.x - this.posX, npc.group.position.z - this.posZ) < 42) {
          triggerReactionBeat(npc, this.posX, this.posZ);
          startled++;
        }
      }
      if (startled > 0) {
        this.reactionAlertText = `${startled} warga nengok & kaget dengar klakson!`;
        this.reactionAlertTimer = 2.0;
      }
    }
  }

  /**
   * Triggers a dramatic double-flash Lightning Flicker + Thunder + Camera Shake + NPC Reaction Beat!
   */
  triggerLightningNow(): void {
    this.audio.unlock();
    this.lightningTimer = 0.0;
    this.audio.playThunder();
    if (this.settings.effects.cameraShake) {
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.65);
    }
    if (this.settings.effects.reactionBeat) {
      triggerReactionBeat(this.angkot.driver, this.posX, this.posZ - 30);
      for (const npc of this.npcs) {
        if (Math.hypot(npc.group.position.x - this.posX, npc.group.position.z - this.posZ) < 60) {
          triggerReactionBeat(npc, this.posX, this.posZ - 30);
        }
      }
      this.reactionAlertText = 'Petir menyambar 2x — warga & sopir kaget!';
      this.reactionAlertTimer = 2.4;
    }
  }

  toggleDoor(): void {
    if (Math.abs(this.speed) > 4.5) {
      this.showToast('Berhenti dulu untuk buka pintu!');
      return;
    }
    this.doorOpen = !this.doorOpen;
    this.audio.playDoorToggle(this.doorOpen);
    if (this.doorOpen) {
      this.handleStopInteraction();
    }
  }

  toggleLights(): void {
    this.lightsOn = !this.lightsOn;
    this.applyTimeAndWeather();
  }

  toggleLeftSignal(): void {
    this.leftSignal = !this.leftSignal;
    if (this.leftSignal) this.rightSignal = false;
  }

  toggleRightSignal(): void {
    this.rightSignal = !this.rightSignal;
    if (this.rightSignal) this.leftSignal = false;
  }

  toggleHazard(): void {
    this.hazardOn = !this.hazardOn;
  }

  private showToast(msg: string): void {
    this.toastText = msg;
    this.toastTimer = 2.6;
  }

  private applySettingsEffects(): void {
    const fx = this.settings.effects;
    this.world.instancedGroups.visible = fx.instancing;
    this.world.reflectors.forEach((r) => {
      r.visible = fx.planarReflection;
    });
    if (this.bloomPass) {
      this.bloomPass.enabled = fx.emissiveBloom;
    }
    const nightOrDusk = this.timeOfDay === 'malam' || this.timeOfDay === 'sore';
    const showVol = fx.volumetricLight && (this.lightsOn || nightOrDusk || this.weather !== 'cerah');
    this.angkot.headlightCones.forEach((c) => {
      c.visible = showVol && (this.lightsOn || this.timeOfDay === 'malam');
    });
    this.world.lampCones.forEach((c) => {
      c.visible = fx.volumetricLight && (nightOrDusk || this.weather === 'hujan');
    });
    // Adjust wave amplitude for Displacement toggle
    this.world.waterUniforms.forEach((u, i) => {
      u.uAmp.value = fx.displacement ? (i === 0 ? 0.36 : 0.14) : 0.0;
    });
    this.world.roadMaterials.forEach((m) => {
      m.displacementScale = fx.displacement ? 0.045 : 0;
      m.normalScale.setScalar(fx.pbrTextures ? 0.9 : 0.0);
    });
    // Keep roads busy even on lower quality presets (minimum 26 active vehicles!)
    const activeTraffic = Math.max(26, Math.round(this.traffic.length * Math.max(0.5, this.settings.trafficDensity)));
    this.traffic.forEach((t, i) => {
      t.enabled = i < activeTraffic;
      t.mesh.visible = t.enabled;
    });
  }

  // ── Radio / Musik & Suara Warga Otomatis ───────────────────────────────────
  setRadioStation(station: RadioStationId): void {
    this.radioStation = station;
    this.audio.setRadioStation(station);
    const meta = RADIO_STATIONS.find((s) => s.id === station);
    this.showToast(station === 'off' ? 'Radio dimatikan' : `Radio: ${meta?.label ?? station}`);
  }

  cycleRadioStation(): void {
    const idx = RADIO_STATIONS.findIndex((s) => s.id === this.radioStation);
    const next = RADIO_STATIONS[(idx + 1) % RADIO_STATIONS.length];
    this.setRadioStation(next.id);
  }

  toggleVoiceEnabled(): void {
    this.voiceEnabled = !this.voiceEnabled;
    this.audio.setVoiceEnabled(this.voiceEnabled);
    this.showToast(this.voiceEnabled ? 'Suara warga otomatis aktif' : 'Suara warga dimatikan');
  }

  private triggerVoiceLine(
    speaker: string,
    text: string,
    role: 'warga' | 'penumpang' | 'supir',
    duration = 3.2
  ): void {
    this.voiceSubtitle = { speaker, text };
    this.voiceSubtitleTimer = duration;
    this.audio.speakIndonesian(text, role);
  }

  private applyTimeAndWeather(): void {
    const regionSpec = getRegionSpec(this.activeLevelId);
    const hr = ((this.clockMinutes % 1440) + 1440) % 1440 / 60;

    // Derive discrete TimeOfDay label from continuous simulator clock
    if (hr >= 5.2 && hr < 9.5) this.timeOfDay = 'pagi';
    else if (hr >= 9.5 && hr < 15.8) this.timeOfDay = 'siang';
    else if (hr >= 15.8 && hr < 18.6) this.timeOfDay = 'sore';
    else this.timeOfDay = 'malam';

    // Smooth 24h sky / sun / ambient keyframe interpolation (zero abrupt snapping!)
    const keys: Array<{ h: number; top: number; hor: number; sun: number; sunCol: number; hemi: number; fog: number; exp: number }> = [
      { h: 0.0, top: 0x060c1a, hor: 0x101c34, sun: 0.28, sunCol: 0x8fb4f8, hemi: 0.26, fog: 0.0028, exp: 0.88 },
      { h: 5.0, top: 0x0c1730, hor: 0x263554, sun: 0.34, sunCol: 0xa5b8e8, hemi: 0.3, fog: 0.0025, exp: 0.9 },
      { h: 6.3, top: 0x2a6fb3, hor: 0xe6bf94, sun: 1.05, sunCol: 0xffcfa0, hemi: 0.48, fog: 0.0018, exp: 0.94 },
      { h: 9.5, top: regionSpec.skyTop, hor: regionSpec.skyHorizon, sun: 1.36, sunCol: 0xfff3dc, hemi: 0.56, fog: regionSpec.fogDensity, exp: 0.96 },
      { h: 15.2, top: regionSpec.skyTop, hor: regionSpec.skyHorizon, sun: 1.34, sunCol: 0xffe9c7, hemi: 0.54, fog: regionSpec.fogDensity, exp: 0.96 },
      { h: 17.5, top: 0x2b4673, hor: 0xd98a55, sun: 1.05, sunCol: 0xffa661, hemi: 0.42, fog: 0.0021, exp: 0.92 },
      { h: 18.8, top: 0x0f1a36, hor: 0x3b2d47, sun: 0.38, sunCol: 0xc292b8, hemi: 0.29, fog: 0.0027, exp: 0.89 },
      { h: 20.0, top: 0x060c1a, hor: 0x101c34, sun: 0.28, sunCol: 0x8fb4f8, hemi: 0.26, fog: 0.0028, exp: 0.88 },
      { h: 24.0, top: 0x060c1a, hor: 0x101c34, sun: 0.28, sunCol: 0x8fb4f8, hemi: 0.26, fog: 0.0028, exp: 0.88 },
    ];
    let k0 = keys[0];
    let k1 = keys[1];
    for (let i = 0; i < keys.length - 1; i++) {
      if (hr >= keys[i].h && hr <= keys[i + 1].h) {
        k0 = keys[i];
        k1 = keys[i + 1];
        break;
      }
    }
    const span = Math.max(0.001, k1.h - k0.h);
    const t = THREE.MathUtils.clamp((hr - k0.h) / span, 0, 1);

    const targetDim =
      this.weather === 'hujan' ? 0.56 : this.weather === 'gerimis' ? 0.72 : this.weather === 'mendung' ? 0.82 : 1.0;
    const targetRain = this.weather === 'hujan' ? 1.0 : this.weather === 'gerimis' ? 0.38 : 0.0;
    this.weatherDimSmooth = THREE.MathUtils.lerp(this.weatherDimSmooth, targetDim, 0.22);
    this.weatherRainSmooth = THREE.MathUtils.lerp(this.weatherRainSmooth, targetRain, 0.22);

    this._skyTopCol.copy(this._tmpColA.setHex(k0.top)).lerp(this._tmpColB.setHex(k1.top), t).multiplyScalar(this.weatherDimSmooth);
    this._skyHorCol.copy(this._tmpColA.setHex(k0.hor)).lerp(this._tmpColB.setHex(k1.hor), t).multiplyScalar(this.weather === 'hujan' ? this.weatherDimSmooth * 0.92 : this.weatherDimSmooth);
    this._sunCol.copy(this._tmpColA.setHex(k0.sunCol)).lerp(this._tmpColB.setHex(k1.sunCol), t);

    this.skyMat.uniforms.uTop.value.copy(this._skyTopCol);
    this.skyMat.uniforms.uHorizon.value.copy(this._skyHorCol);
    this.skyMat.uniforms.uSunColor.value.copy(this._sunCol);
    const goldenFactor = Math.max(
      hr >= 5.2 && hr <= 8.2 ? 1.0 - Math.abs(hr - 6.4) / 1.8 : 0,
      hr >= 15.8 && hr <= 19.0 ? 1.0 - Math.abs(hr - 17.5) / 1.7 : 0
    );
    this.skyMat.uniforms.uGolden.value = THREE.MathUtils.clamp(goldenFactor, 0, 1);
    this.skyMat.uniforms.uWeatherDim.value = this.weatherDimSmooth;
    if (!this.scene.background || !(this.scene.background instanceof THREE.Color)) {
      this.scene.background = this._skyHorCol.clone();
    } else {
      this.scene.background.copy(this._skyHorCol);
    }
    const fogObj = this.scene.fog as THREE.FogExp2;
    fogObj.color.copy(this._skyHorCol);
    fogObj.density = THREE.MathUtils.lerp(k0.fog, k1.fog, t) + this.weatherRainSmooth * 0.0016 + (this.weather === 'mendung' ? 0.0004 : 0);

    // Move sun/moon along natural overhead east→west arc!
    const isDay = hr >= 5.5 && hr <= 18.8;
    const arcPhase = isDay
      ? ((hr - 5.5) / 13.3) * Math.PI
      : (((hr > 18.8 ? hr - 18.8 : hr + 5.2) / 10.7) * Math.PI);
    const sx = Math.cos(arcPhase) * 95;
    const sy = Math.max(20, Math.sin(arcPhase) * 105);
    this._sunDir.set(sx, sy, 48).normalize();
    this.skyMat.uniforms.uSunDir.value.copy(this._sunDir);
    if (this.cloudShaderMat) {
      this.cloudShaderMat.uniforms.uSunDir.value.copy(this._sunDir);
      const isNight = hr < 5.6 || hr > 18.8;
      if (isNight) {
        this.cloudShaderMat.uniforms.uLitColor.value.setHex(0x3a4f75);
        this.cloudShaderMat.uniforms.uShadowColor.value.setHex(0x131d33);
        this.cloudShaderMat.uniforms.uOpacity.value = 0.72;
      } else if (goldenFactor > 0.35 && this.weather !== 'hujan') {
        this.cloudShaderMat.uniforms.uLitColor.value.setHex(0xffd2a8);
        this.cloudShaderMat.uniforms.uShadowColor.value.setHex(0x7d6d85);
        this.cloudShaderMat.uniforms.uOpacity.value = 0.9;
      } else if (this.weather === 'hujan') {
        this.cloudShaderMat.uniforms.uLitColor.value.setHex(0x7a899e);
        this.cloudShaderMat.uniforms.uShadowColor.value.setHex(0x3a4554);
        this.cloudShaderMat.uniforms.uOpacity.value = 0.94;
      } else if (this.weather === 'gerimis' || this.weather === 'mendung') {
        this.cloudShaderMat.uniforms.uLitColor.value.setHex(0xb8c4d1);
        this.cloudShaderMat.uniforms.uShadowColor.value.setHex(0x5b6b7d);
        this.cloudShaderMat.uniforms.uOpacity.value = 0.92;
      } else {
        this.cloudShaderMat.uniforms.uLitColor.value.setHex(0xffffff);
        this.cloudShaderMat.uniforms.uShadowColor.value.setHex(0x88a8c9);
        this.cloudShaderMat.uniforms.uOpacity.value = 0.88;
      }
    }
    this.sunLight.position.set(this.posX + this._sunDir.x * 115, this._sunDir.y * 115, this.posZ + this._sunDir.z * 115);
    this.sunLight.target.position.set(this.posX, 0, this.posZ);

    this.sunLight.color.copy(this._sunCol);
    this.sunLight.intensity = THREE.MathUtils.lerp(k0.sun, k1.sun, t) * this.weatherDimSmooth;
    this.hemiLight.intensity = THREE.MathUtils.lerp(k0.hemi, k1.hemi, t) * (this.weather === 'hujan' ? 0.8 : 1.0);
    this.scene.environmentIntensity = (hr < 6 || hr > 18.5) ? 0.16 : this.weather === 'hujan' ? 0.22 : 0.32;
    this.renderer.toneMappingExposure = THREE.MathUtils.lerp(k0.exp, k1.exp, t);

    // Auto night/dusk/rain lights for street lamps, SPBU canopies, ruko shops, house windows & headlights!
    const nightGlow = hr >= 17.4 || hr < 6.0 || this.weather === 'hujan';
    this.world.lampEmissiveMats.forEach((m) => {
      m.emissiveIntensity = nightGlow ? 1.55 : this.weather === 'gerimis' ? 0.55 : 0.0;
    });
    const autoHeadlights = hr >= 17.6 || hr < 5.9 || this.weather === 'hujan';
    const lightsActive = this.lightsOn || autoHeadlights;
    this.angkot.headlightSpot.intensity = lightsActive ? 5.2 : 0.0;
    this.angkot.headlightMeshes.forEach((h) => {
      (h.material as THREE.MeshStandardMaterial).emissiveIntensity = lightsActive || nightGlow ? 1.65 : 0.15;
    });

    // Wet roads & puddle sheen scaled smoothly by rain level
    const wetness = this.weatherRainSmooth * 0.85;
    this.world.wetPuddleMeshes.forEach((pm) => {
      (pm.material as THREE.MeshPhysicalMaterial).opacity = wetness * 0.72;
    });
    this.world.roadMaterials.forEach((rm) => {
      rm.roughness = 0.88 - wetness * 0.54;
      rm.metalness = 0.04 + wetness * 0.24;
    });

    // Rain visibility, streak density (lighter in gerimis!) & audio
    this.rainMesh.visible = this.weatherRainSmooth > 0.05;
    this.rainMesh.count = this.weather === 'gerimis' ? Math.floor(this.rainCount * 0.42) : this.rainCount;
    const rainMat = this.rainMesh.material as THREE.MeshBasicMaterial;
    rainMat.opacity = 0.22 + this.weatherRainSmooth * 0.36;
    this.audio.updateRain(this.weatherRainSmooth);

    this.applySettingsEffects();
  }

  private getCurrentTargetStop() {
    const rt = ROUTES.find((r) => r.id === this.routeId) ?? ROUTES[0];
    const stopId = rt.stops[this.routeStopIndex % rt.stops.length];
    return STOPS.find((s) => s.id === stopId) ?? STOPS[0];
  }

  private updateRoutePath(): void {
    const targetStop = this.getCurrentTargetStop();
    const startNode = findNearestNode(this.posX, this.posZ);
    const endNode = findNearestNode(targetStop.x, targetStop.z);
    const key = `${startNode.id}->${endNode.id}`;
    if (key === this.currentRouteKey) return;
    this.currentRouteKey = key;
    const nodes = findRoadPath(startNode.id, endNode.id);
    this.cachedRoutePath = [
      ...nodes.map((n) => ({ x: n.x, z: n.z })),
      { x: targetStop.x, z: targetStop.z },
    ];
  }

  private handleStopInteraction(): void {
    const variant = ANGKOT_VARIANTS.find((v) => v.id === this.variantId) ?? ANGKOT_VARIANTS[0];
    let nearest = STOPS[0];
    let bestD = Infinity;
    for (const s of STOPS) {
      const d = Math.hypot(s.x - this.posX, s.z - this.posZ);
      if (d < bestD) {
        bestD = d;
        nearest = s;
      }
    }
    if (bestD > 16) {
      this.showToast('Pintu dibuka. Dekati Halte untuk naik/turun penumpang.');
      return;
    }

    if (nearest.isFuelStation) {
      if (this.fuel >= 99) {
        this.showToast('Tangki bensin sudah penuh!');
        return;
      }
      const need = Math.ceil((100 - this.fuel) * 180);
      this.fuel = 100;
      this.audio.playFareChime();
      this.callbacks.onFuelRefilled(need);
      this.showToast(`Bensin penuh! Biaya Rp${need.toLocaleString('id-ID')}`);
      this.triggerVoiceLine('Petugas SPBU', 'Full ya, Bang? Siap, hati-hati di jalan!', 'warga');
      return;
    }

    // Drop off & pick up passengers with REAL visible 3D characters walking out/in of the door!
    const targetStop = this.getCurrentTargetStop();
    const isTarget = nearest.id === targetStop.id;
    let dropped = 0;
    if (this.passengers > 0 && (isTarget || Math.random() > 0.35)) {
      dropped = isTarget ? Math.max(1, Math.min(this.passengers, 3 + Math.floor(Math.random() * 4))) : 1 + Math.floor(Math.random() * 2);
      dropped = Math.min(dropped, this.passengers);
      this.passengers -= dropped;
      const fareMult = getRegionSpec(this.activeLevelId).fareMultiplier;
      const fare = Math.round((dropped * Math.max(4000, nearest.baseFare) + (isTarget ? 4000 : 0)) * fareMult);
      this.audio.playFareChime();
      this.callbacks.onFareEarned(fare, dropped, nearest.name);
      this.showToast(`${dropped} penumpang turun • +Rp${fare.toLocaleString('id-ID')}`);
      this.triggerVoiceLine('Penumpang', 'Makasih, Bang! Ongkosnya ya, Bang!', 'penumpang');
      this.spawnDoorPassengers(Math.min(dropped, 4), 'alight');
    }

    if (this.passengers < variant.capacity) {
      const board = Math.min(variant.capacity - this.passengers, 1 + Math.floor(Math.random() * 4));
      this.passengers += board;
      this.spawnDoorPassengers(Math.min(board, 3), 'board');
      if (dropped === 0) {
        this.audio.playFareChime();
        this.showToast(`${board} penumpang naik di ${nearest.name}`);
        this.triggerVoiceLine('Penumpang', 'Makasih ya, Bang! Jalan, Bang!', 'penumpang');
      }
    }

    if (isTarget) {
      const rt = ROUTES.find((r) => r.id === this.routeId) ?? ROUTES[0];
      this.routeStopIndex = (this.routeStopIndex + 1) % rt.stops.length;
      this.alightAnnouncedStopId = null;
      this.currentRouteKey = '';
      this.updateRoutePath();
    }
  }

  private spawnDoorPassengers(count: number, kind: 'alight' | 'board'): void {
    const archetypes: NpcArchetype[] = ['bapak', 'ibu', 'siswa', 'siswi', 'pedagang'];
    // Local +X is the angkot left-curb passenger sliding door (world transform from heading)
    const fwdX = Math.sin(this.heading);
    const fwdZ = Math.cos(this.heading);
    const curbX = fwdZ;
    const curbZ = -fwdX;

    for (let i = 0; i < count; i++) {
      const arch = archetypes[Math.floor(Math.random() * archetypes.length)];
      const npc = buildCharacter(arch, false);
      const spread = (i - (count - 1) * 0.5) * 0.85;
      const doorX = this.posX + curbX * 1.15 - fwdX * 0.35;
      const doorZ = this.posZ + curbZ * 1.15 - fwdZ * 0.35;
      const walkDist = 3.8 + Math.random() * 1.6;
      const sideX = this.posX + curbX * walkDist + fwdX * spread;
      const sideZ = this.posZ + curbZ * walkDist + fwdZ * spread;

      const fromX = kind === 'alight' ? doorX : sideX;
      const fromZ = kind === 'alight' ? doorZ : sideZ;
      const toX = kind === 'alight' ? sideX : doorX;
      const toZ = kind === 'alight' ? sideZ : doorZ;

      npc.group.position.set(fromX, 0.14, fromZ);
      npc.baseY = 0.14;
      npc.group.rotation.y = Math.atan2(toX - fromX, toZ - fromZ);
      npc.group.visible = kind === 'board'; // alighters appear right as their delay hits at the doorway!
      this.scene.add(npc.group);

      this.doorWalkers.push({
        npc,
        fromX,
        fromZ,
        toX,
        toZ,
        progress: 0,
        delay: i * 0.48 + (kind === 'board' ? 0.55 : 0.08),
        linger: kind === 'alight' ? 2.4 : 0.0,
        speed: 1.55 + Math.random() * 0.35,
        kind,
      });
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (now = performance.now()): void => {
    if (this.disposed) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;
    this.elapsed += dt;

    this.updatePhysics(dt);
    this.updateTraffic(dt);
    this.updateNpcs(dt);
    this.updateEffects(dt);
    this.updateCamera(dt);

    if (this.composer && this.settings.effects.emissiveBloom && !this.isSoftwareGl) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    this.telemetryTimer += dt;
    if (this.telemetryTimer >= 0.1) {
      this.telemetryTimer = 0;
      this.emitTelemetry();
    }

    if (this.isSoftwareGl) {
      this.afterDraw(() => this.tick());
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private updatePhysics(dt: number): void {
    const variant = ANGKOT_VARIANTS.find((v) => v.id === this.variantId) ?? ANGKOT_VARIANTS[0];
    const maxSpeedMs = variant.maxSpeedKmh / 3.6;

    const accelInput = this.mode === 'playing' && this.input.throttle ? 1 : 0;
    const brakeInput = this.mode === 'playing' && this.input.brake ? 1 : 0;
    const revInput = this.mode === 'playing' && this.input.reverse ? 1 : 0;

    // Steering input (combine keyboard + touch steering wheel)
    let steerTarget = 0;
    if (this.mode === 'playing') {
      if (this.input.left) steerTarget += 1;
      if (this.input.right) steerTarget -= 1;
      if (Math.abs(this.input.steerAxis) > 0.02) {
        steerTarget = -this.input.steerAxis;
      }
    }
    this.steerAngle = THREE.MathUtils.lerp(
      this.steerAngle,
      steerTarget * 0.56 * variant.handling,
      1 - Math.exp(-8 * dt)
    );

    if (this.activityTimer > 0) {
      this.activityTimer = Math.max(0, this.activityTimer - dt);
      if (this.activityTimer === 0) this.activityKind = null;
    }

    // Gentle adventure needs decay while actively playing
    if (this.mode === 'playing') {
      this.hunger = Math.max(5, this.hunger - dt * 0.06);
      this.energy = Math.max(8, this.energy - dt * 0.045);
      this.mood = Math.max(10, this.mood - dt * 0.03);
    }

    if (this.onFoot) {
      this.speed = 0;
      this.audio.updateEngine(0.06, 0, false);
      const walkFwd = this.mode === 'playing' ? (this.input.throttle ? 1 : 0) - (this.input.reverse ? 1 : 0) : 0;
      const turnInput = steerTarget;
      this.driverYaw += turnInput * dt * 2.5;
      const walkSpeed = this.energy > 20 ? 6.2 : 4.2;
      const isMoving = Math.abs(walkFwd) > 0.05 && this.activityTimer <= 0;
      if (isMoving) {
        let nx = THREE.MathUtils.clamp(
          this.driverX + Math.sin(this.driverYaw) * walkFwd * walkSpeed * dt,
          WORLD_BOUNDS.minX,
          WORLD_BOUNDS.maxX
        );
        let nz = THREE.MathUtils.clamp(
          this.driverZ + Math.cos(this.driverYaw) * walkFwd * walkSpeed * dt,
          WORLD_BOUNDS.minZ,
          WORLD_BOUNDS.maxZ
        );
        // Prevent walking straight through solid buildings/schools/ruko!
        const footPad = 0.42;
        for (const c of this.world.colliders) {
          const rx = c.rx + footPad;
          const rz = c.rz + footPad;
          const dx = nx - c.x;
          const dz = nz - c.z;
          const d = Math.hypot(dx / rx, dz / rz);
          if (d < 1.0 && d > 0.0001) {
            nx = c.x + (dx / d) * 1.01;
            nz = c.z + (dz / d) * 1.01;
          }
        }
        this.driverX = nx;
        this.driverZ = nz;
      }
      this.driverActor.group.visible = true;
      const bathBob = this.activityKind === 'mandi_pantai' ? -0.35 + Math.sin(this.elapsed * 6) * 0.09 : 0;
      this.driverActor.group.position.set(this.driverX, 0.14 + bathBob, this.driverZ);
      this.driverActor.group.rotation.y = this.driverYaw;

      if (this.activityKind === 'olahraga') {
        const g = Math.sin(this.elapsed * 12);
        this.driverActor.leftLegPivot.rotation.x = g * 0.65;
        this.driverActor.rightLegPivot.rotation.x = -g * 0.65;
        this.driverActor.leftArmPivot.rotation.x = -Math.abs(g) * 1.4 - 0.6;
        this.driverActor.rightArmPivot.rotation.x = -Math.abs(g) * 1.4 - 0.6;
      } else if (this.activityKind === 'mandi_pantai') {
        const sw = Math.sin(this.elapsed * 7.5);
        this.driverActor.leftArmPivot.rotation.x = sw * 1.3;
        this.driverActor.rightArmPivot.rotation.x = -sw * 1.3;
        this.driverActor.leftLegPivot.rotation.x = sw * 0.35;
        this.driverActor.rightLegPivot.rotation.x = -sw * 0.35;
      } else if (isMoving) {
        const g = Math.sin(this.elapsed * 10.5);
        this.driverActor.leftLegPivot.rotation.x = g * 0.62;
        this.driverActor.rightLegPivot.rotation.x = -g * 0.62;
        this.driverActor.leftArmPivot.rotation.x = -g * 0.48;
        this.driverActor.rightArmPivot.rotation.x = g * 0.48;
      } else {
        updateCharacterAnimation(
          this.driverActor,
          this.elapsed,
          dt,
          this.settings.effects.idleMotion,
          this.settings.effects.reactionBeat,
          false
        );
      }

      // Keep angkot parked visually with subtle idle engine bob
      const idleBob = this.settings.effects.idleMotion ? Math.sin(this.elapsed * 2.4) * 0.005 : 0;
      this.angkot.root.position.set(this.posX, 0.11, this.posZ);
      this.angkot.root.rotation.y = this.heading;
      this.angkot.bodyGroup.position.y = idleBob;
      this.sunLight.position.set(this.driverX + this._sunDir.x * 115, this._sunDir.y * 115, this.driverZ + this._sunDir.z * 115);
      this.sunLight.target.position.set(this.driverX, 0, this.driverZ);
      return;
    }

    if (this.mode === 'playing') {
      // Auto-close sliding door when player presses GAS/R so the angkot NEVER gets stuck silently!
      if ((accelInput > 0 || revInput > 0) && this.doorOpen) {
        this.doorOpen = false;
        this.audio.playDoorToggle(false);
        this.showToast('Pintu otomatis ditutup — melaju!');
      }
      if ((accelInput > 0 || revInput > 0) && this.fuel <= 0.2 && this.fuelEmptyToastCooldown <= 0) {
        this.showToast('Bensin habis! Isi di SPBU Teluknaga.');
        this.fuelEmptyToastCooldown = 3.0;
      }

      if ((accelInput > 0 || revInput > 0) && this.handbrakeOn) {
        this.handbrakeOn = false;
        this.showToast('Rem tangan dilepas — melaju!');
      }
      const canDrive = !this.doorOpen && !this.handbrakeOn && this.fuel > 0.2;
      const isManual = this.settings.transmission === 'manual';
      const gearSpeedCaps = [0, 22, 38, 56, 74, 96];
      const gearCapMs = isManual
        ? ((this.manualGear < 0 ? 18 : gearSpeedCaps[Math.max(1, this.manualGear)]) / 3.6)
        : maxSpeedMs;
      const effectiveTorque = isManual ? (this.manualGear === 1 ? 1.25 : this.manualGear === 2 ? 1.08 : 0.92) : 1.0;

      if (accelInput > 0 && canDrive) {
        if (isManual && this.manualGear < 0) {
          this.speed -= variant.acceleration * 0.65 * dt;
        } else {
          this.speed += variant.acceleration * effectiveTorque * dt;
        }
      } else if (revInput > 0 && canDrive) {
        this.speed -= variant.acceleration * 0.65 * dt;
      } else {
        // Gentle engine braking & rolling resistance
        const drag = (this.handbrakeOn ? 14 : 2.8) + Math.abs(this.speed) * 0.18;
        if (this.speed > 0) this.speed = Math.max(0, this.speed - drag * dt);
        else if (this.speed < 0) this.speed = Math.min(0, this.speed + drag * dt);
      }

      if (brakeInput > 0) {
        if (this.speed > 0.4) {
          this.speed = Math.max(0, this.speed - 19 * dt);
          this.bodyPitch = THREE.MathUtils.lerp(this.bodyPitch, 0.045, 1 - Math.exp(-10 * dt));
          if (this.speed * 3.6 > 34 && this.brakeScreechCooldown <= 0) {
            this.audio.playBrakeScreech();
            this.brakeScreechCooldown = 0.7;
          }
        } else if (this.speed < -0.4) {
          this.speed = Math.min(0, this.speed + 19 * dt);
        } else {
          this.speed = Math.max(-7.5, this.speed - 6.5 * dt);
        }
      }

      this.speed = THREE.MathUtils.clamp(this.speed, -8.5, Math.min(maxSpeedMs, gearCapMs));

      // Update vehicle yaw using bicycle kinematics approximation
      if (Math.abs(this.speed) > 0.15) {
        const turnFactor = this.speed / 3.1;
        const speedDamp = 1 / (1 + Math.abs(this.speed) * 0.045);
        this.heading += Math.sin(this.steerAngle) * turnFactor * speedDamp * dt * 1.15;
      }

      const prevX = this.posX;
      const prevZ = this.posZ;
      const stepX = Math.sin(this.heading) * this.speed * dt;
      const stepZ = Math.cos(this.heading) * this.speed * dt;
      this.posX += stepX;
      this.posZ += stepZ;

      // Soft world boundary containment (never falls off map!)
      if (this.posX < WORLD_BOUNDS.minX || this.posX > WORLD_BOUNDS.maxX) {
        this.posX = THREE.MathUtils.clamp(this.posX, WORLD_BOUNDS.minX, WORLD_BOUNDS.maxX);
        this.speed *= 0.35;
      }
      if (this.posZ < WORLD_BOUNDS.minZ || this.posZ > WORLD_BOUNDS.maxZ) {
        this.posZ = THREE.MathUtils.clamp(this.posZ, WORLD_BOUNDS.minZ, WORLD_BOUNDS.maxZ);
        this.speed *= 0.35;
      }

      // Solid world landmark, house, tree, lamp pole, sign & SPBU pillar collisions
      // Uses dot-product check so reversing/steering AWAY from an obstacle never pins the player!
      const playerPad = 1.05;
      for (const c of this.world.colliders) {
        const rx = c.rx + playerPad;
        const rz = c.rz + playerPad;
        const dx = this.posX - c.x;
        const dz = this.posZ - c.z;
        const d = Math.hypot(dx / rx, dz / rz);
        if (d < 1.0 && d > 0.0001) {
          this.posX = c.x + (dx / d) * 1.015;
          this.posZ = c.z + (dz / d) * 1.015;
          const movingInto = stepX * (c.x - prevX) + stepZ * (c.z - prevZ) > 0;
          if (movingInto) {
            if (Math.abs(this.speed) > 2.2) {
              this.audio.playBump();
              this.shakeIntensity = Math.max(this.shakeIntensity, 0.4);
              this.spawnImpactBurst((this.posX + c.x) * 0.5, 0.85, (this.posZ + c.z) * 0.5, 16);
              if (this.settings.effects.reactionBeat) {
                triggerReactionBeat(this.angkot.driver, c.x, c.z);
              }
            }
            this.speed = Math.abs(this.speed) > 3.2 ? -this.speed * 0.14 : 0;
          }
        }
      }

      // Solid collisions with AI traffic vehicles (never drive through cars/motors/becaks/buses!)
      for (const t of this.traffic) {
        if (!t.enabled) continue;
        const tx = t.mesh.position.x;
        const tz = t.mesh.position.z;
        const minDist = playerPad + t.radius;
        const dx = this.posX - tx;
        const dz = this.posZ - tz;
        const dist = Math.hypot(dx, dz);
        if (dist < minDist && dist > 0.0001) {
          const push = minDist - dist + 0.05;
          const nx = dx / dist;
          const nz = dz / dist;
          this.posX += nx * push;
          this.posZ += nz * push;
          t.currentSpeed = Math.min(t.currentSpeed, 0.35);
          const movingInto = stepX * (tx - prevX) + stepZ * (tz - prevZ) > 0;
          if (movingInto) {
            if (Math.abs(this.speed) > 2.0) {
              this.audio.playBump();
              this.shakeIntensity = Math.max(this.shakeIntensity, 0.46);
              this.spawnImpactBurst((this.posX + tx) * 0.5, 0.85, (this.posZ + tz) * 0.5, 22);
              if (this.settings.effects.reactionBeat) {
                triggerReactionBeat(this.angkot.driver, tx, tz);
                for (const npc of this.npcs) {
                  if (Math.hypot(npc.group.position.x - tx, npc.group.position.z - tz) < 18) {
                    triggerReactionBeat(npc, tx, tz);
                  }
                }
              }
            }
            this.speed = Math.abs(this.speed) > 3.4 ? -this.speed * 0.16 : 0;
          }
        }
      }

      // Pothole bump / jolt detection for authentic Indonesian road feel!
      if (this.brakeScreechCooldown > 0) this.brakeScreechCooldown -= dt;
      if (this.potholeCooldown > 0) this.potholeCooldown -= dt;
      if (Math.abs(this.speed) > 2.2 && this.potholeCooldown <= 0) {
        for (const ph of this.potholes) {
          if (Math.hypot(this.posX - ph.x, this.posZ - ph.z) < ph.r + 0.65) {
            this.potholeCooldown = 1.6;
            this.potholeJoltY = 0.18;
            this.shakeIntensity = Math.max(this.shakeIntensity, 0.28);
            this.audio.playPotholeThud();
            this.spawnImpactBurst(this.posX, 0.22, this.posZ, 10);
            this.vehicleHealth = Math.max(25, this.vehicleHealth - 0.6);
            this.showToast('Hati-hati! Jalan berlubang!');
            break;
          }
        }
      }
      this.potholeJoltY = THREE.MathUtils.lerp(this.potholeJoltY, 0, 1 - Math.exp(-12 * dt));

      const stepDist = Math.hypot(this.posX - prevX, this.posZ - prevZ);
      this.distanceAccum += stepDist;
      this.fuel = Math.max(0, this.fuel - stepDist * 0.0085 * (1 + accelInput * 0.4));

      // Gear calculation (Auto or Manual!)
      const kmh = Math.abs(this.speed) * 3.6;
      if (this.settings.transmission === 'manual') {
        this.gear = this.manualGear;
      } else {
        if (this.speed < -0.2) this.gear = -1;
        else if (kmh < 18) this.gear = 1;
        else if (kmh < 34) this.gear = 2;
        else if (kmh < 52) this.gear = 3;
        else if (kmh < 68) this.gear = 4;
        else this.gear = 5;
        if (this.gear !== this.lastGear && kmh > 4) {
          this.audio.playGearShift();
        }
      }
      this.lastGear = this.gear;

      const gearRatio = [1, 18, 34, 52, 68, 96][Math.max(1, this.gear)] || 20;
      const targetRpm = 850 + Math.min(1.0, kmh / gearRatio) * 4400 + accelInput * 550;
      this.rpm = THREE.MathUtils.lerp(this.rpm, targetRpm, 1 - Math.exp(-8 * dt));
      this.audio.updateEngine((this.rpm - 800) / 5200, accelInput, true);
    } else {
      this.audio.updateEngine(0.08, 0, false);
    }

    // Suspension pitch/roll & engine idle vibration + pothole bounce
    const targetRoll = -this.steerAngle * Math.min(1, Math.abs(this.speed) / 14) * 0.075;
    const targetPitch = -accelInput * 0.025 + (brakeInput > 0 && this.speed > 0.5 ? 0.042 : 0);
    this.bodyRoll = THREE.MathUtils.lerp(this.bodyRoll, targetRoll, 1 - Math.exp(-9 * dt));
    this.bodyPitch = THREE.MathUtils.lerp(this.bodyPitch, targetPitch, 1 - Math.exp(-8 * dt));

    const idleBob = this.settings.effects.idleMotion
      ? Math.sin(this.elapsed * 9.5) * 0.004 + Math.sin(this.elapsed * 2.4) * 0.008
      : 0;

    this.angkot.root.position.set(this.posX, 0.11, this.posZ);
    this.angkot.root.rotation.y = this.heading;
    this.angkot.bodyGroup.rotation.z = this.bodyRoll + this.potholeJoltY * 0.16;
    this.angkot.bodyGroup.rotation.x = this.bodyPitch + this.potholeJoltY * 0.14;
    this.angkot.bodyGroup.position.y = idleBob + this.potholeJoltY * 0.55;

    // Wheel spin & steering knuckle
    this.wheelSpin += (this.speed / 0.34) * dt;
    this.angkot.wheels.forEach((w) => {
      w.rotation.x = this.wheelSpin;
    });
    this.angkot.frontSteerPivots.forEach((p) => {
      p.rotation.y = this.steerAngle;
    });
    this.angkot.steeringWheel.rotation.z = -this.steerAngle * 2.8;

    // Animated sliding door aligned flush with new sculpted doorway & exterior rail!
    const doorGoal = this.doorOpen ? 1 : 0;
    this.angkot.doorProgress = THREE.MathUtils.lerp(this.angkot.doorProgress, doorGoal, 1 - Math.exp(-10 * dt));
    this.angkot.slidingDoor.position.z = -0.05 - this.angkot.doorProgress * 1.1;
    this.angkot.slidingDoor.position.x = 0.865 + Math.min(0.085, this.angkot.doorProgress * 0.22);

    // Brake, reverse, and blinking turn signal emissive bloom lights (calibrated anti-glare)
    const braking = this.mode === 'playing' && this.input.brake;
    this.angkot.brakeLightMats.forEach((m) => {
      m.emissiveIntensity = braking ? 1.75 : this.lightsOn ? 0.75 : 0.12;
    });
    this.angkot.reverseLightMats.forEach((m) => {
      m.emissiveIntensity = this.speed < -0.2 ? 1.55 : 0.0;
    });

    if (this.leftSignal || this.rightSignal || this.hazardOn) {
      this.signalTimer += dt;
      if (this.signalTimer >= 0.42) {
        this.signalTimer = 0;
        this.signalBlink = !this.signalBlink;
        if (this.mode === 'playing') this.audio.playSignalTick(this.signalBlink);
      }
    } else {
      this.signalBlink = false;
    }
    const leftOn = (this.leftSignal || this.hazardOn) && this.signalBlink;
    const rightOn = (this.rightSignal || this.hazardOn) && this.signalBlink;
    this.angkot.leftSignalMats.forEach((m) => (m.emissiveIntensity = leftOn ? 1.75 : 0));
    this.angkot.rightSignalMats.forEach((m) => (m.emissiveIntensity = rightOn ? 1.75 : 0));

    // Keep directional shadow camera centered near player angkot following real-time sun arc!
    this.sunLight.position.set(this.posX + this._sunDir.x * 115, this._sunDir.y * 115, this.posZ + this._sunDir.z * 115);
    this.sunLight.target.position.set(this.posX, 0, this.posZ);
  }

  private updateTraffic(dt: number): void {
    for (let i = 0; i < this.traffic.length; i++) {
      const t = this.traffic[i];
      if (!t.enabled) continue;
      const a = getNodeById(t.fromId);
      const b = getNodeById(t.toId);
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const len = Math.hypot(dx, dz) || 1;
      const fwdX = dx / len;
      const fwdZ = dz / len;
      const lx = fwdZ;
      const lz = -fwdX;
      const curX = THREE.MathUtils.lerp(a.x, b.x, t.progress) + lx * t.laneOffset;
      const curZ = THREE.MathUtils.lerp(a.z, b.z, t.progress) + lz * t.laneOffset;

      // Occasional Pasar Teluknaga pickup pause (authentic Indonesian macet bottleneck!)
      if (t.stopCooldown > 0) t.stopCooldown -= dt;
      if (t.stopTimer > 0) {
        t.stopTimer -= dt;
      } else if (
        (t.type === 'angkot' || t.type === 'becak' || t.type === 'pickup') &&
        t.stopCooldown <= 0 &&
        Math.abs(curX) < 12 &&
        ((curZ > 54 && curZ < 76) || (curZ < -42 && curZ > -58))
      ) {
        t.stopTimer = 3.5 + (i % 3) * 1.4;
        t.stopCooldown = 22 + (i % 5) * 4;
      }

      // Red-light stopping so vehicles queue up bumper-to-bumper (macet lampu merah!)
      let redLightStop = false;
      if (Math.abs(curX) < 8.5) {
        // Light 0 at (8.6, -24) governs southbound lane approaching z=-24
        if (this.trafficLightIsRed[0] && fwdZ > 0.7 && curZ > -36 && curZ < -26) redLightStop = true;
        // Light 1 at (-8.6, 24) governs northbound lane approaching z=24
        if (this.trafficLightIsRed[1] && fwdZ < -0.7 && curZ < 36 && curZ > 26) redLightStop = true;
        // Light 2 at (8.6, 122)
        if (this.trafficLightIsRed[2] && fwdZ > 0.7 && curZ > 108 && curZ < 119) redLightStop = true;
        // Light 3 at (-8.6, -124)
        if (this.trafficLightIsRed[3] && fwdZ < -0.7 && curZ < -110 && curZ > -121) redLightStop = true;
      }

      // Smoothly brake/yield if player angkot or another AI vehicle is directly ahead (tight macet spacing!)
      let blocked = t.stopTimer > 0 || redLightStop;
      if (!blocked) {
        const toPlayerX = this.posX - curX;
        const toPlayerZ = this.posZ - curZ;
        const playerAhead = toPlayerX * fwdX + toPlayerZ * fwdZ;
        const playerLat = Math.abs(toPlayerX * lx + toPlayerZ * lz);
        if (playerAhead > 0 && playerAhead < t.radius + 10.5 && playerLat < 2.6) {
          blocked = true;
        }
      }

      if (!blocked) {
        for (let j = 0; j < this.traffic.length; j++) {
          if (i === j) continue;
          const o = this.traffic[j];
          if (!o.enabled) continue;
          const ox = o.mesh.position.x - curX;
          const oz = o.mesh.position.z - curZ;
          const oAhead = ox * fwdX + oz * fwdZ;
          const oLat = Math.abs(ox * lx + oz * lz);
          if (oAhead > 0 && oAhead < t.radius + o.radius + 1.95 && oLat < 1.65) {
            blocked = true;
            break;
          }
        }
      }

      const targetSpd = blocked ? 0 : t.baseSpeed;
      t.currentSpeed = THREE.MathUtils.lerp(t.currentSpeed, targetSpd, 1 - Math.exp(-(blocked ? 9.5 : 3.0) * dt));

      t.progress += (t.currentSpeed / len) * dt;
      if (t.progress >= 1) {
        t.progress = 0;
        const prev = t.fromId;
        t.fromId = t.toId;
        const nbrs = this.adj.get(t.fromId) ?? [];
        const choices = nbrs.filter((n) => n !== prev);
        t.toId = choices.length > 0
          ? choices[Math.floor(Math.random() * choices.length)]
          : (nbrs[0] ?? prev);
      }
      const na = getNodeById(t.fromId);
      const nb = getNodeById(t.toId);
      const ndx = nb.x - na.x;
      const ndz = nb.z - na.z;
      const nLen = Math.hypot(ndx, ndz) || 1;
      const yaw = Math.atan2(ndx, ndz);
      const nlx = ndz / nLen;
      const nlz = -ndx / nLen;
      const px = THREE.MathUtils.lerp(na.x, nb.x, t.progress) + nlx * t.laneOffset;
      const pz = THREE.MathUtils.lerp(na.z, nb.z, t.progress) + nlz * t.laneOffset;
      t.mesh.position.set(px, 0.11, pz);
      t.mesh.rotation.y = yaw;
    }
  }

  private updateNpcs(dt: number): void {
    const idleOn = this.settings.effects.idleMotion;
    const reactOn = this.settings.effects.reactionBeat;
    updateCharacterAnimation(this.angkot.driver, this.elapsed, dt, idleOn, reactOn, true);
    for (const npc of this.npcs) {
      updateCharacterAnimation(npc, this.elapsed, dt, idleOn, reactOn, false);
      // Waiting passengers wave their arm overhead when the angkot approaches!
      if (!npc.walkA && !this.onFoot) {
        const d = Math.hypot(npc.group.position.x - this.posX, npc.group.position.z - this.posZ);
        if (d > 7 && d < 32 && this.passengers < (ANGKOT_VARIANTS.find((v) => v.id === this.variantId)?.capacity ?? 10)) {
          npc.rightArmPivot.rotation.z = -2.45 + Math.sin(this.elapsed * 11 + npc.phase) * 0.35;
          npc.group.rotation.y = Math.atan2(this.posX - npc.group.position.x, this.posZ - npc.group.position.z);
        }
      }
    }

    // Animate visible passengers physically stepping OUT of or INTO the angkot sliding door!
    for (let i = this.doorWalkers.length - 1; i >= 0; i--) {
      const w = this.doorWalkers[i];
      if (w.delay > 0) {
        w.delay -= dt;
        if (w.delay <= 0) {
          w.npc.group.visible = true;
        }
        continue;
      }
      if (w.progress < 1) {
        const len = Math.hypot(w.toX - w.fromX, w.toZ - w.fromZ) || 1;
        w.progress = Math.min(1, w.progress + (w.speed / len) * dt);
        const nx = THREE.MathUtils.lerp(w.fromX, w.toX, w.progress);
        const nz = THREE.MathUtils.lerp(w.fromZ, w.toZ, w.progress);
        w.npc.group.position.set(nx, 0.14, nz);
        w.npc.group.rotation.y = Math.atan2(w.toX - w.fromX, w.toZ - w.fromZ);
        // Active walking gait!
        const g = Math.sin(this.elapsed * 9.5 + w.npc.phase);
        w.npc.leftLegPivot.rotation.x = g * 0.58;
        w.npc.rightLegPivot.rotation.x = -g * 0.58;
        w.npc.leftArmPivot.rotation.x = -g * 0.45;
        w.npc.rightArmPivot.rotation.x = g * 0.45;
      } else if (w.linger > 0) {
        // After stepping out onto the sidewalk, linger briefly looking back at the angkot!
        w.linger -= dt;
        w.npc.group.rotation.y = Math.atan2(this.posX - w.npc.group.position.x, this.posZ - w.npc.group.position.z);
        updateCharacterAnimation(w.npc, this.elapsed, dt, idleOn, reactOn, false);
      } else {
        this.scene.remove(w.npc.group);
        this.doorWalkers.splice(i, 1);
      }
    }
  }

  private updateEffects(dt: number): void {
    // Displaced water wave time & volumetric dust shimmer
    this.world.waterUniforms.forEach((u) => {
      u.uTime.value = this.elapsed;
    });
    this.world.volumetricMats.forEach((m) => (m.uniforms.uTime.value = this.elapsed));
    this.angkot.volumetricMats.forEach((m) => (m.uniforms.uTime.value = this.elapsed));

    // Cycle Indonesian Traffic Lights (Green -> Amber -> Red) & store state for AI macet queues
    const tlList = this.world.trafficLights;
    if (tlList && tlList.length > 0) {
      for (let i = 0; i < tlList.length; i++) {
        const tl = tlList[i];
        const cycle = (this.elapsed + tl.phaseOffset) % 14;
        const isGreen = cycle < 6.0;
        const isAmber = cycle >= 6.0 && cycle < 7.8;
        const isRed = cycle >= 7.8;
        this.trafficLightIsRed[i] = isRed;
        tl.greenMat.emissiveIntensity = isGreen ? 1.6 : 0.0;
        tl.amberMat.emissiveIntensity = isAmber ? 1.6 : 0.0;
        tl.redMat.emissiveIntensity = isRed ? 1.6 : 0.0;
      }
    }

    // Automatic Indonesian Voice Callouts ("Bang! Angkot, Bang!" / "Bang, kiri, Bang!")
    if (this.fuelEmptyToastCooldown > 0) this.fuelEmptyToastCooldown -= dt;
    if (this.voiceSubtitleTimer > 0) {
      this.voiceSubtitleTimer -= dt;
      if (this.voiceSubtitleTimer <= 0) this.voiceSubtitle = null;
    }
    if (this.globalVoiceCooldown > 0) this.globalVoiceCooldown -= dt;
    this.stopCallCooldowns.forEach((v, k) => {
      if (v - dt <= 0) this.stopCallCooldowns.delete(k);
      else this.stopCallCooldowns.set(k, v - dt);
    });

    if (this.mode === 'playing' && this.globalVoiceCooldown <= 0 && !this.doorOpen) {
      const variant = ANGKOT_VARIANTS.find((v) => v.id === this.variantId) ?? ANGKOT_VARIANTS[0];
      const activeTarget = this.getCurrentTargetStop();
      const targetDist = Math.hypot(activeTarget.x - this.posX, activeTarget.z - this.posZ);

      // 1) Passenger onboard yells "Bang, kiri, Bang!" approaching target drop-off stop
      if (
        this.passengers > 0 &&
        !activeTarget.isFuelStation &&
        targetDist > 12 &&
        targetDist < 46 &&
        this.alightAnnouncedStopId !== activeTarget.id
      ) {
        const dropLines = [
          'Bang, kiri, Bang!',
          'Depan kiri ya, Bang!',
          'Bang, turun sini Bang! Kiri, Bang!',
          'Kiri depan ya, Bang!',
        ];
        const line = dropLines[Math.floor(Math.random() * dropLines.length)];
        this.alightAnnouncedStopId = activeTarget.id;
        this.globalVoiceCooldown = 6.5;
        this.triggerVoiceLine('Penumpang', line, 'penumpang', 3.4);
      } else if (this.passengers < variant.capacity) {
        // 2) Waiting warga near any stop hails the angkot: "Bang! Angkot, Bang!"
        for (const st of STOPS) {
          if (st.isFuelStation) continue;
          if (this.stopCallCooldowns.has(st.id)) continue;
          const d = Math.hypot(st.x - this.posX, st.z - this.posZ);
          if (d > 10 && d < 32) {
            const hailLines = [
              'Bang! Angkot, Bang!',
              'Bang, naik, Bang!',
              'Kosong nggak, Bang? Ikut dong!',
              'Bang, sini, Bang!',
            ];
            const line = hailLines[Math.floor(Math.random() * hailLines.length)];
            this.stopCallCooldowns.set(st.id, 18);
            this.globalVoiceCooldown = 7.0;
            this.triggerVoiceLine('Warga', line, 'warga', 3.2);
            if (this.settings.effects.reactionBeat) {
              for (const npc of this.npcs) {
                if (Math.hypot(npc.group.position.x - st.x, npc.group.position.z - st.z) < 12) {
                  triggerReactionBeat(npc, this.posX, this.posZ);
                }
              }
            }
            break;
          }
        }
      }
    }

    // Active route beacon pulsing gently in scale
    const targetStop = this.getCurrentTargetStop();
    this.world.stopMarkers.forEach((mesh, id) => {
      const mat = mesh.material as THREE.MeshBasicMaterial;
      if (id === targetStop.id) {
        const sc = 1 + Math.sin(this.elapsed * 3.8) * 0.14;
        mesh.scale.set(sc, sc, 1);
        mat.color.setHex(0xf59e0b);
        mat.opacity = 0.88;
      } else {
        mesh.scale.set(1, 1, 1);
        mat.color.setHex(id === 'st_spbu' ? 0x38bdf8 : 0x22c55e);
        mat.opacity = 0.48;
      }
    });

    // Instanced rain drop animation centered around player (lighter count & slower fall in gerimis!)
    if (this.rainMesh.visible) {
      const activeDrops = this.rainMesh.count;
      const speedScale = this.weather === 'gerimis' ? 0.62 : 1.08;
      for (let i = 0; i < activeDrops; i++) {
        const base = i * 4;
        let ry = this.rainData[base + 1] - this.rainData[base + 3] * speedScale * dt;
        if (ry < 0) ry = 26 + Math.random() * 6;
        this.rainData[base + 1] = ry;
        this.rainDummy.position.set(
          this.posX + this.rainData[base],
          ry,
          this.posZ + this.rainData[base + 2]
        );
        this.rainDummy.rotation.set(0.08, 0, -0.05);
        this.rainDummy.updateMatrix();
        this.rainMesh.setMatrixAt(i, this.rainDummy.matrix);
      }
      this.rainMesh.instanceMatrix.needsUpdate = true;
    }

    // Subtle Double-Flash Lightning Flicker occasionally during heavy rain ('hujan')
    if (this.weather === 'hujan' && this.settings.effects.lightningFlicker && this.lightningTimer < 0) {
      this.nextAutoLightning -= dt;
      if (this.nextAutoLightning <= 0) {
        this.triggerLightningNow();
        this.nextAutoLightning = 14.0 + Math.random() * 14.0;
      }
    }

    let flash = 0;
    if (this.lightningTimer >= 0) {
      this.lightningTimer += dt;
      const t = this.lightningTimer;
      if (t < 0.08) flash = 0.95;
      else if (t < 0.16) flash = 0.1;
      else if (t < 0.28) flash = 1.35;
      else if (t < 0.65) flash = (1 - (t - 0.28) / 0.37) * 0.45;
      else this.lightningTimer = -1;
    }
    this.lightningLight.intensity = flash * 5.2;
    this.skyMat.uniforms.uFlash.value = flash * 0.85;

    // Drifting dynamic volumetric cumulus clouds across sky
    if (this.cloudsGroup) {
      for (const c of this.cloudsGroup.children) {
        c.position.x += (c.userData.drift as number) * dt;
        if (c.position.x > 580) c.position.x = -580;
      }
      if (this.cloudShaderMat) {
        this.cloudShaderMat.uniforms.uTime.value = this.elapsed;
      }
    }

    // GPU-accelerated Particle System: exhaust puffs, wet rain spray / tire dust, surf mist & sparks!
    if (this.fxPoints) {
      const fwdX = Math.sin(this.heading);
      const fwdZ = Math.cos(this.heading);
      const rightX = fwdZ;
      const rightZ = -fwdX;
      const spd = Math.abs(this.speed);

      this.fxEmitAccum += dt;
      const emitStep = spd > 1.5 ? 0.035 : 0.14;
      if (!this.onFoot && this.mode === 'playing' && this.fxEmitAccum >= emitStep) {
        this.fxEmitAccum = 0;
        // 1) Exhaust tailpipe plume (warm gray -> thicker under throttle/RPM)
        const exX = this.posX - fwdX * 2.15 + rightX * 0.45;
        const exZ = this.posZ - fwdZ * 2.15 + rightZ * 0.45;
        const rpmScale = THREE.MathUtils.clamp((this.rpm - 800) / 4500, 0.1, 1.0);
        this.emitFxParticle(
          exX, 0.34, exZ,
          -fwdX * (0.8 + rpmScale * 1.4) + (Math.random() - 0.5) * 0.5,
          0.45 + Math.random() * 0.45,
          -fwdZ * (0.8 + rpmScale * 1.4) + (Math.random() - 0.5) * 0.5,
          0.74, 0.76, 0.8,
          1.2 + rpmScale * 1.4,
          0.55 + rpmScale * 0.35
        );

        // 2) Tire road dust (cerah/mendung) or misty wet water spray (gerimis/hujan) at speed!
        if (spd > 3.5) {
          const wet = this.weatherRainSmooth > 0.15;
          [-0.82, 0.82].forEach((side) => {
            const wx = this.posX - fwdX * 1.32 + rightX * side;
            const wz = this.posZ - fwdZ * 1.32 + rightZ * side;
            this.emitFxParticle(
              wx, 0.24, wz,
              -fwdX * (spd * 0.18) + (Math.random() - 0.5) * 0.9,
              wet ? 1.1 + Math.random() * 1.4 : 0.4 + Math.random() * 0.65,
              -fwdZ * (spd * 0.18) + (Math.random() - 0.5) * 0.9,
              wet ? 0.82 : 0.66,
              wet ? 0.9 : 0.62,
              wet ? 0.98 : 0.54,
              wet ? 1.65 : 1.9,
              wet ? 0.42 : 0.65
            );
          });
        }
      }

      // 3) Subtle Tanjung Pasir / Anyer surf spray mist when near the northern coast
      if (this.posZ < COAST_Z + 80 && Math.random() < dt * 10) {
        this.emitFxParticle(
          this.posX + (Math.random() - 0.5) * 65,
          0.35,
          COAST_Z - 4 + Math.random() * 8,
          (Math.random() - 0.5) * 0.8,
          0.9 + Math.random() * 1.0,
          1.2 + Math.random() * 0.8,
          0.92, 0.96, 1.0,
          3.4,
          1.2
        );
      }

      const posAttr = this.fxPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
      const colAttr = this.fxPoints.geometry.getAttribute('aColor') as THREE.BufferAttribute;
      const alphaAttr = this.fxPoints.geometry.getAttribute('aAlpha') as THREE.BufferAttribute;
      const sizeAttr = this.fxPoints.geometry.getAttribute('aSize') as THREE.BufferAttribute;
      const alphas = alphaAttr.array as Float32Array;

      for (let i = 0; i < this.fxMax; i++) {
        if (this.fxLife[i] <= 0) {
          alphas[i] = 0;
          continue;
        }
        this.fxLife[i] -= dt;
        const lifeT = Math.max(0, this.fxLife[i] / this.fxMaxLife[i]);
        const i3 = i * 3;
        this.fxPos[i3] += this.fxVel[i3] * dt;
        this.fxPos[i3 + 1] += this.fxVel[i3 + 1] * dt;
        this.fxPos[i3 + 2] += this.fxVel[i3 + 2] * dt;
        this.fxVel[i3 + 1] -= (this.fxCol[i3] > 0.95 && this.fxCol[i3 + 1] < 0.92 ? 9.5 : 0.4) * dt;
        alphas[i] = lifeT * 0.58;
      }
      posAttr.needsUpdate = true;
      colAttr.needsUpdate = true;
      alphaAttr.needsUpdate = true;
      sizeAttr.needsUpdate = true;
    }

    // Speed-scaled Directional Radial Motion Blur (zero blur parked/menu/garage!)
    if (this.motionBlurPass) {
      const targetBlur =
        this.mode === 'playing' && !this.onFoot && !this.garageShowcase
          ? THREE.MathUtils.clamp((Math.abs(this.speed) * 3.6 - 30) / 68, 0, 1) * 0.58
          : 0.0;
      const u = this.motionBlurPass.uniforms.uStrength;
      u.value = THREE.MathUtils.lerp(u.value, targetBlur, 1 - Math.exp(-7 * dt));
    }

    // Continuous Automatic Simulator Clock (2.5 in-game min/sec) + Smooth Day/Night/Sore!
    if (this.autoTimeCycle && this.mode === 'playing') {
      this.clockMinutes = (this.clockMinutes + dt * 2.5) % 1440;
      this.skyRefreshAccum += dt;
      if (this.skyRefreshAccum >= 0.35) {
        this.skyRefreshAccum = 0;
        this.applyTimeAndWeather();
      }
    }

    // Automatic Natural Weather Progression (Cerah → Mendung → Gerimis → Hujan → Mendung → Cerah)
    if (this.autoWeather && this.mode === 'playing') {
      this.weatherTimer -= dt;
      if (this.weatherTimer <= 0) {
        const nextMap: Record<WeatherMode, WeatherMode[]> = {
          cerah: ['mendung', 'mendung', 'cerah'],
          mendung: ['gerimis', 'cerah', 'hujan'],
          gerimis: ['hujan', 'mendung'],
          hujan: ['gerimis', 'mendung'],
        };
        const options = nextMap[this.weather];
        const next = options[Math.floor(Math.random() * options.length)];
        this.weatherTimer = 50 + Math.random() * 35;
        if (next !== this.weather) {
          this.weather = next;
          this.applyTimeAndWeather();
          const msgMap: Record<WeatherMode, string> = {
            cerah: 'Cuaca kembali cerah!',
            mendung: 'Langit mulai mendung…',
            gerimis: 'Turun gerimis tipis',
            hujan: 'Hujan turun! Lampu otomatis menyala',
          };
          this.showToast(msgMap[next]);
        }
      }
    }

    // Alert & toast timers
    if (this.reactionAlertTimer > 0) {
      this.reactionAlertTimer -= dt;
      if (this.reactionAlertTimer <= 0) this.reactionAlertText = null;
    }
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.toastText = null;
    }
  }

  private updateCamera(dt: number): void {
    if (this.manualOrbitCooldown > 0 && this.cameraShot !== 'bebas') {
      this.manualOrbitCooldown = Math.max(0, this.manualOrbitCooldown - dt);
    }

    // Auto Camera Orbit on menu showcase OR when user picks 'bebas' mode
    const autoOrbit = (this.mode === 'menu' || this.mode === 'paused') && this.settings.effects.cameraOrbit;
    if (autoOrbit && !this.orbitDragging) {
      this.orbitYaw += dt * 0.24;
    }

    const focusX = this.onFoot ? this.driverX : this.posX;
    const focusZ = this.onFoot ? this.driverZ : this.posZ;
    const focusHeading = this.onFoot ? this.driverYaw : this.heading;
    const fwdX = Math.sin(focusHeading);
    const fwdZ = Math.cos(focusHeading);
    const rightX = -fwdZ; // right side in +Z forward coords
    const rightZ = fwdX;

    if (this.garageShowcase) {
      // Crisp 360-degree showroom turntable framing the angkot on the open side!
      const dist = 6.2;
      const cx = this.posX + Math.sin(this.orbitYaw) * dist;
      const cz = this.posZ + Math.cos(this.orbitYaw) * dist;
      _camGoal.set(cx, 2.25, cz);
      _lookGoal.set(this.posX, 1.25, this.posZ);
    } else if (this.onFoot && !autoOrbit && this.cameraShot !== 'bebas') {
      _camGoal.set(focusX - fwdX * 6.2, 2.9, focusZ - fwdZ * 6.2);
      _lookGoal.set(focusX + fwdX * 2.2, 1.35, focusZ + fwdZ * 2.2);
    } else if (autoOrbit || this.cameraShot === 'bebas' || (this.manualOrbitCooldown > 0 && this.cameraShot !== 'kokpit')) {
      const dist = this.cameraShot === 'jauh' ? 14.5 : this.cameraShot === 'dekat' ? 5.6 : 9.4;
      const cx = focusX + Math.sin(this.orbitYaw) * Math.cos(this.orbitPitch) * dist;
      const cy = Math.max(1.2, 1.5 + Math.sin(this.orbitPitch) * dist);
      const cz = focusZ + Math.cos(this.orbitYaw) * Math.cos(this.orbitPitch) * dist;
      _camGoal.set(cx, cy, cz);
      _lookGoal.set(focusX, 1.35, focusZ);
    } else if (this.cameraShot === 'kokpit') {
      // First-person cockpit behind right-hand steering wheel!
      const lx = focusX + rightX * 0.42 + fwdX * 0.68;
      const lz = focusZ + rightZ * 0.42 + fwdZ * 0.68;
      _camGoal.set(lx, 1.62, lz);
      _lookGoal.set(focusX + fwdX * 14, 1.38, focusZ + fwdZ * 14);
    } else if (this.cameraShot === 'depan') {
      // Front bumper / hood camera looking forward along the road!
      _camGoal.set(focusX + fwdX * 2.35, 1.38, focusZ + fwdZ * 2.35);
      _lookGoal.set(focusX + fwdX * 22, 1.2, focusZ + fwdZ * 22);
    } else if (this.cameraShot === 'jauh') {
      _camGoal.set(focusX - fwdX * 16.5, 8.6, focusZ - fwdZ * 16.5);
      _lookGoal.set(focusX + fwdX * 6, 1.4, focusZ + fwdZ * 6);
    } else if (this.cameraShot === 'dekat') {
      _camGoal.set(focusX - fwdX * 5.8 + rightX * 1.1, 2.2, focusZ - fwdZ * 5.8 + rightZ * 1.1);
      _lookGoal.set(focusX + fwdX * 5, 1.25, focusZ + fwdZ * 5);
    } else if (this.cameraShot === 'samping') {
      _camGoal.set(focusX + rightX * 8.2 - fwdX * 1.5, 2.45, focusZ + rightZ * 8.2 - fwdZ * 1.5);
      _lookGoal.set(focusX + fwdX * 1.5, 1.25, focusZ + fwdZ * 1.5);
    } else {
      // Default 'sedang' balanced chase cam
      _camGoal.set(focusX - fwdX * 8.6, 3.85, focusZ - fwdZ * 8.6);
      _lookGoal.set(focusX + fwdX * 7.5, 1.45, focusZ + fwdZ * 7.5);
    }

    const damp = this.cameraShot === 'kokpit' ? 1 : 1 - Math.exp(-7.5 * dt);
    this.camera.position.lerp(_camGoal, damp);

    // Dynamic Camera Shake (thunder, bump, horn, braking)
    if (this.settings.effects.cameraShake && this.shakeIntensity > 0.005) {
      this.shakeTime += dt * 44;
      const sx = Math.sin(this.shakeTime * 1.3) * this.shakeIntensity * 0.28;
      const sy = Math.cos(this.shakeTime * 1.9) * this.shakeIntensity * 0.22;
      this.camera.position.x += sx;
      this.camera.position.y += sy;
      this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 1.85);
    } else {
      this.shakeIntensity = 0;
    }

    // Subtle speed FOV widening
    const targetFov = this.cameraShot === 'kokpit' ? 68 : 56 + Math.min(12, Math.abs(this.speed) * 0.45);
    if (Math.abs(this.camera.fov - targetFov) > 0.1) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, 1 - Math.exp(-6 * dt));
      this.camera.updateProjectionMatrix();
    }

    _vecA.copy(_lookGoal);
    _vecB.copy(this.camera.position);
    if (_vecB.y < 0.7) this.camera.position.y = 0.7;
    this.camera.lookAt(_vecA);

    // Near-camera occlusion guard: hide any AI vehicle too close to the camera lens so it never blocks view!
    const camX = this.camera.position.x;
    const camZ = this.camera.position.z;
    for (let i = 0; i < this.traffic.length; i++) {
      const t = this.traffic[i];
      if (!t.enabled) {
        t.mesh.visible = false;
        continue;
      }
      const d = Math.hypot(t.mesh.position.x - camX, t.mesh.position.z - camZ);
      t.mesh.visible = d > t.radius + 2.8;
    }
  }

  private emitTelemetry(): void {
    const variant = ANGKOT_VARIANTS.find((v) => v.id === this.variantId) ?? ANGKOT_VARIANTS[0];
    const focusX = this.onFoot ? this.driverX : this.posX;
    const focusZ = this.onFoot ? this.driverZ : this.posZ;
    const village = getVillageAt(focusX, focusZ);
    const regionSpec = getRegionSpec(this.activeLevelId);
    const targetStop = this.getCurrentTargetStop();
    const rt = ROUTES.find((r) => r.id === this.routeId) ?? ROUTES[0];

    let nearest = STOPS[0];
    let bestD = Infinity;
    for (const s of STOPS) {
      const d = Math.hypot(s.x - focusX, s.z - focusZ);
      if (d < bestD) {
        bestD = d;
        nearest = s;
      }
    }

    // Contextual adventure activities (Beach Bathing, Warung Makan, Terminal/SPBU Ngopi, Olahraga)
    let nearbyActivity: { type: DriverActivity; label: string; cost: number } | null = null;
    if (focusZ < COAST_Z + 52) {
      nearbyActivity = {
        type: 'mandi_pantai',
        label: this.activeLevelId === 'banten' ? 'Mandi di Pantai Anyer' : 'Mandi di Pantai Tanjung Pasir',
        cost: 0,
      };
    } else {
      let nearFood = false;
      let nearCoffee = false;
      for (const lm of LANDMARKS) {
        const d = Math.hypot(lm.x - focusX, lm.z - focusZ);
        if ((lm.type === 'warung' || lm.type === 'pasar') && d < 28) nearFood = true;
        if ((lm.type === 'terminal' || lm.type === 'spbu') && d < 28) nearCoffee = true;
      }
      if (nearFood) {
        nearbyActivity = { type: 'makan', label: 'Makan di Warung', cost: 12000 };
      } else if (nearCoffee) {
        nearbyActivity = { type: 'ngopi', label: 'Ngopi & Istirahat', cost: 5000 };
      } else if (this.onFoot) {
        nearbyActivity = { type: 'olahraga', label: 'Olahraga / Jogging', cost: 0 };
      }
    }

    this.updateRoutePath();

    const hh = String(Math.floor(this.clockMinutes / 60) % 24).padStart(2, '0');
    const mm = String(Math.floor(this.clockMinutes) % 60).padStart(2, '0');
    const liveClockLabel = `${hh}:${mm}`;

    const headingSrc = this.onFoot ? this.driverYaw : this.heading;
    this.callbacks.onTelemetry({
      speedKmh: Math.round(Math.abs(this.speed) * 3.6),
      rpm: Math.round(this.rpm),
      gear: this.gear,
      fuel: Math.round(this.fuel),
      passengers: this.passengers,
      capacity: variant.capacity,
      doorOpen: this.doorOpen,
      lightsOn: this.lightsOn,
      leftSignal: this.leftSignal,
      rightSignal: this.rightSignal,
      hazardOn: this.hazardOn,
      headingDeg: Math.round(((-headingSrc * 180) / Math.PI + 360) % 360),
      posX: focusX,
      posZ: focusZ,
      villageName: getDisplayVillageName(village.id, village.name, this.activeLevelId),
      nearestStopName: bestD < 22 ? getDisplayStopName(nearest.id, nearest.name, this.activeLevelId) : null,
      nearestStopDist: Math.round(bestD),
      nearestStopIsFuel: Boolean(nearest.isFuelStation),
      targetStopName: getDisplayStopName(targetStop.id, targetStop.name, this.activeLevelId),
      targetStopDist: Math.round(Math.hypot(targetStop.x - focusX, targetStop.z - focusZ)),
      targetStopId: targetStop.id,
      activeRouteName: rt.name,
      cameraShot: this.cameraShot,
      weather: this.weather,
      timeOfDay: this.timeOfDay,
      clockLabel: liveClockLabel,
      reactionAlert: this.reactionAlertText,
      toast: this.toastText,
      voiceSubtitle: this.voiceSubtitle,
      radioStation: this.radioStation,
      radioVolume: this.radioVolume,
      voiceEnabled: this.voiceEnabled,
      activeLevelId: this.activeLevelId,
      activeLevelName: regionSpec.name,
      onFoot: this.onFoot,
      hunger: Math.round(this.hunger),
      energy: Math.round(this.energy),
      mood: Math.round(this.mood),
      nearbyActivity,
      activityBusy: this.activityTimer > 0,
      handbrakeOn: this.handbrakeOn,
      transmission: this.settings.transmission,
      offRoute: (() => {
        if (this.cachedRoutePath.length === 0) return false;
        let minD = Infinity;
        for (const p of this.cachedRoutePath) {
          const d = Math.hypot(p.x - focusX, p.z - focusZ);
          if (d < minD) minD = d;
        }
        return minD > 95;
      })(),
      vehicleHealth: Math.round(this.vehicleHealth),
      autoTimeCycle: this.autoTimeCycle,
      autoWeather: this.autoWeather,
      trafficPoints: this.traffic
        .filter((t) => t.enabled)
        .map((t) => ({ x: t.mesh.position.x, z: t.mesh.position.z, angle: t.mesh.rotation.y, type: t.type })),
      routePath: this.cachedRoutePath,
      osmSyncedCount: this.osmSyncedCount,
    });
  }

  getDistanceKmAndReset(): number {
    const km = this.distanceAccum / 1000;
    this.distanceAccum = 0;
    return km;
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    const canvas = this.renderer?.domElement;
    if (canvas) {
      canvas.removeEventListener('pointerdown', this.handlePointerDown);
      canvas.removeEventListener('webglcontextlost', this.handleContextLost);
      canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);
    }
    this.audio.dispose();
    this.renderer?.dispose();
  }
}
