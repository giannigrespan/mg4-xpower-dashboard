import { parseFlexibleDate, parseNumber, round } from "./format";
import { AppError, type LegacyMonth, type MoneyEntry, type ServiceReminder, type Vehicle } from "./types";

const MONTHS: Record<string, string> = {
  gen: "01",
  feb: "02",
  mar: "03",
  apr: "04",
  mag: "05",
  giu: "06",
  lug: "07",
  ago: "08",
  set: "09",
  ott: "10",
  nov: "11",
  dic: "12",
};

export function monthKey(raw: string): string | null {
  const s = raw.trim();
  if (/^\d{4}-\d{2}$/.test(s)) return s;
  const named = s.match(/^([a-zA-Zàèéìòù]{3,})[.\s]+(\d{4})$/);
  if (!named) return null;
  const key = named[1].slice(0, 3).toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
  const mm = MONTHS[key];
  return mm ? `${named[2]}-${mm}` : null;
}

function text(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function optionalKm(value: unknown): number | null {
  if (value === undefined || value === null || value === "") return null;
  const n = typeof value === "number" ? value : parseNumber(String(value));
  if (n === null || n < 0 || n > 2_000_000) return null;
  return round(n, 1);
}

function money(value: unknown): number {
  const n = typeof value === "number" ? value : parseNumber(String(value ?? ""));
  if (n === null || n < 0 || n > 1_000_000) throw new AppError(400, "Importo non valido.");
  return round(n, 2);
}

export function buildMoney(input: unknown, id?: string): MoneyEntry {
  if (!input || typeof input !== "object") throw new AppError(400, "Voce non valida.");
  const b = input as Record<string, unknown>;
  const dateRaw = String(b.at ?? b.data ?? b.date ?? "");
  const timeRaw = String(b.ora ?? "");
  const at = parseFlexibleDate(timeRaw && !dateRaw.includes(":") && !dateRaw.includes("T") ? `${dateRaw} ${timeRaw}` : dateRaw);
  if (!at) throw new AppError(400, "Data della voce non valida.");
  return {
    id: id || text(b.id, 80) || crypto.randomUUID(),
    vehicle: text(b.vehicle ?? b.veicolo, 80),
    at,
    odometerKm: optionalKm(b.odometerKm ?? b.km ?? b.contachilometri),
    totalEur: money(b.totalEur ?? b.totale ?? b.costo ?? b.importo),
    category: text(b.category ?? b.categoria ?? b.tipologia, 80),
    place: text(b.place ?? b.luogo ?? b.posto, 120),
    driver: text(b.driver ?? b.conducente, 80),
    paymentMethod: text(b.paymentMethod ?? b.pagamento, 80),
    reason: text(b.reason ?? b.motivo, 160),
    notes: text(b.notes ?? b.note, 500),
  };
}

export function sameMoney(a: MoneyEntry, b: MoneyEntry): boolean {
  return a.at.slice(0, 16) === b.at.slice(0, 16) && a.category === b.category && Math.abs(a.totalEur - b.totalEur) < 0.01;
}

export function buildServiceReminder(input: unknown, id?: string): ServiceReminder {
  if (!input || typeof input !== "object") throw new AppError(400, "Promemoria non valido.");
  const b = input as Record<string, unknown>;
  const dueRaw = String(b.dueOn ?? b.data ?? b.date ?? "").trim();
  const due = dueRaw ? parseFlexibleDate(dueRaw) : "";
  if (dueRaw && !due) throw new AppError(400, "Data del promemoria non valida.");
  const odometerKm = optionalKm(b.odometerKm ?? b.km ?? b.contachilometri);
  if (!due && odometerKm === null) throw new AppError(400, "Il promemoria deve avere una data o un odometro.");
  return {
    id: id || text(b.id, 80) || crypto.randomUUID(),
    vehicle: text(b.vehicle ?? b.veicolo, 80),
    kind: text(b.kind ?? b.tipo ?? b.categoria, 80),
    dueOn: due ? due.slice(0, 10) : "",
    odometerKm,
  };
}

export function sameReminder(a: ServiceReminder, b: ServiceReminder): boolean {
  return a.dueOn === b.dueOn && a.kind === b.kind && a.odometerKm === b.odometerKm;
}

export function buildLegacyMonth(input: unknown): LegacyMonth {
  if (!input || typeof input !== "object") throw new AppError(400, "Mese dello storico non valido.");
  const b = input as Record<string, unknown>;
  const month = monthKey(String(b.month ?? b.mese ?? ""));
  if (!month) throw new AppError(400, "Mese dello storico non valido.");
  const num = (value: unknown) => {
    if (value === null || value === undefined || value === "") return null;
    const n = typeof value === "number" ? value : parseNumber(String(value));
    return n === null ? null : n;
  };
  const km = num(b.km) ?? 0;
  const kwh = num(b.kwh ?? b.kwhTotal) ?? 0;
  const bill = num(b.billEur ?? b.bolletta);
  return {
    month,
    km: round(km, 1),
    kwh: round(kwh, 1),
    kwh100: num(b.kwh100),
    costEur: round(num(b.costEur ?? b.costo) ?? 0, 2),
    euroPerKm: num(b.euroPerKm ?? b.euroKm),
    freeKwh: round(num(b.freeKwh ?? b.kwhGratuiti) ?? 0, 1),
    sessions: Math.max(0, Math.round(num(b.sessions ?? b.sessioni) ?? 0)),
    source: text(b.source ?? b.fonte, 40) || "Dashboard precedente",
    billEur: bill === null ? null : round(bill, 2),
    tempC: num(b.tempC ?? b.temp),
    provisional: Boolean(b.provisional ?? b.provvisoria),
  };
}

export function vehiclePatch(input: unknown): Partial<Vehicle> {
  if (!input || typeof input !== "object") throw new AppError(400, "Veicolo non valido.");
  const b = input as Record<string, unknown>;
  const patch: Partial<Vehicle> = {};
  if (b.name !== undefined || b.nome !== undefined) patch.name = text(b.name ?? b.nome, 80);
  if (b.plate !== undefined || b.targa !== undefined) patch.plate = text(b.plate ?? b.targa, 20);
  if (b.brand !== undefined || b.marca !== undefined) patch.brand = text(b.brand ?? b.marca, 40);
  if (b.model !== undefined || b.modello !== undefined) patch.model = text(b.model ?? b.modello, 40);
  if (b.kind !== undefined || b.tipo !== undefined) patch.kind = text(b.kind ?? b.tipo, 40);
  if (b.vin !== undefined || b.telaio !== undefined) patch.vin = text(b.vin ?? b.telaio, 40);
  if (b.notes !== undefined || b.note !== undefined) patch.notes = text(b.notes ?? b.note, 300);
  if (b.active !== undefined || b.attivo !== undefined) {
    const raw = b.active ?? b.attivo;
    patch.active = typeof raw === "boolean" ? raw : /^(s[iì]|yes|true|1)$/i.test(String(raw));
  }
  const battery = b.batteryKwh ?? b.batteriaKwh ?? b.batteria;
  if (battery !== undefined && battery !== "") {
    const n = typeof battery === "number" ? battery : parseNumber(String(battery));
    if (n !== null) patch.batteryKwh = n;
  }
  const usable = b.usableKwh ?? b.capacitaUtile ?? b.capacita;
  if (usable !== undefined && usable !== "") {
    const n = typeof usable === "number" ? usable : parseNumber(String(usable));
    if (n !== null) patch.usableKwh = n;
  }
  const price = b.defaultPricePerKwh ?? b.prezzoDefault ?? b.prezzo;
  if (price !== undefined && price !== "") {
    const n = typeof price === "number" ? price : parseNumber(String(price));
    if (n !== null) patch.defaultPricePerKwh = n;
  }
  const year = b.year ?? b.anno;
  if (year !== undefined && year !== "") {
    const n = typeof year === "number" ? year : parseNumber(String(year));
    patch.year = n && n >= 1980 && n <= 2100 ? Math.round(n) : null;
  }
  return patch;
}
