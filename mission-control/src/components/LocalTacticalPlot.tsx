/**
 * LocalTacticalPlot.tsx
 *
 * Fine-grained RELATIVE position plot for a tight multi-vehicle formation.
 *
 * WHY THIS EXISTS (and why it is NOT a map):
 * AUVs can't get a GPS fix underwater — their x/y/z are a LOCAL METERS
 * navigation frame (dead-reckoned / acoustically positioned), which
 * GlobalFleetMap only re-projects onto lat/lon for REGIONAL geographic
 * display. At the scale needed to tell 3-4 vehicles a few hundred metres
 * apart from each other, a web-mercator slippy map has no meaningful tile
 * content anywhere in open ocean, AND re-projecting onto one implies a
 * geographic precision this data doesn't actually have.
 *
 * This plot instead renders the fleet in its own native unit — metres,
 * relative to the fleet centroid — with a scale bar and a compass, the
 * standard presentation in real AUV ops software (REMUS/WHOI-style
 * displays) for exactly this situation. It never touches lat/lon.
 *
 * HONESTY CONTRACT: positions shown here are relative only. No absolute
 * geographic claim is made or implied by this component.
 */
import React, { useMemo, useState } from 'react';
import type { FleetAsset } from './GlobalFleetMap';
import { calculateAlertLevel, getAlertColor } from './GlobalFleetMap';

export interface LocalTacticalPlotProps {
  assets: FleetAsset[];
  selectedAssetId?: number | null;
  onAssetSelect?: (asset: FleetAsset) => void;
}

/** Meters-per-degree used by fleetAdapter.ts's lat/lon projection — inverted
 *  here to recover each asset's local (east, north) meters offset from the
 *  fleet centroid, so this plot and GlobalFleetMap always agree. */
const METERS_PER_DEG_LAT = 111_320;

/** "Nice" scale-bar steps (cartographic convention), in meters. */
const SCALE_STEPS = [2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000, 10000];

function pickScaleStep(halfSpanMeters: number): number {
  const target = halfSpanMeters * 0.6; // scale bar spans roughly 60% of the plot's half-radius
  return SCALE_STEPS.find((s) => s >= target) ?? SCALE_STEPS[SCALE_STEPS.length - 1];
}

/** Polygon points (in small icon-local units, origin at the vehicle) for a
 *  heading wedge pointing along `yaw`. `yaw` follows the backend's own
 *  convention — atan2(vy, vx): 0 rad = +x (east), increasing
 *  counter-clockwise toward +y (north) — NOT compass bearing. Computed
 *  directly from the real (east, north) unit vector rather than an SVG
 *  rotate() transform, so the convention can't get silently flipped. */
function headingWedgePoints(yaw: number, length = 9, halfWidth = 4): string {
  const dirX = Math.cos(yaw);
  const dirY = Math.sin(yaw); // real-world (east, north)
  const perpX = -dirY;
  const perpY = dirX;
  const tip = { x: dirX * length, y: dirY * length };
  const backX = -dirX * length * 0.4;
  const backY = -dirY * length * 0.4;
  const left = { x: backX + perpX * halfWidth, y: backY + perpY * halfWidth };
  const right = { x: backX - perpX * halfWidth, y: backY - perpY * halfWidth };
  // Screen y grows downward; north (+real y) must point up, so flip y.
  const toScreen = (p: { x: number; y: number }) => `${p.x.toFixed(1)},${(-p.y).toFixed(1)}`;
  return `${toScreen(tip)} ${toScreen(left)} ${toScreen(right)}`;
}

const VIEW = 300; // SVG viewBox side length, in plot units

export const LocalTacticalPlot: React.FC<LocalTacticalPlotProps> = ({
  assets,
  selectedAssetId = null,
  onAssetSelect,
}) => {
  const [hoveredId, setHoveredId] = useState<number | null>(null);

  const points = useMemo(() => {
    if (assets.length === 0) return [];
    const avgLat = assets.reduce((s, a) => s + a.latitude, 0) / assets.length;
    const avgLon = assets.reduce((s, a) => s + a.longitude, 0) / assets.length;
    const cosLat = Math.cos((avgLat * Math.PI) / 180);
    return assets.map((a) => ({
      asset: a,
      // East (+x) / North (+y) metres relative to the fleet centroid —
      // inverse of fleetAdapter.ts's stateToFleetAsset projection.
      east: (a.longitude - avgLon) * METERS_PER_DEG_LAT * cosLat,
      north: (a.latitude - avgLat) * METERS_PER_DEG_LAT,
    }));
  }, [assets]);

  const halfSpan = useMemo(() => {
    if (points.length === 0) return 50;
    const maxAbs = Math.max(10, ...points.map((p) => Math.max(Math.abs(p.east), Math.abs(p.north))));
    return maxAbs * 1.4; // padding so markers/labels never clip the edge
  }, [points]);

  const scaleStep = pickScaleStep(halfSpan);
  const plotRadius = VIEW / 2 - 36; // leave room for labels at the edge
  const toPx = (m: number) => (m / halfSpan) * plotRadius;

  if (points.length === 0) {
    return (
      <div className="flex items-center justify-center h-full text-sm text-slate-500">
        No vehicle positions to plot.
      </div>
    );
  }

  return (
    <div className="relative w-full h-full bg-slate-950">
      <svg viewBox={`${-VIEW / 2} ${-VIEW / 2} ${VIEW} ${VIEW}`} className="w-full h-full">
        {/* Range rings every scaleStep metres, plus axes */}
        {[1, 2, 3].map((ring) => (
          <circle key={ring} cx={0} cy={0} r={toPx(scaleStep * ring)} fill="none" stroke="#1e293b" strokeWidth={1} />
        ))}
        <line x1={-VIEW / 2} y1={0} x2={VIEW / 2} y2={0} stroke="#1e293b" strokeWidth={1} />
        <line x1={0} y1={-VIEW / 2} x2={0} y2={VIEW / 2} stroke="#1e293b" strokeWidth={1} />

        {/* Compass — the plot is constructed with north up, so this is a
            fixed label, not a rotating needle. */}
        <g transform={`translate(${VIEW / 2 - 26}, ${-VIEW / 2 + 26})`}>
          <circle r={15} fill="#0f172a" stroke="#334155" strokeWidth={1} />
          <path d="M 0 -10 L 3.5 4 L 0 1 L -3.5 4 Z" fill="#22d3ee" />
          <text y={-19} textAnchor="middle" fontSize={8} fill="#64748b" fontFamily="monospace">N</text>
        </g>

        {/* Scale bar — drawn directly in viewBox units, not approximated. */}
        <g transform={`translate(${-VIEW / 2 + 16}, ${VIEW / 2 - 16})`}>
          <line x1={0} y1={0} x2={toPx(scaleStep)} y2={0} stroke="#94a3b8" strokeWidth={2} />
          <line x1={0} y1={-3} x2={0} y2={3} stroke="#94a3b8" strokeWidth={2} />
          <line x1={toPx(scaleStep)} y1={-3} x2={toPx(scaleStep)} y2={3} stroke="#94a3b8" strokeWidth={2} />
          <text x={toPx(scaleStep) / 2} y={-6} textAnchor="middle" fontSize={8} fill="#94a3b8" fontFamily="monospace">
            {scaleStep} m
          </text>
        </g>

        {/* Vehicles — position + heading wedge + depth + name */}
        {points.map(({ asset, east, north }) => {
          const level = calculateAlertLevel(asset);
          const color = getAlertColor(level);
          const px = toPx(east);
          const py = -toPx(north); // north is up on screen
          const isSelected = selectedAssetId === asset.id;
          const isHovered = hoveredId === asset.id;
          const yaw = asset.latestState?.yaw ?? 0;
          const depthText = asset.latestState ? `${Math.abs(asset.latestState.z).toFixed(0)}m` : '—';

          return (
            <g
              key={asset.id}
              transform={`translate(${px}, ${py})`}
              onClick={() => onAssetSelect?.(asset)}
              onMouseEnter={() => setHoveredId(asset.id)}
              onMouseLeave={() => setHoveredId(null)}
              style={{ cursor: onAssetSelect ? 'pointer' : 'default' }}
            >
              {isSelected && <circle r={12} fill="none" stroke="#ffffff" strokeWidth={1.5} opacity={0.85} />}
              {(isHovered || isSelected) && (
                <circle r={16} fill={color} opacity={0.12} />
              )}
              <polygon points={headingWedgePoints(yaw)} fill={color} opacity={0.9} />
              <circle r={5} fill={color} stroke="#0f172a" strokeWidth={1.5} />
              <text y={17} textAnchor="middle" fontSize={7.5} fill="#cbd5e1" fontFamily="monospace">
                {asset.name.split(' ')[0]}
              </text>
              <text y={26} textAnchor="middle" fontSize={7} fill="#64748b" fontFamily="monospace">
                {depthText}
              </text>
            </g>
          );
        })}
      </svg>

      <div className="absolute top-2.5 left-3 text-[10px] text-slate-500 font-hud uppercase tracking-widest">
        Relative position · local nav frame (metres)
      </div>
    </div>
  );
};

export default LocalTacticalPlot;
