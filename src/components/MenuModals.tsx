import { useState } from 'react';
import {
  Check,
  Compass,
  Download,
  GraduationCap,
  Info,
  Lock,
  Map as MapIcon,
  MapPin,
  Play,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Truck,
  X,
} from 'lucide-react';
import { ANGKOT_VARIANTS, ROUTES, VILLAGES } from '../gis/teluknagaData';
import {
  getDisplayVillageName,
  REAL_BANTEN_SCHOOLS,
  REGION_LEVELS,
} from '../gis/regions';
import { downloadLevelTrackWav } from '../engine/AudioManager';
import { fetchTeluknagaOsmSample, TELUKNAGA_ORIGIN } from '../gis/CoordinateSystem';
import type {
  AngkotVariantId,
  GameSettings,
  GraphicsEffectsConfig,
  GraphicsQuality,
  LevelId,
  SaveData,
} from '../types/game';

export type ModalTab = 'home' | 'level' | 'garasi' | 'lokasi' | 'statistik' | 'pengaturan' | 'tentang';

interface MenuModalsProps {
  openTab: ModalTab;
  isPlayingOverlay: boolean;
  save: SaveData;
  onChangeTab: (tab: ModalTab) => void;
  onStartPlay: () => void;
  onCloseOverlay: () => void;
  onSelectOrBuyVariant: (id: AngkotVariantId) => void;
  onBuyOrSelectLevel: (levelId: LevelId) => void;
  onSelectRoute: (routeId: string) => void;
  onTeleportVillage: (villageId: string) => void;
  onTeleportSchool: (schoolId: string) => void;
  onUpdateSettings: (next: GameSettings) => void;
  onRepairVehicle: () => void;
  onRotateGarage: (dx: number) => void;
  onOsmSynced: (count: number) => void;
}

const EFFECT_LABELS: Array<{ key: keyof GraphicsEffectsConfig; num: number; name: string; desc: string }> = [
  { key: 'idleMotion', num: 1, name: 'Idle Motion', desc: 'Sopir & warga bernapas alami, tidak kaku seperti patung.' },
  { key: 'cameraOrbit', num: 2, name: 'Camera Orbit', desc: 'Kamera mengorbit sinematik di menu & mode bebas.' },
  { key: 'reactionBeat', num: 3, name: 'Reaction Beat', desc: 'Nengok dulu ke arah sumber suara/petir, baru kaget.' },
  { key: 'cameraShake', num: 4, name: 'Camera Shake', desc: 'Getaran layar saat tabrakan, klakson, dan petir.' },
  { key: 'lightningFlicker', num: 5, name: 'Lightning Flicker', desc: 'Petir menyambar kedip dua kali saat badai.' },
  { key: 'shotVariation', num: 6, name: 'Shot Variation', desc: 'Kamera jauh, sedang, dekat, kokpit, samping, dan orbit.' },
  { key: 'displacement', num: 7, name: 'Displacement', desc: 'Gelombang air & tekstur jalan berbasis vertex displacement.' },
  { key: 'pbrTextures', num: 8, name: 'Tekstur PBR', desc: 'Normal, roughness, clearcoat & anisotropy pada aspal dan bodi.' },
  { key: 'instancing', num: 9, name: 'Instancing', desc: 'InstancedMesh pohon tropis, kelapa, dan rumah warga.' },
  { key: 'planarReflection', num: 10, name: 'Planar Reflection', desc: 'Cermin refleksi real-time di genangan Bundaran & Kali.' },
  { key: 'emissiveBloom', num: 11, name: 'Emissive Bloom', desc: 'Cahaya berpendar pada lampu, sein, papan trayek & kubah.' },
  { key: 'volumetricLight', num: 12, name: 'Volumetric Light', desc: 'Sorotan cahaya kerucut lampu angkot & jalan.' },
];

export function MenuModals({
  openTab,
  isPlayingOverlay,
  save,
  onChangeTab,
  onStartPlay,
  onCloseOverlay,
  onSelectOrBuyVariant,
  onBuyOrSelectLevel,
  onSelectRoute,
  onTeleportVillage,
  onTeleportSchool,
  onUpdateSettings,
  onRepairVehicle,
  onRotateGarage,
  onOsmSynced,
}: MenuModalsProps) {
  const [osmStatus, setOsmStatus] = useState<string | null>(null);
  const [osmLoading, setOsmLoading] = useState(false);
  const [downloadingId, setDownloadingId] = useState<LevelId | null>(null);
  const [dragStartX, setDragStartX] = useState<number | null>(null);

  const handleDownloadTrack = async (levelId: LevelId, fileName: string) => {
    setDownloadingId(levelId);
    try {
      await downloadLevelTrackWav(levelId, fileName);
    } finally {
      window.setTimeout(() => setDownloadingId(null), 600);
    }
  };

  const handleSyncOsm = async () => {
    setOsmLoading(true);
    setOsmStatus('Mengambil sampel jalan OpenStreetMap Kecamatan Teluknaga...');
    try {
      const res = await fetchTeluknagaOsmSample();
      onOsmSynced(res.roads.length);
      setOsmStatus(`Berhasil memuat ${res.roads.length} ruas jalan OSM (${new Date(res.timestamp).toLocaleTimeString('id-ID')}).`);
    } catch (err) {
      setOsmStatus(
        err instanceof Error
          ? `Sinkronisasi gagal: ${err.message}. Tetap memakai peta offline.`
          : 'Gagal terhubung ke Overpass API. Tetap memakai peta offline.'
      );
    } finally {
      setOsmLoading(false);
    }
  };

  // Main Home Screen floating cleanly on the LEFT so the live orbiting 3D Angkot & Bundaran Teluknaga shine on the right/center!
  if (openTab === 'home' && !isPlayingOverlay) {
    return (
      <div className="fixed inset-0 z-30 pointer-events-none flex items-center justify-start p-5 sm:p-10 bg-gradient-to-r from-slate-950/82 via-slate-950/32 to-transparent">
        <div className="pointer-events-auto max-w-md flex flex-col gap-5">
          <div>
            <p className="text-xs font-semibold tracking-wider text-amber-400 mb-1.5">
              Simulator 3D Open-World · Android &amp; PC
            </p>
            <h1 className="font-display font-extrabold text-5xl sm:text-6xl leading-[0.95] text-white drop-shadow">
              ANTONI ANGKOT
              <span className="block text-amber-400">TELUKNAGA</span>
            </h1>
            <p className="mt-2.5 text-sm text-slate-200 max-w-sm leading-relaxed">
              Jelajahi 13 desa Kecamatan Teluknaga dari Bundaran, Terminal, Pasar, hingga pesisir Tanjung Pasir &amp; Muara.
            </p>
          </div>

          <div className="flex flex-col gap-2 w-60 sm:w-64">
            <button
              onClick={onStartPlay}
              className="flex items-center justify-center gap-2.5 py-3 px-5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-2xl tracking-wide shadow-xl cursor-pointer"
            >
              <Play className="w-5 h-5 fill-slate-950" />
              Mulai Mengemudi
            </button>

            <button
              onClick={() => onChangeTab('level')}
              className="flex items-center justify-center gap-2 py-2 px-4 rounded-xl bg-sky-500/92 hover:bg-sky-400 text-slate-950 font-bold text-xs shadow cursor-pointer"
            >
              <MapIcon className="w-4 h-4" />
              Level &amp; Peta Daerah ({save.unlockedLevels.length}/3)
            </button>

            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => onChangeTab('garasi')}
                className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-slate-900/88 hover:bg-slate-800 border border-white/15 text-sm font-semibold text-white whitespace-nowrap cursor-pointer"
              >
                <Truck className="w-4 h-4 text-amber-400" />
                Garasi
              </button>
              <button
                onClick={() => onChangeTab('lokasi')}
                className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-slate-900/88 hover:bg-slate-800 border border-white/15 text-sm font-semibold text-white whitespace-nowrap cursor-pointer"
              >
                <MapPin className="w-4 h-4 text-emerald-400" />
                Sekolah &amp; Desa
              </button>
              <button
                onClick={() => onChangeTab('pengaturan')}
                className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-slate-900/88 hover:bg-slate-800 border border-white/15 text-sm font-semibold text-white whitespace-nowrap cursor-pointer"
              >
                <SlidersHorizontal className="w-4 h-4 text-sky-400" />
                12 Efek
              </button>
              <button
                onClick={() => onChangeTab('tentang')}
                className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-slate-900/88 hover:bg-slate-800 border border-white/15 text-sm font-semibold text-white whitespace-nowrap cursor-pointer"
              >
                <Info className="w-4 h-4 text-slate-300" />
                Info GIS
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-1.5 w-60 sm:w-64">
            <span className="text-[11px] font-medium text-slate-300">Pilihan Kemudi (Android &amp; PC)</span>
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-900/88 border border-white/12">
              {([
                { id: 'tombol', label: 'Kiri / Kanan' },
                { id: 'setir', label: 'Setir Putar' },
              ] as const).map((opt) => (
                <button
                  key={opt.id}
                  onClick={() =>
                    onUpdateSettings({ ...save.settings, controlScheme: opt.id })
                  }
                  className={`py-1.5 px-2 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer ${
                    save.settings.controlScheme === opt.id
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="text-xs text-slate-300 flex items-center gap-3 font-mono-num">
            <span>Saldo Rp{save.balance.toLocaleString('id-ID')}</span>
            <span className="text-white/25">·</span>
            <span>{save.ownedVariants.length}/5 Angkot</span>
            <span className="text-white/25">·</span>
            <span>{save.unlockedLevels.length}/3 Peta</span>
          </div>
        </div>
      </div>
    );
  }

  // Secondary panel modal (Garasi, 13 Desa/Trayek, 12 Efek Grafik/Pengaturan, Tentang GIS)
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-3 sm:p-6 bg-slate-950/65">
      <div className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-2xl bg-slate-950/96 border border-white/15 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 px-4 sm:px-5 py-3 border-b border-white/10">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {[
              { id: 'level' as ModalTab, label: 'Level & Peta', icon: MapIcon },
              { id: 'garasi' as ModalTab, label: 'Garasi', icon: Truck },
              { id: 'lokasi' as ModalTab, label: 'Desa & Sekolah', icon: Compass },
              { id: 'statistik' as ModalTab, label: 'Statistik', icon: Check },
              { id: 'pengaturan' as ModalTab, label: '12 Efek & Audio', icon: Sparkles },
              { id: 'tentang' as ModalTab, label: 'Kredit & GIS', icon: Info },
            ].map((t) => {
              const Icon = t.icon;
              const active = openTab === t.id;
              return (
                <button
                  key={t.id}
                  onClick={() => onChangeTab(t.id)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {t.label}
                </button>
              );
            })}
          </div>
          <button
            onClick={isPlayingOverlay ? onCloseOverlay : () => onChangeTab('home')}
            className="p-1.5 rounded-lg hover:bg-white/10 text-slate-300 cursor-pointer shrink-0"
            aria-label="Tutup panel"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {openTab === 'level' && (
            <>
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-display text-2xl font-bold text-white">Level Peta Daerah &amp; Musik</h2>
                  <p className="text-xs text-slate-400">
                    Kumpulkan uang narik untuk membuka Kota Tangerang &amp; Provinsi Banten plus musik download!
                  </p>
                </div>
                <span className="font-mono-num text-sm font-semibold text-emerald-400 shrink-0">
                  Rp{save.balance.toLocaleString('id-ID')}
                </span>
              </div>

              <div className="space-y-3">
                {REGION_LEVELS.map((lvl) => {
                  const unlocked = save.unlockedLevels.includes(lvl.id);
                  const active = save.activeLevelId === lvl.id;
                  const canAfford = save.balance >= lvl.unlockPrice;
                  return (
                    <div
                      key={lvl.id}
                      className={`p-3.5 rounded-xl border ${
                        active ? 'bg-slate-900 border-amber-400' : 'bg-slate-900/70 border-white/10'
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2 mb-1.5">
                        <div>
                          <div className="flex items-center gap-2">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: lvl.accentColor }}
                            />
                            <h3 className="font-display font-bold text-lg text-white leading-tight">
                              {lvl.name}
                            </h3>
                          </div>
                          <div className="text-[11px] text-amber-300 font-semibold mt-0.5">
                            {lvl.subtitle} · Tarif {lvl.fareMultiplier.toFixed(2)}x
                          </div>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            active
                              ? 'bg-emerald-500 text-slate-950'
                              : unlocked
                              ? 'bg-sky-500/25 text-sky-300'
                              : 'bg-white/10 text-slate-300'
                          }`}
                        >
                          {active ? 'AKTIF' : unlocked ? 'TERBUKA' : `Rp${lvl.unlockPrice.toLocaleString('id-ID')}`}
                        </span>
                      </div>

                      <p className="text-xs text-slate-300 leading-relaxed mb-2">{lvl.description}</p>
                      <div className="flex flex-wrap gap-1 mb-3">
                        {lvl.realTrayekSummary.map((t) => (
                          <span
                            key={t}
                            className="px-2 py-0.5 rounded bg-white/8 text-[10px] text-slate-200"
                          >
                            {t}
                          </span>
                        ))}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          onClick={() => {
                            onBuyOrSelectLevel(lvl.id);
                            if (unlocked && isPlayingOverlay) onCloseOverlay();
                          }}
                          disabled={!unlocked && !canAfford}
                          className={`flex-1 min-w-[140px] py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                            active
                              ? 'bg-emerald-500 text-slate-950'
                              : unlocked
                              ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                              : 'bg-sky-500 hover:bg-sky-400 text-slate-950'
                          }`}
                        >
                          {active ? (
                            <>
                              <Check className="w-3.5 h-3.5" /> Peta Sedang Dipakai
                            </>
                          ) : unlocked ? (
                            'Pakai Peta Ini'
                          ) : (
                            <>
                              <Lock className="w-3.5 h-3.5" /> Beli · Rp{lvl.unlockPrice.toLocaleString('id-ID')}
                            </>
                          )}
                        </button>

                        <button
                          onClick={() => void handleDownloadTrack(lvl.id, lvl.downloadTrackName)}
                          disabled={!unlocked || downloadingId === lvl.id}
                          className="py-2 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/14 text-xs font-semibold text-sky-300 flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                          title={unlocked ? `Unduh ${lvl.downloadTrackName}` : 'Buka level dulu untuk download musik'}
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>{downloadingId === lvl.id ? 'Membuat WAV...' : 'Unduh Musik (.WAV)'}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {openTab === 'garasi' && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-2xl font-bold text-white">Garasi &amp; Inspeksi 360°</h2>
                <div className="flex items-center gap-3">
                  <span className="text-xs font-mono-num text-slate-300">
                    Kondisi <strong className={save.vehicleHealth < 60 ? 'text-rose-400' : 'text-emerald-400'}>{save.vehicleHealth}%</strong>
                  </span>
                  <span className="font-mono-num text-sm font-semibold text-emerald-400">
                    Rp{save.balance.toLocaleString('id-ID')}
                  </span>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    setDragStartX(e.clientX);
                  }}
                  onPointerMove={(e) => {
                    if (dragStartX === null) return;
                    onRotateGarage(e.clientX - dragStartX);
                    setDragStartX(e.clientX);
                  }}
                  onPointerUp={() => setDragStartX(null)}
                  onPointerCancel={() => setDragStartX(null)}
                  className="flex-1 min-w-[180px] py-2 px-3 rounded-lg bg-slate-900 border border-sky-400/35 text-[11px] font-semibold text-sky-300 text-center touch-none select-none cursor-ew-resize"
                >
                  ⇄ Seret kiri / kanan di sini untuk putar angkot 3D 360°
                </div>
                <button
                  onClick={onRepairVehicle}
                  disabled={save.vehicleHealth >= 100 || save.balance < 15000}
                  className="py-2 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  Servis · Rp15.000
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {ANGKOT_VARIANTS.map((v) => {
                  const owned = save.ownedVariants.includes(v.id);
                  const selected = save.selectedVariant === v.id;
                  const canAfford = save.balance >= v.price;
                  return (
                    <div
                      key={v.id}
                      className={`p-3.5 rounded-xl border transition-colors ${
                        selected
                          ? 'bg-slate-900 border-amber-400'
                          : 'bg-slate-900/70 border-white/10'
                      }`}
                    >
                      <div className="flex items-center gap-3 mb-2">
                        <div className="w-11 h-11 rounded-lg overflow-hidden border border-white/15 shrink-0 flex flex-col">
                          <div className="flex-1" style={{ background: v.topColor }} />
                          <div className="h-1.5" style={{ background: v.stripeColor }} />
                          <div className="flex-1" style={{ background: v.bottomColor }} />
                        </div>
                        <div className="min-w-0">
                          <div className="font-bold text-sm text-white truncate">{v.name}</div>
                          <div className="text-[11px] font-mono-num text-amber-300">
                            {v.plate} · {v.capacity} kursi · {v.maxSpeedKmh} km/j
                          </div>
                        </div>
                      </div>
                      <p className="text-xs text-slate-300 mb-3 leading-relaxed">{v.description}</p>
                      <button
                        onClick={() => onSelectOrBuyVariant(v.id)}
                        disabled={!owned && !canAfford}
                        className={`w-full py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                          selected
                            ? 'bg-emerald-500 text-slate-950'
                            : owned
                            ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                            : 'bg-sky-500 hover:bg-sky-400 text-slate-950'
                        }`}
                      >
                        {selected ? (
                          <>
                            <Check className="w-3.5 h-3.5" /> Sedang Dipakai
                          </>
                        ) : owned ? (
                          'Pakai Angkot Ini'
                        ) : (
                          `Beli · Rp${v.price.toLocaleString('id-ID')}`
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
              <p className="text-[11px] text-slate-400">
                Catatan: harga, plat nomor, dan warna merupakan data simulasi game (bukan tarif atau trayek resmi).
              </p>
            </>
          )}

          {openTab === 'lokasi' && (
            <>
              <div>
                <h2 className="font-display text-2xl font-bold text-white mb-2">Pilih Trayek Utama</h2>
                <div className="space-y-2">
                  {ROUTES.map((rt) => {
                    const active = save.selectedRouteId === rt.id;
                    return (
                      <button
                        key={rt.id}
                        onClick={() => {
                          onSelectRoute(rt.id);
                          if (isPlayingOverlay) onCloseOverlay();
                          else onStartPlay();
                        }}
                        className={`w-full text-left p-3 rounded-xl border cursor-pointer ${
                          active ? 'bg-slate-900 border-amber-400' : 'bg-slate-900/65 border-white/10 hover:border-white/25'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-sm text-white">{rt.name}</span>
                          <span className="font-mono-num text-xs text-emerald-400 shrink-0">
                            ~Rp{rt.estimatedFare.toLocaleString('id-ID')}
                          </span>
                        </div>
                        <p className="text-xs text-slate-300 mt-0.5">{rt.description}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <h3 className="font-display text-xl font-bold text-white mb-2 flex items-center gap-2">
                  <GraduationCap className="w-5 h-5 text-sky-400" />
                  Sekolah Asli Kec. Teluknaga / Banten
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {REAL_BANTEN_SCHOOLS.map((sch) => (
                    <button
                      key={sch.id}
                      onClick={() => {
                        onTeleportSchool(sch.id);
                        if (isPlayingOverlay) onCloseOverlay();
                        else onStartPlay();
                      }}
                      className="text-left p-2.5 rounded-lg bg-slate-900/80 hover:bg-slate-800 border border-sky-400/25 cursor-pointer"
                    >
                      <div className="text-xs font-bold text-sky-300 truncate">{sch.name}</div>
                      <div className="text-[10.5px] text-slate-300 truncate mt-0.5">{sch.address}</div>
                      {sch.npsn && (
                        <div className="text-[9.5px] text-slate-400 font-mono-num">NPSN: {sch.npsn}</div>
                      )}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <h3 className="font-display text-xl font-bold text-white mb-2">
                  Daftar Wilayah &amp; Desa (Pindah Cepat)
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {VILLAGES.map((v, idx) => (
                    <button
                      key={v.id}
                      onClick={() => {
                        onTeleportVillage(v.id);
                        if (isPlayingOverlay) onCloseOverlay();
                        else onStartPlay();
                      }}
                      className="text-left p-2.5 rounded-lg bg-slate-900/75 hover:bg-slate-800 border border-white/10 cursor-pointer"
                    >
                      <div className="text-xs font-semibold text-white truncate">
                        {idx + 1}. {getDisplayVillageName(v.id, v.name, save.activeLevelId)}
                      </div>
                      <div className="text-[10px] text-slate-400 font-mono-num">
                        {v.coastal ? 'Pesisir' : 'Daratan'} · {v.lat.toFixed(3)}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {openTab === 'pengaturan' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pb-3 border-b border-white/10">
                <div>
                  <label className="text-xs font-semibold text-slate-300 block mb-1.5">
                    Kualitas Grafik
                  </label>
                  <div className="grid grid-cols-4 gap-1">
                    {(['rendah', 'sedang', 'tinggi', 'ultra'] as GraphicsQuality[]).map((q) => (
                      <button
                        key={q}
                        onClick={() => onUpdateSettings({ ...save.settings, quality: q })}
                        className={`py-1.5 rounded-lg text-[11px] font-semibold capitalize cursor-pointer ${
                          save.settings.quality === q
                            ? 'bg-amber-500 text-slate-950'
                            : 'bg-slate-900 border border-white/10 text-slate-300'
                        }`}
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-300 block mb-1.5">
                    Kontrol Kemudi (Android &amp; PC)
                  </label>
                  <div className="grid grid-cols-2 gap-1">
                    {([
                      { id: 'tombol', label: 'Tombol Kiri/Kanan' },
                      { id: 'setir', label: 'Setir Putar' },
                    ] as const).map((c) => (
                      <button
                        key={c.id}
                        onClick={() => onUpdateSettings({ ...save.settings, controlScheme: c.id })}
                        className={`py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer ${
                          save.settings.controlScheme === c.id
                            ? 'bg-sky-500 text-slate-950'
                            : 'bg-slate-900 border border-white/10 text-slate-300'
                        }`}
                      >
                        {c.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-300 flex justify-between mb-1">
                    <span>Volume Efek &amp; Mesin</span>
                    <span className="font-mono-num">{Math.round(save.settings.volume * 100)}%</span>
                  </label>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={save.settings.volume}
                    onChange={(e) =>
                      onUpdateSettings({ ...save.settings, volume: Number(e.target.value), muted: false })
                    }
                    className="angkot-slider w-full"
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-300 flex justify-between mb-1">
                    <span>Volume Radio &amp; Musik</span>
                    <span className="font-mono-num">{Math.round((save.settings.radioVolume ?? 0.55) * 100)}%</span>
                  </label>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={save.settings.radioVolume ?? 0.55}
                    onChange={(e) =>
                      onUpdateSettings({ ...save.settings, radioVolume: Number(e.target.value) })
                    }
                    className="angkot-slider w-full"
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-300 flex justify-between mb-1">
                    <span>Kepadatan Lalu Lintas</span>
                    <span className="font-mono-num">{Math.round(save.settings.trafficDensity * 100)}%</span>
                  </label>
                  <input
                    type="range"
                    min={0.2}
                    max={1}
                    step={0.1}
                    value={save.settings.trafficDensity}
                    onChange={(e) =>
                      onUpdateSettings({ ...save.settings, trafficDensity: Number(e.target.value) })
                    }
                    className="angkot-slider w-full"
                  />
                </div>
              </div>

              <div>
                <h3 className="font-display text-xl font-bold text-white mb-2">
                  12 Efek Grafik &amp; Animasi
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {EFFECT_LABELS.map((ef) => {
                    const enabled = save.settings.effects[ef.key];
                    return (
                      <button
                        key={ef.key}
                        onClick={() =>
                          onUpdateSettings({
                            ...save.settings,
                            effects: { ...save.settings.effects, [ef.key]: !enabled },
                          })
                        }
                        className={`text-left p-2.5 rounded-xl border cursor-pointer flex items-start justify-between gap-2 ${
                          enabled
                            ? 'bg-slate-900 border-amber-400/50'
                            : 'bg-slate-900/40 border-white/10 opacity-65'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white">
                            {ef.num}. {ef.name}
                          </div>
                          <div className="text-[11px] text-slate-300 leading-snug mt-0.5">{ef.desc}</div>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                            enabled ? 'bg-emerald-500 text-slate-950' : 'bg-white/10 text-slate-300'
                          }`}
                        >
                          {enabled ? 'ON' : 'OFF'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {openTab === 'statistik' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-2xl font-bold text-white">Statistik Sopir &amp; Ekonomi</h2>
                <span className="text-xs font-bold text-amber-400">
                  Rating ★ {save.serviceRating.toFixed(1)} / 5.0
                </span>
              </div>

              {/* Daily Target Progress */}
              <div className="p-3 rounded-xl bg-slate-900 border border-white/10">
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-300 font-semibold">Target Pendapatan Harian</span>
                  <span className="font-mono-num text-emerald-400">
                    Rp{save.dailyRevenue.toLocaleString('id-ID')} / Rp{save.dailyTarget.toLocaleString('id-ID')}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-emerald-500"
                    style={{ width: `${Math.min(100, (save.dailyRevenue / Math.max(1, save.dailyTarget)) * 100)}%` }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                {[
                  { label: 'Total Penumpang', val: `${save.totalPassengers} orang`, col: 'text-sky-300' },
                  { label: 'Total Jarak', val: `${save.totalDistanceKm.toFixed(2)} km`, col: 'text-white' },
                  { label: 'Trip Selesai', val: `${save.completedTrips} halte`, col: 'text-emerald-300' },
                  { label: 'Biaya BBM', val: `Rp${save.totalFuelSpent.toLocaleString('id-ID')}`, col: 'text-amber-300' },
                  { label: 'Biaya Servis', val: `Rp${save.maintenanceCostTotal.toLocaleString('id-ID')}`, col: 'text-rose-300' },
                  { label: 'Kondisi Angkot', val: `${save.vehicleHealth}%`, col: save.vehicleHealth < 60 ? 'text-rose-400' : 'text-emerald-400' },
                ].map((c) => (
                  <div key={c.label} className="p-2.5 rounded-lg bg-slate-900/80 border border-white/10">
                    <div className="text-[10.5px] text-slate-400">{c.label}</div>
                    <div className={`font-mono-num font-bold text-sm mt-0.5 ${c.col}`}>{c.val}</div>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-slate-900 border border-white/10">
                <div>
                  <div className="text-xs font-bold text-white">Perawatan &amp; Servis Berkala</div>
                  <div className="text-[11px] text-slate-400">Pulihkan kondisi kendaraan ke 100% akibat jalan berlubang.</div>
                </div>
                <button
                  onClick={onRepairVehicle}
                  disabled={save.vehicleHealth >= 100 || save.balance < 15000}
                  className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  Servis · Rp15.000
                </button>
              </div>

              <div>
                <h3 className="font-display text-lg font-bold text-white mb-1.5">Riwayat Perjalanan Terakhir</h3>
                {save.tripHistory.length === 0 ? (
                  <p className="text-xs text-slate-400">Belum ada riwayat trip. Antar penumpang ke halte untuk mulai mencatat.</p>
                ) : (
                  <div className="space-y-1.5">
                    {save.tripHistory.slice(0, 6).map((tr, i) => (
                      <div key={i} className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-slate-900/75 border border-white/8 text-xs">
                        <span className="text-slate-200 truncate">{tr.stopName} · {tr.passengers} org</span>
                        <span className="font-mono-num text-emerald-400 shrink-0">+Rp{tr.fare.toLocaleString('id-ID')}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="pt-2 border-t border-white/10 text-center text-xs text-slate-300">
                <strong className="text-amber-400">CREATED BY ANTONI</strong> · Realistic Indonesian Angkot Simulator
              </div>
            </div>
          )}

          {openTab === 'tentang' && (
            <div className="space-y-3 text-xs sm:text-sm text-slate-200 leading-relaxed">
              <h2 className="font-display text-2xl font-bold text-white">
                ANTONI Angkot Simulator Teluknaga — Ultimate Edition
              </h2>
              <p>
                <strong className="text-amber-400">CREATED BY ANTONI</strong> untuk Chrome Android dan PC.
                Seluruh 13 desa Kecamatan Teluknaga terhubung dalam satu dunia terbuka kontinu berpusat di{' '}
                <span className="font-mono-num text-slate-300">
                  {TELUKNAGA_ORIGIN.lat}, {TELUKNAGA_ORIGIN.lon}
                </span>.
              </p>
              <div className="p-3 rounded-xl bg-slate-900 border border-white/10 space-y-1.5 text-xs">
                <div className="font-bold text-amber-300">Kejujuran Data Geografis &amp; Kontrol PC</div>
                <p className="text-slate-300">
                  Jaringan jalan bawaan merupakan topologi wilayah offline agar dapat langsung dimainkan tanpa internet dan tanpa error CORS.
                  Posisi tepat bangunan dan rute resmi belum tersurvei lapangan; gunakan tombol di bawah untuk menguji penarikan ruas jalan asli via OpenStreetMap Overpass API.
                </p>
                <p className="text-slate-400">
                  Kontrol PC: <strong>WASD/Panah</strong> kemudi · <strong>Spasi</strong> rem · <strong>B</strong> rem tangan · <strong>[ / ]</strong> gigi manual · <strong>F</strong> keluar/masuk angkot · <strong>R</strong> mundur · <strong>H</strong> klakson · <strong>P</strong> pintu · <strong>L</strong> lampu · <strong>Q/E</strong> sein · <strong>C</strong> ganti kamera · <strong>T</strong> tes petir 2x.
                </p>
              </div>
              <button
                onClick={handleSyncOsm}
                disabled={osmLoading}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-4 h-4 ${osmLoading ? 'animate-spin' : ''}`} />
                {osmLoading ? 'Memuat Data OSM...' : 'Sinkronkan Sampel Jalan OpenStreetMap'}
              </button>
              {osmStatus && (
                <p className="text-xs text-sky-300">{osmStatus}</p>
              )}
            </div>
          )}
        </div>

        {/* Footer CTA */}
        <div className="px-4 sm:px-5 py-3 border-t border-white/10 flex items-center justify-end gap-2 bg-slate-950">
          <button
            onClick={isPlayingOverlay ? onCloseOverlay : onStartPlay}
            className="flex items-center gap-2 px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-lg cursor-pointer"
          >
            <Play className="w-4 h-4 fill-slate-950" />
            {isPlayingOverlay ? 'Kembali ke Jalan' : 'Mulai Mengemudi'}
          </button>
        </div>
      </div>
    </div>
  );
}
