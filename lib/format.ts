/** Date e numeri sempre in italiano, con l'ora di parete (Europe/Rome) non spostata dal fuso del server. */

export function round(n: number, digits: number): number {
  const p = 10 ** digits;
  return Math.round((n + Number.EPSILON) * p) / p;
}

export function parseNumber(raw: string): number | null {
  let s = raw.trim().replace(/\s/g, "").replace(/€/g, "").replace(/eur/gi, "");
  s = s.replace(/km\/kwh|kwh|%|km/gi, "").trim();
  if (!s || s === "-" || s === ".") return null;
  if (s.includes(",") && s.includes(".")) {
    if (s.lastIndexOf(",") > s.lastIndexOf(".")) s = s.replace(/\./g, "").replace(",", ".");
    else s = s.replace(/,/g, "");
  } else if (s.includes(",")) {
    s = s.replace(",", ".");
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function romeNow(date = new Date()): string {
  const datePart = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Rome",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
  const timePart = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Rome",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
  const [hh, mm] = timePart.split(":");
  return `${datePart}T${hh.padStart(2, "0")}:${mm.padStart(2, "0")}`;
}

export function romeToday(date = new Date()): string {
  return romeNow(date).slice(0, 10);
}

export function addDays(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.slice(0, 10).split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

export function addMinutes(at: string, minutes: number): string {
  const m = at.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!m) return at;
  const dt = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]));
  dt.setUTCMinutes(dt.getUTCMinutes() + minutes);
  const y = dt.getUTCFullYear();
  const mo = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dt.getUTCDate()).padStart(2, "0");
  const hh = String(dt.getUTCHours()).padStart(2, "0");
  const mm = String(dt.getUTCMinutes()).padStart(2, "0");
  return `${y}-${mo}-${d}T${hh}:${mm}`;
}

export function parseFlexibleDate(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?/);
  if (m) {
    const hh = m[4] ?? "08";
    const mm = m[5] ?? "00";
    return `${m[1]}-${m[2]}-${m[3]}T${hh}:${mm}`;
  }
  m = s.match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{4})(?:[ T](\d{1,2}):(\d{2}))?/);
  if (m) {
    const dd = m[1].padStart(2, "0");
    const mo = m[2].padStart(2, "0");
    const hh = (m[4] ?? "08").padStart(2, "0");
    const mm = (m[5] ?? "00").padStart(2, "0");
    return `${m[3]}-${mo}-${dd}T${hh}:${mm}`;
  }
  return null;
}

function utcFromParts(at: string): Date | null {
  const m = at.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/);
  if (!m) return null;
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] ?? 0), +(m[5] ?? 0)));
}

export function formatWhen(at: string): string {
  const date = utcFromParts(at);
  if (!date) return at;
  const hasTime = /T\d{2}:\d{2}/.test(at);
  return new Intl.DateTimeFormat("it-IT", {
    timeZone: "UTC",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: hasTime ? "2-digit" : undefined,
    minute: hasTime ? "2-digit" : undefined,
  }).format(date);
}

export function formatDay(isoDate: string): string {
  const date = utcFromParts(isoDate.slice(0, 10));
  if (!date) return isoDate;
  return new Intl.DateTimeFormat("it-IT", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

export function formatMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  if (!y || !m) return month;
  return new Intl.DateTimeFormat("it-IT", {
    timeZone: "UTC",
    month: "long",
    year: "numeric",
  }).format(new Date(Date.UTC(y, m - 1, 1)));
}

export function formatMonthShort(month: string): string {
  const [y, m] = month.split("-").map(Number);
  if (!y || !m) return month;
  const label = new Intl.DateTimeFormat("it-IT", {
    timeZone: "UTC",
    month: "short",
  }).format(new Date(Date.UTC(y, m - 1, 1)));
  return `${label} ${String(y).slice(2)}`;
}

export function formatUpdated(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("it-IT", {
    timeZone: "Europe/Rome",
    dateStyle: "short",
    timeStyle: "short",
  }).format(date);
}

const euroFmt = (digits: number) =>
  new Intl.NumberFormat("it-IT", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });

export function formatEuro(n: number, digits = 2): string {
  return euroFmt(digits).format(n);
}

export function formatNum(n: number, digits = 0): string {
  return new Intl.NumberFormat("it-IT", {
    useGrouping: true,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(n);
}

export function formatKm(n: number): string {
  const digits = Number.isInteger(n) ? 0 : 1;
  return formatNum(n, digits);
}
