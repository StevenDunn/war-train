import { BIOMES, FACTIONS } from '../data/world.ts';
import { hitTestStation, renderRailMapCanvas } from '../render/mapCanvas.ts';
import { getSurveyCost } from '../sim/economy.ts';
import { buySurveyAction, departOnRoute, planRouteToStation } from '../sim/game.ts';
import { getOtherStationId, getStation } from '../sim/mapGen.ts';
import { getTrainStats } from '../sim/train.ts';
import type { GameState } from '../sim/types.ts';

export interface MapCallbacks {
  selectedStationId: string | null;
  avoidDowned: boolean;
  onSelectStation: (stationId: string | null) => void;
  onToggleAvoidDowned: (avoid: boolean) => void;
  onStateChanged: (toast?: string) => void;
  onBackToPort: () => void;
}

export function renderMapView(state: GameState, cb: MapCallbacks): HTMLElement {
  const main = document.createElement('main');
  main.className = 'main-shell';

  const currentStation = getStation(state.map, state.currentStationId);
  const selectedId =
    cb.selectedStationId && cb.selectedStationId !== state.currentStationId
      ? cb.selectedStationId
      : state.activeContracts[0]?.destinationId ?? null;

  const route = selectedId ? planRouteToStation(state, selectedId, cb.avoidDowned) : null;
  const stats = getTrainStats(state.train);

  const layout = document.createElement('div');
  layout.className = 'map-layout';

  // Left: Interactive Parchment Canvas
  const canvasWrap = document.createElement('div');
  canvasWrap.className = 'map-canvas-wrap';
  const canvas = document.createElement('canvas');
  canvas.id = 'rail-map-canvas';
  canvas.width = 1000;
  canvas.height = 640;
  canvasWrap.appendChild(canvas);

  const legend = document.createElement('div');
  legend.className = 'map-legend';
  legend.innerHTML = `
    <span><strong>Click any station</strong> to plot a route</span>
    <span>— Solid green: Fresh survey</span>
    <span>-- Dashed: Stale rumour (may be wrong!)</span>
    <span>Red dashed ring: Active contract destination</span>
  `;
  canvasWrap.appendChild(legend);

  let hoveredId: string | null = null;
  const redraw = () => {
    renderRailMapCanvas(canvas, state, {
      selectedStationId: selectedId,
      plannedEdgeIds: route ? route.edgeIds : [],
      hoveredStationId: hoveredId,
    });
  };
  redraw();

  canvas.addEventListener('mousemove', (e) => {
    const hit = hitTestStation(canvas, e.clientX, e.clientY, state.map.stations);
    const nextHover = hit ? hit.id : null;
    if (nextHover !== hoveredId) {
      hoveredId = nextHover;
      redraw();
    }
  });
  canvas.addEventListener('click', (e) => {
    const hit = hitTestStation(canvas, e.clientX, e.clientY, state.map.stations);
    if (hit && hit.id !== state.currentStationId) {
      cb.onSelectStation(hit.id);
    }
  });

  // Right: Route Intel & Departure Panel
  const side = document.createElement('aside');
  side.className = 'plate';

  const targetStation = selectedId ? getStation(state.map, selectedId) : null;
  const estFuel = route ? route.totalDays * stats.fuelPerDay : 0;

  let legListHtml = '';
  if (route && targetStation) {
    let cursor = state.currentStationId;
    legListHtml = route.edgeIds
      .map((eid, idx) => {
        const edge = state.map.edges.find((e) => e.id === eid)!;
        const nextId = getOtherStationId(edge, cursor);
        const fromName = getStation(state.map, cursor).name;
        const toName = getStation(state.map, nextId).name;
        cursor = nextId;

        const ageLabel = edge.intel.surveyed
          ? '<span class="tag tag-patina">Fresh Survey</span>'
          : `<span class="tag tag-amber">Report ${Math.max(1, Math.round(edge.intel.ageDays / 7))}w old</span>`;
        const obsLabel =
          edge.intel.obstacle === 'none'
            ? 'Charted clear'
            : `${edge.intel.obstacle.replace('_', ' ')} (Str ${edge.intel.obstacleStrength})`;
        return `
          <div class="item-card" style="margin-bottom:8px;">
            <div class="item-card-row small">
              <strong>Leg ${idx + 1}: ${fromName} → ${toName}</strong>
              ${ageLabel}
            </div>
            <div class="small muted">
              ${edge.distanceDays}d · ${BIOMES[edge.biome].name} · Raider risk ~${Math.round(edge.intel.raiderRisk * 100)}%
            </div>
            <div class="small ${edge.intel.obstacle !== 'none' ? '' : 'muted'}" style="${edge.intel.obstacle !== 'none' ? 'color:#f08c7a;' : ''}">
              Last known: ${obsLabel}${edge.hasBridge ? ' · Crosses trestle bridge' : ''}
            </div>
          </div>
        `;
      })
      .join('');
  }

  side.innerHTML = `
    <div class="plate-header">
      <div>
        <h2 class="plate-title">Voyage Planner</h2>
        <p class="plate-subtitle">From ${currentStation.name}</p>
      </div>
      <button class="btn btn-sm" id="btn-map-back-port">Back to Port</button>
    </div>

    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
      <label class="small" style="display:flex;align-items:center;gap:6px;cursor:pointer;">
        <input type="checkbox" id="chk-avoid-bridge" ${cb.avoidDowned ? 'checked' : ''} />
        Route around charted downed bridges
      </label>
    </div>

    <button class="btn btn-patina" style="width:100%;margin-bottom:14px;" id="btn-map-survey">
      Pay ${getSurveyCost(state, currentStation)} Scrip for Fresh Local Survey
    </button>

    ${
      targetStation && route
        ? `
          <div class="item-card" style="margin-bottom:12px;border-color:var(--border-brass);">
            <div class="item-card-row">
              <strong>Destination: ${targetStation.name}</strong>
              <span class="tag tag-amber">${route.totalDays} days</span>
            </div>
            <div class="small muted">${FACTIONS[targetStation.faction].name} · ${targetStation.size}</div>
            <div class="mono small" style="margin-top:4px;">
              Est. Fuel: <strong style="color:${estFuel > state.supplies.fuel ? '#ef7060' : 'var(--ink-bone)'}">${estFuel}t</strong> (Have ${state.supplies.fuel}t)
            </div>
          </div>
          <div style="max-height:280px;overflow-y:auto;margin-bottom:12px;">${legListHtml}</div>
          <button class="btn btn-primary" style="width:100%;" id="btn-depart-route">
            Sound Whistle & Depart (${route.totalDays}d) →
          </button>
        `
        : '<p class="small muted">Click any station on the parchment rail chart to plot a route and inspect last-known track intel.</p>'
    }
  `;

  side.querySelector('#btn-map-back-port')?.addEventListener('click', cb.onBackToPort);
  side.querySelector('#chk-avoid-bridge')?.addEventListener('change', (e) => {
    cb.onToggleAvoidDowned((e.target as HTMLInputElement).checked);
  });
  side.querySelector('#btn-map-survey')?.addEventListener('click', () => {
    const res = buySurveyAction(state);
    cb.onStateChanged(
      res.ok ? `Fresh survey purchased! ${res.updatedCount} rail lines updated on chart.` : res.reason,
    );
  });
  side.querySelector('#btn-depart-route')?.addEventListener('click', () => {
    if (!route) return;
    const res = departOnRoute(state, route.edgeIds);
    cb.onStateChanged(res.ok ? undefined : res.reason);
  });

  layout.appendChild(canvasWrap);
  layout.appendChild(side);
  main.appendChild(layout);

  return main;
}
