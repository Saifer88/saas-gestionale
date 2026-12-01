from edit_util import edit

ROOT = '/Users/pirrima001/coding/personal/saas-gestionale/'

edit(ROOT + 'README.md', [
('''Al primo avvio crea l'account `admin@example.com` / `admin` (personalizzabile con
`DEV_EMAIL` / `DEV_PASSWORD`). Ctrl-C ferma entrambi.''',
 '''Al primo avvio crea l'account `admin@example.com` / `admin` (personalizzabile con
`DEV_EMAIL` / `DEV_PASSWORD`) e genera con `openssl` una coppia VAPID di sviluppo in
`config/vapid/vapid.env` (git-ignored), esportata a Quarkus insieme a
`PUSH_TEST_ENDPOINT=true`. Ctrl-C ferma entrambi.

Lo schema Liquibase non è ancora rilasciato ed è un unico changelog iniziale: quando
cambia (es. nuove colonne in una `createTable`), il DB H2 locale esistente va ricreato
con `./dev.sh --reset-db` (altrimenti Liquibase segnala un errore di checksum).'''),
('''### Migrazioni database''', '''### Notifiche push (Web Push)
Due tipi, attivabili singolarmente per account (Impostazioni → Notifiche,
`GET/PUT /api/notifications/preferences`):
- **Inizio lezione** (`lessonStart`): per le sessioni PLANNED, `minutesBefore` ∈
  {0, 5, 15, 30, 60} minuti prima (default 15); inviata ancora fino a 5 minuti dopo
  l'inizio se il job era fermo, mai dopo.
- **Riepilogo giornata** (`dailySummary`): all'ora scelta (default 07:30, entro 3 ore,
  una volta al giorno) nel fuso dello studio: numero di appuntamenti del giorno (PLANNED,
  PROVISIONAL, COMPLETED; un gruppo conta 1) e, se `includeAmount` (default sì), il
  guadagno previsto = Σ prezzi dei partecipanti **senza pacchetto** delle sessioni PLANNED
  o COMPLETED del giorno (pagati o no, bianco/nero ignorato). Giorno senza appuntamenti:
  nessuna notifica.

I payload (`{type,title,body,url,tag}`) non contengono nomi né dati personali; `url` è un
path dell'app (`/agenda?vista=giorno&data=…[&sessione=…]`). Il job
(`NotificationScheduler`, ogni 60 s) gira senza richiesta autenticata: scorre gli studi
attivi e lavora su ciascuno dentro `TenantRunner`, quindi ogni accesso ai dati resta
filtrato per studio. Ogni invio è registrato in `notification_log` prima di partire (al
massimo una volta). Le sottoscrizioni a cui il push service risponde 404/410 vengono
eliminate. Crittografia (RFC 8291 `aes128gcm`, JWT VAPID ES256) solo con il JDK, senza
librerie esterne: all'avvio un self-check logga `Web Push self-check OK`.

Il fuso dello studio è `studio.time_zone` (default `Europe/Rome`; fallback
`gestionale.studio.default-time-zone`). `POST /api/push/test {type}` invia una notifica
reale ai dispositivi del chiamante e risponde 404 se `PUSH_TEST_ENDPOINT` non è `true`
(attivo in dev e test; `GET /api/push/vapid-public-key` restituisce `testEnabled`). Senza
chiavi VAPID il push è disattivato: la chiave pubblica risponde 503 e il job non fa nulla.

### Migrazioni database'''),
('''Incolla i due valori nelle variabili d'ambiente dello stack, poi conserva le chiavi in
un posto sicuro (non nel repo). Cambiare la chiave invalida i token già emessi.''',
 '''Incolla i due valori nelle variabili d'ambiente dello stack, poi conserva le chiavi in
un posto sicuro (non nel repo). Cambiare la chiave invalida i token già emessi.

### Chiavi VAPID per gli stack (Web Push)
Anche qui una coppia **per ambiente**, generata fuori dal repo (P-256, chiavi raw in
base64url):
```bash
hex=$(openssl ecparam -name prime256v1 -genkey -noout | openssl ec -outform DER | xxd -p | tr -d '\\n')
b64url() { xxd -r -p | base64 | tr '+/' '-_' | tr -d '=\\n'; }
echo "VAPID_PRIVATE_KEY=$(echo "${hex:14:64}" | b64url)"   # 43 caratteri
echo "VAPID_PUBLIC_KEY=$(echo "${hex##*034200}" | b64url)" # 87 caratteri
```
Cambiare la coppia invalida tutte le sottoscrizioni dei dispositivi (gli utenti devono
riattivare le notifiche).'''),
('''| `JWT_PUBLIC_KEY` | sì | — | Chiave pubblica, corpo PEM su una riga |''',
 '''| `JWT_PUBLIC_KEY` | sì | — | Chiave pubblica, corpo PEM su una riga |
| `VAPID_PUBLIC_KEY` | sì | — | Chiave pubblica VAPID (P-256 raw, base64url) |
| `VAPID_PRIVATE_KEY` | sì | — | Chiave privata VAPID (scalare raw, base64url) |
| `VAPID_SUBJECT` | sì | — | Contatto per i push service (`mailto:…`) |
| `PUSH_TEST_ENDPOINT` | no | `false` | `true` solo sullo stack dev: abilita `POST /api/push/test` |'''),
('''con chiavi JWT da env e verifica health, login, `GET /api/overview` e Swagger UI spenta (404).''',
 '''con chiavi JWT e VAPID da env e verifica health, login, `GET /api/overview`, Swagger UI
spenta (404) e il Web Push in modalità nativa (self-check all'avvio, chiave VAPID,
sottoscrizione e `POST /api/push/test`, che cifra e firma davvero).'''),
('''- [ ] Resource per view + servizi di dominio (saldi, crediti, calendario).
- [ ] Reporting (incassi, ore lavorate, estratto conto, forfettario).''',
 '''- [x] Resource per view + servizi di dominio (saldi, crediti, calendario).
- [x] Notifiche push (inizio lezione, riepilogo giornata) con scheduler multi-studio.
- [ ] Schermate Contabilità e Report: rinviate su richiesta dell'utente (gli endpoint
  `/api/report` e `/api/payments` esistenti restano, non sono più in roadmap).'''),
('''- [x] Schema database (13 tabelle: 11 dominio + studio + account) in Liquibase.''',
 '''- [x] Schema database (16 tabelle: 11 dominio + 3 notifiche + studio + account) in Liquibase.'''),
('''## 📊 Schema del database (13 tabelle: 11 dominio + studio/account)''',
 '''## 📊 Schema del database (16 tabelle: 11 dominio + 3 notifiche + studio/account)'''),
('''| 11 | `course_participant` | Iscrizioni ai corsi |''',
 '''| 11 | `course_participant` | Iscrizioni ai corsi |
| 12 | `push_subscription` | Dispositivi Web Push di un account (endpoint unico) |
| 13 | `notification_preference` | Preferenze notifiche per account |
| 14 | `notification_log` | Notifiche già inviate (idempotenza) |'''),
])

edit(ROOT + 'PLAN.md', [
('''    - [ ] aggiornamento `preferredPackageId` del cliente all'acquisto (rimandato)''',
 '''    - [ ] aggiornamento `preferredPackageId` del cliente all'acquisto (rimandato)
    - [x] `PUT /packages/{id}` (cliente, tipo e servizio immutabili; capacità non sotto le lezioni usate) e `DELETE /packages/{id}` (409 se usato o referenziato); pacchetti TIME con `expiresOn` obbligatoria'''),
('''    - [ ] snapshot preferenze cliente al salvataggio sessione (rimandato)''',
 '''    - [x] snapshot preferenze cliente alla creazione sessione (pacchetto, orario, durata, prezzo del primo partecipante; servizio/tariffa preferiti non toccati)
    - [x] `GET /agenda/sessions?clientId&packageId&courseId&from&to&status` (filtri in AND, giorni inclusi, più recenti prima)'''),
('''- **E5** `preferredPackageId` all'acquisto e snapshot preferenze al salvataggio sessione rimandati''',
 '''- **E5** `preferredPackageId` all'acquisto rimandato; snapshot preferenze alla creazione sessione fatto (fase push-overview)

## Phase 3b: Notifiche push, Panoramica, completamento backend ✅
- [x] Web Push: `GET/PUT /notifications/preferences`, `GET /push/vapid-public-key`, `POST/DELETE /push/subscriptions` (upsert per endpoint, rebind al chiamante), `POST /push/test` (solo con `PUSH_TEST_ENDPOINT`)
- [x] Scheduler (`NotificationScheduler`, 60 s) per studio via `TenantRunner`; tipi `lessonStart` e `dailySummary` (guadagno previsto = lezioni singole PLANNED/COMPLETED del giorno); `notification_log` per l'idempotenza; sottoscrizioni 404/410 eliminate
- [x] Crittografia Web Push solo JDK (RFC 8291/8292), self-check all'avvio e nello smoke test nativo
- [x] Fuso orario dello studio (`studio.time_zone`, default Europe/Rome) per "oggi" di Panoramica/Agenda e per lo scheduler
- [x] Panoramica: appuntamenti di domani, durata/servizio/corso, "Da incassare" per cliente
- [x] Clienti: filtro `status`, restore senza body, preferenze e `birthDate:null` sul PUT, `createdAt/updatedAt`
- [x] Servizi: `sortOrder` tariffe, salvataggio atomico servizio + tariffe, nomi distinti, ultima tariffa attiva non archiviabile, durata ≤ 1440
- [x] Corsi: `enrolledCount`, iscrizione propagata alle occorrenze future, generazione che salta i pacchetti scaduti
- [x] Spese: commissioni automatiche (`expense:fee:`) in sola lettura; corpi `ApiError` per 401/400 di auth; body fino a 40 MB'''),
('''## Phase 4: Reporting & Export 📈
- [x] Dashboard incassi vs spese per periodo, servito da `GET /report`
- [x] Statistiche ore lavorate, fasce orarie, media oraria, servito da `GET /report`
- [x] Estratto conto cliente (saldo iniziale/finale per intervallo), servito da `GET /payments/clients/{id}/statement`
- [ ] Export CSV/PDF (documento non fiscale)''',
 '''## Phase 4: Reporting & Export 📈 (⏸ rinviata su richiesta dell'utente)
Le schermate Contabilità, fatture e Report sono fuori dalla roadmap attuale, rinviate su
richiesta dell'utente. Gli endpoint già fatti restano disponibili ma non si estendono.
- [x] Dashboard incassi vs spese per periodo, servito da `GET /report`
- [x] Statistiche ore lavorate, fasce orarie, media oraria, servito da `GET /report`
- [x] Estratto conto cliente (saldo iniziale/finale per intervallo), servito da `GET /payments/clients/{id}/statement`
- ⏸ Export CSV/PDF (documento non fiscale): rinviato su richiesta dell'utente
- ⏸ Fatture (`invoice`): rinviate su richiesta dell'utente'''),
])
print("docs ok")
