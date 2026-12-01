# Review: frontend-fixes-1 (five agenda/shell/expenses fixes)

**Verdict**: APPROVED

Il diff non committato copre tutti e cinque i rilievi. Le evidenze nei file FEAT sono coerenti con le modifiche. Non ho rieseguito le suite.

Watch for: lo schema Liquibase è stato modificato in place, quindi `data/` va cancellato dall'utente (possibile, checksum). Alcuni file contengono riformattazioni non correlate.

## High-level view

Agenda: la scheda mobile mostra per ogni partecipante nome, prezzo e un chip "Pagato". Chi usa un pacchetto vede un badge non interattivo "Pacchetto · Pagato" (derivato in `participantPayment.ts`: `paid = packageId !== null || paid`). Un chip "Nero"/"Bianco" con testo visibile è sotto i partecipanti. Il dettaglio usa gli stessi componenti. Il blocco desktop della griglia settimanale ha badge in sola lettura e azioni nel menu contestuale.

Select: `SelectContent` passa a `position='popper'`, `align='start'`, `sideOffset=6`. Rimosso il vincolo di altezza del viewport. Un test e2e verifica che la lista stia sotto il trigger.

Menu: il pulsante di navigazione in header usa l'icona `Menu` con nome accessibile "Menu". L'overflow dell'Agenda usa il kebab verticale. La tab compatta "Altro" resta con l'ellissi orizzontale. Così le tre funzioni hanno icone diverse.

Tab bar: ordine agenda, clienti, pacchetti, spese, servizi; sotto i 340px restano le prime quattro più "Altro".

Spese ricorrenti: `end_date` nullable nel changeSet 012, DTO, mapper (SET_TO_NULL per poter azzerare), servizio (null se non RECURRING). Il frontend ha il controllo "Mai | Fino al", validazione fine >= inizio, e `recurringOccurrences` si ferma alla data di fine. Senza data di fine conta fino alla finestra, cioè fino a oggi. Contratto OpenAPI rigenerato e mock allineati.

<details>
<summary>Issues (3)</summary>

1. **Schema edited in place (confirmed)**: changeSet 012 è modificato direttamente. Il checksum fallirà sul file H2 `data/` esistente. L'utente deve cancellarlo; i FEAT lo segnalano e non lo hanno toccato, come richiesto.
2. **Unrelated reformatting (confirmed)**: `draft.ts`, `proposal.ts`, `mocks/handlers/agenda.ts` e altri contengono solo modifiche di formattazione. Rendono il diff più rumoroso; accettabile ma da tenere presente.
3. **No server-side end >= start check (likely)**: il backend non valida `endDate >= date`. Lo fa solo l'editor, quindi una chiamata API diretta può salvare un intervallo invalido (conta 0 occorrenze). Impatto basso.

</details>

<details>
<summary>Details</summary>

## Pagato / Nero-Bianco in agenda
Presenti con testo visibile nella scheda e nel dettaglio. Il FEAT-003 documenta una deviazione: il chip dei pagatori diretti mostra sempre "Pagato" con aria-pressed (non "Da pagare") per soddisfare axe WCAG 2.5.3. Lo stato resta distinguibile con casella e colore. Sul blocco desktop i controlli sono nel menu contestuale (scoperta meno immediata della mobile); le azioni sono comunque disponibili anche dal dettaglio.

## Evidenze
- FEAT-001: compile OK, ExpenseWriteTest 11 test, `./mvnw test` 101 test OK. Quattro nuovi test coprono echo, omissione, PUT null, ONE_TIME.
- FEAT-002: lint e typecheck OK. npm test 478/480 al primo run; i due fallimenti erano timeout da carico (~70) e sono passati al rerun (14/14). Playwright shell/notifications/courses 54 passati.
- FEAT-003: lint, typecheck, npm test 499, check:gaps, build, e2e 186 e `./mvnw test` 101 tutti verdi. Il primo e2e (22 fallimenti per contrasto/a11y) è stato corretto.
- Limite: i risultati sono dichiarati dal fixer, non rieseguiti qui.

## Mock
Il mock spese rifiuta endDate non YYYY-MM-DD e la salva solo per RECURRING, in linea con il backend. Nessuna voce BACKEND_GAPS necessaria.

</details>

## File map
Backend: ExpenseModel, DTO, mapper, service, changelog, ExpenseWriteTest. Frontend: select.tsx, sections.ts, BottomTabBar, MoreNavButton, PageHeader, features/agenda (SessionCard, detail, WeekGrid, participantPayment), features/expenses (editor, totals), i18n, mocks, openapi/schema, e2e e unit test. Diff completo: `git diff`.
