# Gestionale Paola — frontend

PWA mobile-first (con layout desktop dedicato) che porta sul browser le funzioni dell'app
SwiftUI `paola_gestionale`. Parla con il backend Quarkus della root del repository
(`/api`, JWT bearer). Fase 1: login, Impostazioni (tema, lingua, account, notifiche,
installazione), Clienti, Spese, Servizi. Fase 2: Agenda, Pacchetti, Corsi, storico
appuntamenti del cliente e azioni rapide dalla scheda cliente.

Stack: Vite 7 + React 19 + TypeScript strict, Tailwind CSS v4 + shadcn/ui (Radix),
TanStack Query 5, React Router 7 (library mode), react-hook-form + zod, i18next,
date-fns, sonner, vaul, vite-plugin-pwa (`injectManifest`, service worker `src/sw.ts`).
Test: Vitest + Testing Library + msw/node; e2e Playwright (Chromium) + axe.

## Avvio

Node ≥ 22 (CI e immagine usano Node 24).

```bash
cd frontend
npm ci
npm run dev           # http://localhost:5173, tutto simulato (mock in-page)
npm run dev:backend   # backend reale su :8080 (./mvnw quarkus:dev nella root) via proxy Vite
```

In modalità mock il login accetta qualsiasi email e password non vuota (pulsante
"Usa credenziali demo"). Con `dev:backend` servono le credenziali di un account reale
(vedi "Primo admin" nel README della root). Tutti gli endpoint usati dal frontend esistono sul
backend: con `dev:backend` nulla è simulato (`gapHandlers` è vuoto). `./dev.sh` nella root avvia
backend e frontend insieme (chiavi VAPID generate in `config/vapid/`, `PUSH_TEST_ENDPOINT=true`);
`./dev.sh --mock` avvia solo il frontend con tutti i mock.

## Script

| Script                                        | Cosa fa                                                                                                                                                                                                                    |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run dev`                                 | Dev server con mock e latenza simulata (`.env.development`)                                                                                                                                                                |
| `npm run dev:backend`                         | Dev server contro Quarkus su `:8080`, mock solo per i gap (`.env.backend`)                                                                                                                                                 |
| `npm run build`                               | Build di produzione, mock esclusi dal bundle (`tsc -b && vite build`)                                                                                                                                                      |
| `npm run build:mock` / `npm run preview:mock` | Build di produzione con mock, servita su `:4173` (e2e, prove PWA)                                                                                                                                                          |
| `npm run lint` / `npm run typecheck`          | ESLint (typescript-eslint strict, jsx-a11y) / `tsc -b`                                                                                                                                                                     |
| `npm test`                                    | Vitest una volta (`npm run test:watch` in watch)                                                                                                                                                                           |
| `npm run test:e2e`                            | Playwright su 4 progetti: `mobile-light`, `mobile-dark`, `desktop-light`, `desktop-dark`. Avvia da solo `build:mock` + `preview:mock`. `SCREENSHOT_DIR=<dir>` salva gli screenshot lì (default `test-results/screenshots`) |
| `npm run test:e2e:postgres`                   | Smoke Chromium su ogni PR: PWA compilata senza mock, backend Quarkus e PostgreSQL 16 usa e getta. |
| `npm run check:gaps`                          | Fallisce se un endpoint simulato non è nello snapshot OpenAPI né in `BACKEND_GAPS.md`                                                                                                                                      |
| `npm run gen:api`                             | Rigenera `src/api/schema.d.ts` da `openapi/openapi.json`                                                                                                                                                                   |
| `npm run gen:icons`                           | Rigenera le icone PWA da `public/logo.svg` e il badge notifiche da `public/notification-badge.svg`                                                                                                                                                                    |
| `npm run format`                              | Prettier                                                                                                                                                                                                                   |

La prima volta, per gli e2e: `node_modules/.bin/playwright install chromium`.
La suite mock a quattro progetti resta locale. Il job PR `pwa-postgres-smoke` fa il login con
l’admin di bootstrap e cambia la password. Prepara cliente e servizio via API, assegna dalla
PWA un pacchetto da due lezioni, pianifica una sessione via API e la completa dall’agenda.
Controlla nella PWA `2/2` prima e `1/2` anche dopo il ricaricamento.

Per riprodurlo dalla root (JDK 21, Node 24, Docker), usare **un database vuoto dedicato per
ogni esecuzione**. Playwright avvia e arresta Quarkus (`18084`, chiavi JWT effimere) e
Vite preview (`4184`); la porta `55484` è riservata al database di test:

```bash
./mvnw -B package -DskipTests
cd frontend
npm ci
npx playwright install chromium
docker run --rm -d --name pwa-smoke-db -p 127.0.0.1:55484:5432 \
  -e POSTGRES_USER=gestionale -e POSTGRES_PASSWORD=smoke -e POSTGRES_DB=postgres postgres:16-alpine
# Attendere "accepting connections" prima di eseguire il test.
docker exec pwa-smoke-db pg_isready -h 127.0.0.1 -U gestionale -d postgres
npm run test:e2e:postgres
docker stop pwa-smoke-db
```

### Rigenerare i tipi API

Lo snapshot `openapi/openapi.json` viene dal backend, senza modifiche al codice Java:

```bash
cd ..   # root del repository
./mvnw -q -DskipTests package -Dquarkus.smallrye-openapi.store-schema-directory=$PWD/frontend/openapi
rm -f frontend/openapi/openapi.yaml
cd frontend && npm run gen:api
```

In alternativa, con `./mvnw quarkus:dev` attivo:
`curl -s 'http://localhost:8080/q/openapi?format=json' > openapi/openapi.json`.
`src/api/types.ts` dà nomi brevi ai tipi generati e dichiara a mano i tipi dei gap.

## Modalità privacy (importi nascosti)

Il pulsante occhio ("Nascondi importi", `aria-pressed`) nasconde ogni importo: nell'header sotto `lg`,
nella sidebar da `lg`, e come interruttore in Impostazioni. La preferenza è per dispositivo
(`localStorage` `gestionale.hideAmounts`, sincronizzata tra schede, non cancellata dal logout).
Regole per chi scrive UI:

- gli importi in JSX si rendono **solo** con `<MoneyText>` (da nascosti non mettono il valore nel DOM;
  `peek={false}` dentro link/button);
- gli importi in stringhe (opzioni di select, testi i18n, dialog, toast) passano da `useAmountFormatter()`;
- `formatCents` è vietato fuori da `MoneyText`/`privacy/usePrivacy.ts`. Il guard è un test unit
  (`src/privacy/__tests__/guard.test.ts`, eseguito da `npm test`) che fallisce anche su
  `Intl.NumberFormat` valuta, `toLocaleString`, `€` nel codice e chiavi i18n con parametri importo non
  rivisti.

## Architettura

```
frontend/
├── openapi/openapi.json      # snapshot del contratto backend (generato)
├── public/                   # logo, icone PWA, theme-init.js (tema prima del paint)
├── nginx/                    # configurazione del container (template + header di sicurezza)
├── scripts/check-gaps.mjs
├── e2e/                      # Playwright: fixtures (login, screenshot, axe) + spec per area
└── src/
    ├── main.tsx              # bootstrap: i18n, tema, query client, router, service worker
    ├── sw.ts                 # service worker: precache, fallback di navigazione, push
    ├── app/                  # router, shell (Sidebar ≥ lg, BottomTabBar < lg), sections.ts
    ├── auth/                 # sessione (localStorage), AuthProvider, RequireAuth, LoginPage
    ├── theme/                # ThemeProvider (system | light | dark)
    ├── i18n/                 # i18next, resources.ts, locales/<lingua>/<namespace>.json
    ├── api/                  # http.ts (apiFetch, errori, mock in-page), moduli per area, query keys
    ├── mocks/                # db in memoria + seed + handler MSW per area
    ├── lib/                  # money (centesimi), text (normalizzazione Swift), dates, hook
    ├── components/ui/        # shadcn/ui
    ├── components/app/       # componenti dell'app (PageHeader, ResponsiveSheet, MoneyText, …)
    └── features/<area>/      # agenda, clients, courses, expenses, packages, services,
        │                     # settings, notifications, pwa
        └── domain/           # logica pura portata dallo Swift, con test
```

### Aree, route e sheet

Sotto `lg` la barra inferiore mantiene cinque voci a tutte le larghezze: Panoramica,
Oggi (`/panoramica/oggi`), Agenda, Pacchetti e Spese. Agenda è centrale e ha sempre uno
sfondo; il riempimento pieno e l'indicatore segnalano quando è selezionata. Su Clienti e
sulle altre sezioni secondarie nessuna voce della barra è selezionata.
Il pulsante «Menu» nell'header,
anche nelle schede di dettaglio e sui telefoni stretti, apre un pannello da destra con
Clienti, Corsi, Servizi, Impostazioni e, per gli amministratori, Utenti e studi, oltre alle
sezioni principali. La selezione chiude il pannello; sono disponibili anche chiusura
esplicita, tocco sullo sfondo ed Escape. Le animazioni rispettano il movimento ridotto.
Il titolo compatto rimane visibile durante lo scorrimento, sotto l'eventuale banner DEV
(la sua altezza viene misurata per evitare sovrapposizioni).
Da `lg` la sidebar sostituisce la barra inferiore.
La pagina iniziale è `/panoramica` (`DEFAULT_PATH`).

La scheda cliente mostra prima il prossimo appuntamento programmato o provvisorio,
il residuo del pacchetto e il saldo. L'appuntamento apre la seduta in Agenda; il residuo
apre il pacchetto collegato alla seduta o, in sua assenza, quello preferito se utilizzabile,
poi il primo utilizzabile o l'ultimo acquistato. Per i pacchetti a tempo compare la scadenza,
non un numero di lezioni. Seguono le azioni di prenotazione e assegnazione (solo per clienti
attivi), poi anagrafica, informazioni, anamnesi e movimenti.

Un'icona, un significato: il pulsante nell'header (< `lg`) usa
l'hamburger (`Menu`, nome accessibile «Menu»); i menu di azioni di una
schermata (es. Agenda) usano i tre puntini verticali (`EllipsisVertical`).

| Route                                 | Pagina                            | Parametri URL                                                                                                                                                                                          |
| ------------------------------------- | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `/panoramica`                         | Panoramica | Confronto mensile, situazione di oggi e dettagli; dai pacchetti attivi si apre il singolo pacchetto. |
| `/agenda`                             | Agenda giorno / settimana / mese  | `vista=giorno\|settimana\|mese`, `data=YYYY-MM-DD`, `stato`, `q`; sheet `sessione=<id>`, `appuntamento=new\|<id>` (+ `inizio=YYYY-MM-DDTHH:mm`, `cliente`), `sposta=<id>`, `indisponibilita=new\|<id>` |
| `/clienti`, `/clienti/:id`            | Elenco e scheda cliente           | `filtro`; sheet `editor`, `anamnesi`, `appuntamento=new` e `pacchetto=new` (azioni rapide, cliente fisso)                                                                                              |
| `/clienti/:id/appuntamenti`           | Storico appuntamenti del cliente  | `stato` (tutti gli stati, anche Annullata)                                                                                                                                                             |
| `/pacchetti`, `/pacchetti/:id`        | Elenco e dettaglio pacchetto      | `cliente`, `disponibili=1`; sheet `pacchetto=new` (+ `tipo=lezioni\|tempo`) o `pacchetto=edit`                                                                                                         |
| `/corsi`, `/corsi/:id`                | Elenco e dettaglio corso          | `inattivi=1`; sheet `corso=new\|edit`, `iscrizione=new`, `genera=1`                                                                                                                                    |
| `/spese`, `/servizi`, `/impostazioni` | Fase 1                            | sheet `spesa`, `servizio`                                                                                                                                                                              |
| `/condividi`                          | Contatto condiviso (Android)      | `nome`, `cognome`, `telefono` (ripetibile), `errore=1`; vedi «WhatsApp e numeri dei clienti»                                                                                                          |

Clienti, Pacchetti e Corsi sopra `lg` sono master–detail (elenco 360px a sinistra).
Le pagine delle sezioni sono caricate su richiesta dal router; il service worker
continua a precaricare i relativi file statici per l'uso offline della shell.

La cache delle API e le bozze dei moduli sono isolate per account, studio e ruolo.
Il cambio di identità in un'altra scheda riparte con una cache vuota anche se la
pagina aperta rimane la stessa.

**Utenti e studi** (`/utenti`, `src/features/admin`, solo ruolo `admin`): sezione del gruppo
«Applicazione», prima di Impostazioni; si apre da «Menu»/`/altro` o
dalla sidebar e `sectionsForRole` la toglie ai `user`. Un `user` che apre l'URL vede la vista 403
(`RequireAdmin`); il backend risponde 403 comunque. Due schede (`?scheda=studi`; default Utenti) con
ricerca, filtro di stato (`?stato=active|inactive|all`; default Tutti per gli utenti, Attivi per gli
studi) e sheet `?utente=new|<id>` / `?studio=new|<id>`. «Elimina» è **disattiva/riattiva** (mai
cancellazione), con `ConfirmDialog` alla disattivazione. Il backend genera la password temporanea
(12 caratteri, 72 ore) alla creazione e al «Reimposta password»: `TemporaryPasswordDialog` la mostra
**una volta** (copia negli appunti, si chiude solo col pulsante, mai nella cache di TanStack Query:
`gcTime: 0`). Gli errori di business (`ApiError.code`: `EMAIL_TAKEN`, `LAST_ADMIN`,
`SELF_DEACTIVATION`, …) diventano messaggi in `features/admin/errors.ts`.
**Prima password** (`/imposta-password`, fuori dalla shell): con `mustChangePassword` (login con
password temporanea) `RequireAuth` porta solo lì (il backend risponde 403 `PASSWORD_CHANGE_REQUIRED`
a tutto il resto, e `http.ts` allinea la sessione). Il cambio password restituisce un nuovo token
(`replaceSession`): il vecchio è revocato dal backend. Mock: account demo `paola@studio.it` (admin) e
`luca@palestra.it` (user); un'email sconosciuta entra come Paola, come prima.

**Panoramica** (`src/features/overview`, `GET /api/overview?reference=<oggi>&anchor=<mese>&includeUnpaid=false`,
`GET /api/overview/unpaid`,
`POST /api/payments/clients/{id}/settle`): il mese selezionato si apre con il netto, seguito da incassi, spese e tasse
(rivalsa INPS + imposte + INPS),
con cifre esatte e una barra interattiva che ripartisce gli incassi tra netto, spese e tasse.
Il netto si seleziona direttamente dall’importo principale.
Gli importi di riepilogo e le barre raggiungono il valore finale in 200 ms, senza attese
in sequenza. Con «Riduci movimento» i valori appaiono subito.
Se i costi superano gli incassi, la quota scoperta è tratteggiata. In modalità privacy
la barra è nascosta. Segue
il gruppo «a oggi»: «Da incassare» usa un riepilogo per cliente indipendente dal mese selezionato
e mostra totale, numero di clienti e i primi tre saldi, con
la possibilità di espandere l'elenco. Il saldo comprende lezioni e pacchetti; l'incasso delle
lezioni conferma solo i partecipanti elencati, per l'importo esatto, e non salda i pacchetti.
«Pacchetti attivi» mostra solo pacchetti a lezioni già acquistati, non scaduti e non esauriti.
La barra distingue disponibili (verde petrolio), prenotate (rame: pianificate o provvisorie) e fatte
(grigio); le prenotazioni oltre capienza sono segnalate senza rendere negative le disponibili.
Cambiando mese si aggiornano solo le cifre del periodo: situazione di oggi e conversioni rimangono leggibili.
Il dettaglio del periodo (`?mese=<scarto>`, ‹ › e icona per il mese corrente) mostra incassi (mese e anno solare),
spese (mese e da gennaio a fine mese), utile netto reale (mese e anno: neri, bianchi, rivalsa INPS, INPS,
imposte, spese, netto), spese personali e bilancio personale, migliori clienti (top 3 mese/anno);
il netto annuale e il relativo grafico considerano incassi e spese fino a oggi nell'anno corrente,
oppure l'intero anno per gli anni passati, indipendentemente dal mese selezionato.
il guadagno medio mensile netto è in evidenza all'inizio della pagina, arrotondato all'euro
per la sola visualizzazione, con l'anno selezionato
in alto e una spiegazione accessibile tramite il pulsante informativo. È il netto annuale mostrato diviso per
i giorni di calendario inclusivi dall'inizio dell'anno (o dalla prima sessione non annullata,
se successiva) fino a oggi per l'anno corrente o al 31 dicembre per gli anni passati, moltiplicato
per 30,44. Incassi e spese coprono il medesimo periodo annuale fino a oggi o al 31 dicembre;
la media non rappresenta necessariamente l'incassato effettivo. Non è disponibile senza sessioni precedenti alla fine
del periodo o per anni futuri. L'informativa mostra anche l'equivalente su 13 mensilità
(media × 12 / 13), arrotondato all'euro per la visualizzazione.
infine la tabella Conversioni (lordo → contanti/bianco/carta/Stripe, riga libera calcolata nel
browser con i parametri del payload, `domain/conversions.ts`). Spiegazioni dei calcoli con
`InfoTip` (popover Radix: tap, click, hover col mouse, focus da tastiera; Escape chiude).
Mobile: una colonna in quest'ordine (Conversioni chiusa); da `lg`: gruppo «a oggi» a destra (4/12),
gruppo del mese a sinistra (8/12), Conversioni a tutta larghezza e aperta. Tutti gli importi,
anche nei popover, passano da `MoneyText`; con gli importi nascosti segno, icona e parola
utile/perdita non compaiono. Rimossi: appuntamenti di oggi/domani e contatori settimanali. Non
portate: note generali (non richieste). La pagina riutilizza l'anagrafica clienti, senza
caricare corsi; la lista pacchetti comprende i contatori delle prenotazioni. Il catalogo servizi serve solo aprendo il dettaglio dell'incasso.

I totali spese aprono `/spese?mese=YYYY-MM&periodo=month|year&categoria=business|personal|taxPayments`.
Il dettaglio usa la stessa finestra del totale selezionato (anche tramite `fino=YYYY-MM-DD`
per il netto annuale) e mostra il numero di mensilità
e il contributo complessivo di ogni ricorrenza. «Mostra tutti i movimenti» torna allo storico completo.

**Oggi** (`/panoramica/oggi`): apri il riepilogo operativo dalla barra inferiore su mobile
o dalla barra laterale su desktop.
Il contatore sulla voce «Oggi» include tutte le lezioni da sistemare, anche dei giorni
precedenti; scompare quando non ne rimangono.
«Prossimo appuntamento per» propone una volta ciascun partecipante alle sedute già
iniziate di oggi, esclusi annullamenti e assenze. Chi ha già una seduta futura
programmata o provvisoria, anche più tardi oggi, non viene proposto. Si sceglie prima il giorno (i sette
giorni a partire da dopodomani, con i weekend solo se abilitati), poi un orario libero
per tutta la durata proposta. Il modulo Agenda si apre precompilato e modificabile:
nessun appuntamento viene salvato finché non si conferma nel modulo.
Aprendo il selettore clienti, i partecipanti alle sedute in corso e a quelle terminate
più di recente vengono proposti per primi; a parità di precedenza vale l'ordine alfabetico.
Mostra la prossima seduta non ancora iniziata, gli appuntamenti provvisori o con
problemi di pacchetto. «Resto della giornata» elenca in ordine di orario tutte le sedute
di oggi non ancora terminate, inclusa quella evidenziata come prossima. In alto a destra
mostra la temperatura media prevista per l'intera giornata a Bari e il relativo simbolo meteo.
Sotto il meteo, ogni punto rappresenta una seduta di oggi, senza orari: i punti pieni
indicano le sedute terminate, quelli vuoti le rimanenti (inclusa quella in corso).
Il browser interroga [Open-Meteo](https://open-meteo.com/) con coordinate fisse (Europe/Rome),
senza chiedere la posizione del dispositivo né inviare credenziali o referrer. L'endpoint
gratuito è destinato all'uso non commerciale. Il meteo non blocca l'agenda se indisponibile.
In «Da sistemare»
si vedono inizialmente solo le voci di oggi. «Mostra altro» apre le lezioni programmate o
provvisorie rimaste aperte nei giorni precedenti, senza limite di data. I comandi agiscono
direttamente sulla lezione scelta, senza un secondo passaggio di conferma.
Per le sedute singole a pagamento diretto si sceglie tra «Completa e pagata»,
«Completa e non pagata» e «Annullata». Se la seduta è coperta da un pacchetto, le scelte
sono «Completa» e «Annullata». Per i gruppi si può completare
segnando pagati tutti i partecipanti a pagamento diretto, aprire la scheda per gestire
i casi misti oppure annullare. Per i gruppi interamente coperti da pacchetti il comando
è «Completa»: nessuna di queste azioni modifica il pagamento del pacchetto. Ogni voce apre il dettaglio
della seduta in Agenda; la pagina iniziale resta Panoramica.

**Agenda desktop**: trascina una scheda programmata o provvisoria nella griglia Giorno o
Settimana per spostarla a intervalli di mezz'ora, mantenendo la durata. `Esc` annulla lo
spostamento; l'azione **Sposta** resta disponibile anche senza trascinamento, nel menu `…`
o con il tasto destro. La settimana occupa tutta la larghezza disponibile. **Riduci barra
laterale** lascia visibili le icone e conserva la preferenza. Nei blocchi brevi o affiancati
la griglia privilegia orario, servizio e partecipanti; apri il blocco per tutti i dettagli.
Nei blocchi programmati, i pulsanti permettono di completare o annullare direttamente
la lezione; l'annullamento richiede conferma.

**Agenda mobile**: nella vista Giorno gli appuntamenti precedono il riepilogo economico.
Ogni scheda mostra orario e servizio, poi i partecipanti con il prezzo o le lezioni rimaste
e lo stato del pagamento del pacchetto. Prenotare non scala lezioni; completare una seduta
con un pacchetto a lezioni ne scala una per partecipante, senza un nuovo incasso. I pacchetti a tempo non hanno
un contatore. Le note compaiono sotto i partecipanti solo quando presenti.
Trascina la maniglia di una lezione programmata o
provvisoria sull'orario desiderato; per cambiare giorno tocca la maniglia e usa **Sposta**.
Il selettore mostra lunedì–venerdì; in Impostazioni → Agenda si può includere il weekend
per il proprio account. Nella vista Settimana trascina la maniglia, passa sul giorno di
destinazione e rilascia sull'orario desiderato. Per spostare la lezione senza trascinarla,
tocca la maniglia e usa **Sposta**. Le frecce cambiano la settimana visualizzata.
Al salvataggio la scheda evidenzia il nuovo orario; se la data cambia, **Vai al giorno**
apre la destinazione senza cambiare vista automaticamente. Completamenti e pagamenti
mostrano una conferma locale solo dopo il salvataggio, anche con movimento ridotto.

**Nuovo appuntamento**: per il primo partecipante il modulo ripropone le scelte salvate con
l'ultimo appuntamento creato: servizio, orario se libero, durata, prezzo e pacchetto se
ancora utilizzabile. Il pacchetto viene prima del servizio: se il cliente ha un
pacchetto a lezioni con crediti residui, valido per l'orario proposto o scelto dalla
griglia, il modulo seleziona il pacchetto e il suo servizio. Preferisce l'ultimo
pacchetto usato se ancora valido, altrimenti il più vecchio tra quelli utilizzabili.
Si può scegliere un altro pacchetto, «No» o cambiare servizio; senza pacchetto
utilizzabile resta la normale proposta del servizio.
Su mobile, il nuovo appuntamento affianca tariffa e prezzo concordato, poi modalità
di pagamento e contabilità quando entrambi sono disponibili per il primo partecipante.
Nell'Agenda, **Pianifica più sessioni** si trova subito dopo **Aggiungi partecipante**.
Riusa i dati del modulo e porta alla selezione degli orari in una griglia. Su mobile
mostra almeno quattro giorni affiancati; su mobile e desktop lo scorrimento orizzontale
prosegue senza limiti in entrambe le direzioni, mantenendo le selezioni. Una linea rossa segnala i fine settimana nascosti secondo la
preferenza dell'agenda. Gli appuntamenti occupati mostrano solo i cognomi dei
partecipanti; le celle compatte riportano l'ora. Il riepilogo rimane in alto durante
lo scorrimento e mostra giorno e ora delle sessioni in ordine cronologico su due
colonne, rimovibili direttamente dalla lista, che si espande con le selezioni. Su mobile
i giorni restano visibili sotto la lista e la griglia scorre anche in diagonale; la barra
con il numero di sessioni e le azioni resta in basso, sopra la navigazione.
La prima lezione è già selezionata. **Conferma** apre il riepilogo, dove si possono
modificare o rimuovere gli orari prima di programmare le lezioni (al massimo 30).
**Scarta** chiede conferma prima di annullare la selezione. Un conflitto o un pacchetto
non valido per una data blocca l'intero salvataggio e indica la lezione da correggere.
Dopo il salvataggio ogni appuntamento si gestisce separatamente.
Un pacchetto importato già usato per il cliente viene riproposto insieme al suo servizio
tecnico se ha ancora crediti ed è valido alla data della lezione.
Un pacchetto può coprire anche lezioni precedenti all'acquisto, purché sia compatibile,
non scaduto alla data della lezione e disponga di crediti.

Il metodo di pagamento è condiviso tra nuovi appuntamenti e nuovi acquisti di pacchetti
per lo stesso cliente. Il salvataggio di una lezione coperta da pacchetto non lo sovrascrive.
In assenza di una scelta precedente il modulo propone Contanti.

**Pagamento pacchetti**: i nuovi pacchetti partono «Da pagare»; quelli precedenti
all'aggiornamento restano «Pagati». Lista, dettaglio e modulo mostrano lo stato con la
stessa icona delle lezioni. Il dettaglio permette di cambiarlo senza modificare i crediti.
I pacchetti non pagati aumentano il dovuto del cliente e non figurano tra i pagamenti
per metodo o nel regime forfettario; come le lezioni completate non pagate, rimangono
negli incassi potenziali e nell'importo non pagato dei report. «Da incassare» in
Panoramica permette di aprire i pacchetti del cliente anche quando ci sono lezioni da incassare.

**Agenda, pagamenti**: per ogni partecipante la card (mobile) e il dettaglio mostrano quanto
paga. Chi paga la lezione vede prezzo e chip «Pagato» (toggle con casella vuota/spuntata, nome accessibile
«Pagato: <nome>»); chi usa un pacchetto vede la copertura della lezione, senza che questo
indichi che il pacchetto sia stato pagato. Il pagamento del pacchetto si gestisce da Pacchetti,
non dal partecipante alla lezione. La contabilità dei paganti
diretti è un chip «Nero» / «Bianco» (`data-testid="accounting-dot"`). Sulla griglia desktop
il blocco mostra badge in sola lettura (prezzo, Pagato/Da pagare, Nero/Bianco) e il menu
contestuale offre «Segna come pagato/non pagato» per ciascun pagante diretto.
Se uno slot arrivasse senza `participants` restano i soli nomi.

**Spese ricorrenti, fine**: una spesa ricorrente ha «Fine: Mai | Fino al» (`endDate`,
`null` = mai). Conta il primo di ogni mese da «Attiva dal» fino a `endDate` compreso; con
«Mai» conta fino al mese corrente. La data di fine non può precedere l'inizio.

**Deep link**: `/agenda?vista=giorno&data=<giorno>&sessione=<id>` apre il giorno con il
dettaglio della sessione. Lo usano i link da pacchetti, corsi e storico cliente, il toast
"Apri in agenda" dopo un appuntamento creato dalla scheda cliente e le notifiche push
(`url` del payload, vedi "PWA e notifiche push").

Convenzioni:

- Importi sempre in centesimi interi; `formatCents`/`parseMoney` replicano `Money` dello Swift.
- Date: `LocalDate` `YYYY-MM-DD`, `LocalDateTime` `YYYY-MM-DDTHH:mm:ss` in ora locale.
- Gli editor sono indirizzati dall'URL (`?editor=`, `?anamnesi=`, `?spesa=`, `?servizio=`,
  `?appuntamento=`, `?pacchetto=`, … vedi la tabella sopra): il tasto indietro li chiude.
  Sotto `lg` (1024px) sono drawer, sopra dialog.
- `SessionEditor` e `PackageEditor` leggono solo i propri parametri: si montano su qualsiasi
  route (props `clientId` per fissare il cliente, `onSaved` per il toast).
- Le scritture di agenda, pacchetti e corsi cambiano dati derivati altrove (saldo, crediti,
  etichette): invalidano tutto con `invalidateBusinessData` (`src/api/invalidate.ts`).
- Nessuna stringa nei componenti: tutto passa da i18n con chiavi tipizzate.
- Nessuna chiamata dati senza TanStack Query; le mutazioni invalidano le query dell'area.

## Mock

Non c'è un service worker di mock: l'unico service worker è quello della PWA. In modalità
mock `src/api/http.ts` passa ogni `Request` agli handler MSW (`getResponse`) nella pagina e,
se nessuno risponde, la manda in rete. Il codice dei mock è caricato con un `import()`
dinamico solo quando `VITE_API_MOCKS=true`, quindi `npm run build` non lo contiene.

- `src/mocks/db.ts`: stato in memoria salvato in `sessionStorage` (`gestionale.mockdb.v2`; la
  chiave cambia quando cambia la forma del db, così un vecchio stato non viene riletto);
  si azzera chiudendo la scheda.
- `src/mocks/seed.ts`: clienti, servizi, spese, pacchetti, sessioni (questa settimana e la
  prossima, con gruppo, provvisorie, assenza, annullata e una sovrapposizione), indisponibilità
  e due corsi con le lezioni generate, tutti con date relative a oggi.
- `src/mocks/derive.ts`: la contabilità derivata come nel backend: crediti dei pacchetti
  (`PackageService`), saldo e movimenti del cliente (`AccountService`, più i movimenti storici
  del seed), sovrapposizioni, transizioni di stato, controlli di completamento.
- `src/mocks/handlers/<area>.ts`: un handler per endpoint (clienti, spese, servizi, agenda,
  pacchetti, corsi, notifiche, push), con la stessa validazione (400 `ApiError`), gli stessi
  messaggi e gli stessi 404/409 del backend.
- `src/mocks/index.ts`: `handlers` (tutti, usati da `./dev.sh --mock`, test ed e2e) e
  `gapHandlers` (solo gli endpoint che il backend non ha: restano attivi anche con
  `dev:backend`; oggi vuoto).
- Vitest usa gli stessi handler con `msw/node` (`src/mocks/node.ts`).

Tutto ciò che il backend non offre ancora è in [`BACKEND_GAPS.md`](BACKEND_GAPS.md).
Aggiungendo un handler per un endpoint nuovo, documentalo lì (`npm run check:gaps` lo verifica).

## Aggiungere una lingua

1. Copia `src/i18n/locales/it/` in `src/i18n/locales/<lng>/` e traduci i valori (stesse chiavi).
2. In `src/i18n/resources.ts` importa i nuovi file, aggiungi `<lng>: { common, auth, … }` a
   `resources` e la voce in `intlLocales` (es. `en: 'en-GB'`): formattazione di importi e date
   segue questo locale.
3. Aggiungi `language.<lng>` (nome della lingua per il selettore) in `common.json` di ogni lingua.

`supportedLngs`, il selettore in Impostazioni e la persistenza (`gestionale.lang`, `<html lang>`)
derivano da `resources`. Le chiavi sono tipizzate sull'italiano: una chiave mancante o scritta
male fa fallire `npm run typecheck`.

## Aggiungere un tipo di notifica

1. `src/api/types.ts`: aggiungi il campo a `NotificationPreferences` (es. `packageEnding: { enabled: boolean; … }`).
2. `src/features/notifications/types.ts`: aggiungi la voce a `notificationTypes` (chiave, icona,
   opzione `leadTime` o `time`) e il default in `defaultNotificationPreferences`.
3. `src/i18n/locales/<lng>/settings.json`: `notifications.types.<chiave>.{title,description,option,test}`.
4. Mock (`src/mocks/handlers/notifications.ts`): default e validazione del nuovo campo; lato
   backend servono il campo in `NotificationPreferencesDto` e il job che invia la push.

Ogni tipo ha il suo interruttore: tutte le notifiche si disattivano singolarmente, e
l'interruttore del dispositivo le spegne tutte su quel dispositivo. Il payload push è
`{type, title, body, url, tag}` e non contiene nomi né dati personali.

## PWA e notifiche push

- Manifest e icone da `vite-plugin-pwa` (`vite.config.ts`, `pwa-assets.config.ts`); il
  service worker precarica shell, font e icone. Le API non sono mai in cache (app solo online).
- Il logo a colori rimane l'icona dell'app e della notifica. Per la barra di stato Android,
  `badge` usa un PNG 96x96 bianco su sfondo trasparente: il manubrio del logo originale,
  senza fondo e senza i dettagli del calendario, illeggibili a quelle dimensioni.
  `npm run gen:icons` rigenera anche questo badge (`notification-assets.config.ts`).
  La resa su iOS dipende dal sistema, che puo ignorare `badge` e usare l'icona installata.
- Nome installato: `Gestionale Dev` nello stack con `APP_IMAGE_TAG=master`, `sha-…` o `run-…`
  (oppure nelle build locali con `VITE_BUILD_REF=master`),
  `Gestionale` per i tag di produzione e le build senza ref.
- Aggiornamenti: l'app verifica la disponibilità di nuove versioni ogni minuto mentre è
  visibile e quando torna in primo piano. La nuova versione viene scaricata in background
  e applicata automaticamente sulle schermate non protette, con un breve avviso prima del
  ricaricamento. L'aggiornamento
  è rimandato se una scheda ha un modulo o una finestra aperta, o non risponde. Chiudendo tutte
  le schede, il browser può attivare automaticamente la versione in attesa. I tempi dipendono
  dal browser, soprattutto quando l'app è in background.
- Impostazioni → Informazioni mostra il tag della release installata oppure, in dev, il
  commit breve. Se mancano i metadati di distribuzione, indica la versione del pacchetto.
- Android/desktop Chromium: "Installa app" in Impostazioni usa `beforeinstallprompt`.
- iOS/iPadOS (Safari 16.4+): le push funzionano **solo** con l'app aggiunta alla schermata Home
  (Condividi → Aggiungi alla schermata Home) e aperta da lì; nel browser Impostazioni mostra
  le istruzioni al posto dell'interruttore.
- Il permesso di notifica si chiede solo dopo un tocco dell'utente. Se è negato, Impostazioni
  spiega come riattivarlo dal browser.
- Il dispositivo si registra con `POST /api/push/subscriptions` (chiave da
  `GET /api/push/vapid-public-key`), si ri-registra dopo ogni login (il backend lega l'endpoint
  all'account entrato) e si cancella con `DELETE` al logout.
- Notifica di prova: i pulsanti «Prova: inizio lezione» / «Prova: riepilogo» compaiono solo se il
  backend risponde `testEnabled: true` (`PUSH_TEST_ENDPOINT=true`, attivabile anche in produzione).
  Con il backend reale la push arriva dal push service; con i mock (chiave VAPID usa e getta)
  il payload di `POST /api/push/test` è mostrato in locale con `registration.showNotification`.
- Il promemoria ha titolo «Sessione Rossi, Bianchi in arrivo», con i cognomi dei partecipanti.
  Il riepilogo ha titolo «Oggi € 70,00 per 3 appuntamenti» e descrizione
  «inizi alle 08:00, finisci alle 13:00», inclusa la durata dell'ultima sessione.
  L'incasso compare sempre: la modalità privacy dell'app non lo nasconde.
  Il vecchio campo API `includeAmount` resta accettato per compatibilità, ma è ignorato.
  Per nascondere cognomi e incassi a schermo bloccato, regola le impostazioni del dispositivo.
- I link delle notifiche portano nell'Agenda:
  `/agenda?vista=giorno&data=<oggi>&sessione=<id>` (prossima lezione programmata di oggi) per
  "Inizio lezione", `/agenda?vista=giorno&data=<oggi>` per il riepilogo. Al tocco il service
  worker apre o mette a fuoco la finestra e ci naviga (solo percorsi dello stesso sito).
- Le push richiedono HTTPS (o `localhost`).

### WhatsApp e numeri dei clienti

- «WhatsApp» (righe dell'elenco clienti, scheda cliente, dettaglio appuntamento) apre
  direttamente `https://wa.me/<numero>`; l'icona è grigia quando manca il numero. I numeri
  senza prefisso sono considerati italiani (`+39`). Senza numero valido si apre una schermata
  per inserirlo: «Incolla numero» (appunti), «Scegli dai contatti» (Contact Picker API:
  Chrome Android; su iOS solo attivando il flag sperimentale di Safari, spiegato nella
  schermata) o campo manuale. Il numero viene salvato nella scheda cliente.
- Android, app installata: il manifest dichiara un `share_target` (`POST /condividi`,
  multipart, vCard o testo). Il service worker legge il contatto e reindirizza a
  `GET /condividi?nome=…&cognome=…&telefono=…`, dove si sceglie il cliente (nomi simili per
  primi) o si crea un nuovo cliente già compilato. Senza service worker attivo, nginx risponde
  alla POST con `303 /condividi?errore=1` e la pagina spiega come ripetere la condivisione.
  WhatsApp non condivide direttamente il contatto: dalla chat si passa a «Visualizza in
  rubrica» e da lì a «Condividi».
- Il «+» di Clienti offre «Nuovo cliente» o «Importa da WhatsApp»: contatto dalla rubrica
  (Contact Picker) o numero dagli appunti, poi la scheda nuovo cliente già compilata
  (`?editor=new` con `state.prefill`).
- Promemoria: con «Promemoria su WhatsApp» attivo in Impostazioni → Agenda (preferenza
  dell'account, `whatsappReminders` in `/api/agenda/preferences`, attiva di default, vale per
  tutti i clienti), dopo aver fissato (anche più lezioni insieme: un messaggio con tutte le date)
  o spostato un appuntamento compare un piccolo avviso «Promemoria su WhatsApp» con un pulsante
  WhatsApp per cliente (nei gruppi, uno per partecipante) e «Non inviare»; toccando lo sfondo si
  chiude. Il pulsante apre `wa.me/<numero>?text=<messaggio>` e l'utente preme Invia. Dal
  dettaglio appuntamento «Promemoria» è sempre disponibile per gli appuntamenti futuri. Senza
  numero si apre prima la stessa schermata del numero della scheda cliente. Testi fissi in
  `agenda:reminder`.

## Container

`Dockerfile` multi-stage: build con `node:24-alpine`, runtime `nginxinc/nginx-unprivileged`
(utente non root, porta 8080). nginx serve la build, fa da fallback SPA su `index.html` e
inoltra `/api/` a `API_UPSTREAM` (default `app:8080`), risolto a ogni richiesta tramite il
DNS di Docker: il container parte anche senza backend (le API rispondono 502). `GET /healthz`
risponde 200. Cache: `/assets/*` immutabili per un anno; `index.html`, `sw.js`, manifest e il
resto `no-cache`. Header: CSP `'self'`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`.

```bash
# dalla root del repository
docker build --platform linux/amd64 -t saas-gestionale-frontend:local frontend
.github/scripts/frontend-smoke.sh saas-gestionale-frontend:local
```

Deploy (servizio `web` dello stack Portainer) e CI sono descritti nel README della root.
