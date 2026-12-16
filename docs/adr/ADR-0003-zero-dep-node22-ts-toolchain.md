# ADR-0003: Zero-Dependency Node 22 Native TypeScript Toolchain

- **Status:** Accepted
- **Date:** 2026-12-16
- **Deciders:** Antigravity
- **Supersedes (Toolchain section of):** [ADR-0002](ADR-0002-war-train-architecture.md)

## Context
During scaffolding, outbound access to `registry.npmjs.org` was unavailable in the offline build environment, preventing installation of Vite and Vitest. Node.js 22.23.5 is preinstalled and natively provides `module.stripTypeScriptTypes` and `node --test`.

## Decision
1. **Zero-Dependency Native TypeScript Execution:** Author all source and test files in strict TypeScript using `import type` for type-only imports and explicit `.ts` relative specifiers, avoiding non-erasable TS syntax (`enum`, parameter properties).
2. **Deterministic Build & Dev Server:**
   - `scripts/build.mjs` compiles `src/**/*.ts` into browser-ready ES modules under `dist/` using `node:module`'s `stripTypeScriptTypes`, rewriting `.ts` import specifiers to `.js`, copying `index.html` and `src/styles/theme.css`.
   - `scripts/dev.mjs` builds and serves `dist/` locally on port 5173 (with automatic rebuild on request for `.js`/`.css`/`.html` changes).
3. **Native Test Runner:** Execute unit and headless multi-run simulation tests via `node --test tests/sim.test.ts` with zero external test framework dependencies.

## Consequences
- **Positive:** Works 100% offline with `git clone && npm run build && npm test && npm run dev` on any Node 22+ machine; zero `node_modules` bloat; static `dist/` deploys directly to GitHub Pages or any static server.
- **Negative:** No Vite HMR; developers refresh the browser tab after edits (auto-rebuilt by `scripts/dev.mjs`).
