import { CAR_TEMPLATES } from '../data/cars.ts';
import { META_UNLOCKS } from '../data/unlocks.ts';
import { claimPrizeCar } from '../sim/game.ts';
import { loadMetaUnlocks } from '../sim/persistence.ts';
import type { GameState } from '../sim/types.ts';

export function renderArrivalView(
  state: GameState,
  onEnterPort: () => void,
  onChanged: () => void,
): HTMLElement {
  const main = document.createElement('main');
  main.className = 'main-shell';

  const report = state.arrivalReport;
  const panel = document.createElement('section');
  panel.className = 'plate encounter-shell';

  panel.innerHTML = `
    <div class="plate-header">
      <div>
        <h2 class="plate-title">Arrived at ${report?.stationName ?? 'Port'}</h2>
        <p class="plate-subtitle">Contract settlement & captured rail-ship prizes</p>
      </div>
      <button class="btn btn-primary" id="btn-enter-port">Dock at Port →</button>
    </div>

    ${
      report && report.contractSettlements.length > 0
        ? `<h3 style="font-family:var(--font-display);font-size:14px;color:var(--brass);margin:8px 0;">Contracts Settled</h3>
           <div style="display:grid;gap:8px;margin-bottom:16px;">
             ${report.contractSettlements
               .map(
                 (s) => `
                   <div class="item-card">
                     <div class="item-card-row">
                       <strong>${s.title}</strong>
                       <span class="tag ${s.status === 'delivered' ? 'tag-patina' : s.status === 'failed' ? 'tag-rust' : 'tag-amber'}">${s.status}</span>
                     </div>
                     <div class="mono small">
                       Delivered: ${s.deliveredUnits}/${s.expectedUnits} · Earned <strong>+${s.scripEarned} scrip</strong> · Rep ${s.repDelta >= 0 ? '+' : ''}${s.repDelta}
                     </div>
                   </div>
                 `,
               )
               .join('')}
           </div>`
        : ''
    }

    <div id="prize-cars-section"></div>
  `;

  const prizeSection = panel.querySelector('#prize-cars-section')!;
  if (state.pendingPrizeCars.length > 0) {
    prizeSection.innerHTML = `<h3 style="font-family:var(--font-display);font-size:14px;color:var(--brass);margin:8px 0;">Captured Prize Cars (${state.pendingPrizeCars.length})</h3>`;
    const grid = document.createElement('div');
    grid.className = 'cards-grid';
    state.pendingPrizeCars.forEach((carType, idx) => {
      const tpl = CAR_TEMPLATES[carType];
      const card = document.createElement('div');
      card.className = 'item-card';
      card.innerHTML = `
        <div class="item-card-row">
          <strong>${tpl.name}</strong>
          <span class="tag tag-patina">${tpl.weight}t</span>
        </div>
        <div class="small muted">${tpl.description}</div>
        <div style="display:flex;gap:8px;">
          <button class="btn btn-sm btn-patina" data-keep="${idx}">Keep (Train / Yard)</button>
          <button class="btn btn-sm btn-primary" data-sell="${idx}">Auction (${tpl.sellValue} scrip)</button>
        </div>
      `;
      card.querySelector('[data-keep]')?.addEventListener('click', () => {
        claimPrizeCar(state, idx, false);
        onChanged();
      });
      card.querySelector('[data-sell]')?.addEventListener('click', () => {
        claimPrizeCar(state, idx, true);
        onChanged();
      });
      grid.appendChild(card);
    });
    prizeSection.appendChild(grid);
  }

  panel.querySelector('#btn-enter-port')?.addEventListener('click', onEnterPort);
  main.appendChild(panel);
  return main;
}

export function renderRunOverView(state: GameState, onReturnTitle: () => void): HTMLElement {
  const main = document.createElement('main');
  main.className = 'main-shell';

  const meta = loadMetaUnlocks();
  const panel = document.createElement('section');
  panel.className = 'plate encounter-shell';
  panel.style.borderColor = 'var(--rust)';

  panel.innerHTML = `
    <div class="plate-header">
      <div>
        <h2 class="plate-title">Voyage Ended — Train Lost</h2>
        <p class="plate-subtitle">${state.runOverReason ?? 'The endless rails claimed another hull.'}</p>
      </div>
      <span class="tag tag-rust">Day ${state.day}</span>
    </div>

    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px;margin-bottom:16px;">
      <div class="item-card"><span class="small muted">Contracts</span><strong class="mono">${state.stats.contractsCompleted}</strong></div>
      <div class="item-card"><span class="small muted">Battles Won</span><strong class="mono">${state.stats.battlesWon}</strong></div>
      <div class="item-card"><span class="small muted">Ships Boarded</span><strong class="mono">${state.stats.enemiesBoarded}</strong></div>
      <div class="item-card"><span class="small muted">Crew Lost</span><strong class="mono">${state.stats.crewLost}</strong></div>
      <div class="item-card"><span class="small muted">Scrip Earned</span><strong class="mono">${state.stats.scripEarned}</strong></div>
    </div>

    <h3 style="font-family:var(--font-display);font-size:14px;color:var(--brass);margin:8px 0;">Carry-Over Meta-Unlocks</h3>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:18px;">
      ${META_UNLOCKS.map(
        (u) =>
          `<span class="tag ${meta.unlockedIds.includes(u.id) ? 'tag-patina' : ''}">${u.name}: ${meta.unlockedIds.includes(u.id) ? 'UNLOCKED' : 'locked'}</span>`,
      ).join('')}
    </div>

    <button class="btn btn-primary" id="btn-runover-title">Return to Command Menu (Launch Next Train)</button>
  `;

  panel.querySelector('#btn-runover-title')?.addEventListener('click', onReturnTitle);
  main.appendChild(panel);
  return main;
}
