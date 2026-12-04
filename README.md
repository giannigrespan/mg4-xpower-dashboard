# MG4 XPOWER

App web installabile (PWA) per la MG4 XPOWER: registro delle ricariche, sessioni della wallbox Silla, bollette Octopus Go e la dashboard energia (km, kWh, km/kWh, €/km, kWh gratuiti, grafici, temperatura).

L'interfaccia è in italiano. Numeri, date e importi usano il formato it-IT. I dati non stanno nel codice: vivono in un archivio JSON su Vercel Blob e sono gli stessi da telefono e da computer.

La vecchia dashboard HTML è sostituita da questa app. Lo storico git conserva la pagina precedente. I numeri reali (ricariche, bollette, targa) non vanno committati.

## Cosa fa

- Aggiunta rapida di una ricarica: data e ora, km odometro, kWh, prezzo €/kWh (predefinito 0,20, modificabile), costo calcolato, luogo casa o pubblica, note.
- Modifica, eliminazione e cronologia.
- Statistiche del periodo e totali: spesa, kWh, km percorsi, km/kWh, €/km. I km di una ricarica sono la differenza dall'odometro precedente.
- Grafici mensili, compresi kWh/100 km, €/km ed efficienza contro la temperatura media che inserisci tu.
- Promemoria opzionale (ogni N giorni e/o intorno a un odometro) e notifica del browser se la concedi.
- Sessioni wallbox, con il rapporto tra kWh registrati a casa e kWh erogati.
- Bollette mensili, anche provvisorie.
- Importazione dello storico Drivvo da XLSX (foglio **Rifornimento**) o CSV. Le righe non elettriche si saltano.
- Esportazione XLSX e CSV con le colonne che il progetto [MG-Xpower](https://github.com/giannigrespan/MG-Xpower) riconosce già (`identifyAndParseCsv` in `src/driveSync.ts`).

Un file di prova, tutto fittizio, è in `examples/drivvo-esempio-fittizio.csv`.

## Sviluppo in locale

```bash
cp .env.example .env.local
npm install
npm test
npm run dev
```

Senza Blob, i dati finiscono in `.data/store.json` (non versionato). Su Vercel quel disco non esiste: serve lo store Blob, altrimenti l'app rifiuta di salvare.

## Variabili d'ambiente

| Nome | A cosa serve |
| --- | --- |
| `APP_PIN` | PIN o password dell'unico utente. Almeno 4 caratteri, meglio 6 o più. |
| `API_TOKEN` | Token dell'assistente automatico. Almeno 16 caratteri, diverso dal PIN. |
| `SESSION_SECRET` | Firma del cookie di sessione. Se manca, si usa `APP_PIN`. |
| `BLOB_STORE_ID` o `BLOB_READ_WRITE_TOKEN` | Le crea Vercel quando colleghi lo store Blob. |
| `BLOB_ACCESS` | `private` (predefinito). Metti `public` solo se lo store è stato creato pubblico. |

Su Vercel: **Project Settings → Environment Variables**, per Production e Preview. Poi **Redeploy**.

## Collegare Vercel Blob

È l'unico passo manuale sullo storage. Il piano Hobby include una quota Blob, sufficiente per questo archivio.

1. Apri il progetto Vercel `mg4-xpower-dashboard`.
2. Vai su **Storage → Create → Blob**.
3. Accesso: **Private**.
4. Collega lo store a questo progetto, ambienti Production e Preview.
5. Controlla che compaia `BLOB_STORE_ID` (OIDC) oppure `BLOB_READ_WRITE_TOKEN`.
6. Imposta `APP_PIN`, `API_TOKEN` e `SESSION_SECRET`.
7. Rideploy dell'ultimo deploy.

Finché lo store non c'è, l'app mostra «Archivio non collegato» e non finge di aver salvato.

Il deploy di produzione attuale resta la dashboard HTML finché questa pull request non viene unita. `vercel.json` chiede il framework Next.js per i deploy di questo branch. Se dopo il merge la produzione non parte e il progetto è ancora impostato come sito statico, in **Settings → Build and Deployment** metti Framework Preset su **Next.js**. Non farlo prima del merge: un redeploy di `main` ancora HTML fallirebbe.

## Installare la PWA

Dopo il deploy, apri l'indirizzo del progetto (oggi `https://mg4-xpower-dashboard.vercel.app`, lo stesso dopo il merge).

- **iPhone:** Safari → Condividi → Aggiungi a Home.
- **Android:** Chrome → menu → Installa app, oppure Aggiungi a schermata Home.

Nella pagina Dati, se il browser lo consente, c'è anche il pulsante Installa l'app. Senza rete si rivede l'ultima schermata; le modifiche richiedono la connessione.

## Importare lo storico Drivvo

1. Da Drivvo web esporta lo storico in Excel (XLSX).
2. Nell'app, pagina **Dati**, scegli il file.
3. Si legge il foglio **Rifornimento**. Contano data, contachilometri, volume (kWh), prezzo, costo, distributore e note. «Casa» (o wallbox/silla) diventa ricarica di casa, gli altri luoghi sono pubblici. Prezzo 0 = ricarica gratuita.
4. Le righe già importate (stesso minuto, odometro e kWh) non si duplicano.
5. Bollette, temperature e sessioni wallbox non sono in quel foglio: si inseriscono a mano o con i loro CSV.

## Esportare per MG-Xpower

Dalla pagina Dati scarichi tre CSV, oppure un XLSX con i fogli Ricariche, Wallbox e Bollette. Vanno bene per la cartella Drive che MG-Xpower legge ogni mese.

- Ricariche: colonna `Km percorsi drivvo` (così il file viene riconosciuto), più odometro, kWh, prezzo, luogo e note. La prima ricarica ha 0 km percorsi, perché non c'è un odometro precedente: l'import di MG-Xpower salta le righe con km a zero.
- Wallbox: data ora, kWh erogati, potenza media, durata.
- Bollette: mese `AAAA-MM`, consumo, costo totale, costi fissi.

## API per la ricarica del mattino

```bash
curl -X POST https://mg4-xpower-dashboard.vercel.app/api/v1/ricariche \
  -H "Authorization: Bearer $API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"data":"2026-12-04T07:30","km":25000,"kwh":18.4,"prezzo":0.20,"luogo":"casa","note":"notturna"}'
```

Se `prezzo` manca, si usa il prezzo predefinito del veicolo (0,20 all'inizio). `luogo` è `casa` o `pubblica`. La stessa ricarica inviata due volte (stesso minuto, km e kWh) non viene duplicata: la risposta ha `"duplicata": true`.

Elenco delle ultime:

```bash
curl https://mg4-xpower-dashboard.vercel.app/api/v1/ricariche \
  -H "Authorization: Bearer $API_TOKEN"
```

## Script

- `npm run dev` — sviluppo
- `npm test` — parser Drivvo, statistiche, export compatibile, sessione
- `npm run build` — build di produzione
