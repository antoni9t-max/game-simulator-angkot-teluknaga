import { useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  Camera,
  Car,
  ChevronDown,
  ChevronUp,
  CloudLightning,
  Coffee,
  DoorOpen,
  Dumbbell,
  Eye,
  EyeOff,
  Footprints,
  Fuel,
  Lightbulb,
  Map as MapIcon,
  MapPin,
  Menu,
  MessageCircle,
  Music,
  Radio,
  SlidersHorizontal,
  Users,
  Utensils,
  Volume2,
  VolumeX,
  Waves,
  X,
  Zap,
} from 'lucide-react';
import type { ControlInput } from '../engine/AngkotEngine';
import { RADIO_STATIONS } from '../engine/AudioManager';
import type {
  CameraShot,
  ControlScheme,
  DriverActivity,
  RadioStationId,
  TelemetrySnapshot,
  TimeOfDay,
  WeatherMode,
} from '../types/game';
import { Minimap } from './Minimap';

interface HUDProps {
  telemetry: TelemetrySnapshot;
  balance: number;
  controlScheme: ControlScheme;
  muted: boolean;
  onInputChange: (patch: Partial<ControlInput>) => void;
  onHorn: () => void;
  onDoor: () => void;
  onToggleExit: () => void;
  onPerformActivity: (type: DriverActivity) => void;
  onLights: () => void;
  onSignalLeft: () => void;
  onSignalRight: () => void;
  onHazard: () => void;
  onShotChange: (shot: CameraShot) => void;
  onWeatherChange: (w: WeatherMode) => void;
  onTimeChange: (t: TimeOfDay) => void;
  onTriggerLightning: () => void;
  onToggleMute: () => void;
  onRadioChange: (station: RadioStationId) => void;
  onRadioVolumeChange: (vol: number) => void;
  onCycleRadio: () => void;
  onToggleVoice: () => void;
  onControlSchemeChange: (scheme: ControlScheme) => void;
  onOpenMenu: () => void;
  onOpenLevels: () => void;
  onOpenRoutes: () => void;
  onOpenStats: () => void;
  onOpenGraphics: () => void;
  onToggleHandbrake: () => void;
  onToggleTransmission: () => void;
  onShiftUp: () => void;
  onShiftDown: () => void;
  onToggleAutoTimeCycle: () => void;
}

const SHOTS: Array<{ id: CameraShot; label: string }> = [
  { id: 'jauh', label: 'Jauh' },
  { id: 'sedang', label: 'Sedang' },
  { id: 'dekat', label: 'Dekat' },
  { id: 'depan', label: 'Depan' },
  { id: 'kokpit', label: 'Kokpit' },
  { id: 'samping', label: 'Samping' },
  { id: 'bebas', label: 'Orbit' },
];

const WEATHERS: Array<{ id: WeatherMode; label: string }> = [
  { id: 'cerah', label: 'Cerah' },
  { id: 'mendung', label: 'Mendung' },
  { id: 'gerimis', label: 'Gerimis' },
  { id: 'hujan', label: 'Hujan' },
];

const TIMES: Array<{ id: TimeOfDay; label: string }> = [
  { id: 'pagi', label: 'Pagi' },
  { id: 'siang', label: 'Siang' },
  { id: 'sore', label: 'Sore' },
  { id: 'malam', label: 'Malam' },
];

export function HUD({
  telemetry,
  balance,
  controlScheme,
  muted,
  onInputChange,
  onHorn,
  onDoor,
  onToggleExit,
  onPerformActivity,
  onLights,
  onSignalLeft,
  onSignalRight,
  onHazard,
  onShotChange,
  onWeatherChange,
  onTimeChange,
  onTriggerLightning,
  onToggleMute,
  onRadioChange,
  onRadioVolumeChange,
  onCycleRadio,
  onToggleVoice,
  onControlSchemeChange,
  onOpenMenu,
  onOpenLevels,
  onOpenRoutes,
  onOpenStats,
  onOpenGraphics,
  onToggleHandbrake,
  onToggleTransmission,
  onShiftUp,
  onShiftDown,
  onToggleAutoTimeCycle,
}: HUDProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [dockOpen, setDockOpen] = useState(false);
  const [hudHidden, setHudHidden] = useState(false);
  const [wheelDeg, setWheelDeg] = useState(0);
  const [wheelDragging, setWheelDragging] = useState(false);

  // Pointer-capture helper so Android thumb micro-slides never drop GAS/REM/steer!
  const holdButton = (field: 'throttle' | 'brake' | 'reverse' | 'left' | 'right') => ({
    onPointerDown: (e: ReactPointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore if unsupported
      }
      onInputChange({ [field]: true });
    },
    onPointerUp: (e: ReactPointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // ignore
      }
      onInputChange({ [field]: false });
    },
    onPointerCancel: () => {
      onInputChange({ [field]: false });
    },
  });

  const updateWheelFromEvent = (e: ReactPointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = e.clientX - cx;
    const dy = e.clientY - cy;
    let deg = Math.atan2(dx, -dy) * (180 / Math.PI);
    if (dy > rect.height * 0.25) {
      deg = dx >= 0 ? 110 : -110;
    }
    const clampedDeg = Math.max(-110, Math.min(110, deg));
    const norm = clampedDeg / 110;
    setWheelDeg(clampedDeg);
    onInputChange({ steerAxis: norm, left: false, right: false });
  };

  const handleWheelDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setWheelDragging(true);
    updateWheelFromEvent(e);
  };

  const handleWheelMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!wheelDragging) return;
    e.stopPropagation();
    updateWheelFromEvent(e);
  };

  const resetWheel = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setWheelDragging(false);
    setWheelDeg(0);
    onInputChange({ steerAxis: 0, left: false, right: false });
  };

  const switchScheme = (scheme: ControlScheme) => {
    if (scheme === controlScheme) return;
    setWheelDragging(false);
    setWheelDeg(0);
    onInputChange({ steerAxis: 0, left: false, right: false });
    onControlSchemeChange(scheme);
  };

  const rpmPct = Math.min(100, Math.max(0, ((telemetry.rpm - 800) / 5200) * 100));
  const gearLabel = telemetry.gear < 0 ? 'R' : telemetry.gear === 0 ? 'N' : String(telemetry.gear);
  const currentRadio = RADIO_STATIONS.find((s) => s.id === telemetry.radioStation) ?? RADIO_STATIONS[0];

  if (hudHidden) {
    return (
      <div className="fixed inset-0 z-20 pointer-events-none p-2.5 sm:p-3.5">
        <button
          onClick={() => setHudHidden(false)}
          className="pointer-events-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-950/88 border border-white/20 text-xs font-semibold text-amber-300 shadow-lg hover:bg-slate-900 cursor-pointer"
          aria-label="Tampilkan HUD"
        >
          <Eye className="w-3.5 h-3.5" />
          <span>Tampilkan HUD</span>
        </button>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-2 sm:p-3.5">
      {/* ── Top Area: Header Stats + Single Menu Button + Non-Blocking Alerts tucked cleanly at top! ── */}
      <div className="flex flex-col gap-1.5 w-full">
        <div className="flex items-start justify-between gap-2">
          <div className="pointer-events-auto relative flex flex-col gap-1.5 max-w-[calc(100vw-116px)] sm:max-w-[66vw]">
            {/* Compact Stats Row */}
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 px-2.5 py-1.5 rounded-xl bg-slate-950/88 border border-white/14 text-[11px] sm:text-sm shadow">
              <span className="font-display font-bold tracking-wide text-amber-400 text-sm sm:text-lg whitespace-nowrap">
                {telemetry.villageName}
              </span>
              <span className="text-white/25" aria-hidden="true">·</span>
              <span className="font-mono-num font-semibold text-emerald-400 whitespace-nowrap">
                Rp{balance.toLocaleString('id-ID')}
              </span>
              <span className="text-white/25" aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 font-mono-num text-slate-100 whitespace-nowrap">
                <Users className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-sky-400" />
                {telemetry.passengers}/{telemetry.capacity}
              </span>
              <span className="hidden xs:inline sm:inline text-white/25" aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 font-mono-num text-slate-200 whitespace-nowrap">
                <Fuel className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-amber-400" />
                {telemetry.fuel}%
              </span>
              <span className="text-white/25" aria-hidden="true">·</span>
              <span className="font-mono-num text-sky-300 whitespace-nowrap">
                {telemetry.clockLabel} · {WEATHERS.find((w) => w.id === telemetry.weather)?.label ?? 'Cerah'}
              </span>
            </div>

            {/* Single Menu Button + Quick Radio Pill + Hide HUD icon */}
            <div className="relative flex items-center gap-1.5">
              <button
                onClick={() => setMenuOpen((o) => !o)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold whitespace-nowrap shadow cursor-pointer ${
                  menuOpen
                    ? 'bg-amber-500 text-slate-950 border-amber-300'
                    : 'bg-slate-950/88 text-slate-100 border-white/16 hover:bg-slate-900'
                }`}
                aria-expanded={menuOpen}
                aria-label="Menu dan Pengaturan"
              >
                {menuOpen ? <X className="w-3.5 h-3.5" /> : <Menu className="w-3.5 h-3.5 text-amber-400" />}
                <span>Menu</span>
              </button>

              <button
                onClick={onCycleRadio}
                className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border text-[11px] font-semibold whitespace-nowrap shadow cursor-pointer ${
                  telemetry.radioStation !== 'off'
                    ? 'bg-sky-500/90 text-slate-950 border-sky-300'
                    : 'bg-slate-950/88 text-slate-200 border-white/14 hover:bg-slate-900'
                }`}
                title="Ganti Stasiun Radio Angkot"
              >
                <Radio className="w-3.5 h-3.5" />
                <span>{currentRadio.short}</span>
              </button>

              <button
                onClick={() => setHudHidden(true)}
                className="p-1.5 rounded-lg bg-slate-950/88 border border-white/14 hover:bg-slate-900 text-slate-300 cursor-pointer"
                title="Sembunyikan HUD"
                aria-label="Sembunyikan HUD"
              >
                <EyeOff className="w-3.5 h-3.5" />
              </button>

              {menuOpen && (
                <div className="absolute top-10 left-0 z-40 w-60 rounded-xl bg-slate-950/96 border border-white/18 shadow-2xl p-1.5 flex flex-col gap-1">
                  <button
                    onClick={() => {
                      setMenuOpen(false);
                      onOpenLevels();
                    }}
                    className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-left text-xs font-medium text-amber-300 hover:bg-amber-500/15 cursor-pointer"
                  >
                    <MapIcon className="w-4 h-4 shrink-0" />
                    <span>Level, Peta &amp; Unduh Musik</span>
                  </button>
                  <button
                    onClick={() => {
                      setMenuOpen(false);
                      onOpenMenu();
                    }}
                    className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-left text-xs font-medium text-slate-100 hover:bg-white/10 cursor-pointer"
                  >
                    <Car className="w-4 h-4 text-sky-400 shrink-0" />
                    <span>Garasi Angkot</span>
                  </button>
                  <button
                    onClick={() => {
                      setMenuOpen(false);
                      onOpenRoutes();
                    }}
                    className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-left text-xs font-medium text-slate-100 hover:bg-white/10 cursor-pointer"
                  >
                    <MapPin className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>Desa, Sekolah &amp; Trayek</span>
                  </button>
                  <button
                    onClick={() => {
                      setMenuOpen(false);
                      onOpenStats();
                    }}
                    className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-left text-xs font-medium text-emerald-300 hover:bg-emerald-500/15 cursor-pointer"
                  >
                    <Users className="w-4 h-4 shrink-0" />
                    <span>Statistik, Servis &amp; Kredit</span>
                  </button>
                  <button
                    onClick={() => {
                      setMenuOpen(false);
                      onOpenGraphics();
                    }}
                    className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-left text-xs font-medium text-slate-100 hover:bg-white/10 cursor-pointer"
                  >
                    <SlidersHorizontal className="w-4 h-4 text-amber-400 shrink-0" />
                    <span>Efek Grafik &amp; Pengaturan</span>
                  </button>

                  <div className="h-px bg-white/10 my-0.5" />
                  <div className="px-2.5 pt-0.5 grid grid-cols-3 gap-1.5 text-[9.5px] font-mono-num">
                    <div>
                      <div className="text-slate-400">Lapar</div>
                      <div className="h-1 rounded bg-white/10 overflow-hidden mt-0.5">
                        <div className="h-full bg-amber-400" style={{ width: `${telemetry.hunger}%` }} />
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-400">Energi</div>
                      <div className="h-1 rounded bg-white/10 overflow-hidden mt-0.5">
                        <div className="h-full bg-sky-400" style={{ width: `${telemetry.energy}%` }} />
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-400">Mood</div>
                      <div className="h-1 rounded bg-white/10 overflow-hidden mt-0.5">
                        <div className="h-full bg-emerald-400" style={{ width: `${telemetry.mood}%` }} />
                      </div>
                    </div>
                  </div>

                  <div className="h-px bg-white/10 my-0.5" />
                  <div className="px-2.5 pt-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400 flex items-center gap-1">
                    <Music className="w-3 h-3 text-sky-400" />
                    <span>Radio / Musik Angkot</span>
                  </div>
                  <div className="flex flex-wrap gap-1 px-2 pb-1">
                    {RADIO_STATIONS.map((st) => (
                      <button
                        key={st.id}
                        onClick={() => onRadioChange(st.id)}
                        className={`px-2 py-1 rounded-md text-[10.5px] font-semibold cursor-pointer ${
                          telemetry.radioStation === st.id
                            ? 'bg-sky-500 text-slate-950'
                            : 'bg-white/10 text-slate-200 hover:bg-white/18'
                        }`}
                      >
                        {st.short}
                      </button>
                    ))}
                  </div>
                  <div className="px-2.5 pb-1.5">
                    <div className="flex items-center justify-between text-[10px] text-slate-300 mb-0.5">
                      <span>Volume Radio</span>
                      <span className="font-mono-num">{Math.round(telemetry.radioVolume * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={Math.round(telemetry.radioVolume * 100)}
                      onChange={(e) => onRadioVolumeChange(Number(e.target.value) / 100)}
                      className="angkot-slider w-full"
                      aria-label="Volume radio dan musik"
                    />
                  </div>

                  <button
                    onClick={onToggleVoice}
                    className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-left text-xs font-medium text-slate-100 hover:bg-white/10 cursor-pointer"
                  >
                    <MessageCircle
                      className={`w-4 h-4 shrink-0 ${
                        telemetry.voiceEnabled ? 'text-emerald-400' : 'text-slate-500'
                      }`}
                    />
                    <span>Suara Warga: {telemetry.voiceEnabled ? 'Otomatis' : 'Mati'}</span>
                  </button>

                  <div className="h-px bg-white/10 my-0.5" />
                  <button
                    onClick={() => {
                      onTriggerLightning();
                      setMenuOpen(false);
                    }}
                    className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-left text-xs font-medium text-amber-300 hover:bg-amber-500/15 cursor-pointer"
                  >
                    <Zap className="w-4 h-4 shrink-0" />
                    <span>Tes Petir 2x (T)</span>
                  </button>
                  <button
                    onClick={onToggleMute}
                    className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-left text-xs font-medium text-slate-100 hover:bg-white/10 cursor-pointer"
                  >
                    {muted ? (
                      <VolumeX className="w-4 h-4 text-rose-400 shrink-0" />
                    ) : (
                      <Volume2 className="w-4 h-4 text-slate-300 shrink-0" />
                    )}
                    <span>Suara Game: {muted ? 'Bisu' : 'Aktif'}</span>
                  </button>
                  <button
                    onClick={() => {
                      setMenuOpen(false);
                      setHudHidden(true);
                    }}
                    className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-left text-xs font-medium text-slate-300 hover:bg-white/10 cursor-pointer"
                  >
                    <EyeOff className="w-4 h-4 shrink-0" />
                    <span>Sembunyikan HUD</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Right: GPS Minimap */}
          <div className="pointer-events-auto shrink-0">
            <div className="hidden sm:block">
              <Minimap telemetry={telemetry} size={140} />
            </div>
            <div className="sm:hidden">
              <Minimap telemetry={telemetry} size={98} />
            </div>
          </div>
        </div>

        {/* Compact Top-Tucked Speech Subtitle, Alerts & Off-Route Warning — NEVER blocks center angkot! */}
        <div className="flex flex-col items-start gap-1 max-w-[calc(100vw-114px)] sm:max-w-md">
          {telemetry.offRoute && !telemetry.onFoot && (
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-rose-600/95 text-white font-bold text-[10.5px] sm:text-xs shadow">
              <MapPin className="w-3.5 h-3.5 shrink-0" />
              <span>Keluar jalur trayek! Ikuti garis kuning di GPS.</span>
            </div>
          )}
          {telemetry.voiceSubtitle && (
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-950/92 border border-sky-400/50 text-[11px] sm:text-xs text-slate-100 shadow-lg">
              <MessageCircle className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span className="font-bold text-sky-300 whitespace-nowrap">
                {telemetry.voiceSubtitle.speaker}:
              </span>
              <span className="italic">&ldquo;{telemetry.voiceSubtitle.text}&rdquo;</span>
            </div>
          )}
          {telemetry.reactionAlert && (
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/95 text-slate-950 font-semibold text-[11px] sm:text-xs shadow">
              <CloudLightning className="w-3.5 h-3.5 shrink-0" />
              <span>{telemetry.reactionAlert}</span>
            </div>
          )}
          {telemetry.toast && (
            <div className="px-2.5 py-0.5 rounded-lg bg-slate-950/90 border border-white/15 text-slate-100 text-[11px] font-medium shadow">
              {telemetry.toast}
            </div>
          )}
        </div>
      </div>

      {/* ── Bottom Area: Slim Stop Button + Speedometer Dock ABOVE Steering & Pedals ── */}
      <div className="flex flex-col gap-1.5 w-full">
        {/* Compact Contextual Pills (Halte Door / Beach / Makan / Ngopi / Olahraga) tucked directly above Speedometer */}
        <div className="flex flex-wrap justify-center gap-1.5">
          {telemetry.onFoot && (
            <div className="pointer-events-auto inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-slate-950/90 border border-white/14 text-[10px] font-mono-num text-slate-200">
              <span>Lapar <strong className="text-amber-300">{telemetry.hunger}%</strong></span>
              <span>Energi <strong className="text-sky-300">{telemetry.energy}%</strong></span>
              <span>Mood <strong className="text-emerald-300">{telemetry.mood}%</strong></span>
            </div>
          )}
          {telemetry.nearbyActivity && (telemetry.onFoot || Math.abs(telemetry.speedKmh) < 12) && (
            <button
              onClick={() => onPerformActivity(telemetry.nearbyActivity!.type)}
              disabled={telemetry.activityBusy}
              className="pointer-events-auto inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-[11px] sm:text-xs shadow-lg cursor-pointer disabled:opacity-55"
            >
              {telemetry.nearbyActivity.type === 'mandi_pantai' ? (
                <Waves className="w-3.5 h-3.5" />
              ) : telemetry.nearbyActivity.type === 'makan' ? (
                <Utensils className="w-3.5 h-3.5" />
              ) : telemetry.nearbyActivity.type === 'ngopi' ? (
                <Coffee className="w-3.5 h-3.5" />
              ) : (
                <Dumbbell className="w-3.5 h-3.5" />
              )}
              <span>
                {telemetry.nearbyActivity.label}
                {telemetry.nearbyActivity.cost > 0
                  ? ` · Rp${Math.round(telemetry.nearbyActivity.cost / 1000)}rb`
                  : ''}
              </span>
            </button>
          )}
          {!telemetry.onFoot && telemetry.nearestStopName && Math.abs(telemetry.speedKmh) < 12 && (
            <button
              onClick={onDoor}
              className="pointer-events-auto inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-[11px] sm:text-xs shadow-lg cursor-pointer"
            >
              <DoorOpen className="w-3.5 h-3.5" />
              <span>
                {telemetry.nearestStopIsFuel
                  ? `Isi Bensin · ${telemetry.nearestStopName}`
                  : telemetry.doorOpen
                  ? 'Tutup Pintu (P)'
                  : `Pintu · ${telemetry.nearestStopName} (P)`}
              </span>
            </button>
          )}
        </div>

        {/* Row 1: Collapsible Camera/Weather/Time Dock + Compact Speedometer Bar */}
        <div className="flex flex-col items-center gap-1">
          {dockOpen && (
            <div className="pointer-events-auto px-2.5 py-1.5 rounded-xl bg-slate-950/94 border border-white/16 flex flex-wrap items-center justify-center gap-1.5 max-w-[96vw] shadow-xl">
              <div className="flex flex-wrap items-center justify-center gap-1">
                <Camera className="w-3.5 h-3.5 text-amber-400 mr-0.5" />
                {SHOTS.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => onShotChange(s.id)}
                    className={`px-1.5 py-0.5 sm:px-2 sm:py-1 rounded-md text-[10.5px] sm:text-[11px] font-semibold whitespace-nowrap cursor-pointer ${
                      telemetry.cameraShot === s.id
                        ? 'bg-amber-500 text-slate-950'
                        : 'bg-white/10 text-slate-200 hover:bg-white/18'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
              <span className="hidden md:inline text-white/20">|</span>
              <div className="flex items-center gap-1">
                {WEATHERS.map((w) => (
                  <button
                    key={w.id}
                    onClick={() => onWeatherChange(w.id)}
                    className={`px-1.5 py-0.5 sm:px-2 sm:py-1 rounded-md text-[10.5px] sm:text-[11px] font-semibold whitespace-nowrap cursor-pointer ${
                      telemetry.weather === w.id
                        ? 'bg-sky-500 text-slate-950'
                        : 'bg-white/10 text-slate-200 hover:bg-white/18'
                    }`}
                  >
                    {w.label}
                  </button>
                ))}
              </div>
              <span className="hidden md:inline text-white/20">|</span>
              <div className="flex items-center gap-1">
                {TIMES.map((t) => (
                  <button
                    key={t.id}
                    onClick={() => onTimeChange(t.id)}
                    className={`px-1.5 py-0.5 sm:px-2 sm:py-1 rounded-md text-[10.5px] sm:text-[11px] font-semibold whitespace-nowrap cursor-pointer ${
                      telemetry.timeOfDay === t.id
                        ? 'bg-emerald-500 text-slate-950'
                        : 'bg-white/10 text-slate-200 hover:bg-white/18'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
                <button
                  onClick={onToggleAutoTimeCycle}
                  className={`px-1.5 py-0.5 sm:px-2 sm:py-1 rounded-md text-[10.5px] sm:text-[11px] font-semibold whitespace-nowrap cursor-pointer ${
                    telemetry.autoTimeCycle
                      ? 'bg-amber-400 text-slate-950'
                      : 'bg-white/10 text-slate-300 hover:bg-white/18'
                  }`}
                  title="Jam & cuaca otomatis mengikuti waktu simulator"
                >
                  {telemetry.autoTimeCycle ? 'Auto: ON' : 'Auto: OFF'}
                </button>
              </div>
            </div>
          )}

          <div className="pointer-events-auto flex items-center gap-2 px-2.5 py-1 rounded-xl bg-slate-950/88 border border-white/14 shadow-lg">
            <div className="flex items-baseline gap-1">
              <span className="font-mono-num text-lg sm:text-2xl font-bold text-white leading-none">
                {telemetry.speedKmh}
              </span>
              <span className="text-[9.5px] font-semibold text-slate-400">KM/J</span>
            </div>
            <div className="w-px h-5 bg-white/15" />
            <div className="flex flex-col gap-0.5 w-14 sm:w-20">
              <div className="flex items-center justify-between text-[9.5px] font-mono-num text-slate-300 leading-none">
                <span>G{gearLabel}</span>
                <span>{Math.round(telemetry.rpm)}</span>
              </div>
              <div className="w-full h-1 rounded-full bg-white/12 overflow-hidden">
                <div className="h-full bg-amber-400" style={{ width: `${rpmPct}%` }} />
              </div>
            </div>
            <button
              onClick={onToggleTransmission}
              className={`px-1.5 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                telemetry.transmission === 'manual'
                  ? 'bg-sky-500 text-slate-950'
                  : 'bg-white/10 text-slate-300'
              }`}
              title="Ganti Transmisi Auto / Manual"
            >
              {telemetry.transmission === 'manual' ? 'M' : 'A'}
            </button>
            {telemetry.transmission === 'manual' && !telemetry.onFoot && (
              <div className="flex items-center gap-0.5">
                <button
                  onClick={onShiftDown}
                  className="w-5 h-5 rounded bg-white/12 hover:bg-white/22 text-[11px] font-bold text-white cursor-pointer"
                  title="Turun gigi ([)"
                >
                  −
                </button>
                <button
                  onClick={onShiftUp}
                  className="w-5 h-5 rounded bg-white/12 hover:bg-white/22 text-[11px] font-bold text-white cursor-pointer"
                  title="Naik gigi (])"
                >
                  +
                </button>
              </div>
            )}
            <div className="hidden md:flex items-center gap-1 pl-1">
              <button
                onClick={onSignalLeft}
                className={`px-1.5 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                  telemetry.leftSignal ? 'bg-amber-400 text-slate-950' : 'bg-white/10 text-slate-300'
                }`}
                title="Sein Kiri (Q)"
              >
                ◀
              </button>
              <button
                onClick={onHazard}
                className={`px-1.5 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                  telemetry.hazardOn ? 'bg-rose-500 text-white' : 'bg-white/10 text-slate-300'
                }`}
                title="Hazard"
              >
                ▲
              </button>
              <button
                onClick={onSignalRight}
                className={`px-1.5 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                  telemetry.rightSignal ? 'bg-amber-400 text-slate-950' : 'bg-white/10 text-slate-300'
                }`}
                title="Sein Kanan (E)"
              >
                ▶
              </button>
            </div>
            <div className="w-px h-5 bg-white/15" />
            <button
              onClick={() => setDockOpen((o) => !o)}
              className="flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-white/8 hover:bg-white/16 text-[10px] sm:text-[11px] font-medium text-slate-200 whitespace-nowrap cursor-pointer"
            >
              {dockOpen ? <ChevronDown className="w-3 h-3" /> : <ChevronUp className="w-3 h-3" />}
              <span>Kamera · Cuaca</span>
            </button>
          </div>
        </div>

        {/* Row 2: Dedicated Steering (LEFT) & Pedals/Actions (RIGHT) — Pointer-capture safe! */}
        <div className="flex items-end justify-between gap-1.5 w-full">
          {/* LEFT: Steering Scheme Switcher + Kiri/Kanan or Rotary Setir */}
          <div className="pointer-events-auto flex flex-col items-start gap-1 shrink-0">
            <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-950/90 border border-white/14">
              <button
                onClick={() => switchScheme('tombol')}
                className={`px-1.5 sm:px-2 py-0.5 sm:py-1 rounded-md text-[10px] sm:text-[11px] font-semibold whitespace-nowrap cursor-pointer ${
                  controlScheme === 'tombol'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
                aria-pressed={controlScheme === 'tombol'}
              >
                Kiri/Kanan
              </button>
              <button
                onClick={() => switchScheme('setir')}
                className={`px-1.5 sm:px-2 py-0.5 sm:py-1 rounded-md text-[10px] sm:text-[11px] font-semibold whitespace-nowrap cursor-pointer ${
                  controlScheme === 'setir'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
                aria-pressed={controlScheme === 'setir'}
              >
                Setir
              </button>
            </div>

            {controlScheme === 'setir' ? (
              <div
                onPointerDown={handleWheelDown}
                onPointerMove={handleWheelMove}
                onPointerUp={resetWheel}
                onPointerCancel={resetWheel}
                className={`relative w-[88px] h-[88px] sm:w-28 sm:h-28 rounded-full border-[6px] sm:border-[7px] bg-slate-950/82 flex items-center justify-center shadow-xl touch-none select-none cursor-grab active:cursor-grabbing ${
                  wheelDragging ? 'border-amber-400' : 'border-slate-300/90'
                }`}
                style={{
                  transform: `rotate(${wheelDeg}deg)`,
                  transition: wheelDragging ? 'none' : 'transform 160ms ease-out',
                }}
                aria-label="Setir putar (seret untuk belok)"
              >
                <div className="absolute -top-2 w-2.5 h-3.5 rounded-sm bg-amber-400 border border-slate-950" />
                <div className="w-full h-2.5 sm:h-3 bg-slate-400/90 rounded-full" />
                <div className="absolute bottom-1.5 w-2.5 sm:w-3 h-8 sm:h-10 bg-slate-400/90 rounded-full" />
                <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-amber-500 border-2 border-slate-950 absolute flex items-center justify-center text-[9px] font-bold text-slate-950">
                  TN
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-1.5">
                <button
                  {...holdButton('left')}
                  className="w-12 h-12 sm:w-16 sm:h-16 rounded-2xl bg-slate-950/88 border border-white/20 active:bg-amber-500 active:text-slate-950 text-slate-100 font-display text-xl sm:text-2xl font-bold flex items-center justify-center touch-none select-none cursor-pointer"
                  aria-label="Belok kiri"
                >
                  ◀
                </button>
                <button
                  {...holdButton('right')}
                  className="w-12 h-12 sm:w-16 sm:h-16 rounded-2xl bg-slate-950/88 border border-white/20 active:bg-amber-500 active:text-slate-950 text-slate-100 font-display text-xl sm:text-2xl font-bold flex items-center justify-center touch-none select-none cursor-pointer"
                  aria-label="Belok kanan"
                >
                  ▶
                </button>
              </div>
            )}
          </div>

          {/* RIGHT: Compact Quick Actions stacked cleanly above R / REM / GAS */}
          <div className="pointer-events-auto flex flex-col items-end gap-1 shrink-0">
            <div className="flex items-center gap-1">
              <button
                onClick={onToggleExit}
                className={`inline-flex items-center gap-1 px-2 py-1.5 sm:px-2.5 sm:py-2 rounded-lg border text-[10.5px] sm:text-xs font-bold whitespace-nowrap cursor-pointer ${
                  telemetry.onFoot
                    ? 'bg-emerald-500 text-slate-950 border-emerald-300'
                    : 'bg-slate-950/88 text-sky-300 border-sky-400/45'
                }`}
                title="Keluar / Masuk Angkot (F)"
                aria-label={telemetry.onFoot ? 'Masuk angkot' : 'Keluar angkot'}
              >
                <Footprints className="w-3.5 h-3.5" />
                <span>{telemetry.onFoot ? 'Masuk' : 'Keluar'}</span>
              </button>
              {!telemetry.onFoot && (
                <button
                  onClick={onToggleHandbrake}
                  className={`px-1.5 py-1.5 sm:px-2 sm:py-2 rounded-lg border text-[10.5px] sm:text-xs font-bold cursor-pointer ${
                    telemetry.handbrakeOn
                      ? 'bg-rose-500 text-white border-rose-300'
                      : 'bg-slate-950/88 text-slate-300 border-white/16'
                  }`}
                  title="Rem Tangan (B)"
                  aria-label="Rem tangan"
                >
                  (P)
                </button>
              )}
              <button
                onClick={onLights}
                className={`p-1.5 sm:p-2 rounded-lg border text-xs cursor-pointer ${
                  telemetry.lightsOn
                    ? 'bg-amber-400 text-slate-950 border-amber-300'
                    : 'bg-slate-950/88 text-slate-200 border-white/16'
                }`}
                title="Lampu (L)"
                aria-label="Lampu depan"
              >
                <Lightbulb className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </button>
              <button
                onClick={onDoor}
                className={`p-1.5 sm:p-2 rounded-lg border text-xs cursor-pointer ${
                  telemetry.doorOpen
                    ? 'bg-emerald-500 text-slate-950 border-emerald-300'
                    : 'bg-slate-950/88 text-slate-200 border-white/16'
                }`}
                title="Buka/Tutup Pintu (P)"
                aria-label="Pintu angkot"
              >
                <DoorOpen className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </button>
              <button
                onClick={onHorn}
                className="px-2 py-1.5 sm:px-2.5 sm:py-2 rounded-lg bg-slate-950/88 border border-amber-400/45 active:bg-amber-400 active:text-slate-950 text-amber-300 text-[11px] sm:text-xs font-bold whitespace-nowrap cursor-pointer"
                title="Klakson (H)"
              >
                TIN!
              </button>
            </div>
            <div className="flex items-end gap-1 sm:gap-1.5">
              <button
                {...holdButton('reverse')}
                className="w-9 h-11 sm:w-12 sm:h-13 rounded-xl bg-slate-900/92 border border-white/20 active:bg-sky-500 active:text-slate-950 text-slate-200 font-display font-bold text-xs sm:text-sm touch-none select-none cursor-pointer"
                title="Mundur (R)"
              >
                R
              </button>
              <button
                {...holdButton('brake')}
                className="w-12 h-12 sm:w-16 sm:h-16 rounded-xl bg-rose-950/92 border border-rose-400/50 active:bg-rose-500 active:text-white text-rose-100 font-display font-bold text-xs sm:text-base touch-none select-none cursor-pointer"
                title="Rem (S / Spasi)"
              >
                {telemetry.onFoot ? 'DIAM' : 'REM'}
              </button>
              <button
                {...holdButton('throttle')}
                className="w-14 h-14 sm:w-18 sm:h-20 rounded-xl bg-emerald-600/95 border border-emerald-300/70 active:bg-emerald-400 active:text-slate-950 text-white font-display font-bold text-sm sm:text-lg shadow-lg touch-none select-none cursor-pointer"
                title="Gas / Jalan (W / Panah Atas)"
              >
                {telemetry.onFoot ? 'JALAN' : 'GAS'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
