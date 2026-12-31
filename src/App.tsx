import { useCallback, useEffect, useRef, useState } from 'react';
import { HUD } from './components/HUD';
import { MenuModals, type ModalTab } from './components/MenuModals';
import { AngkotEngine, type ControlInput } from './engine/AngkotEngine';
import { ANGKOT_VARIANTS, ROUTES, STOPS } from './gis/teluknagaData';
import { REGION_LEVELS } from './gis/regions';
import { loadSaveSync, persistSave, qualityPresetTraffic } from './save/SaveManager';
import type {
  AngkotVariantId,
  CameraShot,
  GameSettings,
  LevelId,
  SaveData,
  ScreenMode,
  TelemetrySnapshot,
  TimeOfDay,
  WeatherMode,
} from './types/game';

const INITIAL_TELEMETRY: TelemetrySnapshot = {
  speedKmh: 0,
  rpm: 850,
  gear: 1,
  fuel: 92,
  passengers: 2,
  capacity: 10,
  doorOpen: false,
  lightsOn: false,
  leftSignal: false,
  rightSignal: false,
  hazardOn: false,
  headingDeg: 0,
  posX: 3.2,
  posZ: -48,
  villageName: 'Teluknaga',
  nearestStopName: null,
  nearestStopDist: 99,
  nearestStopIsFuel: false,
  targetStopName: STOPS[1].name,
  targetStopDist: 102,
  targetStopId: STOPS[1].id,
  activeRouteName: ROUTES[0].name,
  cameraShot: 'sedang',
  weather: 'cerah',
  timeOfDay: 'siang',
  clockLabel: '09:25',
  reactionAlert: null,
  toast: null,
  voiceSubtitle: null,
  radioStation: 'off',
  radioVolume: 0.55,
  voiceEnabled: true,
  activeLevelId: 'teluknaga',
  activeLevelName: 'Level 1 · Kec. Teluknaga',
  onFoot: false,
  hunger: 88,
  energy: 92,
  mood: 90,
  nearbyActivity: null,
  activityBusy: false,
  handbrakeOn: false,
  transmission: 'auto',
  offRoute: false,
  vehicleHealth: 100,
  autoTimeCycle: true,
  autoWeather: true,
  trafficPoints: [],
  routePath: [],
  osmSyncedCount: 0,
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<AngkotEngine | null>(null);

  const [save, setSave] = useState<SaveData>(() => loadSaveSync());
  const saveRef = useRef<SaveData>(save);
  saveRef.current = save;

  const [mode, setMode] = useState<ScreenMode>('menu');
  const [menuTab, setMenuTab] = useState<ModalTab>('home');
  const [overlayOpen, setOverlayOpen] = useState(false);
  const [telemetry, setTelemetry] = useState<TelemetrySnapshot>(INITIAL_TELEMETRY);
  const [webglError, setWebglError] = useState<string | null>(null);

  const updateSave = useCallback((updater: (prev: SaveData) => SaveData) => {
    setSave((prev) => {
      const next = updater(prev);
      saveRef.current = next;
      persistSave(next);
      return next;
    });
  }, []);

  // Initialize Three.js Engine once inside dedicated isolated container ref
  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    const initial = saveRef.current;
    const engine = new AngkotEngine(
      el,
      initial.settings,
      initial.selectedVariant,
      initial.selectedRouteId,
      initial.fuelLevel,
      {
        onTelemetry: (snap) => setTelemetry(snap),
        onFareEarned: (amount, passengersDropped, stopName) => {
          updateSave((prev) => ({
            ...prev,
            balance: prev.balance + amount,
            dailyRevenue: prev.dailyRevenue + amount,
            totalPassengers: prev.totalPassengers + passengersDropped,
            completedTrips: prev.completedTrips + 1,
            bestFareRun: Math.max(prev.bestFareRun, amount),
            serviceRating: Math.min(5.0, Number((prev.serviceRating + 0.05).toFixed(2))),
            tripHistory: [
              {
                stopName,
                passengers: passengersDropped,
                fare: amount,
                timeLabel: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
              },
              ...prev.tripHistory,
            ].slice(0, 10),
          }));
        },
        onFuelRefilled: (cost) => {
          updateSave((prev) => ({
            ...prev,
            balance: Math.max(0, prev.balance - cost),
            totalFuelSpent: prev.totalFuelSpent + cost,
            fuelLevel: 100,
          }));
        },
        onBalanceDelta: (delta) => {
          updateSave((prev) => ({
            ...prev,
            balance: Math.max(0, prev.balance + delta),
          }));
        },
        onWebglError: (msg) => setWebglError(msg),
      }
    );
    engineRef.current = engine;
    // Restore saved region level, vehicle condition & adventure needs cleanly
    if (initial.activeLevelId && initial.activeLevelId !== 'teluknaga') {
      engine.setLevel(initial.activeLevelId, false);
    }
    engine.setNeeds(initial.hunger ?? 88, initial.energy ?? 92, initial.mood ?? 90);
    engine.setVehicleHealth(initial.vehicleHealth ?? 100);

    // Periodic autosave of fuel, distance, vehicle health & driver needs
    const saveInterval = window.setInterval(() => {
      const distKm = engine.getDistanceKmAndReset();
      const needs = engine.getNeeds();
      const health = engine.getVehicleHealth();
      updateSave((prev) => ({
        ...prev,
        totalDistanceKm: distKm > 0.005 ? Number((prev.totalDistanceKm + distKm).toFixed(3)) : prev.totalDistanceKm,
        hunger: needs.hunger,
        energy: needs.energy,
        mood: needs.mood,
        vehicleHealth: health,
      }));
    }, 6000);

    return () => {
      window.clearInterval(saveInterval);
      engine.dispose();
      engineRef.current = null;
    };
  }, [updateSave]);

  const handleStartPlay = useCallback(() => {
    setMode('playing');
    setOverlayOpen(false);
    setMenuTab('home');
    engineRef.current?.setMode('playing');
  }, []);

  const handleOpenMenu = useCallback(() => {
    setMode('paused');
    setOverlayOpen(true);
    setMenuTab('garasi');
    engineRef.current?.setMode('paused');
  }, []);

  const handleOpenRoutes = useCallback(() => {
    setMode('paused');
    setOverlayOpen(true);
    setMenuTab('lokasi');
    engineRef.current?.setMode('paused');
  }, []);

  const handleOpenGraphics = useCallback(() => {
    setMode('paused');
    setOverlayOpen(true);
    setMenuTab('pengaturan');
    engineRef.current?.setMode('paused');
  }, []);

  const handleOpenLevels = useCallback(() => {
    setMode('paused');
    setOverlayOpen(true);
    setMenuTab('level');
    engineRef.current?.setMode('paused');
  }, []);

  const handleOpenStats = useCallback(() => {
    setMode('paused');
    setOverlayOpen(true);
    setMenuTab('statistik');
    engineRef.current?.setMode('paused');
  }, []);

  // Activate interactive 360° turntable camera whenever Garasi tab is open
  useEffect(() => {
    engineRef.current?.setGarageShowcase(overlayOpen && menuTab === 'garasi');
  }, [overlayOpen, menuTab]);

  const handleRepairVehicle = useCallback(() => {
    if (saveRef.current.balance < 15000) return;
    updateSave((prev) => ({
      ...prev,
      balance: prev.balance - 15000,
      maintenanceCostTotal: prev.maintenanceCostTotal + 15000,
      vehicleHealth: 100,
      serviceRating: Math.min(5.0, Number((prev.serviceRating + 0.1).toFixed(2))),
    }));
    engineRef.current?.repairVehicle();
  }, [updateSave]);

  const handleCloseOverlay = useCallback(() => {
    setOverlayOpen(false);
    setMode('playing');
    engineRef.current?.setMode('playing');
  }, []);

  const handleSelectOrBuyVariant = useCallback(
    (id: AngkotVariantId) => {
      const spec = ANGKOT_VARIANTS.find((v) => v.id === id);
      if (!spec) return;
      const owned = saveRef.current.ownedVariants.includes(id);
      if (owned) {
        updateSave((prev) => ({ ...prev, selectedVariant: id }));
        engineRef.current?.setVariant(id);
        return;
      }
      if (saveRef.current.balance >= spec.price) {
        updateSave((prev) => ({
          ...prev,
          balance: prev.balance - spec.price,
          ownedVariants: [...prev.ownedVariants, id],
          selectedVariant: id,
        }));
        engineRef.current?.setVariant(id);
      }
    },
    [updateSave]
  );

  const handleSelectRoute = useCallback(
    (routeId: string) => {
      updateSave((prev) => ({ ...prev, selectedRouteId: routeId }));
      engineRef.current?.setRoute(routeId);
    },
    [updateSave]
  );

  const handleBuyOrSelectLevel = useCallback(
    (levelId: LevelId) => {
      const spec = REGION_LEVELS.find((l) => l.id === levelId);
      if (!spec) return;
      const unlocked = saveRef.current.unlockedLevels.includes(levelId);
      if (unlocked) {
        updateSave((prev) => ({ ...prev, activeLevelId: levelId }));
        engineRef.current?.setLevel(levelId, true);
        return;
      }
      if (saveRef.current.balance >= spec.unlockPrice) {
        updateSave((prev) => ({
          ...prev,
          balance: prev.balance - spec.unlockPrice,
          unlockedLevels: [...prev.unlockedLevels, levelId],
          activeLevelId: levelId,
        }));
        engineRef.current?.setLevel(levelId, true);
      }
    },
    [updateSave]
  );

  const handleTeleportVillage = useCallback((villageId: string) => {
    engineRef.current?.teleportToVillage(villageId);
  }, []);

  const handleTeleportSchool = useCallback((schoolId: string) => {
    engineRef.current?.teleportToSchool(schoolId);
  }, []);

  const handleRadioVolumeChange = useCallback(
    (vol: number) => {
      const nextSettings = { ...saveRef.current.settings, radioVolume: vol };
      updateSave((prev) => ({ ...prev, settings: nextSettings }));
      engineRef.current?.setRadioVolume(vol);
    },
    [updateSave]
  );

  const handleUpdateSettings = useCallback(
    (next: GameSettings) => {
      const adjusted: GameSettings =
        next.quality !== saveRef.current.settings.quality
          ? { ...next, trafficDensity: qualityPresetTraffic(next.quality) }
          : next;
      updateSave((prev) => ({ ...prev, settings: adjusted }));
      engineRef.current?.updateSettings(adjusted);
    },
    [updateSave]
  );

  const handleInputChange = useCallback((patch: Partial<ControlInput>) => {
    engineRef.current?.setInput(patch);
  }, []);

  const handleShotChange = useCallback((shot: CameraShot) => {
    engineRef.current?.setCameraShot(shot);
  }, []);

  const handleWeatherChange = useCallback((w: WeatherMode) => {
    engineRef.current?.setWeather(w);
  }, []);

  const handleTimeChange = useCallback((t: TimeOfDay) => {
    engineRef.current?.setTimeOfDay(t);
  }, []);

  const handleToggleMute = useCallback(() => {
    const nextMuted = !saveRef.current.settings.muted;
    const nextSettings = { ...saveRef.current.settings, muted: nextMuted };
    updateSave((prev) => ({ ...prev, settings: nextSettings }));
    engineRef.current?.updateSettings(nextSettings);
  }, [updateSave]);

  if (webglError) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-slate-950 p-6 text-center">
        <div className="max-w-md space-y-3">
          <h1 className="font-display text-3xl font-bold text-amber-400">
            WebGL Tidak Tersedia
          </h1>
          <p className="text-sm text-slate-300 leading-relaxed">
            Perangkat atau browser Anda tidak mendukung rendering 3D WebGL ({webglError}).
            Coba buka di Google Chrome Android terbaru atau aktifkan akselerasi perangkat keras di PC.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="relative w-full h-full overflow-hidden bg-slate-950">
      {/* Dedicated isolated WebGL canvas container (never re-rendered by HUD ticks) */}
      <div
        ref={mountRef}
        className="absolute inset-0 w-full h-full touch-none"
        aria-label="Dunia 3D Kecamatan Teluknaga"
      />

      {/* Active Driving HUD */}
      {mode === 'playing' && !overlayOpen && (
        <HUD
          telemetry={telemetry}
          balance={save.balance}
          controlScheme={save.settings.controlScheme}
          muted={save.settings.muted}
          onInputChange={handleInputChange}
          onHorn={() => engineRef.current?.triggerHorn()}
          onDoor={() => engineRef.current?.toggleDoor()}
          onToggleExit={() => engineRef.current?.toggleExitAngkot()}
          onPerformActivity={(type) => engineRef.current?.performActivity(type)}
          onLights={() => engineRef.current?.toggleLights()}
          onSignalLeft={() => engineRef.current?.toggleLeftSignal()}
          onSignalRight={() => engineRef.current?.toggleRightSignal()}
          onHazard={() => engineRef.current?.toggleHazard()}
          onShotChange={handleShotChange}
          onWeatherChange={handleWeatherChange}
          onTimeChange={handleTimeChange}
          onTriggerLightning={() => engineRef.current?.triggerLightningNow()}
          onToggleMute={handleToggleMute}
          onRadioChange={(station) => engineRef.current?.setRadioStation(station)}
          onRadioVolumeChange={handleRadioVolumeChange}
          onCycleRadio={() => engineRef.current?.cycleRadioStation()}
          onToggleVoice={() => engineRef.current?.toggleVoiceEnabled()}
          onControlSchemeChange={(scheme) => {
            const nextSettings = { ...saveRef.current.settings, controlScheme: scheme };
            updateSave((prev) => ({ ...prev, settings: nextSettings }));
            engineRef.current?.updateSettings(nextSettings);
          }}
          onOpenMenu={handleOpenMenu}
          onOpenLevels={handleOpenLevels}
          onOpenRoutes={handleOpenRoutes}
          onOpenStats={handleOpenStats}
          onOpenGraphics={handleOpenGraphics}
          onToggleHandbrake={() => engineRef.current?.toggleHandbrake()}
          onToggleTransmission={() => {
            engineRef.current?.toggleTransmission();
            updateSave((prev) => ({
              ...prev,
              settings: {
                ...prev.settings,
                transmission: prev.settings.transmission === 'auto' ? 'manual' : 'auto',
              },
            }));
          }}
          onShiftUp={() => engineRef.current?.shiftUp()}
          onShiftDown={() => engineRef.current?.shiftDown()}
          onToggleAutoTimeCycle={() => engineRef.current?.toggleAutoTimeCycle()}
        />
      )}

      {/* Main Menu or Overlay Panels (Level & Peta / Garasi / Desa & Sekolah / Statistik / 12 Efek / Kredit) */}
      {(mode === 'menu' || overlayOpen) && (
        <MenuModals
          openTab={menuTab}
          isPlayingOverlay={overlayOpen}
          save={save}
          onChangeTab={setMenuTab}
          onStartPlay={handleStartPlay}
          onCloseOverlay={handleCloseOverlay}
          onSelectOrBuyVariant={handleSelectOrBuyVariant}
          onBuyOrSelectLevel={handleBuyOrSelectLevel}
          onSelectRoute={handleSelectRoute}
          onTeleportVillage={handleTeleportVillage}
          onTeleportSchool={handleTeleportSchool}
          onUpdateSettings={handleUpdateSettings}
          onRepairVehicle={handleRepairVehicle}
          onRotateGarage={(dx) => engineRef.current?.rotateGarage(dx)}
          onOsmSynced={(count) => engineRef.current?.setOsmSyncedCount(count)}
        />
      )}
    </div>
  );
}
