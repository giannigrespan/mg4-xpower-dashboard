"use client";

import dynamic from "next/dynamic";
import { formatEuro, formatKm, formatMonth, formatNum } from "@/lib/format";
import { dashboardTotals, monthlyRows } from "@/lib/stats";
import { tripStats } from "@/lib/trips";
import type { Store } from "@/lib/types";
import { LegacyTable } from "./legacy";
import { ReminderBanner } from "./reminder";
import { useStore } from "./store";
import { WEATHER_CREDIT } from "@/lib/weather";

const DashboardCharts = dynamic(() => import("./charts").then((mod) => mod.DashboardCharts), { ssr: false });

export function Dashboard() {
  const { store, loading, mutate, error } = useStore();
  if (loading) return <p className="muted">Carico i dati…</p>;
  if (!store) return error ? null : <p className="muted">Nessun dato.</p>;
  const rows = monthlyRows(store);
  const totals = dashboardTotals(store);
  const { stats } = totals;
  const kpis = [
    ["Km percorsi", stats.km ? formatKm(stats.km) : "—", `${rows.length} mesi`],
    ["kWh ricariche", formatNum(stats.kwh, 1), "casa e pubblica"],
    ["km / kWh", stats.kmPerKwh === null ? "—" : formatNum(stats.kmPerKwh, 2), "più è alto, meglio è"],
    ["kWh / 100 km", stats.kwh100 === null ? "—" : formatNum(stats.kwh100, 1), "efficienza"],
    ["€ / km", stats.euroPerKm === null ? "—" : formatEuro(stats.euroPerKm, 3), "costo ricariche"],
    ["Spesa ricariche", formatEuro(stats.cost), "kWh × prezzo"],
    ["kWh gratuiti", formatNum(stats.freeKwh, 1), "prezzo zero", true],
    ["Bollette", formatEuro(totals.billEur), `${store.bills.length} bollette`],
    ["kWh wallbox", formatNum(totals.wallboxKwh, 1), `${totals.wallboxSessions} sessioni`],
    ["Casa / wallbox", totals.efficiency === null ? "—" : `${formatNum(totals.efficiency, 1)}%`, "kWh registrati / erogati"],
  ] as const;

  return (
    <div className="stack">
      <ReminderBanner store={store} />
      {!store.charges.length ? (
        <section className="card">
          <h2>Ancora nessuna ricarica</h2>
          <p className="muted">Aggiungine una in Ricariche, oppure importa lo storico Drivvo (foglio Rifornimento) da Dati. I grafici e lo storico mensile si calcolano da lì.</p>
        </section>
      ) : null}
      <section className="kpi-grid" aria-label="Riepilogo">
        {kpis.map(([label, value, sub, good]) => (
          <article className={good ? "kpi good" : "kpi"} key={label}>
            <span>{label}</span>
            <strong>{value}</strong>
            <em>{sub}</em>
          </article>
        ))}
      </section>
      <p className="muted">
        Casa {formatNum(stats.homeKwh, 1)} kWh · Pubblica {formatNum(stats.publicKwh, 1)} kWh. I km di una ricarica sono quelli dall'odometro precedente. Il costo è quello inserito, la bolletta Octopus resta a parte.
      </p>
      <DashboardCharts rows={rows} />
      <TripComparison store={store} />
      <section>
        <h2>Storico mensile</h2>
        <div className="month-list">
          {rows.map((row) => (
            <MonthCard key={row.month} row={row} onTemp={(temp) => mutate({ op: "set-month", month: row.month, avgTempC: temp })} />
          ))}
        </div>
        <div className="card table-wrap">
          <table>
            <thead>
              <tr>
                {["Mese", "Km", "kWh", "kWh/100", "km/kWh", "Costo", "€/km", "Gratuiti", "Bolletta", "Fonte", "Sessioni", "°C"].map((head) => (
                  <th key={head}>{head}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.month}>
                  <td>{row.label}</td>
                  <td>{formatKm(row.km)}</td>
                  <td>{formatNum(row.kwh, 1)}</td>
                  <td>{row.kwh100 === null ? "—" : formatNum(row.kwh100, 1)}</td>
                  <td>{row.kmPerKwh === null ? "—" : formatNum(row.kmPerKwh, 2)}</td>
                  <td>{formatEuro(row.cost)}</td>
                  <td>{row.euroPerKm === null ? "—" : formatEuro(row.euroPerKm, 3)}</td>
                  <td className="good">{formatNum(row.freeKwh, 1)}</td>
                  <td>{row.billEur === null ? "—" : `${formatEuro(row.billEur)}${row.provisional ? " provv." : ""}`}</td>
                  <td>{row.source}</td>
                  <td>{row.sessions}{row.legacySessions != null ? ` (${row.legacySessions})` : ""}</td>
                  <td>
                    <TempField value={row.temp} manual={row.tempManual} onSave={(temp) => mutate({ op: "set-month", month: row.month, avgTempC: temp })} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <LegacyTable months={store.legacyMonths} />
      <p className="hint">{WEATHER_CREDIT} Una correzione nel campo °C sostituisce la media del mese. Se lo svuoti, torna il valore di Treviso.</p>
    </div>
  );
}

function TripComparison({ store }: { store: Store }) {
  if (!store.trips.length) return null;
  const charges = new Map(monthlyRows(store).map((row) => [row.month, row.kwh100]));
  const months = [...new Set(store.trips.map((trip) => trip.startedAt.slice(0, 7)))].sort();
  return (
    <section className="card stack">
      <h2>Viaggi e ricariche</h2>
      <p className="muted">kWh/100 km stimati dai tragitti ABRP affidabili, accanto al consumo calcolato dalle ricariche nello stesso mese.</p>
      <ul>
        {months.map((month) => {
          const abrp = tripStats(store.trips.filter((trip) => trip.startedAt.startsWith(month))).kwh100;
          const fromCharges = charges.get(month) ?? null;
          return (
            <li key={month}>
              {formatMonth(month)}: ABRP {abrp === null ? "—" : formatNum(abrp, 1)}, ricariche {fromCharges === null ? "—" : formatNum(fromCharges, 1)}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function MonthCard({
  row,
  onTemp,
}: {
  row: ReturnType<typeof monthlyRows>[number];
  onTemp: (temp: number | null) => Promise<unknown>;
}) {
  return (
    <article className="card">
      <div className="spread">
        <h3>{row.label}</h3>
        <span className="pill">{row.source}</span>
      </div>
      <dl className="facts">
        <Fact label="Km" value={formatKm(row.km)} />
        <Fact label="kWh" value={formatNum(row.kwh, 1)} />
        <Fact label="kWh/100 km" value={row.kwh100 === null ? "—" : formatNum(row.kwh100, 1)} />
        <Fact label="km/kWh" value={row.kmPerKwh === null ? "—" : formatNum(row.kmPerKwh, 2)} />
        <Fact label="Costo" value={formatEuro(row.cost)} />
        <Fact label="€/km" value={row.euroPerKm === null ? "—" : formatEuro(row.euroPerKm, 3)} />
        <Fact label="kWh gratuiti" value={formatNum(row.freeKwh, 1)} />
        <Fact label="Bolletta" value={row.billEur === null ? "—" : formatEuro(row.billEur)} />
        <Fact label="Sessioni" value={String(row.sessions)} />
        {row.legacySessions != null ? <Fact label="Sessioni precedenti" value={String(row.legacySessions)} /> : null}
        <Fact label="Wallbox kWh" value={formatNum(row.wallboxKwh, 1)} />
      </dl>
      <div style={{ marginTop: 10 }}>
        <TempField value={row.temp} manual={row.tempManual} onSave={onTemp} />
      </div>
    </article>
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

function TempField({ value, manual, onSave }: { value: number | null; manual: boolean; onSave: (temp: number | null) => Promise<unknown> }) {
  return (
    <label className="field">
      <span className="label">{manual ? "Correzione °C" : "T media °C Treviso"}</span>
      <input
        className="input"
        key={value ?? "vuoto"}
        type="number"
        step="0.1"
        inputMode="decimal"
        defaultValue={value ?? ""}
        aria-label="Temperatura media del mese"
        onBlur={(event) => {
          const raw = event.target.value.trim().replace(",", ".");
          const next = raw === "" ? null : Number(raw);
          if (next === value || (next === null && value === null)) return;
          if (next !== null && !Number.isFinite(next)) return;
          void onSave(next).catch((err: Error) => alert(err.message));
        }}
      />
    </label>
  );
}
