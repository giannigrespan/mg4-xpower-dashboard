# MG4 XPOWER

App web installabile (PWA) per la MG4 XPOWER: registro delle ricariche, viaggi ABRP, sessioni della wallbox Silla, bollette Octopus Go e la dashboard energia (km, kWh, km/kWh, €/km, kWh gratuiti, grafici, temperatura).

L'interfaccia è in italiano. Numeri, date e importi usano il formato it-IT. I dati non stanno nel codice: vivono in un archivio JSON su Vercel Blob e sono gli stessi da telefono e da computer.

La vecchia dashboard HTML è sostituita da questa app. Lo storico git conserva la pagina precedente. I numeri reali (ricariche, bollette, targa) non vanno committati.

## Cosa fa

- Aggiunta rapida di una ricarica: data e ora, km odometro, kWh, prezzo €/kWh (predefinito 0,20, modificabile), costo calcolato, luogo casa o pubblica, note.
- Modifica, eliminazione e cronologia.
- Statistiche del periodo e totali: spesa, kWh, km percorsi, km/kWh, €/km. I km di una ricarica sono la differenza dall'odometro precedente.
- Grafici mensili, compresi kWh/100 km, €/km ed efficienza contro la temperatura media giornaliera di Treviso.
- Promemoria opzionale della prossima ricarica (ogni N giorni e/o intorno a un odometro) e notifica del browser se la concedi.
- Spese, manutenzioni e promemoria di Drivvo, con totali per categoria e per mese, più l'anagrafica del veicolo.
- Sessioni wallbox, con il rapporto tra kWh registrati a casa e kWh erogati.
- Bollette mensili, anche provvisorie.
- Importazione dello storico Drivvo da XLSX (foglio **Rifornimento** o **Rifornimenti**) o CSV. Le righe non elettriche si saltano. Dallo stesso file entrano anche Spese, Manutenzioni, Promemoria e Veicoli.
- Viaggi da A Better Routeplanner (export «Drive & charge history», foglio o CSV con Attività e Orario di inizio). Il consumo stimato è il calo di SoC per la capacità utile del veicolo (predefinita 61,7 kWh, modificabile in Dati). I tragitti inaffidabili restano in elenco ma non entrano nelle medie.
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

## Temperature di Treviso

Per ogni giorno da quello della prima ricarica a oggi l'app chiede la **temperatura media giornaliera** a [Open-Meteo Archive](https://open-meteo.com/), che redistribuisce la rianalisi **ERA5** di ECMWF, sul punto 45,667 N, 12,243 E (Treviso). Non serve una chiave. I valori restano nell'archivio (`dailyTemps`): le aperture successive non richiamano la fonte, tranne un aggiornamento degli ultimi due giorni.

ARPAV non è stata usata perché il sito dell'agenzia pubblica i bollettini come pagine HTML e non offre un archivio JSON delle medie giornaliere richiamabile da una funzione su Vercel.

Se un giorno manca nell'archivio ERA5, si completa con Open-Meteo Forecast (ultimi 92 giorni). Nel grafico efficienza/temperatura la media del mese è la media di quei giorni. Il campo °C dello storico mensile resta una correzione: se lo compili, vince sul dato meteo; se lo svuoti, torna Treviso.

Il server deve poter chiamare `archive-api.open-meteo.com` e `api.open-meteo.com`. Sul piano Vercel normale non c'è niente da configurare.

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

Il manifest e il service worker restano attivi. Senza rete si rivede l'ultima schermata; le modifiche richiedono la connessione.

## Importare lo storico Drivvo

1. Da Drivvo web esporta lo storico in Excel (XLSX).
2. Nell'app, pagina **Dati**, scegli il file. Non va committato: resta solo nell'archivio.
3. Il foglio ricariche può chiamarsi **Rifornimento** o **Rifornimenti**. Si leggono data e ora (anche in colonne separate), contachilometri, volume (kWh), prezzo (anche se l'intestazione dice «Prezzo / gal»), costo, distributore, tipo AC/DC, batteria iniziale e finale, durata, conducente, pagamento, motivo e note. «Casa» (o wallbox/silla) diventa ricarica di casa. Prezzo 0 = ricarica gratuita.
4. Una ricarica già presente (stesso minuto, odometro e kWh) non si duplica. I campi ancora vuoti, per esempio tipo e batteria, si compilano. kWh, prezzo e odometro già salvati non cambiano.
5. I fogli **Spese**, **Manutenzioni**, **Promemoria** e **Veicoli** dello stesso file si importano insieme. La riga TOTAL delle manutenzioni si ignora.
6. Un export ABRP si riconosce dal nome del foglio o dalle colonne Attività, Orario di inizio e SoC. Si importano solo le righe Guida. Le righe Ricarica e i totali finali si saltano. Stesso minuto di partenza e stessa distanza non creano un secondo viaggio. Il luogo «lat, lon» più il nome della via diventa etichetta e coordinate.

## Viaggi ABRP

La pagina **Viaggi** elenca i tragitti per mese e mostra km, numero, velocità media, kWh/100 km dei soli tragitti affidabili, il consumo per fascia di lunghezza (&lt;10, 10–30, 30–60, &gt;60 km) e il consumo per fascia di 5 °C della temperatura media giornaliera di Treviso. In Home, per ogni mese con viaggi, lo stesso kWh/100 km sta accanto a quello calcolato dalle ricariche.

Un tragitto è inaffidabile, e quindi escluso dalle medie di consumo, se manca il SoC (nell'export ABRP è 0 e 0), se il SoC non cala su almeno 5 km, se è sotto 3 km, o se il risultato esce da 8–40 kWh/100 km.

La capacità utile si cambia nel veicolo, in Dati. Le stime già salvate si ricalcolano.
6. Le bollette Octopus e le sessioni wallbox non sono in Drivvo. La vecchia dashboard HTML aveva solo i totali mensili (importo bolletta e numero di sessioni), non le singole sessioni: si caricano con `POST /api/v1/importa` nel campo `storicoDashboard`, senza mettere quei numeri nel repository.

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

Caricamento in blocco, senza cancellare ciò che c'è già. Le ricariche già presenti si arricchiscono. Spese, manutenzioni e promemoria uguali (stesso minuto o stessa data, categoria e importo, oppure stessa data, tipo e odometro) non si ripetono. Una bolletta di un mese che esiste già non viene sovrascritta.

```bash
curl -X POST https://mg4-xpower-dashboard.vercel.app/api/v1/importa \
  -H "Authorization: Bearer $API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"spese":[{"data":"2026-10-11T09:00","km":25000,"totale":120,"categoria":"Assicurazione","luogo":"Agenzia","conducente":"","pagamento":"Carta","motivo":"","note":"","veicolo":"MG4 XPOWER"}],"manutenzioni":[{"data":"2026-11-06T11:00","totale":80,"categoria":"Controllo","luogo":"Officina","km":26000}],"promemoria":[{"tipo":"Revisione","data":"2027-06-01","km":35000,"veicolo":"MG4 XPOWER"}],"veicolo":{"nome":"MG4 XPOWER","targa":"","marca":"MG","modello":"MG4 XPOWER","anno":2024,"batteriaKwh":64,"attivo":true,"telaio":"","note":""},"ricariche":[{"data":"2026-12-04T07:30","km":25000,"kwh":18.4,"prezzo":0.2,"luogo":"casa","posto":"Casa","tipoRicarica":"AC","batteriaIniziale":20,"batteriaFinale":80,"durataMinuti":180,"conducente":"","pagamento":"","motivo":"","note":"","pieno":false,"consumo":0}],"storicoDashboard":{"mesi":[{"mese":"Mar 2026","km":1000,"kwh":180,"kwh100":18,"costo":20,"euroKm":0.02,"kwhGratuiti":0,"sessioni":4,"fonte":"Esempio","bolletta":40,"temp":10,"provvisoria":false}]}}'
```

Campi di `spese` e `manutenzioni`: `data` (obbligatoria, anche `AAAA-MM-GGTHH:mm` o `GG/MM/AAAA` più `ora`), `totale` (obbligatorio), `km`, `categoria`, `luogo`, `conducente`, `pagamento`, `motivo`, `note`, `veicolo`.

Campi di `promemoria`: almeno `data` o `km`, più `tipo` e `veicolo`.

Campi aggiunti di `ricariche`, tutti facoltativi e compatibili con il POST singolo: `tipoRicarica` (`AC` o `DC`), `batteriaIniziale`, `batteriaFinale`, `durataMinuti`, `conducente`, `pagamento`, `motivo`, `posto`, `pieno`, `consumo`, `distanza`.

`storicoDashboard.mesi` accetta `mese` come `AAAA-MM` o `Mar 2026`. `bolletta` null non crea una bolletta. Se il mese non ha già una bolletta, l'importo viene aggiunto in Bollette con kWh a zero, perché la pagina vecchia non li riportava.

Elenco delle ultime 20 ricariche, al massimo 50 con `?limit=`:

```bash
curl https://mg4-xpower-dashboard.vercel.app/api/v1/ricariche \
  -H "Authorization: Bearer $API_TOKEN"
```

Copia completa per verificare, senza limite e senza PIN. Solo `Authorization: Bearer API_TOKEN`.

```bash
curl https://mg4-xpower-dashboard.vercel.app/api/v1/export \
  -H "Authorization: Bearer $API_TOKEN"
```

La risposta è un JSON con `ricariche` (tutte, con id e tutti i campi), `bollette`, `spese`, `manutenzioni`, `promemoria`, `viaggi` e `storico` (i mesi della dashboard precedente). Non include wallbox né il veicolo.

`viaggi` ha, per ogni tragitto: `id`, `inizio`, `fine`, `durataMinuti`, `km`, `partenza`, `arrivo`, `latPartenza`, `lonPartenza`, `latArrivo`, `lonArrivo`, `socPartenza`, `socArrivo` (frazione 0–1, oppure null), `kwh`, `inaffidabile`, `motivo`, `veicolo`, `fonte` (`abrp`).

Cancellare un intervallo di date, sempre con lo stesso token. Il campo è opzionale su `POST /api/v1/importa` e non tocca le altre chiavi se è assente. Prima si cancella, poi si importano gli altri campi dello stesso corpo: un record importato nella stessa richiesta resta anche se la data cade nell'intervallo.

```bash
curl -X POST https://mg4-xpower-dashboard.vercel.app/api/v1/importa \
  -H "Authorization: Bearer $API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"elimina":{"da":"2025-07-01","a":"2025-08-31","solo_anteprima":true}}'
```

- `da` e `a` sono date `AAAA-MM-GG`, estremi inclusi, `da` non successiva ad `a`.
- `tipi`, se omesso, vale tutti: `ricariche`, `bollette`, `spese`, `manutenzioni`, `promemoria`, `viaggi`. Un elenco restringe la cancellazione. Wallbox, veicolo, temperature e storico mensile non si cancellano.
- Ricariche, spese, manutenzioni e viaggi si confrontano sulla data (i primi 10 caratteri; per un viaggio è l'inizio). I promemoria senza data restano. Una bolletta si cancella se il suo mese `AAAA-MM` ha almeno un giorno dentro l'intervallo.
- `solo_anteprima` può stare dentro `elimina` oppure alla radice del JSON. Vale solo con `elimina`. Deve essere booleano. Con `true` non si cancella nulla e la risposta aggiunge `record`, l'elenco che verrebbe eliminato, con la stessa forma di `GET /api/v1/export`. Se il corpo non contiene altri dati da importare, l'archivio non viene riscritto.
- La risposta, quando `elimina` è presente, ha `anteprima`, `eliminati` (conteggi per tipo, anche gli zeri) e `idEliminati` (gli id, negli stessi sei tipi). Senza anteprima gli id sono quelli già tolti.

Caricare i viaggi, senza cancellare quelli già presenti. Stesso `inizio` al minuto e stesso `km` (entro 0,05) non si duplica: si compilano solo etichette, coordinate o SoC ancora vuoti. `socPartenza` e `socArrivo` sono frazioni da 0 a 1; un valore sopra 1 e fino a 100 si legge come percentuale. 0 e 0 insieme significano SoC assente. `kwh` non va inviato: lo calcola la capacità utile del veicolo.

```bash
curl -X POST https://mg4-xpower-dashboard.vercel.app/api/v1/importa \
  -H "Authorization: Bearer $API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"viaggi":[{"inizio":"2025-11-02T08:15","fine":"2025-11-02T09:02","durataMinuti":47,"km":38,"partenza":"Via Esempio","arrivo":"Via Destinazione","latPartenza":45.67,"lonPartenza":12.24,"latArrivo":45.55,"lonArrivo":12.16,"socPartenza":0.78,"socArrivo":0.65,"veicolo":"MG MG4 XPOWER"}]}'
```

Per togliere solo i viaggi di un intervallo: `{"elimina":{"da":"2025-11-01","a":"2025-11-30","tipi":["viaggi"]}}`. Con `solo_anteprima: true` la risposta elenca in `record.viaggi` i tragitti che verrebbero cancellati.

Per togliere luglio e agosto 2025 dopo aver controllato l'anteprima, ripeti la stessa chiamata senza `solo_anteprima`.

## Script

- `npm run dev` — sviluppo
- `npm test` — parser Drivvo, statistiche, export compatibile, sessione
- `npm run build` — build di produzione
