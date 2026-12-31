/**
 * Local Tangent Plane projection (equirectangular approximation accurate to <1m over a 10km district).
 * Origin: Kecamatan Teluknaga central reference area (-6.1030 S, 106.6470 E), Kabupaten Tangerang, Banten.
 * Coordinate convention (Three.js right-handed):
 *   +X = East (meters)
 *   +Y = Up (meters)
 *   +Z = South (meters)
 */
export const TELUKNAGA_ORIGIN = {
  lat: -6.103,
  lon: 106.647,
  label: 'Kecamatan Teluknaga, Kab. Tangerang, Banten',
} as const;

const EARTH_RADIUS_M = 6378137;
const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const COS_ORIGIN_LAT = Math.cos(TELUKNAGA_ORIGIN.lat * DEG_TO_RAD);

export function wgs84ToLocal(lat: number, lon: number): { x: number; z: number } {
  const x = (lon - TELUKNAGA_ORIGIN.lon) * DEG_TO_RAD * EARTH_RADIUS_M * COS_ORIGIN_LAT;
  const z = -(lat - TELUKNAGA_ORIGIN.lat) * DEG_TO_RAD * EARTH_RADIUS_M;
  return { x, z };
}

export function localToWgs84(x: number, z: number): { lat: number; lon: number } {
  const lat = TELUKNAGA_ORIGIN.lat - (z / EARTH_RADIUS_M) * RAD_TO_DEG;
  const lon = TELUKNAGA_ORIGIN.lon + (x / (EARTH_RADIUS_M * COS_ORIGIN_LAT)) * RAD_TO_DEG;
  return { lat, lon };
}

export interface OverpassRoadSample {
  id: number;
  name: string;
  highway: string;
  points: Array<{ x: number; z: number }>;
}

/**
 * Optional live OpenStreetMap Overpass query for Kecamatan Teluknaga road verification.
 * Respects user-triggered execution only (never spams on page load).
 */
export async function fetchTeluknagaOsmSample(): Promise<{
  roads: OverpassRoadSample[];
  timestamp: string;
  source: string;
}> {
  const bbox = '-6.135,106.605,-6.008,106.705';
  const query = `[out:json][timeout:18];(way["highway"~"primary|secondary|tertiary|unclassified|residential"](${bbox}););out geom 250;`;
  const url = `https://overpass-api.de/api/interpreter?data=${encodeURIComponent(query)}`;

  const res = await fetch(url, { method: 'GET' });
  if (!res.ok) {
    throw new Error(`Overpass API mengembalikan status ${res.status}`);
  }
  const data = (await res.json()) as {
    elements?: Array<{
      id: number;
      type: string;
      tags?: Record<string, string>;
      geometry?: Array<{ lat: number; lon: number }>;
    }>;
  };

  const roads: OverpassRoadSample[] = [];
  for (const el of data.elements ?? []) {
    if (el.type !== 'way' || !el.geometry || el.geometry.length < 2) continue;
    const pts = el.geometry.map((g) => wgs84ToLocal(g.lat, g.lon));
    if (pts.some((p) => !Number.isFinite(p.x) || !Number.isFinite(p.z))) continue;
    roads.push({
      id: el.id,
      name: el.tags?.name || `Jalan OSM #${el.id}`,
      highway: el.tags?.highway || 'residential',
      points: pts,
    });
  }

  return {
    roads,
    timestamp: new Date().toISOString(),
    source: 'OpenStreetMap via Overpass API',
  };
}
