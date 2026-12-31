export type AngkotVariantId = 'biru' | 'hijau' | 'merah' | 'oranye' | 'ungu';

export type CameraShot =
  | 'sedang'
  | 'jauh'
  | 'dekat'
  | 'depan'
  | 'kokpit'
  | 'samping'
  | 'bebas';

export type WeatherMode = 'cerah' | 'mendung' | 'gerimis' | 'hujan';
export type TimeOfDay = 'pagi' | 'siang' | 'sore' | 'malam';
export type GraphicsQuality = 'rendah' | 'sedang' | 'tinggi' | 'ultra';
export type TransmissionMode = 'auto' | 'manual';
export type ControlScheme = 'tombol' | 'setir';
export type RadioStationId = 'off' | 'fm' | 'dangdut' | 'pop' | 'lofi' | 'jazz';
export type LevelId = 'teluknaga' | 'tangerang' | 'banten';
export type DriverActivity = 'makan' | 'olahraga' | 'mandi_pantai' | 'ngopi';
export type ScreenMode = 'menu' | 'playing' | 'paused';

export interface GraphicsEffectsConfig {
  idleMotion: boolean;
  cameraOrbit: boolean;
  reactionBeat: boolean;
  cameraShake: boolean;
  lightningFlicker: boolean;
  shotVariation: boolean;
  displacement: boolean;
  pbrTextures: boolean;
  instancing: boolean;
  planarReflection: boolean;
  emissiveBloom: boolean;
  volumetricLight: boolean;
}

export interface AngkotVariantSpec {
  id: AngkotVariantId;
  name: string;
  routeLabel: string;
  plate: string;
  topColor: string;
  bottomColor: string;
  stripeColor: string;
  price: number;
  capacity: number;
  maxSpeedKmh: number;
  acceleration: number;
  handling: number;
  fuelCapacity: number;
  description: string;
}

export interface VillageDef {
  id: string;
  name: string;
  /** Local world coordinates (meters, +X East, +Z South) */
  x: number;
  z: number;
  radius: number;
  lat: number;
  lon: number;
  coastal?: boolean;
  dataStatus: 'topologi-offline' | 'belum-terverifikasi' | 'osm-sync';
}

export interface RoadNode {
  id: string;
  x: number;
  z: number;
  villageId: string;
  elevation?: number;
}

export type RoadType = 'utama' | 'penghubung' | 'kampung' | 'pesisir';

export interface RoadSegment {
  id: string;
  name: string;
  from: string;
  to: string;
  width: number;
  type: RoadType;
  bridge?: boolean;
  hasCurb?: boolean;
  surface: 'aspal' | 'beton' | 'tambalan';
  speedLimit: number;
  oneWay?: boolean;
}

export type LandmarkType =
  | 'terminal'
  | 'masjid'
  | 'kecamatan'
  | 'pasar'
  | 'sekolah'
  | 'puskesmas'
  | 'bundaran'
  | 'warung'
  | 'jembatan'
  | 'spbu'
  | 'pantai';

export interface LandmarkDef {
  id: string;
  name: string;
  type: LandmarkType;
  villageId: string;
  x: number;
  z: number;
  rotationY: number;
  verifiedNote: string;
}

export interface StopDef {
  id: string;
  name: string;
  villageId: string;
  x: number;
  z: number;
  sideOffset?: number;
  roadAngle: number;
  baseFare: number;
  isFuelStation?: boolean;
}

export interface RouteDef {
  id: string;
  name: string;
  stops: string[]; // Stop IDs
  distanceKm: number;
  estimatedFare: number;
  description: string;
}

export interface TripRecord {
  stopName: string;
  passengers: number;
  fare: number;
  timeLabel: string;
}

export interface GameSettings {
  quality: GraphicsQuality;
  transmission: TransmissionMode;
  controlScheme: ControlScheme;
  volume: number;
  radioVolume: number; // 0..1 independent music/radio volume
  muted: boolean;
  trafficDensity: number; // 0.2 .. 1.0
  autoTimeCycle: boolean;
  autoWeather?: boolean;
  effects: GraphicsEffectsConfig;
}

export interface SaveData {
  balance: number;
  ownedVariants: AngkotVariantId[];
  selectedVariant: AngkotVariantId;
  unlockedLevels: LevelId[];
  activeLevelId: LevelId;
  hunger: number; // 0..100
  energy: number; // 0..100
  mood: number; // 0..100
  completedTrips: number;
  totalPassengers: number;
  totalDistanceKm: number;
  fuelLevel: number; // 0..100
  selectedRouteId: string;
  bestFareRun: number;
  dailyRevenue: number;
  dailyTarget: number;
  totalFuelSpent: number;
  maintenanceCostTotal: number;
  serviceRating: number; // 1.0 .. 5.0
  vehicleHealth: number; // 0 .. 100
  tripHistory: TripRecord[];
  settings: GameSettings;
  lastSavedAt: number;
}

export interface TelemetrySnapshot {
  speedKmh: number;
  rpm: number;
  gear: number; // -1=R, 0=N, 1..5
  fuel: number; // 0..100
  passengers: number;
  capacity: number;
  doorOpen: boolean;
  lightsOn: boolean;
  leftSignal: boolean;
  rightSignal: boolean;
  hazardOn: boolean;
  headingDeg: number;
  posX: number;
  posZ: number;
  villageName: string;
  nearestStopName: string | null;
  nearestStopDist: number;
  nearestStopIsFuel: boolean;
  targetStopName: string | null;
  targetStopDist: number;
  targetStopId: string | null;
  activeRouteName: string;
  cameraShot: CameraShot;
  weather: WeatherMode;
  timeOfDay: TimeOfDay;
  clockLabel: string;
  reactionAlert: string | null;
  toast: string | null;
  voiceSubtitle: { speaker: string; text: string } | null;
  radioStation: RadioStationId;
  radioVolume: number;
  voiceEnabled: boolean;
  activeLevelId: LevelId;
  activeLevelName: string;
  onFoot: boolean;
  hunger: number;
  energy: number;
  mood: number;
  nearbyActivity: { type: DriverActivity; label: string; cost: number } | null;
  activityBusy: boolean;
  handbrakeOn: boolean;
  transmission: TransmissionMode;
  offRoute: boolean;
  vehicleHealth: number;
  autoTimeCycle: boolean;
  autoWeather: boolean;
  trafficPoints: Array<{ x: number; z: number; angle: number; type: string }>;
  routePath: Array<{ x: number; z: number }>;
  osmSyncedCount: number;
}
