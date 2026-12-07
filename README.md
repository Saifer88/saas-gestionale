# Gestionale Paola - Backend

Backend SaaS **multi-tenant** per **Gestionale Paola**, costruito con **Quarkus**,
**Hibernate Panache** e **PostgreSQL**. Serve l'app nativa **paola_gestionale**
(SwiftUI, macOS/iOS): gestione servizi di training, agenda clienti, pacchetti
prepagati e contabilità, con ogni studio isolato dagli altri.

## 🚀 Quick Start

### Prerequisiti
- Java 21
- Maven 3.9+
- PostgreSQL (produzione/remoto) o H2 (sviluppo locale)

### Chiavi JWT locali (una tantum)
La coppia di chiavi JWT per dev/test sta in `config/jwt/` (git-ignored, fuori dal
classpath: non finisce in nessun artefatto). Se avevi già le chiavi in
`src/main/resources/`, spostale:
```bash
mkdir -p config/jwt && mv src/main/resources/jwtRS256.key src/main/resources/jwtRS256.pub config/jwt/
```
Su un clone nuovo, generale:
```bash
mkdir -p config/jwt \
  && openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out config/jwt/jwtRS256.key \
  && openssl pkey -in config/jwt/jwtRS256.key -pubout -out config/jwt/jwtRS256.pub
```

### Dev mode (hot reload, H2 locale, JVM)
```bash
./mvnw quarkus:dev    # oppure: quarkus dev
```
API su `http://localhost:8080/api`. Swagger UI su `http://localhost:8080/q/swagger-ui`
(solo in dev/test: nell'immagine di produzione è disattivata).

### Backend + frontend insieme
```bash
./dev.sh             # Quarkus dev + Vite su http://localhost:5173 (proxy /api → :8080)
./dev.sh --reset-db  # come sopra, ricreando il DB H2 locale (./data)
./dev.sh --mock      # solo frontend, tutto simulato
```
Al primo avvio crea l'account `admin@example.com` / `admin` (personalizzabile con
`DEV_EMAIL` / `DEV_PASSWORD`) e genera con `openssl` una coppia VAPID di sviluppo in
`config/vapid/vapid.env` (git-ignored), esportata a Quarkus insieme a
`PUSH_TEST_ENDPOINT=true`. Ctrl-C ferma entrambi.

**Migrazioni Liquibase progressive.** Il [changelog storico](src/main/resources/db/changelog/db.changelog-master.xml)
resta immutato, anche nel percorso: Liquibase identifica ogni change set tramite file, autore e ID.
Per ogni nuova modifica allo schema o ai dati:

1. Crea `src/main/resources/db/changelog/migrations/NNNN-descrizione.xml`, partendo da `0001`
   e usando il successivo numero libero. Usa un ID univoco e prevedi il passaggio dai dati già presenti.
2. Aggiungi in fondo all’[indice](src/main/resources/db/changelog/db.changelog.xml)
   `<include file="migrations/NNNN-descrizione.xml" relativeToChangelogFile="true"/>`.
3. Dopo la pubblicazione non spostare o riscrivere il file: eventuali correzioni vanno in una
   migrazione successiva. Non azzerare il database o i checksum per applicare un aggiornamento.

Su un database vuoto viene applicata tutta la sequenza; su uno esistente solo i change set mancanti.
La revisione delle schede cliente è una colonna aggiuntiva, inizializzata a
zero anche per i record esistenti: non richiede un reset del DB. Distribuire il backend
prima della PWA per rendere disponibile il nuovo endpoint dell'anamnesi.

### Test
```bash
./mvnw test
```

Per attivare i controlli prima del commit, una volta per clone (Node 24 come in CI,
Java 21 e chiavi JWT locali come sopra):

```bash
npm --prefix frontend ci
git config --local core.hooksPath .githooks
```

Se usi già hook personalizzati, integrali prima di cambiare `core.hooksPath`.
Quando il commit modifica il frontend, l'hook esegue ESLint e TypeScript sui file
in stage usando le dipendenze locali; ripeti `npm --prefix frontend ci` dopo cambi al lockfile.
Prima di consegnare codice o fare push, esegui `bash .github/scripts/check-local.sh`:
test JVM, controlli frontend della CI (inclusi unit test e build) e test degli script di deploy/smoke.
Build nativa e smoke su PostgreSQL restano verifiche separate in CI.

### Notifiche push (Web Push)
Due tipi, attivabili singolarmente per account (Impostazioni → Notifiche,
`GET/PUT /api/notifications/preferences`):
- **Inizio lezione** (`lessonStart`): per le sessioni PLANNED, `minutesBefore` ∈
  {0, 5, 15, 30, 60} minuti prima (default 15); inviata ancora fino a 5 minuti dopo
  l'inizio se il job era fermo, mai dopo.
- **Riepilogo giornata** (`dailySummary`): `minutesBefore` ∈ {0, 5, 15, 30, 60}
  minuti prima della prima lezione del giorno nel fuso dello studio (default 30).
  Se l'anticipo supera la mezzanotte, la notifica può arrivare la sera precedente.
  Il job recupera entro 3 ore, al massimo una volta per giornata di lezione.
  Il riepilogo contiene il numero di appuntamenti del giorno (PLANNED,
  PROVISIONAL, COMPLETED; un gruppo conta 1) e sempre il
  guadagno previsto = Σ prezzi dei partecipanti **senza pacchetto** delle sessioni PLANNED
  o COMPLETED del giorno (pagati o no, bianco/nero ignorato). Giorno senza appuntamenti:
  nessuna notifica.

Il titolo del promemoria è «Sessione Rossi, Bianchi in arrivo» (cognomi dei partecipanti).
Il riepilogo ha titolo «Oggi € 70,00 per 3 appuntamenti» e descrizione
«inizi alle 08:00, finisci alle 13:00», con la fine calcolata includendo la durata delle sessioni.
Gli incassi compaiono sempre, anche con gli importi nascosti nell'app; il vecchio campo API
`includeAmount` resta accettato per compatibilità ma non modifica più il testo.
Le preferenze esistenti passano a 30 minuti di anticipo, senza cambiare attivazioni
o promemoria lezione. Il campo storico `dailySummary.time` resta leggibile e
scrivibile dai vecchi client, ma non pianifica l'invio né azzera l'anticipo scelto.
I cognomi e gli importi possono essere visibili a schermo bloccato.
Nei payload (`{type,title,body,url,tag}`), `url` è un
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
(attivo in dev e test, configurabile in produzione; `GET /api/push/vapid-public-key`
restituisce `testEnabled`). Un 200 indica che almeno un servizio push ha accettato l'invio,
non garantisce la visualizzazione sul dispositivo. Senza
chiavi VAPID il push è disattivato: la chiave pubblica risponde 503 e il job non fa nulla.

### Migrazioni database
Lo schema è gestito da **Liquibase** (eseguito automaticamente all'avvio in dev/test).
```bash
./mvnw liquibase:update     # applica
./mvnw liquibase:validate   # valida checksum
```

---

## 📱 Frontend

PWA in `frontend/` (React 19 + TypeScript + Tailwind CSS v4 + shadcn/ui, Vite, vite-plugin-pwa):
mobile-first con layout desktop dedicato, tema chiaro/scuro, i18n (oggi solo italiano),
notifiche push configurabili. Le funzioni che il backend non ha ancora sono simulate da mock
in-page ed elencate in [`frontend/BACKEND_GAPS.md`](frontend/BACKEND_GAPS.md).
Dettagli (architettura, mock, lingue, notifiche, PWA): [`frontend/README.md`](frontend/README.md).

```bash
cd frontend
npm ci
npm run dev           # http://localhost:5173 con mock, nessun backend necessario
npm run dev:backend   # contro ./mvnw quarkus:dev su :8080 (proxy Vite su /api)
```

| Script | Cosa fa |
|--------|---------|
| `npm run lint` / `npm run typecheck` | ESLint / TypeScript |
| `npm test` | Unit e component test (Vitest) |
| `npm run check:gaps` | Ogni endpoint simulato è nello snapshot OpenAPI o in `BACKEND_GAPS.md` |
| `npm run build` | Build di produzione (senza mock) |
| `npm run test:e2e` | Playwright (Chromium, mobile/desktop × chiaro/scuro), solo in locale; la prima volta `node_modules/.bin/playwright install chromium` |
| `npm run gen:api` | Rigenera `src/api/schema.d.ts` da `openapi/openapi.json` |

Lo snapshot OpenAPI si aggiorna dalla root, poi si rigenerano i tipi:
```bash
./mvnw -q -DskipTests package -Dquarkus.smallrye-openapi.store-schema-directory=$PWD/frontend/openapi
rm -f frontend/openapi/openapi.yaml && (cd frontend && npm run gen:api)
```

---

## 🐳 Docker & CI/CD

Ambienti:
- **Locale**: JVM in dev mode (`quarkus dev`), H2. Nessun container.
- **Dev e prod**: stack Docker su Portainer CE (stesso host amd64), immagine **nativa**
  da GHCR `ghcr.io/saifer88/saas-gestionale` + PostgreSQL in un container accanto, più
  il frontend `ghcr.io/saifer88/saas-gestionale-frontend` (nginx con la PWA, inoltra `/api`
  all'app nella rete dello stack).

Il deploy è manuale in Portainer: la CI costruisce e pubblica solo le immagini.
Reverse proxy/HTTPS sono esterni al progetto; lo stack pubblica la porta del frontend
(`WEB_PORT`, quella da puntare dal reverse proxy) e quella dell'app (`APP_PORT`, accesso
diretto alle API).

### Build dell'immagine in locale (opzionale)
Non serve installare GraalVM: il Dockerfile esegue `./mvnw -B clean package -Dnative -DskipTests`
nel builder ufficiale Mandrel 25 su UBI 9. I test JVM della CI restano su Java 21 e
l'immagine finale contiene solo l'eseguibile nativo su UBI 9, senza JDK.
```bash
docker build -f src/main/docker/Dockerfile.native-multistage --platform linux/amd64 -t saas-gestionale:local .
```
L'immagine è solo linux/amd64: su Apple Silicon la build gira in emulazione ed è molto
lenta. Il percorso normale è la CI.

Frontend (build Node + nginx, pochi minuti) e relativo smoke test:
```bash
docker build --platform linux/amd64 -t saas-gestionale-frontend:local frontend
.github/scripts/frontend-smoke.sh saas-gestionale-frontend:local
```

### Chiavi JWT per gli stack
Ogni ambiente (dev, prod) ha la **sua** coppia di chiavi. Generale fuori dal repo:
```bash
openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out jwt-prod.key
openssl pkey -in jwt-prod.key -pubout -out jwt-prod.pub
```
Negli stack le chiavi si passano come **corpo PEM su una riga** (senza le righe
`-----BEGIN/END-----`):
```bash
grep -v -- ----- jwt-prod.key | tr -d '\n'   # valore di JWT_PRIVATE_KEY
grep -v -- ----- jwt-prod.pub | tr -d '\n'   # valore di JWT_PUBLIC_KEY
```
Incolla i due valori nelle variabili d'ambiente dello stack, poi conserva le chiavi in
un posto sicuro (non nel repo). Cambiare la chiave invalida i token già emessi.

### Chiavi VAPID per gli stack (Web Push)
Anche qui una coppia **per ambiente**, generata fuori dal repo (P-256, chiavi raw in
base64url):
```bash
hex=$(openssl ecparam -name prime256v1 -genkey -noout | openssl ec -outform DER | xxd -p | tr -d '\n')
b64url() { xxd -r -p | base64 | tr '+/' '-_' | tr -d '=\n'; }
echo "VAPID_PRIVATE_KEY=$(echo "${hex:14:64}" | b64url)"   # 43 caratteri
echo "VAPID_PUBLIC_KEY=$(echo "${hex##*034200}" | b64url)" # 87 caratteri
```
Cambiare la coppia invalida tutte le sottoscrizioni dei dispositivi (gli utenti devono
riattivare le notifiche).

### Variabili dello stack
Template unico per dev e prod: `deploy/portainer/stack.yml`; esempi in
`deploy/portainer/stack.env.example` (dev) e
`deploy/portainer/stack.prod.env.example` (prod).

Il frontend legge `APP_IMAGE_TAG` dallo stack a runtime: `master`, `sha-…` e `run-…`
mostrano il banner DEV con il commit; una versione `X.Y.Z` viene mostrata in
Impostazioni → Informazioni. Aggiorna il file Compose di **entrambi** gli stack
Portainer prima di passare al nuovo flusso. Le build locali senza metadati
continuano a mostrare la versione del pacchetto.

| Variabile | Obbligatoria | Default | Descrizione |
|-----------|:---:|---------|-------------|
| `IMAGE_TAG` | sì | — | `master` per dev, `X.Y.Z` per prod |
| `APP_PORT` | no | `8080` | Porta host dell'app (diversa per ogni stack) |
| `WEB_PORT` | no | `8088` | Porta host del frontend (diversa per ogni stack); il reverse proxy punta qui |
| `APP_BIND_ADDRESS` | no | `0.0.0.0` | Indirizzo host su cui pubblicare le API |
| `WEB_BIND_ADDRESS` | no | `0.0.0.0` | Indirizzo host su cui pubblicare il frontend |
| `POSTGRES_DB` | no | `gestionale` | Nome database |
| `POSTGRES_USER` | no | `gestionale` | Utente database |
| `POSTGRES_PASSWORD` | sì | — | Password database |
| `CORS_ORIGINS` | sì | — | Origin consentiti, separati da virgola |
| `JWT_PRIVATE_KEY` | sì | — | Chiave privata (PKCS#8), corpo PEM su una riga |
| `JWT_PUBLIC_KEY` | sì | — | Chiave pubblica, corpo PEM su una riga |
| `VAPID_PUBLIC_KEY` | sì | — | Chiave pubblica VAPID (P-256 raw, base64url) |
| `VAPID_PRIVATE_KEY` | sì | — | Chiave privata VAPID (scalare raw, base64url) |
| `VAPID_SUBJECT` | sì | — | Contatto per i push service (`mailto:…`) |
| `PUSH_TEST_ENDPOINT` | no | `false` | `true` abilita `POST /api/push/test` per gli utenti autenticati, anche in produzione |
| `BACKUP_SCHEDULE` | no | `@daily` | Pianificazione del pg_dump (formato cron) |
| `BACKUP_KEEP_DAYS` | no | `7` | Dump giornalieri conservati |
| `BACKUP_KEEP_WEEKS` | no | `4` | Dump settimanali conservati |
| `BACKUP_KEEP_MONTHS` | no | `6` | Dump mensili conservati |

L'app riceve `DB_URL`/`DB_USER`/`DB_PASSWORD` dallo stack (derivati dalle `POSTGRES_*`)
e parte solo quando il db è healthy: Liquibase migra lo schema all'avvio.

### Deploy in Portainer CE
1. Dopo il primo push su GHCR rendi pubblici i package (GitHub → Packages →
   `saas-gestionale` e `saas-gestionale-frontend` → Package settings → Change visibility →
   Public), oppure aggiungi le credenziali GHCR nei registry di Portainer.
2. **Stacks → Add stack → Web editor**: incolla `deploy/portainer/stack.yml`.
3. In **Environment variables** imposta le variabili (o carica un file `.env` ricavato da
   `stack.env.example`). Usa un nome di stack diverso per dev e prod
   (es. `gestionale-dev`, `gestionale-prod`): Portainer separa volumi e reti per stack.
4. **Deploy the stack**.

Aggiornare manualmente: per dev imposta `IMAGE_TAG=master` e usa **Update the
stack** con *Re-pull image*. Per prod cambia `IMAGE_TAG` alla nuova versione e
aggiorna. `IMAGE_TAG` vale per app e frontend, che escono con gli stessi tag.
Il deploy automatico dev descritto sotto usa invece il tag del commit.

L'immagine backend include un healthcheck Docker su `/q/health/ready`: Portainer
mostra `healthy` quando Quarkus e la connessione al database sono pronti, oppure
`unhealthy` dopo ripetuti errori. Lo stato non riavvia automaticamente il
container. Il controllo sarà disponibile dopo il deploy di una nuova immagine.

#### Preparazione produzione

Per prod sullo stesso host di dev usa uno stack distinto, ad esempio
`gestionale-prod`, e [`deploy/portainer/stack.prod.env.example`](deploy/portainer/stack.prod.env.example).
Rispetto alle porte dev documentate (`20201` e `20205`), l'esempio usa
`WEB_PORT=20202` e `APP_PORT=20206`, entrambe vincolate all'indirizzo privato
`192.168.1.2`. Verifica sul server che le porte siano libere e che quell'indirizzo
appartenga davvero a una sua interfaccia: altrimenti sostituisci entrambi i
valori `*_BIND_ADDRESS` con l'IP privato corretto prima del deploy.
Accedi da `https://app-mario.bymd.me`; l'API diretta è su
`https://api-mario.bymd.me`. Le porte HTTP `20202` e `20206` sono origini del
proxy, non indirizzi per gli utenti. Limita l'accesso diretto con il firewall
(tenendo conto delle regole Docker), lasciando passare il proxy e il runner
per i controlli di salute. Il bind all'IP privato non sostituisce il firewall.
Database e backup non pubblicano porte.

1. Lascia `ENABLE_PROD_DEPLOY` disabilitato. Pubblica una release seguendo il
   flusso sotto e attendi il successo di test,
   build e smoke test **di entrambe** le immagini. Imposta `IMAGE_TAG` alla
   versione completa effettivamente pubblicata, identica per app e frontend;
   non usare `master` in produzione.
2. Crea `gestionale-prod` in Portainer con lo stesso `stack.yml` e le variabili
   dell'esempio prod. Imposta password PostgreSQL e coppie JWT/VAPID nuove e
   distinte da dev, un contatto VAPID reale e `CORS_ORIGINS` con l'origine
   effettiva. Non condividere né committare i segreti.
3. Usa volumi nuovi e separati da dev: il database prod parte vuoto e Liquibase
   crea lo schema. Imposta temporaneamente entrambe le variabili del primo admin
   descritte sotto; non copiare il database o i volumi dev.
4. Dopo il deploy verifica stato e log dei container, health e login tramite il
   frontend, poi rimuovi le variabili bootstrap e ricrea il container app.
   Verifica che il backup sia stato prodotto e prova il ripristino su un
   database separato; conserva anche una copia protetta fuori dall'host, perché
   il volume backup locale non protegge dalla perdita del server.
5. Imposta `CORS_ORIGINS=https://app-mario.bymd.me` e verifica accesso, PWA e
   notifiche sul dominio HTTPS. Le sessioni, installazioni PWA e sottoscrizioni
   push del vecchio indirizzo IP non si trasferiscono al nuovo origin. Non
   rigenerare le chiavi VAPID solo per il cambio di dominio.

#### Deploy automatico produzione

Dopo aver creato e verificato lo stack iniziale, il runner privato già usato per
dev può aggiornare prod. Nel repository privato installa i file
`portainer.mjs`, `deploy-prod.mjs`, `release-images.mjs`, `deploy-dev.mjs` e
i workflow `deploy-dev.yml` e `deploy-prod.yml` da `deploy/portainer/deploy-runner/`.
Committali sul branch predefinito prima di pubblicare il nuovo flusso nell'app.

1. Nel repository privato crea l'Environment `prod`. Imposta
   `PORTAINER_STACK_ID` all'ID dello stack **gestionale-prod** e
   `PORTAINER_ENDPOINT_ID` all'ID dell'ambiente Docker. Per lo stesso
   Portainer e certificato già verificato per dev usa
   `PORTAINER_URL=https://localhost`,
   `PORTAINER_TUNNEL_TARGET=https://192.168.1.2:9443` e
   `PORTAINER_CA_CERT_PATH=/home/runner/portainer.crt`. Aggiungi i secret
   `PORTAINER_API_KEY` e `SOURCE_REPOSITORY_READ_TOKEN` con i permessi necessari;
   se i package GHCR sono privati, configura anche `GHCR_READ_USERNAME` e
   `GHCR_READ_TOKEN` (PAT classico con `read:packages`) nell'Environment `prod`.
   privilegia credenziali distinte e limitate per prod. Il runner esistente
   deve poter raggiungere le porte prod. Gli health check del workflow sono
   configurati per l'IP `192.168.1.2`: se cambia, aggiorna anche
   `deploy-prod.mjs` prima di abilitare l'automazione.
2. Nel repository dell'app imposta la variabile
   `PROD_DEPLOY_REPOSITORY=Saifer88/saas-gestionale-deploy` e il secret
   `PROD_DEPLOY_DISPATCH_TOKEN` con un token fine-grained limitato al repository
   privato e permesso Contents read/write. Aggiungi `DEPLOY_STATUS_READ_TOKEN`,
   un token distinto con permesso Actions read sul solo repository privato.
   Crea l'Environment `prod-promotion` **nel repository dell'app**, con
   **Required reviewers** e accesso limitato a `master`. Se non c'è ancora
   uno storico prod nel nuovo formato, imposta la variabile `PROD_BASELINE_VERSION`
   al valore `IMAGE_TAG` verificato nello stack prod (senza `v`). Puoi rimuoverla
   dopo il primo deploy riuscito con i workflow aggiornati. Una volta verificati
   stack, backup e configurazione, imposta `ENABLE_PROD_DEPLOY=true`.
3. Con `ENABLE_DEV_DEPLOY=true` e `ENABLE_PROD_DEPLOY=true`, una CI verde su
   `master` avvia **Promuovi in prod**: il job aspetta il deploy dev di quello
   stesso tentativo, mostra versione prod, patch proposta e commit, poi si
   ferma su **Review deployments**. Il Summary della CI contiene il link e il
   nome della proposta. Approvala solo dopo aver verificato il candidato in dev.
   Se il candidato è stato superato o la versione è già in prod, l'approvazione
   non pubblica nulla. Per un'anteprima o per scegliere un'altra versione, usa
   **Run workflow** su `master`: lascia vuoto per leggere il suggerimento, o inserisci
   `X.Y.Z` (senza `v`) per proporre quella versione. Dopo l'approvazione il workflow
   pubblica i due digest e crea il tag Git `vX.Y.Z`, senza rebuild.
   Il runner verifica tag Git, commit, risultati CI e digest in GHCR,
   aggiorna soltanto `gestionale-prod`, conserva le altre variabili e controlla
   gli health endpoint prod. Non pubblica tag più vecchi di `IMAGE_TAG`
   corrente; ripetere la stessa versione è consentito. Il rollback richiede un
   intervento manuale e una valutazione delle migrazioni database: non ripristina
   automaticamente schema o dati. Mantieni i tag immutabili e proteggi le
   credenziali del repository privato.
4. Controlla l'esito in **Actions → Deploy prod** del repository privato:
   la notifica riuscita nella CI dell'app non garantisce il deploy. Un errore
   dopo l'aggiornamento non esegue rollback automatici; controlla i container.
   Se cambia `stack.yml`, aggiornalo anche in Portainer.

#### Dev su rete privata e deploy automatico

Per lo stack dev su `192.168.1.2`, il proxy inoltra
`https://dev-app-mario.bymd.me` alla porta `20201` e
`https://dev-api-mario.bymd.me` alla `20205`. Usa il dominio del frontend
per accedere all'app e imposta `CORS_ORIGINS=https://dev-app-mario.bymd.me`:
anche le richieste della PWA via nginx sullo stesso origin possono inviare
l'header `Origin`. Non esporre le porte HTTP direttamente agli utenti.

Per abilitare il deploy dopo entrambe le immagini:

1. Crea in Portainer uno stack Docker standalone chiamato `gestionale-dev` con
   il **Web editor**, il file `deploy/portainer/stack.yml` e le variabili
   dell'esempio adattate, inclusi segreti e `IMAGE_TAG=master`. Attendi la prima
   pubblicazione di entrambe le immagini. Configura l'accesso a GHCR in
   Portainer se i package sono privati. Il deploy automatico aggiorna lo stack
   esistente; non lo crea e non sostituisce il suo file Compose.
2. Crea un repository GitHub **privato** separato. Copia nella sua radice
   `deploy/portainer/deploy-runner/deploy-dev.mjs`,
   `deploy/portainer/deploy-runner/portainer.mjs` e
   `deploy/portainer/deploy-runner/.github/workflows/deploy-dev.yml`,
   mantenendo il percorso `.github/workflows/`. Committa sul branch predefinito.
3. Crea uno stack Portainer separato con `deploy/portainer/runner-stack.yml`.
   Usa l'immagine ufficiale GitHub Actions runner e un volume persistente, senza
   socket Docker né porte pubblicate. In GitHub, nel **repository privato**,
   vai su Settings → Actions → Runners → New self-hosted runner e seleziona
   Linux x64. Nel terminale del container runner, dalla directory
   `/home/runner`, esegui il comando `./config.sh` mostrato da GitHub aggiungendo
   `--labels gestionale-dev`. Il token di registrazione è temporaneo: generane
   uno nuovo se è scaduto, non salvarlo nello stack o nel repository. Dopo la
   registrazione il container avvia il runner automaticamente; controlla che
   appaia online nella pagina Runners. Il workflow installa Node.js 24.
   Il runner deve raggiungere GitHub, Portainer e le due porte dev. Non
   registrarlo nel repository pubblico; proteggi il repository privato e limita
   l'accesso di rete del runner e dell'account Portainer al minimo necessario.
   Il volume contiene credenziali del runner: proteggilo e non condividerlo.
   La versione dell'immagine va aggiornata periodicamente; verificane
   compatibilità e aggiornamenti prima di sostituirla.
4. Nel repository privato crea l'Environment `dev`. Imposta
   `PORTAINER_STACK_ID` all'ID dello stack dev e `PORTAINER_ENDPOINT_ID` all'ID
   dell'ambiente Docker. Per un certificato attendibile che corrisponde all'URL
   effettivo, imposta `PORTAINER_URL` a quell'origine HTTPS senza percorso e,
   se serve, `PORTAINER_CA_CERT_PATH` al percorso del certificato CA nel runner.
   Lascia vuota `PORTAINER_TUNNEL_TARGET`.

   Nell'installazione in cui Portainer risponde su `192.168.1.2:9443` con un
   certificato autofirmato valido per `localhost`, imposta invece:
   - `PORTAINER_URL=https://localhost`
   - `PORTAINER_TUNNEL_TARGET=https://192.168.1.2:9443`
   - `PORTAINER_CA_CERT_PATH=/home/runner/portainer.crt`

   Nel terminale del container runner salva il certificato **pubblico** nel
   volume persistente e controllane l'impronta confrontandola con una fonte
   fidata indipendente, prima di abilitare il deploy:
   ```bash
   openssl s_client -connect 192.168.1.2:9443 -servername localhost </dev/null 2>/dev/null \
     | openssl x509 -out /home/runner/portainer.crt
   openssl x509 -in /home/runner/portainer.crt -noout -fingerprint -sha256 -ext subjectAltName
   ```
   Non usare il certificato se l'impronta non corrisponde a quella verificata:
   client diversi possono raggiungere certificati diversi anche sullo stesso
   IP. Se il certificato cambia, verificane indipendentemente il sostituto
   prima di aggiornare il file. Non copiare chiavi private nel runner.

   Il job apre un inoltro TCP temporaneo su `127.0.0.1` nel runner; TLS resta
   attivo fino a Portainer e Node verifica certificato e nome `localhost`.
   Non pubblicare la porta dell'inoltro né disabilitare la verifica TLS.
5. Nello stesso Environment aggiungi i secret `PORTAINER_API_KEY` (account
   autorizzato al solo necessario) e `SOURCE_REPOSITORY_READ_TOKEN`: un token
   fine-grained con accesso al repository dell'app e permessi Actions: read e
   Contents: read. Non inserire password dello stack nei log o nel repository.
6. Nel repository dell'app aggiungi la variabile `DEV_DEPLOY_REPOSITORY` nel
   formato `proprietario/repository-privato` e il secret
   `DEV_DEPLOY_DISPATCH_TOKEN`: token fine-grained limitato al repository
   privato con Contents: read and write, necessario per `repository_dispatch`.
   Solo dopo la configurazione imposta la variabile `ENABLE_DEV_DEPLOY=true`.
   Proteggi branch e credenziali: il token di dispatch può modificare i
   contenuti del repository privato.

Da allora, un push su `master` notifica il repository privato solo dopo il
successo di entrambi i job immagini. Il runner verifica commit, branch e risultati
CI, rifiuta commit non più in testa a `master`, imposta `IMAGE_TAG=run-<id>-<tentativo>`
conservando le altre variabili, chiede a Portainer il re-pull e verifica lo stato
dello stack e gli health endpoint. I deploy sono serializzati; un errore è
visibile nel workflow del repository privato. La notifica riuscita nella CI
pubblica significa solo che la richiesta è stata inviata, non che il deploy sia
riuscito. Se cambia il file Compose, aggiornalo anche in Portainer.

Il reverse proxy esterno (HTTPS) punta a `WEB_PORT`: il browser carica app e API dallo
stesso origin, quindi il CORS non entra in gioco (`CORS_ORIGINS` resta obbligatoria per
l'app). nginx accetta body fino a 40 MB su `/api` (allegati dell'anamnesi); se il reverse
proxy ha un limite più basso, alzalo.

### Primo admin
Per creare il primo amministratore, imposta entrambe le variabili
`BOOTSTRAP_ADMIN_EMAIL` e `BOOTSTRAP_ADMIN_PASSWORD` nello stack Portainer.
Scegli una password unica di almeno 8 caratteri e non oltre 72 byte UTF-8.
Al primo avvio, se il database non contiene account, l'app crea lo studio
`Studio Admin` e l'admin; la password viene salvata solo come hash, non viene
scritta nei log ed è temporanea: al primo accesso deve essere cambiata entro
72 ore (configurabili con `gestionale.auth.temp-password-hours`). Se esiste già
qualsiasi account, anche disattivato, non viene creato né modificato nulla:
queste variabili non reimpostano le credenziali.
Se ne è impostata una sola, l'avvio fallisce. Le variabili sono facoltative:
senza entrambe non avviene alcuna inizializzazione.

Accedi con le credenziali scelte e cambia la password al primo accesso, poi rimuovi entrambe le variabili dallo stack
e ricrea il container. Proteggi anche eventuali copie del file `.env`: le
variabili e le credenziali sono leggibili da chi può ispezionare lo stack o il
container. Gli altri studi/account si gestiscono dalla schermata "Utenti e studi" o via API admin
(solo ruolo `admin`):

- `GET|POST /api/admin/studios`, `GET|PUT /api/admin/studios/{id}`,
  `POST /api/admin/studios/{id}/deactivate|reactivate` (filtro `status=active|inactive|all`, default `active`);
- `GET|POST /api/admin/accounts`, `GET|PUT /api/admin/accounts/{id}`,
  `POST /api/admin/accounts/{id}/deactivate|reactivate|reset-password`
  (filtri `q`, `status` default `all`, `studioId`, `role`).

Nessuna cancellazione fisica: si disattiva. La password iniziale è temporanea, generata dal
server, mostrata una sola volta e valida `gestionale.auth.temp-password-hours` (72 h): al
primo accesso il token vale solo per `POST /api/auth/change-password` (altrove 403
`PASSWORD_CHANGE_REQUIRED`), che restituisce un nuovo token. Disattivazione di account o
studio, reset, cambio ruolo/studio e cambio password revocano subito i token esistenti
(claim `tv` confrontato col DB a ogni richiesta). Un admin non può disattivare, declassare
o reimpostare sé stesso, e l'ultimo admin attivo non può essere disattivato né declassato.
Dopo aver aggiornato il codice, ricrea il DB locale con `./dev.sh --reset-db`.

### CI e flusso di release
Workflow `.github/workflows/ci.yml`:

| Evento | Job | Immagine |
|--------|-----|----------|
| Pull request | test JVM, build nativa senza pubblicazione, smoke PWA/PostgreSQL | — |
| Push su `master` | test → build nativa → smoke sul digest pubblicato | `master` (mobile) + `sha-<7 caratteri>` dopo lo smoke |
| Push su `release/**` | test | — |
| Pull request e ogni push | frontend (lint, typecheck, unit test, `check:gaps`, build) | — |
| Push su `master` | frontend → frontend-image (build nginx → smoke sul digest pubblicato) | `saas-gestionale-frontend:master` + `sha-<7 caratteri>` dopo lo smoke |
| Promozione manuale | riusa i due manifest della run CI selezionata | `X.Y.Z` per entrambe le immagini |

Lo smoke test (`.github/scripts/native-smoke.sh`) avvia l'immagine contro PostgreSQL 16
con chiavi JWT e VAPID da env e verifica health, login, cambio della password iniziale,
`GET /api/overview`, Swagger UI
spenta (404) e il Web Push in modalità nativa (self-check all'avvio, chiave VAPID,
sottoscrizione e `POST /api/push/test`, che cifra e firma davvero). Un provider HTTPS sulla
rete Docker del test accetta il primo invio (API 200) e rifiuta il secondo con 410
(API 503). Lo smoke test non contatta Firebase e non richiede un dispositivo reale.
Lo smoke test del frontend (`.github/scripts/frontend-smoke.sh`) avvia nginx senza backend e
verifica `/healthz`, fallback SPA, header di cache e sicurezza, manifest e `/api` → 502.
La suite Playwright completa si lancia in locale (`npm run test:e2e`); sulle PR la CI
esegue lo smoke dedicato contro PostgreSQL (`npm run test:e2e:postgres`).

Per una release o un hotfix, porta la modifica su `master`, verifica in dev
il commit della run candidata e avvia **Promuovi in prod**. La build registra i
digest dopo gli smoke test; gli artefatti della run restano disponibili per 28 giorni.
Se un tentativo parziale non contiene entrambi i digest, riesegui **tutti** i job CI
e verifica la nuova build in dev. Le run precedenti all'introduzione di questo flusso
non hanno gli artefatti richiesti. I tag Git non avviano una build; non spostarli.
Se una promozione si interrompe a metà, ripeti il job fallito della run di
promozione per mantenere il candidato già selezionato: il workflow riusa solo
tag che puntano già allo stesso commit e agli stessi digest.

### Backup
#### Import da Paola Gestionale

Dal pannello amministratore, in **Studi**, usa **Importa nuovo studio** e inserisci nome del
nuovo studio, fuso orario dell'archivio, file cifrato `.paolabackup` (massimo 100 MB)
e password del backup. Sono supportati il contenitore cifrato v1 e gli archivi
interni v2–v6. L'import crea uno studio separato, senza utenti e senza modificare
gli altri studi. Assegna poi gli account al nuovo studio dal pannello admin.

- Importa clienti e preferenze, servizi e tariffe, pacchetti, lezioni e presenze,
  corsi e iscrizioni, indisponibilità e spese. Stripe e PayPal restano distinti.
- I pacchetti importati sono utilizzabili solo con **Pacchetto importato**, un servizio
  di sistema non modificabile, riservato allo storico e all'utilizzo dei pacchetti
  importati esistenti. Il catalogo lo mostra in sola lettura finché lo studio ha
  almeno un pacchetto importato utilizzabile (non esaurito né scaduto). Nelle
  nuove lezioni è selezionabile solo per partecipanti con un pacchetto compatibile.
  Non si può vendere un nuovo pacchetto con questo servizio.
  Nel netto orario, i pacchetti a tempo hanno sempre quota per lezione pari a zero. Le
  lezioni e i corsi associati a quei pacchetti vengono collegati allo stesso servizio;
  il nome storico del servizio e il luogo della lezione restano nelle note.
  I corsi con più giorni diventano un corso settimanale per giorno. I riferimenti
  opzionali a vecchie tariffe o pacchetti non più presenti vengono scollegati.
- Fatture e movimenti contabili storici non vengono importati. Il SaaS ricava
  saldi e crediti dai propri dati. Le date sono convertite nel fuso scelto.

Il salvataggio è atomico. Se la risposta si interrompe, riprova dallo stesso
modulo senza cambiare file, nome o fuso: il tentativo riutilizza lo stesso
identificativo. Se hai già chiuso il modulo, controlla prima l'elenco degli
studi: un nuovo modulo avvia un nuovo import.

**Dev su Portainer:** imposta `BACKUP_IMPORT_ENABLED=true` e
`BACKUP_IMPORT_ALLOW_HTTP=false`, aggiorna lo stack e usa solo backup sintetici
da `https://dev-app-mario.bymd.me`. Verifica che il Compose nel Web editor
passi entrambe le variabili al servizio `app`: l'auto-deploy aggiorna le
immagini, non il Compose salvato.

**Produzione:** lascia entrambe le variabili a `false` finché gli utenti
possono raggiungere anche le porte dirette HTTP. Una volta verificato che
l'accesso avviene solo tramite HTTPS, per abilitare l'import imposta solo
`BACKUP_IMPORT_ENABLED=true`. L'ingresso deve consentire un corpo multipart
di almeno 96 MiB sulla sola rotta di importazione.

#### Backup PostgreSQL
Il servizio `backup` (`prodrigestivill/postgres-backup-local`) esegue un `pg_dump`
pianificato nel volume `pgbackups` (`/backups/daily|weekly|monthly`, più
`/backups/last/<db>-latest.sql.gz`) con la retention delle variabili `BACKUP_KEEP_*`.

Ripristino (su un database vuoto, con l'app ferma), dall'host:
```bash
docker exec <stack>-backup-1 cat /backups/last/gestionale-latest.sql.gz \
  | gunzip -c | docker exec -i <stack>-db-1 psql -U gestionale -d gestionale
```

### Cleanup GHCR
Workflow `.github/workflows/ghcr-cleanup.yml`, settimanale (lunedì 03:00 UTC) o manuale
(con opzione *dry-run*). Per i package `saas-gestionale` e `saas-gestionale-frontend`
cancella le immagini candidate `sha-*` / `run-*` più vecchie di 30 giorni
tenendo le 10 più recenti, e le versioni senza tag. Protegge i manifest con
`master` o un tag di versione anche quando hanno ancora i tag di candidatura.
Richiede il secret di repository `GHCR_CLEANUP_TOKEN`: un PAT *classic* con scope
`read:packages` e `delete:packages` (il `GITHUB_TOKEN` non supporta i filtri per tag).
Senza secret il job si salta con un avviso.

---

## 🏗️ Architettura

### Tech Stack
- **Framework**: [Quarkus](https://quarkus.io/)
- **ORM**: [Hibernate ORM with Panache](https://quarkus.io/guides/hibernate-orm-panache) (active record)
- **Database**: PostgreSQL (produzione), H2 (dev/test)
- **Migrazioni**: [Liquibase](https://www.liquibase.org/)
- **Linguaggio**: Java 21
- **Extra**: OpenAPI/Swagger, Hibernate Validator, SmallRye Health, CORS

### Principi di design
- **Multi-tenant**: ogni *studio* (`studio`) è un tenant isolato. `studio_id` su ogni
  tabella di dominio; l'isolamento è applicativo (repository tenant-aware che filtrano
  e stampano sempre lo studio corrente), con **deny-by-default** senza tenant autenticato.
- **Auth JWT**: login pubblico, cambio password per l'utente, gestione studi/account
  (password temporanea, disattivazione, revoca immediata) solo per l'admin. Password BCrypt,
  token RS256.
- **Resource orientate alle view** dell'app, non specchio delle tabelle: il contratto
  HTTP rispecchia ciò che ogni schermata chiede.
- **Contabilità derivata**: nessuna tabella ledger. Saldi e incassi si calcolano dagli
  eventi (`saldo = addebiti netti − incassi netti`).
- **Crediti pacchetto derivati**: nessuna tabella di consumo; residui calcolati dalle
  presenze alle sessioni completate.
- **Corsi come sessioni**: `course` è il template di ricorrenza; le occorrenze sono
  `training_session` con `course_id`.
- **Denaro in centesimi** (`long`); enum tipizzati via converter; soft delete via `is_archived`.

---

## 🗺️ Stato & Roadmap

### Stato: 🏗️ Fondamenta pronte, API in costruzione
- [x] Schema database (16 tabelle: 11 dominio + 3 notifiche + studio + account) in Liquibase.
- [x] Entity Panache implementate e validate contro lo schema.
- [x] Multi-tenant (isolamento applicativo) + autenticazione JWT, con test di isolamento.
- [x] Profili dev/test/prod, CORS, OpenAPI, health.
- [x] Resource per view + servizi di dominio (saldi, crediti, calendario).
- [x] Notifiche push (inizio lezione, riepilogo giornata) con scheduler multi-studio.
- [ ] Schermate Contabilità e Report: rinviate su richiesta dell'utente (gli endpoint
  `/api/report` e `/api/payments` esistenti restano, non sono più in roadmap).

---

## 📊 Schema del database (16 tabelle: 11 dominio + 3 notifiche + studio/account)

> Tutte le tabelle di dominio portano `studio_id` (tenant). `studio` e `account`
> sono il layer di identità. Le relazioni qui sotto sono quelle di dominio.

```mermaid
erDiagram
    TRAINING_SERVICE ||--o{ SERVICE_RATE : "ha tariffe"
    TRAINING_SERVICE ||--o{ CLIENT : "servizio preferito"
    TRAINING_SERVICE ||--o{ TRAINING_SESSION : "categorizza"
    TRAINING_SERVICE ||--o{ COURSE : "fornisce servizio"
    TRAINING_SERVICE ||--o{ LESSON_PACKAGE : "pagato dal pacchetto"
    SERVICE_RATE ||--o{ CLIENT : "tariffa preferita"
    CLIENT ||--o{ LESSON_PACKAGE : "acquista"
    CLIENT ||--o{ SESSION_PARTICIPANT : "partecipa"
    CLIENT ||--o{ INVOICE : "riceve fatture"
    CLIENT ||--o{ COURSE_PARTICIPANT : "iscritto a"
    TRAINING_SESSION ||--o{ SESSION_PARTICIPANT : "ha partecipanti"
    COURSE ||--o{ TRAINING_SESSION : "genera occorrenze"
    COURSE ||--o{ COURSE_PARTICIPANT : "ha iscritti"
    LESSON_PACKAGE ||--o{ SESSION_PARTICIPANT : "copre la seduta"
    LESSON_PACKAGE ||--o{ COURSE_PARTICIPANT : "pacchetto collegato"
```

| # | Tabella | Scopo |
|---|---------|-------|
| 1 | `training_service` | Catalogo discipline/servizi |
| 2 | `service_rate` | Tariffe e durate per servizio |
| 3 | `client` | Anagrafica, codice fiscale, anamnesi, preferenze di appuntamento integrate |
| 4 | `training_session` | Appuntamenti; occorrenza di corso se `course_id` è valorizzato |
| 5 | `lesson_package` | Pacchetti a lezioni o a tempo, legati a un servizio (`service_id`) |
| 6 | `session_participant` | Partecipanti: prezzo, pacchetto, pagato, bianco/nero |
| 7 | `unavailability` | Blocchi calendario del trainer |
| 8 | `invoice` | Fatture clienti |
| 9 | `expense` | Spese aziendali/personali |
| 10 | `course` | Template di corsi ricorrenti settimanali |
| 11 | `course_participant` | Iscrizioni ai corsi |
| 12 | `push_subscription` | Dispositivi Web Push di un account (endpoint unico) |
| 13 | `notification_preference` | Preferenze notifiche per account |
| 14 | `notification_log` | Notifiche già inviate (idempotenza) |

### Note
- **Contabilità**: i movimenti non sono memorizzati. Addebiti/incassi di una lezione
  singola derivano da `training_session` (completata) + `session_participant`; l'acquisto
  pacchetto da `lesson_package`; le spese da `expense`. Incassi automatici solo in due
  casi (acquisto pacchetto, lezione singola non coperta da pacchetto).
- **Commissioni di incasso**: per ogni pacchetto pagato o partecipante pagante a una
  lezione singola completata, su un prezzo positivo Carta costa 1,4% + 0,10 €,
  Stripe 1,5% + 0,25 € (parte variabile arrotondata al centesimo, metà per eccesso).
  Il gestionale non registra un timestamp di saldo separato: imputa la spesa alla
  data di acquisto o di inizio lezione, anche per pagamenti registrati successivamente.
  La commissione è una spesa attività una tantum, non modificabile, derivata
  dall’incasso: compare una sola volta in Spese, report e netto, senza ridurre il
  lordo né alterare il saldo cliente. Le chiavi `expense:fee:package:<id>` e
  `expense:fee:session:<id>:<cliente>` identificano la stessa origine anche nei backup.
- **Crediti pacchetto**: residui = `capacity − (partecipanti con quel pacchetto e sessione completata)`.
- **Servizio del pacchetto**: ogni pacchetto ha un servizio obbligatorio (`service_id`) e paga
  solo sessioni con lo stesso servizio (sessione senza servizio → nessun pacchetto). Un
  pacchetto già acquistato resta usabile anche se il suo servizio viene archiviato.
- Ogni foreign key ha un indice dedicato; indici composti su `training_session`
  (calendario), `client` (ricerca/archiviati), `unavailability` (collisioni).