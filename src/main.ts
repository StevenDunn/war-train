import { sound } from './render/audio.ts';
import { orderTogglePause, stepCombat } from './sim/combat.ts';
import {
  concludeCombat,
  createNewRun,
  createQuickSkirmishRun,
  makeRng,
  resolveEncounterChoice,
  settleArrivalAtStation,
  syncRng,
} from './sim/game.ts';
import {
  deserializeRun,
  loadRunFromStorage,
  saveRunToStorage,
  serializeRun,
} from './sim/persistence.ts';
import { advanceJourneyOneDay } from './sim/travel.ts';
import type { GameState } from './sim/types.ts';
import { createCombatView, type CombatViewController } from './ui/combatView.ts';
import { renderTravelOrEncounterView } from './ui/encounterView.ts';
import { renderHud } from './ui/hud.ts';
import { renderMapView } from './ui/mapView.ts';
import { renderPortView, type PortTab } from './ui/portView.ts';
import { renderArrivalView, renderRunOverView } from './ui/summaryView.ts';
import { renderTitleView } from './ui/titleView.ts';

class WarTrainApp {
  private root: HTMLElement;
  private state: GameState | null = null;
  private portTab: PortTab = 'contracts';
  private selectedMapStationId: string | null = null;
  private avoidDownedBridges = true;
  private combatController: CombatViewController | null = null;
  private rafId: number | null = null;
  private lastFrameTime = 0;
  private hudSyncAccum = 0;
  private toastTimer: number | null = null;

  constructor(root: HTMLElement) {
    this.root = root;
    window.addEventListener(
      'keydown',
      (e) => {
        if (e.code === 'Space' && this.state?.screen === 'combat' && this.state.combat) {
          const tag = (e.target as HTMLElement)?.tagName;
          if (tag === 'SELECT' || tag === 'INPUT' || tag === 'TEXTAREA') {
            return;
          }
          e.preventDefault();
          e.stopPropagation();
          if (document.activeElement instanceof HTMLElement) {
            document.activeElement.blur();
          }
          orderTogglePause(this.state.combat);
          sound.playBell();
          this.combatController?.refreshHud();
          this.combatController?.refreshCanvas();
        }
      },
      { capture: true },
    );
    window.addEventListener(
      'keyup',
      (e) => {
        if (e.code === 'Space' && this.state?.screen === 'combat') {
          e.preventDefault();
        }
      },
      { capture: true },
    );
    this.render();
  }

  private showToast(msg: string): void {
    document.querySelectorAll('.toast-bar').forEach((el) => el.remove());
    if (this.toastTimer) window.clearTimeout(this.toastTimer);
    const toast = document.createElement('div');
    toast.className = 'toast-bar';
    toast.textContent = msg;
    document.body.appendChild(toast);
    this.toastTimer = window.setTimeout(() => toast.remove(), 3400);
  }

  private stopCombatLoop(clearController = true): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (clearController) {
      this.combatController = null;
    }
  }

  private startCombatLoop(): void {
    this.stopCombatLoop(false);
    this.lastFrameTime = performance.now();
    this.hudSyncAccum = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.08, (now - this.lastFrameTime) / 1000);
      this.lastFrameTime = now;

      if (this.state?.screen === 'combat' && this.state.combat && this.combatController) {
        const rng = makeRng(this.state);
        const beforeProj = this.state.combat.projectiles.length;
        const beforeOutcome = this.state.combat.outcome;

        stepCombat(this.state, dt, rng);
        syncRng(this.state, rng);

        if (this.state.combat.projectiles.length > beforeProj) {
          sound.playCannon(this.state.train.upgrades.turretCalibre);
        }
        this.combatController.refreshCanvas();

        this.hudSyncAccum += dt;
        if (this.hudSyncAccum >= 0.25 || this.state.combat.outcome !== beforeOutcome) {
          this.hudSyncAccum = 0;
          this.combatController.refreshHud();
          // Keep top HUD gauges fresh during battle
          this.updateTopHudNumbers();
        }
      }

      if (this.state?.screen === 'combat') {
        this.rafId = requestAnimationFrame(tick);
      }
    };

    this.rafId = requestAnimationFrame(tick);
  }

  private updateTopHudNumbers(): void {
    if (!this.state) return;
    const ammoEl = document.getElementById('hud-ammo');
    if (ammoEl) ammoEl.textContent = `${this.state.supplies.ammo}`;
    const fuelEl = document.getElementById('hud-fuel');
    if (fuelEl) fuelEl.textContent = `${this.state.supplies.fuel}`;
    const crewEl = document.getElementById('hud-crew');
    if (crewEl) crewEl.textContent = `${this.state.crew.filter((c) => c.alive).length}`;
  }

  private exportSave(): void {
    if (!this.state) return;
    const json = serializeRun(this.state);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `war-train-day-${this.state.day}.json`;
    a.click();
    URL.revokeObjectURL(url);
    this.showToast('Exported run save file.');
  }

  private importSave(): void {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json';
    input.addEventListener('change', async () => {
      const file = input.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        this.state = deserializeRun(text);
        saveRunToStorage(this.state);
        this.showToast(`Loaded save (Day ${this.state.day}).`);
        this.render();
      } catch (err) {
        this.showToast(`Failed to load save: ${(err as Error).message}`);
      }
    });
    input.click();
  }

  private render(): void {
    this.stopCombatLoop();
    this.root.innerHTML = '';

    if (!this.state || this.state.screen === 'title') {
      const titleView = renderTitleView({
        onNewRun: (unlockIds) => {
          this.state = createNewRun(Date.now() & 0xffffff, unlockIds);
          this.portTab = 'contracts';
          this.selectedMapStationId = null;
          saveRunToStorage(this.state);
          sound.playBell();
          this.render();
        },
        onContinueRun: () => {
          const loaded = loadRunFromStorage();
          if (loaded) {
            this.state = loaded;
            this.render();
          } else {
            this.showToast('No saved run found.');
          }
        },
        onQuickSkirmish: () => {
          this.state = createQuickSkirmishRun(4242);
          sound.playBell();
          this.render();
        },
      });
      this.root.appendChild(titleView);
      return;
    }

    const state = this.state;

    // Top HUD
    const hud = renderHud(state, {
      onGoPort: () => {
        state.screen = 'port';
        this.render();
      },
      onGoMap: () => {
        state.screen = 'map';
        this.render();
      },
      onGoTitle: () => {
        if (!state.combat?.skirmishOnly) saveRunToStorage(state);
        state.screen = 'title';
        this.render();
      },
      onExportSave: () => this.exportSave(),
      onImportSave: () => this.importSave(),
      onToggleMute: () => {
        sound.muted = !sound.muted;
        this.render();
      },
    });
    this.root.appendChild(hud);

    if (state.screen === 'port') {
      this.root.appendChild(
        renderPortView(state, {
          activeTab: this.portTab,
          onSelectTab: (tab) => {
            this.portTab = tab;
            this.render();
          },
          onOpenMap: () => {
            state.screen = 'map';
            this.render();
          },
          onStateChanged: (toast) => {
            if (toast) this.showToast(toast);
            this.render();
          },
        }),
      );
      return;
    }

    if (state.screen === 'map') {
      this.root.appendChild(
        renderMapView(state, {
          selectedStationId: this.selectedMapStationId,
          avoidDowned: this.avoidDownedBridges,
          onSelectStation: (id) => {
            this.selectedMapStationId = id;
            this.render();
          },
          onToggleAvoidDowned: (avoid) => {
            this.avoidDownedBridges = avoid;
            this.render();
          },
          onStateChanged: (toast) => {
            if (toast) this.showToast(toast);
            this.render();
          },
          onBackToPort: () => {
            state.screen = 'port';
            this.render();
          },
        }),
      );
      return;
    }

    if (state.screen === 'travel' || state.screen === 'encounter') {
      this.root.appendChild(
        renderTravelOrEncounterView(state, {
          onAdvanceDay: () => {
            const rng = makeRng(state);
            const res = advanceJourneyOneDay(state, rng);
            syncRng(state, rng);
            saveRunToStorage(state);
            if (res.arrivedAtStation && state.activeJourney) {
              // Check if reached final destination or intermediate station
              if (state.currentStationId === state.activeJourney.finalDestinationId) {
                settleArrivalAtStation(state);
                sound.playBell();
              } else {
                this.showToast(`Passed through intermediate station — continuing toward destination.`);
              }
            }
            this.render();
          },
          onResolveChoice: (choiceId) => {
            const { message } = resolveEncounterChoice(state, choiceId);
            if (message) this.showToast(message);
            sound.playSwitch();
            this.render();
          },
        }),
      );
      return;
    }

    if (state.screen === 'combat' && state.combat) {
      const ctrl = createCombatView(state, () => {
        concludeCombat(state);
        if (state.screen === 'travel' && state.activeJourney) {
          // If combat happened right at end of leg, check if we can roll into port now
          if (state.activeJourney.daysElapsedOnEdge >= state.activeJourney.totalDaysOnEdge) {
            const rng = makeRng(state);
            const res = advanceJourneyOneDay(state, rng);
            syncRng(state, rng);
            if (res.arrivedAtStation && state.currentStationId === state.activeJourney.finalDestinationId) {
              settleArrivalAtStation(state);
            }
          }
        }
        this.render();
      });
      this.combatController = ctrl;
      this.root.appendChild(ctrl.element);
      this.startCombatLoop();
      return;
    }

    if (state.screen === 'arrival') {
      this.root.appendChild(
        renderArrivalView(
          state,
          () => {
            state.screen = 'port';
            state.arrivalReport = null;
            this.portTab = 'contracts';
            this.render();
          },
          () => this.render(),
        ),
      );
      return;
    }

    if (state.screen === 'run_over') {
      this.root.appendChild(
        renderRunOverView(state, () => {
          this.state = null;
          this.render();
        }),
      );
    }
  }
}

const appRoot = document.getElementById('app');
if (appRoot) {
  new WarTrainApp(appRoot);
}
