# Implementation Plan — Frontend phase 1 (foundation + Clienti + Spese)

Paths: `ROOT=/Users/pirrima001/coding/personal/saas-gestionale`, `FE=$ROOT/frontend`,
`ART=$ROOT/.agents/tasks/frontend-phase1`. Swift reference: `SW=/Users/pirrima001/coding/personal/paola_gestionale`.

Hard constraints for every item: work directly in `$ROOT` on `master`, never `git add/commit/push/stash/amend`,
no Java changes under `src/`, npm always with `npm_config_cache=/tmp/gest-npm-cache`, no global installs
(run tools from `node_modules/.bin/`). npm may report exit -1 on success: check `node_modules/` / outputs.
Design work: the coder loads `skill::ui-ux-pro-max` and `skill::emil-design-eng` before building UI and
`skill::playwright-cli` before browser verification; the decisions below are binding, the skills refine details.

## Decisions (binding, do not re-decide)

- **Stack**: Vite + React 19 + TypeScript (strict) + Tailwind CSS v4 (`@tailwindcss/vite`) + shadcn/ui
  (Radix, `shadcn` CLI as a local devDependency) + TanStack Query v5 + React Router v7 (library mode,
  `createBrowserRouter`) + react-hook-form + zod + `vite-plugin-pwa` (`injectManifest`, custom `src/sw.ts`) +
  i18next/react-i18next + date-fns (`it` locale) + lucide-react + sonner (toasts) + vaul (mobile drawers).
  No framer-motion: motion is CSS + `tw-animate-css` + vaul. If Vite 7 conflicts with a plugin peer range,
  pin `vite@^6`.
- **Mocks without a mock service worker**: the PWA owns the only service worker. Mocks are MSW 2 request
  handlers executed in-page through `getResponse(handlers, request)` from `msw` inside the API client
  (`src/api/http.ts`); Vitest uses the same handlers via `msw/node` `setupServer`. If `getResponse` is not
  exported by the installed msw, write `src/mocks/resolve.ts` that loops `handler.run({ request })` and
  returns the first `response`. Mock code is loaded with a dynamic `import()` behind
  `import.meta.env.VITE_API_MOCKS === 'true'`, so the real build ships no mock code.
- **Modes**: `npm run dev` → mode `development`, `.env.development` `VITE_API_MOCKS=true`.
  `npm run dev:backend` → mode `backend`, `.env.backend` `VITE_API_MOCKS=false`, Vite proxy `/api` →
  `http://localhost:8080`, plus only the *gap* handlers (push/notification endpoints) still mocked in-page.
  `npm run build` → real build (mocks off). `npm run build:mock` + `npm run preview:mock` → prod-like build
  with mocks for Playwright and PWA checks.
- **API types**: OpenAPI snapshot `frontend/openapi/openapi.json` produced from the backend without code
  changes: `cd $ROOT && ./mvnw -q -DskipTests package -Dquarkus.smallrye-openapi.store-schema-directory=$FE/openapi`
  (fallback: run `./mvnw quarkus:dev` in background, `curl -s 'http://localhost:8080/q/openapi?format=json' > $FE/openapi/openapi.json`,
  then kill it). `npm run gen:api` = `openapi-typescript openapi/openapi.json -o src/api/schema.d.ts`
  (generated file checked in). `src/api/types.ts` re-exports aliases (`ClientSummary`, `ClientDetail`,
  `ClientDraft`, `Expense`, `ExpenseDraft`, `TrainingService`, `ServiceRate`, `TokenResponse`, `ApiError`)
  and declares hand-written *gap* types (push, notification prefs, optional `createdAt/updatedAt` on client).
- **Wire formats** (from the Java DTOs): ids UUID strings; `LocalDate` `YYYY-MM-DD`; `LocalDateTime`
  `YYYY-MM-DDTHH:mm:ss` without zone (parse/format as local time); `ExpenseKind` JSON is `ONE_TIME` |
  `RECURRING`; amounts are integer cents (`number`); errors are `ApiError {status,error,message,details[],timestamp}`.
- **Backend write quirks to respect** (`ClientMapper.applyDraft` ignores null strings and the
  preferences): always send `""` for cleared strings, never `null`; send `preferredServiceId/RateId` anyway
  (mock honours them, real backend ignores → gap). Expense edit re-sends the existing `sourceKey`.
- **Palette** (from `https://paolamincuzzi.it/styles.min.css` `:root`): light — background `#fbf9f6`
  (bg-warm), card `#ffffff`, muted surface `#faf8f5`, foreground `#2d2d2d`, muted-foreground `#6b6b6b`,
  border/line `#ece5db`, primary `#a26a37` (accent-strong, white text), primary-hover `#8c5a2d`, link/emphasis
  text `#805326`, secondary `#f0dfc8` (accent-light) with fg `#5c3b1c`, ring/decoration `#d4a574` (accent),
  info/navy `#16213e`/`#2a3d6b` (aziendale), destructive `#c0392b`, success/“attivo” teal `#178f86` (logo),
  warning/“da saldare” `#b9651e`. Dark — background `#111111`, card `#1a1a1a`, muted surface `#202020`,
  foreground `#f3eee7`, muted-foreground `#a8a29a`, border `#2d2d2d`, primary `#d4a574` with fg `#111111`,
  primary-hover `#c08f5a`, secondary `#29433f`(site dark-soft) fg `#f3eee7`, ring `#d4a574`, destructive
  `#e0675a`, success `#3cc2b3`, warning `#e3a35a`. Shadows from site `--shadow-card`. Verify WCAG AA (4.5:1
  body text, 3:1 large/UI) for every fg/bg pair in the `globals.css` comment; darken a token rather than
  failing AA. Exposed as shadcn CSS variables in `src/styles/globals.css` (`:root` / `.dark`).
- **Fonts**: self-hosted `@fontsource-variable/inter` (UI/body, `font-feature-settings: "cv11","ss01"`,
  `tabular-nums` on every amount) and `@fontsource-variable/playfair-display` only for page large titles,
  the client name in detail, and the wordmark. No Google CDN (precached by the SW, CSP `font-src 'self'`).
- **Motion**: easing `--ease-out: cubic-bezier(0.23,1,0.32,1)` and `--ease-in-out: cubic-bezier(0.77,0,0.175,1)`
  (site tokens). Durations: press feedback 100ms (scale .97), hover/colour 150ms, popovers/menus 180ms,
  dialogs/drawers 280ms, route change 200ms fade+4px rise via React Router `viewTransition` (View
  Transitions API where supported, no-op otherwise), tab indicator 220ms. Everything collapses to opacity-only
  or none under `prefers-reduced-motion`. Skeletons (not spinners) for list/detail loading; mock latency
  150–400ms in dev (0 in tests) so they are visible.
- **Layout**: mobile-first. `< 1024px` (Tailwind `lg`): sticky header with large Playfair title that
  compacts on scroll, bottom tab bar (Clienti, Spese, Impostazioni; 56px + `env(safe-area-inset-bottom)`),
  editors as full-height vaul drawers. `≥ 1024px`: dedicated desktop shell — left sidebar 248px (logo +
  wordmark, groups “Il tuo studio” [Clienti, Spese] and “Applicazione” [Impostazioni], user block with
  display name, theme quick-toggle, logout), content max-width 1200px; Clienti is a master–detail split
  (list 360px | detail), Spese is list + sticky totals panel; editors as centred Radix dialogs (max-w 640).
  Navigation config `src/app/sections.ts` lists only phase-1 sections (no dead tabs); `/` redirects to `/clienti`.
  Touch targets ≥ 44px, inputs ≥ 16px font (no iOS zoom), `viewport-fit=cover`, `100dvh`, safe-area padding,
  `overscroll-behavior-y: none` in standalone, `-webkit-tap-highlight-color: transparent`.
- **Editors are URL-addressable** via search params (`?editor=new`, `?editor=edit`, `?anamnesi=<id|new>`,
  `?spesa=<id|new>`) so the hardware/browser back closes them. Dirty form + cancel/back → AlertDialog
  “Annullare le modifiche?”; drawers cannot be swipe-dismissed while dirty (Swift `interactiveDismissDisabled`).
- **Theme**: `system | light | dark`, localStorage `gestionale.theme`, applied before paint by
  `public/theme-init.js` (external script, CSP-safe) toggling `.dark` on `<html>`; also updates
  `<meta name="theme-color">` (light `#fbf9f6`, dark `#111111`).
- **i18n**: i18next with bundled resources `src/i18n/locales/it/{common,auth,clients,expenses,settings}.json`,
  `supportedLngs: ['it']`, `fallbackLng: 'it'`, language persisted in localStorage `gestionale.lang`,
  `<html lang>` synced, typed keys via `src/i18n/i18next.d.ts` (`CustomTypeOptions`). No hard-coded UI
  strings in components. Formatting helpers take the active locale (`it-IT`).
- **Money**: `formatCents(cents, locale)` = `Intl.NumberFormat(locale,{style:'currency',currency:'EUR',useGrouping:'always'})`
  (gives `1.250,00 €`, matching Swift `Money.format`); `parseMoney(text)` ports Swift `Money.parse`
  exactly (one `,` or `.` separator, ≤ 2 decimals, digits only, error “Importo non valido: usare al massimo due
  decimali, senza separatori delle migliaia.”); `editableMoney(cents)` = `"12,50"`.
- **Auth**: token + `TokenResponse` in localStorage `gestionale.session` (survives PWA restarts); expiry
  from JWT `exp` (fallback `expiresInSeconds`), auto-logout on expiry or any 401 with toast “Sessione scaduta”;
  `RequireAuth` redirects to `/login?next=`. Mock login: any email + non-empty password → fake unsigned JWT
  (`header.payload.sig`, payload `{sub, studio_id, groups, exp: now+8h}`), display name “Paola”.
- **Notifications**: registry `src/features/notifications/types.ts` (adding a type = one entry + i18n keys):
  `lessonStart` {enabled, minutesBefore ∈ [0,5,15,30,60], default 15} and `dailySummary` {enabled, time
  `HH:mm`, default `07:30`}. Account-level prefs via (gap) `GET/PUT /api/notifications/preferences`.
  Device subscription via (gap) `GET /api/push/vapid-public-key` → `{publicKey}`, `POST /api/push/subscriptions`
  `{endpoint, keys:{p256dh,auth}, userAgent}` → 201, `DELETE /api/push/subscriptions` `{endpoint}` → 204, and
  dev-only `POST /api/push/test` `{type}` → payload. Push payload contract `{type,title,body,url,tag}` without
  personal data (Swift: “Notifiche senza nomi o dati personali”). Device state machine: `unsupported`,
  `needs-install` (no `PushManager` and not `display-mode: standalone` → show “Aggiungi alla schermata Home”
  guidance), `default`, `denied` (how to re-enable), `subscribed`, `error`. Permission is requested only on a
  user tap. Mock VAPID public key: generate once with Node `crypto.createECDH('prime256v1')` →
  base64url of the uncompressed public key, hard-code it in the mock, discard the private key.
- **Install**: `useInstallPrompt` captures `beforeinstallprompt`; Settings card shows “Installa app” when
  available, iOS-style steps when `navigator.standalone !== undefined` and not standalone, a generic browser-menu
  hint otherwise, and “App installata” when standalone. SW updates: `registerType: 'prompt'` → sonner toast
  “Nuova versione disponibile” with “Aggiorna”.
- **Clients search/filter**: fetch `GET /api/clients?status=<active|archived|all>` (the `status` param is a gap:
  real backend ignores it and returns active only) and filter client-side with a port of Swift `ClientSearch`
  (diacritic/case-insensitive tokens over “fullName email phone”, numeric tokens matched on phone digits).
  `q` is not sent.
- **Swift deviations accepted for phase 1** (list them in the final report): no “Nuovo appuntamento”/“Nuovo
  pacchetto” quick actions and no account links (out-of-phase views); Saldi shows derived balance + history
  from `ClientDetailDto` instead of lesson counters; fee-expense rows show the info note without a link to
  the session; expense delete is immediate with a 5s “Annulla” toast that re-creates it (Swift: immediate,
  no undo); no app-lock / backup / reset (server product).

## Items

### A. Foundation

- [ ] 1. Scaffold `frontend/` (Vite React-TS), install deps, configure tooling.
      `package.json` scripts: `dev`, `dev:backend`, `build` (`tsc -b && vite build`), `build:mock`
      (`tsc -b && vite build --mode mock`), `preview:mock` (`vite preview --mode mock --port 4173 --strictPort`),
      `lint` (`eslint .`), `typecheck` (`tsc -b --pretty`), `test` (`vitest run`), `test:watch`,
      `test:e2e` (`playwright test`), `gen:api`, `gen:icons` (`pwa-assets-generator`), `format`.
      `"engines": {"node": ">=22"}`. ESLint flat config (typescript-eslint strict-type-checked, react-hooks,
      react-refresh, jsx-a11y). `tsconfig` strict + `noUncheckedIndexedAccess`, alias `@/*` → `src/*`.
      Vitest in `vite.config.ts` (`environment: 'jsdom'`, `environmentOptions.jsdom.url: 'http://localhost:3000'`,
      setup `src/test/setup.ts` with `@testing-library/jest-dom` and msw `setupServer`). `frontend/.gitignore`
      (node_modules, dist, dev-dist, coverage, test-results, playwright-report, *.tsbuildinfo).
      Add `@playwright/test`, `@axe-core/playwright`; install Chromium with `node_modules/.bin/playwright install chromium`.
      Files: `frontend/{package.json,package-lock.json,index.html,vite.config.ts,tsconfig.json,tsconfig.app.json,tsconfig.node.json,eslint.config.js,.gitignore,.env.development,.env.mock,.env.backend,src/main.tsx,src/test/setup.ts,src/vite-env.d.ts}`
      Verify: in `$FE`: `npm run lint && npm run typecheck && npm test -- --passWithNoTests && npm run build` all exit 0.

- [ ] 2. Design system: Tailwind v4 + shadcn init with the palette/fonts/motion tokens above; add shadcn
      components (button, input, textarea, label, switch, select, tabs/toggle-group (segmented), dialog,
      alert-dialog, drawer (vaul), dropdown-menu, card, badge, skeleton, separator, sonner, tooltip, scroll-area,
      form). App components: `Logo` (from logo), `PageHeader` (large title, compact on scroll, actions slot),
      `EmptyState`, `ResponsiveSheet` (Drawer < lg, Dialog ≥ lg, dirty guard), `ConfirmDialog`, `MoneyText`
      (tabular, sign/tint variants), `ListSkeleton`, `SegmentedControl`. Copy `$SW/App/AppIcon.svg` to
      `frontend/public/logo.svg`.
      Files: `frontend/components.json`, `frontend/src/styles/globals.css`, `frontend/src/lib/cn.ts`,
      `frontend/src/components/ui/*`, `frontend/src/components/app/*`, `frontend/public/logo.svg`
      Verify: `npm run lint && npm run typecheck && npm run build`; unit test `src/components/app/__tests__/ResponsiveSheet.test.tsx`
      (dirty guard shows confirm) passes with `npm test`.

- [ ] 3. Core libs with unit tests: `src/lib/money.ts` (`formatCents`, `parseMoney`, `editableMoney`),
      `src/lib/text.ts` (ports of Swift `TextNormalization.spaces/key/phone`: collapse whitespace;
      key = NFD + strip `\p{M}` + lowercase; phone = key filtered to letters/digits/`+`), `src/lib/dates.ts`
      (parse/format LocalDate & LocalDateTime as local, `formatDay` = “12 marzo 2025”, `formatDateTime`,
      `toLocalDateTime(dateOnly)` = `YYYY-MM-DDT00:00:00`), `src/lib/useMediaQuery.ts`.
      Files: those + `src/lib/__tests__/{money,text,dates}.test.ts`
      Verify: `npm test` — cases: `formatCents(125000)` = `1.250,00 €` (NBSP-tolerant compare), negatives,
      `parseMoney` accepts `12`, `12,5`, `12.50`, rejects `1.250,00`, `12,345`, `abc`, ``; `key('Niccolò  Rossi')` = `niccolo rossi`.

- [ ] 4. i18n wiring: `src/i18n/index.ts`, `src/i18n/i18next.d.ts`, `src/i18n/locales/it/*.json`
      (namespaces common/auth/clients/expenses/settings), `useLocale()` returning the Intl locale. Language
      switcher component (single “Italiano” option today) used in Settings later.
      Files: `frontend/src/i18n/**`
      Verify: `npm run typecheck` (a misspelt key fails), `npm test` with `src/i18n/__tests__/i18n.test.ts`
      (t('common:appName') resolves, `<html lang="it">` set).

- [ ] 5. API layer + OpenAPI types + mock infrastructure (needs 1, 3).
      Generate `openapi/openapi.json` (command in Decisions) and `src/api/schema.d.ts`; `src/api/types.ts`;
      `src/api/http.ts` (`apiFetch<T>(path, {method, body, signal})`: absolute URL from `window.location.origin + '/api' + path`,
      bearer from session, JSON body ⇒ `Content-Type: application/json`, 204 ⇒ `undefined`, non-2xx ⇒
      `ApiRequestError` carrying `ApiError`; 401 ⇒ session expired event; mock mode routes the `Request`
      through `src/mocks/browser.ts` first, falling through to `fetch` when no handler matches);
      `src/api/queryClient.ts` (retry 1 except 4xx, `staleTime` 30s, refetch on focus); endpoint modules
      `src/api/{auth,clients,expenses,services,notifications,push}.ts` with typed functions + query keys.
      Mock layer: `src/mocks/db.ts` (in-memory store persisted to sessionStorage `gestionale.mockdb.v1`,
      `resetMockDb()`), `src/mocks/seed.ts` (≈14 Italian clients incl. accents, 2 archived, one with a
      Swift-format anamnesis JSON and one with legacy free text, balances/history; 3 services with rates incl.
      one archived service; ≈16 expenses: one-time across current & previous year, 3 recurring, 3 personal,
      2 automatic fees with `sourceKey` `expense:fee:session:<uuid>:<uuid>` and `expense:fee:package:<uuid>`),
      handlers per area under `src/mocks/handlers/` implementing every endpoint of `ClientResource`,
      `ExpenseResource`, `ServiceCatalogResource` (GET list), `AuthResource`, plus the gap endpoints; mock
      validation mirrors Bean Validation (400 `ApiError` with details) and 404s; latency from env.
      `src/mocks/index.ts` exports `handlers` and `gapHandlers`; `src/mocks/node.ts` exports `server`.
      Start `BACKEND_GAPS.md` now (format in item 16) and append each gap as you meet it.
      Files: `frontend/openapi/openapi.json`, `frontend/src/api/**`, `frontend/src/mocks/**`, `frontend/BACKEND_GAPS.md`
      Verify: `npm test` — `src/api/__tests__/http.test.ts` (bearer header, 204, ApiError mapping, 401 event)
      and `src/mocks/__tests__/handlers.test.ts` (create/update/archive/restore client, expense CRUD, 400 on blank name).

- [ ] 6. Auth, theme, providers, routing and app shell (needs 2, 4, 5).
      `src/auth/{session.ts,AuthProvider.tsx,RequireAuth.tsx,LoginPage.tsx}` (logo, Playfair wordmark,
      email/password with zod, show/hide password, submit loading, error from ApiError, mock-mode hint with
      demo credentials); `src/theme/ThemeProvider.tsx` + `public/theme-init.js` (linked in `index.html` head);
      `src/app/{App.tsx,router.tsx,sections.ts,AppShell.tsx,BottomTabBar.tsx,Sidebar.tsx,OfflineBanner.tsx,RouteError.tsx,NotFound.tsx}`.
      Routes: `/login`, protected layout with `/clienti`, `/clienti/:clientId`, `/spese`, `/impostazioni`, `*`.
      Feature pages for clients/expenses are placeholders until items 11–15. Settings page v1:
      Aspetto (system/light/dark segmented), Lingua, Account (display name, change password form → real
      `POST /api/auth/change-password`, min 8 chars message from `ChangePasswordRequest`), Esci, Versione.
      Files: listed + `frontend/src/features/settings/SettingsPage.tsx`, `frontend/index.html`
      Verify: `npm test` (`LoginPage.test.tsx`: validation + successful mock login redirects; `RequireAuth.test.tsx`;
      `ThemeProvider.test.tsx`); `npm run build`; manual `npm run dev` then `curl -s localhost:5173 | grep -c theme-init.js` ≥ 1.

- [ ] 7. Playwright harness + shell e2e (needs 6). `playwright.config.ts`: `webServer` = `npm run build:mock && npm run preview:mock`,
      `baseURL http://localhost:4173`, projects `mobile-light` (`devices['Pixel 7']`), `mobile-dark` (same +
      `colorScheme:'dark'`), `desktop-light` (Desktop Chrome 1440×900), `desktop-dark`; `e2e/fixtures.ts`
      (login helper, `shot(page, name)` writing to `${SCREENSHOT_DIR ?? 'test-results/screenshots'}/<project>-<name>.png`,
      axe check helper failing on serious/critical). `e2e/shell.spec.ts`: login, nav via tab bar (mobile) /
      sidebar (desktop), theme switch persists across reload, logout, axe on login and settings.
      Files: `frontend/playwright.config.ts`, `frontend/e2e/{fixtures.ts,shell.spec.ts}`
      Verify: `SCREENSHOT_DIR=$ART/screenshots npm run test:e2e -- e2e/shell.spec.ts` — 4 projects green, screenshots written.

### B. PWA and notifications

- [ ] 8. PWA: `vite-plugin-pwa` (`strategies:'injectManifest'`, `srcDir:'src'`, `filename:'sw.ts'`,
      `registerType:'prompt'`, `devOptions.enabled:false`), manifest (`name` “Gestionale Paola”, `short_name`
      “Gestionale”, `lang:'it'`, `start_url:'/clienti'`, `scope:'/'`, `display:'standalone'`,
      `background_color:'#fbf9f6'`, `theme_color:'#a26a37'`, `id:'/'`, icons 192/512/maskable-512, a
      `shortcuts` entry for Clienti and Spese). Icons with `@vite-pwa/assets-generator` from `public/logo.svg`
      (`pwa-assets.config.ts`, preset minimal-2023, maskable padding 0.3 on `#178f86`), outputs checked in to
      `public/` + `apple-touch-icon-180x180.png` + `favicon.ico`; `index.html` gets apple meta
      (`apple-mobile-web-app-capable`, status-bar-style `black-translucent`, title) and both theme-color metas.
      `src/sw.ts`: workbox `precacheAndRoute(self.__WB_MANIFEST)` (app shell, fonts, icons), `cleanupOutdatedCaches`,
      `NavigationRoute` to `index.html` with denylist `/^\/api\//, /^\/q\//`, no runtime caching of `/api`
      (online-only), `push` handler (parse payload contract, `showNotification(title,{body,tag,icon,badge,data:{url}})`,
      fallback text if payload missing), `notificationclick` (focus existing client and navigate to `data.url`, else
      `openWindow`), `message` `SKIP_WAITING`. `src/features/pwa/{registerSW.ts,useInstallPrompt.ts,useDisplayMode.ts}`
      + update toast.
      Files: `frontend/vite.config.ts`, `frontend/pwa-assets.config.ts`, `frontend/public/*` (icons), `frontend/src/sw.ts`, `frontend/src/features/pwa/**`, `frontend/index.html`
      Verify: `npm run build` emits `dist/sw.js` and `dist/manifest.webmanifest`; `e2e/pwa.spec.ts` (manifest
      fetched and has the fields + every icon URL returns 200 image/png; `navigator.serviceWorker.ready` resolves;
      offline reload of `/clienti` still renders the shell) passes in `desktop-light`.

- [ ] 9. Notification settings (needs 5, 6, 8). `src/features/notifications/{types.ts,usePushState.ts,push.ts,NotificationSettings.tsx,InstallCard.tsx}`:
      master device switch (“Notifiche su questo dispositivo”) driving the state machine, subscribe with
      `pushManager.subscribe({userVisibleOnly:true, applicationServerKey})` and POST the subscription, unsubscribe +
      DELETE; per-type cards rendered from the registry with Switch + options (anticipo select / time input),
      optimistic PUT of prefs with rollback toast; privacy footnote; “Invia notifica di prova” button only in mock
      mode (calls `/api/push/test`, then `registration.showNotification`). Mount in Settings page under “Notifiche”
      and InstallCard under “App”.
      Files: listed + `frontend/src/features/settings/SettingsPage.tsx`, i18n `settings.json`
      Verify: `npm test` — `usePushState.test.ts` (each state from stubbed `Notification`/`PushManager`/matchMedia),
      `NotificationSettings.test.tsx` (toggling one type PUTs only that type and survives reload of prefs);
      `e2e/notifications.spec.ts` (grantPermissions notifications, `addInitScript` stubbing
      `PushManager.prototype.subscribe`, toggle device on → subscription POSTed (assert via mock db), toggle
      `dailySummary` off → persisted after reload).

### C. Clienti (parity with `$SW/Sources/PaolaApp/{ClientsView,ClientDetailView,ClientEditor,AnamnesisEditor}.swift`)

- [ ] 10. Client domain logic with tests: `src/features/clients/domain/{search.ts,draft.ts,duplicates.ts,anamnesis.ts}`.
      `search.ts`: `ClientFilter` active/archived/all + `matches()` port of `ClientSearch.matches`.
      `draft.ts`: zod schema + `normalizeDraft` port of `ClientDraft.validated()` (spaces, email lowercase,
      taxCode uppercase, trims, messages “Inserisci sia il nome sia il cognome.”, “Inserisci un indirizzo email
      valido oppure lascia il campo vuoto.”, “Seleziona un servizio attivo e una sua tariffa valida, oppure rimuovi
      le preferenze.”; port `isValidEmail` rules exactly) + `detailToDraft()`; `toDraftDto()` sends `""` for empty strings.
      `duplicates.ts`: port of `hasDuplicate` over the `status=all` list excluding the edited id (same name key,
      or same phone digits, or same email key).
      `anamnesis.ts`: port of `Anamnesis`/`AnamnesisHistory` — 32 `Field` keys in Swift order with labels
      (in i18n `clients.json`) and kinds (integer: height,currentWeight,waterIntake,sleepHours,stressLevel,weeklyFrequency;
      boolean: smoking,controlledDiet,eatingDisorders,boneJointIssues,muscleIssues,cardioRespiratoryIssues,anxietyPanic,chronicConditions;
      shortText: reference,activityStatus; others longText), `_legacyNote`, `inactiveEntries`, `parse()` of the
      3 formats (array of versions / single `{string:string}` / free text), `serialize()` (drop versions with no
      values and no attachments, versions sorted by date desc, keys sorted, `""` when empty). Swift
      interop: `date` is a Number = seconds since 2001-01-01T00:00:00Z (`unixSeconds − 978307200`), ids are
      upper-case UUID strings, attachments `{id,fileName,contentType,data(base64)}`; `set()` trims and deletes
      empty; boolean stored `"true"` or removed. Attachment limit 25 MB (“Il file supera il limite di 25 MB.”).
      Files: listed + `src/features/clients/domain/__tests__/*.test.ts` + fixture `__tests__/fixtures/swift-anamnesis.json`
      (hand-written in the Swift encoder format)
      Verify: `npm test` — search (diacritics, multi-token, phone `333 12` vs `+39 333-12…`, filters), draft
      normalisation and every message, duplicates (self excluded, empty phone/email ignored), anamnesis
      round-trip of the fixture is byte-identical after parse→serialize, legacy text and single-object formats.

- [ ] 11. Clienti list + routes (needs 6, 10). `src/features/clients/{ClientsLayout.tsx,ClientsListPane.tsx,ClientRow.tsx,ClientAvatar.tsx,useClients.ts}`:
      sticky search (“Nome, telefono o email”, clear button, `/` focuses on desktop), segmented filter
      Attivi/Archiviati/Tutti (persisted in URL `?filtro=`), rows (avatar initials teal tint / grey when
      archived, full name, phone with icon else email, “Da saldare” badge with amount when `balanceCents > 0`,
      “Archiviato” label), footer “Clienti visualizzati: N”, empty states (both Swift texts, “Nuovo cliente”
      CTA when archive empty), skeletons, header “+” action. ≥ lg: split view, list pane 360px with selected
      row highlight and detail in `<Outlet>` (empty detail placeholder “Seleziona un cliente”); < lg: list and
      detail are separate pages with back button.
      Files: listed + `src/app/router.tsx`, i18n `clients.json`
      Verify: `npm test` — `ClientsListPane.test.tsx` (search, filter switch, empty states, badge) against msw node.

- [ ] 12. Client editor (needs 11). `src/features/clients/ClientEditor.tsx` in `ResponsiveSheet`, sections and
      footers exactly as Swift `ClientEditor`: Anagrafica (Nome, Cognome with autocomplete given/family-name,
      “Data di nascita” switch revealing date input; footer “Nome e cognome sono obbligatori.”), Preferenze
      appuntamenti (service select: “Nessuno · usa le ultime scelte”, active services + current inactive one
      with “ · disattivato”, “Servizio non disponibile”; rate select only when a service is chosen:
      “Predefinita del servizio”, “<name> · <price>”, “Tariffa non disponibile”; changing service clears rate; hint
      when no active service; Swift footer), Recapiti facoltativi (tel `inputMode=tel`, email `inputMode=email`
      no autocapitalize), Dati di fatturazione (CF `autocapitalize=characters`, address textarea 2–4 rows, footer),
      Rapporto professionale (“Cliente dal” date, default today), Note organizzative (footer “Non inserire dati
      sanitari.”), Analisi fisica (footer). Title “Nuovo cliente”/“Modifica cliente”; Salva disabled while
      pending; on save run `normalizeDraft`, then duplicate check → AlertDialog “Possibile cliente duplicato”
      (“Salva comunque” / “Torna alla scheda”); POST or PUT; invalidate list + detail; toast; create navigates to
      the new client. Anamnesis is not edited here (as in Swift).
      Files: listed, i18n
      Verify: `npm test` — `ClientEditor.test.tsx` (required names error, invalid email, rate reset on service
      change, duplicate dialog then save anyway, PUT body has `""` for cleared phone).

- [ ] 13. Client detail + anamnesis editor (needs 12). `src/features/clients/{ClientDetailPage.tsx,ClientSections.tsx,AnamnesisEditor.tsx,BalanceSummary.tsx}`:
      header (avatar 64, Playfair name, “Cliente attivo”/“Cliente archiviato”), “Modifica” action, four sections
      Anagrafica / Informazioni (preferences resolved against `GET /api/services?includeArchived=true`, “Cliente dal”,
      “Scheda creata”/“Ultima modifica” only when the gap fields exist, notes) / Anamnesi (versions newest
      first: title or “Anamnesi”, date, open editor, delete with confirm “Eliminare questa anamnesi?”; “Nuova
      anamnesi”; physical analysis text) / Saldo (`BusinessFormatting.balanceTitle` texts “Da saldare”/“Credito
      cliente”/“Saldo in pari” with absolute amount, history entries newest first with signed amounts), 2×2
      grid ≥ 720px container width, stacked below; archive/restore button with confirm (“Archiviare il
      cliente?”/“Riattivare il cliente?”, message “I dati e le note vengono conservati.”) and Swift caption;
      404 → “Elemento non disponibile”. Anamnesis editor: Versione (Data, Titolo facoltativo), every field by kind
      (integer `inputMode=numeric`, boolean Switch, short Input, long auto-growing Textarea), Allegati (multiple
      file input, size check, list with size, download via Blob URL, remove), read-only legacy note and “Elementi
      non più attivi” sections with Swift footer, delete when version exists; Save = parse current
      `client.anamnesis`, upsert, serialize, PUT full draft from current detail (`detailToDraft`).
      Files: listed, i18n
      Verify: `npm test` — `ClientDetailPage.test.tsx` (sections render, archive → restore flow, balance titles),
      `AnamnesisEditor.test.tsx` (new version saved in Swift format, delete version, oversize attachment error).

- [ ] 14. Clienti e2e (needs 13): `e2e/clients.spec.ts` on all 4 projects — create with validation error first,
      duplicate warning, edit phone, search with accent-less query finds accented name, add + edit anamnesis
      version, archive → appears under “Archiviati” → restore, desktop split selection keeps list visible,
      mobile back closes editor drawer; screenshots of list, detail, editor; axe on list and detail.
      Files: `frontend/e2e/clients.spec.ts`
      Verify: `SCREENSHOT_DIR=$ART/screenshots npm run test:e2e -- e2e/clients.spec.ts` green on 4 projects.

### D. Spese (parity with `$SW/Sources/PaolaApp/BusinessViews/ExpensesView.swift`, `$SW/Sources/PaolaCore/{Expense,ExpenseReports}.swift`)

- [ ] 15. Expense domain + view + editor + e2e (needs 6; independent of C).
      `src/features/expenses/domain/{totals.ts,fees.ts}`: port `ExpenseReports.total/totalPersonal/recurringOccurrences`
      (one-time counted when `from ≤ date < to`; RECURRING counted once per first-of-month in `[from,to)` from the
      expense's month start; personal excluded from business total) and month/year windows (year total stops at
      end of current month); `isAutomaticFee` (`sourceKey.toLowerCase().startsWith('expense:fee:')`).
      `src/features/expenses/{ExpensesPage.tsx,ExpenseTotals.tsx,ExpenseRow.tsx,ExpenseEditor.tsx,useExpenses.ts}`:
      totals card with two columns “Spese attività” (primary tint) and “Spese personali” (rose tint), Mese/Anno,
      footer text from Swift; empty state “Nessuna spesa”; sections “Ricorrenti mensili” (subtitle “Dal <giorno>”)
      and “Una tantum” (date), sorted newest first; manual row tap → editor, trash button (44px, aria-label
      “Elimina spesa”) and row menu (Modifica/Elimina); delete → DELETE + toast “Spesa eliminata” with
      “Annulla” (re-POST the same draft); fee rows read-only with the Swift info note. Desktop: two-column grid
      list | sticky totals; rows as aligned columns (nome, data, importo). Editor (`ResponsiveSheet`): “Nome della
      spesa”, “Importo (€)” (`inputMode=decimal`, `parseMoney`), Tipo segmented “Una tantum”/“Ricorrente mensile”,
      date label “Data spesa”/“Attiva dal” (default today, sent as `toLocalDateTime`), Switch “Spesa personale”,
      footers per kind + orange personal warning; name required “Inserire il nome della spesa.”; title “Nuova
      spesa”/“Spesa”; PUT keeps `sourceKey`.
      Files: listed + `src/features/expenses/domain/__tests__/totals.test.ts`, component tests, `frontend/e2e/expenses.spec.ts`, i18n `expenses.json`
      Verify: `npm test` — totals (recurring started last year counts months Jan..current, recurring starting
      next month = 0, personal split, boundary at month start), `ExpenseEditor.test.tsx` (invalid amount
      message, kind label switch, PUT keeps sourceKey), `ExpensesPage.test.tsx` (fee row has no delete, undo
      recreates); `SCREENSHOT_DIR=$ART/screenshots npm run test:e2e -- e2e/expenses.spec.ts` green on 4 projects
      (create one-time, recurring, personal → totals change; edit; delete + undo; screenshots; axe).

### E. Container, CI, deploy, docs

- [ ] 16. `frontend/BACKEND_GAPS.md` final pass: table per area (Endpoint/field, Needed by, Current mock,
      Notes) covering at least: client list `status` filter (archived/all) and server-side diacritic search;
      `createdAt/updatedAt` on `ClientDetailDto`; optimistic concurrency (updatedAt/ETag → 409, Swift
      `staleRecord`); server duplicate check (Swift `possibleDuplicate`, e.g. 409 + `?allowDuplicate=true`);
      `applyDraft` ignores `preferredServiceId/RateId` (form edits lost) and null `birthDate` cannot be cleared;
      unpaid lesson count/residual for the list badge and Saldi counters (`unpaidCount`, `completedCount`,
      `totalValueCents`); `POST /clients/{id}/restore` lacks `@Consumes(WILDCARD)` (415 risk, compare
      `ServiceCatalogResource`); anamnesis attachments inside JSON (move to blob storage) and
      `quarkus.http.limits.max-body-size` (default 10M < 25 MB base64); expense DELETE must reject automatic
      fees (Swift `deleteExpense` guard) and server-side month/year totals; `/api/auth/me`/refresh token; push:
      VAPID key pair config, `push_subscription` table (account, endpoint, p256dh, auth, user agent, created_at),
      subscription endpoints, notification preferences storage per account, scheduler for `lessonStart`
      (minutesBefore) and `dailySummary` (time, studio timezone), web-push sender, payload without personal data,
      pruning of 404/410 endpoints; `POST /api/push/test` (dev).
      Files: `frontend/BACKEND_GAPS.md`
      Verify: every endpoint mocked in `src/mocks/handlers` that does not exist in `openapi/openapi.json`
      appears in the file (`node scripts/check-gaps.mjs` — small script listing mocked paths absent from the
      OpenAPI snapshot and not mentioned in BACKEND_GAPS.md; exit 1 if any). Add it as `npm run check:gaps`.

- [ ] 17. Container: `frontend/Dockerfile` multi-stage (`node:24-alpine` build: `npm ci`, `npm run build`;
      runtime `nginxinc/nginx-unprivileged:1.27-alpine` on port 8080, non-root), `frontend/nginx/default.conf.template`
      (envsubst by the image entrypoint; `ENV API_UPSTREAM=app:8080`; `resolver 127.0.0.11 valid=10s ipv6=off`;
      `location /api/ { set $api http://${API_UPSTREAM}; proxy_pass $api; proxy_set_header Host/X-Forwarded-For/X-Forwarded-Proto/X-Real-IP; client_max_body_size 40m; proxy_read_timeout 60s; }`
      so nginx starts without the backend; `/assets/` immutable 1 year; `index.html`, `sw.js`, `registerSW.js`,
      `manifest.webmanifest` `no-cache`; SPA `try_files $uri /index.html`; gzip; `application/manifest+json`;
      headers `X-Content-Type-Options nosniff`, `Referrer-Policy strict-origin-when-cross-origin`,
      `Permissions-Policy` minimal, CSP `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline';
      img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; worker-src 'self'; manifest-src 'self';
      frame-ancestors 'none'; base-uri 'self'; object-src 'none'`; `/healthz` returns 200), `frontend/.dockerignore`,
      `.github/scripts/frontend-smoke.sh <image>` (run container, check `/healthz` 200, `/` 200 with
      `<div id="root">`, `/clienti` 200 index fallback, `/manifest.webmanifest` content-type, `/sw.js` has
      `no-cache`, `/assets/*.js` immutable, `/api/clients` returns 502/504 without upstream).
      Files: listed
      Verify: `bash -n .github/scripts/frontend-smoke.sh`; if `docker info` succeeds locally:
      `docker build --platform linux/amd64 -t saas-gestionale-frontend:local frontend && .github/scripts/frontend-smoke.sh saas-gestionale-frontend:local`;
      otherwise record “Docker not available, verified in CI” in FEAT findings.

- [ ] 18. CI + Portainer + README (needs 17).
      `.github/workflows/ci.yml`: header comment lines for the frontend; env `FRONTEND_IMAGE_NAME: ghcr.io/saifer88/saas-gestionale-frontend`;
      job `frontend` (all events, `defaults.run.working-directory: frontend`, `actions/setup-node@v4` node 24 with
      `cache: npm`, `cache-dependency-path: frontend/package-lock.json`, `npm ci`, `npm run lint`, `npm run typecheck`,
      `npm test`, `npm run check:gaps`, `npm run build`); job `frontend-image` (`needs: frontend`, same `if` as `image`,
      same permissions, buildx/login, `docker/metadata-action@v5` with identical `flavor`/`tags` block but
      `images: ${{ env.FRONTEND_IMAGE_NAME }}`, build with `load: true` tag `saas-gestionale-frontend:smoke`,
      `context: frontend`, `file: frontend/Dockerfile`, `platforms: linux/amd64`, `cache-from/to: type=gha,scope=frontend`
      (`mode=max` on to), run `.github/scripts/frontend-smoke.sh`, then push with tags/labels). Playwright stays local
      (not in CI) — note it in README.
      `.github/workflows/ghcr-cleanup.yml`: both steps `image-names: 'saas-gestionale, saas-gestionale-frontend'` + header comment.
      `deploy/portainer/stack.yml`: header comment mentions the web service; new service `web` (`image:
      ghcr.io/saifer88/saas-gestionale-frontend:${IMAGE_TAG:?…}`, `restart: unless-stopped`, `depends_on: [app]`,
      `ports: "${WEB_PORT:-8088}:8080"`, `environment: API_UPSTREAM: app:8080`); keep `app` (and `APP_PORT`) unchanged.
      `deploy/portainer/stack.env.example`: `WEB_PORT=8089` with comment (the external reverse proxy targets it; the
      browser uses the same origin so CORS is not involved; `CORS_ORIGINS` still required by the app).
      `README.md`: in “Docker & CI/CD” add the frontend image and `WEB_PORT` row to the variables table, frontend rows
      in the CI table (`frontend` on PR/push, `frontend-image` on master/tags with the same tags), deploy note that the
      reverse proxy points to `WEB_PORT`; new section “Frontend” (stack summary, `cd frontend && npm ci`, `npm run dev`
      with mocks, `npm run dev:backend` against `quarkus dev`, scripts table incl. `test:e2e` and `gen:api`
      regeneration command, link to `frontend/BACKEND_GAPS.md`). `frontend/README.md`: architecture map
      (folders, modes, mocks, i18n how-to-add-a-language, how-to-add-a-notification-type, PWA notes incl. iOS
      home-screen requirement for push).
      Files: `.github/workflows/ci.yml`, `.github/workflows/ghcr-cleanup.yml`, `deploy/portainer/stack.yml`,
      `deploy/portainer/stack.env.example`, `README.md`, `frontend/README.md`
      Verify: `ruby -e 'require "yaml"; %w[.github/workflows/ci.yml .github/workflows/ghcr-cleanup.yml deploy/portainer/stack.yml].each{|f| YAML.load_file(f)}'`
      exits 0 (or `python3 -c 'import yaml…'` if PyYAML present); if Docker is available `docker compose -f deploy/portainer/stack.yml --env-file deploy/portainer/stack.env.example config -q`;
      `git diff --stat` shows no file under `src/`.

- [ ] 19. Final verification in `$FE`: `npm ci` (with the cache env), `npm run lint`, `npm run typecheck`, `npm test`,
      `npm run check:gaps`, `npm run build`, `SCREENSHOT_DIR=$ART/screenshots npm run test:e2e` (all specs, 4 projects);
      manual browser pass with `skill::playwright-cli` on `npm run dev` at 390×844 and 1440×900 in light and dark
      reviewing spacing, focus rings, keyboard navigation, empty/loading/error states. Write
      `$ART/final-report.md`: design choices (palette table with sources and contrast ratios, fonts, motion tokens,
      layout per breakpoint), Swift deviations (list in Decisions + any new), open points (gaps summary, Playwright
      not in CI, mock VAPID key), and the command results.
      Verify: all commands exit 0; screenshots exist for 4 projects × (login, settings, clients list, client detail,
      client editor, expenses, expense editor).

## Digest

Existing files touched (all others are new under `frontend/`):

- `.github/workflows/ci.yml` — `env: IMAGE_NAME: ghcr.io/saifer88/saas-gestionale`; jobs `test` (setup-java 21,
  throwaway JWT keys, `./mvnw -B test`) and `image` (`needs: test`, `if: github.event_name == 'push' && (github.ref == 'refs/heads/master' || startsWith(github.ref, 'refs/tags/v'))`,
  `permissions: contents: read, packages: write`, buildx + ghcr login with `GITHUB_TOKEN`, `docker/metadata-action@v5`
  `flavor: latest=false`, tags `type=raw,value=master,enable={{is_default_branch}}`, `type=sha,prefix=sha-,format=short,enable={{is_default_branch}}`,
  `type=semver,pattern={{version}}`, `type=semver,pattern={{major}}.{{minor}}`; build `load: true` → smoke script → push;
  `cache-from/to: type=gha` (default scope, so frontend must use `scope=frontend`), `provenance: false`, `sbom: false`).
  Add jobs `frontend` and `frontend-image` (item 18). Covered by: CI run only (YAML parse locally).
- `.github/workflows/ghcr-cleanup.yml` — two `snok/container-retention-policy@v3.1.0` steps with `image-names: saas-gestionale`
  (lines ~46 and ~59). Change both to include `saas-gestionale-frontend`.
- `deploy/portainer/stack.yml` — services `db` (postgres:16-alpine, healthcheck), `app`
  (`ghcr.io/saifer88/saas-gestionale:${IMAGE_TAG:?...}`, `ports: "${APP_PORT:-8080}:8080"`, env DB_URL/DB_USER/DB_PASSWORD/CORS_ORIGINS/JWT_*),
  `backup`; volumes `pgdata`, `pgbackups`. Add `web` service after `app`.
- `deploy/portainer/stack.env.example` — `IMAGE_TAG=master`, `APP_PORT=8081`, POSTGRES_*, CORS_ORIGINS, JWT_*, BACKUP_*. Add `WEB_PORT`.
- `README.md` — section “🐳 Docker & CI/CD” with the stack variables table (`IMAGE_TAG`, `APP_PORT`, …), “Deploy in Portainer CE”,
  “CI e flusso di release” table (PR → test; master → native image `master` + `sha-<7>`; tag `vX.Y.Z` → `X.Y.Z` + `X.Y`;
  `release/**` → test), “Cleanup GHCR”. Extend these and add a “Frontend” section.
- Root `.gitignore` already ignores `dist/`, `build/`, `bin/`, `logs/`, `.env`, `.env.local`, `.env.*.local`, `*.key`, `*.pem`:
  do not name frontend folders `build/`, `bin/`, `logs/`; `.env.development/.env.mock/.env.backend` are not ignored (no secrets in them).
  Root `.dockerignore` is for the backend context only; the frontend uses `frontend/.dockerignore`.

API contract read (no Java change): `ClientResource` `/clients` GET `?q`, GET `/{id}`, POST (201 `ClientDetailDto`), PUT `/{id}`,
DELETE `/{id}` (archive, 204), POST `/{id}/restore` (204, no `@Consumes(WILDCARD)`); `ClientSummaryDto {id,firstName,lastName,phone,email,archived,balanceCents}`;
`ClientDetailDto {…, birthDate, notes, anamnesis, physicalAnalysis, preferredServiceId, preferredRateId, preferredPackageId, preferredTime, preferredDurationMinutes, preferredPriceCents, joinedOn, archived, balanceCents, history[{date,type,description,amountCents}]}`;
`ClientDraftDto` (`@NotBlank firstName,lastName`, rest optional); `ExpenseResource` `/expenses` GET `?from&to` (newest first), GET/PUT/DELETE `/{id}`, POST 201;
`ExpenseDto/ExpenseDraftDto {name @NotBlank, date LocalDateTime @NotNull, amountCents ≥0, kind ONE_TIME|RECURRING, sourceKey, personal}`;
`ServiceCatalogResource` `/services?includeArchived` → `TrainingServiceDto {id,name,description,durationMinutes,colorHex,archived,rates[ServiceRateDto {id,serviceId,name,priceCents,durationMinutes,archived}]}`;
`AuthResource` `/auth/login` (`LoginRequest {email,password}` → `TokenResponse {accessToken,expiresInSeconds,studioId,role,displayName}`),
`/auth/change-password` (`{currentPassword,newPassword ≥8}`); `ApiError {status,error,message,details,timestamp}`.
Backend config: `quarkus.rest.path=/api`, OpenAPI at `/q/openapi`, CORS origins default include `http://localhost:5173`, JWT 8h.

Verified during exploration: Node v24.21.0 and npm 12.2.0 at `/usr/local/bin`; Docker CLI present but daemon not
running; `config/jwt/` keys exist (so `quarkus:dev` fallback can start); `target/quarkus-app` exists. No frontend exists,
so no frontend tests pass today; backend Java is untouched by this plan, so `./mvnw test` is not part of verification.
Brand tokens extracted with `curl https://paolamincuzzi.it/styles.min.css` (`:root` block quoted in Decisions); fonts on the
site: Playfair Display (headings) + Inter (body).
