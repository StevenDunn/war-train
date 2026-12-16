import { CAR_TEMPLATES, UPGRADE_TRACKS } from '../data/cars.ts';
import { CREW_ROLES, CREW_TRAITS } from '../data/crew.ts';
import { COMMODITIES, FACTIONS } from '../data/world.ts';
import { getCrewBaseEfficiency, getCrewGunEfficiency } from '../sim/crew.ts';
import { getBuyPrice, getSellPrice, getSurveyCost } from '../sim/economy.ts';
import {
  acceptContract,
  buyCarInPort,
  buySupply,
  buySurveyAction,
  hireCrewInPort,
  refitCoupleFromYard,
  refitReorderCar,
  refitStoreInYard,
  refitToggleGunArc,
  repairTrainInPort,
  restInPortAction,
  sellCarInPort,
  sellSupply,
  upgradeEngineTrack,
} from '../sim/game.ts';
import { getStation } from '../sim/mapGen.ts';
import { getTrainStats, getUpgradeNextLevel } from '../sim/train.ts';
import type { CommodityType, GameState, UpgradeTrack } from '../sim/types.ts';

export type PortTab = 'contracts' | 'refit' | 'crew' | 'market' | 'upgrades';

export interface PortCallbacks {
  activeTab: PortTab;
  onSelectTab: (tab: PortTab) => void;
  onOpenMap: () => void;
  onStateChanged: (toast?: string) => void;
}

export function renderPortView(state: GameState, cb: PortCallbacks): HTMLElement {
  const main = document.createElement('main');
  main.className = 'main-shell';

  const station = getStation(state.map, state.currentStationId);
  const faction = FACTIONS[station.faction];
  const rep = state.reputation[station.faction] ?? 0;
  const stats = getTrainStats(state.train);

  // Port Header + Tabs
  const topBar = document.createElement('section');
  topBar.className = 'plate';
  topBar.style.marginBottom = '16px';
  topBar.innerHTML = `
    <div class="plate-header" style="margin-bottom:10px;">
      <div>
        <h2 class="plate-title">${station.name} <span class="tag tag-amber">${station.size}</span></h2>
        <p class="plate-subtitle">${station.description} · Controlled by <strong style="color:${faction.color}">${faction.name}</strong> (Standing: ${rep >= 0 ? '+' : ''}${rep})</p>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button class="btn" id="btn-port-repair">Repair Hull</button>
        <button class="btn" id="btn-port-rest">Rest Crew (+1d)</button>
        <button class="btn btn-patina" id="btn-port-survey">Buy Fresh Survey (${getSurveyCost(state, station)} scrip)</button>
        <button class="btn btn-primary" id="btn-open-chart">Plan Route on Chart →</button>
      </div>
    </div>
    <div class="port-tabs">
      ${(['contracts', 'refit', 'crew', 'market', 'upgrades'] as PortTab[])
        .map(
          (t) =>
            `<button class="btn btn-sm ${cb.activeTab === t ? 'btn-active' : ''}" data-port-tab="${t}">${
              t === 'contracts'
                ? `Contracts (${station.contracts.length})`
                : t === 'refit'
                  ? `Refit & Yard (${stats.totalWeight}/${stats.pullingPower}t)`
                  : t === 'crew'
                    ? `Crew & Hiring (${state.crew.filter((c) => c.alive).length}/${stats.crewCapacity})`
                    : t === 'market'
                      ? 'Market & Trade'
                      : 'Engine Upgrades'
            }</button>`,
        )
        .join('')}
    </div>
  `;

  topBar.querySelectorAll<HTMLButtonElement>('[data-port-tab]').forEach((btn) => {
    btn.addEventListener('click', () => cb.onSelectTab(btn.dataset.portTab as PortTab));
  });
  topBar.querySelector('#btn-open-chart')?.addEventListener('click', cb.onOpenMap);
  topBar.querySelector('#btn-port-repair')?.addEventListener('click', () => {
    const res = repairTrainInPort(state);
    cb.onStateChanged(res.ok ? `Repaired ${res.repairedHp} hull for ${res.cost} scrip.` : res.reason);
  });
  topBar.querySelector('#btn-port-rest')?.addEventListener('click', () => {
    restInPortAction(state);
    cb.onStateChanged('Crew rested 1 day in port — HP, morale, and fatigue restored.');
  });
  topBar.querySelector('#btn-port-survey')?.addEventListener('click', () => {
    const res = buySurveyAction(state);
    cb.onStateChanged(
      res.ok ? `Fresh survey received! ${res.updatedCount} surrounding rail lines updated.` : res.reason,
    );
  });

  main.appendChild(topBar);

  // Two-column body: Active Tab Left, Active Contracts & Captain's Log Right
  const grid = document.createElement('div');
  grid.className = 'port-grid';

  const leftPanel = document.createElement('section');
  leftPanel.className = 'plate';

  if (cb.activeTab === 'contracts') {
    renderContractsTab(leftPanel, state, station, cb);
  } else if (cb.activeTab === 'refit') {
    renderRefitTab(leftPanel, state, station, cb);
  } else if (cb.activeTab === 'crew') {
    renderCrewTab(leftPanel, state, station, cb);
  } else if (cb.activeTab === 'market') {
    renderMarketTab(leftPanel, state, station, cb);
  } else {
    renderUpgradesTab(leftPanel, state, cb);
  }

  const rightPanel = document.createElement('aside');
  rightPanel.style.display = 'grid';
  rightPanel.style.gap = '14px';

  // Active Contracts Sidebar
  const activeCtrBox = document.createElement('div');
  activeCtrBox.className = 'plate';
  activeCtrBox.innerHTML = `
    <div class="plate-header">
      <div>
        <h3 class="plate-title">Active Manifest (${state.activeContracts.length}/3)</h3>
        <p class="plate-subtitle">Cargo ${stats.cargoCapacity} cr · Berths ${stats.passengerCapacity} pax · Turrets ${stats.turretCount}</p>
      </div>
    </div>
    ${
      state.activeContracts.length === 0
        ? '<p class="small muted">No contracts accepted yet. Pick a job from the board before steaming out.</p>'
        : state.activeContracts
            .map((c) => {
              const dest = getStation(state.map, c.destinationId);
              const daysLeft = c.deadlineDay - state.day;
              return `
                <div class="item-card" style="margin-bottom:8px;">
                  <div class="item-card-row">
                    <strong>${c.title}</strong>
                    <span class="tag ${daysLeft <= 3 ? 'tag-rust' : 'tag-amber'}">${daysLeft}d left</span>
                  </div>
                  <div class="small muted">To <strong>${dest.name}</strong> · Pay <span class="mono">${c.rewardScrip}</span> scrip</div>
                  ${
                    c.volatileMunitions
                      ? `<div class="small" style="color:#f09b6c;">Volatile munitions: ${c.deliveredUnits}/${c.cargoUnits} crates intact</div>`
                      : c.cargoUnits > 0
                        ? `<div class="small muted">Load: ${c.deliveredUnits} units</div>`
                        : ''
                  }
                </div>
              `;
            })
            .join('')
    }
  `;
  rightPanel.appendChild(activeCtrBox);

  // Factions & Captain's Log
  const logBox = document.createElement('div');
  logBox.className = 'plate';
  logBox.innerHTML = `
    <div class="plate-header">
      <h3 class="plate-title">Faction Standing & Log</h3>
    </div>
    <div style="display:grid;gap:6px;margin-bottom:12px;">
      ${Object.values(FACTIONS)
        .map(
          (f) => `
          <div class="item-card-row small">
            <span style="color:${f.color};font-weight:600;">${f.name}</span>
            <span class="mono">${state.reputation[f.id] >= 0 ? '+' : ''}${state.reputation[f.id]}</span>
          </div>
        `,
        )
        .join('')}
    </div>
    <div class="log-feed">
      ${state.log
        .slice(0, 12)
        .map((line) => `<div class="log-entry">${line}</div>`)
        .join('')}
    </div>
  `;
  rightPanel.appendChild(logBox);

  grid.appendChild(leftPanel);
  grid.appendChild(rightPanel);
  main.appendChild(grid);

  return main;
}

function renderContractsTab(
  panel: HTMLElement,
  state: GameState,
  station: ReturnType<typeof getStation>,
  cb: PortCallbacks,
): void {
  panel.innerHTML = `
    <div class="plate-header">
      <div>
        <h3 class="plate-title">Port Contract Board</h3>
        <p class="plate-subtitle">Weigh payout and deadlines against volatile cargo risks and stale routes</p>
      </div>
    </div>
    <div class="cards-grid" id="contracts-grid"></div>
  `;

  const grid = panel.querySelector('#contracts-grid')!;
  if (station.contracts.length === 0) {
    grid.innerHTML = '<p class="muted small">No more contracts posted at this depot today.</p>';
    return;
  }

  for (const ctr of station.contracts) {
    const dest = getStation(state.map, ctr.destinationId);
    const card = document.createElement('div');
    card.className = 'item-card';
    card.innerHTML = `
      <div class="item-card-row">
        <strong>${ctr.title}</strong>
        <span class="tag ${ctr.volatileMunitions ? 'tag-rust' : 'tag-patina'}">${ctr.kind.replace('_', ' ')}</span>
      </div>
      <p class="small muted" style="margin:0;">${ctr.description}</p>
      <div class="item-card-row small mono">
        <span>Dest: ${dest.name}</span>
        <span>Due: Day ${ctr.deadlineDay} (${ctr.deadlineDay - state.day}d)</span>
      </div>
      <div class="item-card-row">
        <span class="mono" style="color:var(--brass-bright);font-weight:600;">${ctr.rewardScrip} scrip · +${ctr.reputationReward} rep</span>
        <button class="btn btn-sm btn-primary" data-accept-ctr="${ctr.id}">Accept Job</button>
      </div>
    `;
    card.querySelector('[data-accept-ctr]')?.addEventListener('click', () => {
      const res = acceptContract(state, ctr.id);
      cb.onStateChanged(res.ok ? `Accepted contract: ${ctr.title}` : res.reason);
    });
    grid.appendChild(card);
  }
}

function renderRefitTab(
  panel: HTMLElement,
  state: GameState,
  station: ReturnType<typeof getStation>,
  cb: PortCallbacks,
): void {
  const stats = getTrainStats(state.train);
  panel.innerHTML = `
    <div class="plate-header">
      <div>
        <h3 class="plate-title">Consist Refit & Depot Yard</h3>
        <p class="plate-subtitle">
          Weight: <strong class="mono" style="color:${stats.overweightBy > 0 ? '#ef7060' : 'var(--brass-bright)'}">${stats.totalWeight}t / ${stats.pullingPower}t</strong>
          · Fuel burn: <span class="mono">${stats.fuelPerDay}/day</span> · Turrets: <span class="mono">${stats.turretCount}</span>
        </p>
      </div>
    </div>
    <div class="consist-strip" id="consist-strip"></div>
    <h4 style="margin:12px 0 8px;font-family:var(--font-display);font-size:13px;color:var(--brass);">Yard Storage (${state.train.yardCars.length} uncoupled)</h4>
    <div class="cards-grid" id="yard-grid" style="margin-bottom:16px;"></div>
    <h4 style="margin:12px 0 8px;font-family:var(--font-display);font-size:13px;color:var(--brass);">Cars For Sale at ${station.name}</h4>
    <div class="cards-grid" id="buy-cars-grid"></div>
  `;

  const strip = panel.querySelector('#consist-strip')!;
  state.train.cars.forEach((car, idx) => {
    const tpl = CAR_TEMPLATES[car.type];
    const hpPct = Math.round((car.hp / Math.max(1, car.maxHp)) * 100);
    const tile = document.createElement('div');
    tile.className = `car-tile ${idx === 0 ? 'engine' : ''}`;
    tile.innerHTML = `
      <div class="car-tile-top">
        <strong>#${idx + 1} ${tpl.shortLabel}</strong>
        <span class="muted">${car.weight}t</span>
      </div>
      <div class="small" style="font-weight:600;">${car.name}</div>
      ${car.turretArc ? `<span class="tag tag-amber">Arc: ${car.turretArc}</span>` : ''}
      <div class="hp-bar"><div class="hp-bar-fill ${hpPct < 35 ? 'low' : hpPct < 70 ? 'mid' : ''}" style="width:${hpPct}%"></div></div>
      <div class="mono small muted">HP ${Math.round(car.hp)}/${car.maxHp}</div>
      ${
        idx > 0
          ? `<div style="display:flex;gap:4px;flex-wrap:wrap;margin-top:4px;">
               ${idx > 1 ? `<button class="btn btn-sm" data-move-left="${car.id}" title="Move forward">←</button>` : ''}
               ${idx < state.train.cars.length - 1 ? `<button class="btn btn-sm" data-move-right="${car.id}" title="Move aft">→</button>` : ''}
               ${car.type === 'gun' ? `<button class="btn btn-sm" data-toggle-arc="${car.id}" title="Switch Broadside/Rear turret">Arc</button>` : ''}
               <button class="btn btn-sm" data-store-yard="${car.id}">Yard</button>
               <button class="btn btn-sm btn-danger" data-sell-car="${car.id}">Sell ${tpl.sellValue}</button>
             </div>`
          : '<div class="small muted">Locomotive (Fwd Gun)</div>'
      }
    `;
    tile.querySelector('[data-move-left]')?.addEventListener('click', () => {
      refitReorderCar(state, car.id, -1);
      cb.onStateChanged();
    });
    tile.querySelector('[data-move-right]')?.addEventListener('click', () => {
      refitReorderCar(state, car.id, 1);
      cb.onStateChanged();
    });
    tile.querySelector('[data-toggle-arc]')?.addEventListener('click', () => {
      refitToggleGunArc(state, car.id);
      cb.onStateChanged(`${car.name} turret mount switched to ${car.turretArc?.toUpperCase()}.`);
    });
    tile.querySelector('[data-store-yard]')?.addEventListener('click', () => {
      refitStoreInYard(state, car.id);
      cb.onStateChanged(`Left ${car.name} in the depot yard.`);
    });
    tile.querySelector('[data-sell-car]')?.addEventListener('click', () => {
      const res = sellCarInPort(state, car.id, false);
      cb.onStateChanged(res.ok ? `Sold ${car.name}.` : res.reason);
    });
    strip.appendChild(tile);
  });

  const yardGrid = panel.querySelector('#yard-grid')!;
  if (state.train.yardCars.length === 0) {
    yardGrid.innerHTML = '<p class="small muted">No cars stored in the yard.</p>';
  } else {
    for (const car of state.train.yardCars) {
      const tpl = CAR_TEMPLATES[car.type];
      const card = document.createElement('div');
      card.className = 'item-card';
      card.innerHTML = `
        <div class="item-card-row">
          <strong>${car.name}</strong>
          <span class="tag">${car.weight}t</span>
        </div>
        <div class="small muted">${tpl.description}</div>
        <div style="display:flex;gap:6px;">
          <button class="btn btn-sm btn-patina" data-couple="${car.id}">Couple</button>
          <button class="btn btn-sm btn-danger" data-sell-yard="${car.id}">Sell (${tpl.sellValue})</button>
        </div>
      `;
      card.querySelector('[data-couple]')?.addEventListener('click', () => {
        const res = refitCoupleFromYard(state, car.id);
        cb.onStateChanged(res.ok ? `Coupled ${car.name} onto train.` : res.reason);
      });
      card.querySelector('[data-sell-yard]')?.addEventListener('click', () => {
        const res = sellCarInPort(state, car.id, true);
        cb.onStateChanged(res.ok ? `Sold ${car.name} from yard.` : res.reason);
      });
      yardGrid.appendChild(card);
    }
  }

  const buyGrid = panel.querySelector('#buy-cars-grid')!;
  for (const carType of station.availableCars) {
    const tpl = CAR_TEMPLATES[carType];
    const card = document.createElement('div');
    card.className = 'item-card';
    card.innerHTML = `
      <div class="item-card-row">
        <strong>${tpl.name}</strong>
        <span class="tag">${tpl.weight}t · ${tpl.baseHp} HP</span>
      </div>
      <div class="small muted">${tpl.description}</div>
      <div class="item-card-row">
        <span class="mono" style="color:var(--brass-bright);">${tpl.cost} scrip</span>
        <button class="btn btn-sm btn-primary" data-buy-car="${carType}">Buy Car</button>
      </div>
    `;
    card.querySelector('[data-buy-car]')?.addEventListener('click', () => {
      const res = buyCarInPort(state, carType);
      cb.onStateChanged(res.ok ? `Purchased ${tpl.name}!` : res.reason);
    });
    buyGrid.appendChild(card);
  }
}

function renderCrewTab(
  panel: HTMLElement,
  state: GameState,
  station: ReturnType<typeof getStation>,
  cb: PortCallbacks,
): void {
  const starving = state.supplies.food <= 0;
  panel.innerHTML = `
    <div class="plate-header">
      <div>
        <h3 class="plate-title">Ship's Roster & Hiring Hall</h3>
        <p class="plate-subtitle">Skill, morale, fatigue, and wounds decide turret output and repairs. Death is permanent.</p>
      </div>
    </div>
    <h4 style="margin:0 0 8px;font-family:var(--font-display);font-size:13px;color:var(--brass);">Your Crew</h4>
    <div class="cards-grid" id="crew-roster-grid" style="margin-bottom:16px;"></div>
    <h4 style="margin:12px 0 8px;font-family:var(--font-display);font-size:13px;color:var(--brass);">Hiring Hall at ${station.name}</h4>
    <div class="cards-grid" id="hiring-grid"></div>
  `;

  const roster = panel.querySelector('#crew-roster-grid')!;
  for (const member of state.crew) {
    const role = CREW_ROLES[member.role];
    const trait = CREW_TRAITS[member.traitId];
    const eff = Math.round(getCrewBaseEfficiency(member, starving) * 100);
    const gunEff = Math.round(getCrewGunEfficiency(member, starving) * 100);
    const card = document.createElement('div');
    card.className = 'item-card';
    card.style.opacity = member.alive ? '1' : '0.45';
    card.innerHTML = `
      <div class="item-card-row">
        <strong>${member.name}</strong>
        <span class="tag ${member.alive ? 'tag-amber' : 'tag-rust'}">${member.alive ? `${role.label} R${member.rank}` : 'KIA'}</span>
      </div>
      <div class="small" style="color:var(--brass-bright);">${trait.name}: <span class="muted">${trait.description}</span></div>
      <div class="mono small">HP ${Math.round(member.hp)}/${member.maxHp} · Morale ${Math.round(member.morale)}% · Fatigue ${Math.round(member.fatigue)}%</div>
      <div class="mono small muted">Efficiency: ${eff}% · Gunnery: ${gunEff}%</div>
    `;
    roster.appendChild(card);
  }

  const hireGrid = panel.querySelector('#hiring-grid')!;
  if (station.hiringPool.length === 0) {
    hireGrid.innerHTML = '<p class="small muted">Hiring hall is empty right now.</p>';
    return;
  }
  for (const recruit of station.hiringPool) {
    const role = CREW_ROLES[recruit.role];
    const trait = CREW_TRAITS[recruit.traitId];
    const card = document.createElement('div');
    card.className = 'item-card';
    card.innerHTML = `
      <div class="item-card-row">
        <strong>${recruit.name}</strong>
        <span class="tag tag-patina">${role.label} R${recruit.rank}</span>
      </div>
      <div class="small muted">${role.description}</div>
      <div class="small" style="color:var(--brass-bright);">${trait.name} — ${trait.description}</div>
      <div class="item-card-row">
        <span class="mono" style="color:var(--brass-bright);">${recruit.hireCost} scrip</span>
        <button class="btn btn-sm btn-primary" data-hire="${recruit.id}">Hire Hand</button>
      </div>
    `;
    card.querySelector('[data-hire]')?.addEventListener('click', () => {
      const res = hireCrewInPort(state, recruit.id);
      cb.onStateChanged(res.ok ? `${recruit.name} signed onto your manifest!` : res.reason);
    });
    hireGrid.appendChild(card);
  }
}

function renderMarketTab(
  panel: HTMLElement,
  state: GameState,
  station: ReturnType<typeof getStation>,
  cb: PortCallbacks,
): void {
  panel.innerHTML = `
    <div class="plate-header">
      <div>
        <h3 class="plate-title">Depot Market & Provisions</h3>
        <p class="plate-subtitle">Prices vary by port & faction standing. Buy low and haul to hungry forts.</p>
      </div>
    </div>
    <div class="cards-grid" id="market-grid"></div>
  `;

  const grid = panel.querySelector('#market-grid')!;
  for (const key of ['fuel', 'food', 'ammo', 'materials'] as CommodityType[]) {
    const def = COMMODITIES[key];
    const buyP = getBuyPrice(state, station, key);
    const sellP = getSellPrice(state, station, key);
    const card = document.createElement('div');
    card.className = 'item-card';
    card.innerHTML = `
      <div class="item-card-row">
        <strong>${def.name}</strong>
        <span class="tag">Stock: ${station.marketStock[key]} · You: ${state.supplies[key]}</span>
      </div>
      <div class="small muted">${def.description}</div>
      <div class="mono small">Buy: <strong>${buyP}</strong> scrip · Sell: <strong>${sellP}</strong> scrip</div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;">
        <button class="btn btn-sm btn-primary" data-buy="5">Buy +5 (${buyP * 5})</button>
        <button class="btn btn-sm" data-buy="15">Buy +15</button>
        <button class="btn btn-sm" data-sell="5">Sell -5</button>
      </div>
    `;
    card.querySelectorAll<HTMLButtonElement>('[data-buy]').forEach((b) => {
      b.addEventListener('click', () => {
        const res = buySupply(state, key, Number(b.dataset.buy));
        cb.onStateChanged(res.ok ? undefined : res.reason);
      });
    });
    card.querySelector('[data-sell]')?.addEventListener('click', () => {
      const res = sellSupply(state, key, 5);
      cb.onStateChanged(res.ok ? undefined : res.reason);
    });
    grid.appendChild(card);
  }
}

function renderUpgradesTab(panel: HTMLElement, state: GameState, cb: PortCallbacks): void {
  panel.innerHTML = `
    <div class="plate-header">
      <div>
        <h3 class="plate-title">Locomotive Engineering Works</h3>
        <p class="plate-subtitle">Four upgrade tracks powering pulling cap, barricade ramming, hull armor, and turret calibre</p>
      </div>
    </div>
    <div class="cards-grid" id="upgrades-grid"></div>
  `;

  const grid = panel.querySelector('#upgrades-grid')!;
  for (const track of ['boiler', 'cowcatcher', 'armor', 'turretCalibre'] as UpgradeTrack[]) {
    const def = UPGRADE_TRACKS[track];
    const curLevel = state.train.upgrades[track];
    const curDef = def.levels[curLevel - 1];
    const nextDef = getUpgradeNextLevel(state.train, track);
    const card = document.createElement('div');
    card.className = 'item-card';
    card.innerHTML = `
      <div class="item-card-row">
        <strong>${def.label}</strong>
        <span class="tag tag-amber">Lvl ${curLevel}/4</span>
      </div>
      <div class="small muted">${def.description}</div>
      <div class="small mono">Current: <strong>${curDef.name}</strong> (${curDef.summary})</div>
      ${
        nextDef
          ? `<div class="small" style="color:var(--patina);">Next: ${nextDef.name} — ${nextDef.summary}</div>
             <div class="item-card-row">
               <span class="mono small">${nextDef.cost} scrip + ${nextDef.materialsCost} mat</span>
               <button class="btn btn-sm btn-primary" data-upgrade="${track}">Install</button>
             </div>`
          : '<span class="tag tag-patina">MAX UPGRADE INSTALLED</span>'
      }
    `;
    card.querySelector('[data-upgrade]')?.addEventListener('click', () => {
      const res = upgradeEngineTrack(state, track);
      cb.onStateChanged(res.ok ? `Installed ${nextDef?.name}!` : res.reason);
    });
    grid.appendChild(card);
  }
}
