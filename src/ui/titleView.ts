import { META_UNLOCKS } from '../data/unlocks.ts';
import { loadMetaUnlocks, loadRunFromStorage } from '../sim/persistence.ts';

export interface TitleCallbacks {
  onNewRun: (unlockIds: string[]) => void;
  onContinueRun: () => void;
  onQuickSkirmish: () => void;
}

export function renderTitleView(cb: TitleCallbacks): HTMLElement {
  const container = document.createElement('main');
  container.className = 'main-shell';

  const meta = loadMetaUnlocks();
  const saved = loadRunFromStorage();
  const selectedUnlocks = new Set<string>(meta.unlockedIds);

  const hero = document.createElement('section');
  hero.className = 'title-hero';
  hero.innerHTML = `
    <div class="title-banner">
      <div class="title-kicker">FTL meets Highfleet · On the Rails of Railsea</div>
      <h1>WAR TRAIN</h1>
      <p class="title-lead">
        Captain an armored pirate train across a broken continent of endless rails.
        Chart stale rail maps, refit your consist, lead a mortal crew, and command
        real-time broadside battles from the command car.
      </p>
      <ul class="pillar-list">
        <li><strong>You are the Captain:</strong> Issue orders only — crew posts, gun targets, throttle, switches, and boarding.</li>
        <li><strong>The Train is Your Ship:</strong> 7 car types, 4 engine upgrades, weight vs. pulling power, and permanent car loss.</li>
        <li><strong>Every Route is a Gamble:</strong> Charts show old rumours. Buy surveys or face hidden blockades and downed bridges.</li>
        <li><strong>Naval Battles on Rails:</strong> Parallel rail-ships, rear chasers, forward interceptors, grappling lines, and prize capture.</li>
      </ul>
      <div class="title-actions">
        <button class="btn btn-primary" id="btn-new-run">Start New Voyage</button>
        ${saved ? `<button class="btn btn-patina" id="btn-continue-run">Continue Saved Run (Day ${saved.day})</button>` : ''}
        <button class="btn" id="btn-quick-skirmish">Play Combat Skirmish (Saltmarsh Ambush)</button>
      </div>
    </div>

    <aside class="plate">
      <div class="plate-header">
        <div>
          <h2 class="plate-title">Voyage Record & Meta-Unlocks</h2>
          <p class="plate-subtitle">Unlocks carry over into future trains</p>
        </div>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px;">
        <span class="tag">Runs: ${meta.completedRuns}</span>
        <span class="tag tag-patina">Contracts: ${meta.totalContractsCompleted}</span>
        <span class="tag tag-amber">Battles Won: ${meta.totalBattlesWon}</span>
      </div>
      <div style="display:grid;gap:10px;" id="meta-unlocks-list"></div>
    </aside>
  `;

  const listEl = hero.querySelector('#meta-unlocks-list')!;
  for (const def of META_UNLOCKS) {
    const isUnlocked = meta.unlockedIds.includes(def.id);
    const card = document.createElement('div');
    card.className = 'item-card';
    card.innerHTML = `
      <div class="item-card-row">
        <strong>${def.name}</strong>
        <span class="tag ${isUnlocked ? 'tag-patina' : ''}">${isUnlocked ? 'Unlocked' : 'Locked'}</span>
      </div>
      <div class="small muted">${def.description}</div>
      <div class="item-card-row small">
        <span class="muted">${isUnlocked ? 'Active on next new voyage' : def.requirementText}</span>
        ${
          isUnlocked
            ? `<label style="display:flex;align-items:center;gap:5px;cursor:pointer;">
                 <input type="checkbox" checked data-unlock="${def.id}" /> Equip
               </label>`
            : ''
        }
      </div>
    `;
    const cbInput = card.querySelector('input[type="checkbox"]') as HTMLInputElement | null;
    cbInput?.addEventListener('change', () => {
      if (cbInput.checked) selectedUnlocks.add(def.id);
      else selectedUnlocks.delete(def.id);
    });
    listEl.appendChild(card);
  }

  hero.querySelector('#btn-new-run')?.addEventListener('click', () => {
    cb.onNewRun([...selectedUnlocks]);
  });
  hero.querySelector('#btn-continue-run')?.addEventListener('click', cb.onContinueRun);
  hero.querySelector('#btn-quick-skirmish')?.addEventListener('click', cb.onQuickSkirmish);

  container.appendChild(hero);
  return container;
}
