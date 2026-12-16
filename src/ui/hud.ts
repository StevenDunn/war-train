import { getStation } from '../sim/mapGen.ts';
import { getTrainStats } from '../sim/train.ts';
import type { GameState } from '../sim/types.ts';
import { sound } from '../render/audio.ts';

export interface HudCallbacks {
  onGoPort: () => void;
  onGoMap: () => void;
  onGoTitle: () => void;
  onExportSave: () => void;
  onImportSave: () => void;
  onToggleMute: () => void;
}

export function renderHud(state: GameState, cb: HudCallbacks): HTMLElement {
  const header = document.createElement('header');
  header.className = 'hud-bar';

  const stats = getTrainStats(state.train);
  const station = getStation(state.map, state.currentStationId);
  const livingCrew = state.crew.filter((c) => c.alive).length;
  const hullPct = Math.round((stats.totalHp / Math.max(1, stats.totalMaxHp)) * 100);
  const atPort = state.screen === 'port' || state.screen === 'map';

  header.innerHTML = `
    <div class="hud-brand">
      <h1 class="hud-title">WAR TRAIN</h1>
      <span class="hud-station-pill" id="hud-location">
        DAY ${state.day} · ${state.screen === 'combat' ? 'BATTLE STATIONS' : state.screen === 'travel' || state.screen === 'encounter' ? 'ON THE LINE' : station.name.toUpperCase()}
      </span>
    </div>
    <div class="hud-stats">
      <div class="stat-gauge good" title="Currency">
        <span class="label">Scrip</span>
        <span class="val" id="hud-scrip">${state.scrip}</span>
      </div>
      <div class="stat-gauge ${state.supplies.fuel <= 10 ? 'danger' : state.supplies.fuel <= 20 ? 'warn' : ''}" title="Coal & Oil">
        <span class="label">Fuel</span>
        <span class="val" id="hud-fuel">${state.supplies.fuel}/${stats.fuelCapacity}</span>
      </div>
      <div class="stat-gauge ${state.supplies.food <= 6 ? 'danger' : state.supplies.food <= 14 ? 'warn' : ''}" title="Crew Rations">
        <span class="label">Food</span>
        <span class="val" id="hud-food">${state.supplies.food}</span>
      </div>
      <div class="stat-gauge ${state.supplies.ammo <= 8 ? 'danger' : state.supplies.ammo <= 16 ? 'warn' : ''}" title="Artillery Shells">
        <span class="label">Ammo</span>
        <span class="val" id="hud-ammo">${state.supplies.ammo}/${stats.ammoCapacity}</span>
      </div>
      <div class="stat-gauge" title="Iron & Timber for repairs, upgrades, and bridges">
        <span class="label">Mat</span>
        <span class="val" id="hud-materials">${state.supplies.materials}</span>
      </div>
      <div class="stat-gauge ${hullPct <= 40 ? 'danger' : hullPct <= 70 ? 'warn' : ''}" title="Train Structural Integrity">
        <span class="label">Hull</span>
        <span class="val" id="hud-hull">${hullPct}%</span>
      </div>
      <div class="stat-gauge ${livingCrew <= 2 ? 'danger' : ''}" title="Living Crew / Berths">
        <span class="label">Crew</span>
        <span class="val" id="hud-crew">${livingCrew}/${stats.crewCapacity}</span>
      </div>
    </div>
    <div class="hud-actions">
      ${atPort ? `<button class="btn btn-sm ${state.screen === 'port' ? 'btn-active' : ''}" id="nav-port-btn">Port Deck</button>` : ''}
      ${atPort ? `<button class="btn btn-sm ${state.screen === 'map' ? 'btn-active' : ''}" id="nav-map-btn">Rail Chart</button>` : ''}
      <button class="btn btn-sm" id="btn-export-save" title="Export Save JSON">Export</button>
      <button class="btn btn-sm" id="btn-import-save" title="Import Save JSON">Import</button>
      <button class="btn btn-sm" id="btn-mute-audio">${sound.muted ? 'SFX: Off' : 'SFX: On'}</button>
      <button class="btn btn-sm" id="btn-menu-title">Menu</button>
    </div>
  `;

  header.querySelector('#nav-port-btn')?.addEventListener('click', cb.onGoPort);
  header.querySelector('#nav-map-btn')?.addEventListener('click', cb.onGoMap);
  header.querySelector('#btn-export-save')?.addEventListener('click', cb.onExportSave);
  header.querySelector('#btn-import-save')?.addEventListener('click', cb.onImportSave);
  header.querySelector('#btn-mute-audio')?.addEventListener('click', cb.onToggleMute);
  header.querySelector('#btn-menu-title')?.addEventListener('click', cb.onGoTitle);

  return header;
}
