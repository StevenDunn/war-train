# Change Plan: GitHub Pages Automated Deployment

## Objective
Add a GitHub Actions workflow (`.github/workflows/deploy-pages.yml`) that builds War Train into `dist/` and deploys it to GitHub Pages on pushes to `main` (and via manual `workflow_dispatch`), so anyone can play via a normal browser URL without needing a GitHub account. Also pin Node 22 in `.github/workflows/verify.yml` so CI runs `scripts/verify.py` reliably.

## Target Files
- `specs/changes/github-pages-deploy.md`
- `.github/workflows/deploy-pages.yml`
- `.github/workflows/verify.yml` (add `actions/setup-node@v4` with Node 22)
- `scripts/build.mjs` (emit `dist/.nojekyll` for raw static serving on GitHub Pages)
- `README.md` (document GitHub Pages setup and live URL format)

## Design Invariants
1. **Least-privilege OIDC permissions:** `deploy-pages.yml` uses only `contents: read`, `pages: write`, and `id-token: write` with no static credentials or PATs.
2. **Subpath-safe assets:** All asset/module URLs in `dist/index.html` and `dist/src/**/*.js` remain relative (`./...`), working cleanly under `/<repo-name>/`.
3. **Fail-closed verification:** `deploy-pages.yml` runs `npm test` before uploading the Pages artifact, and `python3 scripts/verify.py` passes locally and in CI.

## Rollback Steps
1. Delete `.github/workflows/deploy-pages.yml` and `specs/changes/github-pages-deploy.md`, and revert `.github/workflows/verify.yml`, `scripts/build.mjs`, and `README.md`.
