import type {
  AngkotVariantSpec,
  LandmarkDef,
  RoadNode,
  RoadSegment,
  RouteDef,
  StopDef,
  VillageDef,
} from '../types/game';
import { localToWgs84 } from './CoordinateSystem';

/**
 * 5 playable Indonesian angkot variants inspired by the uploaded visual references.
 * Prices, plates, and route labels are fictional gameplay values (not official Dishub liveries).
 */
export const ANGKOT_VARIANTS: AngkotVariantSpec[] = [
  {
    id: 'biru',
    name: 'Angkot Biru Teluknaga',
    routeLabel: 'TELUKNAGA',
    plate: 'B 1234 TN',
    topColor: '#e8f1fb',
    bottomColor: '#1d6ce0',
    stripeColor: '#0e3c8a',
    price: 0,
    capacity: 10,
    maxSpeedKmh: 76,
    acceleration: 10.5,
    handling: 1.0,
    fuelCapacity: 100,
    description: 'Andalan rute tengah Teluknaga – Kampung Melayu dengan tarikan halus.',
  },
  {
    id: 'hijau',
    name: 'Angkot Hijau Kuning',
    routeLabel: 'TJ. PASIR',
    plate: 'B 5678 TN',
    topColor: '#16a34a',
    bottomColor: '#eab308',
    stripeColor: '#f8fafc',
    price: 75000,
    capacity: 10,
    maxSpeedKmh: 82,
    acceleration: 11.4,
    handling: 1.06,
    fuelCapacity: 105,
    description: 'Setelan pesisir lincah untuk perjalanan cepat ke Tanjung Pasir.',
  },
  {
    id: 'merah',
    name: 'Angkot Putih Merah',
    routeLabel: 'BOJONG RENGED',
    plate: 'B 9012 TN',
    topColor: '#f4f6f9',
    bottomColor: '#dc2626',
    stripeColor: '#991b1b',
    price: 120000,
    capacity: 12,
    maxSpeedKmh: 84,
    acceleration: 11.8,
    handling: 1.04,
    fuelCapacity: 110,
    description: 'Kabin lega muat 12 penumpang, cocok untuk rute ramai Pasar Teluknaga.',
  },
  {
    id: 'oranye',
    name: 'Angkot Oranye Pesisir',
    routeLabel: 'MUARA – LEMO',
    plate: 'B 2480 TN',
    topColor: '#fdba74',
    bottomColor: '#ea580c',
    stripeColor: '#9a3412',
    price: 165000,
    capacity: 12,
    maxSpeedKmh: 88,
    acceleration: 12.6,
    handling: 1.12,
    fuelCapacity: 115,
    description: 'Suspensi empuk untuk jalan beton & tambalan jalur Muara – Lemo.',
  },
  {
    id: 'ungu',
    name: 'Angkot Ungu Ekspres',
    routeLabel: '13 DESA EKSPRES',
    plate: 'B 7701 TN',
    topColor: '#e9d5ff',
    bottomColor: '#7c3aed',
    stripeColor: '#4c1d95',
    price: 220000,
    capacity: 14,
    maxSpeedKmh: 94,
    acceleration: 13.8,
    handling: 1.18,
    fuelCapacity: 125,
    description: 'Edisi spesial ANTONI: mesin responsif, kapasitas ekstra 14 penumpang.',
  },
];

function mkVillage(
  id: string,
  name: string,
  x: number,
  z: number,
  radius: number,
  coastal = false
): VillageDef {
  const { lat, lon } = localToWgs84(x, z);
  return {
    id,
    name,
    x,
    z,
    radius,
    lat: Number(lat.toFixed(5)),
    lon: Number(lon.toFixed(5)),
    coastal,
    dataStatus: 'topologi-offline',
  };
}

/**
 * All 13 official villages (desa) of Kecamatan Teluknaga, Kabupaten Tangerang, Banten.
 * Spatial layout mirrors real compass orientation (scaled compactly into a continuous ~1.4km x 1.3km
 * drivable open world for fast mobile performance):
 *   North (-Z): Tanjung Pasir, Muara (coastal fishing villages)
 *   West  (-X): Tanjung Burung, Kampung Melayu Barat, Pangkalan
 *   Center    : Teluknaga, Kampung Melayu Timur
 *   East  (+X): Kampung Besar, Lemo
 *   South (+Z): Bojong Renged, Babakan Asem, Kebon Cau, Tegal Angus
 */
export const VILLAGES: VillageDef[] = [
  mkVillage('teluknaga', 'Teluknaga', 0, 0, 145),
  mkVillage('bojong-renged', 'Bojong Renged', -140, 290, 140),
  mkVillage('kampung-melayu-barat', 'Kampung Melayu Barat', -185, 30, 130),
  mkVillage('kampung-melayu-timur', 'Kampung Melayu Timur', -60, 135, 115),
  mkVillage('kebon-cau', 'Kebon Cau', 145, 170, 125),
  mkVillage('babakan-asem', 'Babakan Asem', 35, 300, 130),
  mkVillage('tanjung-burung', 'Tanjung Burung', -320, -150, 135, true),
  mkVillage('tanjung-pasir', 'Tanjung Pasir', -60, -340, 155, true),
  mkVillage('tegal-angus', 'Tegal Angus', 270, 285, 130),
  mkVillage('pangkalan', 'Pangkalan', -305, 155, 125),
  mkVillage('kampung-besar', 'Kampung Besar', 190, -100, 125),
  mkVillage('lemo', 'Lemo', 310, 45, 125),
  mkVillage('muara', 'Muara', 175, -285, 140, true),
  mkVillage('dadap', 'Dadap / Kosambi', 485, 120, 145),
  mkVillage('salembaran', 'Salembaran Jaya', 455, 340, 140),
  mkVillage('rampak', 'Kampung Melayu Hulu', -145, 455, 145),
  mkVillage('kp-kelor', 'Pakuhaji Barat', -475, -35, 145),
  mkVillage('sepatan', 'Koridor Sepatan', 110, 465, 140),
];

/**
 * Connected road graph nodes forming ONE continuous world across all 13 villages.
 * Bundaran Teluknaga sits at (0, 0) as the iconic central roundabout landmark.
 */
export const ROAD_NODES: RoadNode[] = [
  // Central Teluknaga hub & Bundaran
  { id: 'bundaran', x: 0, z: 0, villageId: 'teluknaga' },
  { id: 'tn_n', x: 0, z: -135, villageId: 'teluknaga' },
  { id: 'tn_s', x: 0, z: 135, villageId: 'kampung-melayu-timur' },
  { id: 'tn_w', x: -155, z: 0, villageId: 'kampung-melayu-barat' },
  { id: 'tn_e', x: 155, z: 0, villageId: 'kampung-besar' },

  // North Coast: Tanjung Pasir & Muara
  { id: 'tp_entry', x: -45, z: -265, villageId: 'tanjung-pasir' },
  { id: 'tp_beach', x: -55, z: -365, villageId: 'tanjung-pasir' },
  { id: 'muara_w', x: 95, z: -295, villageId: 'muara' },
  { id: 'muara_e', x: 245, z: -260, villageId: 'muara' },

  // West: Tanjung Burung & Pangkalan
  { id: 'tb_jct', x: -295, z: -155, villageId: 'tanjung-burung' },
  { id: 'tb_coast', x: -245, z: -325, villageId: 'tanjung-burung' },
  { id: 'pk_jct', x: -305, z: 135, villageId: 'pangkalan' },

  // East: Kampung Besar & Lemo
  { id: 'kb_n', x: 180, z: -120, villageId: 'kampung-besar' },
  { id: 'lemo_n', x: 315, z: -75, villageId: 'lemo' },
  { id: 'lemo_s', x: 315, z: 135, villageId: 'lemo' },

  // South: Bojong Renged, Babakan Asem, Kebon Cau, Tegal Angus
  { id: 'br_w', x: -265, z: 280, villageId: 'bojong-renged' },
  { id: 'br_c', x: -115, z: 285, villageId: 'bojong-renged' },
  { id: 'ba_c', x: 55, z: 285, villageId: 'babakan-asem' },
  { id: 'kc_c', x: 155, z: 145, villageId: 'kebon-cau' },
  { id: 'ta_c', x: 270, z: 285, villageId: 'tegal-angus' },

  // Expanded Outer Loop: West (Pakuhaji), East (Dadap/Kosambi & Salembaran), South (Sepatan & Hulu)
  { id: 'pk_west', x: -465, z: 135, villageId: 'kp-kelor' },
  { id: 'tb_west', x: -465, z: -155, villageId: 'kp-kelor' },
  { id: 'dadap_n', x: 485, z: -75, villageId: 'dadap' },
  { id: 'dadap_s', x: 485, z: 135, villageId: 'dadap' },
  { id: 'sal_e', x: 465, z: 335, villageId: 'salembaran' },
  { id: 'sep_e', x: 245, z: 455, villageId: 'sepatan' },
  { id: 'sep_c', x: 55, z: 455, villageId: 'sepatan' },
  { id: 'br_s', x: -165, z: 455, villageId: 'rampak' },
  { id: 'pk_sw', x: -395, z: 380, villageId: 'rampak' },
];

export const ROAD_SEGMENTS: RoadSegment[] = [
  // Main Central Cross (Jalan Utama Teluknaga)
  { id: 'r_tn_n', name: 'Jl. Raya Tanjung Pasir', from: 'bundaran', to: 'tn_n', width: 14, type: 'utama', hasCurb: true, surface: 'aspal', speedLimit: 50 },
  { id: 'r_tn_s', name: 'Jl. Raya Kampung Melayu', from: 'bundaran', to: 'tn_s', width: 14, type: 'utama', hasCurb: true, surface: 'aspal', speedLimit: 50 },
  { id: 'r_tn_w', name: 'Jl. Raya Teluknaga Barat', from: 'bundaran', to: 'tn_w', width: 14, type: 'utama', hasCurb: true, surface: 'aspal', speedLimit: 50 },
  { id: 'r_tn_e', name: 'Jl. Raya Teluknaga Timur', from: 'bundaran', to: 'tn_e', width: 14, type: 'utama', hasCurb: true, surface: 'aspal', speedLimit: 50 },

  // North corridor to Tanjung Pasir (with Jembatan Kali bridge!)
  { id: 'r_tp_1', name: 'Jembatan Kali Teluknaga', from: 'tn_n', to: 'tp_entry', width: 13, type: 'utama', bridge: true, hasCurb: true, surface: 'beton', speedLimit: 40 },
  { id: 'r_tp_2', name: 'Jl. Pantai Tanjung Pasir', from: 'tp_entry', to: 'tp_beach', width: 12, type: 'pesisir', hasCurb: true, surface: 'aspal', speedLimit: 40 },
  { id: 'r_coast_w', name: 'Jl. Pesisir Tanjung Burung', from: 'tp_beach', to: 'tb_coast', width: 10, type: 'pesisir', surface: 'tambalan', speedLimit: 35 },
  { id: 'r_coast_e', name: 'Jl. Pesisir Muara', from: 'tp_beach', to: 'muara_w', width: 10, type: 'pesisir', surface: 'tambalan', speedLimit: 35 },
  { id: 'r_muara_1', name: 'Jl. Desa Muara', from: 'muara_w', to: 'muara_e', width: 10, type: 'pesisir', surface: 'beton', speedLimit: 35 },

  // West loop: Kampung Melayu Barat - Tanjung Burung - Pangkalan
  { id: 'r_tb_1', name: 'Jl. Tanjung Burung', from: 'tn_w', to: 'tb_jct', width: 11, type: 'penghubung', surface: 'aspal', speedLimit: 45 },
  { id: 'r_tb_2', name: 'Jl. Dermaga Burung', from: 'tb_jct', to: 'tb_coast', width: 10, type: 'pesisir', surface: 'tambalan', speedLimit: 35 },
  { id: 'r_pk_1', name: 'Jl. Pangkalan Utara', from: 'tb_jct', to: 'pk_jct', width: 10, type: 'kampung', surface: 'beton', speedLimit: 40 },
  { id: 'r_pk_2', name: 'Jl. Pangkalan Tengah', from: 'tn_w', to: 'pk_jct', width: 11, type: 'penghubung', surface: 'aspal', speedLimit: 40 },
  { id: 'r_pk_3', name: 'Jl. Pangkalan – Kmp. Melayu', from: 'pk_jct', to: 'tn_s', width: 10, type: 'kampung', surface: 'aspal', speedLimit: 40 },

  // East loop: Kampung Besar - Lemo - Muara
  { id: 'r_kb_1', name: 'Jl. Kampung Besar', from: 'tn_e', to: 'kb_n', width: 11, type: 'penghubung', surface: 'aspal', speedLimit: 45 },
  { id: 'r_kb_2', name: 'Jl. Besar – Muara', from: 'kb_n', to: 'muara_w', width: 10, type: 'kampung', bridge: true, surface: 'beton', speedLimit: 35 },
  { id: 'r_kb_3', name: 'Jl. Besar – Lemo', from: 'kb_n', to: 'lemo_n', width: 10, type: 'kampung', surface: 'tambalan', speedLimit: 40 },
  { id: 'r_lemo_1', name: 'Jl. Lemo – Muara', from: 'lemo_n', to: 'muara_e', width: 10, type: 'pesisir', surface: 'beton', speedLimit: 35 },
  { id: 'r_lemo_2', name: 'Jl. Raya Lemo', from: 'lemo_n', to: 'lemo_s', width: 11, type: 'penghubung', surface: 'aspal', speedLimit: 45 },
  { id: 'r_lemo_3', name: 'Jl. Lemo – Teluknaga', from: 'tn_e', to: 'lemo_s', width: 10, type: 'kampung', surface: 'aspal', speedLimit: 40 },

  // South loop: Bojong Renged - Babakan Asem - Kebon Cau - Tegal Angus
  { id: 'r_kc_1', name: 'Jl. Kebon Cau Utara', from: 'tn_e', to: 'kc_c', width: 11, type: 'penghubung', hasCurb: true, surface: 'aspal', speedLimit: 45 },
  { id: 'r_kc_2', name: 'Jl. Kebon Cau – Melayu', from: 'tn_s', to: 'kc_c', width: 11, type: 'penghubung', surface: 'aspal', speedLimit: 45 },
  { id: 'r_kc_3', name: 'Jl. Kebon Cau – Lemo', from: 'kc_c', to: 'lemo_s', width: 10, type: 'kampung', surface: 'beton', speedLimit: 40 },
  { id: 'r_br_1', name: 'Jl. Pangkalan – Bojong', from: 'pk_jct', to: 'br_w', width: 11, type: 'penghubung', surface: 'aspal', speedLimit: 45 },
  { id: 'r_br_2', name: 'Jl. Raya Bojong Renged', from: 'br_w', to: 'br_c', width: 12, type: 'utama', hasCurb: true, surface: 'aspal', speedLimit: 50 },
  { id: 'r_br_3', name: 'Jl. Melayu – Bojong', from: 'tn_s', to: 'br_c', width: 12, type: 'utama', hasCurb: true, surface: 'aspal', speedLimit: 45 },
  { id: 'r_ba_1', name: 'Jl. Bojong – Babakan Asem', from: 'br_c', to: 'ba_c', width: 12, type: 'utama', hasCurb: true, surface: 'aspal', speedLimit: 50 },
  { id: 'r_ba_2', name: 'Jl. Babakan Asem – Kebon Cau', from: 'ba_c', to: 'kc_c', width: 11, type: 'penghubung', surface: 'aspal', speedLimit: 45 },
  { id: 'r_ta_1', name: 'Jl. Babakan – Tegal Angus', from: 'ba_c', to: 'ta_c', width: 11, type: 'penghubung', surface: 'aspal', speedLimit: 45 },
  { id: 'r_ta_2', name: 'Jl. Tegal Angus – Lemo', from: 'ta_c', to: 'lemo_s', width: 10, type: 'kampung', surface: 'tambalan', speedLimit: 40 },

  // Expanded Outer Ring Roads (Dadap, Salembaran, Sepatan, Pakuhaji Barat)
  { id: 'r_out_w1', name: 'Jl. Raya Pakuhaji Barat', from: 'tb_west', to: 'pk_west', width: 12, type: 'utama', hasCurb: true, surface: 'aspal', speedLimit: 55 },
  { id: 'r_out_w2', name: 'Jl. Tj. Burung – Pakuhaji', from: 'tb_jct', to: 'tb_west', width: 11, type: 'penghubung', surface: 'aspal', speedLimit: 45 },
  { id: 'r_out_w3', name: 'Jl. Pangkalan – Pakuhaji', from: 'pk_jct', to: 'pk_west', width: 11, type: 'penghubung', surface: 'aspal', speedLimit: 45 },
  { id: 'r_out_w4', name: 'Jl. Lingkar Barat Daya', from: 'pk_west', to: 'pk_sw', width: 11, type: 'penghubung', surface: 'beton', speedLimit: 50 },
  { id: 'r_out_s1', name: 'Jl. Lingkar Selatan Barat', from: 'pk_sw', to: 'br_s', width: 12, type: 'utama', hasCurb: true, surface: 'aspal', speedLimit: 55 },
  { id: 'r_out_s2', name: 'Jl. Bojong – Hulu', from: 'br_c', to: 'br_s', width: 11, type: 'penghubung', surface: 'aspal', speedLimit: 45 },
  { id: 'r_out_s3', name: 'Jl. Raya Sepatan', from: 'br_s', to: 'sep_c', width: 13, type: 'utama', hasCurb: true, surface: 'aspal', speedLimit: 55 },
  { id: 'r_out_s4', name: 'Jl. Babakan – Sepatan', from: 'ba_c', to: 'sep_c', width: 11, type: 'penghubung', surface: 'aspal', speedLimit: 45 },
  { id: 'r_out_s5', name: 'Jl. Sepatan Timur', from: 'sep_c', to: 'sep_e', width: 13, type: 'utama', hasCurb: true, surface: 'aspal', speedLimit: 55 },
  { id: 'r_out_s6', name: 'Jl. Tegal Angus – Sepatan', from: 'ta_c', to: 'sep_e', width: 11, type: 'penghubung', surface: 'aspal', speedLimit: 45 },
  { id: 'r_out_s7', name: 'Jl. Raya Salembaran', from: 'sep_e', to: 'sal_e', width: 12, type: 'utama', hasCurb: true, surface: 'aspal', speedLimit: 50 },
  { id: 'r_out_e1', name: 'Jl. Tegal Angus – Salembaran', from: 'ta_c', to: 'sal_e', width: 11, type: 'penghubung', surface: 'beton', speedLimit: 45 },
  { id: 'r_out_e2', name: 'Jl. Kosambi – Salembaran', from: 'dadap_s', to: 'sal_e', width: 12, type: 'utama', hasCurb: true, surface: 'aspal', speedLimit: 55 },
  { id: 'r_out_e3', name: 'Jl. Lemo – Dadap', from: 'lemo_s', to: 'dadap_s', width: 12, type: 'utama', hasCurb: true, surface: 'aspal', speedLimit: 50 },
  { id: 'r_out_e4', name: 'Jl. Raya Dadap – Kosambi', from: 'dadap_n', to: 'dadap_s', width: 13, type: 'utama', hasCurb: true, surface: 'aspal', speedLimit: 55 },
  { id: 'r_out_e5', name: 'Jl. Lemo Utara – Dadap', from: 'lemo_n', to: 'dadap_n', width: 11, type: 'penghubung', surface: 'aspal', speedLimit: 45 },
];

/**
 * Landmarks inspired by the uploaded visual reference sheets.
 * Positioned along verified topological corridors without claiming exact survey likeness.
 */
export const LANDMARKS: LandmarkDef[] = [
  { id: 'lm_bundaran', name: 'Bundaran Teluknaga', type: 'bundaran', villageId: 'teluknaga', x: 0, z: 0, rotationY: 0, verifiedNote: 'Ikon referensi visual' },
  { id: 'lm_terminal', name: 'Terminal Angkot Teluknaga', type: 'terminal', villageId: 'teluknaga', x: 28, z: -48, rotationY: -Math.PI / 2, verifiedNote: 'Model representasi game' },
  { id: 'lm_masjid', name: 'Masjid Agung Teluknaga', type: 'masjid', villageId: 'teluknaga', x: -34, z: -56, rotationY: Math.PI / 2, verifiedNote: 'Model representasi game' },
  { id: 'lm_kecamatan', name: 'Kantor Kecamatan Teluknaga', type: 'kecamatan', villageId: 'teluknaga', x: -64, z: -26, rotationY: 0, verifiedNote: 'Model representasi game' },
  { id: 'lm_pasar', name: 'Pasar Teluknaga', type: 'pasar', villageId: 'kampung-melayu-timur', x: 28, z: 68, rotationY: -Math.PI / 2, verifiedNote: 'Model representasi game' },
  { id: 'lm_sma', name: 'SMA Negeri 1 Teluknaga', type: 'sekolah', villageId: 'teluknaga', x: 64, z: -28, rotationY: 0, verifiedNote: 'Model representasi game' },
  { id: 'lm_puskesmas', name: 'Puskesmas Teluknaga', type: 'puskesmas', villageId: 'kampung-melayu-barat', x: -82, z: 26, rotationY: Math.PI, verifiedNote: 'Model representasi game' },
  { id: 'lm_warung1', name: 'Warung Makan Mbak Siti', type: 'warung', villageId: 'teluknaga', x: -24, z: 42, rotationY: Math.PI / 2, verifiedNote: 'Properti jalan lokal' },
  { id: 'lm_warung2', name: 'Warung Bakso Kang Ujang', type: 'warung', villageId: 'bojong-renged', x: -120, z: 262, rotationY: 0, verifiedNote: 'Properti jalan lokal' },
  { id: 'lm_spbu', name: 'SPBU Teluknaga', type: 'spbu', villageId: 'kampung-melayu-timur', x: -24, z: 102, rotationY: Math.PI / 2, verifiedNote: 'Stasiun isi bensin pusat' },
  { id: 'lm_spbu_utara', name: 'SPBU Tanjung Pasir', type: 'spbu', villageId: 'tanjung-pasir', x: -24, z: -272, rotationY: -Math.PI / 2, verifiedNote: 'Stasiun isi bensin utara' },
  { id: 'lm_spbu_barat', name: 'SPBU Pangkalan', type: 'spbu', villageId: 'pangkalan', x: -328, z: 112, rotationY: Math.PI / 2, verifiedNote: 'Stasiun isi bensin barat' },
  { id: 'lm_spbu_selatan', name: 'SPBU Bojong Renged', type: 'spbu', villageId: 'bojong-renged', x: -138, z: 306, rotationY: Math.PI, verifiedNote: 'Stasiun isi bensin selatan' },
  { id: 'lm_spbu_timur', name: 'SPBU Lemo – Dadap', type: 'spbu', villageId: 'lemo', x: 338, z: 42, rotationY: -Math.PI / 2, verifiedNote: 'Stasiun isi bensin timur' },
  { id: 'lm_spbu_tenggara', name: 'SPBU Tegal Angus', type: 'spbu', villageId: 'tegal-angus', x: 268, z: 308, rotationY: Math.PI, verifiedNote: 'Stasiun isi bensin tenggara' },
  { id: 'lm_spbu_muara', name: 'SPBU Muara', type: 'spbu', villageId: 'muara', x: 184, z: -246, rotationY: 0, verifiedNote: 'Stasiun isi bensin pesisir timur' },
  { id: 'lm_spbu_sepatan', name: 'SPBU Sepatan', type: 'spbu', villageId: 'sepatan', x: 56, z: 478, rotationY: Math.PI, verifiedNote: 'Stasiun isi bensin lingkar selatan' },
  { id: 'lm_spbu_dadap', name: 'SPBU Kosambi / Dadap', type: 'spbu', villageId: 'dadap', x: 508, z: 118, rotationY: -Math.PI / 2, verifiedNote: 'Stasiun isi bensin timur jauh' },
  { id: 'lm_spbu_pakuhaji', name: 'SPBU Pakuhaji', type: 'spbu', villageId: 'kp-kelor', x: -488, z: -18, rotationY: Math.PI / 2, verifiedNote: 'Stasiun isi bensin barat jauh' },
  { id: 'lm_pantai', name: 'Dermaga Tanjung Pasir', type: 'pantai', villageId: 'tanjung-pasir', x: -55, z: -395, rotationY: 0, verifiedNote: 'Area pesisir utara' },
  // Additional district landmarks for varied atmosphere
  { id: 'lm_masjid_bojong', name: 'Masjid Al-Ikhlas Bojong', type: 'masjid', villageId: 'bojong-renged', x: -82, z: 312, rotationY: Math.PI, verifiedNote: 'Masjid daerah selatan' },
  { id: 'lm_masjid_dadap', name: 'Masjid Raya Dadap', type: 'masjid', villageId: 'dadap', x: 452, z: 92, rotationY: Math.PI / 2, verifiedNote: 'Masjid daerah timur' },
  { id: 'lm_pasar_dadap', name: 'Pasar Dadap', type: 'pasar', villageId: 'dadap', x: 454, z: 168, rotationY: Math.PI / 2, verifiedNote: 'Pasar koridor timur' },
  { id: 'lm_pasar_sepatan', name: 'Pasar Sepatan', type: 'pasar', villageId: 'sepatan', x: 88, z: 425, rotationY: 0, verifiedNote: 'Pasar koridor selatan' },
  { id: 'lm_warung_pantai', name: 'Warung Seafood Tj. Pasir', type: 'warung', villageId: 'tanjung-pasir', x: -24, z: -348, rotationY: -Math.PI / 2, verifiedNote: 'Kuliner pesisir' },
  { id: 'lm_warung_pakuhaji', name: 'Warung Kopi Pakuhaji', type: 'warung', villageId: 'kp-kelor', x: -438, z: 92, rotationY: Math.PI / 2, verifiedNote: 'Rest area barat' },
];

export const STOPS: StopDef[] = [
  { id: 'st_terminal', name: 'Terminal Teluknaga', villageId: 'teluknaga', x: 10, z: -48, roadAngle: 0, baseFare: 5000 },
  { id: 'st_pasar', name: 'Pasar Teluknaga', villageId: 'kampung-melayu-timur', x: 10, z: 68, roadAngle: 0, baseFare: 5000 },
  { id: 'st_spbu', name: 'SPBU Teluknaga', villageId: 'kampung-melayu-timur', x: -10, z: 102, roadAngle: Math.PI, baseFare: 0, isFuelStation: true },
  { id: 'st_spbu_utara', name: 'SPBU Tanjung Pasir', villageId: 'tanjung-pasir', x: -42, z: -272, roadAngle: 0, baseFare: 0, isFuelStation: true },
  { id: 'st_spbu_barat', name: 'SPBU Pangkalan', villageId: 'pangkalan', x: -305, z: 112, roadAngle: 0, baseFare: 0, isFuelStation: true },
  { id: 'st_spbu_selatan', name: 'SPBU Bojong Renged', villageId: 'bojong-renged', x: -138, z: 286, roadAngle: Math.PI / 2, baseFare: 0, isFuelStation: true },
  { id: 'st_spbu_timur', name: 'SPBU Lemo – Dadap', villageId: 'lemo', x: 315, z: 42, roadAngle: 0, baseFare: 0, isFuelStation: true },
  { id: 'st_spbu_tenggara', name: 'SPBU Tegal Angus', villageId: 'tegal-angus', x: 268, z: 286, roadAngle: Math.PI / 2, baseFare: 0, isFuelStation: true },
  { id: 'st_spbu_muara', name: 'SPBU Muara', villageId: 'muara', x: 184, z: -268, roadAngle: Math.PI / 2, baseFare: 0, isFuelStation: true },
  { id: 'st_spbu_sepatan', name: 'SPBU Sepatan', villageId: 'sepatan', x: 56, z: 455, roadAngle: Math.PI / 2, baseFare: 0, isFuelStation: true },
  { id: 'st_spbu_dadap', name: 'SPBU Kosambi / Dadap', villageId: 'dadap', x: 485, z: 118, roadAngle: 0, baseFare: 0, isFuelStation: true },
  { id: 'st_spbu_pakuhaji', name: 'SPBU Pakuhaji', villageId: 'kp-kelor', x: -465, z: -18, roadAngle: 0, baseFare: 0, isFuelStation: true },
  { id: 'st_sma', name: 'SMA Negeri 1', villageId: 'teluknaga', x: 64, z: -10, roadAngle: Math.PI / 2, baseFare: 6000 },
  { id: 'st_puskesmas', name: 'Puskesmas Teluknaga', villageId: 'kampung-melayu-barat', x: -82, z: 10, roadAngle: -Math.PI / 2, baseFare: 6000 },
  { id: 'st_tanjung_pasir', name: 'Pantai Tanjung Pasir', villageId: 'tanjung-pasir', x: -48, z: -335, roadAngle: 0, baseFare: 12000 },
  { id: 'st_muara', name: 'Desa Muara', villageId: 'muara', x: 168, z: -282, roadAngle: Math.PI / 2, baseFare: 12000 },
  { id: 'st_tanjung_burung', name: 'Tanjung Burung', villageId: 'tanjung-burung', x: -288, z: -165, roadAngle: Math.PI / 4, baseFare: 11000 },
  { id: 'st_pangkalan', name: 'Desa Pangkalan', villageId: 'pangkalan', x: -292, z: 138, roadAngle: 0, baseFare: 9000 },
  { id: 'st_bojong', name: 'Bojong Renged', villageId: 'bojong-renged', x: -115, z: 274, roadAngle: Math.PI / 2, baseFare: 9000 },
  { id: 'st_babakan', name: 'Babakan Asem', villageId: 'babakan-asem', x: 55, z: 274, roadAngle: Math.PI / 2, baseFare: 9000 },
  { id: 'st_kebon_cau', name: 'Kebon Cau', villageId: 'kebon-cau', x: 146, z: 145, roadAngle: 0, baseFare: 8000 },
  { id: 'st_tegal_angus', name: 'Tegal Angus', villageId: 'tegal-angus', x: 262, z: 274, roadAngle: Math.PI / 2, baseFare: 10000 },
  { id: 'st_kampung_besar', name: 'Kampung Besar', villageId: 'kampung-besar', x: 172, z: -112, roadAngle: 0, baseFare: 9000 },
  { id: 'st_lemo', name: 'Desa Lemo', villageId: 'lemo', x: 304, z: 45, roadAngle: 0, baseFare: 10000 },
  { id: 'st_dadap', name: 'Pasar Dadap', villageId: 'dadap', x: 472, z: 155, roadAngle: 0, baseFare: 14000 },
  { id: 'st_salembaran', name: 'Salembaran Jaya', villageId: 'salembaran', x: 452, z: 332, roadAngle: 0, baseFare: 13000 },
  { id: 'st_sepatan', name: 'Pasar Sepatan', villageId: 'sepatan', x: 96, z: 446, roadAngle: Math.PI / 2, baseFare: 13000 },
  { id: 'st_pakuhaji', name: 'Pakuhaji Barat', villageId: 'kp-kelor', x: -454, z: -38, roadAngle: 0, baseFare: 13000 },
];

export const ROUTES: RouteDef[] = [
  {
    id: 'rt_wisata',
    name: 'Trayek Utara: Teluknaga – Tanjung Pasir',
    stops: ['st_terminal', 'st_sma', 'st_tanjung_pasir', 'st_muara', 'st_kampung_besar', 'st_terminal'],
    distanceKm: 1.8,
    estimatedFare: 38000,
    description: 'Rute pesisir melewati Jembatan Kali menuju Tanjung Pasir & Muara.',
  },
  {
    id: 'rt_pasar',
    name: 'Trayek Pasar: Teluknaga – Bojong Renged',
    stops: ['st_terminal', 'st_pasar', 'st_bojong', 'st_babakan', 'st_kebon_cau', 'st_terminal'],
    distanceKm: 1.6,
    estimatedFare: 32000,
    description: 'Rute ramai melewati Pasar Teluknaga, Bojong Renged, dan Babakan Asem.',
  },
  {
    id: 'rt_keliling',
    name: 'Trayek Akbar: Keliling Teluknaga – Dadap – Sepatan',
    stops: ['st_terminal', 'st_puskesmas', 'st_pakuhaji', 'st_tanjung_burung', 'st_tanjung_pasir', 'st_muara', 'st_dadap', 'st_salembaran', 'st_tegal_angus', 'st_sepatan', 'st_bojong', 'st_pangkalan', 'st_pasar', 'st_terminal'],
    distanceKm: 6.4,
    estimatedFare: 125000,
    description: 'Jelajahi seluruh peta besar dari pesisir Tanjung Pasir, Dadap, Sepatan hingga Pakuhaji.',
  },
];

export function getNodeById(id: string): RoadNode {
  return ROAD_NODES.find((n) => n.id === id) ?? ROAD_NODES[0];
}

export function getVillageAt(x: number, z: number): VillageDef {
  let best = VILLAGES[0];
  let bestDist = Infinity;
  for (const v of VILLAGES) {
    const d = Math.hypot(x - v.x, z - v.z);
    if (d < bestDist) {
      bestDist = d;
      best = v;
    }
  }
  return best;
}

export function buildAdjacency(): Map<string, string[]> {
  const adj = new Map<string, string[]>();
  for (const n of ROAD_NODES) adj.set(n.id, []);
  for (const s of ROAD_SEGMENTS) {
    adj.get(s.from)?.push(s.to);
    if (!s.oneWay) adj.get(s.to)?.push(s.from);
  }
  return adj;
}

/**
 * Finds shortest path along the connected road graph using Dijkstra.
 */
export function findRoadPath(startNodeId: string, endNodeId: string): RoadNode[] {
  if (startNodeId === endNodeId) return [getNodeById(startNodeId)];
  const adj = buildAdjacency();
  const dist = new Map<string, number>();
  const prev = new Map<string, string | null>();
  const visited = new Set<string>();
  const queue: string[] = [];

  for (const n of ROAD_NODES) {
    dist.set(n.id, Infinity);
    prev.set(n.id, null);
    queue.push(n.id);
  }
  dist.set(startNodeId, 0);

  while (queue.length > 0) {
    queue.sort((a, b) => (dist.get(a) ?? Infinity) - (dist.get(b) ?? Infinity));
    const u = queue.shift()!;
    if (visited.has(u)) continue;
    visited.add(u);
    if (u === endNodeId) break;
    const un = getNodeById(u);
    for (const v of adj.get(u) ?? []) {
      const vn = getNodeById(v);
      const w = Math.hypot(vn.x - un.x, vn.z - un.z);
      const alt = (dist.get(u) ?? Infinity) + w;
      if (alt < (dist.get(v) ?? Infinity)) {
        dist.set(v, alt);
        prev.set(v, u);
      }
    }
  }

  const out: RoadNode[] = [];
  let cur: string | null = endNodeId;
  while (cur) {
    out.unshift(getNodeById(cur));
    cur = prev.get(cur) ?? null;
  }
  return out;
}

export function findNearestNode(x: number, z: number): RoadNode {
  let best = ROAD_NODES[0];
  let bestD = Infinity;
  for (const n of ROAD_NODES) {
    const d = Math.hypot(x - n.x, z - n.z);
    if (d < bestD) {
      bestD = d;
      best = n;
    }
  }
  return best;
}

export const WORLD_BOUNDS = {
  minX: -580,
  maxX: 580,
  minZ: -460,
  maxZ: 540,
} as const;

export const RIVER_Z = -195; // Kali canal crossed by Jembatan Kali north of Teluknaga
export const COAST_Z = -395; // Laut Jawa northern shoreline at Tanjung Pasir & Muara
