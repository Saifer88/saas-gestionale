import sys
sys.path.insert(0, '../.agents/tasks/push-overview/scripts')
from sub import sub

sub('README.md', [
    ("""(vedi "Primo admin" nel README della root); gli endpoint che il backend non ha ancora
restano simulati.""", """(vedi "Primo admin" nel README della root). Tutti gli endpoint usati dal frontend esistono sul
backend: con `dev:backend` nulla è simulato (`gapHandlers` è vuoto). `./dev.sh` nella root avvia
backend e frontend insieme (chiavi VAPID generate in `config/vapid/`, `PUSH_TEST_ENDPOINT=true`);
`./dev.sh --mock` avvia solo il frontend con tutti i mock."""),
    ("""Sotto `lg` la barra in basso ha 5 tab: Agenda, Clienti, Corsi, Pacchetti, Altro (`/altro`:
Spese, Servizi, Impostazioni). Sopra `lg` la sidebar elenca tutte le aree. La pagina
iniziale resta `/clienti` (`DEFAULT_PATH`).""", """Sotto `lg` la barra in basso ha 6 tab: Panoramica, Agenda, Clienti, Pacchetti, Spese, Servizi;
Corsi e Impostazioni si aprono dal pulsante «Menu» nell'header (`/altro`). Sotto 400px (le
sei etichette non ci stanno: a 375px «Panoramica» viene troncata) restano i primi quattro più
«Altro» (`/altro`: Spese, Servizi, Corsi, Impostazioni). Sopra `lg` la sidebar elenca tutte le
aree, Panoramica per prima. La pagina iniziale è `/panoramica` (`DEFAULT_PATH`), come l'app
Swift che si apre sulla panoramica."""),
    ("""| `/agenda`                             | Agenda giorno / settimana / mese |""", """| `/panoramica`                         | Panoramica (Swift `OverviewView`) | scorciatoie verso `/agenda?appuntamento=new`, `/clienti?editor=new`, `/pacchetti?pacchetto=new&tipo=lezioni`          |
| `/agenda`                             | Agenda giorno / settimana / mese |"""),
    ("""Nero/Bianco». Con il backend reale `CalendarSlotDto` non ha `participants` (GAP): restano i
soli nomi.""", """Nero/Bianco». Se uno slot arrivasse senza `participants` restano i soli nomi."""),
    ("""Clienti, Pacchetti e Corsi sopra `lg` sono master–detail (elenco 360px a sinistra).""", """Clienti, Pacchetti e Corsi sopra `lg` sono master–detail (elenco 360px a sinistra).

**Panoramica** (`src/features/overview`, `GET /api/overview?reference=<oggi>`): scorciatoie,
appuntamenti di oggi e domani (righe verso il giorno in Agenda con il dettaglio aperto; quelli
già terminati oggi sono attenuati), incassi (settimana, mese, anno, previsti), lezioni e clienti
della settimana, «Da incassare» per cliente (verso la scheda). Mobile: una colonna con gli
appuntamenti in alto; da `lg`: contatori a sinistra (2/3) e appuntamenti a destra (1/3). Tutti
gli importi passano da `MoneyText` (modalità privacy). Rinviati con Contabilità e report (su
richiesta dell'utente): spese attività, conversioni, utile netto/INPS/imposte, bilancio
personale, migliori clienti, note generali."""),
    ("""- `src/mocks/index.ts`: `handlers` (tutti) e `gapHandlers` (solo gli endpoint che il backend
  non ha: restano attivi anche con `dev:backend`).""", """- `src/mocks/index.ts`: `handlers` (tutti, usati da `./dev.sh --mock`, test ed e2e) e
  `gapHandlers` (solo gli endpoint che il backend non ha: restano attivi anche con
  `dev:backend`; oggi vuoto)."""),
    ("""- La chiave VAPID dei mock è usa e getta (la privata non esiste): la notifica di prova
  ("Invia notifica di prova", solo con i mock) chiede il payload a `POST /api/push/test` e la
  mostra in locale con `registration.showNotification`. Il suo `url` porta nell'Agenda:""", """- Il dispositivo si registra con `POST /api/push/subscriptions` (chiave da
  `GET /api/push/vapid-public-key`), si ri-registra dopo ogni login (il backend lega l'endpoint
  all'account entrato) e si cancella con `DELETE` al logout.
- Notifica di prova: i pulsanti «Prova: inizio lezione» / «Prova: riepilogo» compaiono solo se il
  backend risponde `testEnabled: true` (`PUSH_TEST_ENDPOINT=true`, attivo con `./dev.sh`).
  Con il backend reale la push arriva dal push service; con i mock (chiave VAPID usa e getta)
  il payload di `POST /api/push/test` è mostrato in locale con `registration.showNotification`.
- Il riepilogo giornaliero può contenere l'incasso previsto: l'opzione «Incasso previsto nel
  testo» lo toglie. La modalità privacy è locale al dispositivo e non può nasconderlo.
- I link delle notifiche portano nell'Agenda:"""),
    ("""  Le push reali richiedono le parti backend elencate in `BACKEND_GAPS.md`.
""", ""),
])
sub('BACKEND_GAPS.md', [])
