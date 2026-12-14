import { addDays, formatDay, formatKm, formatMonth, formatMonthShort, romeToday, round } from "./format";
import type { Charge, Store } from "./types";
import { monthTemp } from "./weather";

export type EnrichedCharge = Charge & { km: number };

export function withDistances(charges: Charge[]): EnrichedCharge[] {
  const sorted = [...charges].sort((a, b) => a.at.localeCompare(b.at) || a.odometerKm - b.odometerKm);
  let prev: number | null = null;
  return sorted.map((charge) => {
    let km = 0;
    if (prev !== null && charge.odometerKm > prev) km = round(charge.odometerKm - prev, 1);
    else if (charge.distanceKm && charge.distanceKm > 0) km = charge.distanceKm;
    if (charge.odometerKm > 0) prev = charge.odometerKm;
    return { ...charge, km };
  });
}

export type PeriodStats = {
  km: number;
  kwh: number;
  cost: number;
  freeKwh: number;
  kmPerKwh: number | null;
  euroPerKm: number | null;
  kwh100: number | null;
  count: number;
  homeKwh: number;
  publicKwh: number;
};

export function periodStats(charges: EnrichedCharge[]): PeriodStats {
  const km = round(charges.reduce((sum, c) => sum + c.km, 0), 1);
  const kwh = round(charges.reduce((sum, c) => sum + c.kwh, 0), 1);
  const cost = round(charges.reduce((sum, c) => sum + c.totalEur, 0), 2);
  const freeKwh = round(charges.filter((c) => c.pricePerKwh === 0).reduce((sum, c) => sum + c.kwh, 0), 1);
  const homeKwh = round(charges.filter((c) => c.location === "casa").reduce((sum, c) => sum + c.kwh, 0), 1);
  const publicKwh = round(charges.filter((c) => c.location === "pubblica").reduce((sum, c) => sum + c.kwh, 0), 1);
  return {
    km,
    kwh,
    cost,
    freeKwh,
    homeKwh,
    publicKwh,
    kmPerKwh: kwh > 0 ? round(km / kwh, 2) : null,
    euroPerKm: km > 0 ? round(cost / km, 3) : null,
    kwh100: km > 0 ? round((kwh / km) * 100, 1) : null,
    count: charges.length,
  };
}

export type MonthlyRow = PeriodStats & {
  month: string;
  label: string;
  shortLabel: string;
  wallboxKwh: number;
  wallboxSessions: number;
  billEur: number | null;
  billKwh: number | null;
  provisional: boolean;
  source: string;
  sessions: number;
  temp: number | null;
  tempManual: boolean;
  legacySessions: number | null;
};

export function buildMonthRow(store: Store, month: string, enriched?: EnrichedCharge[]): MonthlyRow {
  const chargesAll = enriched ?? withDistances(store.charges);
  const charges = chargesAll.filter((c) => c.at.startsWith(month));
  const stats = periodStats(charges);
  const sessions = store.wallbox.filter((w) => w.startedAt.startsWith(month));
  const wallboxKwh = round(sessions.reduce((sum, w) => sum + w.kwh, 0), 1);
  const bill = store.bills.find((b) => b.month === month) ?? null;
  const temp = monthTemp(store, month);
  const legacy = store.legacyMonths.find((item) => item.month === month);
  let source = "Registro";
  if (sessions.length && charges.length) source = "Wallbox + registro";
  else if (sessions.length) source = "Wallbox";
  return {
    month,
    label: formatMonth(month),
    shortLabel: formatMonthShort(month),
    ...stats,
    wallboxKwh,
    wallboxSessions: sessions.length,
    billEur: bill ? bill.totalEur : null,
    billKwh: bill ? bill.totalKwh : null,
    provisional: Boolean(bill?.provisional),
    source,
    sessions: sessions.length || charges.length,
    temp: temp.c,
    tempManual: temp.manual,
    legacySessions: legacy ? legacy.sessions : null,
  };
}

export function monthlyRows(store: Store): MonthlyRow[] {
  const enriched = withDistances(store.charges);
  const months = new Set<string>();
  for (const c of enriched) months.add(c.at.slice(0, 7));
  for (const w of store.wallbox) if (w.startedAt) months.add(w.startedAt.slice(0, 7));
  for (const b of store.bills) months.add(b.month);
  for (const m of store.months) months.add(m.month);
  for (const m of store.legacyMonths) months.add(m.month);

  return [...months]
    .filter((month) => /^\d{4}-\d{2}$/.test(month))
    .sort()
    .map((month) => buildMonthRow(store, month, enriched));
}

export function dashboardTotals(store: Store) {
  const stats = periodStats(withDistances(store.charges));
  const billEur = round(store.bills.reduce((sum, b) => sum + b.totalEur, 0), 2);
  const wallboxKwh = round(store.wallbox.reduce((sum, w) => sum + w.kwh, 0), 1);
  const efficiency =
    wallboxKwh > 0 && stats.homeKwh > 0 ? round(Math.min(150, (stats.homeKwh / wallboxKwh) * 100), 1) : null;
  return {
    stats,
    billEur,
    wallboxKwh,
    efficiency,
    wallboxSessions: store.wallbox.length,
    months: monthlyRows(store).length,
  };
}

export type ReminderView = { overdue: boolean; text: string };

export function reminderStatus(store: Store, today = romeToday()): ReminderView | null {
  if (!store.reminder.enabled) return null;
  const sorted = [...store.charges].sort((a, b) => a.at.localeCompare(b.at));
  const last = sorted[sorted.length - 1];
  if (!last) return { overdue: false, text: "Promemoria attivo, ma non c'è ancora una ricarica." };
  const parts: string[] = [];
  let overdue = false;
  if (store.reminder.everyDays) {
    const due = addDays(last.at.slice(0, 10), store.reminder.everyDays);
    if (today >= due) {
      overdue = true;
      parts.push(`Ricarica prevista il ${formatDay(due)}: sono passati almeno ${store.reminder.everyDays} giorni.`);
    } else {
      parts.push(`Prossima ricarica intorno al ${formatDay(due)}.`);
    }
  }
  if (store.reminder.everyKm) {
    const target = Math.round(last.odometerKm + store.reminder.everyKm);
    parts.push(`Obiettivo odometro ${formatKm(target)} km.`);
  }
  if (!parts.length) return null;
  return { overdue, text: parts.join(" ") };
}
