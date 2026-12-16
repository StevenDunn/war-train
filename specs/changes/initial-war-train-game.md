# Change Plan: Initial Playable War Train Game

## Objective
Build the complete playable in-browser **War Train** rail-pirate strategy game from scratch in TypeScript + Vite + HTML5 2D Canvas, faithfully implementing all five design pillars and six core systems from `War Train — Game Pitch`.

## Target Files
- `docs/adr/ADR-0002-war-train-architecture.md`, `docs/adr/INDEX.md`
- `specs/capabilities/war-train.md`, `specs/changes/initial-war-train-game.md`
- `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `.gitignore`
- `src/data/{cars,crew,enemies,world,unlocks}.ts`
- `src/sim/{rng,types,mapGen,train,crew,economy,travel,combat,persistence,game}.ts`
- `src/render/{combatCanvas,mapCanvas,audio}.ts`
- `src/ui/{hud,titleView,portView,mapView,encounterView,combatView,summaryView}.ts`
- `src/styles/theme.css`, `src/main.ts`
- `tests/sim.test.ts`
- `scripts/verify.py` (add `node_modules`/`dist` to `SKIP_DIRS` and run npm typecheck/test/build gates when `package.json` is present)
- `README.md` (document War Train gameplay, architecture, and run/test commands)

## Design Invariants
1. **Captain-Only Control (Pillar 1):** No avatar movement or manual gun aiming anywhere; every combat input is an order (throttle, track switch, crew assignment to turret/car/coupling, per-gun target, boarding/flee).
2. **Physical Train & Weight Trade-off (Pillar 2):** All 7 car types (`boxcar`, `passenger`, `tanker`, `gun`, `workshop`, `barracks`, `armory`) add weight; total weight cannot exceed locomotive pulling power (upgradable via Boiler track); extra cars can be stored in the yard or sold. Per-car HP, fires, and munitions cook-off are tracked individually.
3. **Stale Map Intelligence (Pillar 3):** Procedural rail network tracks ground-truth edge conditions independently from player's last-known intel and report age. Surveys cost scrip and refresh route intel.
4. **Crew Efficiency & Permadeath (Pillar 4):** Named crew across 4 roles (`engineer`, `gunner`, `guard`, `laborer`) have traits, experience, morale, fatigue, and HP. Efficiency scales gun output (`crew_efficiency * calibre * ammo`), repair speed, and melee power. Crew deaths are permanent.
5. **Naval Battles on Rails (Pillar 5):** Real-time combat with FTL-style tactical pause (`Space`), 3 parallel tracks with switches/junctions, elevation grades, enemies positioned ahead/behind/alongside, turret firing arcs (forward, broadside, rear), grappling lines, simulated in-car boarding/coupling defense, and prize-car capture.
6. **Deterministic & Fail-Closed:** `src/sim/` is pure TypeScript with seeded RNG and zero DOM dependencies. `python3 scripts/verify.py` must pass typecheck, Vitest suite (including multi-run headless simulations), production build, and all harness gates.

## Rollback Steps
1. Revert commits via `git revert` or reset working tree to commit `ea43f60` (`Initial commit from agent-harness`).
2. Restore original `scripts/verify.py`, `docs/adr/INDEX.md`, and `README.md` from `ea43f60`.
