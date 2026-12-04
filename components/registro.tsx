"use client";

import { useMemo, useState } from "react";
import { formatEuro, formatKm, formatMonth, formatWhen, romeNow } from "@/lib/format";
import type { MoneyEntry, ServiceReminder } from "@/lib/types";
import { useStore } from "./store";
import { Field, Modal } from "./ui";

type Kind = "spese" | "manutenzioni" | "promemoria";

export function Registro() {
  const { store, loading } = useStore();
  const [kind, setKind] = useState<Kind>("spese");
  if (loading || !store) return <p className="muted">Carico il registro…</p>;
  return (
    <div className="stack">
      <div className="seg seg-3" role="tablist" aria-label="Registro">
        <button type="button" className={kind === "spese" ? "on" : ""} onClick={() => setKind("spese")}>Spese</button>
        <button type="button" className={kind === "manutenzioni" ? "on" : ""} onClick={() => setKind("manutenzioni")}>Manutenzioni</button>
        <button type="button" className={kind === "promemoria" ? "on" : ""} onClick={() => setKind("promemoria")}>Promemoria</button>
      </div>
      {kind === "promemoria" ? <ReminderList items={store.serviceReminders} /> : (
        <MoneyList
          title={kind === "spese" ? "Nuova spesa" : "Nuova manutenzione"}
          items={kind === "spese" ? store.expenses : store.maintenance}
          op={kind === "spese" ? "expense" : "maintenance"}
        />
      )}
    </div>
  );
}

function MoneyList({ title, items, op }: { title: string; items: MoneyEntry[]; op: "expense" | "maintenance" }) {
  const { mutate } = useStore();
  const [editing, setEditing] = useState<MoneyEntry | null>(null);
  const [pending, setPending] = useState<MoneyEntry | null>(null);
  const [status, setStatus] = useState("");
  const sorted = [...items].sort((a, b) => b.at.localeCompare(a.at));
  const total = items.reduce((sum, item) => sum + item.totalEur, 0);
  const byCategory = useMemo(() => group(items, (item) => item.category || "Senza categoria"), [items]);
  const byMonth = useMemo(() => group(items, (item) => item.at.slice(0, 7)), [items]);

  return (
    <div className="stack">
      <section className="kpi-grid">
        <article className="kpi"><span>Totale</span><strong>{formatEuro(total)}</strong></article>
        <article className="kpi"><span>Voci</span><strong>{items.length}</strong></article>
      </section>
      <MoneyForm
        key={editing?.id ?? "nuova"}
        title={editing ? title.replace("Nuova", "Modifica") : title}
        editing={editing}
        onCancel={() => setEditing(null)}
        onSubmit={async (input) => {
          if (editing) await mutate({ op: op === "expense" ? "update-expense" : "update-maintenance", id: editing.id, input });
          else await mutate({ op: op === "expense" ? "add-expense" : "add-maintenance", input });
          setStatus("Salvato.");
          setEditing(null);
        }}
      />
      <p className="status" role="status">{status}</p>
      <section className="card">
        <h2>Per categoria</h2>
        {byCategory.length === 0 ? <p className="muted">Nessuna voce.</p> : null}
        {byCategory.map((row) => (
          <div className="spread" key={row.label}><span>{row.label}</span><strong>{formatEuro(row.total)}</strong></div>
        ))}
      </section>
      <section className="card">
        <h2>Per mese</h2>
        {byMonth.map((row) => (
          <div className="spread" key={row.label}><span>{formatMonth(row.label)}</span><strong>{formatEuro(row.total)}</strong></div>
        ))}
      </section>
      <section className="card">
        <h2>Cronologia</h2>
        {sorted.map((item) => (
          <article className="charge" key={item.id}>
            <header>
              <strong>{formatWhen(item.at)}</strong>
              <span>{formatEuro(item.totalEur)}</span>
            </header>
            <div className="row">
              <span className="pill">{item.category || "Senza categoria"}</span>
              {item.place ? <span className="muted">{item.place}</span> : null}
            </div>
            <p className="muted">
              {item.odometerKm != null ? `odometro ${formatKm(item.odometerKm)} km` : "odometro non indicato"}
              {item.paymentMethod ? ` · ${item.paymentMethod}` : ""}
              {item.driver ? ` · ${item.driver}` : ""}
            </p>
            {item.notes ? <p>{item.notes}</p> : null}
            <div className="row">
              <button className="btn btn-ghost btn-small" type="button" onClick={() => setEditing(item)}>Modifica</button>
              <button className="btn btn-danger btn-small" type="button" onClick={() => setPending(item)}>Elimina</button>
            </div>
          </article>
        ))}
      </section>
      {pending ? (
        <Modal title="Eliminare la voce?" onClose={() => setPending(null)}>
          <p>{pending.category || "Voce"} del {formatWhen(pending.at)}, {formatEuro(pending.totalEur)}.</p>
          <div className="row">
            <button className="btn btn-danger" type="button" onClick={() => {
              void mutate({ op: op === "expense" ? "delete-expense" : "delete-maintenance", id: pending.id })
                .then(() => setStatus("Eliminata."))
                .finally(() => setPending(null));
            }}>Elimina</button>
            <button className="btn btn-ghost" type="button" onClick={() => setPending(null)}>Annulla</button>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}

function group(items: MoneyEntry[], key: (item: MoneyEntry) => string) {
  const map = new Map<string, number>();
  for (const item of items) map.set(key(item), (map.get(key(item)) ?? 0) + item.totalEur);
  return [...map.entries()].sort((a, b) => b[1] - a[1]).map(([label, total]) => ({ label, total }));
}

function MoneyForm({
  title,
  editing,
  onSubmit,
  onCancel,
}: {
  title: string;
  editing: MoneyEntry | null;
  onSubmit: (input: Record<string, unknown>) => Promise<void>;
  onCancel: () => void;
}) {
  const [at, setAt] = useState(editing?.at.slice(0, 16) ?? romeNow());
  const [km, setKm] = useState(editing?.odometerKm != null ? String(editing.odometerKm) : "");
  const [total, setTotal] = useState(editing ? String(editing.totalEur).replace(".", ",") : "");
  const [category, setCategory] = useState(editing?.category ?? "");
  const [place, setPlace] = useState(editing?.place ?? "");
  const [driver, setDriver] = useState(editing?.driver ?? "");
  const [payment, setPayment] = useState(editing?.paymentMethod ?? "");
  const [reason, setReason] = useState(editing?.reason ?? "");
  const [notes, setNotes] = useState(editing?.notes ?? "");
  const [error, setError] = useState("");
  return (
    <form className="card stack" onSubmit={(event) => {
      event.preventDefault();
      setError("");
      void onSubmit({
        data: at,
        km,
        totale: total,
        categoria: category,
        luogo: place,
        conducente: driver,
        pagamento: payment,
        motivo: reason,
        note: notes,
      }).catch((err: Error) => setError(err.message));
    }}>
      <h2>{title}</h2>
      <Field label="Data e ora"><input className="input" type="datetime-local" required value={at} onChange={(e) => setAt(e.target.value)} /></Field>
      <div className="grid-2">
        <Field label="Importo €"><input className="input" inputMode="decimal" required value={total} onChange={(e) => setTotal(e.target.value)} /></Field>
        <Field label="Km odometro"><input className="input" inputMode="decimal" value={km} onChange={(e) => setKm(e.target.value)} /></Field>
      </div>
      <Field label="Categoria"><input className="input" required value={category} onChange={(e) => setCategory(e.target.value)} placeholder="Assicurazione, pneumatici…" /></Field>
      <Field label="Luogo"><input className="input" value={place} onChange={(e) => setPlace(e.target.value)} /></Field>
      <div className="grid-2">
        <Field label="Conducente"><input className="input" value={driver} onChange={(e) => setDriver(e.target.value)} /></Field>
        <Field label="Pagamento"><input className="input" value={payment} onChange={(e) => setPayment(e.target.value)} /></Field>
      </div>
      <Field label="Motivo"><input className="input" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
      <Field label="Note"><input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      {error ? <p className="bad">{error}</p> : null}
      <button className="btn btn-primary btn-block" type="submit">{editing ? "Aggiorna" : "Salva"}</button>
      {editing ? <button className="btn btn-ghost btn-block" type="button" onClick={onCancel}>Annulla</button> : null}
    </form>
  );
}

function ReminderList({ items }: { items: ServiceReminder[] }) {
  const { mutate } = useStore();
  const [editing, setEditing] = useState<ServiceReminder | null>(null);
  const [pending, setPending] = useState<ServiceReminder | null>(null);
  const [status, setStatus] = useState("");
  return (
    <div className="stack">
      <ReminderForm
        key={editing?.id ?? "nuovo"}
        editing={editing}
        onCancel={() => setEditing(null)}
        onSubmit={async (input) => {
          if (editing) await mutate({ op: "update-service-reminder", id: editing.id, input });
          else await mutate({ op: "add-service-reminder", input });
          setStatus("Promemoria salvato.");
          setEditing(null);
        }}
      />
      <p className="status" role="status">{status}</p>
      <section className="card">
        <h2>Promemoria Drivvo</h2>
        <p className="hint">Sono le scadenze del foglio Promemoria, diverse dal promemoria della prossima ricarica che sta in Dati.</p>
        {items.length === 0 ? <p className="muted">Nessun promemoria.</p> : null}
        {items.map((item) => (
          <article className="charge" key={item.id}>
            <header>
              <strong>{item.kind || "Promemoria"}</strong>
              <span>{item.dueOn ? item.dueOn.split("-").reverse().join("/") : "senza data"}</span>
            </header>
            <p className="muted">{item.odometerKm != null ? `odometro ${formatKm(item.odometerKm)} km` : "senza odometro"}{item.vehicle ? ` · ${item.vehicle}` : ""}</p>
            <div className="row">
              <button className="btn btn-ghost btn-small" type="button" onClick={() => setEditing(item)}>Modifica</button>
              <button className="btn btn-danger btn-small" type="button" onClick={() => setPending(item)}>Elimina</button>
            </div>
          </article>
        ))}
      </section>
      {pending ? (
        <Modal title="Eliminare il promemoria?" onClose={() => setPending(null)}>
          <div className="row">
            <button className="btn btn-danger" type="button" onClick={() => {
              void mutate({ op: "delete-service-reminder", id: pending.id }).finally(() => setPending(null));
            }}>Elimina</button>
            <button className="btn btn-ghost" type="button" onClick={() => setPending(null)}>Annulla</button>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}

function ReminderForm({
  editing,
  onSubmit,
  onCancel,
}: {
  editing: ServiceReminder | null;
  onSubmit: (input: Record<string, unknown>) => Promise<void>;
  onCancel: () => void;
}) {
  const [kind, setKind] = useState(editing?.kind ?? "");
  const [due, setDue] = useState(editing?.dueOn ?? "");
  const [km, setKm] = useState(editing?.odometerKm != null ? String(editing.odometerKm) : "");
  const [error, setError] = useState("");
  return (
    <form className="card stack" onSubmit={(event) => {
      event.preventDefault();
      void onSubmit({ tipo: kind, data: due, km }).catch((err: Error) => setError(err.message));
    }}>
      <h2>{editing ? "Modifica promemoria" : "Nuovo promemoria"}</h2>
      <Field label="Tipo"><input className="input" value={kind} onChange={(e) => setKind(e.target.value)} placeholder="Revisione, gomme…" /></Field>
      <Field label="Data"><input className="input" type="date" value={due} onChange={(e) => setDue(e.target.value)} /></Field>
      <Field label="Odometro km"><input className="input" inputMode="numeric" value={km} onChange={(e) => setKm(e.target.value)} /></Field>
      {error ? <p className="bad">{error}</p> : null}
      <button className="btn btn-primary btn-block" type="submit">Salva</button>
      {editing ? <button className="btn btn-ghost btn-block" type="button" onClick={onCancel}>Annulla</button> : null}
    </form>
  );
}
