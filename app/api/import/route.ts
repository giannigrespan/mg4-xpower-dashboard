import { NextRequest, NextResponse } from "next/server";
import { parseCsv } from "@/lib/csv";
import { jsonError, requireUser } from "@/lib/guard";
import { importSheets, type SheetRows } from "@/lib/import-all";
import { applyOp } from "@/lib/ops";
import { readWorkbook } from "@/lib/read-workbook";
import { locked, readStore, storageMode, writeStore } from "@/lib/store";
import { AppError } from "@/lib/types";
import { ensureTemperatures } from "@/lib/weather";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_BYTES = 4 * 1024 * 1024;

export async function POST(req: NextRequest) {
  try {
    requireUser(req);
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) throw new AppError(400, "Scegli un file XLSX o CSV.");
    if (file.size > MAX_BYTES) throw new AppError(400, "Il file supera 4 MB.");
    const buffer = Buffer.from(await file.arrayBuffer());
    const sheets = await sheetsFromFile(file.name, buffer);
    const current = await locked(() => readStore());
    const parsed = importSheets(sheets, current.vehicle.defaultPricePerKwh, current.vehicle.usableKwh);
    const hasRows = parsed.charges.length || parsed.sessions.length || parsed.bills.length || parsed.expenses.length || parsed.maintenance.length || parsed.serviceReminders.length || parsed.trips.length || parsed.vehicle;
    if (!hasRows) {
      throw new AppError(
        400,
        parsed.errors[0] ??
          "Nessun foglio riconosciuto. Per le ricariche Drivvo il foglio può chiamarsi Rifornimento o Rifornimenti. I viaggi ABRP si riconoscono dal foglio o dalle colonne Attività e Orario di inizio. Spese, Manutenzioni, Promemoria e Veicoli si importano con quei nomi.",
      );
    }
    const result = await locked(async () => {
      let store = await readStore();
      const info: Record<string, number> = {};
      if (parsed.vehicle) {
        const step = applyOp(store, { op: "set-vehicle", vehicle: parsed.vehicle });
        store = step.store;
        info.vehicleUpdated = 1;
      }
      if (parsed.charges.length) {
        const step = applyOp(store, { op: "import-charges", charges: parsed.charges });
        store = step.store;
        info.chargesAdded = Number(step.info.added ?? 0);
        info.chargesDuplicate = Number(step.info.duplicates ?? 0);
        info.chargesEnriched = Number(step.info.enriched ?? 0);
      }
      if (parsed.sessions.length) {
        const step = applyOp(store, { op: "import-wallbox", sessions: parsed.sessions });
        store = step.store;
        info.wallboxAdded = Number(step.info.added ?? 0);
        info.wallboxDuplicate = Number(step.info.duplicates ?? 0);
      }
      if (parsed.bills.length) {
        const step = applyOp(store, { op: "import-bills", bills: parsed.bills });
        store = step.store;
        info.billsUpserted = Number(step.info.added ?? 0);
      }
      if (parsed.expenses.length) {
        const step = applyOp(store, { op: "import-expenses", items: parsed.expenses });
        store = step.store;
        info.expensesAdded = Number(step.info.added ?? 0);
      }
      if (parsed.maintenance.length) {
        const step = applyOp(store, { op: "import-maintenance", items: parsed.maintenance });
        store = step.store;
        info.maintenanceAdded = Number(step.info.added ?? 0);
      }
      if (parsed.serviceReminders.length) {
        const step = applyOp(store, { op: "import-reminders", items: parsed.serviceReminders });
        store = step.store;
        info.remindersAdded = Number(step.info.added ?? 0);
      }
      if (parsed.trips.length) {
        const step = applyOp(store, { op: "import-trips", trips: parsed.trips });
        store = step.store;
        info.tripsAdded = Number(step.info.added ?? 0);
        info.tripsDuplicate = Number(step.info.duplicates ?? 0);
        info.tripsEnriched = Number(step.info.enriched ?? 0);
      }
      if (store.charges.length || store.trips.length) {
        const temps = await ensureTemperatures(store);
        store = temps.store;
        if (temps.error) info.temperatureError = 1;
      }
      await writeStore(store);
      return { store, info };
    });
    return NextResponse.json({
      store: result.store,
      storage: storageMode(),
      report: {
        ...result.info,
        skippedNonElectric: parsed.skippedNonElectric,
        skippedInvalid: parsed.skippedInvalid,
        sheets: parsed.usedSheets,
        errors: parsed.errors,
      },
    });
  } catch (error) {
    return jsonError(error);
  }
}

async function sheetsFromFile(name: string, buffer: Buffer): Promise<SheetRows[]> {
  const lower = name.toLowerCase();
  const isZip = buffer.subarray(0, 2).toString() === "PK";
  if (lower.endsWith(".xlsx") || lower.endsWith(".xlsm") || isZip) return readWorkbook(buffer);
  if (lower.endsWith(".xls")) throw new AppError(400, "Il vecchio formato .xls non è supportato. Esporta in XLSX o CSV.");
  const rows = parseCsv(buffer.toString("utf8"));
  return [{ name: lower.replace(/\.\w+$/, "") || "CSV", rows }];
}
