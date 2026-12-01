# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: pwa.spec.ts >> PWA >> service worker activates and the shell opens offline
- Location: e2e/pwa.spec.ts:67:3

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: "http://localhost:4173/"
Received: "http://localhost:4181/"
```

# Page snapshot

```yaml
- generic [ref=e2]:
  - generic [ref=e3]:
    - link "Vai al contenuto" [ref=e4] [cursor=pointer]:
      - /url: "#main"
    - complementary [ref=e5]:
      - generic [ref=e8]:
        - generic [ref=e9]: Paola
        - generic [ref=e10]: Gestionale
      - navigation "Navigazione principale" [ref=e11]:
        - generic [ref=e12]:
          - paragraph [ref=e13]: Il tuo studio
          - list [ref=e14]:
            - listitem [ref=e15]:
              - link "Panoramica" [ref=e16] [cursor=pointer]:
                - /url: /panoramica
            - listitem [ref=e22]:
              - link "Agenda" [ref=e23] [cursor=pointer]:
                - /url: /agenda
            - listitem [ref=e26]:
              - link "Clienti" [ref=e27] [cursor=pointer]:
                - /url: /clienti
            - listitem [ref=e33]:
              - link "Corsi" [ref=e34] [cursor=pointer]:
                - /url: /corsi
            - listitem [ref=e41]:
              - link "Pacchetti" [ref=e42] [cursor=pointer]:
                - /url: /pacchetti
            - listitem [ref=e47]:
              - link "Spese" [ref=e48] [cursor=pointer]:
                - /url: /spese
            - listitem [ref=e51]:
              - link "Servizi" [ref=e52] [cursor=pointer]:
                - /url: /servizi
        - generic [ref=e56]:
          - paragraph [ref=e57]: Applicazione
          - list [ref=e58]:
            - listitem [ref=e59]:
              - link "Utenti e studi" [ref=e60] [cursor=pointer]:
                - /url: /utenti
            - listitem [ref=e64]:
              - link "Impostazioni" [ref=e65] [cursor=pointer]:
                - /url: /impostazioni
      - generic [ref=e69]:
        - button "Nascondi importi" [ref=e70]
        - generic [ref=e74]:
          - generic [aria-hidden] [ref=e75]: P
          - generic [ref=e76]:
            - generic [ref=e77]: Paola
            - generic [ref=e78]: Amministratore
          - 'button "Cambia tema (attuale: Sistema)" [ref=e79]'
          - button "Esci" [ref=e80]
    - main [ref=e82]:
      - generic [ref=e84]:
        - paragraph [aria-hidden]: Panoramica
      - generic [ref=e85]:
        - generic [ref=e87]:
          - heading "Panoramica" [level=1] [ref=e88]
          - generic [ref=e89]: Martedì 1 dicembre
        - navigation "Scorciatoie" [ref=e91]:
          - list [ref=e92]:
            - listitem [ref=e93]:
              - link "Nuovo appuntamento" [ref=e94] [cursor=pointer]:
                - /url: /agenda?appuntamento=new
                - generic [aria-hidden] [ref=e97]: Appuntamento
            - listitem [ref=e98]:
              - link "Nuovo cliente" [ref=e99] [cursor=pointer]:
                - /url: /clienti?editor=new
                - generic [aria-hidden] [ref=e103]: Cliente
            - listitem [ref=e104]:
              - link "Nuovo pacchetto" [ref=e105] [cursor=pointer]:
                - /url: /pacchetti?pacchetto=new&tipo=lezioni
                - generic [aria-hidden] [ref=e110]: Pacchetto
      - generic [ref=e112]:
        - generic [ref=e113]:
          - region "Da incassare" [ref=e114]:
            - generic [ref=e115]:
              - heading "Da incassare" [level=2] [ref=e116]
              - generic [ref=e120]: 1 cliente
            - table "Da incassare" [ref=e122]:
              - caption [ref=e123]: Da incassare
              - rowgroup [ref=e124]:
                - row [ref=e125]:
                  - columnheader "Cliente" [ref=e126]
                  - columnheader "Importo" [ref=e127]
                  - columnheader "Azioni" [ref=e128]
              - rowgroup [ref=e129]:
                - row [ref=e130]:
                  - rowheader "Martina Rossi 2 lezioni" [ref=e131]:
                    - link "Martina Rossi 2 lezioni" [ref=e132] [cursor=pointer]:
                      - /url: /clienti/c1e00000-0000-4000-8000-000000000001
                      - generic [ref=e133]: Martina Rossi
                      - generic [ref=e134]: 2 lezioni
                  - 'cell "Da incassare: 100,00 €" [ref=e135]':
                    - generic [ref=e136]: "Da incassare:"
                    - text: 100,00 €
                  - cell [ref=e137]:
                    - button "Salda Martina Rossi" [ref=e138]: Salda
          - region "Netto paga oraria" [ref=e139]:
            - generic [ref=e143]:
              - heading "Netto paga oraria" [level=2] [ref=e144]
              - paragraph [ref=e145]:
                - generic [ref=e146]: 44,74 €
                - generic [ref=e147]: / h
        - generic [ref=e148]:
          - region "Periodo" [ref=e150]:
            - generic [ref=e151]:
              - button "Mese precedente" [ref=e152]
              - paragraph [ref=e153]: dicembre 2026
              - button "Mese successivo" [ref=e154]
              - button "Oggi" [disabled]
            - paragraph [ref=e155]: Incassi, spese, utile, bilancio e migliori clienti seguono il mese scelto. Da incassare, previsti e netto paga oraria sono sempre aggiornati a oggi.
            - status [ref=e156]: "Periodo selezionato: dicembre 2026"
          - region "Incassi" [ref=e157]:
            - heading "Incassi" [level=2] [ref=e159]
            - generic [ref=e161]:
              - generic [ref=e162]:
                - term [ref=e163]: Settimana
                - definition [ref=e164]: 0,00 €
              - generic [ref=e165]:
                - term [ref=e166]: Mese
                - definition [ref=e167]: 0,00 €
              - generic [ref=e168]:
                - term [ref=e169]: Anno
                - definition [ref=e170]: 1.975,00 €
              - generic [ref=e171]:
                - term [ref=e172]: Previsti
                - definition [ref=e173]: 65,00 €
            - paragraph [ref=e174]: "Lezioni singole completate e pacchetti acquistati nel periodo. Previsti: lezioni programmate da oggi in poi, senza pacchetto."
          - region "Spese" [ref=e175]:
            - heading "Spese" [level=2] [ref=e177]
            - generic [ref=e179]:
              - generic [ref=e180]:
                - term [ref=e181]: Settimana
                - definition [ref=e182]: 702,80 €
              - generic [ref=e183]:
                - term [ref=e184]: Mese
                - definition [ref=e185]: 679,00 €
              - generic [ref=e186]:
                - term [ref=e187]: Anno
                - definition [ref=e188]: 8.847,65 €
              - generic [ref=e189]:
                - term [ref=e190]: Futuri
                - definition [ref=e191]: 0,00 €
            - paragraph [ref=e192]: Spese aziendali, comprese quelle mensili ricorrenti. L'anno arriva a fine mese; Futuri va dal mese successivo al 31 dicembre.
          - region "Utile netto reale" [ref=e194]:
            - heading "Utile netto reale" [level=2] [ref=e196]
            - generic [ref=e197]:
              - generic [ref=e198]:
                - heading "Mese" [level=3] [ref=e199]
                - generic [ref=e200]:
                  - paragraph [ref=e201]:
                    - generic [ref=e205]: "-679,00 €"
                    - generic [ref=e206]: Perdita
                  - 'button "Come si calcola: Utile netto reale — Mese" [ref=e207] [cursor=pointer]'
                - generic [ref=e210]:
                  - generic [ref=e211]:
                    - term [ref=e212]: Neri
                    - definition [ref=e213]: 0,00 €
                  - generic [ref=e214]:
                    - term [ref=e215]: Bianchi
                    - definition [ref=e216]: 0,00 €
                  - generic [ref=e217]:
                    - term [ref=e218]: Rivalsa INPS
                    - definition [ref=e219]: 0,00 €
                  - generic [ref=e220]:
                    - term [ref=e221]: INPS
                    - definition [ref=e222]: 0,00 €
                  - generic [ref=e223]:
                    - term [ref=e224]: Imposte
                    - definition [ref=e225]: 0,00 €
                  - generic [ref=e226]:
                    - term [ref=e227]: Spese
                    - definition [ref=e228]: 679,00 €
              - generic [ref=e229]:
                - heading "Anno" [level=3] [ref=e230]
                - generic [ref=e231]:
                  - paragraph [ref=e232]:
                    - generic [ref=e236]: "-7.281,44 €"
                    - generic [ref=e237]: Perdita
                  - 'button "Come si calcola: Utile netto reale — Anno" [ref=e238] [cursor=pointer]'
                - generic [ref=e241]:
                  - generic [ref=e242]:
                    - term [ref=e243]: Neri
                    - definition [ref=e244]: 420,00 €
                  - generic [ref=e245]:
                    - term [ref=e246]: Bianchi
                    - definition [ref=e247]: 1.555,00 €
                  - generic [ref=e248]:
                    - term [ref=e249]: Rivalsa INPS
                    - definition [ref=e250]: 62,20 €
                  - generic [ref=e251]:
                    - term [ref=e252]: INPS
                    - definition [ref=e253]: 303,55 €
                  - generic [ref=e254]:
                    - term [ref=e255]: Imposte
                    - definition [ref=e256]: 43,04 €
                  - generic [ref=e257]:
                    - term [ref=e258]: Spese
                    - definition [ref=e259]: 8.847,65 €
            - paragraph [ref=e260]: Neri più bianchi al netto di rivalsa INPS, INPS, imposte e spese del periodo.
          - region "Spese personali" [ref=e262]:
            - heading "Spese personali" [level=2] [ref=e264]
            - generic [ref=e265]:
              - generic [ref=e266]:
                - heading "Mese" [level=3] [ref=e267]
                - generic [ref=e268]:
                  - generic [ref=e269]:
                    - term [ref=e270]:
                      - text: Bilancio personale
                      - generic [ref=e274]: Disavanzo
                    - definition [ref=e275]: "-694,00 €"
                  - generic [ref=e276]:
                    - term [ref=e277]: Spese personali
                    - definition [ref=e278]: 15,00 €
              - generic [ref=e279]:
                - heading "Anno" [level=3] [ref=e280]
                - generic [ref=e281]:
                  - generic [ref=e282]:
                    - term [ref=e283]:
                      - text: Bilancio personale
                      - generic [ref=e287]: Disavanzo
                    - definition [ref=e288]: "-7.576,34 €"
                  - generic [ref=e289]:
                    - term [ref=e290]: Spese personali
                    - definition [ref=e291]: 294,90 €
            - paragraph [ref=e292]: "Bilancio personale: utile netto meno spese personali del periodo."
          - region "Migliori clienti" [ref=e294]:
            - heading "Migliori clienti" [level=2] [ref=e296]
            - generic [ref=e297]:
              - generic [ref=e298]:
                - heading "Mese" [level=3] [ref=e299]
                - list [ref=e300]:
                  - listitem [ref=e301]:
                    - link "1° posto Chiara Marino 50,00 €" [ref=e302] [cursor=pointer]:
                      - /url: /clienti/c1e00000-0000-4000-8000-000000000005
                      - generic [aria-hidden] [ref=e303]: 1°
                      - generic [ref=e304]: 1° posto
                      - generic [ref=e305]: Chiara Marino
                      - generic [ref=e306]: 50,00 €
                  - listitem [ref=e307]:
                    - link "2° posto Elena De Luca 15,00 €" [ref=e308] [cursor=pointer]:
                      - /url: /clienti/c1e00000-0000-4000-8000-00000000000a
                      - generic [aria-hidden] [ref=e309]: 2°
                      - generic [ref=e310]: 2° posto
                      - generic [ref=e311]: Elena De Luca
                      - generic [ref=e312]: 15,00 €
              - generic [ref=e313]:
                - heading "Anno" [level=3] [ref=e314]
                - list [ref=e315]:
                  - listitem [ref=e316]:
                    - link "1° posto Martina Rossi 500,00 €" [ref=e317] [cursor=pointer]:
                      - /url: /clienti/c1e00000-0000-4000-8000-000000000001
                      - generic [aria-hidden] [ref=e318]: 1°
                      - generic [ref=e319]: 1° posto
                      - generic [ref=e320]: Martina Rossi
                      - generic [ref=e321]: 500,00 €
                  - listitem [ref=e322]:
                    - link "2° posto Federica Mancini 380,00 €" [ref=e323] [cursor=pointer]:
                      - /url: /clienti/c1e00000-0000-4000-8000-00000000000b
                      - generic [aria-hidden] [ref=e324]: 2°
                      - generic [ref=e325]: 2° posto
                      - generic [ref=e326]: Federica Mancini
                      - generic [ref=e327]: 380,00 €
                  - listitem [ref=e328]:
                    - link "3° posto Giulia Esposito 300,00 €" [ref=e329] [cursor=pointer]:
                      - /url: /clienti/c1e00000-0000-4000-8000-000000000003
                      - generic [aria-hidden] [ref=e330]: 3°
                      - generic [ref=e331]: 3° posto
                      - generic [ref=e332]: Giulia Esposito
                      - generic [ref=e333]: 300,00 €
            - paragraph [ref=e334]: Lezioni singole programmate o completate e pacchetti acquistati nel periodo.
        - region "Conversioni" [ref=e336]:
          - heading "Conversioni" [level=2] [ref=e338]
          - generic [ref=e339]:
            - button "Nascondi la tabella" [expanded] [ref=e340]
            - generic [ref=e345]:
              - generic [ref=e346]:
                - text: Altro importo (€)
                - textbox "Altro importo (€)" [ref=e347]
                - paragraph [ref=e348]: Scrivi un importo lordo per convertirlo.
              - table "Importo lordo e relativo netto per modalità di incasso" [ref=e350]:
                - caption [ref=e351]: Importo lordo e relativo netto per modalità di incasso
                - rowgroup [ref=e352]:
                  - row [ref=e353]:
                    - columnheader "Lordo" [ref=e354]
                    - columnheader "Contanti" [ref=e355]
                    - 'columnheader "Bianco Come si calcola: Bianco" [ref=e356]':
                      - generic [ref=e357]:
                        - text: Bianco
                        - 'button "Come si calcola: Bianco" [ref=e358] [cursor=pointer]'
                    - 'columnheader "Carta Come si calcola: Carta" [ref=e361]':
                      - generic [ref=e362]:
                        - text: Carta
                        - 'button "Come si calcola: Carta" [ref=e363] [cursor=pointer]'
                    - 'columnheader "Stripe Come si calcola: Stripe" [ref=e366]':
                      - generic [ref=e367]:
                        - text: Stripe
                        - 'button "Come si calcola: Stripe" [ref=e368] [cursor=pointer]'
                - rowgroup [ref=e371]:
                  - row [ref=e372]:
                    - rowheader "600,00 €" [ref=e373]
                    - cell "600,00 €" [ref=e374]
                    - cell [ref=e375]:
                      - 'button "442,26 € , Come si calcola: Bianco" [ref=e376] [cursor=pointer]':
                        - generic [ref=e377]: 442,26 €
                        - generic [ref=e378]: ", Come si calcola: Bianco"
                    - cell [ref=e379]:
                      - 'button "433,76 € , Come si calcola: Carta" [ref=e380] [cursor=pointer]':
                        - generic [ref=e381]: 433,76 €
                        - generic [ref=e382]: ", Come si calcola: Carta"
                    - cell [ref=e383]:
                      - 'button "433,01 € , Come si calcola: Stripe" [ref=e384] [cursor=pointer]':
                        - generic [ref=e385]: 433,01 €
                        - generic [ref=e386]: ", Come si calcola: Stripe"
                  - row [ref=e387]:
                    - rowheader "450,00 €" [ref=e388]
                    - cell "450,00 €" [ref=e389]
                    - cell [ref=e390]:
                      - 'button "331,69 € , Come si calcola: Bianco" [ref=e391] [cursor=pointer]':
                        - generic [ref=e392]: 331,69 €
                        - generic [ref=e393]: ", Come si calcola: Bianco"
                    - cell [ref=e394]:
                      - 'button "325,29 € , Come si calcola: Carta" [ref=e395] [cursor=pointer]':
                        - generic [ref=e396]: 325,29 €
                        - generic [ref=e397]: ", Come si calcola: Carta"
                    - cell [ref=e398]:
                      - 'button "324,69 € , Come si calcola: Stripe" [ref=e399] [cursor=pointer]':
                        - generic [ref=e400]: 324,69 €
                        - generic [ref=e401]: ", Come si calcola: Stripe"
                  - row [ref=e402]:
                    - rowheader "60,00 €" [ref=e403]
                    - cell "60,00 €" [ref=e404]
                    - cell [ref=e405]:
                      - 'button "44,23 € , Come si calcola: Bianco" [ref=e406] [cursor=pointer]':
                        - generic [ref=e407]: 44,23 €
                        - generic [ref=e408]: ", Come si calcola: Bianco"
                    - cell [ref=e409]:
                      - 'button "43,29 € , Come si calcola: Carta" [ref=e410] [cursor=pointer]':
                        - generic [ref=e411]: 43,29 €
                        - generic [ref=e412]: ", Come si calcola: Carta"
                    - cell [ref=e413]:
                      - 'button "43,08 € , Come si calcola: Stripe" [ref=e414] [cursor=pointer]':
                        - generic [ref=e415]: 43,08 €
                        - generic [ref=e416]: ", Come si calcola: Stripe"
                  - row [ref=e417]:
                    - rowheader "40,00 €" [ref=e418]
                    - cell "40,00 €" [ref=e419]
                    - cell [ref=e420]:
                      - 'button "29,48 € , Come si calcola: Bianco" [ref=e421] [cursor=pointer]':
                        - generic [ref=e422]: 29,48 €
                        - generic [ref=e423]: ", Come si calcola: Bianco"
                    - cell [ref=e424]:
                      - 'button "28,82 € , Come si calcola: Carta" [ref=e425] [cursor=pointer]':
                        - generic [ref=e426]: 28,82 €
                        - generic [ref=e427]: ", Come si calcola: Carta"
                    - cell [ref=e428]:
                      - 'button "28,63 € , Come si calcola: Stripe" [ref=e429] [cursor=pointer]':
                        - generic [ref=e430]: 28,63 €
                        - generic [ref=e431]: ", Come si calcola: Stripe"
                  - row [ref=e432]:
                    - rowheader "Importo personalizzato" [ref=e433]: —
                    - cell [ref=e435]: —
                    - cell [ref=e436]: —
                    - cell [ref=e437]: —
                    - cell [ref=e438]: —
          - paragraph [ref=e439]: "Netto per ogni importo lordo: in contanti, bianco (con rivalsa INPS, INPS e imposte), carta e Stripe (bianco meno commissioni)."
  - region "Notifications alt+T"
```

# Test source

```ts
  1  | import { expect, login, test } from './fixtures'
  2  | 
  3  | interface ManifestIcon {
  4  |   src: string
  5  |   sizes: string
  6  |   type: string
  7  |   purpose?: string
  8  | }
  9  | 
  10 | interface Manifest {
  11 |   id: string
  12 |   name: string
  13 |   short_name: string
  14 |   lang: string
  15 |   start_url: string
  16 |   scope: string
  17 |   display: string
  18 |   background_color: string
  19 |   theme_color: string
  20 |   icons: ManifestIcon[]
  21 |   shortcuts: { name: string; url: string }[]
  22 | }
  23 | 
  24 | test.describe('PWA', () => {
  25 |   test.beforeEach(({ page: _page }, testInfo) => {
  26 |     test.skip(testInfo.project.name !== 'desktop-light', 'PWA checks run once (desktop-light)')
  27 |   })
  28 | 
  29 |   test('manifest has the app fields and every icon is a PNG', async ({ page, request }) => {
  30 |     await page.goto('/login')
  31 |     const href = await page.locator('link[rel="manifest"]').getAttribute('href')
  32 |     expect(href).toBeTruthy()
  33 |     const response = await request.get(href ?? '/manifest.webmanifest')
  34 |     expect(response.status()).toBe(200)
  35 |     const manifest = (await response.json()) as Manifest
  36 |     expect(manifest).toMatchObject({
  37 |       id: '/',
  38 |       name: 'Gestionale Paola',
  39 |       short_name: 'Gestionale',
  40 |       lang: 'it',
  41 |       start_url: '/panoramica',
  42 |       scope: '/',
  43 |       display: 'standalone',
  44 |       background_color: '#fbf9f6',
  45 |       theme_color: '#a26a37',
  46 |     })
  47 |     expect(manifest.shortcuts.map((s) => [s.name, s.url])).toEqual([
  48 |       ['Agenda', '/agenda'],
  49 |       ['Clienti', '/clienti'],
  50 |       ['Spese', '/spese'],
  51 |       ['Servizi', '/servizi'],
  52 |     ])
  53 |     const sizes = manifest.icons.map(
  54 |       (icon) => `${icon.sizes}${icon.purpose ? ` ${icon.purpose}` : ''}`,
  55 |     )
  56 |     expect(sizes).toEqual(expect.arrayContaining(['192x192', '512x512', '512x512 maskable']))
  57 |     for (const icon of manifest.icons) {
  58 |       const image = await request.get(`/${icon.src.replace(/^\//, '')}`)
  59 |       expect(image.status(), icon.src).toBe(200)
  60 |       expect(image.headers()['content-type'], icon.src).toContain('image/png')
  61 |     }
  62 |     for (const path of ['/apple-touch-icon-180x180.png', '/favicon.ico']) {
  63 |       expect((await request.get(path)).status(), path).toBe(200)
  64 |     }
  65 |   })
  66 | 
  67 |   test('service worker activates and the shell opens offline', async ({ page, context }) => {
  68 |     await login(page)
  69 |     const scope = await page.evaluate(async () => {
  70 |       const registration = await navigator.serviceWorker.ready
  71 |       return registration.active ? registration.scope : null
  72 |     })
> 73 |     expect(scope).toBe('http://localhost:4173/')
     |                   ^ Error: expect(received).toBe(expected) // Object.is equality
  74 | 
  75 |     // The first visit is not controlled yet (no clients.claim): reload to be served by the SW.
  76 |     await page.reload()
  77 |     await expect
  78 |       .poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null))
  79 |       .toBe(true)
  80 | 
  81 |     await context.setOffline(true)
  82 |     try {
  83 |       await page.goto('/clienti')
  84 |       await expect(page.getByRole('navigation', { name: 'Navigazione principale' })).toBeVisible()
  85 |       await expect(page.getByRole('heading', { name: 'Clienti', level: 1 })).toBeVisible()
  86 |     } finally {
  87 |       await context.setOffline(false)
  88 |     }
  89 |   })
  90 | })
  91 | 
```