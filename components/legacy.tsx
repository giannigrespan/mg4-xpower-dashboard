"use client";

import Link from "next/link";
import { formatEuro, formatKm, formatMonth, formatNum } from "@/lib/format";
import type { LegacyMonth } from "@/lib/types";

export function LegacyTable({ months }: { months: LegacyMonth[] }) {
  if (!months.length) return null;
  const sorted = [...months].sort((a, b) => a.month.localeCompare(b.month));
  return (
    <section className="stack">
      <h2>Dashboard precedente</h2>
      <p className="muted">
        Numeri salvati dalla pagina HTML, mese per mese. La tabella sopra invece si ricalcola dalle ricariche, dalle bollette e dalle sessioni wallbox che hai in archivio.
        Quella pagina non conteneva le singole sessioni: solo il conteggio e l'importo della bolletta.
      </p>
      <div className="month-list">
        {sorted.map((row) => (
          <article className="card" key={row.month}>
            <div className="spread">
              <h3>{formatMonth(row.month)}</h3>
              <span className="pill">{row.source}</span>
            </div>
            <dl className="facts">
              <Fact label="Km" value={formatKm(row.km)} />
              <Fact label="kWh" value={formatNum(row.kwh, 1)} />
              <Fact label="kWh/100 km" value={row.kwh100 == null ? "—" : formatNum(row.kwh100, 1)} />
              <Fact label="Costo" value={formatEuro(row.costEur)} />
              <Fact label="€/km" value={row.euroPerKm == null ? "—" : formatEuro(row.euroPerKm, 3)} />
              <Fact label="kWh gratuiti" value={formatNum(row.freeKwh, 1)} />
              <Fact label="Bolletta" value={row.billEur == null ? "—" : formatEuro(row.billEur)} />
              <Fact label="Sessioni" value={String(row.sessions)} />
              <Fact label="T media °C" value={row.tempC == null ? "—" : formatNum(row.tempC, 1)} />
            </dl>
            {row.provisional ? <p className="hint">Costo ricariche provvisorio, bolletta non ancora inserita.</p> : null}
            <Link className="btn btn-ghost btn-block month-open" href={`/mese/${row.month}`}>Apri il mese</Link>
          </article>
        ))}
      </div>
    </section>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}
