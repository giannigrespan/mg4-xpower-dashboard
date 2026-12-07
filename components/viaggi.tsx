"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { formatKm, formatMonth, formatNum, formatWhen } from "@/lib/format";
import { consumptionByLength, consumptionByTemperature, tripStats } from "@/lib/trips";
import { useStore } from "./store";

const BucketChart = dynamic(() => import("./charts").then((mod) => mod.BucketChart), { ssr: false });

export function ViaggiPage() {
  const { store, loading, error } = useStore();
  const [month, setMonth] = useState("ultimo");
  if (loading) return <p className="muted">Carico i viaggi…</p>;
  if (!store) return error ? null : <p className="muted">Nessun dato.</p>;
  const months = [...new Set(store.trips.map((trip) => trip.startedAt.slice(0, 7)))].sort().reverse();
  const selected = month === "ultimo" ? months[0] ?? "tutti" : month;
  const filtered = selected === "tutti" ? store.trips : store.trips.filter((trip) => trip.startedAt.startsWith(selected));
  const ordered = [...filtered].sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  const stats = tripStats(filtered);
  const lengths = consumptionByLength(filtered);
  const temperatures = consumptionByTemperature(filtered, store.dailyTemps);

  return (
    <div className="stack">
      <section className="card stack">
        <h2>Viaggi ABRP</h2>
        <p className="muted">
          Stima: (SoC di partenza − SoC di arrivo) × {formatNum(store.vehicle.usableKwh, 1)} kWh utili. Non entrano nelle medie i tragitti con SoC mancante, senza calo di SoC su almeno 5 km, sotto 3 km, o fuori da 8–40 kWh/100 km.
        </p>
        <label className="field">
          <span className="label">Mese</span>
          <select className="input" value={selected} onChange={(event) => setMonth(event.target.value)} aria-label="Mese">
            <option value="tutti">Tutti i mesi</option>
            {months.map((item) => (
              <option key={item} value={item}>{formatMonth(item)}</option>
            ))}
          </select>
        </label>
      </section>
      {!store.trips.length ? (
        <section className="card">
          <h2>Ancora nessun viaggio</h2>
          <p className="muted">Esporta da ABRP «Drive & charge history» e caricalo in Dati, oppure invia l'elenco a POST /api/v1/importa nel campo viaggi. Le righe Ricarica di quell'export si ignorano.</p>
        </section>
      ) : (
        <>
          <section className="kpi-grid" aria-label="Viaggi del periodo">
            <article className="kpi">
              <span>Km</span>
              <strong>{formatKm(stats.km)}</strong>
              <em>{stats.trips} tragitti</em>
            </article>
            <article className="kpi">
              <span>Velocità media</span>
              <strong>{stats.avgKmh === null ? "—" : formatNum(stats.avgKmh, 0)}</strong>
              <em>km/h</em>
            </article>
            <article className="kpi">
              <span>kWh / 100 km</span>
              <strong>{stats.kwh100 === null ? "—" : formatNum(stats.kwh100, 1)}</strong>
              <em>{stats.reliable} affidabili</em>
            </article>
            <article className="kpi">
              <span>kWh stimati</span>
              <strong>{formatNum(stats.reliableKwh, 1)}</strong>
              <em>solo affidabili</em>
            </article>
          </section>
          <BucketChart title="Consumo per lunghezza" labels={lengths.map((item) => item.label)} values={lengths.map((item) => item.kwh100)} />
          <section className="card">
            <h2>Per lunghezza</h2>
            <ul className="muted">
              {lengths.map((item) => (
                <li key={item.label}>
                  {item.label}: {item.trips} affidabili, {formatKm(item.km)} km, {item.kwh100 === null ? "—" : `${formatNum(item.kwh100, 1)} kWh/100 km`}
                </li>
              ))}
            </ul>
          </section>
          {temperatures.length ? (
            <BucketChart title="Consumo e temperatura a Treviso" labels={temperatures.map((item) => item.label)} values={temperatures.map((item) => item.kwh100)} />
          ) : (
            <p className="muted">Il grafico con la temperatura usa le medie giornaliere di Treviso già in archivio. Compare quando un tragitto affidabile ha il giorno corrispondente.</p>
          )}
          <section className="stack">
            <h2>Elenco</h2>
            {ordered.map((trip) => {
              const speed = trip.durationMin > 0 ? trip.km / (trip.durationMin / 60) : null;
              const per100 = !trip.unreliable && trip.kwh !== null && trip.km > 0 ? (trip.kwh / trip.km) * 100 : null;
              return (
                <article className="card" key={trip.id}>
                  <div className="spread">
                    <h3>{formatWhen(trip.startedAt)}</h3>
                    <span className={trip.unreliable ? "pill" : "pill good"}>{trip.unreliable ? "Non affidabile" : "Affidabile"}</span>
                  </div>
                  <p>{trip.fromLabel || "Partenza"} → {trip.toLabel || "Arrivo"}</p>
                  <dl className="facts">
                    <div><dt>Km</dt><dd>{formatKm(trip.km)}</dd></div>
                    <div><dt>Durata</dt><dd>{trip.durationMin ? `${trip.durationMin} min` : "—"}</dd></div>
                    <div><dt>km/h</dt><dd>{speed === null ? "—" : formatNum(speed, 0)}</dd></div>
                    <div><dt>SoC</dt><dd>{trip.socStart === null || trip.socEnd === null ? "—" : `${formatNum(trip.socStart * 100, 0)}% → ${formatNum(trip.socEnd * 100, 0)}%`}</dd></div>
                    <div><dt>kWh</dt><dd>{trip.kwh === null ? "—" : formatNum(trip.kwh, 1)}</dd></div>
                    <div><dt>kWh/100</dt><dd>{per100 === null ? "—" : formatNum(per100, 1)}</dd></div>
                  </dl>
                  {trip.reason ? <p className="hint">{trip.reason}</p> : null}
                </article>
              );
            })}
          </section>
        </>
      )}
    </div>
  );
}
