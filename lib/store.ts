import { get, put } from "@vercel/blob";
import { mkdir, readFile, writeFile } from "fs/promises";
import path from "path";
import { round } from "./format";
import { DEFAULT_USABLE_KWH, refreshTrip } from "./trips";
import { AppError, type Charge, type DailyTemp, type LegacyMonth, type MoneyEntry, type ServiceReminder, type Store, type StorageMode, type Trip, type WallboxSession, type Bill } from "./types";

const BLOB_PATH = "mg4/store.json";
const LOCAL_FILE = path.join(process.cwd(), ".data", "store.json");

export class StorageNotConfiguredError extends AppError {
  constructor() {
    super(
      503,
      "Archivio Blob non collegato. Su Vercel apri il progetto, Storage, crea uno store Blob privato e collegalo. Poi rideploy.",
    );
    this.name = "StorageNotConfiguredError";
  }
}

let queue: Promise<unknown> = Promise.resolve();

export function locked<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

export function storageMode(): StorageMode {
  if (process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID) return "blob";
  if (process.env.VERCEL) return "unconfigured";
  return "local";
}

function blobAccess(): "public" | "private" {
  return process.env.BLOB_ACCESS === "public" ? "public" : "private";
}

export function emptyStore(): Store {
  return {
    version: 1,
    vehicle: { name: "MG4 XPOWER", plate: "", batteryKwh: 64, usableKwh: DEFAULT_USABLE_KWH, defaultPricePerKwh: 0.2, active: true, brand: "", model: "", year: null, vin: "", notes: "", kind: "" },
    charges: [],
    wallbox: [],
    bills: [],
    months: [],
    dailyTemps: [],
    tempSyncedOn: "",
    legacyMonths: [],
    expenses: [],
    maintenance: [],
    serviceReminders: [],
    trips: [],
    reminder: { enabled: false, everyDays: null, everyKm: null },
    updatedAt: new Date(0).toISOString(),
  };
}

export function normalizeStore(raw: unknown): Store {
  const base = emptyStore();
  if (!raw || typeof raw !== "object") return base;
  const o = raw as Partial<Store>;
  const vehicle = o.vehicle ?? base.vehicle;
  return {
    version: 1,
    vehicle: {
      name: text(vehicle.name, base.vehicle.name).slice(0, 80) || base.vehicle.name,
      plate: text(vehicle.plate, "").slice(0, 20),
      batteryKwh: clamp(num(vehicle.batteryKwh, 64), 1, 200),
      usableKwh: clamp(num(vehicle.usableKwh, DEFAULT_USABLE_KWH), 10, 150),
      defaultPricePerKwh: clamp(num(vehicle.defaultPricePerKwh, 0.2), 0, 5),
      active: vehicle.active !== false,
      kind: text(vehicle.kind, "").slice(0, 40),
      brand: text(vehicle.brand, "").slice(0, 40),
      model: text(vehicle.model, "").slice(0, 40),
      year: vehicle.year == null ? null : clamp(Number(vehicle.year), 1980, 2100),
      vin: text(vehicle.vin, "").slice(0, 40),
      notes: text(vehicle.notes, "").slice(0, 300),
    },
    charges: Array.isArray(o.charges) ? o.charges.map(asCharge).filter((c): c is Charge => c !== null) : [],
    wallbox: Array.isArray(o.wallbox) ? o.wallbox.map(asWallbox).filter((c): c is WallboxSession => c !== null) : [],
    bills: Array.isArray(o.bills) ? o.bills.map(asBill).filter((c): c is Bill => c !== null) : [],
    months: Array.isArray(o.months)
      ? o.months
          .filter((m) => m && /^\d{4}-\d{2}$/.test(m.month))
          .map((m) => ({
            month: m.month,
            avgTempC: m.avgTempC === null || m.avgTempC === undefined ? null : clamp(Number(m.avgTempC), -30, 50),
            manual: m.manual === true || (m.avgTempC != null && m.manual !== false),
          }))
      : [],
    dailyTemps: Array.isArray(o.dailyTemps) ? o.dailyTemps.map(asTemp).filter((item): item is DailyTemp => item !== null) : [],
    tempSyncedOn: /^\d{4}-\d{2}-\d{2}$/.test(o.tempSyncedOn ?? "") ? o.tempSyncedOn ?? "" : "",
    legacyMonths: Array.isArray(o.legacyMonths) ? o.legacyMonths.map(asLegacy).filter((item): item is LegacyMonth => item !== null) : [],
    expenses: Array.isArray(o.expenses) ? o.expenses.map(asMoney).filter((item): item is MoneyEntry => item !== null) : [],
    maintenance: Array.isArray(o.maintenance) ? o.maintenance.map(asMoney).filter((item): item is MoneyEntry => item !== null) : [],
    serviceReminders: Array.isArray(o.serviceReminders) ? o.serviceReminders.map(asService).filter((item): item is ServiceReminder => item !== null) : [],
    trips: Array.isArray(o.trips)
      ? o.trips.map((item) => asTrip(item, clamp(num(vehicle.usableKwh, DEFAULT_USABLE_KWH), 10, 150))).filter((item): item is Trip => item !== null)
      : [],
    reminder: {
      enabled: Boolean(o.reminder?.enabled),
      everyDays: o.reminder?.everyDays == null ? null : clamp(Number(o.reminder.everyDays), 1, 90),
      everyKm: o.reminder?.everyKm == null ? null : clamp(Number(o.reminder.everyKm), 20, 5000),
    },
    updatedAt: typeof o.updatedAt === "string" ? o.updatedAt : base.updatedAt,
  };
}

export async function readStore(): Promise<Store> {
  const text = await readText();
  if (text == null) return emptyStore();
  try {
    return normalizeStore(JSON.parse(text));
  } catch {
    throw new AppError(500, "L'archivio esiste ma non è leggibile. Non è stato sovrascritto.");
  }
}

export async function writeStore(store: Store): Promise<void> {
  const body = JSON.stringify(store);
  const mode = storageMode();
  if (mode === "unconfigured") throw new StorageNotConfiguredError();
  if (mode === "local") {
    await mkdir(path.dirname(LOCAL_FILE), { recursive: true });
    await writeFile(LOCAL_FILE, body, "utf8");
    return;
  }
  await put(BLOB_PATH, body, {
    access: blobAccess(),
    contentType: "application/json",
    addRandomSuffix: false,
    allowOverwrite: true,
    cacheControlMaxAge: 60,
  });
}

async function readText(): Promise<string | null> {
  const mode = storageMode();
  if (mode === "unconfigured") throw new StorageNotConfiguredError();
  if (mode === "local") {
    try {
      return await readFile(LOCAL_FILE, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw error;
    }
  }
  const result = await get(BLOB_PATH, { access: blobAccess(), useCache: false });
  if (!result || result.statusCode !== 200 || !result.stream) return null;
  return new Response(result.stream).text();
}

function text(value: unknown, fallback: string): string {
  return typeof value === "string" ? value.trim() : fallback;
}

function num(value: unknown, fallback: number): number {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function clamp(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

function asCharge(value: unknown): Charge | null {
  if (!value || typeof value !== "object") return null;
  const c = value as Charge;
  const odometerKm = Number(c.odometerKm);
  const kwh = Number(c.kwh);
  if (!c.id || !c.at || !Number.isFinite(odometerKm) || !Number.isFinite(kwh)) return null;
  const pricePerKwh = Number.isFinite(Number(c.pricePerKwh)) ? Number(c.pricePerKwh) : 0.2;
  return {
    ...c,
    odometerKm,
    kwh,
    pricePerKwh,
    totalEur: Number.isFinite(Number(c.totalEur)) ? Number(c.totalEur) : round(kwh * pricePerKwh, 2),
    location: c.location === "pubblica" ? "pubblica" : "casa",
    place: c.place ?? "",
    notes: c.notes ?? "",
    source: c.source ?? "manuale",
    chargeType: optionalText(c.chargeType, 40),
    batteryStart: optionalNum(c.batteryStart, 0, 100),
    batteryEnd: optionalNum(c.batteryEnd, 0, 100),
    durationMin: optionalNum(c.durationMin, 0, 10000),
    driver: optionalText(c.driver, 80),
    paymentMethod: optionalText(c.paymentMethod, 80),
    reason: optionalText(c.reason, 120),
    fullCharge: typeof c.fullCharge === "boolean" ? c.fullCharge : undefined,
    declaredConsumption: optionalNum(c.declaredConsumption, 0, 1000),
    distanceKm: optionalNum(c.distanceKm, 0, 5000),
  };
}

function optionalText(value: unknown, max: number): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim().slice(0, max);
  return trimmed || undefined;
}

function optionalNum(value: unknown, min: number, max: number): number | undefined {
  const n = Number(value);
  if (!Number.isFinite(n) || n < min || n > max) return undefined;
  return n;
}

function asTemp(value: DailyTemp): DailyTemp | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value.date ?? "")) return null;
  const c = Number(value.c);
  if (!Number.isFinite(c) || c < -40 || c > 55) return null;
  return { date: value.date, c: round(c, 1) };
}

function asMoney(value: MoneyEntry): MoneyEntry | null {
  if (!value?.id || !value.at || !Number.isFinite(Number(value.totalEur))) return null;
  return {
    id: value.id,
    vehicle: value.vehicle ?? "",
    at: value.at,
    odometerKm: value.odometerKm == null || !Number.isFinite(Number(value.odometerKm)) ? null : Number(value.odometerKm),
    totalEur: Number(value.totalEur),
    category: value.category ?? "",
    place: value.place ?? "",
    driver: value.driver ?? "",
    paymentMethod: value.paymentMethod ?? "",
    reason: value.reason ?? "",
    notes: value.notes ?? "",
  };
}

function asTrip(value: Trip, usable: number): Trip | null {
  if (!value?.id || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value.startedAt ?? "") || !Number.isFinite(Number(value.km))) return null;
  const soc = (n: unknown): number | null => {
    if (n === null || n === undefined || n === "") return null;
    const x = Number(n);
    if (!Number.isFinite(x) || x < 0 || x > 1) return null;
    return x;
  };
  const coord = (n: unknown): number | null => {
    if (n === null || n === undefined || n === "") return null;
    const x = Number(n);
    return Number.isFinite(x) ? x : null;
  };
  let socStart = soc(value.socStart);
  let socEnd = soc(value.socEnd);
  if (socStart === 0 && socEnd === 0) {
    socStart = null;
    socEnd = null;
  }
  return refreshTrip(
    {
      id: value.id,
      startedAt: value.startedAt.slice(0, 16),
      endedAt: /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value.endedAt ?? "") ? value.endedAt.slice(0, 16) : "",
      durationMin: Number.isFinite(Number(value.durationMin)) ? Math.max(0, Math.round(Number(value.durationMin))) : 0,
      km: round(Number(value.km), 1),
      fromLabel: (value.fromLabel ?? "").slice(0, 160),
      toLabel: (value.toLabel ?? "").slice(0, 160),
      fromLat: coord(value.fromLat),
      fromLon: coord(value.fromLon),
      toLat: coord(value.toLat),
      toLon: coord(value.toLon),
      socStart,
      socEnd,
      kwh: null,
      unreliable: true,
      reason: "",
      source: "abrp",
      vehicle: (value.vehicle ?? "").slice(0, 80),
    },
    usable,
  );
}

function asService(value: ServiceReminder): ServiceReminder | null {
  if (!value?.id) return null;
  if (!value.dueOn && (value.odometerKm == null || !Number.isFinite(Number(value.odometerKm)))) return null;
  return {
    id: value.id,
    vehicle: value.vehicle ?? "",
    kind: value.kind ?? "",
    dueOn: /^\d{4}-\d{2}-\d{2}/.test(value.dueOn ?? "") ? value.dueOn.slice(0, 10) : "",
    odometerKm: value.odometerKm == null || !Number.isFinite(Number(value.odometerKm)) ? null : Number(value.odometerKm),
  };
}

function asLegacy(value: LegacyMonth): LegacyMonth | null {
  if (!value || !/^\d{4}-\d{2}$/.test(value.month ?? "")) return null;
  return value;
}

function asWallbox(value: WallboxSession): WallboxSession | null {
  if (!value?.id || !value.startedAt || !Number.isFinite(value.kwh)) return null;
  return value;
}

function asBill(value: Bill): Bill | null {
  if (!value?.id || !/^\d{4}-\d{2}$/.test(value.month ?? "")) return null;
  return value;
}
