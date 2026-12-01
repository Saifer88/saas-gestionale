# Fixer log: frontend phase 1, cross-FEAT integration

## Iteration 1 (2026-11-30, no review.md yet)

All commands run in `/Users/pirrima001/coding/personal/saas-gestionale/frontend`. Long commands ran with `nohup` and wrote to logs in `/tmp`, because this shell returns exit -1 for calls longer than about 20s.

| Command | Result |
|---|---|
| `npm_config_cache=/tmp/gest-npm-cache npm ci` | exit 0, added 980 packages. npm blocked the install scripts of esbuild, fsevents and msw (allowScripts). The later steps work without them. |
| `npm run lint` | exit 0, 0 problems |
| `npm run typecheck` | exit 0 |
| `npm test` | exit 0, 27 files / 248 tests passed |
| `npm run check:gaps` | exit 0, 29 mocked endpoints, 6 not in `openapi/openapi.json`, all 6 documented in `BACKEND_GAPS.md` |
| `npm run build` | exit 0; the only warning is Vite's >500 kB chunk warning |
| `SCREENSHOT_DIR=/Users/pirrima001/coding/personal/saas-gestionale/.agents/tasks/frontend-phase1/screenshots npm run test:e2e` | exit 0, 90 passed and 10 skipped (project-specific tests, by design) on mobile-light, mobile-dark, desktop-light and desktop-dark, in 45.3s. Screenshots were refreshed. |

### Integration review between the FEATs

These seams were checked:

- `router.tsx` against `sections.ts`: the routes `/clienti`, `/clienti/:clientId`, `/spese`, `/servizi` and `/impostazioni` match the 4 sections, and the bottom tab bar and sidebar are built from `sections`.
- The Servizi cache `serviceKeys.list(true)` is shared by the client editor (FEAT-006 notes) and covered by the passing unit tests.
- Every route is covered by the e2e shell, PWA and notifications specs on all 4 projects.
- Root `README.md` and `deploy/portainer/*`: the `WEB_PORT` default (8088) matches between `stack.yml` and the README. The example value 8089 is the dev stack value, as the `stack.yml` header says.
- `frontend/README.md` lists Clienti, Spese and Servizi.

No broken seam was found, and no files were changed in this iteration.

These points are left open on purpose, because changing them would change what the user sees or would go against the plan:

- The manifest `shortcuts` have Clienti and Spese, as plan item 8 says. Servizi is not there.
- The login tagline mentions "agenda".

### Housekeeping

- Port 4173 is free after the e2e run, and no dev or preview server is running.
- Some headless Chromium processes started at 21:20–21:21 by an earlier step are still running (playwright profiles). This step did not start them and left them alone.
