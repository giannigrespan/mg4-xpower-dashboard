"use client";

import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import { formatEuro, formatKm, formatNum, formatWhen, romeNow } from "@/lib/format";
import { monthlyRows, periodStats, withDistances } from "@/lib/stats";
import type { Charge } from "@/lib/types";
import { ReminderBanner } from "./reminder";
import { useStore } from "./store";
import { Field, Modal } from "./ui";

const ChargeCharts = dynamic(() => import("./charts").then((mod) => mod.ChargeCharts), { ssr: false });

export function Charges() {
  const { store, loading, mutate } = useStore();
  const [editing, setEditing] = useState<Charge | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Charge | null>(null);
  const [month, setMonth] = useState("tutti");
  const [where, setWhere] = useState("tutte");
  const [limit, setLimit] = useState(30);
  const [status, setStatus] = useState("");

  const enriched = useMemo(() => (store ? withDistances(store.charges).slice().reverse() : []), [store]);
  const months = useMemo(() => [...new Set(enriched.map((c) => c.at.slice(0, 7)))], [enriched]);
  const filtered = enriched.filter((charge) => {
    if (month !== "tutti" && !charge.at.startsWith(month)) return false;
    if (where === "casa" || where === "pubblica") return charge.location === where;
    return true;
  });
  const stats = periodStats(filtered.slice().reverse());
  const rows = store ? monthlyRows(store) : [];

  if (loading || !store) return <p className="muted">Carico le ricariche…</p>;

  async function save(input: Record<string, unknown>) {
    const result = editing
      ? await mutate({ op: "update-charge", id: editing.id, input })
      : await mutate({ op: "add-charge", input });
    if (result.info?.duplicate) setStatus("Questa ricarica era già registrata.");
    else setStatus(editing ? "Ricarica aggiornata." : "Ricarica salvata.");
    setEditing(null);
  }

  return (
    <div className="stack">
      <ReminderBanner store={store} />
      <ChargeForm
        key={editing?.id ?? "nuova"}
        storePrice={store.vehicle.defaultPricePerKwh}
        editing={editing}
        onCancel={() => setEditing(null)}
        onSubmit={save}
      />
      <p className="status" role="status">{status}</p>
      <section className="kpi-grid" aria-label="Statistiche del filtro">
        <Kpi label="Spesa" value={formatEuro(stats.cost)} />
        <Kpi label="kWh" value={formatNum(stats.kwh, 1)} />
        <Kpi label="Km" value={formatKm(stats.km)} />
        <Kpi label="km/kWh" value={stats.kmPerKwh === null ? "—" : formatNum(stats.kmPerKwh, 2)} />
        <Kpi label="€/km" value={stats.euroPerKm === null ? "—" : formatEuro(stats.euroPerKm, 3)} />
        <Kpi label="Ricariche" value={String(stats.count)} />
      </section>
      <section className="card">
        <div className="spread">
          <h2>Cronologia</h2>
          <span className="muted">{filtered.length}</span>
        </div>
        <div className="grid-2">
          <select className="select" aria-label="Mese" value={month} onChange={(event) => { setMonth(event.target.value); setLimit(30); }}>
            <option value="tutti">Tutti i mesi</option>
            {months.map((item) => (
              <option key={item} value={item}>{item}</option>
            ))}
          </select>
          <select className="select" aria-label="Luogo" value={where} onChange={(event) => setWhere(event.target.value)}>
            <option value="tutte">Tutte</option>
            <option value="casa">Casa</option>
            <option value="pubblica">Pubblica</option>
          </select>
        </div>
        {filtered.length === 0 ? <p className="muted">Nessuna ricarica in questo filtro.</p> : null}
        {filtered.slice(0, limit).map((charge) => (
          <article className="charge" key={charge.id}>
            <header>
              <strong>{formatWhen(charge.at)}</strong>
              <span>{formatEuro(charge.totalEur)}</span>
            </header>
            <div className="row">
              <span className={charge.location === "pubblica" ? "pill public" : "pill"}>{charge.location === "casa" ? "Casa" : "Pubblica"}</span>
              {charge.pricePerKwh === 0 ? <span className="pill free">Gratuita</span> : null}
              {charge.place ? <span className="muted">{charge.place}</span> : null}
            </div>
            <p className="muted">
              {formatNum(charge.kwh, 1)} kWh · {formatEuro(charge.pricePerKwh, 2)}/kWh · odometro {formatKm(charge.odometerKm)} km
              {charge.km ? ` · ${formatKm(charge.km)} km percorsi` : ""}
              {charge.chargeType ? ` · ${charge.chargeType}` : ""}
              {store.dailyTemps.find((item) => item.date === charge.at.slice(0, 10)) ? ` · ${formatNum(store.dailyTemps.find((item) => item.date === charge.at.slice(0, 10))!.c, 1)} °C` : ""}
            </p>
            {charge.batteryStart != null || charge.batteryEnd != null || charge.durationMin != null || charge.driver || charge.paymentMethod ? (
              <p className="muted">
                {charge.batteryStart != null || charge.batteryEnd != null ? `batteria ${charge.batteryStart ?? "—"}–${charge.batteryEnd ?? "—"}%` : ""}
                {charge.durationMin != null ? ` · ${charge.durationMin} min` : ""}
                {charge.driver ? ` · ${charge.driver}` : ""}
                {charge.paymentMethod ? ` · ${charge.paymentMethod}` : ""}
              </p>
            ) : null}
            {charge.notes ? <p>{charge.notes}</p> : null}
            <div className="row">
              <button className="btn btn-ghost btn-small" type="button" onClick={() => setEditing(charge)}>Modifica</button>
              <button className="btn btn-danger btn-small" type="button" onClick={() => setPendingDelete(charge)}>Elimina</button>
            </div>
          </article>
        ))}
        {filtered.length > limit ? (
          <button className="btn btn-ghost btn-block" type="button" onClick={() => setLimit((n) => n + 30)}>
            Mostra altre
          </button>
        ) : null}
      </section>
      <ChargeCharts rows={rows} />
      {pendingDelete ? (
        <Modal title="Eliminare la ricarica?" onClose={() => setPendingDelete(null)}>
          <p>Togli {formatWhen(pendingDelete.at)}, {formatNum(pendingDelete.kwh, 1)} kWh. L'operazione non si annulla.</p>
          <div className="row">
            <button
              className="btn btn-danger"
              type="button"
              onClick={() => {
                void mutate({ op: "delete-charge", id: pendingDelete.id })
                  .then(() => setStatus("Ricarica eliminata."))
                  .catch((err: Error) => setStatus(err.message))
                  .finally(() => setPendingDelete(null));
              }}
            >
              Elimina
            </button>
            <button className="btn btn-ghost" type="button" onClick={() => setPendingDelete(null)}>Annulla</button>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}

function Kpi({ label, value }: { label: string; value: string }) {
  return (
    <article className="kpi">
      <span>{label}</span>
      <strong>{value}</strong>
    </article>
  );
}

function ChargeForm({
  storePrice,
  editing,
  onSubmit,
  onCancel,
}: {
  storePrice: number;
  editing: Charge | null;
  onSubmit: (input: Record<string, unknown>) => Promise<void>;
  onCancel: () => void;
}) {
  const [at, setAt] = useState(editing?.at.slice(0, 16) ?? romeNow());
  const [km, setKm] = useState(editing ? String(editing.odometerKm).replace(".", ",") : "");
  const [kwh, setKwh] = useState(editing ? String(editing.kwh).replace(".", ",") : "");
  const [price, setPrice] = useState((editing ? editing.pricePerKwh : storePrice).toFixed(2).replace(".", ","));
  const [location, setLocation] = useState<"casa" | "pubblica">(editing?.location ?? "casa");
  const [place, setPlace] = useState(editing?.place ?? "");
  const [notes, setNotes] = useState(editing?.notes ?? "");
  const [chargeType, setChargeType] = useState(editing?.chargeType ?? "");
  const [batteryStart, setBatteryStart] = useState(editing?.batteryStart != null ? String(editing.batteryStart) : "");
  const [batteryEnd, setBatteryEnd] = useState(editing?.batteryEnd != null ? String(editing.batteryEnd) : "");
  const [duration, setDuration] = useState(editing?.durationMin != null ? String(editing.durationMin) : "");
  const [driver, setDriver] = useState(editing?.driver ?? "");
  const [payment, setPayment] = useState(editing?.paymentMethod ?? "");
  const [reason, setReason] = useState(editing?.reason ?? "");
  const [showNotes, setShowNotes] = useState(Boolean(editing?.notes || editing?.place || editing?.driver || editing?.chargeType));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const kwhN = kwh.trim() === "" ? Number.NaN : Number(kwh.replace(",", "."));
  const priceN = price.trim() === "" ? Number.NaN : Number(price.replace(",", "."));
  const total = Number.isFinite(kwhN) && Number.isFinite(priceN) ? kwhN * priceN : null;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await onSubmit({
        data: at,
        km: km.replace(",", "."),
        kwh: kwh.replace(",", "."),
        prezzo: price.replace(",", "."),
        luogo: location,
        posto: place,
        note: notes,
        tipoRicarica: chargeType,
        batteriaIniziale: batteryStart,
        batteriaFinale: batteryEnd,
        durataMinuti: duration,
        conducente: driver,
        pagamento: payment,
        motivo: reason,
      });
      if (!editing) {
        setKm("");
        setKwh("");
        setNotes("");
        setPlace("");
        setAt(romeNow());
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Non salvata.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="card stack" onSubmit={(event) => void submit(event)}>
      <h2>{editing ? "Modifica ricarica" : "Nuova ricarica"}</h2>
      <Field label="Data e ora">
        <input className="input" type="datetime-local" required value={at} onChange={(event) => setAt(event.target.value)} />
      </Field>
      <div className="grid-2">
        <Field label="Km odometro">
          <input className="input" inputMode="decimal" required value={km} onChange={(event) => setKm(event.target.value)} placeholder="70120" />
        </Field>
        <Field label="kWh">
          <input className="input" inputMode="decimal" required value={kwh} onChange={(event) => setKwh(event.target.value)} placeholder="18,4" />
        </Field>
      </div>
      <Field label="Prezzo €/kWh" hint={total === null ? "Predefinito 0,20. Zero significa ricarica gratuita." : `Totale ${formatEuro(total)}`}>
        <input className="input" inputMode="decimal" required value={price} onChange={(event) => setPrice(event.target.value)} />
      </Field>
      <div className="seg" role="group" aria-label="Luogo">
        <button type="button" className={location === "casa" ? "on" : ""} onClick={() => setLocation("casa")}>Casa</button>
        <button type="button" className={location === "pubblica" ? "on" : ""} onClick={() => setLocation("pubblica")}>Pubblica</button>
      </div>
      {showNotes ? (
        <>
          <Field label="Luogo o colonnina">
            <input className="input" value={place} onChange={(event) => setPlace(event.target.value)} placeholder={location === "casa" ? "Casa" : "Nome colonnina"} />
          </Field>
          <Field label="Note">
            <textarea className="textarea" value={notes} onChange={(event) => setNotes(event.target.value)} />
          </Field>
          <Field label="Tipo AC/DC">
            <select className="select" value={chargeType} onChange={(event) => setChargeType(event.target.value)}>
              <option value="">Non indicato</option>
              <option value="AC">AC</option>
              <option value="DC">DC</option>
            </select>
          </Field>
          <div className="grid-2">
            <Field label="Batteria iniziale %">
              <input className="input" inputMode="decimal" value={batteryStart} onChange={(event) => setBatteryStart(event.target.value)} />
            </Field>
            <Field label="Batteria finale %">
              <input className="input" inputMode="decimal" value={batteryEnd} onChange={(event) => setBatteryEnd(event.target.value)} />
            </Field>
          </div>
          <Field label="Durata minuti">
            <input className="input" inputMode="numeric" value={duration} onChange={(event) => setDuration(event.target.value)} />
          </Field>
          <div className="grid-2">
            <Field label="Conducente">
              <input className="input" value={driver} onChange={(event) => setDriver(event.target.value)} />
            </Field>
            <Field label="Pagamento">
              <input className="input" value={payment} onChange={(event) => setPayment(event.target.value)} />
            </Field>
          </div>
          <Field label="Motivo">
            <input className="input" value={reason} onChange={(event) => setReason(event.target.value)} />
          </Field>
        </>
      ) : (
        <button className="btn btn-ghost" type="button" onClick={() => setShowNotes(true)}>Aggiungi luogo e note</button>
      )}
      {error ? <p className="bad">{error}</p> : null}
      <button className="btn btn-primary btn-block" type="submit" disabled={busy}>
        {busy ? "Salvo…" : editing ? "Aggiorna ricarica" : "Salva ricarica"}
      </button>
      {editing ? (
        <button className="btn btn-ghost btn-block" type="button" onClick={onCancel}>Annulla modifica</button>
      ) : null}
    </form>
  );
}
