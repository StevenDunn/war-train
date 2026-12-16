import { BIOMES, FACTIONS } from '../data/world.ts';
import type { GameState, RailEdge, StationNode } from '../sim/types.ts';

export interface MapRenderOptions {
  selectedStationId: string | null;
  plannedEdgeIds: string[];
  hoveredStationId: string | null;
}

export function renderRailMapCanvas(
  canvas: HTMLCanvasElement,
  state: GameState,
  opts: MapRenderOptions,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const W = canvas.width;
  const H = canvas.height;
  const sx = W / 1000;
  const sy = H / 640;

  // 1. Weathered parchment background
  const grad = ctx.createRadialGradient(W * 0.48, H * 0.45, 60, W * 0.5, H * 0.5, W * 0.72);
  grad.addColorStop(0, '#e5d8bc');
  grad.addColorStop(0.7, '#d1c09b');
  grad.addColorStop(1, '#b6a17a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Subtle parchment compass & coordinate border
  ctx.strokeStyle = 'rgba(72, 52, 32, 0.25)';
  ctx.lineWidth = 1;
  ctx.strokeRect(14, 14, W - 28, H - 28);
  ctx.strokeRect(18, 18, W - 36, H - 36);

  // Biome ink washes behind each station cluster
  for (const st of state.map.stations) {
    const b = BIOMES[st.biome];
    const rx = st.x * sx;
    const ry = st.y * sy;
    const wash = ctx.createRadialGradient(rx, ry, 10, rx, ry, 130 * sx);
    wash.addColorStop(0, `${b.mapTint}38`);
    wash.addColorStop(1, `${b.mapTint}00`);
    ctx.fillStyle = wash;
    ctx.beginPath();
    ctx.arc(rx, ry, 130 * sx, 0, Math.PI * 2);
    ctx.fill();
  }

  // Compass rose in bottom-left
  drawCompassRose(ctx, 64, H - 62, 26);

  const plannedSet = new Set(opts.plannedEdgeIds);
  const stationById = new Map(state.map.stations.map((s) => [s.id, s]));

  // 2. Rail lines (displaying PLAYER INTEL — stale intel is dashed & aged!)
  for (const edge of state.map.edges) {
    const a = stationById.get(edge.from);
    const b = stationById.get(edge.to);
    if (!a || !b) continue;
    const cp = edge.controlPoints[0];
    const isPlanned = plannedSet.has(edge.id);
    const isStale = edge.intel.ageDays >= 14;

    drawRailEdge(ctx, a, b, cp, edge, sx, sy, isPlanned, isStale);
  }

  // 3. Stations
  const contractTargets = new Set(state.activeContracts.map((c) => c.destinationId));
  for (const st of state.map.stations) {
    const x = st.x * sx;
    const y = st.y * sy;
    const isCurrent = st.id === state.currentStationId;
    const isSelected = st.id === opts.selectedStationId;
    const isHovered = st.id === opts.hoveredStationId;
    const isContractTarget = contractTargets.has(st.id);
    const faction = FACTIONS[st.faction];

    if (isContractTarget) {
      ctx.save();
      ctx.strokeStyle = '#c85a2a';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.arc(x, y, 20, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (isSelected || isHovered) {
      ctx.fillStyle = 'rgba(209, 155, 71, 0.35)';
      ctx.beginPath();
      ctx.arc(x, y, 18, 0, Math.PI * 2);
      ctx.fill();
    }

    // Station symbol by size
    const radius = st.size === 'fortress' ? 11 : st.size === 'port' ? 9.5 : 7.5;
    ctx.fillStyle = isCurrent ? '#d19b47' : '#2a2018';
    ctx.strokeStyle = faction.color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    if (isCurrent) {
      // Train marker ring
      ctx.strokeStyle = '#1d150e';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, radius + 4, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Station Nameplate
    ctx.font = `${isCurrent ? '700' : '600'} 12px "Source Sans 3", sans-serif`;
    const label = st.name;
    const tw = ctx.measureText(label).width;
    const lx = x - tw / 2;
    const ly = y + radius + 16;

    ctx.fillStyle = 'rgba(232, 219, 192, 0.85)';
    ctx.fillRect(lx - 4, ly - 11, tw + 8, 15);
    ctx.fillStyle = isCurrent ? '#6b2814' : '#241a12';
    ctx.fillText(label, lx, ly);

    if (isContractTarget) {
      ctx.font = '700 10px "IBM Plex Mono", monospace';
      ctx.fillStyle = '#9b2c1a';
      ctx.fillText('CONTRACT', x - 26, y - radius - 8);
    }
  }
}

function drawRailEdge(
  ctx: CanvasRenderingContext2D,
  a: StationNode,
  b: StationNode,
  cp: { x: number; y: number },
  edge: RailEdge,
  sx: number,
  sy: number,
  isPlanned: boolean,
  isStale: boolean,
): void {
  const ax = a.x * sx;
  const ay = a.y * sy;
  const bx = b.x * sx;
  const by = b.y * sy;
  const cx = cp.x * sx;
  const cy = cp.y * sy;

  ctx.save();
  // Planned route highlight halo
  if (isPlanned) {
    ctx.strokeStyle = 'rgba(209, 128, 36, 0.55)';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.quadraticCurveTo(cx, cy, bx, by);
    ctx.stroke();
  }

  // Main track stroke
  let trackColor = '#3f3124';
  if (edge.intel.obstacle === 'downed_bridge') trackColor = '#9b3328';
  else if (edge.intel.obstacle === 'blockade') trackColor = '#a85a24';
  else if (edge.intel.obstacle === 'damaged_track') trackColor = '#8a6b24';
  else if (edge.intel.surveyed) trackColor = '#2a5a52';

  ctx.strokeStyle = trackColor;
  ctx.lineWidth = isPlanned ? 3.5 : 2.2;
  if (isStale && !edge.intel.surveyed) {
    ctx.setLineDash([7, 5]);
  }
  ctx.beginPath();
  ctx.moveTo(ax, ay);
  ctx.quadraticCurveTo(cx, cy, bx, by);
  ctx.stroke();
  ctx.setLineDash([]);

  // Midpoint badge (Quadratic Bezier t=0.5)
  const mx = 0.25 * ax + 0.5 * cx + 0.25 * bx;
  const my = 0.25 * ay + 0.5 * cy + 0.25 * by;

  // Bridge symbol if edge has a bridge
  if (edge.hasBridge) {
    ctx.strokeStyle = '#3b4e52';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(mx - 10, my - 7);
    ctx.lineTo(mx + 10, my - 7);
    ctx.moveTo(mx - 10, my + 7);
    ctx.lineTo(mx + 10, my + 7);
    ctx.stroke();
  }

  // Intel badge
  const daysText = `${edge.distanceDays}d`;
  const obsTag =
    edge.intel.obstacle === 'downed_bridge'
      ? 'BRG!'
      : edge.intel.obstacle === 'blockade'
        ? `BLK${edge.intel.obstacleStrength}`
        : edge.intel.obstacle === 'damaged_track'
          ? 'DMG'
          : '';
  const ageText = edge.intel.surveyed
    ? 'NEW'
    : `${Math.max(1, Math.round(edge.intel.ageDays / 7))}w?`;

  const badge = obsTag ? `${daysText}·${obsTag}` : `${daysText}·${ageText}`;
  ctx.font = '600 10px "IBM Plex Mono", monospace';
  const bw = ctx.measureText(badge).width + 8;

  ctx.fillStyle = edge.intel.obstacle !== 'none'
    ? 'rgba(130, 40, 28, 0.92)'
    : edge.intel.surveyed
      ? 'rgba(34, 78, 72, 0.9)'
      : 'rgba(54, 43, 32, 0.84)';
  ctx.fillRect(mx - bw / 2, my - 8, bw, 15);
  ctx.fillStyle = '#f5ecd8';
  ctx.fillText(badge, mx - bw / 2 + 4, my + 3);
  ctx.restore();
}

function drawCompassRose(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = 'rgba(58, 42, 26, 0.55)';
  ctx.fillStyle = 'rgba(58, 42, 26, 0.55)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();

  for (let i = 0; i < 4; i++) {
    ctx.rotate(Math.PI / 2);
    ctx.beginPath();
    ctx.moveTo(0, -r - 4);
    ctx.lineTo(4, 0);
    ctx.lineTo(0, -4);
    ctx.closePath();
    ctx.fill();
  }
  ctx.font = '700 10px "Cinzel", serif';
  ctx.fillText('N', -4, -r - 7);
  ctx.restore();
}

export function hitTestStation(
  canvas: HTMLCanvasElement,
  clientX: number,
  clientY: number,
  stations: StationNode[],
): StationNode | null {
  const rect = canvas.getBoundingClientRect();
  const px = ((clientX - rect.left) / rect.width) * 1000;
  const py = ((clientY - rect.top) / rect.height) * 640;

  let best: StationNode | null = null;
  let bestD = 32;
  for (const st of stations) {
    const d = Math.hypot(st.x - px, st.y - py);
    if (d < bestD) {
      bestD = d;
      best = st;
    }
  }
  return best;
}
