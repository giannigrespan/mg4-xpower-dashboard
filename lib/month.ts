import { formatMonth, round } from "./format";
import { buildMonthRow, monthlyRows, withDistances, type MonthlyRow } from "./stats";
import { tripStats, type TripStats } from "./trips";
import type { Bill, Charge, DailyTemp, LegacyMonth, MoneyEntry, Store, Trip, WallboxSession } from "./types";

const MONTH_RE = /^(\d{4})-(\d{2})$/;

export function isMonthKey(value: string): boolean {
  const match = value.match(MONTH_RE);
  if (!match) return false;
  const month = Number(match[2]);
  return month >= 1 && month <= 12;
}

export function shiftMonth(month: string, delta: number): string | null {
  if (!isMonthKey(month) || !Number.isInteger(delta)) return null;
  const [year, mon] = month.split("-").map(Number);
  const index = year * 12 + (mon - 1) + delta;
  const nextYear = Math.floor(index / 12);
  const nextMonth = (index % 12) + 1;
  if (nextYear < 1 || nextYear > 9999) return null;
  return `${String(nextYear).padStart(4, "0")}-${String(nextMonth).padStart(2, "0")}`;
}

export type FigureKey = "km" | "kwh" | "kwh100" | "kmPerKwh" | "cost" | "euroPerKm" | "freeKwh" | "billEur" | "sessions" | "temp";

export type MonthFigures = {
  km: number;
  kwh: number;
  kwh100: number | null;
  kmPerKwh: number | null;
  cost: number;
  euroPerKm: number | null;
  freeKwh: number;
  billEur: number | null;
  provisional: boolean;
  sessions: number;
  temp: number | null;
  /** registro = ricariche in archivio; storico = dashboard precedente, perché il mese è vuoto. */
  source: "registro" | "storico";
};

export type FigureDelta = {
  key: FigureKey;
  current: number | null;
  other: number | null;
  delta: number | null;
};

const FIGURE_KEYS: FigureKey[] = ["km", "kwh", "kwh100", "kmPerKwh", "cost", "euroPerKm", "freeKwh", "billEur", "sessions", "temp"];

const DELTA_DIGITS: Record<FigureKey, number> = {
  km: 1,
  kwh: 1,
  kwh100: 1,
  kmPerKwh: 2,
  cost: 2,
  euroPerKm: 3,
  freeKwh: 1,
  billEur: 2,
  sessions: 0,
  temp: 1,
};

export function rowHasActivity(row: MonthlyRow): boolean {
  return row.count > 0 || row.wallboxSessions > 0 || row.billEur !== null || row.km > 0 || row.kwh > 0 || row.cost > 0;
}

function figuresFromRow(row: MonthlyRow): MonthFigures {
  return {
    km: row.km,
    kwh: row.kwh,
    kwh100: row.kwh100,
    kmPerKwh: row.kmPerKwh,
    cost: row.cost,
    euroPerKm: row.euroPerKm,
    freeKwh: row.freeKwh,
    billEur: row.billEur,
    provisional: row.provisional,
    sessions: row.sessions,
    temp: row.temp,
    source: "registro",
  };
}

/**
 * Il mese è nello storico della home con gli zeri, perché non ci sono ricariche.
 * Nel dettaglio si mostrano i numeri salvati dalla dashboard precedente.
 * La temperatura di Treviso, se c'è, resta quella della lista.
 */
function figuresFromLegacy(legacy: LegacyMonth, treviso: number | null): MonthFigures {
  return {
    km: legacy.km,
    kwh: legacy.kwh,
    kwh100: legacy.kwh100,
    kmPerKwh: legacy.kwh > 0 ? round(legacy.km / legacy.kwh, 2) : null,
    cost: legacy.costEur,
    euroPerKm: legacy.euroPerKm,
    freeKwh: legacy.freeKwh,
    billEur: legacy.billEur,
    provisional: legacy.provisional,
    sessions: legacy.sessions,
    temp: treviso ?? legacy.tempC,
    source: "storico",
  };
}

export function monthFigures(row: MonthlyRow, legacy: LegacyMonth | null): MonthFigures {
  if (rowHasActivity(row) || !legacy) return figuresFromRow(row);
  return figuresFromLegacy(legacy, row.temp);
}

export function figureDeltas(current: MonthFigures, other: MonthFigures): FigureDelta[] {
  return FIGURE_KEYS.map((key) => {
    const left = current[key];
    const right = other[key];
    const delta = left === null || right === null ? null : round(left - right, DELTA_DIGITS[key]);
    return { key, current: left, other: right, delta };
  });
}

export type MonthChargeLine = {
  id: string;
  at: string;
  km: number;
  odometerKm: number;
  kwh: number;
  pricePerKwh: number;
  totalEur: number;
  place: string;
  location: Charge["location"];
  free: boolean;
  notes: string;
};

export type MonthTripLine = {
  id: string;
  startedAt: string;
  km: number;
  kwh: number | null;
  kwh100: number | null;
  temp: number | null;
  unreliable: boolean;
  fromLabel: string;
  toLabel: string;
};

export type MonthDayPoint = {
  date: string;
  temp: number | null;
  km: number;
  kwh: number | null;
  kwh100: number | null;
  trips: number;
};

function tripPer100(trip: Trip): number | null {
  if (trip.unreliable || trip.kwh === null || trip.km <= 0) return null;
  return round((trip.kwh / trip.km) * 100, 1);
}

export function daysOfMonth(trips: Trip[], temps: DailyTemp[], month: string): MonthDayPoint[] {
  const inMonth = trips.filter((trip) => trip.startedAt.slice(0, 7) === month);
  const tempByDate = new Map(temps.filter((item) => item.date.slice(0, 7) === month).map((item) => [item.date, item.c]));
  const tripsByDate = new Map<string, Trip[]>();
  for (const trip of inMonth) {
    const date = trip.startedAt.slice(0, 10);
    if (date.slice(0, 7) !== month) continue;
    const list = tripsByDate.get(date) ?? [];
    list.push(trip);
    tripsByDate.set(date, list);
  }
  const dates = new Set<string>([...tempByDate.keys(), ...tripsByDate.keys()]);
  return [...dates]
    .filter((date) => /^\d{4}-\d{2}-\d{2}$/.test(date))
    .sort()
    .map((date) => {
      const dayTrips = tripsByDate.get(date) ?? [];
      const reliable = dayTrips.filter((trip) => tripPer100(trip) !== null);
      const reliableKm = reliable.reduce((sum, trip) => sum + trip.km, 0);
      const reliableKwh = reliable.reduce((sum, trip) => sum + (trip.kwh ?? 0), 0);
      return {
        date,
        temp: tempByDate.get(date) ?? null,
        km: round(dayTrips.reduce((sum, trip) => sum + trip.km, 0), 1),
        kwh: reliable.length ? round(reliableKwh, 2) : null,
        kwh100: reliableKm > 0 ? round((reliableKwh / reliableKm) * 100, 1) : null,
        trips: dayTrips.length,
      };
    });
}

export type MonthSide = {
  month: string;
  label: string;
  figures: MonthFigures;
  deltas: FigureDelta[];
};

export type MonthDetail = {
  valid: true;
  month: string;
  label: string;
  known: boolean;
  row: MonthlyRow;
  figures: MonthFigures;
  legacy: LegacyMonth | null;
  legacyIsPrimary: boolean;
  charges: MonthChargeLine[];
  trips: MonthTripLine[];
  tripAggregate: TripStats;
  days: MonthDayPoint[];
  /** Giorni con consumo affidabile, da mettere sul grafico se c'è anche la temperatura. */
  chartDays: MonthDayPoint[];
  bills: Bill[];
  expenses: MoneyEntry[];
  maintenance: MoneyEntry[];
  wallbox: WallboxSession[];
  previous: MonthSide | null;
  yearAgo: MonthSide | null;
  prevKnown: string | null;
  nextKnown: string | null;
};

export type InvalidMonth = { valid: false; month: string };

function sideOf(byMonth: Map<string, MonthlyRow>, store: Store, month: string | null, current: MonthFigures): MonthSide | null {
  if (!month) return null;
  const row = byMonth.get(month);
  if (!row) return null;
  const legacy = store.legacyMonths.find((item) => item.month === month) ?? null;
  const figures = monthFigures(row, legacy);
  return { month, label: formatMonth(month), figures, deltas: figureDeltas(current, figures) };
}

function neighbors(rows: MonthlyRow[], month: string): { prevKnown: string | null; nextKnown: string | null } {
  const index = rows.findIndex((row) => row.month === month);
  if (index >= 0) {
    return {
      prevKnown: index > 0 ? rows[index - 1].month : null,
      nextKnown: index < rows.length - 1 ? rows[index + 1].month : null,
    };
  }
  let prevKnown: string | null = null;
  let nextKnown: string | null = null;
  for (const row of rows) {
    if (row.month < month) prevKnown = row.month;
    if (row.month > month && nextKnown === null) nextKnown = row.month;
  }
  return { prevKnown, nextKnown };
}

export function monthDetail(store: Store, month: string): MonthDetail | InvalidMonth {
  if (!isMonthKey(month)) return { valid: false, month };
  const rows = monthlyRows(store);
  const byMonth = new Map(rows.map((row) => [row.month, row]));
  const row = byMonth.get(month) ?? buildMonthRow(store, month);
  const legacy = store.legacyMonths.find((item) => item.month === month) ?? null;
  const figures = monthFigures(row, legacy);
  const tempByDate = new Map(store.dailyTemps.map((item) => [item.date, item.c]));
  const charges = withDistances(store.charges)
    .filter((charge) => charge.at.slice(0, 7) === month)
    .sort((a, b) => b.at.localeCompare(a.at) || b.odometerKm - a.odometerKm)
    .map((charge) => ({
      id: charge.id,
      at: charge.at,
      km: charge.km,
      odometerKm: charge.odometerKm,
      kwh: charge.kwh,
      pricePerKwh: charge.pricePerKwh,
      totalEur: charge.totalEur,
      place: charge.place,
      location: charge.location,
      free: charge.pricePerKwh === 0,
      notes: charge.notes,
    }));
  const monthTrips = store.trips.filter((trip) => trip.startedAt.slice(0, 7) === month);
  const trips = [...monthTrips]
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
    .map((trip) => ({
      id: trip.id,
      startedAt: trip.startedAt,
      km: trip.km,
      kwh: trip.kwh,
      kwh100: tripPer100(trip),
      temp: tempByDate.get(trip.startedAt.slice(0, 10)) ?? null,
      unreliable: trip.unreliable,
      fromLabel: trip.fromLabel,
      toLabel: trip.toLabel,
    }));
  const days = daysOfMonth(store.trips, store.dailyTemps, month);
  const { prevKnown, nextKnown } = neighbors(rows, month);
  return {
    valid: true,
    month,
    label: formatMonth(month),
    known: byMonth.has(month),
    row,
    figures,
    legacy,
    legacyIsPrimary: figures.source === "storico",
    charges,
    trips,
    tripAggregate: tripStats(monthTrips),
    days,
    chartDays: days.filter((day) => day.kwh100 !== null),
    bills: store.bills.filter((bill) => bill.month === month),
    expenses: store.expenses.filter((item) => item.at.slice(0, 7) === month).sort((a, b) => b.at.localeCompare(a.at)),
    maintenance: store.maintenance.filter((item) => item.at.slice(0, 7) === month).sort((a, b) => b.at.localeCompare(a.at)),
    wallbox: store.wallbox.filter((item) => item.startedAt.slice(0, 7) === month).sort((a, b) => b.startedAt.localeCompare(a.startedAt)),
    previous: sideOf(byMonth, store, shiftMonth(month, -1), figures),
    yearAgo: sideOf(byMonth, store, shiftMonth(month, -12), figures),
    prevKnown,
    nextKnown,
  };
}
