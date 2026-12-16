import { getStation } from '../sim/mapGen.ts';
import type { GameState } from '../sim/types.ts';

export interface TravelEncounterCallbacks {
  onAdvanceDay: () => void;
  onResolveChoice: (choiceId: string) => void;
}

export function renderTravelOrEncounterView(
  state: GameState,
  cb: TravelEncounterCallbacks,
): HTMLElement {
  const main = document.createElement('main');
  main.className = 'main-shell';

  const shell = document.createElement('section');
  shell.className = 'plate encounter-shell';

  if (state.screen === 'encounter' && state.activeEncounter) {
    const enc = state.activeEncounter;
    shell.innerHTML = `
      <div class="plate-header">
        <div>
          <h2 class="plate-title">${enc.title}</h2>
          <p class="plate-subtitle">${enc.subtitle}</p>
        </div>
        <span class="tag ${enc.kind === 'raider_ambush' ? 'tag-rust' : 'tag-amber'}">${enc.kind.replace('_', ' ')}</span>
      </div>
      <p style="font-size:16px;margin:0 0 12px;">${enc.description}</p>
      <div class="choice-list" id="encounter-choices"></div>
    `;

    const list = shell.querySelector('#encounter-choices')!;
    for (const ch of enc.choices) {
      const btn = document.createElement('button');
      btn.className = `choice-btn ${ch.riskTag === 'combat' ? 'combat' : ''}`;
      btn.id = `choice-${ch.id}`;
      btn.disabled = Boolean(ch.disabled);
      btn.innerHTML = `
        <div class="item-card-row">
          <strong>${ch.label}</strong>
          <span class="tag ${
            ch.riskTag === 'combat'
              ? 'tag-rust'
              : ch.riskTag === 'high'
                ? 'tag-rust'
                : ch.riskTag === 'moderate'
                  ? 'tag-amber'
                  : 'tag-patina'
          }">${ch.riskTag}</span>
        </div>
        <div class="small muted">${ch.disabled && ch.disabledReason ? `Blocked: ${ch.disabledReason}` : ch.description}</div>
      `;
      btn.addEventListener('click', () => cb.onResolveChoice(ch.id));
      list.appendChild(btn);
    }
  } else if (state.activeJourney) {
    const j = state.activeJourney;
    const fromSt = getStation(state.map, j.originStationId);
    const nextSt = getStation(state.map, j.targetStationId);
    const finalSt = getStation(state.map, j.finalDestinationId);
    const pct = Math.min(100, Math.round((j.daysElapsedOnEdge / Math.max(1, j.totalDaysOnEdge)) * 100));

    shell.innerHTML = `
      <div class="plate-header">
        <div>
          <h2 class="plate-title">Under Steam: ${fromSt.name} → ${nextSt.name}</h2>
          <p class="plate-subtitle">Leg ${j.currentEdgeIndex + 1}/${j.edgeIds.length} · Final Destination: ${finalSt.name}</p>
        </div>
        <span class="tag tag-amber">Day ${j.daysElapsedOnEdge} / ${j.totalDaysOnEdge}</span>
      </div>

      <div class="hp-bar" style="height:12px;margin-bottom:16px;">
        <div class="hp-bar-fill" style="width:${pct}%"></div>
      </div>

      <div style="display:flex;gap:10px;align-items:center;margin-bottom:16px;">
        <button class="btn btn-primary" id="btn-advance-day">Steam Ahead (+1 Day) →</button>
        <span class="small muted">Press to advance the voyage along the rails and watch for obstacles or raiders.</span>
      </div>

      <div class="log-feed">
        ${state.log
          .slice(0, 10)
          .map((line) => `<div class="log-entry">${line}</div>`)
          .join('')}
      </div>
    `;

    shell.querySelector('#btn-advance-day')?.addEventListener('click', cb.onAdvanceDay);
  }

  main.appendChild(shell);
  return main;
}
