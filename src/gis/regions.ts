import type { LevelId } from '../types/game';

export interface RegionLevelSpec {
  id: LevelId;
  levelNumber: number;
  name: string;
  subtitle: string;
  unlockPrice: number;
  fareMultiplier: number;
  description: string;
  realTrayekSummary: string[];
  accentColor: string;
  terrainTint: number;
  skyTop: number;
  skyHorizon: number;
  fogDensity: number;
  downloadTrackName: string;
  /** Override display names for the shared continuous road network nodes when switching regional maps */
  zoneAliases: Record<string, string>;
  /** Override display names for stops when switching regional maps */
  stopAliases: Record<string, string>;
  /** Key landmarks/stops shown in level overview & minimap */
  landmarkHighlights: string[];
}

export interface RealSchoolSpec {
  id: string;
  name: string;
  npsn?: string;
  villageId: string;
  address: string;
  x: number;
  z: number;
  rotationY: number;
}

/**
 * Verified real schools in Kecamatan Teluknaga, Kab. Tangerang, Banten
 * (sourced from Kemendikdasmen & Banten school directories).
 */
export const REAL_BANTEN_SCHOOLS: RealSchoolSpec[] = [
  {
    id: 'sch_sdn_tegalangus',
    name: 'SD NEGERI TEGALANGUS',
    npsn: '20603428',
    villageId: 'tegal-angus',
    address: 'Tegal Angus, Kec. Teluknaga',
    x: 248,
    z: 274,
    rotationY: Math.PI / 2,
  },
  {
    id: 'sch_mis_hidayaturrohman',
    name: 'MIS HIDAYATURROHMAN',
    npsn: '60721326',
    villageId: 'tegal-angus',
    address: 'Jl. Raya Tanjung Pasir No.32, Tegal Angus',
    x: 288,
    z: 274,
    rotationY: -Math.PI / 2,
  },
  {
    id: 'sch_alhikma_pangkalan',
    name: 'YPI AL HIKMA PANGKALAN',
    villageId: 'pangkalan',
    address: 'Kp. Pangkalan RT.04/02, Teluknaga (RA/MI/SMP/SMK)',
    x: -286,
    z: 148,
    rotationY: 0,
  },
  {
    id: 'sch_sman1_teluknaga',
    name: 'SMA NEGERI 1 TELUKNAGA',
    villageId: 'teluknaga',
    address: 'Jl. Raya Teluknaga, Kab. Tangerang',
    x: 64,
    z: -28,
    rotationY: 0,
  },
  {
    id: 'sch_sdn_bojongrenged',
    name: 'SDN BOJONG RENGED',
    villageId: 'bojong-renged',
    address: 'Desa Bojong Renged, Teluknaga',
    x: -140,
    z: 266,
    rotationY: 0,
  },
];

/**
 * 3 Unlockable Regional Map Levels matching real Tangerang & Banten transit corridors!
 */
export const REGION_LEVELS: RegionLevelSpec[] = [
  {
    id: 'teluknaga',
    levelNumber: 1,
    name: 'Level 1 · Kec. Teluknaga',
    subtitle: 'Pesisir Utara Tangerang (13 Desa)',
    unlockPrice: 0,
    fareMultiplier: 1.0,
    description:
      'Rute awal melintasi 13 desa asli Kecamatan Teluknaga: ruko Jl. Raya Tanjung Pasir, Pasar Kampung Melayu, tambak Muara & Lemo, sekolah lokal (SDN Tegalangus, MIS Hidayaturrohman, YPI Al Hikma Pangkalan), hingga mandi di Pantai Tanjung Pasir.',
    realTrayekSummary: [
      'Teluknaga – Tanjung Pasir (Biru Putih)',
      'Pasar Kampung Melayu – Bojong Renged',
      'Tegal Angus – Pangkalan – Muara',
    ],
    accentColor: '#38bdf8',
    terrainTint: 0x7c9463,
    skyTop: 0x1e6ec7,
    skyHorizon: 0x9ed4fa,
    fogDensity: 0.0014,
    downloadTrackName: 'Teluknaga_Koplo_Lvl1.wav',
    zoneAliases: {},
    stopAliases: {},
    landmarkHighlights: [
      'Terminal Teluknaga',
      'Pantai & Dermaga Tanjung Pasir',
      'SDN Tegalangus & MIS Hidayaturrohman',
      'YPI Al Hikma Pangkalan',
      'SPBU Teluknaga',
    ],
  },
  {
    id: 'tangerang',
    levelNumber: 2,
    name: 'Level 2 · Kota Tangerang',
    subtitle: 'Poris Plawad · Cikokol · Pasar Anyar',
    unlockPrice: 250000,
    fareMultiplier: 1.85,
    description:
      'Peta Kota Tangerang dengan tarif lebih tinggi (1.85x)! Melayani koridor nyata Poris Plawad, Pasar Anyar, Cikokol, Modernland, Cipondoh, Sitanala/Sewan, Jatake, dan Kebon Besar.',
    realTrayekSummary: [
      'R.01 (Biru Muda–Merah): Poris Plawad – Jatake',
      'R.03 (Biru Muda–Kuning): Kotabumi – Cikokol',
      'R.03A (Biru–Biru Tua): Poris – Serpong',
      'R.05 (Biru–Hijau): Poris – Kebon Besar',
    ],
    accentColor: '#f59e0b',
    terrainTint: 0x7d8f6e,
    skyTop: 0x2164b5,
    skyHorizon: 0xa4d1f2,
    fogDensity: 0.0016,
    downloadTrackName: 'Tangerang_Pop_Lvl2.wav',
    zoneAliases: {
      teluknaga: 'Pasar Anyar',
      'kampung-melayu-timur': 'Cikokol',
      'kampung-melayu-barat': 'Sitanala / Sewan',
      'tanjung-pasir': 'Kebon Besar',
      'tanjung-burung': 'Kotabumi',
      'bojong-renged': 'Cipondoh',
      'babakan-asem': 'Modernland',
      'kebon-cau': 'Poris Plawad',
      'tegal-angus': 'Pinang',
      pangkalan: 'Jatake',
      'kampung-besar': 'Batuceper',
      lemo: 'Bandara Perimeter',
      muara: 'Jurumudi',
      dadap: 'Benda / Bandara',
      salembaran: 'Neglasari',
      rampak: 'Karawaci',
      'kp-kelor': 'Periuk / Jatiuwung',
      sepatan: 'Larangan / Ciledug',
    },
    stopAliases: {
      st_terminal: 'Terminal Pasar Anyar',
      st_pasar: 'Pasar Anyar Tangerang',
      st_spbu: 'SPBU Cikokol',
      st_spbu_utara: 'SPBU Kebon Besar',
      st_spbu_barat: 'SPBU Jatake',
      st_spbu_selatan: 'SPBU Cipondoh',
      st_spbu_timur: 'SPBU Perimeter',
      st_spbu_tenggara: 'SPBU Pinang',
      st_spbu_muara: 'SPBU Jurumudi',
      st_spbu_sepatan: 'SPBU Ciledug',
      st_spbu_dadap: 'SPBU Benda',
      st_spbu_pakuhaji: 'SPBU Periuk',
      st_sma: 'SMAN 1 Tangerang',
      st_puskesmas: 'RS Sitanala / Sewan',
      st_tanjung_pasir: 'Halte Kebon Besar',
      st_muara: 'Halte Jurumudi',
      st_tanjung_burung: 'Halte Kotabumi',
      st_pangkalan: 'Halte Jatake',
      st_bojong: 'Danau Cipondoh',
      st_babakan: 'Bundaran Modernland',
      st_kebon_cau: 'Term. Poris Plawad',
      st_tegal_angus: 'Halte Pinang',
      st_kampung_besar: 'Halte Batuceper',
      st_lemo: 'Perimeter Bandara',
      st_dadap: 'Pasar Benda',
      st_salembaran: 'Halte Neglasari',
      st_sepatan: 'Pasar Ciledug',
      st_pakuhaji: 'Halte Periuk',
    },
    landmarkHighlights: [
      'Terminal Poris Plawad',
      'Pasar Anyar Kota Tangerang',
      'Bundaran Cikokol / Modernland',
      'Danau Cipondoh',
      'Sewan / Sitanala',
    ],
  },
  {
    id: 'banten',
    levelNumber: 3,
    name: 'Level 3 · Provinsi Banten',
    subtitle: 'Serang · Cilegon · Banten Lama · Anyer',
    unlockPrice: 650000,
    fareMultiplier: 2.75,
    description:
      'Peta Provinsi Banten lintas kota (tarif 2.75x)! Jelajahi Terminal Pakupatan Serang, Pasar Rau & Royal, Masjid Agung Banten Lama, Cilegon, Mancak, hingga Pantai Wisata Anyer!',
    realTrayekSummary: [
      'Trayek 08 Serang (Biru–Merah): Sawah Luhur – Pasar Rau – Royal',
      'A01 Cilegon–Anyer (Perak/Silver): Kota Cilegon – Pantai Anyer',
      'A02 Cilegon – Mancak – Anyer',
    ],
    accentColor: '#10b981',
    terrainTint: 0x769462,
    skyTop: 0x1664a8,
    skyHorizon: 0x9fd4f5,
    fogDensity: 0.0014,
    downloadTrackName: 'Banten_Coastal_Lvl3.wav',
    zoneAliases: {
      teluknaga: 'Alun-Alun Serang',
      'kampung-melayu-timur': 'Pasar Rau & Royal',
      'kampung-melayu-barat': 'Kasemen',
      'tanjung-pasir': 'Pantai Anyer',
      'tanjung-burung': 'Banten Lama',
      'bojong-renged': 'Kota Cilegon',
      'babakan-asem': 'Ciwandan',
      'kebon-cau': 'Term. Pakupatan',
      'tegal-angus': 'Pandeglang',
      pangkalan: 'Mancak',
      'kampung-besar': 'Cipocok Jaya',
      lemo: 'Kragilan',
      muara: 'Sawah Luhur',
      dadap: 'Cikande',
      salembaran: 'Ciruas',
      rampak: 'Merak',
      'kp-kelor': 'Bojonegara',
      sepatan: 'Rangkasbitung',
    },
    stopAliases: {
      st_terminal: 'Alun-Alun Serang',
      st_pasar: 'Pasar Rau & Royal',
      st_spbu: 'SPBU Pakupatan',
      st_spbu_utara: 'SPBU Anyer',
      st_spbu_barat: 'SPBU Mancak',
      st_spbu_selatan: 'SPBU Cilegon',
      st_spbu_timur: 'SPBU Kragilan',
      st_spbu_tenggara: 'SPBU Pandeglang',
      st_spbu_muara: 'SPBU Sawah Luhur',
      st_spbu_sepatan: 'SPBU Rangkasbitung',
      st_spbu_dadap: 'SPBU Cikande',
      st_spbu_pakuhaji: 'SPBU Bojonegara',
      st_sma: 'SMAN 1 Kota Serang',
      st_puskesmas: 'Halte Kasemen',
      st_tanjung_pasir: 'Pantai Anyer',
      st_muara: 'Halte Sawah Luhur',
      st_tanjung_burung: 'Banten Lama',
      st_pangkalan: 'Halte Mancak',
      st_bojong: 'Kota Cilegon',
      st_babakan: 'Halte Ciwandan',
      st_kebon_cau: 'Term. Pakupatan',
      st_tegal_angus: 'Halte Pandeglang',
      st_kampung_besar: 'Cipocok Jaya',
      st_lemo: 'Halte Kragilan',
      st_dadap: 'Pasar Cikande',
      st_salembaran: 'Halte Ciruas',
      st_sepatan: 'Pasar Rangkasbitung',
      st_pakuhaji: 'Halte Bojonegara',
    },
    landmarkHighlights: [
      'Terminal Pakupatan Serang',
      'Pasar Rau & Royal',
      'Masjid Agung Banten Lama',
      'Kota Cilegon',
      'Pantai Anyer & Cikoneng',
    ],
  },
];

export function getRegionSpec(levelId: LevelId): RegionLevelSpec {
  return REGION_LEVELS.find((r) => r.id === levelId) ?? REGION_LEVELS[0];
}

export function getDisplayVillageName(rawVillageId: string, rawName: string, levelId: LevelId): string {
  const spec = getRegionSpec(levelId);
  return spec.zoneAliases[rawVillageId] ?? rawName;
}

export function getDisplayStopName(stopId: string, rawName: string, levelId: LevelId): string {
  const spec = getRegionSpec(levelId);
  return spec.stopAliases[stopId] ?? rawName;
}
