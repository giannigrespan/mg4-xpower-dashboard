"use client";

import { useState } from "react";
import { formatNum, formatWhen, romeNow } from "@/lib/format";
import type { WallboxSession } from "@/lib/types";
import { useStore } from "./store";
import { Field, Modal } from "./ui";

export function Wallbox() {
  const { store, loading, mutate } = useStore();
  const [editing, setEditing] = useState<WallboxSession | null>(null);
  const [pending, setPending] = useState<WallboxSession | null>(null);
  const [status, setStatus] = useState("");
  if (loading || !store) return <p className="muted">Carico la wallbox…</p>;
  const sessions = [...store.wallbox].sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  const kwh = sessions.reduce((sum, session) => sum + session.kwh, 0);
  const home = store.charges.filter((charge) => charge.location === "casa").reduce((sum, charge) => sum + charge.kwh, 0);

  return (
    <div className="stack">
      <section className="kpi-grid">
        <article className="kpi"><span>kWh erogati</span><strong>{formatNum(kwh, 1)}</strong></article>
        <article className="kpi"><span>Sessioni</span><strong>{sessions.length}</strong></article>
        <article className="kpi"><span>kWh casa registrati</span><strong>{formatNum(home, 1)}</strong><em>dal registro ricariche</em></article>
        <article className="kpi">
          <span>Casa / wallbox</span>
          <strong>{kwh > 0 && home > 0 ? `${formatNum((home / kwh) * 100, 1)}%` : "—"}</strong>
          <em>100 è il pareggio tra registro e wallbox</em>
        </article>
      </section>
      <SessionForm
        key={editing?.id ?? "nuova"}
        editing={editing}
        onCancel={() => setEditing(null)}
        onSubmit={async (input) => {
          if (editing) await mutate({ op: "update-wallbox", id: editing.id, input });
          else await mutate({ op: "add-wallbox", input });
          setStatus(editing ? "Sessione aggiornata." : "Sessione salvata.");
          setEditing(null);
        }}
      />
      <p className="status" role="status">{status}</p>
      <section className="card">
        <h2>Sessioni Silla</h2>
        <p className="hint">Puoi anche importare il CSV della wallbox dalla pagina Dati.</p>
        {sessions.length === 0 ? <p className="muted">Nessuna sessione.</p> : null}
        {sessions.map((session) => (
          <article className="charge" key={session.id}>
            <header>
              <strong>{formatWhen(session.startedAt)}</strong>
              <span>{formatNum(session.kwh, 1)} kWh</span>
            </header>
            <p className="muted">
              {session.endedAt ? `Fine ${formatWhen(session.endedAt)} · ` : ""}
              {session.powerKw ? `${formatNum(session.powerKw, 1)} kW · ` : ""}
              {session.durationMin ? `${session.durationMin} min` : ""}
            </p>
            {session.notes ? <p>{session.notes}</p> : null}
            <div className="row">
              <button className="btn btn-ghost btn-small" type="button" onClick={() => setEditing(session)}>Modifica</button>
              <button className="btn btn-danger btn-small" type="button" onClick={() => setPending(session)}>Elimina</button>
            </div>
          </article>
        ))}
      </section>
      {pending ? (
        <Modal title="Eliminare la sessione?" onClose={() => setPending(null)}>
          <p>{formatWhen(pending.startedAt)}, {formatNum(pending.kwh, 1)} kWh.</p>
          <div className="row">
            <button className="btn btn-danger" type="button" onClick={() => {
              void mutate({ op: "delete-wallbox", id: pending.id }).finally(() => setPending(null));
            }}>Elimina</button>
            <button className="btn btn-ghost" type="button" onClick={() => setPending(null)}>Annulla</button>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}

function SessionForm({
  editing,
  onSubmit,
  onCancel,
}: {
  editing: WallboxSession | null;
  onSubmit: (input: WallboxSession) => Promise<void>;
  onCancel: () => void;
}) {
  const [startedAt, setStartedAt] = useState(editing?.startedAt.slice(0, 16) ?? romeNow());
  const [endedAt, setEndedAt] = useState(editing?.endedAt.slice(0, 16) ?? "");
  const [kwh, setKwh] = useState(editing ? String(editing.kwh) : "");
  const [power, setPower] = useState(editing?.powerKw ? String(editing.powerKw) : "");
  const [notes, setNotes] = useState(editing?.notes ?? "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  return (
    <form
      className="card stack"
      onSubmit={(event) => {
        event.preventDefault();
        setBusy(true);
        const kwhN = Number(kwh.replace(",", "."));
        const powerN = power ? Number(power.replace(",", ".")) : undefined;
        let durationMin = editing?.durationMin;
        if (endedAt && startedAt) {
          const start = new Date(startedAt).getTime();
          const end = new Date(endedAt).getTime();
          if (Number.isFinite(start) && Number.isFinite(end) && end > start) durationMin = Math.round((end - start) / 60000);
        }
        void onSubmit({
          id: editing?.id ?? "",
          startedAt,
          endedAt,
          kwh: kwhN,
          powerKw: powerN,
          durationMin,
          notes,
        })
          .catch((err: Error) => setError(err.message))
          .finally(() => setBusy(false));
      }}
    >
      <h2>{editing ? "Modifica sessione" : "Nuova sessione"}</h2>
      <Field label="Inizio">
        <input className="input" type="datetime-local" required value={startedAt} onChange={(event) => setStartedAt(event.target.value)} />
      </Field>
      <Field label="Fine">
        <input className="input" type="datetime-local" value={endedAt} onChange={(event) => setEndedAt(event.target.value)} />
      </Field>
      <div className="grid-2">
        <Field label="kWh erogati">
          <input className="input" inputMode="decimal" required value={kwh} onChange={(event) => setKwh(event.target.value)} />
        </Field>
        <Field label="Potenza media kW">
          <input className="input" inputMode="decimal" value={power} onChange={(event) => setPower(event.target.value)} placeholder="7,4" />
        </Field>
      </div>
      <Field label="Note">
        <input className="input" value={notes} onChange={(event) => setNotes(event.target.value)} />
      </Field>
      {error ? <p className="bad">{error}</p> : null}
      <button className="btn btn-primary btn-block" disabled={busy} type="submit">{busy ? "Salvo…" : editing ? "Aggiorna" : "Salva sessione"}</button>
      {editing ? <button className="btn btn-ghost btn-block" type="button" onClick={onCancel}>Annulla</button> : null}
    </form>
  );
}
