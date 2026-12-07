# Setup dominio, Cloudflare e deploy su Portainer

Scaletta delle azioni, nell'ordine in cui conviene farle.
Sostituisci `nomedominio.com` con il dominio scelto.

## 1. Dominio

- [ ] Scegliere il nome e verificare la disponibilità (Cloudflare Registrar, Namecheap).
- [ ] Controllare che il nome non confligga con marchi esistenti (EUIPO/UIBM).
- [ ] Registrare `nomedominio.com`. I sottodomini non si registrano e non costano.

## 2. Account Cloudflare

- [ ] Creare l'account Cloudflare (piano Free).
- [ ] "Add a domain" con `nomedominio.com`, piano Free.
- [ ] Verificare i record DNS importati (sito, MX, TXT).
- [ ] Se il dominio è registrato altrove: disattivare DNSSEC dal registrar, poi sostituire i nameserver con i due indicati da Cloudflare.
- [ ] Attendere la mail di attivazione (da pochi minuti a 24 ore).
- [ ] Attivare Zero Trust (Free, può chiedere una carta senza addebiti).

## 3. Sottodomini

Creati come Public Hostname del tunnel (punto 6) o come record DNS proxied.

- [ ] `api.nomedominio.com`: backend Quarkus (prefisso `/api`).
- [ ] `app.nomedominio.com`: frontend web (PWA).
- [ ] `ctrl.nomedominio.com`: Portainer (nome meno prevedibile di `portainer`).

## 4. Redirect dell'apex

- [ ] DNS: record `A` per `nomedominio.com` verso `192.0.2.1`, con proxy attivo (arancione). Il traffico non arriva mai a quell'IP.
- [ ] Rules → Redirect Rules: `nomedominio.com` → `https://app.nomedominio.com` (301, mantieni path e query se serve).
- [ ] Quando ci sarà una landing page, sostituire il redirect senza toccare l'app.

## 5. Primo tag e immagine

- [ ] Creare il branch `release/x.y` dal master funzionante.
- [ ] Da **Actions → Promuovi in prod**, assegnare `X.Y.Z` a una run CI di `master` verificata in dev.
- [ ] Attendere che la CI su GitHub Actions costruisca e pubblichi l'immagine su GHCR (`ghcr.io/saifer88/saas-gestionale:X.Y.Z`).
- [ ] Verificare che l'immagine sia presente su GHCR.

## 6. Tunnel Cloudflare verso Portainer

- [ ] Zero Trust → Networks → Tunnels → Create a tunnel (Cloudflared).
- [ ] Installare `cloudflared` sul server (o come container nella stessa rete di Portainer) con il token del tunnel.
- [ ] Aggiungere i Public Hostname:
  - `ctrl.nomedominio.com` → `https://localhost:9443` con "No TLS Verify" (certificato autofirmato), oppure `http://IP-PRIVATO:9000`.
  - `api.nomedominio.com` → servizio del backend (host:porta interni).
  - `app.nomedominio.com` → servizio del frontend (host:porta interni).
- [ ] Verificare che Cloudflare abbia creato i CNAME verso `<id-tunnel>.cfargotunnel.com`.

## 7. Protezione di Portainer

- [ ] Zero Trust → Access → Applications → Self-hosted su `ctrl.nomedominio.com`.
- [ ] Policy Allow limitata alle tue email (One-time PIN o SSO).
- [ ] Verificare che aprendo `ctrl.nomedominio.com` compaia prima il login Access.

## 8. Deploy dello stack su Portainer

- [ ] Accedere a Portainer da `ctrl.nomedominio.com`.
- [ ] Stacks → Add stack, usando il file nella cartella `deploy/` del repository.
- [ ] Impostare le variabili d'ambiente dello stack:
  - `DB_USER`, `DB_PASSWORD`, `DB_URL`
  - `CORS_ORIGINS=https://app.nomedominio.com`
  - chiavi JWT (privata e pubblica), diverse per ogni ambiente
  - tag immagine `X.Y.Z`
- [ ] Deploy dello stack e controllo dei log.
- [ ] Creare il primo admin sul DB vuoto con lo snippet SQL del README.

## 9. Verifiche finali

- [ ] `https://api.nomedominio.com/q/health` risponde.
- [ ] Swagger UI disabilitato in produzione.
- [ ] Login dal frontend su `https://app.nomedominio.com` senza errori CORS.
- [ ] `https://nomedominio.com` reindirizza a `https://app.nomedominio.com`.
- [ ] Configurare nell'app SwiftUI l'URL base `https://api.nomedominio.com/api`.
- [ ] Il container di backup `pg_dump` produce un dump.

## Note

- Se in futuro userai lo stesso origin (`nomedominio.com/api`), non serve CORS, ma serve un reverse proxy davanti. Con sottodomini separati serve `CORS_ORIGINS`.
- Il deploy su Portainer è manuale: la CI costruisce e pubblica solo le immagini.
