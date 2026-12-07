import { addDays, romeToday, round } from "./format";
import type { DailyTemp, Store } from "./types";

/** Centro di Treviso. Open-Meteo aggancia il punto di griglia più vicino. */
export const TREVISO = { latitude: 45.6669, longitude: 12.2431, name: "Treviso" };

/**
 * ARPAV pubblica i bollettini come pagine HTML, senza un archivio JSON
 * delle medie giornaliere richiamabile da una funzione. Open-Meteo Archive
 * redistribuisce la rianalisi ERA5 di ECMWF, gratuita e senza chiave.
 * I giorni che l'archivio non ha ancora chiuso si completano con il servizio forecast.
 */
export const WEATHER_CREDIT =
  "Temperatura media giornaliera di Treviso (45,667 N, 12,243 E), Open-Meteo Archive su rianalisi ERA5. I giorni più recenti, se mancano nell'archivio, arrivano da Open-Meteo Forecast.";

export function tempForDate(store: Store, at: string): number | null {
  const date = at.slice(0, 10);
  const found = store.dailyTemps.find((item) => item.date === date);
  return found ? found.c : null;
}

export function monthAutoTemp(store: Store, month: string): number | null {
  const days = store.dailyTemps.filter((item) => item.date.startsWith(month));
  if (!days.length) return null;
  const sum = days.reduce((total, item) => total + item.c, 0);
  return round(sum / days.length, 1);
}

/** La correzione manuale del mese vince sulla media calcolata. */
export function monthTemp(store: Store, month: string): { c: number | null; manual: boolean } {
  const meta = store.months.find((item) => item.month === month);
  if (meta?.manual && meta.avgTempC !== null && meta.avgTempC !== undefined) {
    return { c: meta.avgTempC, manual: true };
  }
  const auto = monthAutoTemp(store, month);
  if (auto !== null) return { c: auto, manual: false };
  if (meta && meta.avgTempC !== null && meta.avgTempC !== undefined && meta.manual !== false) {
    return { c: meta.avgTempC, manual: true };
  }
  return { c: null, manual: false };
}

export function neededRange(store: Store, today = romeToday()): { start: string; end: string } | null {
  const dates = [
    ...store.charges.map((charge) => charge.at.slice(0, 10)),
    ...store.trips.map((trip) => trip.startedAt.slice(0, 10)),
  ].filter((date) => /^\d{4}-\d{2}-\d{2}$/.test(date));
  if (!dates.length) return null;
  const start = dates.reduce((min, date) => (date < min ? date : min));
  if (start > today) return null;
  const have = new Set(store.dailyTemps.map((item) => item.date));
  let hole = false;
  for (let date = start; date <= today; date = addDays(date, 1)) {
    if (!have.has(date)) {
      hole = true;
      break;
    }
  }
  if (!hole && store.tempSyncedOn === today) return null;
  if (!hole) return { start: addDays(today, -2), end: today };
  return { start, end: today };
}

export function mergeDailyTemps(existing: DailyTemp[], incoming: DailyTemp[], today = romeToday()): DailyTemp[] {
  const map = new Map(existing.map((item) => [item.date, item.c]));
  const refreshFrom = addDays(today, -1);
  for (const item of incoming) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(item.date) || !Number.isFinite(item.c)) continue;
    if (!map.has(item.date) || item.date >= refreshFrom) map.set(item.date, round(item.c, 1));
  }
  return [...map.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, c]) => ({ date, c }));
}

type MeteoPayload = {
  daily?: { time?: string[]; temperature_2m_mean?: Array<number | null> };
  reason?: string;
};

async function readDaily(url: URL): Promise<DailyTemp[]> {
  const response = await fetch(url, { signal: AbortSignal.timeout(8000), cache: "no-store" });
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(detail.slice(0, 180) || `Meteo ${response.status}`);
  }
  const body = (await response.json()) as MeteoPayload;
  const time = body.daily?.time ?? [];
  const values = body.daily?.temperature_2m_mean ?? [];
  const rows: DailyTemp[] = [];
  for (let i = 0; i < time.length; i++) {
    const c = values[i];
    if (typeof c === "number" && Number.isFinite(c)) rows.push({ date: time[i], c: round(c, 1) });
  }
  return rows;
}

export async function fetchTrevisoDaily(start: string, end: string): Promise<DailyTemp[]> {
  const archive = new URL("https://archive-api.open-meteo.com/v1/archive");
  archive.searchParams.set("latitude", String(TREVISO.latitude));
  archive.searchParams.set("longitude", String(TREVISO.longitude));
  archive.searchParams.set("start_date", start);
  archive.searchParams.set("end_date", end);
  archive.searchParams.set("daily", "temperature_2m_mean");
  archive.searchParams.set("timezone", "Europe/Rome");

  let rows: DailyTemp[] = [];
  let archiveError = "";
  try {
    rows = await readDaily(archive);
  } catch (error) {
    archiveError = error instanceof Error ? error.message : "archivio non disponibile";
  }

  const got = new Set(rows.map((item) => item.date));
  let missing = false;
  for (let date = start; date <= end; date = addDays(date, 1)) {
    if (!got.has(date)) {
      missing = true;
      break;
    }
  }
  if (!missing) return rows;

  const forecast = new URL("https://api.open-meteo.com/v1/forecast");
  forecast.searchParams.set("latitude", String(TREVISO.latitude));
  forecast.searchParams.set("longitude", String(TREVISO.longitude));
  forecast.searchParams.set("daily", "temperature_2m_mean");
  forecast.searchParams.set("timezone", "Europe/Rome");
  forecast.searchParams.set("past_days", "92");
  forecast.searchParams.set("forecast_days", "1");
  try {
    const recent = await readDaily(forecast);
    const merged = new Map(rows.map((item) => [item.date, item]));
    for (const item of recent) {
      if (item.date >= start && item.date <= end && !merged.has(item.date)) merged.set(item.date, item);
    }
    rows = [...merged.values()].sort((a, b) => a.date.localeCompare(b.date));
  } catch (error) {
    if (!rows.length) {
      const message = error instanceof Error ? error.message : "previsione non disponibile";
      throw new Error(archiveError || message);
    }
  }
  if (!rows.length && archiveError) throw new Error(archiveError);
  return rows;
}

export async function ensureTemperatures(store: Store, today = romeToday()): Promise<{ store: Store; added: number; error?: string }> {
  const range = neededRange(store, today);
  if (!range) return { store, added: 0 };
  try {
    const incoming = await fetchTrevisoDaily(range.start, range.end);
    const dailyTemps = mergeDailyTemps(store.dailyTemps, incoming, today);
    const changed = dailyTemps.length !== store.dailyTemps.length || dailyTemps.some((item, index) => item.date !== store.dailyTemps[index]?.date || item.c !== store.dailyTemps[index]?.c);
    if (!changed && store.tempSyncedOn === today) return { store, added: 0 };
    const added = Math.max(0, dailyTemps.length - store.dailyTemps.length);
    return {
      store: { ...store, dailyTemps, tempSyncedOn: today, updatedAt: new Date().toISOString() },
      added,
    };
  } catch (error) {
    return { store, added: 0, error: error instanceof Error ? error.message : "Temperatura non aggiornata." };
  }
}
