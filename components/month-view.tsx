"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useMemo } from "react";
import { formatDay, formatEuro, formatKm, formatMonth, formatMonthShort, formatNum, formatWhen } from "@/lib/format";
import { monthDetail, type FigureDelta, type FigureKey, type MonthDetail, type MonthSide } from "@/lib/month";
import type { Bill, MoneyEntry, WallboxSession } from "@/lib/types";
import { WEATHER_CREDIT } from "@/lib/weather";
import { useStore } from "./store";
import { TempField } from "./temp-field";

const DailyChart = dynamic(() => import("./charts").then((mod) => mod.DailyConsumptionChart), { ssr: false });

const FIGURES: { key: FigureKey; label: string; format: (n: number) => string }[] = [
  { key: "km", label: "Km", format: (n) => formatKm(n) },
  { key: "kwh", label: "kWh", format: (n) => formatNum(n, 1) },
  { key: "kwh100", label: "kWh/100 km", format: (n) => formatNum(n, 1) },
  { key: "kmPerKwh", label: "km/kWh", format: (n) => formatNum(n, 2) },
  { key: "cost", label: "Costo", format: (n) => formatEuro(n) },
  { key: "euroPerKm", label: "€/km", format: (n) => formatEuro(n, 3) },
  { key: "freeKwh", label: "kWh gratuiti", format: (n) => formatNum(n, 1) },
  { key: "billEur", label: "Bolletta", format: (n) => formatEuro(n) },
  { key: "sessions", label: "Sessioni", format: (n) => formatNum(n, 0) },
  { key: "temp", label: "°C", format: (n) => formatNum(n, 1) },
];

export function MonthView({ month }: { month: string }) {
  const { store, loading, mutate, error } = useStore();
  const detail = useMemo(() => (store ? monthDetail(store, month) : null), [store, month]);
  if (loading) return <p className="muted">Carico il mese…</p>;
  if (!store || !detail) return error ? null : <p className="muted">Nessun dato.</p>;
  if (!detail.valid) {
    return (
      <section className="card stack">
        <h2>Mese non valido</h2>
        <p className="muted">L'indirizzo deve essere del tipo /mese/2026-11.</p>
        <Link className="btn btn-ghost" href="/">Torna alla home</Link>
      </section>
    );
  }

  const { figures } = detail;
  const temps = detail.days.filter((day) => day.temp !== null);
  const showChart = detail.chartDays.some((day) => day.temp !== null);
  const barren =
    figures.km === 0 &&
    figures.kwh === 0 &&
    figures.cost === 0 &&
    figures.billEur === null &&
    figures.temp === null &&
    !detail.charges.length &&
    !detail.trips.length &&
    !detail.days.length &&
    !detail.bills.length &&
    !detail.expenses.length &&
    !detail.maintenance.length &&
    !detail.wallbox.length &&
    !detail.legacy;

  return (
    <div className="stack">
      <MonthNav prev={detail.prevKnown} next={detail.nextKnown} />
      <div className="spread">
        <h2>{detail.label}</h2>
        <span className="pill">{detail.legacyIsPrimary ? detail.legacy?.source || "Storico" : detail.row.source}</span>
      </div>
      {!detail.known ? (
        <p className="banner">Questo mese non compare nello storico. Se ci sono ricariche, viaggi o spese, li vedi sotto.</p>
      ) : null}
      {detail.legacyIsPrimary ? (
        <p className="banner">
          <strong>Dallo storico precedente</strong>
          In archivio non ci sono ricariche né sessioni di questo mese. I totali sono quelli salvati dalla dashboard HTML
          {detail.legacy?.source ? ` (${detail.legacy.source})` : ""}. Le singole ricariche non c'erano.
        </p>
      ) : null}
      <section className="card" aria-label="Totali del mese">
        <dl className="facts wide">
          <Fact label="Km" value={formatKm(figures.km)} />
          <Fact label="kWh" value={formatNum(figures.kwh, 1)} />
          <Fact label="kWh/100 km" value={figures.kwh100 === null ? "—" : formatNum(figures.kwh100, 1)} />
          <Fact label="km/kWh" value={figures.kmPerKwh === null ? "—" : formatNum(figures.kmPerKwh, 2)} />
          <Fact label="Costo" value={formatEuro(figures.cost)} />
          <Fact label="€/km" value={figures.euroPerKm === null ? "—" : formatEuro(figures.euroPerKm, 3)} />
          <Fact label="kWh gratuiti" value={formatNum(figures.freeKwh, 1)} good />
          <Fact label="Bolletta" value={figures.billEur === null ? "—" : `${formatEuro(figures.billEur)}${figures.provisional ? " provv." : ""}`} />
          <Fact label="Sessioni" value={formatNum(figures.sessions, 0)} />
          <Fact label="°C" value={figures.temp === null ? "—" : formatNum(figures.temp, 1)} />
        </dl>
        {sessionsHint(detail) ? <p className="hint">{sessionsHint(detail)}</p> : null}
        {detail.legacy && !detail.legacyIsPrimary && detail.row.legacySessions != null ? (
          <p className="hint">Nello storico precedente risultano {detail.row.legacySessions} sessioni. Il riepilogo è in fondo alla pagina.</p>
        ) : null}
        <div style={{ marginTop: 10 }}>
          <TempField
            value={detail.row.temp}
            manual={detail.row.tempManual}
            onSave={(temp) => mutate({ op: "set-month", month: detail.month, avgTempC: temp })}
          />
        </div>
        {detail.legacyIsPrimary && detail.row.temp === null && detail.legacy?.tempC != null ? (
          <p className="hint">Il °C nei totali è quello salvato allora. Il campo sopra corregge la media di Treviso, non quello storico.</p>
        ) : null}
      </section>
      {detail.previous ? (
        <Comparison
          title={`Rispetto a ${detail.previous.label}`}
          side={detail.previous}
          storico={detail.previous.figures.source === "storico"}
        />
      ) : (
        <p className="muted">Il mese precedente non è nello storico.</p>
      )}
      {detail.yearAgo ? (
        <Comparison
          title={`Rispetto a ${detail.yearAgo.label}`}
          side={detail.yearAgo}
          storico={detail.yearAgo.figures.source === "storico"}
          year
        />
      ) : (
        <p className="muted">Lo stesso mese dell'anno prima non è nello storico.</p>
      )}
      {barren ? (
        <p className="muted">Niente ricariche, viaggi, temperature, bollette o spese in questo mese.</p>
      ) : (
        <>
          <Charges detail={detail} />
          <Trips detail={detail} />
          <Temperatures days={temps} anyTrip={temps.some((day) => day.trips > 0)} />
          <ConsumptionChart detail={detail} showChart={showChart} />
          <Bills bills={detail.bills} />
          <Money title="Spese" items={detail.expenses} />
          <Money title="Manutenzioni" items={detail.maintenance} />
          <WallboxList sessions={detail.wallbox} />
          {detail.legacy && !detail.legacyIsPrimary ? <LegacyCard legacy={detail.legacy} /> : null}
        </>
      )}
      <MonthNav prev={detail.prevKnown} next={detail.nextKnown} />
    </div>
  );
}

function sessionsHint(detail: MonthDetail): string {
  if (detail.legacyIsPrimary) return "Sessioni e chilometri sono il riepilogo salvato allora: le singole ricariche non c'erano.";
  if (detail.wallbox.length) {
    const charges = detail.charges.length ? ` Le ricariche nel registro sono ${detail.charges.length}.` : "";
    return `Le sessioni sono quelle della wallbox (${formatNum(detail.row.wallboxKwh, 1)} kWh erogati).${charges}`;
  }
  if (detail.charges.length) return "Non ci sono sessioni wallbox: il numero delle sessioni è quello delle ricariche.";
  return "";
}

function MonthNav({ prev, next }: { prev: string | null; next: string | null }) {
  return (
    <nav className="month-nav" aria-label="Mesi vicini">
      {prev ? (
        <Link className="btn btn-ghost btn-small" href={`/mese/${prev}`} aria-label={`Mese precedente, ${formatMonth(prev)}`}>
          ← {formatMonthShort(prev)}
        </Link>
      ) : (
        <span />
      )}
      <Link className="btn btn-ghost btn-small home" href="/">Home</Link>
      {next ? (
        <Link className="btn btn-ghost btn-small next" href={`/mese/${next}`} aria-label={`Mese successivo, ${formatMonth(next)}`}>
          {formatMonthShort(next)} →
        </Link>
      ) : (
        <span />
      )}
    </nav>
  );
}

function Comparison({ title, side, storico, year }: { title: string; side: MonthSide; storico?: boolean; year?: boolean }) {
  return (
    <section className="card" aria-label={title}>
      <h2>{title}</h2>
      <p className="hint">
        {year ? "Stesso mese dell'anno prima. " : ""}
        La differenza è questo mese meno quello.
        {storico ? " Quel mese non ha ricariche in archivio: i numeri sono quelli della dashboard precedente." : ""}
      </p>
      <div className="compare-line compare-head">
        <span />
        <span className="num">{formatMonthShort(side.month)}</span>
        <span className="num">Differenza</span>
      </div>
      {FIGURES.map((figure) => {
        const delta = side.deltas.find((item) => item.key === figure.key);
        const other = shown(delta?.other ?? null, figure.format);
        const provisional = figure.key === "billEur" && side.figures.provisional && delta?.other != null ? " provv." : "";
        return (
          <div className="compare-line" key={figure.key}>
            <span>{figure.label}</span>
            <span className="num">{other}{provisional}</span>
            <strong>{signed(delta, figure.format)}</strong>
          </div>
        );
      })}
    </section>
  );
}

function signed(delta: FigureDelta | undefined, format: (n: number) => string): string {
  if (!delta || delta.delta === null) return "—";
  if (delta.delta === 0) return "uguale";
  if (delta.delta > 0) return `+${format(delta.delta)}`;
  return format(delta.delta);
}

function shown(value: number | null, format: (n: number) => string): string {
  return value === null ? "—" : format(value);
}

function Charges({ detail }: { detail: MonthDetail }) {
  return (
    <section>
      <h2>Ricariche</h2>
      {!detail.charges.length ? (
        <p className="muted">Nessuna ricarica in questo mese.</p>
      ) : (
        <>
          <p className="hint">I km percorsi sono la differenza dall'odometro della ricarica precedente, anche se cade nel mese prima.</p>
          <div className="month-list">
            <div className="card">
              {detail.charges.map((charge) => (
                <article className="charge" key={charge.id}>
                  <header>
                    <strong>{formatWhen(charge.at)}</strong>
                    <span>{formatEuro(charge.totalEur)}</span>
                  </header>
                  <div className="row">
                    <span className={charge.location === "pubblica" ? "pill public" : "pill"}>{charge.location === "casa" ? "Casa" : "Pubblica"}</span>
                    {charge.free ? <span className="pill free">Gratuita</span> : <span className="muted">{formatEuro(charge.pricePerKwh)}/kWh</span>}
                    {charge.place ? <span className="muted">{charge.place}</span> : null}
                  </div>
                  <dl className="facts">
                    <Fact label="Km percorsi" value={formatKm(charge.km)} />
                    <Fact label="kWh" value={formatNum(charge.kwh, 1)} />
                    <Fact label="€/kWh" value={formatEuro(charge.pricePerKwh)} />
                    <Fact label="Odometro" value={`${formatKm(charge.odometerKm)} km`} />
                  </dl>
                  {charge.notes ? <p>{charge.notes}</p> : null}
                </article>
              ))}
            </div>
          </div>
          <div className="card table-wrap">
            <table>
              <thead>
                <tr>
                  {["Data", "Km percorsi", "kWh", "€/kWh", "Totale", "Luogo", "Note"].map((head) => (
                    <th key={head} className={head === "Note" ? "wrap" : undefined}>{head}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {detail.charges.map((charge) => (
                  <tr key={charge.id}>
                    <td>{formatWhen(charge.at)}</td>
                    <td>{formatKm(charge.km)}</td>
                    <td>{formatNum(charge.kwh, 1)}</td>
                    <td>{charge.free ? <span className="good">Gratuita</span> : formatEuro(charge.pricePerKwh)}</td>
                    <td>{formatEuro(charge.totalEur)}</td>
                    <td>{[charge.location === "casa" ? "Casa" : "Pubblica", charge.place].filter(Boolean).join(" · ")}</td>
                    <td className="wrap">{charge.notes || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}

function Trips({ detail }: { detail: MonthDetail }) {
  const stats = detail.tripAggregate;
  return (
    <section>
      <h2>Viaggi ABRP</h2>
      {!detail.trips.length ? (
        <p className="muted">Nessun viaggio in questo mese.</p>
      ) : (
        <>
          <p className="muted">
            {formatKm(stats.km)} km in {stats.trips} {stats.trips === 1 ? "tragitto" : "tragitti"}. Consumo affidabile:{" "}
            {stats.kwh100 === null ? "—" : `${formatNum(stats.kwh100, 1)} kWh/100 km`} ({formatNum(stats.reliableKwh, 1)} kWh su {formatKm(stats.reliableKm)} km).
          </p>
          <div className="month-list">
            {detail.trips.map((trip) => (
              <article className="card" key={trip.id}>
                <div className="spread">
                  <h3>{formatWhen(trip.startedAt)}</h3>
                  {trip.unreliable ? <span className="pill">Non affidabile</span> : null}
                </div>
                {trip.fromLabel || trip.toLabel ? <p>{trip.fromLabel || "Partenza"} → {trip.toLabel || "Arrivo"}</p> : null}
                <dl className="facts">
                  <Fact label="Km" value={formatKm(trip.km)} />
                  <Fact label="kWh" value={trip.kwh === null ? "—" : formatNum(trip.kwh, 1)} />
                  <Fact label="kWh/100 km" value={trip.kwh100 === null ? "—" : formatNum(trip.kwh100, 1)} />
                  <Fact label="°C" value={trip.temp === null ? "—" : formatNum(trip.temp, 1)} />
                </dl>
              </article>
            ))}
          </div>
          <div className="card table-wrap">
            <table>
              <thead>
                <tr>
                  {["Data", "Km", "kWh", "kWh/100 km", "°C", "Tratta"].map((head) => (
                    <th key={head}>{head}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {detail.trips.map((trip) => (
                  <tr key={trip.id}>
                    <td>{formatWhen(trip.startedAt)}{trip.unreliable ? " · non affidabile" : ""}</td>
                    <td>{formatKm(trip.km)}</td>
                    <td>{trip.kwh === null ? "—" : formatNum(trip.kwh, 1)}</td>
                    <td>{trip.kwh100 === null ? "—" : formatNum(trip.kwh100, 1)}</td>
                    <td>{trip.temp === null ? "—" : formatNum(trip.temp, 1)}</td>
                    <td className="wrap">{trip.fromLabel || "Partenza"} → {trip.toLabel || "Arrivo"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}

function ConsumptionChart({ detail, showChart }: { detail: MonthDetail; showChart: boolean }) {
  if (!detail.trips.length) return null;
  if (!showChart) {
    return <p className="muted">Il grafico chiede, nello stesso giorno, un viaggio affidabile e la temperatura di Treviso. Qui manca uno dei due.</p>;
  }
  return (
    <section className="stack">
      <DailyChart
        labels={detail.chartDays.map((day) => String(Number(day.date.slice(8, 10))))}
        consumption={detail.chartDays.map((day) => day.kwh100)}
        temps={detail.chartDays.map((day) => day.temp)}
      />
      <ul className="muted">
        {detail.chartDays.map((day) => (
          <li key={day.date}>
            {formatDay(day.date)}: {day.kwh100 === null ? "—" : formatNum(day.kwh100, 1)} kWh/100 km
            {day.temp === null ? ", temperatura assente" : `, ${formatNum(day.temp, 1)} °C`}
            {`, ${formatKm(day.km)} km`}
          </li>
        ))}
      </ul>
      <p className="hint">Ogni punto è il consumo dei viaggi affidabili di quel giorno, accanto alla temperatura media di Treviso.</p>
    </section>
  );
}

function Temperatures({ days, anyTrip }: { days: MonthDetail["days"]; anyTrip: boolean }) {
  return (
    <section className="card">
      <h2>Temperature di Treviso</h2>
      {!days.length ? (
        <p className="muted">Nessuna temperatura giornaliera in archivio per questo mese.</p>
      ) : (
        <>
          <ul className="temp-days">
            {days.map((day) => (
              <li key={day.date} className={day.trips ? "temp-day has-trip" : "temp-day"}>
                <span>{Number(day.date.slice(8, 10))}</span>
                <strong>{day.temp === null ? "—" : `${formatNum(day.temp, 1)}°`}</strong>
              </li>
            ))}
          </ul>
          {anyTrip ? <p className="hint">I giorni col bordo azzurro hanno almeno un viaggio.</p> : null}
          <p className="hint">{WEATHER_CREDIT}</p>
        </>
      )}
    </section>
  );
}

function Bills({ bills }: { bills: Bill[] }) {
  if (!bills.length) return null;
  return (
    <section className="card">
      <h2>{bills.length > 1 ? "Bollette" : "Bolletta"}</h2>
      {bills.map((bill) => (
        <article className="charge" key={bill.id}>
          <header>
            <strong>{formatMonth(bill.month)}</strong>
            <span>{formatEuro(bill.totalEur)}{bill.provisional ? " provv." : ""}</span>
          </header>
          <p className="muted">
            {formatNum(bill.totalKwh, 1)} kWh · fissi {formatEuro(bill.fixedEur)}
            {bill.totalKwh > 0 ? ` · ${formatEuro(bill.totalEur / bill.totalKwh, 3)}/kWh` : ""}
          </p>
          {bill.notes ? <p>{bill.notes}</p> : null}
        </article>
      ))}
    </section>
  );
}

function Money({ title, items }: { title: string; items: MoneyEntry[] }) {
  if (!items.length) return null;
  const total = items.reduce((sum, item) => sum + item.totalEur, 0);
  return (
    <section className="card">
      <div className="spread">
        <h2>{title}</h2>
        <strong>{formatEuro(total)}</strong>
      </div>
      {items.map((item) => (
        <article className="charge" key={item.id}>
          <header>
            <strong>{formatWhen(item.at)}</strong>
            <span>{formatEuro(item.totalEur)}</span>
          </header>
          <div className="row">
            <span className="pill">{item.category || "Senza categoria"}</span>
            {item.place ? <span className="muted">{item.place}</span> : null}
          </div>
          <p className="muted">{item.odometerKm != null ? `odometro ${formatKm(item.odometerKm)} km` : "odometro non indicato"}</p>
          {item.notes ? <p>{item.notes}</p> : null}
        </article>
      ))}
    </section>
  );
}

function WallboxList({ sessions }: { sessions: WallboxSession[] }) {
  if (!sessions.length) return null;
  const kwh = sessions.reduce((sum, session) => sum + session.kwh, 0);
  return (
    <section className="card">
      <div className="spread">
        <h2>Sessioni wallbox</h2>
        <strong>{formatNum(kwh, 1)} kWh</strong>
      </div>
      {sessions.map((session) => (
        <article className="charge" key={session.id}>
          <header>
            <strong>{formatWhen(session.startedAt)}</strong>
            <span>{formatNum(session.kwh, 1)} kWh</span>
          </header>
          <p className="muted">
            {session.powerKw ? `${formatNum(session.powerKw, 1)} kW · ` : ""}
            {session.durationMin ? `${session.durationMin} min` : ""}
          </p>
          {session.notes ? <p>{session.notes}</p> : null}
        </article>
      ))}
    </section>
  );
}

function LegacyCard({ legacy }: { legacy: NonNullable<MonthDetail["legacy"]> }) {
  return (
    <section className="card">
      <div className="spread">
        <h2>Dashboard precedente</h2>
        <span className="pill">{legacy.source}</span>
      </div>
      <p className="muted">Numeri salvati dalla pagina HTML. Quelli in alto si ricalcolano dalle ricariche in archivio.</p>
      <dl className="facts">
        <Fact label="Km" value={formatKm(legacy.km)} />
        <Fact label="kWh" value={formatNum(legacy.kwh, 1)} />
        <Fact label="kWh/100 km" value={legacy.kwh100 == null ? "—" : formatNum(legacy.kwh100, 1)} />
        <Fact label="Costo" value={formatEuro(legacy.costEur)} />
        <Fact label="€/km" value={legacy.euroPerKm == null ? "—" : formatEuro(legacy.euroPerKm, 3)} />
        <Fact label="kWh gratuiti" value={formatNum(legacy.freeKwh, 1)} />
        <Fact label="Bolletta" value={legacy.billEur == null ? "—" : formatEuro(legacy.billEur)} />
        <Fact label="Sessioni" value={String(legacy.sessions)} />
        <Fact label="T media °C" value={legacy.tempC == null ? "—" : formatNum(legacy.tempC, 1)} />
      </dl>
      {legacy.provisional ? <p className="hint">Costo ricariche provvisorio, bolletta non ancora inserita.</p> : null}
    </section>
  );
}

function Fact({ label, value, good }: { label: string; value: string; good?: boolean }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd className={good ? "good" : undefined}>{value}</dd>
    </div>
  );
}
