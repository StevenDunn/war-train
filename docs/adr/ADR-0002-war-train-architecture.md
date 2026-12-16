# ADR-0002: War Train Browser Prototype Architecture

- **Status:** Accepted
- **Date:** 2026-12-16
- **Deciders:** Steven Dunn, Antigravity

## Context
We are implementing **War Train**, a rail-pirate strategy game ("FTL meets Highfleet, on the rails of Railsea") from scratch based on the game pitch design document. The prior Godot 4.7 prototype mentioned in the design doc is intentionally ignored. The user requested a playable in-browser prototype implementing the complete 6-step game loop with:
- Real-time naval-rail combat with FTL-style tactical pause, per-gun targeting, and crew post assignment.
- Simulated in-car boarding (crew moving between cars, holding couplings, boarding enemy rail-ships for loot/prize cars).
- Full strategy loop: Ports/Refit/Economy/Reputation, Procedural Stale-Info Rail Map & Surveys, 3 Obstacle Types, Roguelike Runs with Meta-Unlocks, and Save/Load persistence.

## Decision
1. **Runtime & Stack:** Use **TypeScript + Vite + HTML5 2D Canvas + Vanilla CSS** with zero heavy runtime framework overhead. This runs immediately in any modern browser, compiles cleanly, and supports fast deterministic headless testing via Vitest.
2. **Strict Separation of Simulation and Presentation:**
   - `src/data/` holds pure data-driven definitions (7 car types, 4 engine upgrade tracks, 4 crew roles & traits, enemy archetypes, town/faction/contract templates, meta-unlocks) so content scales without engine rewrites.
   - `src/sim/` contains pure, deterministic TypeScript simulation modules driven by an explicit seeded PRNG (`mulberry32`) and fixed timestep (`dt`), with zero DOM or Canvas dependencies.
   - `src/render/` renders the top-down tactical rail combat scene and weathered-parchment strategic rail chart via HTML5 2D Canvas, plus optional procedural Web Audio SFX.
   - `src/ui/` implements the brass-and-iron command-car interface adhering strictly to Pillar 1 ("You are the captain, not a soldier"): every player input is a captain's order (crew posts, gun targets, throttle, switches, boarding, route/refit/contract decisions).
3. **Procedural Rail Graph & Stale Intelligence:** Generate regional rail networks using jittered Poisson-like station scatter, Minimum Spanning Tree connectivity, and controlled extra loops/cross-links, tagging river/gorge crossings as bridges. Separate `truth` (live evolving world edge state) from `intel` (player's last-known chart snapshot and report age in days) so stale maps and paid surveys drive meaningful risk decisions.
4. **Persistence & Verification:** Persist active run state (including truth vs. chart intel) and roguelike meta-unlocks to `localStorage` plus JSON export/import. Extend `scripts/verify.py` to run TypeScript typechecking, Vitest unit/simulation tests (including headless multi-run auto-play tests), and Vite production builds alongside the existing fail-closed harness gates.

## Consequences
- **Positive:** Immediately playable in-browser with zero install; deterministic headless simulation guarantees regression safety; clean data/sim/render/UI boundary makes future art upgrades or engine ports straightforward.
- **Negative:** 2D top-down Canvas sacrifices a 3D oblique camera tilt in favor of rapid readability and crisp tactical silhouettes.
- **Alternatives Rejected:**
  - *Godot 4.7 GDScript:* Cannot be visually executed or interactively verified inside the Linux VM without Godot editor binaries, and user explicitly asked for an in-browser prototype.
  - *Three.js 3D:* Higher geometry/camera complexity for an initial prototype where tactical clarity of car interiors, crew posts, couplings, and firing arcs is paramount.
