import { importBillRows } from "./import-bills";
import { importDrivvoRows } from "./import-drivvo";
import { importWallboxRows } from "./import-wallbox";
import type { Bill, Charge, WallboxSession } from "./types";

export type SheetRows = { name: string; rows: string[][] };

export type WorkbookImport = {
  charges: Charge[];
  sessions: WallboxSession[];
  bills: Bill[];
  skippedNonElectric: number;
  skippedInvalid: number;
  errors: string[];
  usedSheets: string[];
};

function norm(value: string): string {
  return value.toLowerCase();
}

function classify(name: string, rows: string[][]): "drivvo" | "wallbox" | "bills" | "skip" {
  const n = norm(name);
  if (/riforn|refuel|abastec/.test(n)) return "drivvo";
  if (/ricarich/.test(n)) return "drivvo";
  if (/wallbox|silla|session/.test(n)) return "wallbox";
  if (/bollett|fattur/.test(n)) return "bills";
  const preview = rows.slice(0, 8).map((row) => row.join(" ").toLowerCase()).join(" | ");
  if (/contachilometri|rifornimento|carburante/.test(preview) && /volume|kwh|odometro/.test(preview)) return "drivvo";
  if (/erogati|potenza media|grid energy|total energy/.test(preview)) return "wallbox";
  if (/costi fissi|costo totale/.test(preview) && /mese|consumo/.test(preview)) return "bills";
  return "skip";
}

export function importSheets(sheets: SheetRows[], defaultPrice = 0.2): WorkbookImport {
  const result: WorkbookImport = {
    charges: [],
    sessions: [],
    bills: [],
    skippedNonElectric: 0,
    skippedInvalid: 0,
    errors: [],
    usedSheets: [],
  };
  for (const sheet of sheets) {
    const kind = classify(sheet.name, sheet.rows);
    if (kind === "skip") continue;
    result.usedSheets.push(sheet.name);
    if (kind === "drivvo") {
      const parsed = importDrivvoRows(sheet.rows, defaultPrice);
      result.charges.push(...parsed.charges);
      result.skippedNonElectric += parsed.skippedNonElectric;
      result.skippedInvalid += parsed.skippedInvalid;
      result.errors.push(...parsed.errors.map((e) => `${sheet.name}: ${e}`));
    } else if (kind === "wallbox") {
      const parsed = importWallboxRows(sheet.rows);
      result.sessions.push(...parsed.sessions);
      result.skippedInvalid += parsed.skippedInvalid;
      result.errors.push(...parsed.errors.map((e) => `${sheet.name}: ${e}`));
    } else {
      const parsed = importBillRows(sheet.rows);
      result.bills.push(...parsed.bills);
      result.skippedInvalid += parsed.skippedInvalid;
      result.errors.push(...parsed.errors.map((e) => `${sheet.name}: ${e}`));
    }
  }
  result.errors = result.errors.slice(0, 12);
  return result;
}
