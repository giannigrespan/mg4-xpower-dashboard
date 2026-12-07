import { importBillRows } from "./import-bills";
import { importDrivvoRows } from "./import-drivvo";
import { importExpenseRows, importMaintenanceRows, importReminderRows, importVehicleRows } from "./import-lists";
import { importWallboxRows } from "./import-wallbox";
import { DEFAULT_USABLE_KWH, importAbrpRows } from "./trips";
import type { Bill, Charge, MoneyEntry, ServiceReminder, Trip, Vehicle, WallboxSession } from "./types";

export type SheetRows = { name: string; rows: string[][] };

export type WorkbookImport = {
  charges: Charge[];
  sessions: WallboxSession[];
  bills: Bill[];
  expenses: MoneyEntry[];
  maintenance: MoneyEntry[];
  serviceReminders: ServiceReminder[];
  trips: Trip[];
  vehicle: Partial<Vehicle> | null;
  skippedNonElectric: number;
  skippedInvalid: number;
  errors: string[];
  usedSheets: string[];
};

function norm(value: string): string {
  return value.toLowerCase();
}

function isAbrp(name: string, rows: string[][]): boolean {
  if (norm(name).includes("abrp")) return true;
  const preview = rows.slice(0, 8).map((row) => row.join(" ").toLowerCase()).join(" | ");
  return preview.includes("attività") && preview.includes("orario di inizio") && preview.includes("soc");
}

function classify(name: string, rows: string[][]): "drivvo" | "wallbox" | "bills" | "expenses" | "maintenance" | "reminders" | "vehicle" | "abrp" | "skip" {
  const n = norm(name).trim();
  if (n === "spese") return "expenses";
  if (n === "manutenzioni") return "maintenance";
  if (n === "promemoria") return "reminders";
  if (n === "veicoli") return "vehicle";
  if (isAbrp(n, rows)) return "abrp";
  if (/riforn|refuel|abastec/.test(n)) return "drivvo";
  if (/ricarich/.test(n)) return "drivvo";
  if (/wallbox|silla|session/.test(n)) return "wallbox";
  if (/bollett|fattur/.test(n)) return "bills";
  const preview = rows.slice(0, 8).map((row) => row.join(" ").toLowerCase()).join(" | ");
  if (/tipologia di spesa/.test(preview)) return "expenses";
  if (/tipologia di manutenzione/.test(preview)) return "maintenance";
  if (/contachilometri|rifornimento|carburante/.test(preview) && /volume|kwh|odometro/.test(preview)) return "drivvo";
  if (/erogati|potenza media|grid energy|total energy/.test(preview)) return "wallbox";
  if (/costi fissi|costo totale/.test(preview) && /mese|consumo/.test(preview)) return "bills";
  return "skip";
}

export function importSheets(sheets: SheetRows[], defaultPrice = 0.2, usableKwh = DEFAULT_USABLE_KWH): WorkbookImport {
  const result: WorkbookImport = {
    charges: [],
    sessions: [],
    bills: [],
    expenses: [],
    maintenance: [],
    serviceReminders: [],
    trips: [],
    vehicle: null,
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
    } else if (kind === "expenses" || kind === "maintenance") {
      const parsed = kind === "expenses" ? importExpenseRows(sheet.rows) : importMaintenanceRows(sheet.rows);
      const target = kind === "expenses" ? result.expenses : result.maintenance;
      target.push(...parsed.items);
      result.skippedInvalid += parsed.skipped;
    } else if (kind === "reminders") {
      const parsed = importReminderRows(sheet.rows);
      result.serviceReminders.push(...parsed.items);
      result.skippedInvalid += parsed.skipped;
    } else if (kind === "vehicle") {
      result.vehicle = importVehicleRows(sheet.rows);
    } else if (kind === "abrp") {
      const parsed = importAbrpRows(sheet.rows, usableKwh);
      result.trips.push(...parsed.trips);
      result.skippedInvalid += parsed.skipped;
      result.errors.push(...parsed.errors.map((error) => `${sheet.name}: ${error}`));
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
