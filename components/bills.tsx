"use client";

import { useState } from "react";
import { formatEuro, formatMonth, formatNum } from "@/lib/format";
import type { Bill } from "@/lib/types";
import { useStore } from "./store";
import { Field, Modal } from "./ui";

export function Bills() {
  const { store, loading, mutate } = useStore();
  const [editing, setEditing] = useState<Bill | null>(null);
  const [pending, setPending] = useState<Bill | null>(null);
  const [status, setStatus] = useState("");
  if (loading || !store) return <p className="muted">Carico le bollette…</p>;
  const bills = [...store.bills].sort((a, b) => b.month.localeCompare(a.month));
  const total = bills.reduce((sum, bill) => sum + bill.totalEur, 0);

  return (
    <div className="stack">
      <section className="kpi-grid">
        <article className="kpi"><span>Totale bollette</span><strong>{formatEuro(total)}</strong></article>
        <article className="kpi"><span>Mesi</span><strong>{bills.length}</strong><em>Octopus Go</em></article>
      </section>
      <BillForm
        key={editing?.id ?? "nuova"}
        editing={editing}
        onCancel={() => setEditing(null)}
        onSubmit={async (input) => {
          if (editing) await mutate({ op: "update-bill", id: editing.id, input });
          else await mutate({ op: "add-bill", input });
          setStatus("Bolletta salvata. Se il mese c'era già, è stato aggiornato.");
          setEditing(null);
        }}
      />
      <p className="status" role="status">{status}</p>
      <p className="hint">Il costo delle ricariche di casa nel registro è kWh × prezzo. La bolletta resta il totale della fornitura, mostrato accanto nello storico mensile.</p>
      <section className="card">
        <h2>Bollette</h2>
        {bills.length === 0 ? <p className="muted">Nessuna bolletta. Aggiungile qui o importa un CSV da Dati.</p> : null}
        {bills.map((bill) => (
          <article className="charge" key={bill.id}>
            <header>
              <strong>{formatMonth(bill.month)}</strong>
              <span>{formatEuro(bill.totalEur)}</span>
            </header>
            <p className="muted">
              {formatNum(bill.totalKwh, 1)} kWh · fissi {formatEuro(bill.fixedEur)}
              {bill.provisional ? " · provvisoria" : ""}
              {bill.totalKwh > 0 ? ` · ${formatEuro(bill.totalEur / bill.totalKwh, 3)}/kWh` : ""}
            </p>
            {bill.notes ? <p>{bill.notes}</p> : null}
            <div className="row">
              <button className="btn btn-ghost btn-small" type="button" onClick={() => setEditing(bill)}>Modifica</button>
              <button className="btn btn-danger btn-small" type="button" onClick={() => setPending(bill)}>Elimina</button>
            </div>
          </article>
        ))}
      </section>
      {pending ? (
        <Modal title="Eliminare la bolletta?" onClose={() => setPending(null)}>
          <p>{formatMonth(pending.month)}</p>
          <div className="row">
            <button className="btn btn-danger" type="button" onClick={() => {
              void mutate({ op: "delete-bill", id: pending.id }).finally(() => setPending(null));
            }}>Elimina</button>
            <button className="btn btn-ghost" type="button" onClick={() => setPending(null)}>Annulla</button>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}

function BillForm({
  editing,
  onSubmit,
  onCancel,
}: {
  editing: Bill | null;
  onSubmit: (input: Bill) => Promise<void>;
  onCancel: () => void;
}) {
  const [month, setMonth] = useState(editing?.month ?? "");
  const [kwh, setKwh] = useState(editing ? String(editing.totalKwh) : "");
  const [eur, setEur] = useState(editing ? String(editing.totalEur) : "");
  const [fixed, setFixed] = useState(editing ? String(editing.fixedEur) : "0");
  const [provisional, setProvisional] = useState(editing?.provisional ?? false);
  const [notes, setNotes] = useState(editing?.notes ?? "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="card stack"
      onSubmit={(event) => {
        event.preventDefault();
        setBusy(true);
        void onSubmit({
          id: editing?.id ?? "",
          month,
          totalKwh: Number(kwh.replace(",", ".")),
          totalEur: Number(eur.replace(",", ".")),
          fixedEur: Number((fixed || "0").replace(",", ".")),
          provisional,
          notes,
        })
          .catch((err: Error) => setError(err.message))
          .finally(() => setBusy(false));
      }}
    >
      <h2>{editing ? "Modifica bolletta" : "Nuova bolletta"}</h2>
      <Field label="Mese">
        <input className="input" type="month" required value={month} onChange={(event) => setMonth(event.target.value)} />
      </Field>
      <div className="grid-2">
        <Field label="Consumo kWh">
          <input className="input" inputMode="decimal" required value={kwh} onChange={(event) => setKwh(event.target.value)} />
        </Field>
        <Field label="Totale €">
          <input className="input" inputMode="decimal" required value={eur} onChange={(event) => setEur(event.target.value)} />
        </Field>
      </div>
      <Field label="Costi fissi €">
        <input className="input" inputMode="decimal" value={fixed} onChange={(event) => setFixed(event.target.value)} />
      </Field>
      <label className="row">
        <input type="checkbox" checked={provisional} onChange={(event) => setProvisional(event.target.checked)} />
        Importo provvisorio
      </label>
      <Field label="Note">
        <input className="input" value={notes} onChange={(event) => setNotes(event.target.value)} />
      </Field>
      {error ? <p className="bad">{error}</p> : null}
      <button className="btn btn-primary btn-block" disabled={busy} type="submit">{busy ? "Salvo…" : "Salva bolletta"}</button>
      {editing ? <button className="btn btn-ghost btn-block" type="button" onClick={onCancel}>Annulla</button> : null}
    </form>
  );
}
