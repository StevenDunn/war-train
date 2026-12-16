# WAR TRAIN

> *FTL meets Highfleet, on the rails of Railsea.*

**War Train** is a rail-pirate naval strategy game playable directly in the browser. You captain an armored locomotive across a broken continent of endless rails—weighing stale charts, refitting cars within your boiler's pulling cap, leading a mortal crew, and commanding real-time broadside battles with FTL-style tactical pause.

## Quick Start (Zero Dependencies — Node 22+)

```bash
# Build browser bundle into dist/
npm run build

# Run deterministic unit + 8-run headless simulation tests
npm test

# Launch local playable dev server on http://localhost:5173
npm run dev

# Run full fail-closed repository verification gate
python3 scripts/verify.py
```

## Hosting on GitHub Pages

This repository includes [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml), which automatically tests, builds `dist/`, and publishes the playable game to GitHub Pages on every push to `main` (or manual workflow dispatch).

To enable it once PR #1 is merged:
1. Open **Settings → Pages** in GitHub and set **Build and deployment → Source** to **GitHub Actions**.
2. *(Note: On GitHub Free, the repository must be public for GitHub Pages; GitHub Pro/Team also supports Pages on private repositories.)*
3. Once deployed, share `https://stevendunn.github.io/war-train/` — players do **not** need a GitHub account to play.

## Implemented Systems & Design Pillars

1. **You Are the Captain, Not a Soldier:** No avatar or manual aiming. Every input is an order—throttle, rail switches, crew posts, per-gun target selection, boarding raids, and route/refit choices.
2. **Train & Cars (`src/data/cars.ts`, `src/sim/train.ts`):**
   - 7 buyable car types (`boxcar`, `passenger`, `tanker`, `gun`, `workshop`, `barracks`, `armory`) plus the `engine` (with forward turret).
   - 4 locomotive upgrade tracks (`Boiler & Drive`, `Cowcatcher Ram`, `Hull Plating`, `Turret Calibre`).
   - Hard weight vs. pulling power cap with depot yard storage, car reordering, and `Broadside` ↔ `Rear` turret configuration.
3. **Crew Simulation (`src/data/crew.ts`, `src/sim/crew.ts`):**
   - 4 roles (`Engineer`, `Gunner`, `Guard`, `Laborer`) with names, traits, rank/XP, morale, fatigue, hunger penalties, and permanent death.
   - Gun output scales directly via `crew_efficiency × calibre × ammo`.
4. **Procedural Rail Network & Stale Charts (`src/sim/mapGen.ts`, `src/render/mapCanvas.ts`):**
   - Stratified procedural 11-station graph (MST + tactical loops + trestle bridges) across 4 biomes.
   - Separate live world `truth` vs. aged player `intel`; world conditions shift while you travel. Pay scrip for fresh local surveys.
5. **Obstacles & Real-Time Naval-Rail Combat (`src/sim/travel.ts`, `src/sim/combat.ts`, `src/render/combatCanvas.ts`):**
   - 3 obstacle types (`Blockades`, `Damaged Track`, `Downed Bridges`) with multiple solutions (ram with cowcatcher, dismantle with laborers, rebuild bridge with Workshop Car + Engineer + materials, or detour).
   - 3 parallel rail tracks, upcoming track switches (`LEFT / STRAIGHT / RIGHT`), elevation grades (`UPHILL / FLAT / DOWNHILL`), and enemies positioned **alongside** (rail-ships), **behind** (chasers), and **ahead** (interceptors).
   - FTL-style Tactical Pause (`Space`), `0.5x / 1x / 2x` speed, per-car HP & deck fires, volatile munitions cook-off, grappling lines, simulated in-car boarding & coupling defense, and boarding crippled enemy rail-ships to seize prize cars!
6. **Economy, Reputation, Roguelike Meta-Unlocks & Persistence (`src/sim/economy.ts`, `src/sim/persistence.ts`):**
   - Town-specific market prices, 4 factions with standing discounts/bonuses, timed contracts with partial delivery payouts, persistent meta-unlocks across runs, and `localStorage` + JSON export/import saves.

## Repository Layout

```text
src/
├── data/        # Data-driven definitions (cars, crew, enemies, world, unlocks)
├── sim/         # Pure deterministic TypeScript simulation (zero DOM deps)
├── render/      # HTML5 2D Canvas renderers (parchment chart + combat) & Web Audio SFX
├── ui/          # Brass-and-iron command-car interface views
└── styles/      # Industrial Railsea CSS theme
tests/
└── sim.test.ts  # Unit + 8-run headless auto-player tests (node --test)
docs/adr/        # Append-only Architecture Decision Records
specs/           # Living capabilities & delta change plans
scripts/         # build.mjs, dev.mjs, and fail-closed verify.py
```