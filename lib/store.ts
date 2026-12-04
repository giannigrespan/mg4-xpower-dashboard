import { get, put } from "@vercel/blob";
import { mkdir, readFile, writeFile } from "fs/promises";
import path from "path";
import { round } from "./format";
import { AppError, type Charge, type Store, type StorageMode, type WallboxSession, type Bill } from "./types";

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
    vehicle: { name: "MG4 XPOWER", plate: "", batteryKwh: 64, defaultPricePerKwh: 0.2 },
    charges: [],
    wallbox: [],
    bills: [],
    months: [],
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
      defaultPricePerKwh: clamp(num(vehicle.defaultPricePerKwh, 0.2), 0, 5),
    },
    charges: Array.isArray(o.charges) ? o.charges.map(asCharge).filter((c): c is Charge => c !== null) : [],
    wallbox: Array.isArray(o.wallbox) ? o.wallbox.map(asWallbox).filter((c): c is WallboxSession => c !== null) : [],
    bills: Array.isArray(o.bills) ? o.bills.map(asBill).filter((c): c is Bill => c !== null) : [],
    months: Array.isArray(o.months)
      ? o.months
          .filter((m) => m && /^\d{4}-\d{2}$/.test(m.month))
          .map((m) => ({ month: m.month, avgTempC: m.avgTempC === null || m.avgTempC === undefined ? null : clamp(Number(m.avgTempC), -30, 50) }))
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
  };
}

function asWallbox(value: WallboxSession): WallboxSession | null {
  if (!value?.id || !value.startedAt || !Number.isFinite(value.kwh)) return null;
  return value;
}

function asBill(value: Bill): Bill | null {
  if (!value?.id || !/^\d{4}-\d{2}$/.test(value.month ?? "")) return null;
  return value;
}
