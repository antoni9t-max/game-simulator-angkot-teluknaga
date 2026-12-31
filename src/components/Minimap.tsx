import { memo } from 'react';
import { COAST_Z, getNodeById, RIVER_Z, ROAD_SEGMENTS, STOPS, VILLAGES } from '../gis/teluknagaData';
import { getDisplayVillageName, REAL_BANTEN_SCHOOLS } from '../gis/regions';
import type { TelemetrySnapshot } from '../types/game';

interface MinimapProps {
  telemetry: TelemetrySnapshot;
  size?: number;
}

const WORLD_MIN_X = -560;
const WORLD_MAX_X = 560;
const WORLD_MIN_Z = -450;
const WORLD_MAX_Z = 520;

function toSvg(x: number, z: number, size: number): [number, number] {
  const sx = ((x - WORLD_MIN_X) / (WORLD_MAX_X - WORLD_MIN_X)) * size;
  const sy = ((z - WORLD_MIN_Z) / (WORLD_MAX_Z - WORLD_MIN_Z)) * size;
  return [sx, sy];
}

export const Minimap = memo(function Minimap({ telemetry, size = 148 }: MinimapProps) {
  const [, seaY] = toSvg(0, COAST_Z, size);
  const [, riverY] = toSvg(0, RIVER_Z, size);
  const [px, py] = toSvg(telemetry.posX, telemetry.posZ, size);

  const routePoints = telemetry.routePath
    .map((pt) => {
      const [sx, sy] = toSvg(pt.x, pt.z, size);
      return `${sx.toFixed(1)},${sy.toFixed(1)}`;
    })
    .join(' ');

  return (
    <div
      className="relative rounded-xl overflow-hidden border border-white/15 bg-slate-950/90 shadow-lg"
      style={{ width: size, height: size }}
      aria-label="Peta mini GPS Kecamatan Teluknaga"
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="block">
        {/* Background land */}
        <rect x={0} y={0} width={size} height={size} fill="#142321" />
        {/* Java Sea north coast */}
        <rect x={0} y={0} width={size} height={Math.max(0, seaY)} fill="#0c4a6e" />
        {/* Kali river */}
        <line
          x1={0}
          y1={riverY}
          x2={size}
          y2={riverY}
          stroke="#0e7490"
          strokeWidth={4}
          strokeOpacity={0.8}
        />

        {/* Road graph */}
        {ROAD_SEGMENTS.map((seg) => {
          const a = getNodeById(seg.from);
          const b = getNodeById(seg.to);
          const [x1, y1] = toSvg(a.x, a.z, size);
          const [x2, y2] = toSvg(b.x, b.z, size);
          return (
            <line
              key={seg.id}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke={seg.type === 'utama' ? '#94a3b8' : '#475569'}
              strokeWidth={seg.type === 'utama' ? 3 : 2}
              strokeLinecap="round"
            />
          );
        })}

        {/* Active GPS Route path */}
        {routePoints && (
          <polyline
            points={routePoints}
            fill="none"
            stroke="#f59e0b"
            strokeWidth={3.2}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray="5 3"
          />
        )}

        {/* Tiny village labels (regionalized by active level!) */}
        {VILLAGES.filter((v) =>
          size < 120
            ? ['teluknaga', 'tanjung-pasir'].includes(v.id)
            : ['teluknaga', 'tanjung-pasir', 'bojong-renged', 'muara', 'lemo', 'tanjung-burung'].includes(v.id)
        ).map((v) => {
          const [vx, vy] = toSvg(v.x, v.z, size);
          const disp = getDisplayVillageName(v.id, v.name, telemetry.activeLevelId);
          return (
            <text
              key={v.id}
              x={vx}
              y={vy - 3}
              fill="rgba(226,232,240,0.72)"
              fontSize={size < 120 ? 6.8 : 7.5}
              fontWeight={600}
              textAnchor="middle"
            >
              {disp.replace('Tanjung ', 'Tj. ').replace('Bojong ', 'Bj. ').replace('Pantai ', 'Pt. ')}
            </text>
          );
        })}

        {/* Verified Teluknaga/Banten school markers on Level 1 */}
        {telemetry.activeLevelId === 'teluknaga' &&
          REAL_BANTEN_SCHOOLS.map((sch) => {
            const [sx, sy] = toSvg(sch.x, sch.z, size);
            return (
              <rect
                key={sch.id}
                x={sx - 1.8}
                y={sy - 1.8}
                width={3.6}
                height={3.6}
                fill="#38bdf8"
                stroke="#020617"
                strokeWidth={0.7}
              />
            );
          })}

        {/* Stops & clearly highlighted SPBU Pom Bensin markers */}
        {STOPS.map((st) => {
          const [sx, sy] = toSvg(st.x, st.z, size);
          const isTarget = st.id === telemetry.targetStopId;
          if (st.isFuelStation) {
            return (
              <g key={st.id} transform={`translate(${sx.toFixed(1)}, ${sy.toFixed(1)})`}>
                <rect
                  x={isTarget ? -4 : -2.8}
                  y={isTarget ? -4 : -2.8}
                  width={isTarget ? 8 : 5.6}
                  height={isTarget ? 8 : 5.6}
                  rx={1}
                  fill="#ef4444"
                  stroke="#fef08a"
                  strokeWidth={0.9}
                />
              </g>
            );
          }
          return (
            <circle
              key={st.id}
              cx={sx}
              cy={sy}
              r={isTarget ? 4.4 : 2.1}
              fill={isTarget ? '#f59e0b' : '#22c55e'}
              stroke="#020617"
              strokeWidth={1}
            />
          );
        })}

        {/* AI traffic vehicles */}
        {telemetry.trafficPoints.map((tp, idx) => {
          const [tx, ty] = toSvg(tp.x, tp.z, size);
          return (
            <circle
              key={idx}
              cx={tx}
              cy={ty}
              r={1.6}
              fill="#e2e8f0"
              opacity={0.75}
            />
          );
        })}

        {/* Player heading arrow */}
        <g transform={`translate(${px.toFixed(1)}, ${py.toFixed(1)}) rotate(${(180 + telemetry.headingDeg).toFixed(1)})`}>
          <polygon points="0,-6 4.4,5 0,2.5 -4.4,5" fill="#ef4444" stroke="#ffffff" strokeWidth={1.1} />
        </g>
      </svg>

      {/* North indicator */}
      <div className="absolute top-1 right-1.5 px-1 rounded bg-slate-950/75 text-[9.5px] font-bold text-slate-200 pointer-events-none leading-tight">
        U
      </div>
      <div className="absolute bottom-0 left-0 right-0 px-1.5 py-0.5 bg-slate-950/92 border-t border-white/10 text-[9px] sm:text-[9.5px] font-semibold text-amber-300 truncate pointer-events-none">
        {telemetry.targetStopName ? `${telemetry.targetStopName} · ${telemetry.targetStopDist}m` : telemetry.villageName}
      </div>
    </div>
  );
});
