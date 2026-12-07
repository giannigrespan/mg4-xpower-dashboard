import { parseFlexibleDate, parseNumber, round } from "./format";
import type { DailyTemp, Trip } from "./types";

/** Capacità utile predefinita della MG4 per la stima dal SoC. La nominale resta 64 kWh. */
export const DEFAULT_USABLE_KWH = 61.7;

const KWH100_MIN = 8;
const KWH100_MAX = 40;

export function parseDurationMin(raw: string): number | null {
  const s = raw.trim().toLowerCase();
  if (!s) return null;
  if (/^\d+(\.\d+)?$/.test(s)) {
    const n = Number(s);
    if (n < 0 || n > 10000) return null;
    return Math.round(n);
  }
  const clock = s.match(/^(\d+):(\d{2})(?::(\d{2}))?$/);
  if (clock) return Number(clock[1]) * 60 + Number(clock[2]);
  let minutes = 0;
  let found = false;
  const days = s.match(/(\d+)\s*giorn/);
  const hours = s.match(/(\d+)\s*(?:h\b|ore|ora)/);
  const mins = s.match(/(\d+)\s*min/);
  if (days) {
    minutes += Number(days[1]) * 24 * 60;
    found = true;
  }
  if (hours) {
    minutes += Number(hours[1]) * 60;
    found = true;
  }
  if (mins) {
    minutes += Number(mins[1]);
    found = true;
  }
  return found ? minutes : null;
}

export function parsePlace(raw: string): { label: string; lat: number | null; lon: number | null } {
  const text = raw.replace(/\r/g, "").trim();
  const coord = text.match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)(?:\s*\n\s*\(([^)]*)\))?/);
  if (!coord) return { label: text.replace(/\s+/g, " ").slice(0, 160), lat: null, lon: null };
  const lat = Number(coord[1]);
  const lon = Number(coord[2]);
  const street = (coord[3] || "").trim();
  return {
    label: (street || `${coord[1]}, ${coord[2]}`).slice(0, 160),
    lat: Number.isFinite(lat) ? lat : null,
    lon: Number.isFinite(lon) ? lon : null,
  };
}

function normHeader(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** 0 e 0 nell'export ABRP significa SoC non letto, non batteria vuota. La risoluzione è 1/255. */
export function parseSoc(value: unknown): number | null {
  if (value === undefined || value === null || value === "") return null;
  const n = typeof value === "number" ? value : parseNumber(String(value).replace("%", ""));
  if (n === null) return null;
  const fraction = n > 1 && n <= 100 ? n / 100 : n;
  if (fraction < 0 || fraction > 1) return null;
  return fraction <= 1e-6 ? 0 : round(fraction, 6);
}

export function assessTrip(socStart: number | null, socEnd: number | null, km: number, usableKwh: number): { kwh: number | null; unreliable: boolean; reason: string } {
  const missing = socStart === null || socEnd === null || (socStart === 0 && socEnd === 0);
  if (missing) return { kwh: null, unreliable: true, reason: "SoC mancante" };
  const kwh = round(usableKwh * (socStart - socEnd), 2);
  if (km < 3) return { kwh, unreliable: true, reason: "Sotto 3 km" };
  if (socStart - socEnd <= 0 && km >= 5) return { kwh, unreliable: true, reason: "SoC fermo o in aumento" };
  const per100 = km > 0 ? (kwh / km) * 100 : null;
  if (per100 === null || per100 < KWH100_MIN || per100 > KWH100_MAX) {
    return { kwh, unreliable: true, reason: "Consumo fuori da 8–40 kWh/100 km" };
  }
  return { kwh, unreliable: false, reason: "" };
}

export function refreshTrip(trip: Trip, usableKwh: number): Trip {
  const estimate = assessTrip(trip.socStart, trip.socEnd, trip.km, usableKwh);
  return { ...trip, ...estimate };
}

export function sameTrip(a: Pick<Trip, "startedAt" | "km">, b: Pick<Trip, "startedAt" | "km">): boolean {
  return a.startedAt.slice(0, 16) === b.startedAt.slice(0, 16) && Math.abs(a.km - b.km) < 0.05;
}

function minutesBetween(start: string, end: string): number | null {
  const a = start.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  const b = end.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!a || !b) return null;
  const from = Date.UTC(+a[1], +a[2] - 1, +a[3], +a[4], +a[5]);
  const to = Date.UTC(+b[1], +b[2] - 1, +b[3], +b[4], +b[5]);
  const minutes = Math.round((to - from) / 60000);
  return minutes >= 0 && minutes < 10000 ? minutes : null;
}

export function buildTrip(input: unknown, usableKwh: number, id?: string): Trip | null {
  if (!input || typeof input !== "object") return null;
  const b = input as Record<string, unknown>;
  const startedAt = parseFlexibleDate(String(b.startedAt ?? b.inizio ?? b.data ?? ""));
  if (!startedAt) return null;
  const endedAt = parseFlexibleDate(String(b.endedAt ?? b.fine ?? "")) ?? "";
  const kmRaw = b.km ?? b.distanza;
  const kmNum = typeof kmRaw === "number" ? kmRaw : parseNumber(String(kmRaw ?? ""));
  if (kmNum === null || kmNum < 0 || kmNum > 2000) return null;
  const km = round(kmNum, 1);
  const durationRaw = b.durationMin ?? b.durataMinuti ?? b.durata;
  const parsedDuration = typeof durationRaw === "number" ? Math.round(durationRaw) : parseDurationMin(String(durationRaw ?? ""));
  const durationMin = parsedDuration ?? (endedAt ? minutesBetween(startedAt, endedAt) : null) ?? 0;
  const from = parsePlace(String(b.fromLabel ?? b.partenza ?? b.luogoPartenza ?? ""));
  const to = parsePlace(String(b.toLabel ?? b.arrivo ?? b.luogoArrivo ?? ""));
  const coord = (value: unknown, fallback: number | null) => {
    if (value === undefined || value === null || value === "") return fallback;
    const n = typeof value === "number" ? value : parseNumber(String(value));
    return n === null ? fallback : n;
  };
  let socStart = parseSoc(b.socStart ?? b.socPartenza);
  let socEnd = parseSoc(b.socEnd ?? b.socArrivo);
  if (socStart === 0 && socEnd === 0) {
    socStart = null;
    socEnd = null;
  }
  const estimate = assessTrip(socStart, socEnd, km, usableKwh);
  return {
    id: id || (typeof b.id === "string" && b.id.trim() ? b.id.trim().slice(0, 80) : crypto.randomUUID()),
    startedAt,
    endedAt,
    durationMin: durationMin > 0 ? durationMin : 0,
    km,
    fromLabel: from.label,
    toLabel: to.label,
    fromLat: coord(b.fromLat ?? b.latPartenza, from.lat),
    fromLon: coord(b.fromLon ?? b.lonPartenza, from.lon),
    toLat: coord(b.toLat ?? b.latArrivo, to.lat),
    toLon: coord(b.toLon ?? b.lonArrivo, to.lon),
    socStart,
    socEnd,
    ...estimate,
    source: "abrp",
    vehicle: String(b.vehicle ?? b.veicolo ?? "").trim().slice(0, 80),
  };
}

export function fillTrip(current: Trip, incoming: Trip, usableKwh: number): Trip {
  const socStart = current.socStart ?? incoming.socStart;
  const socEnd = current.socEnd ?? incoming.socEnd;
  const merged: Trip = {
    ...current,
    endedAt: current.endedAt || incoming.endedAt,
    durationMin: current.durationMin || incoming.durationMin,
    fromLabel: current.fromLabel || incoming.fromLabel,
    toLabel: current.toLabel || incoming.toLabel,
    fromLat: current.fromLat ?? incoming.fromLat,
    fromLon: current.fromLon ?? incoming.fromLon,
    toLat: current.toLat ?? incoming.toLat,
    toLon: current.toLon ?? incoming.toLon,
    socStart,
    socEnd,
    vehicle: current.vehicle || incoming.vehicle,
    kwh: current.kwh,
    unreliable: current.unreliable,
    reason: current.reason,
  };
  return refreshTrip(merged, usableKwh);
}

function columnIndex(headers: string[], test: (header: string) => boolean): number {
  return headers.findIndex(test);
}

export function importAbrpRows(rows: string[][], usableKwh = DEFAULT_USABLE_KWH): { trips: Trip[]; skipped: number; errors: string[] } {
  const trips: Trip[] = [];
  const errors: string[] = [];
  let skipped = 0;
  const headerIndex = rows.findIndex((row) => {
    const headers = row.map(normHeader);
    return headers.some((header) => header.includes("attivita")) && headers.some((header) => header.includes("inizio"));
  });
  if (headerIndex < 0) return { trips, skipped: rows.length, errors: ["Intestazione ABRP non trovata."] };
  const headers = rows[headerIndex].map(normHeader);
  const col = {
    activity: columnIndex(headers, (header) => header.includes("attivita")),
    start: columnIndex(headers, (header) => header.includes("inizio")),
    end: columnIndex(headers, (header) => header.includes("fine") && !header.includes("soc")),
    duration: columnIndex(headers, (header) => header.includes("durata")),
    km: columnIndex(headers, (header) => header.includes("distanza")),
    from: columnIndex(headers, (header) => header.includes("luogo") && header.includes("partenza")),
    to: columnIndex(headers, (header) => header.includes("luogo") && header.includes("arrivo")),
    socStart: columnIndex(headers, (header) => header.includes("soc") && header.includes("partenza")),
    socEnd: columnIndex(headers, (header) => header.includes("soc") && header.includes("arrivo")),
    vehicle: columnIndex(headers, (header) => header.includes("veicolo")),
  };
  const cell = (row: string[], index: number) => (index >= 0 ? row[index] ?? "" : "");
  for (const row of rows.slice(headerIndex + 1)) {
    const activity = normHeader(cell(row, col.activity));
    if (!activity) continue;
    if (activity !== "guida") {
      skipped++;
      continue;
    }
    const trip = buildTrip(
      {
        inizio: cell(row, col.start),
        fine: cell(row, col.end),
        durata: cell(row, col.duration),
        km: cell(row, col.km),
        partenza: cell(row, col.from),
        arrivo: cell(row, col.to),
        socPartenza: cell(row, col.socStart),
        socArrivo: cell(row, col.socEnd),
        veicolo: cell(row, col.vehicle),
      },
      usableKwh,
    );
    if (!trip) {
      skipped++;
      if (errors.length < 8) errors.push(`Riga guida non valida: ${cell(row, col.start) || "senza data"}`);
      continue;
    }
    trips.push(trip);
  }
  return { trips, skipped, errors };
}

export type TripStats = {
  trips: number;
  km: number;
  avgKmh: number | null;
  kwh100: number | null;
  reliable: number;
  reliableKm: number;
  reliableKwh: number;
};

export function tripStats(trips: Trip[]): TripStats {
  const km = trips.reduce((sum, trip) => sum + trip.km, 0);
  const minutes = trips.reduce((sum, trip) => sum + (trip.durationMin > 0 ? trip.durationMin : 0), 0);
  const reliable = trips.filter((trip) => !trip.unreliable && trip.kwh !== null && trip.km > 0);
  const reliableKm = reliable.reduce((sum, trip) => sum + trip.km, 0);
  const reliableKwh = reliable.reduce((sum, trip) => sum + (trip.kwh ?? 0), 0);
  return {
    trips: trips.length,
    km: round(km, 1),
    avgKmh: minutes > 0 ? round(km / (minutes / 60), 1) : null,
    kwh100: reliableKm > 0 ? round((reliableKwh / reliableKm) * 100, 1) : null,
    reliable: reliable.length,
    reliableKm: round(reliableKm, 1),
    reliableKwh: round(reliableKwh, 1),
  };
}

export const LENGTH_BUCKETS: { label: string; match: (km: number) => boolean }[] = [
  { label: "< 10 km", match: (km) => km < 10 },
  { label: "10–30 km", match: (km) => km >= 10 && km < 30 },
  { label: "30–60 km", match: (km) => km >= 30 && km <= 60 },
  { label: "> 60 km", match: (km) => km > 60 },
];

export function consumptionByLength(trips: Trip[]): { label: string; trips: number; km: number; kwh100: number | null }[] {
  return LENGTH_BUCKETS.map((bucket) => {
    const stats = tripStats(trips.filter((trip) => !trip.unreliable && bucket.match(trip.km)));
    return { label: bucket.label, trips: stats.trips, km: stats.km, kwh100: stats.kwh100 };
  });
}

export function consumptionByTemperature(trips: Trip[], temps: DailyTemp[]): { label: string; from: number; trips: number; km: number; kwh100: number | null }[] {
  const byDate = new Map(temps.map((item) => [item.date, item.c]));
  const groups = new Map<number, Trip[]>();
  for (const trip of trips) {
    if (trip.unreliable || trip.kwh === null) continue;
    const temp = byDate.get(trip.startedAt.slice(0, 10));
    if (temp === undefined) continue;
    const from = Math.floor(temp / 5) * 5;
    const list = groups.get(from) ?? [];
    list.push(trip);
    groups.set(from, list);
  }
  return [...groups.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([from, group]) => {
      const stats = tripStats(group);
      return { label: `${from}–${from + 5} °C`, from, trips: stats.trips, km: stats.km, kwh100: stats.kwh100 };
    });
}
