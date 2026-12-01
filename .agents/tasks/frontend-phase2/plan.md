# Implementation Plan — Frontend phase 2 (Pacchetti, Agenda, Corsi + cross-links)

Paths: `ROOT=/Users/pirrima001/coding/personal/saas-gestionale`, `FE=$ROOT/frontend`,
`ART=$ROOT/.agents/tasks/frontend-phase2`, Swift reference `SW=/Users/pirrima001/coding/personal/paola_gestionale`.

Hard constraints for every item: work in `$ROOT` on `master` (no worktree); never run `git add/commit/push/stash/reset`;
preserve the uncommitted phase-1 + backend changes; no Java changes under `$ROOT/src`; npm always with
`npm_config_cache=/tmp/gest-npm-cache`, no global installs (tools from `node_modules/.bin/`). Long npm commands may
report exit -1 on success: read the log. Before building UI the coder loads `skill::emil-design-eng` and
`skill::ui-ux-pro-max`; before browser checks `skill::playwright-cli`. Phase 1 is binding
(`$ROOT/.agents/tasks/frontend-phase1/{plan.md,final-report.md}`, `$FE/README.md`): reuse tokens, `PageHeader`,
`ResponsiveSheet`, `SegmentedControl`, `DurationStepper`, `EmptyState`, `ListSkeleton`, `MoneyText`, `ConfirmDialog`,
`FormSection`/`Field`/`SwitchRow`/`NativeSelect` (`src/features/clients/form.tsx`), `useSearchParamSheet`; do not restyle phase 1.

Baseline verified at planning time (in `$FE`): `npm run typecheck` exit 0; `npm test` 27 files / 248 tests pass;
`npm run check:gaps` exit 0 (6 gap endpoints, all documented). OpenAPI snapshot and `src/api/schema.d.ts` are current
(contain `/api/agenda*`, `/api/packages*`, `/api/courses*`, `PaymentMethod: CASH|CARD|TRANSFER|OTHER`).

## Decisions (binding, do not re-decide)

### Navigation and routes
- `src/app/sections.ts`: sections become Agenda (`/agenda`, `CalendarDays`), Clienti, Corsi (`/corsi`, `Dumbbell`),
  Pacchetti (`/pacchetti`, `Layers`), Spese, Servizi, Impostazioni. Desktop sidebar group "Il tuo studio":
  Agenda, Clienti, Corsi, Pacchetti, Spese, Servizi; "Applicazione": Impostazioni.
- Mobile bottom tab bar has 5 tabs: Agenda, Clienti, Corsi, Pacchetti, **Altro** (`/altro`, `Ellipsis`). `/altro`
  is a simple list page (PageHeader "Altro" + 56px rows with icon/chevron) linking Spese, Servizi, Impostazioni;
  the Altro tab is the active tab for `/altro`, `/spese`, `/servizi`, `/impostazioni`. Add a `tabBar` flag / `mobileTab`
  mapping in `sections.ts` rather than special-casing in `BottomTabBar.tsx`. `/altro` on ≥ lg redirects to `/clienti`.
- `DEFAULT_PATH` stays `/clienti` (Overview is out of scope; landing on Agenda is an open point for the report).
- Manifest `shortcuts` gain Agenda (`/agenda`) first.
- Routes (all under the protected shell):
  - `/agenda` → `AgendaPage`. URL state: `vista=giorno|settimana|mese` (default `giorno` < lg, `settimana` ≥ lg when
    absent), `data=YYYY-MM-DD` (default today), `stato=<SessionStatus>` filter, `q` search. Sheets (via
    `useSearchParamSheet`): `sessione=<id>` (detail), `appuntamento=new|<id>` (+ optional `inizio=YYYY-MM-DDTHH:mm`,
    `cliente=<id>` for new), `sposta=<id>` (reschedule), `indisponibilita=new|<id>`.
  - `/pacchetti` (list, `?cliente=<id>`, `?disponibili=1`), `/pacchetti/:packageId` (detail). Editor sheet
    `?pacchetto=new` (+ `tipo=lezioni|tempo`, `cliente=<id>`) or `?pacchetto=edit` on the detail. ≥ lg master–detail
    (list 360px | detail outlet, like `ClientsLayout`), < lg separate pages.
  - `/corsi` (list, `?inattivi=1`), `/corsi/:courseId` (detail). Sheets `?corso=new|edit`, `?iscrizione=new`,
    `?genera=1`. Master–detail like Clienti on ≥ lg.
  - `/clienti/:clientId/appuntamenti` → `ClientSessionsPage` (Swift "Storico appuntamenti"), child of the clients
    layout so desktop keeps the list pane.

### Data contract and gaps (record every one in BACKEND_GAPS.md)
- Types in `src/api/types.ts` (aliases over `schema.d.ts` with `Wire<…>`): `SessionStatus`, `PaymentMethod`,
  `PackageKind`, `CalendarView`, `CalendarSlot` (nullable `status/serviceId/courseId/reason`; GAP optional
  `participants?: SessionParticipant[]`), `SessionDetail`, `SessionDraft`, `SessionParticipant`,
  `SessionParticipantDraft`, `Unavailability`, `UnavailabilityDraft`, `RescheduleDraft`, `FreeSlot`, `LessonPackage`,
  `PackagePurchaseDraft`, GAP `PackageUpdateDraft`, `CourseSummary`, `CourseDetail`, `CourseDraft`,
  `CourseParticipant`, `CourseEnrollmentDraft`, `CourseOccurrences`, `OccurrenceSkipReason`.
- Wire rules from the Java code: `SessionDraftDto` null fields keep the entity value except `serviceId`, `courseId`,
  `invoiceDate` (null clears) → always send every field, `notes: ""` to clear; `participants` omitted keeps them,
  a list replaces them (ids change). Participant draft: null `packageId` clears, null `paymentMethod` keeps.
  Session status default PLANNED. Package purchase: `capacity` omitted for TIME (backend default 10, ignored).
- **Expiry semantics**: Swift "Ultimo giorno utilizzabile" is inclusive; backend `isExpired = expiresOn < sessionStart`.
  The UI always sends `expiresOn = <lastDay>T23:59:59` and shows the date part. TIME package expiry =
  `addMonths(purchaseDay, 1|3|6)` (Swift), sent the same way.
- New mocked endpoints missing from OpenAPI (gaps, must be in BACKEND_GAPS.md as `METHOD /api/path`):
  - `GET /api/agenda/sessions?clientId=&packageId=&courseId=&from=&to=&status=` → `SessionDetail[]`, newest first
    (client "Storico appuntamenti", package "Storico utilizzi"/prenotazioni, course "Prossime lezioni").
  - `PUT /api/packages/{id}` (Swift edit: price, capacity ≥ used, purchase date, expiry, notes, payment method,
    black; client, kind and service immutable) and `DELETE /api/packages/{id}` (409 "Non eliminabile: ha lezioni già
    utilizzate." when used > 0; 409 "Il pacchetto è in uso in appuntamenti o corsi." when any participant or active
    enrollment references it).
- Gaps on existing endpoints (documented by hand, mocked by the handlers): `CalendarSlotDto.participants`
  (UI falls back to `clientIds` with names only, no prices/paid/package icons); client preference snapshot
  (`preferredPackageId/Time/DurationMinutes/PriceCents`) updated after a session create (mock does it; service/rate
  preferences are NOT overwritten, Swift rule); enrollment propagation (mock adds a new enrollment to the course's
  future PLANNED occurrences whose start is after now and the package is not expired there, price 0; unenroll removes
  it from them); occurrence generation skips enrollments whose package is expired at the occurrence; completion 400
  messages contain the client UUID (UI replaces UUIDs with client names); no `allowOverlap` (Swift "Salva comunque")
  and no atomic swap; free slots use 30-min steps and only PLANNED blocks (UI computes Swift quick hours client-side);
  TIME packages: backend does not require `expiresOn`; `PaymentMethod` lacks Swift STRIPE/PAYPAL; studio time zone;
  no concurrency tokens on sessions/packages/courses.
- Mock DB: bump `MOCK_DB_STORAGE_KEY` to `gestionale.mockdb.v2`; add `packages`, `sessions`, `participants`,
  `unavailabilities`, `courses`, `courseParticipants`. Client `balanceCents`/`history` become derived in the clients
  handler = seed `legacyHistory` (the phase-1 static entries, kept verbatim so phase-1 tests keep passing) + entries
  derived like `AccountService.history` (`lesson`/"Lezione", `lesson_payment`/"Pagamento lezione",
  `package`/"Acquisto pacchetto", `package_payment`/"Pagamento pacchetto") from sessions/packages **not** flagged
  `inLegacyHistory` (internal flag, stripped from responses, set on seed records that mirror a legacy entry).
  Credits derived exactly like `PackageService` (used = participants with the package in COMPLETED sessions).
- Mock handlers replicate the backend rules and messages verbatim: 404 for unknown ids; "Il pacchetto non appartiene al
  cliente."; "Il pacchetto è scaduto."; "Il pacchetto non è valido per il servizio della sessione."; "Il servizio è
  archiviato."; 409 "Sovrapposizione con un'altra sessione pianificata." / "Il trainer non è disponibile in questo
  orario." (PLANNED only, half-open intervals); transitions table of `SessionService.checkTransition` ("Transizione di
  stato non consentita: A → B."); completion check (expired / "non ha crediti residui", with the client UUID like the
  backend); "Solo una sessione pianificata o provvisoria può essere spostata."; unavailability "La fine deve essere
  successiva all'inizio."; course rules of `CourseService` ("La capienza è inferiore agli iscritti attivi.", "Corso al
  completo.", 409 "Il cliente è già iscritto al corso.", "Il corso non è attivo.", "Intervallo massimo 26 settimane.",
  reactivation of a previous enrollment, deactivate cancels future PLANNED occurrences), Bean Validation 400s via
  `validationError`. Calendar excludes CANCELLED sessions, includes overlapping unavailability, sorted by start.
- Every handler is written as `http.<method>(\`${API}/…\`` (the pattern `scripts/check-gaps.mjs` parses).

### Domain rules in the UI (prevent mismatches up front)
- Compatible packages for a participant (`features/packages/domain/status.ts` `compatiblePackages`): same client,
  `serviceId === session serviceId` (session without service → none, select disabled with hint "Scegli un servizio
  per usare un pacchetto."), `purchasedOn ≤ start` (date part), not expired at start (inclusive day), LESSONS
  remaining > 0; the currently selected package stays listed (edit). Label: Swift `SessionPackageChoices.label`
  adapted: "Pacchetto da 10 · 400,00 € · 6 residui" / "A tempo · fino al 12 marzo 2025".
- Changing the session service clears packages that no longer match, with a notice "Il pacchetto non è valido per il
  nuovo servizio: rimosso." Packages of archived services remain selectable (usable), but the purchase editor lists
  active services only.
- Course enrollment: client select lists active clients with ≥ 1 compatible package (course service, not expired today,
  LESSONS remaining > 0); TIME packages first and preselected (Swift). Course without service: enrollment disabled
  with hint. Course editor requires a service; service select disabled while active enrollments exist (backend 400).
  Capacity stepper min = active enrollments.
- Completion pre-check: before `POST /complete` (card button or detail), check each participant's package (expired
  at start / LESSONS remaining ≤ 0) from the packages query and show the friendly message with the client name
  instead of calling the API; server 400s are still mapped (UUID → name).
- Overlap: the session editor shows live "Sovrapposizioni rilevate" (Swift: PLANNED or COMPLETED sessions and
  unavailability, excluding itself). When "Programma" gets 409, an AlertDialog "Orario non disponibile" shows the
  server message with actions "Salva come provvisorio" (re-submit as PROVISIONAL, which never blocks) and "Torna
  all'appuntamento". Deviation from Swift "Salva comunque" (backend forbids PLANNED overlaps).
- Payment method options: CASH "Contanti", CARD "Carta", TRANSFER "Bonifico", OTHER "Altro" (backend enum).
  `defaultsToBlack`: CASH → true, others false (Swift; PayPal does not exist). Package editor: Bianco/Nero follows the
  method until touched. Session: one method for all non-package participants (Swift); `black` defaults from the method
  on create, preserved on edit, toggled by the card's accounting dot for every non-package participant.

### Agenda UX
- Mobile (< lg), default "Giorno": PageHeader "Agenda" with actions `+` (new appointment, opens editor directly,
  Swift) and a `…` menu (Nuova indisponibilità, Oggi); under the title a date title ("Mercoledì 12 marzo"), a
  7-day strip (Mon–Sun pills with a dot on days with sessions; chevrons + horizontal swipe change week; tapping a day
  sets `data`), `SegmentedControl` Giorno/Settimana/Mese, filters row (status select "Tutti gli stati" + statuses
  except CANCELLED; search "Cliente o servizio" behind a search icon), collapsible totals card.
  Day view = Swift hour rows 07–21 (extended to include earlier/later items): hour label + session cards starting
  that hour + unavailability blocks (hatched, "Non disponibile · reason"); empty hour → dashed 44px "+" button
  "Nuovo appuntamento alle HH:00"; all-day unavailability as a banner at the top. Week (mobile) = list grouped by day.
  Month = month grid (Mon first) with dot counts; tapping a day switches to Giorno on it.
- Desktop (≥ lg), default "Settimana": toolbar row (period segmented, ‹ date ›, "Oggi", status select, search) and a
  right-aligned totals panel (Swift `totalsSummary`: "N appuntamenti · X h Y min", Totale, Bianco, Nero, ratio bar
  with aria-label "Ripartizione: P percento bianco, Q percento nero"). Week grid: time gutter 60px, 07–21 (extended),
  hour height 56px, Mon–Fri columns plus Sat/Sun only when they have visible items (Swift `weekDays`), today header
  highlighted, current-time line, events positioned by start/duration with side-by-side lanes for overlaps, empty
  30-min cells clickable (`appuntamento=new&inizio=`). Day view = same grid, one column. Month view = month grid
  with up to 3 items per day + "+N".
- Session card (Swift `CalendarSessionRow` + `itemRow`): time range, participant names (sorted) with price or a
  package icon, paid toggle (€ circle, 44px target on mobile) for non-package participants, accounting dot
  (Bianco/Nero; hidden when every participant uses a package), provisional confirm button (→ PLANNED), complete
  button for PLANNED (spinner while pending, double tap blocked), "Sovrapposizione" warning (Swift
  `AgendaSnapshot.conflicts`: PLANNED/COMPLETED overlapping), notes, status tint (COMPLETED success tint,
  PROVISIONAL warning tint, NO_SHOW muted with label "Assenza"), course occurrences with the info tone and the course
  name. Desktop grid blocks are compact (time, names, status icons); their quick actions live in a context menu
  (Completa, Conferma, Sposta, Elimina) and in the detail sheet. Tap/click opens `?sessione=`.
- Totals (Swift `accountingTotals`): non-package participants of visible sessions except NO_SHOW, split by
  participant `black`, plus packages purchased in the period split by their `black`.
- Session detail sheet (Swift `SessionDetailView`): status label, Inizio/Fine/Durata, service, course link
  (`/corsi/:id`), participants (link to `/clienti/:id`; package line "1 lezione da pacchetto · nessun addebito
  singolo" linking `/pacchetti/:id`; else "Prezzo concordato"), notes, conflicts section, actions by status with the
  Swift confirm texts (PLANNED: Segna come completata / Annulla appuntamento / Segna assenza; COMPLETED: lock text;
  CANCELLED/NO_SHOW: "Riporta a programmata"; PROVISIONAL: "Conferma appuntamento" + the PLANNED ones), "Modifica"
  (not for COMPLETED), "Sposta" (PLANNED/PROVISIONAL), "Elimina appuntamento" with the Swift confirm texts.
- Reschedule: `?sposta=<id>` sheet with Swift quick days/hours chips for the session duration + manual date/time;
  desktop also supports pointer drag of a block (drag handle; 30-min snap; target highlights free/occupied/
  unavailable; drop → `POST /reschedule`; Esc cancels; 409 → toast with the server message). No swap (deviation).
- Unavailability editor (web addition, Swift shows blocks only): reason, "Tutto il giorno" switch (dates only →
  `start=<first>T00:00:00`, `end=<last+1>T00:00:00`, `allDay: true`), start/end otherwise, notes, delete with confirm.
  Opened from the `…`/toolbar "Nuova indisponibilità" and by tapping a block.

### Session editor (Swift `SessionEditor`)
- Client first (`ClientCombobox`; "Seleziona un cliente per continuare."); then sections: Tariffa e pacchetto
  (service select with Swift label "Nome · 50,00 €" / range, " · disattivato" for the current archived one; "Pacchetto
  in uso" No + compatible; Tariffa "Prezzo personalizzato" + rates when no package; Prezzo concordato (disabled with
  package); Modalità di pagamento when no package; Swift caption), "Aggiungi partecipante" rows (client excluding the
  others, package, tariff, price, remove), Selezione rapida (new only: Swift `suggestedDays` weekday chips today →
  next Friday labelled "Mercoledì 9", quick hours `7,8,9,10,13,14,15,16,17,18,19,20` at :00 not past and free for the
  duration against PLANNED/COMPLETED sessions and unavailability), Appuntamento (date + time inputs, DurationStepper
  5–480 step 5, Fine), Note, Sovrapposizioni rilevate. Footer bar: "Provvisorio" (warning outline) and "Programma"
  (primary). Changing price away from the rate price clears the rate (Swift). Editing a COMPLETED session shows the
  read-only notice and no save bar.
- Proposal on client pick (new only), port of Swift `AppointmentSelection.propose` adapted to the backend model:
  configured = client `preferredServiceId/RateId`; previous = snapshot `preferredPackageId/Time/DurationMinutes/
  PriceCents`; same notices texts as Swift; preset `inizio` wins over the proposed time. Fallback to "last appointment"
  history for clients without preferences is not ported (deviation).

### Notifications (open point decided)
- **Decision: yes, mock notification payloads deep-link into the Agenda.** `POST /api/push/test` returns
  `lessonStart.url = /agenda?vista=giorno&data=<today>&sessione=<id of the next PLANNED session today>` (or
  `/agenda?vista=giorno&data=<today>` when none) and `dailySummary.url = /agenda?vista=giorno&data=<today>`, with a
  body counting today's non-cancelled sessions. Session ids are opaque, so the payload still carries no personal data.
  The SW already navigates to same-origin `data.url`. Document the URL contract in BACKEND_GAPS (Web Push sender row).

## Items

- [ ] 1. Foundation: types, API modules, invalidation, i18n namespaces, shared domain, mock DB v2 + seed + handlers.
      - `src/api/types.ts` aliases (list above). `src/api/agenda.ts` (`agendaKeys`; `getCalendar(view, reference)`,
        `getFreeSlots`, `getSession`, `createSession`, `updateSession`, `deleteSession`, `completeSession`,
        `rescheduleSession`, `addParticipant`, `updateParticipant`, `removeParticipant`, GAP `listSessions(filter)`,
        `getUnavailability`, `createUnavailability`, `updateUnavailability`, `deleteUnavailability`),
        `src/api/packages.ts` (`packageKeys`; `listPackages(clientId?)`, `getPackage`, `purchasePackage`, GAP
        `updatePackage`, `deletePackage`), `src/api/courses.ts` (`courseKeys`; list(includeInactive), detail, create,
        update, deactivate, restore, generateOccurrences, enroll, unenroll) — same style as `src/api/services.ts`.
        `src/api/invalidate.ts` `invalidateBusinessData(queryClient)` invalidating agenda, packages, clients, courses.
      - `src/lib/dates.ts` additions with tests: `addDays`, `startOfWeekMonday`, `weekDays(date)`, `formatTime`
        ("09:30"), `formatWeekdayDay` ("Mercoledì 9"), `formatLongDay` ("Mercoledì 12 marzo"), `parseTime`,
        `combineDateTime(date, "HH:mm")`, `endOfDayLocalDateTime(date)` (`T23:59:59`), `addMonthsLocal`.
      - `src/features/packages/domain/status.ts` (`isExpiredAt`, `remaining`, `isAvailable`, `compatiblePackages`,
        `packageLabel`), `src/features/agenda/domain/payment.ts` (methods, `defaultsToBlack`), status labels/
        transitions in `src/features/agenda/domain/status.ts`.
      - i18n namespaces `agenda`, `packages`, `courses` (`src/i18n/locales/it/*.json`, `resources.ts`), common
        additions (nav, payment methods, session statuses, package kinds, weekdays).
      - Mocks: `src/mocks/db.ts` v2 shape, `src/mocks/derive.ts` (credits, client history/balance, conflicts,
        overlap check, transitions, completion check), `src/mocks/seed.ts` additions (ids in `seedIds`, dates relative
        to `now`): packages — Martina LESSONS 10 Personal (60 days ago, 400 €, CARD, `inLegacyHistory`, 4 completed
        uses), Sofia LESSONS 5 Pilates (12 days ago, `inLegacyHistory`), Giulia TIME 3 months Pilates (active),
        Chiara TIME 1 month Pilates (active), Niccolò LESSONS 5 Posturale (archived service, expired 10 days ago),
        Andrea LESSONS 5 Personal exhausted (5 completed uses, price 0 participants so no history), Federica LESSONS 10
        Posturale (archived service, still usable); sessions this and next week (PLANNED, PROVISIONAL, COMPLETED in
        the past incl. Martina's two legacy lessons flagged `inLegacyHistory`, one NO_SHOW, one CANCELLED, a group
        session with 3 participants, a COMPLETED + PLANNED overlap pair for the conflict badge); 2 courses ("Pilates
        di gruppo" Tuesday 19:00 60' cap 8 Pilates, enrollments Giulia/Chiara with TIME packages; "Postura in gruppo"
        Thursday 12:00 inactive) with occurrences generated −3 … +4 weeks; unavailability "Visita medica" this
        Wednesday 14–16 and an all-day "Ferie" next Friday. Handlers `src/mocks/handlers/{agenda,packages,courses}.ts`
        per the rules above; clients handler derives balance/history; push test payloads deep-link (Notifications
        decision). Register in `src/mocks/index.ts` (`handlers`; new gap endpoints also in `gapHandlers`).
      - `BACKEND_GAPS.md`: summary rows + sections Agenda, Pacchetti, Corsi; notification URL contract.
      Files: `frontend/src/api/{types,agenda,packages,courses,invalidate}.ts`, `frontend/src/lib/dates.ts`,
      `frontend/src/lib/__tests__/dates.test.ts`, `frontend/src/features/{packages,agenda}/domain/*`,
      `frontend/src/i18n/{resources.ts,locales/it/*.json}`, `frontend/src/mocks/{db,derive,seed,index}.ts`,
      `frontend/src/mocks/handlers/{agenda,packages,courses,clients,push}.ts`, `frontend/src/mocks/__tests__/*`,
      `frontend/BACKEND_GAPS.md`, `frontend/README.md` (mock key v2, new areas).
      Verify: `npm run typecheck && npm run lint && npm test && npm run check:gaps` exit 0; new
      `src/mocks/__tests__/{agenda,packages,courses}.test.ts` cover: credits derived only on completion, service
      mismatch 400, expired 400, archived service purchase 400, PLANNED overlap 409 vs PROVISIONAL ok, transitions,
      completion out of credits 400, package delete 409 rules, enroll rules + propagation, generation skip reasons,
      client history gains `lesson` after completing a single lesson; all 248 phase-1 tests still pass.

- [ ] 2. Navigation + shared components (needs 1).
      `sections.ts` / `BottomTabBar.tsx` / `Sidebar.tsx` / `router.tsx` per Navigation decisions, `src/app/MorePage.tsx`
      (`/altro`), placeholder pages for `/agenda`, `/pacchetti`, `/corsi` replaced in items 3–6.
      `src/components/app/ClientCombobox.tsx` (ARIA combobox over `useAllClients`, `matchesClient` search, ↑↓ Enter Esc,
      selected chip with avatar + "Cambia", `exclude` ids, `includeArchived` ids for edits, 44px rows, max-height list),
      `src/components/app/ChoiceChips.tsx` (single-select chip grid, `aria-pressed`, used by quick days/hours and
      package capacity 5/10). Update `e2e/shell.spec.ts` and `e2e/services.spec.ts` to the new tab bar (Altro).
      Files: `frontend/src/app/{sections.ts,BottomTabBar.tsx,Sidebar.tsx,router.tsx,MorePage.tsx}`,
      `frontend/src/components/app/{ClientCombobox,ChoiceChips}.tsx` + tests, `frontend/vite.config.ts` (shortcuts),
      `frontend/e2e/{shell,services}.spec.ts`.
      Verify: `npm run lint && npm run typecheck && npm test` (new `ClientCombobox.test.tsx`: filter accent-insensitive,
      keyboard select, exclude); `npm run test:e2e -- e2e/shell.spec.ts e2e/services.spec.ts` green on 4 projects.

- [ ] 3. Pacchetti (needs 2). `src/features/packages/{usePackages.ts,PackagesLayout.tsx,PackagesListPane.tsx,
      PackageRow.tsx,PackageDetailPage.tsx,PackageEditor.tsx}` + `domain/draft.ts`.
      List (Swift `PackagesView`): client filter (`ClientCombobox` with "Tutti i clienti"), switch "Solo pacchetti con
      lezioni disponibili", Swift footer, rows (client name, service, "6/10 residue" success tone or "A tempo",
      "Acquisto 12 marzo 2025 · 400,00 €", "Scadenza: … (compresa)" warning tone when expired / "Senza scadenza",
      badges Esaurito/Scaduto), empty state "Nessun pacchetto" + Swift text, header `+` menu "Pacchetto a lezioni" /
      "Pacchetto a tempo". Detail (Swift `PackageDetailView`): header client (link) + service + kind, progress bar
      (LESSONS) "Lezioni utilizzate", details, notes, link "Movimenti e saldo cliente" → `/clienti/:id`, "Storico
      utilizzi" (completed sessions via gap list, link to `/agenda?data=&sessione=`) with the Swift empty text, and
      "Prenotazioni" (PLANNED/PROVISIONAL) with "Le prenotazioni non riducono le lezioni residue.", "Modifica".
      Editor (Swift `PackageEditor`): client (active only; prefilled from `?cliente=`; "Aggiungi o riattiva un cliente…"
      hint), Tipo, Servizio (active services only, required, "Il pacchetto paga solo le sessioni di questo servizio."),
      LESSONS: capacity stepper 1–1000 (min = used on edit, Swift caption) + chips 5/10, default 10; "Prevede una
      scadenza" + "Ultimo giorno utilizzabile"; TIME: Durata 1/3/6 mesi + computed "Scadenza" + Swift caption; price
      (`parseMoney`, required), method, Contabilità Bianco/Nero, "Data di acquisto"/"Data di avvio", notes, Swift
      footers; "Registra" → confirm "Registrare pacchetto e incasso?" with the Swift message; edit "Salva" (gap PUT),
      "Elimina pacchetto" disabled when used > 0 with both Swift footers, confirm, 409 message shown. Invalidate via
      `invalidateBusinessData`. Swift validation messages: "Seleziona un cliente attivo.", "Il numero di lezioni deve
      essere compreso tra 1 e 1000.", money parse error, plus "Seleziona un servizio.".
      Files: listed + `frontend/src/features/packages/__tests__/*`, i18n `packages.json`, `src/app/router.tsx`.
      Verify: `npm test` — `domain/__tests__/{draft,status}.test.ts` (expiry inclusive, TIME expiry months, defaults
      to black, compatible filter), `PackageEditor.test.tsx` (confirm dialog then POST body with `T23:59:59`,
      archived services absent, capacity min on edit), `PackagesListPane.test.tsx` (filters, badges),
      `PackageDetailPage.test.tsx` (uses vs bookings, delete disabled when used); lint/typecheck green.

- [ ] 4. Agenda calendar, cards, detail, unavailability (needs 2; uses 3's package helpers).
      `src/features/agenda/{useAgenda.ts,AgendaPage.tsx,AgendaToolbar.tsx,WeekStrip.tsx,DayView.tsx,WeekGrid.tsx,
      MonthView.tsx,SessionCard.tsx,PeriodTotals.tsx,SessionDetailSheet.tsx,UnavailabilityEditor.tsx}` +
      `domain/{period.ts,layout.ts,conflicts.ts,totals.ts}` per Agenda UX. Quick actions: complete (pre-check),
      confirm provisional, paid toggle, accounting dot, status changes, delete — all via TanStack mutations with
      optimistic disabled state and `invalidateBusinessData`; error toasts map UUIDs to names.
      Files: listed + `frontend/src/features/agenda/__tests__/*`, i18n `agenda.json`, `src/app/router.tsx`.
      Verify: `npm test` — `domain/__tests__/{period,layout,conflicts,totals}.test.ts` (week Mon–Sun, weekend columns
      only with items, lanes for overlaps, Swift conflicts rule, totals bianco/nero incl. packages bought in period),
      `AgendaPage.test.tsx` (day view renders seed sessions + unavailability, status filter, search by client name,
      complete button → status COMPLETED and package credit consumed, completion pre-check message for the exhausted
      package), `SessionDetailSheet.test.tsx` (status actions by status, delete confirm),
      `UnavailabilityEditor.test.tsx` (all-day payload, end before start error); lint/typecheck green.

- [ ] 5. Session editor, quick choices, reschedule, drag (needs 4).
      `src/features/agenda/{SessionEditor.tsx,ParticipantFields.tsx,QuickChoices.tsx,RescheduleSheet.tsx,useDragReschedule.ts}`
      + `domain/{suggestions.ts,proposal.ts,draft.ts}` per Session editor decisions; mount `SessionEditor` in
      `AgendaPage` and make it route-agnostic (`clientId` prop/param) for item 7.
      Files: listed + tests, i18n `agenda.json`.
      Verify: `npm test` — `domain/__tests__/suggestions.test.ts` (Swift quick hours, past hours dropped, overlap with
      PLANNED/COMPLETED/unavailability, days today → next Friday without weekends), `proposal.test.ts` (each Swift
      notice), `draft.test.ts` (DTO: every field, `notes: ""`, per-participant `black` from method, package clears
      price); `SessionEditor.test.tsx` (client first, only compatible packages offered, service change drops
      incompatible package with notice, 409 → "Salva come provvisorio" re-submits PROVISIONAL, group of 2);
      `RescheduleSheet.test.tsx` (POST reschedule body); lint/typecheck green.

- [ ] 6. Corsi (needs 2, 3). `src/features/courses/{useCourses.ts,CoursesLayout.tsx,CoursesListPane.tsx,
      CourseDetailPage.tsx,CourseEditor.tsx,EnrollSheet.tsx,GenerateOccurrencesSheet.tsx}` + `domain/{draft.ts,format.ts}`.
      List (Swift `CoursesView`): rows "Nome", "Martedì · 19:00 · 60 min", "N/M iscritti", service, inactive badge;
      switch "Mostra disattivati"; empty state Swift texts; `+` "Nuovo corso". Detail: Corso section (weekday, time,
      duration, capacity, location, service, notes), Iscritti (name link, package label with residue/expiry and a
      warning when expired/exhausted, "Rimuovi" with confirm), "Iscrivi cliente" (EnrollSheet, rules above),
      "Genera lezioni" (from = today, to = +4 weeks, max 26 weeks client-side check "Intervallo massimo 26 settimane.";
      result list: created count + skipped dates with reasons Già presente / Sovrapposizione / Non disponibile),
      "Prossime lezioni" (gap list `courseId&from=today`, links to agenda), Disattiva/Riattiva with confirm texts
      ("Le lezioni programmate future verranno annullate."). Editor: name, weekday segmented (L M M G V S D), time
      (step 5'), DurationStepper 15–480 step 15 (Swift), capacity stepper 1–100 (min = enrolled), service (required),
      location, notes. Swift multi-weekday courses → one course per weekday (deviation).
      Files: listed + tests, i18n `courses.json`, `src/app/router.tsx`.
      Verify: `npm test` — `domain/__tests__/draft.test.ts`, `CourseEditor.test.tsx` (service locked with enrollments,
      capacity min), `EnrollSheet.test.tsx` (only clients with compatible packages, TIME preselected, 409 message),
      `GenerateOccurrencesSheet.test.tsx` (skipped reasons rendered); lint/typecheck green.

- [ ] 7. Cross-links, client history, notifications deep link (needs 3, 5, 6).
      Client detail: quick actions under the header "Nuovo appuntamento" / "Nuovo pacchetto" (Swift, opening the
      `SessionEditor` / `PackageEditor` sheets in place with the client fixed; after save a toast with "Apri in agenda" /
      "Apri pacchetto"); Saldo section account links "Pacchetti e utilizzi" (`/pacchetti?cliente=`) and "Storico
      appuntamenti" (`/clienti/:id/appuntamenti`). `ClientSessionsPage` (Swift `ClientSessionsView`: status filter incl.
      all statuses, rows with day + time + service + status + conflict, empty "Nessun appuntamento", links to agenda).
      Push test payload URLs (done in 1) verified end-to-end: `notificationclick` opens the session sheet.
      Files: `frontend/src/features/clients/{ClientDetailPage,ClientSections,ClientSessionsPage}.tsx`, tests,
      `src/app/router.tsx`, i18n.
      Verify: `npm test` — `ClientDetailPage.test.tsx` new cases (quick actions open sheets with client fixed, links),
      `ClientSessionsPage.test.tsx`; existing client tests still pass.

- [ ] 8. E2E, browser verification, docs, final report (needs 1–7).
      `e2e/packages.spec.ts` (purchase LESSONS with confirm, appears with 10/10; TIME purchase; detail uses; archived
      service not offered; filter "solo disponibili"; edit + delete rules), `e2e/agenda.spec.ts` (day view mobile /
      week grid desktop, create appointment for Martina with her Personal package only offered, complete → credits
      9/10 in Pacchetti and no balance change, single lesson complete → client "Da saldare" grows, provisional confirm,
      unavailability create, reschedule via sheet (mobile) and drag (desktop project only), 409 → provisional path,
      deep link `/agenda?data=&sessione=` opens the sheet), `e2e/courses.spec.ts` (create course, enroll Giulia with TIME
      package, generate occurrences with skipped reasons, occurrence visible in agenda, deactivate), client detail
      quick actions in `e2e/clients.spec.ts`; `shot()` + `expectNoA11yViolations()` on every new screen and editor.
      Run the full suite with `SCREENSHOT_DIR=$ART/screenshots`. Manual pass with `playwright-cli` at 390×844 and
      1440×900, light and dark (`cli-*` screenshots in `$ART/screenshots`). Update `frontend/README.md` (areas, routes,
      sheets, mock key v2) and `BACKEND_GAPS.md`; write `$ART/final-report.md` (design choices, Swift deviations,
      open points incl. the notification deep-link decision, command results table).
      Files: `frontend/e2e/{packages,agenda,courses,clients}.spec.ts`, `frontend/README.md`, `frontend/BACKEND_GAPS.md`,
      `$ART/final-report.md`, `$ART/screenshots/*`.
      Verify (in `$FE`): `npm run lint`, `npm run typecheck`, `npm test`, `npm run check:gaps`, `npm run build` exit 0;
      `SCREENSHOT_DIR=$ART/screenshots npm run test:e2e` all green on mobile-light, mobile-dark, desktop-light,
      desktop-dark with axe clean.

## Swift deviations to report (decided)
- One weekday per course (backend), explicit occurrence generation (backend) instead of virtual occurrences.
- Course enrollment accepts LESSONS packages too (backend), TIME first; course requires a service.
- No "Salva comunque" on overlaps and no drag-swap (backend 409); provisional fallback instead.
- Accounting black flag per participant (backend) instead of per session; the dot toggles all non-package ones.
- Payment methods CASH/CARD/TRANSFER/OTHER; no Stripe/PayPal.
- Unavailability editor lives in the Agenda (Swift: Impostazioni, display only).
- No invoices (Contabilità, fatture e report: rinviato su richiesta dell'utente); no "last appointment" fallback in proposals.
- Packages have a required service (new rule), immutable after purchase.

## Digest

- `frontend/src/app/sections.ts` — `Section` (`id` union, `labelKey` union), `sections` array (4 entries), `sectionGroups`,
  `DEFAULT_PATH = '/clienti'`, `activeSectionIndex(pathname)` (prefix match). Covered by `e2e/shell.spec.ts`
  (asserts tab texts `['Clienti','Spese','Servizi','Impostazioni']` at lines 34–39 and nav clicks on Spese/Impostazioni)
  and `e2e/services.spec.ts:15-17` (Servizi link `aria-current` in the tab bar). Both must change in item 2.
- `frontend/src/app/BottomTabBar.tsx` — grid of `sections.length` columns, sliding indicator by `activeSectionIndex`.
- `frontend/src/app/Sidebar.tsx` — groups from `sectionGroups`, `NavLink` per section.
- `frontend/src/app/router.tsx` — `routes` array: `/login`, `/` shell with `clienti` (layout + `:clientId`), `spese`,
  `servizi`, `impostazioni`, `*`.
- `frontend/src/api/types.ts` — `Wire<T, Nullable>`; phase-1 aliases; GAP types (`NotificationPreferences`, push).
- `frontend/src/api/services.ts` — pattern for keys + `apiFetch` wrappers (`servicePath`, `encodeURIComponent`).
- `frontend/src/mocks/db.ts` — `MOCK_DB_STORAGE_KEY = 'gestionale.mockdb.v1'`, `MockDb {clients, services, expenses,
  notificationPreferences, pushSubscriptions, password}`, `getDb/saveDb/mutateDb/resetMockDb`.
- `frontend/src/mocks/seed.ts` — `seedIds` (services personal/pilates/postural[archived], rates, 14 clients, fee
  session/participant/package ids), `client()` computes `balanceCents` from `history`; `createSeed(now)`.
  Phase-1 assertions on seed balances: `ClientsListPane.test.tsx:80-88` (Martina "Da saldare" 100,00 €, Giulia/Lorenzo
  no badge), `ClientDetailPage.test.tsx:42-51` (Martina "Pacchetto 10 lezioni", −400,00 €, +50,00 €; Lorenzo credit
  20,00 €; Giulia even), `handlers.test.ts:67-69` (new client balance 0, history []), `e2e/clients.spec.ts:22,83,163`.
  Keeping `legacyHistory` verbatim keeps these green.
- `frontend/src/mocks/handlers/clients.ts` — `toSummary` (uses `client.balanceCents`), GET list/detail return the stored
  record; replace with derived balance/history.
- `frontend/src/mocks/handlers/push.ts` — `TEST_PAYLOADS` lessonStart/dailySummary with `url: '/clienti'` (lines 26–40);
  `POST /api/push/test` returns `TEST_PAYLOADS[type]`.
- `frontend/src/mocks/handlers/utils.ts` — `API`, `latency`, `apiError`, `validationError(prefix, violations)`,
  `notFound`, `NOT_BLANK`, `NOT_NULL`, `jsonBody`, `uuid`, `nowLocal`, `requireAuth`, `noContent`.
- `frontend/src/mocks/index.ts` — `gapHandlers = [...notificationHandlers, ...pushHandlers]`, `handlers`.
- `frontend/scripts/check-gaps.mjs` — parses ``http\.(get|post|put|patch|delete)\(\s*`\$\{API\}…` `` in
  `src/mocks/handlers/*.ts`, compares with OpenAPI paths and `METHOD /api/path` mentions in BACKEND_GAPS.md.
- `frontend/src/sw.ts:74-90` — `notificationclick` focuses a window and navigates to `safeUrl(data.url)`.
- `frontend/src/features/clients/ClientDetailPage.tsx` — `ClientDetailContent` (PageHeader with avatar/status/"Modifica",
  2×2 grid Personal/Info/Anamnesis/Balance, archive button); sheets `editor`, `anamnesi`.
- `frontend/src/features/clients/ClientSections.tsx:305` — `BalanceSection({client})` renders `BalanceSummary`.
- `frontend/src/features/clients/ClientsLayout.tsx` — master–detail pattern to copy for Pacchetti/Corsi.
- `frontend/src/lib/dates.ts` — `parseLocalDate`, `parseLocalDateTime`, `toLocalDate`, `formatLocalDateTime`,
  `toLocalDateTime`, `todayLocalDate`, `formatDay`, `formatDateTime`, `formatMonth` (date-fns 4.4 `it`).
- `frontend/src/lib/useSearchParamSheet.ts` — `{value,isOpen,current,session,open,close}`.
- `frontend/src/components/app/*` — `ResponsiveSheet({open,onOpenChange,title,description?,dirty?,action?})`,
  `PageHeader({title,subtitle?,leading?,actions?,children?,media?,titleId?})`, `DurationStepper({id,value,onChange,
  min,max,step,suffix,decreaseLabel,increaseLabel})`, `SegmentedControl({value,onValueChange,options,size?})`.
- `frontend/src/test/utils.tsx` — `signIn()`, `Providers`, `renderRoutes(routes, path)`.
- `frontend/e2e/fixtures.ts` — `login(page, next?)`, `shot(page, testInfo, name)`, `expectNoA11yViolations(page)`,
  `isMobile(testInfo)`.
- Backend contract read: `AgendaResource`, `LessonPackageResource`, `CourseResource`; `AgendaService`, `SessionService`,
  `PackageService`, `LessonPackageService`, `SchedulingService`, `CourseService`, `AccountService`, `AgendaMapper`
  (messages and rules quoted in Decisions).
- Commands verified today in `$FE`: `npm run typecheck` (0), `npm test` (27 files, 248 tests pass), `npm run check:gaps` (0).
