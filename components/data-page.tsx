"use client";

import { useEffect, useState } from "react";
import { formatUpdated } from "@/lib/format";
import { getInstallPrompt, subscribeInstall } from "./pwa";
import { useStore } from "./store";
import { Field, Modal } from "./ui";

type Report = {
  chargesAdded?: number;
  chargesDuplicate?: number;
  wallboxAdded?: number;
  wallboxDuplicate?: number;
  billsUpserted?: number;
  skippedNonElectric?: number;
  skippedInvalid?: number;
  sheets?: string[];
  errors?: string[];
};

export function DataPage() {
  const { store, storage, loading, mutate, refresh } = useStore();
  const [status, setStatus] = useState("");
  const [report, setReport] = useState<Report | null>(null);
  const [busy, setBusy] = useState(false);
  const [askSample, setAskSample] = useState(false);
  const [installable, setInstallable] = useState(false);

  useEffect(() => subscribeInstall(() => setInstallable(Boolean(getInstallPrompt()))), []);

  if (loading || !store) return <p className="muted">Carico…</p>;
  const hasData = store.charges.length + store.wallbox.length + store.bills.length > 0;

  async function onFile(file: File) {
    setBusy(true);
    setReport(null);
    setStatus("");
    try {
      const body = new FormData();
      body.append("file", file);
      const res = await fetch("/api/import", { method: "POST", body });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Importazione non riuscita.");
      setReport(data.report);
      setStatus("Importazione completata.");
      await refresh();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Importazione non riuscita.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack">
      <section className="card stack">
        <h2>Veicolo</h2>
        <VehicleForm key={store.updatedAt + store.vehicle.plate} />
      </section>
      <section className="card stack">
        <h2>Promemoria ricarica</h2>
        <ReminderForm key={`${store.updatedAt}-${store.reminder.enabled}`} />
      </section>
      <section className="card stack">
        <h2>Importa</h2>
        <p className="muted">Drivvo: file XLSX con il foglio Rifornimento, oppure il CSV dello storico. Si importano solo le righe elettriche. Wallbox e bollette si riconoscono dalle colonne.</p>
        <label className="btn btn-ghost btn-block">
          Scegli file da importare
          <input
          className="sr-only"
          type="file"
          accept=".xlsx,.xlsm,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          disabled={busy}
          aria-label="File da importare"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) {
              if (file.size > 4 * 1024 * 1024) {
                setStatus("Il file supera 4 MB.");
                return;
              }
              void onFile(file);
            }
          }}
        />
        </label>
        {busy ? <p className="muted">Importo…</p> : null}
        {status ? <p role="status">{status}</p> : null}
        {report ? (
          <ul className="muted">
            <li>Ricariche nuove: {report.chargesAdded ?? 0}, già presenti: {report.chargesDuplicate ?? 0}</li>
            <li>Non elettriche ignorate: {report.skippedNonElectric ?? 0}, righe scartate: {report.skippedInvalid ?? 0}</li>
            <li>Sessioni wallbox nuove: {report.wallboxAdded ?? 0}</li>
            <li>Bollette scritte: {report.billsUpserted ?? 0}</li>
            {report.errors?.length ? <li>{report.errors[0]}</li> : null}
          </ul>
        ) : null}
      </section>
      <section className="card stack">
        <h2>Esporta</h2>
        <p className="muted">I CSV usano le colonne che il progetto MG-Xpower riconosce ogni mese: ricariche, wallbox e bollette. I decimali sono con il punto. L'XLSX ha gli stessi tre fogli.</p>
        <a className="btn btn-primary" href="/api/export?format=xlsx">Scarica XLSX</a>
        <a className="btn btn-ghost" href="/api/export?format=csv&kind=ricariche">CSV ricariche</a>
        <a className="btn btn-ghost" href="/api/export?format=csv&kind=wallbox">CSV wallbox</a>
        <a className="btn btn-ghost" href="/api/export?format=csv&kind=bollette">CSV bollette</a>
      </section>
      <section className="card stack install">
        <h2>Installa sul telefono</h2>
        {installable ? (
          <button
            className="btn btn-primary"
            type="button"
            onClick={() => {
              const prompt = getInstallPrompt();
              void prompt?.prompt();
            }}
          >
            Installa l'app
          </button>
        ) : (
          <p className="muted">Se il browser non mostra il pulsante, aggiungila a mano.</p>
        )}
        <p><strong>iPhone</strong></p>
        <ol>
          <li>Apri il sito in Safari.</li>
          <li>Tocca Condividi.</li>
          <li>Tocca Aggiungi a Home.</li>
        </ol>
        <p><strong>Android</strong></p>
        <ol>
          <li>Apri il sito in Chrome.</li>
          <li>Apri il menu del browser.</li>
          <li>Tocca Installa app, oppure Aggiungi a schermata Home.</li>
        </ol>
      </section>
      <section className="card stack">
        <h2>API per l'assistente</h2>
        <p className="muted">Protetta da API_TOKEN. Il prezzo, se manca, è quello del veicolo (predefinito 0,20 €/kWh).</p>
        <pre className="api">{`POST /api/v1/ricariche
Authorization: Bearer API_TOKEN
Content-Type: application/json

{"data":"2026-12-04T07:30","km":25000,"kwh":18.4,"prezzo":0.20,"luogo":"casa","note":"notturna"}`}</pre>
      </section>
      <section className="card stack">
        <h2>Dati di esempio</h2>
        <p className="muted">Numeri fittizi, targa ES000MP. Servono solo per vedere grafici e schermate. Non sono lo storico reale.</p>
        <button className="btn btn-ghost" type="button" onClick={() => (hasData ? setAskSample(true) : void loadSample(true))}>
          Carica dati di esempio
        </button>
        <p className="hint">
          Archivio: {storage === "blob" ? "Vercel Blob" : storage === "local" ? "file locale di sviluppo" : "non collegato"}.
          {store.updatedAt && store.updatedAt !== new Date(0).toISOString() ? ` Aggiornato ${formatUpdated(store.updatedAt)}.` : ""}
        </p>
      </section>
      {askSample ? (
        <Modal title="Sostituire i dati?" onClose={() => setAskSample(false)}>
          <p>I dati attuali vengono sostituiti dall'esempio fittizio.</p>
          <div className="row">
            <button className="btn btn-danger" type="button" onClick={() => void loadSample(true).finally(() => setAskSample(false))}>Sostituisci</button>
            <button className="btn btn-ghost" type="button" onClick={() => setAskSample(false)}>Annulla</button>
          </div>
        </Modal>
      ) : null}
    </div>
  );

  async function loadSample(replace: boolean) {
    try {
      await mutate({ op: "load-sample", replace });
      setStatus("Esempio caricato.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Non caricato.");
    }
  }
}

function VehicleForm() {
  const { store, mutate } = useStore();
  const [name, setName] = useState(store?.vehicle.name ?? "MG4 XPOWER");
  const [plate, setPlate] = useState(store?.vehicle.plate ?? "");
  const [battery, setBattery] = useState(String(store?.vehicle.batteryKwh ?? 64));
  const [price, setPrice] = useState((store?.vehicle.defaultPricePerKwh ?? 0.2).toFixed(2).replace(".", ","));
  const [message, setMessage] = useState("");
  if (!store) return null;
  return (
    <form
      className="stack"
      onSubmit={(event) => {
        event.preventDefault();
        void mutate({
          op: "set-vehicle",
          vehicle: {
            name,
            plate,
            batteryKwh: Number(battery.replace(",", ".")),
            defaultPricePerKwh: Number(price.replace(",", ".")),
          },
        })
          .then(() => setMessage("Veicolo salvato."))
          .catch((error: Error) => setMessage(error.message));
      }}
    >
      <Field label="Nome">
        <input className="input" value={name} onChange={(event) => setName(event.target.value)} />
      </Field>
      <Field label="Targa" hint="Resta solo nell'archivio, non nel codice.">
        <input className="input" value={plate} onChange={(event) => setPlate(event.target.value)} placeholder="opzionale" autoCapitalize="characters" />
      </Field>
      <div className="grid-2">
        <Field label="Batteria kWh">
          <input className="input" inputMode="decimal" value={battery} onChange={(event) => setBattery(event.target.value)} />
        </Field>
        <Field label="Prezzo predefinito €/kWh">
          <input className="input" inputMode="decimal" value={price} onChange={(event) => setPrice(event.target.value)} />
        </Field>
      </div>
      <button className="btn btn-primary" type="submit">Salva veicolo</button>
      {message ? <p role="status">{message}</p> : null}
    </form>
  );
}

function ReminderForm() {
  const { store, mutate } = useStore();
  const [enabled, setEnabled] = useState(store?.reminder.enabled ?? false);
  const [days, setDays] = useState(store?.reminder.everyDays ? String(store.reminder.everyDays) : "4");
  const [km, setKm] = useState(store?.reminder.everyKm ? String(store.reminder.everyKm) : "300");
  const [useDays, setUseDays] = useState(store?.reminder.everyDays !== null && store?.reminder.everyDays !== undefined ? store.reminder.enabled || store.reminder.everyDays !== null : true);
  const [useKm, setUseKm] = useState(Boolean(store?.reminder.everyKm));
  const [message, setMessage] = useState("");
  if (!store) return null;
  return (
    <form
      className="stack"
      onSubmit={(event) => {
        event.preventDefault();
        void mutate({
          op: "set-reminder",
          reminder: {
            enabled,
            everyDays: enabled && useDays ? Number(days) : null,
            everyKm: enabled && useKm ? Number(km) : null,
          },
        })
          .then(() => setMessage("Promemoria salvato."))
          .catch((error: Error) => setMessage(error.message));
      }}
    >
      <label className="row">
        <input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} />
        Attiva promemoria
      </label>
      <label className="row">
        <input type="checkbox" checked={useDays} onChange={(event) => setUseDays(event.target.checked)} />
        Ogni
        <input className="input" style={{ maxWidth: 90 }} inputMode="numeric" value={days} onChange={(event) => setDays(event.target.value)} aria-label="Giorni" />
        giorni
      </label>
      <label className="row">
        <input type="checkbox" checked={useKm} onChange={(event) => setUseKm(event.target.checked)} />
        Oppure intorno a
        <input className="input" style={{ maxWidth: 110 }} inputMode="numeric" value={km} onChange={(event) => setKm(event.target.value)} aria-label="Chilometri" />
        km dopo l'ultima ricarica
      </label>
      <button className="btn btn-primary" type="submit">Salva promemoria</button>
      <button
        className="btn btn-ghost"
        type="button"
        onClick={() => {
          if (typeof Notification === "undefined") {
            setMessage("Questo browser non mostra notifiche.");
            return;
          }
          void Notification.requestPermission().then((permission) => {
            setMessage(permission === "granted" ? "Notifiche consentite." : "Notifiche non consentite.");
          });
        }}
      >
        Consenti notifiche
      </button>
      {message ? <p role="status">{message}</p> : null}
    </form>
  );
}
