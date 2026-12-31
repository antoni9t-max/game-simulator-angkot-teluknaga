import type { GraphicsEffectsConfig, GraphicsQuality, SaveData } from '../types/game';

const STORAGE_KEY = 'antoni_angkot_teluknaga_save_v1';
const DB_NAME = 'AntoniAngkotTeluknagaDB';
const DB_STORE = 'saves';

export const DEFAULT_EFFECTS: GraphicsEffectsConfig = {
  idleMotion: true,
  cameraOrbit: true,
  reactionBeat: true,
  cameraShake: true,
  lightningFlicker: true,
  shotVariation: true,
  displacement: true,
  pbrTextures: true,
  instancing: true,
  planarReflection: true,
  emissiveBloom: true,
  volumetricLight: true,
};

export const DEFAULT_SAVE: SaveData = {
  balance: 25000,
  ownedVariants: ['hijau', 'biru'],
  selectedVariant: 'hijau',
  unlockedLevels: ['teluknaga'],
  activeLevelId: 'teluknaga',
  hunger: 88,
  energy: 92,
  mood: 90,
  completedTrips: 0,
  totalPassengers: 0,
  totalDistanceKm: 0,
  fuelLevel: 92,
  selectedRouteId: 'rt_wisata',
  bestFareRun: 0,
  dailyRevenue: 0,
  dailyTarget: 100000,
  totalFuelSpent: 0,
  maintenanceCostTotal: 0,
  serviceRating: 4.8,
  vehicleHealth: 100,
  tripHistory: [],
  settings: {
    quality: 'tinggi',
    transmission: 'auto',
    controlScheme: 'tombol',
    volume: 0.65,
    radioVolume: 0.55,
    muted: false,
    trafficDensity: 0.75,
    autoTimeCycle: true,
    autoWeather: true,
    effects: { ...DEFAULT_EFFECTS },
  },
  lastSavedAt: Date.now(),
};

export function qualityPresetTraffic(quality: GraphicsQuality): number {
  switch (quality) {
    case 'rendah': return 0.4;
    case 'sedang': return 0.65;
    case 'tinggi': return 0.85;
    case 'ultra': return 1.0;
  }
}

export function loadSaveSync(): SaveData {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_SAVE);
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    return {
      ...DEFAULT_SAVE,
      ...parsed,
      ownedVariants: Array.isArray(parsed.ownedVariants) && parsed.ownedVariants.length > 0
        ? parsed.ownedVariants
        : ['biru'],
      unlockedLevels: Array.isArray(parsed.unlockedLevels) && parsed.unlockedLevels.length > 0
        ? parsed.unlockedLevels
        : ['teluknaga'],
      activeLevelId: parsed.activeLevelId ?? 'teluknaga',
      hunger: typeof parsed.hunger === 'number' ? parsed.hunger : 88,
      energy: typeof parsed.energy === 'number' ? parsed.energy : 92,
      mood: typeof parsed.mood === 'number' ? parsed.mood : 90,
      dailyRevenue: typeof parsed.dailyRevenue === 'number' ? parsed.dailyRevenue : 0,
      dailyTarget: typeof parsed.dailyTarget === 'number' ? parsed.dailyTarget : 100000,
      totalFuelSpent: typeof parsed.totalFuelSpent === 'number' ? parsed.totalFuelSpent : 0,
      maintenanceCostTotal: typeof parsed.maintenanceCostTotal === 'number' ? parsed.maintenanceCostTotal : 0,
      serviceRating: typeof parsed.serviceRating === 'number' ? parsed.serviceRating : 4.8,
      vehicleHealth: typeof parsed.vehicleHealth === 'number' ? parsed.vehicleHealth : 100,
      tripHistory: Array.isArray(parsed.tripHistory) ? parsed.tripHistory : [],
      settings: {
        ...DEFAULT_SAVE.settings,
        ...(parsed.settings ?? {}),
        radioVolume: typeof parsed.settings?.radioVolume === 'number' ? parsed.settings.radioVolume : 0.55,
        autoTimeCycle: typeof parsed.settings?.autoTimeCycle === 'boolean' ? parsed.settings.autoTimeCycle : true,
        autoWeather: typeof parsed.settings?.autoWeather === 'boolean' ? parsed.settings.autoWeather : true,
        effects: {
          ...DEFAULT_EFFECTS,
          ...(parsed.settings?.effects ?? {}),
        },
      },
    };
  } catch {
    return structuredClone(DEFAULT_SAVE);
  }
}

export function persistSave(data: SaveData): void {
  const payload: SaveData = { ...data, lastSavedAt: Date.now() };
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors gracefully
  }

  // Mirror larger snapshot to IndexedDB when available
  if (typeof indexedDB === 'undefined') return;
  try {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(DB_STORE)) {
        db.createObjectStore(DB_STORE);
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      try {
        const tx = db.transaction(DB_STORE, 'readwrite');
        tx.objectStore(DB_STORE).put(payload, 'current');
      } finally {
        db.close();
      }
    };
  } catch {
    // Ignore IndexedDB unavailability
  }
}
