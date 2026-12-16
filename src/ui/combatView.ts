import { CAR_TEMPLATES } from '../data/cars.ts';
import { CREW_ROLES } from '../data/crew.ts';
import {
  renderCombatCanvas,
  type CombatCanvasHitboxes,
} from '../render/combatCanvas.ts';
import { sound } from '../render/audio.ts';
import {
  canBoardEnemy,
  getEnemyHpSummary,
  isEnemyInTurretArc,
  orderCrewToPost,
  orderLaunchBoarding,
  orderSetSwitch,
  orderSetThrottle,
  orderSetTurretTarget,
  orderToggleFlee,
  orderTogglePause,
  orderSetTimeScale,
} from '../sim/combat.ts';
import { getCrewGunEfficiency } from '../sim/crew.ts';
import { makeRng, syncRng } from '../sim/game.ts';
import { computeGunOutput, getTrainStats } from '../sim/train.ts';
import type { GameState, SwitchChoice, ThrottleLevel } from '../sim/types.ts';

export interface CombatViewController {
  element: HTMLElement;
  refreshCanvas: () => void;
  refreshHud: () => void;
}

export function createCombatView(
  state: GameState,
  onConclude: () => void,
): CombatViewController {
  const main = document.createElement('main');
  main.className = 'main-shell combat-shell';

  let selectedCrewId: string | null = state.crew.find((c) => c.alive)?.id ?? null;
  let selectedTurretCarId: string | null = state.combat?.turrets[0]?.carId ?? null;
  let latestHitboxes: CombatCanvasHitboxes = { playerCars: [], couplings: [], enemies: [] };

  const topbar = document.createElement('section');
  topbar.className = 'combat-topbar';

  const canvasWrap = document.createElement('div');
  canvasWrap.className = 'combat-canvas-wrap';
  const canvas = document.createElement('canvas');
  canvas.id = 'combat-canvas';
  canvas.width = 1040;
  canvas.height = 325;
  const pauseBanner = document.createElement('div');
  pauseBanner.className = 'pause-banner';
  pauseBanner.id = 'combat-pause-banner';
  pauseBanner.textContent = 'TACTICAL PAUSE — ISSUE ORDERS · PRESS SPACE TO ENGAGE';
  canvasWrap.appendChild(canvas);
  canvasWrap.appendChild(pauseBanner);

  const outcomeBar = document.createElement('div');
  outcomeBar.id = 'combat-outcome-bar';

  const controlsGrid = document.createElement('section');
  controlsGrid.className = 'combat-controls-grid';

  const turretsPanel = document.createElement('div');
  turretsPanel.className = 'plate';
  const crewPanel = document.createElement('div');
  crewPanel.className = 'plate';
  const enemyLogPanel = document.createElement('div');
  enemyLogPanel.className = 'plate';

  controlsGrid.appendChild(turretsPanel);
  controlsGrid.appendChild(crewPanel);
  controlsGrid.appendChild(enemyLogPanel);

  main.appendChild(topbar);
  main.appendChild(outcomeBar);
  main.appendChild(canvasWrap);
  main.appendChild(controlsGrid);

  // Canvas direct order interaction: click player car -> send selected crew there; click coupling -> hold coupling; click enemy -> target with selected turret!
  canvas.addEventListener('click', (e) => {
    const combat = state.combat;
    if (!combat || combat.outcome !== 'ongoing') return;
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const y = ((e.clientY - rect.top) / rect.height) * canvas.height;

    // 1. Check enemy click -> assign selected turret target
    for (const eh of latestHitboxes.enemies) {
      if (x >= eh.x && x <= eh.x + eh.w && y >= eh.y && y <= eh.y + eh.h) {
        if (selectedTurretCarId) {
          orderSetTurretTarget(combat, selectedTurretCarId, eh.enemyId);
          sound.playSwitch();
          refreshHud();
          refreshCanvas();
        }
        return;
      }
    }

    // 2. Check coupling click -> order selected crew to hold coupling
    for (const ch of latestHitboxes.couplings) {
      if (Math.hypot(x - ch.x, y - ch.y) <= ch.r + 4) {
        if (selectedCrewId) {
          orderCrewToPost(state, selectedCrewId, ch.couplingIndex + 1, 'coupling', ch.couplingIndex);
          sound.playSwitch();
          refreshHud();
          refreshCanvas();
        }
        return;
      }
    }

    // 3. Check player car click -> select turret or move selected crew there
    for (const ph of latestHitboxes.playerCars) {
      if (x >= ph.x && x <= ph.x + ph.w && y >= ph.y && y <= ph.y + ph.h) {
        const car = state.train.cars[ph.carIndex];
        if (car.turretArc) selectedTurretCarId = car.id;
        if (selectedCrewId) {
          const post = car.turretArc ? 'turret' : 'car';
          orderCrewToPost(state, selectedCrewId, ph.carIndex, post, null);
          sound.playSwitch();
        }
        refreshHud();
        refreshCanvas();
        return;
      }
    }
  });

  const refreshCanvas = () => {
    const combat = state.combat;
    if (!combat) return;
    latestHitboxes = renderCombatCanvas(canvas, state, selectedCrewId, selectedTurretCarId);
    pauseBanner.style.display = combat.paused && combat.outcome === 'ongoing' ? 'block' : 'none';
  };

  const refreshHud = () => {
    const combat = state.combat;
    if (!combat) return;
    const stats = getTrainStats(state.train);
    const starving = state.supplies.food <= 0;

    // Topbar: Pause, Speed, Throttle, Track Switch, Flee
    topbar.innerHTML = `
      <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
        <button class="btn ${combat.paused ? 'btn-primary' : ''}" id="btn-combat-pause">
          ${combat.paused ? '▶ RESUME (Space)' : '❚❚ PAUSE (Space)'}
        </button>
        ${([0.5, 1, 2] as const)
          .map(
            (s) =>
              `<button class="btn btn-sm ${combat.timeScale === s ? 'btn-active' : ''}" data-scale="${s}">${s}x</button>`,
          )
          .join('')}
      </div>

      <div style="display:flex;gap:5px;align-items:center;flex-wrap:wrap;">
        <span class="mono small muted">STEAM:</span>
        ${(['reverse', 'slow', 'cruise', 'full_steam'] as ThrottleLevel[])
          .map(
            (t) =>
              `<button class="btn btn-sm ${combat.playerThrottle === t ? 'btn-active' : ''}" data-throttle="${t}">${
                t === 'full_steam' ? 'FULL STEAM' : t.toUpperCase()
              }</button>`,
          )
          .join('')}
        <span class="tag ${combat.boilerHeat > 80 ? 'tag-rust' : ''}">Heat ${Math.round(combat.boilerHeat)}%</span>
      </div>

      <div style="display:flex;gap:5px;align-items:center;flex-wrap:wrap;">
        <span class="mono small muted">NEXT SWITCH (${Math.max(0, Math.round(combat.nextSwitchDistance - combat.distanceTraveled))}m):</span>
        ${(['left', 'straight', 'right'] as SwitchChoice[])
          .map(
            (sw) =>
              `<button class="btn btn-sm ${combat.upcomingSwitch === sw ? 'btn-active' : ''}" data-switch="${sw}">${
                sw === 'left' ? '↖ L1' : sw === 'straight' ? '→ Hold' : '↙ L3'
              }</button>`,
          )
          .join('')}
        <button class="btn btn-sm ${combat.isFleeing ? 'btn-danger' : ''}" id="btn-combat-flee">
          ${combat.isFleeing ? `Fleeing ${Math.round(combat.fleeProgress)}%` : 'Disengage'}
        </button>
      </div>
    `;

    topbar.querySelector('#btn-combat-pause')?.addEventListener('click', () => {
      orderTogglePause(combat);
      sound.playBell();
      refreshHud();
      refreshCanvas();
    });
    topbar.querySelectorAll<HTMLButtonElement>('[data-scale]').forEach((b) => {
      b.addEventListener('click', () => {
        orderSetTimeScale(combat, Number(b.dataset.scale) as 0.5 | 1 | 2);
        refreshHud();
      });
    });
    topbar.querySelectorAll<HTMLButtonElement>('[data-throttle]').forEach((b) => {
      b.addEventListener('click', () => {
        orderSetThrottle(combat, b.dataset.throttle as ThrottleLevel);
        sound.playSwitch();
        refreshHud();
      });
    });
    topbar.querySelectorAll<HTMLButtonElement>('[data-switch]').forEach((b) => {
      b.addEventListener('click', () => {
        orderSetSwitch(combat, b.dataset.switch as SwitchChoice);
        sound.playSwitch();
        refreshHud();
        refreshCanvas();
      });
    });
    topbar.querySelector('#btn-combat-flee')?.addEventListener('click', () => {
      orderToggleFlee(combat);
      sound.playBell();
      refreshHud();
    });

    // Outcome Banner
    if (combat.outcome !== 'ongoing') {
      const title =
        combat.outcome === 'victory'
          ? 'VICTORY ON THE RAILS!'
          : combat.outcome === 'fled'
            ? 'DISENGAGED & ESCAPED'
            : 'TRAIN WRECKED — DEFEAT';
      const loot = combat.lootCollected;
      outcomeBar.innerHTML = `
        <div class="plate" style="border-color:${combat.outcome === 'defeat' ? 'var(--rust)' : 'var(--patina)'};display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;">
          <div>
            <h3 class="plate-title">${title}</h3>
            <div class="small muted">
              Loot: +${loot.scrip} scrip · +${loot.ammo} ammo · +${loot.fuel} fuel · +${loot.materials} mat
              ${loot.prizeCars.length > 0 ? ` · Prize Car(s): <strong>${loot.prizeCars.join(', ').toUpperCase()}</strong>` : ''}
              ${combat.munitionsLost > 0 ? ` · Munitions cooked off: ${combat.munitionsLost}` : ''}
              ${combat.crewCasualties.length > 0 ? ` · KIA: ${combat.crewCasualties.join(', ')}` : ''}
            </div>
          </div>
          <button class="btn btn-primary" id="btn-conclude-combat">
            ${combat.skirmishOnly ? 'Return to Title' : combat.outcome === 'defeat' ? 'View Run Summary' : 'Continue Voyage →'}
          </button>
        </div>
      `;
      outcomeBar.querySelector('#btn-conclude-combat')?.addEventListener('click', onConclude);
    } else {
      outcomeBar.innerHTML = '';
    }

    // Panel 1: Turret & Fire Control
    const activeEnemies = combat.enemies.filter((e) => !e.destroyed && !e.fled);
    turretsPanel.innerHTML = `
      <div class="plate-header">
        <div>
          <h3 class="plate-title">Turrets & Fire Control</h3>
          <p class="plate-subtitle">Output = Crew Eff × Calibre (${stats.calibreMultiplier}x) × Ammo (${state.supplies.ammo})</p>
        </div>
      </div>
      <div style="display:grid;gap:8px;" id="turret-list"></div>
    `;
    const turretList = turretsPanel.querySelector('#turret-list')!;
    for (const t of combat.turrets) {
      const car = state.train.cars[t.carIndex];
      const gunnerUnit = combat.crewUnits.find(
        (u) => u.carIndex === t.carIndex && u.moveProgress === 0 && u.post === 'turret',
      );
      const gunner = gunnerUnit ? state.crew.find((c) => c.id === gunnerUnit.crewId && c.alive) : null;
      const out = gunner
        ? computeGunOutput(getCrewGunEfficiency(gunner, starving), stats.calibreMultiplier, state.supplies.ammo > 0)
        : 0;

      const card = document.createElement('div');
      card.className = 'item-card';
      card.style.borderColor = t.carId === selectedTurretCarId ? 'var(--brass-bright)' : '';
      card.innerHTML = `
        <div class="item-card-row">
          <strong>#${t.carIndex + 1} ${car.name} (${t.arc.toUpperCase()})</strong>
          <span class="tag ${gunner ? 'tag-patina' : 'tag-rust'}">${gunner ? `${gunner.name} · ${out.toFixed(1)}x` : 'EMPTY'}</span>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
          <select class="btn btn-sm" data-turret-target="${t.carId}" style="flex:1;">
            <option value="">Auto-Target in Arc</option>
            ${activeEnemies
              .map((en) => {
                const inArc = isEnemyInTurretArc(t.arc, en, combat.playerLane);
                return `<option value="${en.id}" ${t.targetEnemyId === en.id ? 'selected' : ''}>${en.name} (${inArc ? 'IN ARC' : 'out of arc'})</option>`;
              })
              .join('')}
          </select>
          <button class="btn btn-sm btn-primary" data-assign-selected="${t.carIndex}" ${!selectedCrewId ? 'disabled' : ''}>
            Man w/ Selected
          </button>
        </div>
      `;
      card.addEventListener('click', (ev) => {
        if ((ev.target as HTMLElement).tagName === 'SELECT' || (ev.target as HTMLElement).tagName === 'BUTTON') return;
        selectedTurretCarId = t.carId;
        refreshHud();
        refreshCanvas();
      });
      card.querySelector<HTMLSelectElement>('[data-turret-target]')?.addEventListener('change', (ev) => {
        const val = (ev.target as HTMLSelectElement).value;
        orderSetTurretTarget(combat, t.carId, val || null);
        refreshHud();
        refreshCanvas();
      });
      card.querySelector('[data-assign-selected]')?.addEventListener('click', () => {
        if (!selectedCrewId) return;
        orderCrewToPost(state, selectedCrewId, t.carIndex, 'turret', null);
        sound.playSwitch();
        refreshHud();
        refreshCanvas();
      });
      turretList.appendChild(card);
    }

    // Panel 2: Crew & Car / Coupling Orders
    crewPanel.innerHTML = `
      <div class="plate-header">
        <div>
          <h3 class="plate-title">Crew & Boarding Defense</h3>
          <p class="plate-subtitle">Select a hand, then order them to a Car, Turret, or Coupling</p>
        </div>
        ${combat.boarders.length > 0 ? `<span class="tag tag-rust">${combat.boarders.length} BOARDERS ABOARD!</span>` : ''}
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:6px;margin-bottom:10px;" id="combat-crew-grid"></div>
      <div style="display:flex;gap:5px;flex-wrap:wrap;" id="car-order-buttons"></div>
    `;
    const crewGrid = crewPanel.querySelector('#combat-crew-grid')!;
    for (const member of state.crew) {
      const unit = combat.crewUnits.find((u) => u.crewId === member.id);
      const pill = document.createElement('div');
      pill.className = `crew-pill ${member.id === selectedCrewId ? 'selected' : ''} ${!member.alive ? 'dead' : ''}`;
      const loc = unit
        ? unit.moveProgress > 0
          ? `Moving → #${unit.targetCarIndex + 1}`
          : unit.post === 'turret'
            ? `Turret #${unit.carIndex + 1}`
            : unit.post === 'coupling' && unit.targetCouplingIndex !== null
              ? `Holding C${unit.targetCouplingIndex + 1}-${unit.targetCouplingIndex + 2}`
              : `Car #${unit.carIndex + 1} Deck`
        : 'KIA';
      pill.innerHTML = `
        <div class="item-card-row small">
          <strong>${member.name}</strong>
          <span class="tag">${CREW_ROLES[member.role].shortLabel}</span>
        </div>
        <div class="mono small muted">HP ${Math.round(member.hp)}/${member.maxHp} · ${loc}</div>
      `;
      if (member.alive) {
        pill.addEventListener('click', () => {
          selectedCrewId = member.id;
          refreshHud();
          refreshCanvas();
        });
      }
      crewGrid.appendChild(pill);
    }

    const orderBtns = crewPanel.querySelector('#car-order-buttons')!;
    state.train.cars.forEach((car, idx) => {
      const hasBoarder = combat.boarders.some((b) => b.carIndex === idx);
      const b = document.createElement('button');
      b.className = `btn btn-sm ${hasBoarder ? 'btn-danger' : ''}`;
      b.disabled = !selectedCrewId || (car.hp <= 0 && idx > 0);
      b.textContent = `Car #${idx + 1} ${CAR_TEMPLATES[car.type].shortLabel}${hasBoarder ? ' (!)' : car.fireIntensity > 0 ? ' 🔥' : ''}`;
      b.addEventListener('click', () => {
        if (!selectedCrewId) return;
        orderCrewToPost(state, selectedCrewId, idx, 'car', null);
        sound.playSwitch();
        refreshHud();
        refreshCanvas();
      });
      orderBtns.appendChild(b);

      if (idx < state.train.cars.length - 1) {
        const cbBtn = document.createElement('button');
        cbBtn.className = 'btn btn-sm';
        cbBtn.disabled = !selectedCrewId;
        cbBtn.textContent = `Hold C${idx + 1}-${idx + 2}`;
        cbBtn.title = `Order selected crew to defend the coupling between Car #${idx + 1} and Car #${idx + 2}`;
        cbBtn.addEventListener('click', () => {
          if (!selectedCrewId) return;
          orderCrewToPost(state, selectedCrewId, idx + 1, 'coupling', idx);
          sound.playSwitch();
          refreshHud();
          refreshCanvas();
        });
        orderBtns.appendChild(cbBtn);
      }
    });

    // Panel 3: Enemy Vessels (Boarding!) & Captain's Log
    enemyLogPanel.innerHTML = `
      <div class="plate-header">
        <h3 class="plate-title">Enemy Rail-Vessels & Log</h3>
      </div>
      <div style="display:grid;gap:8px;margin-bottom:10px;" id="enemy-cards"></div>
      <div class="log-feed" id="combat-log-feed">
        ${combat.log
          .slice(0, 14)
          .map((l) => `<div class="log-entry ${l.severity}">[${l.time.toFixed(0)}s] ${l.text}</div>`)
          .join('')}
      </div>
    `;

    const enemyCards = enemyLogPanel.querySelector('#enemy-cards')!;
    for (const enemy of combat.enemies) {
      const hp = getEnemyHpSummary(enemy);
      const boardCheck = canBoardEnemy(combat, enemy.id);
      const card = document.createElement('div');
      card.className = 'item-card';
      card.innerHTML = `
        <div class="item-card-row small">
          <strong>${enemy.name}</strong>
          <span class="tag ${enemy.destroyed ? 'tag-patina' : enemy.surrenderedOrCrippled ? 'tag-amber' : 'tag-rust'}">
            ${enemy.destroyed ? (enemy.boardedByPlayer ? 'CAPTURED' : 'WRECKED') : enemy.fled ? 'DROPPED BACK' : `${enemy.role.toUpperCase()} · L${enemy.lane + 1}`}
          </span>
        </div>
        <div class="mono small muted">Hull ${Math.round(hp.hp)}/${hp.maxHp} · Crew ${enemy.crewCount} · Rel ${Math.round(enemy.relX)}m</div>
        ${
          !enemy.destroyed && !enemy.fled
            ? `<button class="btn btn-sm ${boardCheck.ok ? 'btn-primary' : ''}" data-board="${enemy.id}" ${boardCheck.ok ? '' : 'disabled'} title="${boardCheck.reason ?? 'Send boarding party to capture loot & a prize car!'}">
                 ${boardCheck.ok ? '⚔ Launch Boarding Party (Capture Prize!)' : `Board: ${boardCheck.reason}`}
               </button>`
            : ''
        }
      `;
      card.querySelector('[data-board]')?.addEventListener('click', () => {
        const rng = makeRng(state);
        orderLaunchBoarding(state, enemy.id, rng);
        syncRng(state, rng);
        sound.playBell();
        refreshHud();
        refreshCanvas();
      });
      enemyCards.appendChild(card);
    }
  };

  refreshHud();
  refreshCanvas();

  return {
    element: main,
    refreshCanvas,
    refreshHud,
  };
}
