# Converge log — frontend phase 2

## Iteration 1 (2025-12-01)

### Starting state

- `verdict.json` does not exist, so this iteration follows the "otherwise" branch: finish any FEAT left
  pending/blocked and fix every failing check.
- `task-frontend-phase2/features/FEAT-001…006.json`: all six have `status: "done"` and `blocked_reason: null`.
  No FEAT was pending or blocked.
- `final-report.md` (written by FEAT-006) was already present.

### Code changes

None. Every check passed on the current tree, so no file under `frontend/` was edited, and
`frontend/BACKEND_GAPS.md` is unchanged. No git command was run and no backend Java was touched.

### Commands (all in `frontend/`, `npm_config_cache=/tmp/gest-npm-cache`)

Logs are in `/tmp/gest-conv/`. The shell tool reports exit -1 for anything that runs more than a few seconds,
so every exit code below was read from the log (`echo "exit=$?"` appended after the command).

| Command | Result |
| ------- | ------ |
| `npm run lint` (`eslint .`) | exit 0, no problems |
| `npm run typecheck` | exit 0 |
| `npm test` | 59 files, 476 tests passed, 0 failed |
| `npm run check:gaps` | exit 0: 59 mocked endpoints, 9 not in `openapi/openapi.json`, all 9 documented (`ok`) |
| `npm run build` | exit 0 (only the existing >500 kB chunk warning and the zod comment notices) |
| `SCREENSHOT_DIR=…/frontend-phase2/screenshots npm run test:e2e` | exit 0: 184 tests, 172 passed, 12 skipped, 0 failed, 1.6 min. Axe assertions pass on mobile-light, mobile-dark, desktop-light, desktop-dark |

The 12 skipped e2e tests are all gated by project on purpose (`test.skip` in the spec):

- `agenda.spec.ts` "desktop: drag a block to another half hour" is skipped on the 2 mobile projects.
- `clients.spec.ts` "desktop: selecting a client keeps the list visible" is skipped on the 2 mobile projects.
- `clients.spec.ts` "mobile: back closes the editor drawer" is skipped on the 2 desktop projects.
- `pwa.spec.ts` (2 tests) runs only on desktop-light, so it is skipped on the other 3 projects (6 skips).

### Browser pass

`playwright-cli` hung on simple `eval` calls, and a backgrounded `vite preview` was stopped by SIGTTIN
(it reads stdin for its shortcuts). The pass therefore used a throwaway script outside the repo,
`/tmp/gest-conv/browser-pass.mjs`. It starts `vite preview --mode mock` on 4173 through vite's JS API,
uses the project's own `@playwright/test` Chromium, and logs in with the mock account `paola@studio.it`.

Screens, each at Pixel 7 (mobile) and 1440×900 (desktop), light and dark:
Pacchetti list, package detail, package editor; Agenda day, week, month, session detail, session editor;
Corsi list, course detail. For each screen the script records horizontal overflow, whether the `dark`
class is applied, open dialogs, and console or page errors. Screenshots: `screenshots/conv-<mobile|desktop>-<light|dark>-<screen>.png`.

Result: `node /tmp/gest-conv/browser-pass.mjs` exit 0. It produced 40 screenshots (10 screens × 4 combinations), and the
report is in `/tmp/gest-conv/browser-pass.json`:

- Horizontal overflow is 0 px on all 40 screens.
- The `dark` class is set exactly on the dark runs.
- One dialog is open on each sheet route (package editor, session detail, session editor) and none on the other screens.
- There are 0 console or page errors.

I inspected these four screenshots by eye, and each one matched the phase-1 design: mobile-light Agenda day,
mobile-dark Pacchetti list, desktop-dark Agenda week grid, and desktop-light course detail (master–detail).
The `cli-*.png` screenshots from the FEAT-006 manual pass are still in the folder.

### Outcome

All done-criteria are met on the current tree with no code change. `verdict.json` is still absent, and the
reviewer has to write it.
