# Backend Implementation Plan - Gestionale Paola

Piano di implementazione del backend a servizio dell'app `paola_gestionale`.

## Phase 1: Modello di dominio ✅
**Obiettivo**: mappare lo schema in entity Panache, normalizzato e verificato.

- [x] `BaseModel` (UUID PK) e `AuditedModel` (created/updated automatici)
- [x] Entity per le 11 tabelle con suffisso `Model`
- [x] Enum di dominio tipizzati con `AttributeConverter` (status, kind, payment method)
- [x] Smagrimento: eliminati `ledger_entry` e `package_use` (dati derivabili)
- [x] Preferenze di appuntamento integrate in `client` (relazione 1-a-1, tabella separata eliminata)
- [x] Rimosse colonne denormalizzate (`service_name`, `client_name`, `location`)
- [x] `course_id` su `training_session` (corsi come occorrenze di sessione)
- [x] `start_time`/`end_time` tipizzati `LocalTime`
- [x] Campi testo lungo come LONGVARCHAR (`@JdbcTypeCode`) per allineare entity e CLOB
- [x] Verifica mapping contro schema Liquibase su H2 (`SchemaMappingTest`)

## Phase 1b: Multi-tenant + autenticazione ✅
**Obiettivo**: isolamento dati tra studi e login sicuro.

- [x] Entity identità `StudioModel` (tenant) + `AccountModel` (ruoli admin/user)
- [x] `studio_id` su tutte le 11 tabelle di dominio (superclasse unica `TenantModel`)
- [x] Isolamento applicativo: `TenantContext` (studio dal JWT) + `TenantRepository` (filtra/stampa sempre lo studio), deny-by-default
- [x] Auth JWT RS256 (smallrye-jwt) + password BCrypt
- [x] Endpoint: login (pubblico), change-password (utente), register studio/account (solo admin)
- [x] Policy HTTP deny-by-default su `/api/*`; prefisso via `quarkus.rest.path`
- [x] Verifica: isolamento tra studi (`TenantIsolationTest`) + flusso auth (`AuthFlowTest`)
- [ ] Hardening prod: chiave privata JWT via env/secret (non classpath), rotazione

## Phase 2: Layer resource per view 🔌
**Obiettivo**: una resource per view dell'app, con DTO dedicati e servizi stub.
Le resource espongono ciò che la schermata chiede, non le tabelle.

Pattern per ogni view: interfaccia `*Resource` (annotation JAX-RS) + `*ResourceImpl`
(delega al service) + DTO in `dto/<area>/` + `*Service` (classe concreta
`@ApplicationScoped`, niente split interfaccia/impl: lo split resta solo sulle
resource, dove è un vincolo di Quarkus REST). Il mapping entity↔DTO è un mapper
MapStruct dedicato in `mapper/` (generato a compile-time, CDI, niente funzioni di
mapping a mano nel service).

Stato per schermata: letture (lista/ricerca/dettaglio) implementate come query
tenant-aware + mapper; scritture e logica derivata sono stub con firma definitiva
(`// TODO` + `UnsupportedOperationException` → 501 Not Implemented). Contratto HTTP (DTO, draft
con Bean Validation, path) già definito per tutti gli endpoint.

- [x] **Spese** (`/api/expenses`): CRUD spese
    - [x] `GET /expenses?from=&to=` lista per intervallo (date inclusive, opzionali)
    - [x] `GET /expenses/{id}` dettaglio
    - [x] `POST /expenses` crea
    - [x] `PUT /expenses/{id}` aggiorna
    - [x] `DELETE /expenses/{id}` elimina fisicamente, la tabella non ha `archived`
- [x] **Servizi** (`/api/services`): listino con tariffe (servizio + rate insieme), attiva/disattiva
    - [x] `GET /services?includeArchived=` listino con tariffe
    - [x] `GET /services/{id}` dettaglio con tutte le tariffe (anche archiviate)
    - [x] `POST` / `PUT /services/{id}` crea/aggiorna servizio
    - [x] `DELETE /services/{id}` archivia, `POST /services/{id}/restore` ripristina
    - [x] `POST /services/{id}/rates`, `PUT` / `DELETE /services/{id}/rates/{rateId}`, `POST .../restore`: tariffe (rate verificata sul servizio del path → 404)
- [x] **Pacchetti** (`/api/packages`): lista per cliente, residui derivati, acquisto
    - [x] `GET /packages?clientId=` lista (cliente opzionale, verificato sul tenant → 404)
    - [x] `GET /packages/{id}` dettaglio
    - [x] `POST /packages` acquisto (cliente verificato sul tenant → 404, `purchasedOn` default ora; `serviceId` obbligatorio (assente → 400), servizio verificato sul tenant → 404, servizio archiviato → 400)
    - [x] pacchetto legato a un servizio: usabile solo su sessioni con lo stesso servizio (sessione senza servizio → nessun pacchetto) → 400 su POST/PUT sessione (anche cambio del solo servizio), POST/PUT partecipante, completamento; iscrizione al corso solo con pacchetto del servizio del corso (corso senza servizio → 400); cambio servizio del corso con iscritti a pacchetti di altro servizio → 400; pacchetti già acquistati restano usabili se il servizio viene archiviato
    - [x] crediti usati/residui derivati da `PackageService` (usati = partecipanti col pacchetto e sessione completata, residui = `capacity − usati`) in lista e dettaglio; pacchetto scaduto prima dell'inizio della sessione → 400 alla prenotazione (POST/PUT sessione, POST/PUT partecipante)
- [x] **Corsi** (`/api/courses`): template + gestione occorrenze (come sessioni)
    - [x] `GET /courses?includeInactive=` lista template
    - [x] `GET /courses/{id}` dettaglio con iscritti attivi
    - [x] `POST` / `PUT /courses/{id}` crea/aggiorna template (servizio verificato sul tenant → 404)
    - [x] `DELETE /courses/{id}` disattiva, `POST /courses/{id}/restore` riattiva
    - [x] `POST /courses/{id}/participants` iscrizione (cliente/pacchetto verificati sul tenant → 404, pacchetto obbligatorio (senza → 400), pacchetto di un altro cliente → 400, capienza → 400 con lock sulla riga del corso, già iscritto → 409, iscrizione disattivata → riattivata), `DELETE .../participants/{participantId}` disiscrizione soft
    - [x] `PUT /courses/{id}` con `maxCapacity` sotto gli iscritti attivi → 400
    - [x] `POST /courses/{id}/occurrences {from, to}` genera le occorrenze come `training_session` PLANNED (idempotente, date saltate elencate); `DELETE` annulla le occorrenze PLANNED future
- [x] **Agenda** (`/api/agenda`): calendario giorno/settimana/mese (sessioni non annullate + indisponibilità), slot suggeriti
    - [x] `GET /agenda?view=DAY|WEEK|MONTH&reference=` vista calendario (default WEEK, oggi; settimana lun–dom)
    - [x] `GET /agenda/sessions/{id}` dettaglio sessione con partecipanti
    - [x] `GET /agenda/unavailabilities/{id}` dettaglio indisponibilità
    - [x] `POST` / `PUT` / `DELETE /agenda/sessions[/{id}]` CRUD sessioni (riferimenti verificati sul tenant → 404; `PUT` con `participants` sostituisce la lista, senza la lascia invariata; `DELETE` fisico con i partecipanti)
    - [x] `POST` / `PUT` / `DELETE /agenda/sessions/{id}/participants[/{participantId}]` CRUD partecipanti (partecipante verificato sulla sessione del path → 404; pacchetto di un altro cliente → 400)
    - [x] `POST` / `PUT` / `DELETE /agenda/unavailabilities[/{id}]` CRUD indisponibilità (fine non successiva all'inizio → 400, `DELETE` fisico)
    - [x] validazione sovrapposizioni via `SchedulingService`: una sessione salvata `PLANNED` che si sovrappone a un'altra `PLANNED` o a un'indisponibilità → 409 (POST/PUT sessione); slot liberi con `GET /agenda/free-slots?date=&durationMinutes=` (orario di lavoro in `gestionale.agenda.*`, default 07:00–21:00, passo 30 min)
- [x] **Pagamenti** (`/api/payments`): saldo cliente, lezioni non pagate, estratto conto
    - [x] contratto esposto (DTO + resource + impl), letture in `PaymentService` (cliente sconosciuto o di altro studio → 404)
    - [x] `GET /payments/balances` saldi di tutti i clienti
    - [x] `GET /payments/clients/{clientId}/balance` saldo cliente
    - [x] `GET /payments/clients/{clientId}/unpaid` lezioni non pagate
    - [x] `GET /payments/clients/{clientId}/statement?from=&to=` estratto conto
    - decisioni: *saldo* `chargesCents` = lezioni singole completate (pagate + non) + pacchetti, `paymentsCents` = lezioni singole pagate + pacchetti, `balanceCents` = differenza (da saldare); *balances* = clienti non archiviati (anche a 0) + archiviati con saldo ≠ 0, per cognome/nome; *estratto conto* = storico cliente in `[from, to]` (giorni inclusi, opzionali) dal più vecchio, saldo iniziale = Σ movimenti prima di `from`, finale = iniziale + Σ movimenti nell'intervallo, `from` > `to` → 400
- [x] **Overview** (Panoramica): incassi, spese, utile netto reale, spese personali, migliori clienti, da incassare, netto paga oraria, tabella conversioni (stesse formule della vecchia app Swift)
    - [x] `OverviewResource` (interfaccia, `@RolesAllowed`) + `OverviewResourceImpl` (default `reference` = oggi)
    - [x] `OverviewDto`: `statusRaw` sostituito da `SessionStatus status` tipizzato
    - [x] `GET /overview?reference=` `&anchor=` (mese selezionato): incassi, spese, utile netto, bilancio personale, migliori clienti, netto orario, conversioni; rimossi contatori settimanali e appuntamenti di oggi/domani
    - [x] `POST /payments/clients/{clientId}/settle`: segna come pagate (flag `paid`, nessun ledger) le lezioni singole completate indicate
    - decisioni Panoramica: periodi (settimana lun–dom, mese, anno) intorno ad `anchor`; spese non personali, anno limitato a fine mese, "futuri" = mese successivo–31/12, ricorrenti contate una volta per ogni 1° del mese (rispettando `endDate`); utile netto = neri + bianchi×(1−rivalsa) − INPS − imposte − spese (parametri `gestionale.overview.tax.*`: rivalsa 4%, coeff. 78%, INPS 26,07%, imposte 5%); migliori clienti top 3 per lezioni singole PLANNED/COMPLETED + pacchetti acquistati; netto orario = Σ prezzi (pacchetto = prezzo/capacità) / ore sulle sessioni completate. Rimandati: parametri fiscali per studio, spese automatiche per commissioni carta/Stripe
    - decisioni: *incassi* settimana lun–dom / mese / anno solari contenenti `reference` via `AccountService.potentialIncomeCents`; *previsti* = Σ prezzo partecipanti senza pacchetto di sessioni PLANNED (PROVISIONAL escluse) da `reference` in poi; *contatori* sulle sessioni non annullate della settimana: `plannedLessons` = numero sessioni (lezione di gruppo = 1), `bookedClients` = clienti distinti
- [x] 🚧 **Clienti**: lista/ricerca/filtri (attivi/archiviati), dettaglio con saldo e storico, save draft, archivia
    - [x] `ClientDraftDto` (input; preferenze escluse: snapshot gestito dal flusso sessioni)
    - [x] `ClientRepository` tenant-aware (list attivi, ricerca)
    - [x] `ClientResource` / `ClientResourceImpl` / `ClientService`
    - [x] DTO di output (`ClientSummaryDto` lista, `ClientDetailDto` dettaglio)
    - [x] saldo e storico derivati da `AccountService`: `balanceCents` su dettaglio e lista (una query aggregata), `history` dal più recente (`lesson`, `lesson_payment`, `package`, `package_payment`)
- [x] **Report** (`/api/report`): incassi per periodo/metodo, ore lavorate, fasce orarie, media oraria, forfettario
    - [x] contratto esposto (`ReportDto`/`ForfettarioDto` + `ReportResource` + impl), calcoli in `ReportService` (nessun mapper: DTO di sole cifre calcolate)
    - [x] `GET /report?from=&to=&granularity=WEEK|MONTH` incassi per metodo, ore lavorate, fasce orarie, media oraria, incassi vs spese
    - [x] `GET /report/forfettario?year=` stima forfettario dell'anno solare
    - decisioni: *intervallo* `[from, to]` giorni inclusi (semiaperto `[from 00:00, to+1 00:00)`), default anno solare corrente, `granularity` default MONTH, `from` > `to` → 400; *incasso* = `AccountService.potentialIncomeCents`, lezioni singole pagate sul metodo del partecipante, pacchetti acquistati sul metodo del pacchetto, lezioni singole non pagate in `unpaidCents`, `byMethod` con tutti i metodi (anche 0) in ordine enum, `blackCents` = voci in nero già incluse nel totale; *ore lavorate* = sessioni COMPLETED nell'intervallo (gruppo/corso = 1) e Σ minuti; *fasce orarie* = per ora di inizio, durata intera sull'ora di inizio, solo ore con sessioni; *media oraria* = arrotondamento half-up di incasso × 60 / minuti (0 senza minuti); *incassi vs spese* = settimane lun–dom o mesi solari tagliati sull'intervallo + riga totali, incasso potenziale del periodo, spese aziendali/personali alla loro data (ricorrenti non espanse), netto = incasso − spese aziendali; *forfettario* (anno solare, stima, principio di cassa) ricavi = lezioni singole pagate completate + pacchetti acquistati, `is_black` escluso e mostrato a parte, imponibile = ricavi × coefficiente, INPS gestione separata = imponibile × aliquota INPS, imposta = (imponibile − INPS) × aliquota, ogni passo arrotondato half-up, soglia residua (anche negativa) e superamento
    - ⚠️ parametri forfettario `gestionale.forfettario.*` (coefficiente 78%, aliquota 15%, INPS 26,07%, soglia 85.000 €) sono default provvisori **da confermare per Paola** (coefficiente 78% vs 67%, aliquota 15% vs 5%)
- [x] Smoke test registrazione resource (`ResourceRegistrationSmokeTest`) + isolamento tenant sulle nuove letture (`ResourceTenantIsolationTest`)
- [x] Decisioni risolte: enum JSON = nomi Java (es. `COMPLETED`; in input si accetta anche il valore `raw()`); `DELETE` sessione = cancellazione fisica con partecipanti; stub non implementati → 501
    - eccezione: `TokenResponse.role` del login resta il valore `raw()` (`admin`/`user`), come nei gruppi JWT; è una `String`, non un enum serializzato
    - errori di regola di business (400/409) con corpo `ApiError` via `BusinessRuleException`; `POST .../restore` accettano richieste senza `Content-Type`

## Phase 3: Logica di business (servizi derivati) 🧠
**Obiettivo**: riempire i servizi stub con la logica, tutta derivata dagli eventi.

- [x] **AccountService**: saldo cliente, storico e incasso potenziale, derivati da sessioni completate + pacchetti
    - Decisioni Phase 3 (E1):
        - *saldo cliente* = Σ prezzo partecipanti senza pacchetto, sessione completata, `paid = false` (i pacchetti si addebitano e si pagano all'acquisto: netto 0; le lezioni coperte da pacchetto non generano addebito)
        - *incasso (potenziale)* in un intervallo = Σ prezzo partecipanti senza pacchetto di sessioni completate nell'intervallo (pagati + non pagati) + Σ prezzo pacchetti acquistati nell'intervallo, calcolato da `AccountService.potentialIncomeCents` (da riusare in Overview/Report)
        - `is_black` ignorato da saldo e incasso; `/api/payments` e `/api/overview` implementati (vedi Phase 2)
- [x] **PackageService**: crediti residui = `capacity − partecipanti con pacchetto e sessione completata`; validazione scadenza
    - [ ] aggiornamento `preferredPackageId` del cliente all'acquisto (rimandato)
    - [x] `PUT /packages/{id}` (cliente, tipo e servizio immutabili; capacità non sotto le lezioni usate) e `DELETE /packages/{id}` (409 se usato o referenziato); pacchetti TIME con `expiresOn` obbligatoria
- [x] **SchedulingService**: validazione sovrapposizioni (solo per `planned`), indisponibilità, slot liberi
- [x] **SessionService**: completamento sessione (effetti derivati, idempotente), reschedule, stati
    - `POST /agenda/sessions/{id}/complete` (senza body, idempotente: 200 anche se già completata) e `POST /agenda/sessions/{id}/reschedule {startDate, durationMinutes?}` (solo da PLANNED/PROVISIONAL, 409 su slot occupato)
    - transizioni (valide anche su `PUT /agenda/sessions/{id}`): stesso stato sempre ok; PROVISIONAL ↔ PLANNED; PROVISIONAL/PLANNED → COMPLETED/CANCELLED/NO_SHOW; COMPLETED/CANCELLED/NO_SHOW → PLANNED (riapertura); altro → 400
    - al completamento (complete, POST/PUT sessione, aggiunta/modifica partecipante su sessione completata): pacchetto scaduto all'inizio sessione o pacchetto LESSONS senza crediti residui → 400 col cliente, nulla salvato; pacchetti TIME solo scadenza
    - [x] snapshot preferenze cliente alla creazione sessione (pacchetto, orario, durata, prezzo del primo partecipante; servizio/tariffa preferiti non toccati)
    - [x] `GET /agenda/sessions?clientId&packageId&courseId&from&to&status` (filtri in AND, giorni inclusi, più recenti prima)
- [x] **Course occurrences**: generazione occorrenze dal template corso come `training_session` (`CourseService.generateOccurrences`)
    - `POST /courses/{id}/occurrences {from, to}` (date incluse, max 26 settimane): sessioni PLANNED nel giorno del corso all'ora del template, durata/servizio dal template, partecipanti = iscritti attivi (loro pacchetto, prezzo 0); idempotente, le date saltate sono elencate in `skipped` (`ALREADY_EXISTS` = sessione del corso già a quell'ora in qualsiasi stato, `OVERLAP`, `UNAVAILABLE`); corso non attivo / intervallo non valido → 400
    - `DELETE /courses/{id}`: occorrenze PLANNED future → CANCELLED; il ripristino non le ricrea; modifiche al template non toccano le occorrenze esistenti

**Decisioni Phase 3**:
- **D1** completamento/reschedule con endpoint dedicati (`complete`, `reschedule`); tutte le transizioni di stato (anche via `PUT`) passano dalle stesse regole; NO_SHOW: nessun addebito, nessun credito consumato
- **D2** occorrenze corso esplicite e idempotenti (`POST /courses/{id}/occurrences`); disattivazione → occorrenze PLANNED future annullate
- **D3** pacchetto scaduto (`expiresOn` < inizio sessione) → 400 alla prenotazione e al completamento; crediti verificati solo al completamento e solo per pacchetti LESSONS → 400 col cliente, nulla salvato
- **E1** saldo cliente e incasso potenziale: vedi definizioni sotto AccountService
- **E2** sovrapposizioni: si verifica solo una sessione PLANNED salvata, contro altre PLANNED e indisponibilità → 409; creare un'indisponibilità sopra sessioni esistenti resta consentito
- **E3** slot liberi `GET /agenda/free-slots?date=&durationMinutes=`, orario di lavoro in config (default 07:00–21:00, passo 30 min)
- **E4** `balanceCents` valorizzato anche nella lista clienti, con una query aggregata
- **D4** pacchetto legato a un servizio (`lesson_package.service_id` obbligatorio): paga solo sessioni con lo stesso servizio; regola unica in `PackageService.checkServiceMatch`, applicata da `SessionService.checkPackageServices` sullo stato finale della sessione e da `CourseService` su iscrizione e cambio servizio del corso
- **E5** `preferredPackageId` all'acquisto rimandato; snapshot preferenze alla creazione sessione fatto (fase push-overview)

## Phase 3b: Notifiche push, Panoramica, completamento backend ✅
- [x] Web Push: `GET/PUT /notifications/preferences`, `GET /push/vapid-public-key`, `POST/DELETE /push/subscriptions` (upsert per endpoint, rebind al chiamante), `POST /push/test` (solo con `PUSH_TEST_ENDPOINT`)
- [x] Scheduler (`NotificationScheduler`, 60 s) per studio via `TenantRunner`; tipi `lessonStart` e `dailySummary` (guadagno previsto = lezioni singole PLANNED/COMPLETED del giorno); `notification_log` per l'idempotenza; sottoscrizioni 404/410 eliminate
- [x] Crittografia Web Push solo JDK (RFC 8291/8292), self-check all'avvio e nello smoke test nativo
- [x] Fuso orario dello studio (`studio.time_zone`, default Europe/Rome) per "oggi" di Panoramica/Agenda e per lo scheduler
- [x] Panoramica: appuntamenti di domani, durata/servizio/corso, "Da incassare" per cliente
- [x] Panoramica web completa (come la Swift): incassi, spese, utile netto reale, spese personali/bilancio, migliori clienti, netto paga oraria, conversioni, "Da incassare" con "Salda" (`POST /payments/clients/{id}/settle`), selettore del mese; rimossi appuntamenti oggi/domani e contatori settimanali. Note generali non portate
- [x] Clienti: filtro `status`, restore senza body, preferenze e `birthDate:null` sul PUT, `createdAt/updatedAt`
- [x] Servizi: `sortOrder` tariffe, salvataggio atomico servizio + tariffe, nomi distinti, ultima tariffa attiva non archiviabile, durata ≤ 1440
- [x] Corsi: `enrolledCount`, iscrizione propagata alle occorrenze future, generazione che salta i pacchetti scaduti
- [x] Spese: commissioni automatiche (`expense:fee:`) in sola lettura; corpi `ApiError` per 401/400 di auth; body fino a 40 MB

## Phase 4: Reporting & Export 📈 (⏸ rinviata su richiesta dell'utente)
Le schermate Contabilità, fatture e Report sono fuori dalla roadmap attuale, rinviate su
richiesta dell'utente. Gli endpoint già fatti restano disponibili ma non si estendono.
- [x] Dashboard incassi vs spese per periodo, servito da `GET /report`
- [x] Statistiche ore lavorate, fasce orarie, media oraria, servito da `GET /report`
- [x] Estratto conto cliente (saldo iniziale/finale per intervallo), servito da `GET /payments/clients/{id}/statement`
- ⏸ Export CSV/PDF (documento non fiscale): rinviato su richiesta dell'utente
- ⏸ Fatture (`invoice`): rinviate su richiesta dell'utente

## Phase 5: Produzione 🚀
- [x] Autenticazione (JWT) e autorizzazione (ruoli) — vedi Phase 1b
- [ ] Hardening config PostgreSQL (pool)
- [x] Segreti DB/CORS via env dello stack
- [x] Chiave JWT via secret (env, fuori dal classpath): in locale `config/jwt/`, negli stack `JWT_PRIVATE_KEY`/`JWT_PUBLIC_KEY`
- [x] Swagger UI disattivata in prod
- [ ] Più operatori per studio (estensione del modello account)
- [x] Dockerizzazione e CI/CD
  - Immagine nativa multi-stage (Mandrel, linux/amd64): `src/main/docker/Dockerfile.native-multistage`
  - CI GitHub Actions: test su ogni PR/push, build + smoke test + push su GHCR da `master` e dai tag `vX.Y.Z`
  - Stack Portainer con PostgreSQL + backup giornaliero: `deploy/portainer/stack.yml`
  - Cleanup settimanale delle immagini dev su GHCR

## Fuori ambito MVP
Pagamenti manuali, acconti, rimborsi, allocazioni pagamento→addebito, saldi storici
importati, fatturazione elettronica. Reintroducibili (con eventuale tabella dedicata)
solo quando emerge un caso d'uso reale.
