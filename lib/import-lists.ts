import { buildMoney, buildServiceReminder, vehiclePatch } from "./entries";
import type { MoneyEntry, ServiceReminder, Vehicle } from "./types";

function norm(value: string): string {
  return value.toLowerCase().replace(/\s+/g, " ").trim();
}

function findHeader(rows: string[][], token: RegExp): number {
  const limit = Math.min(rows.length, 15);
  for (let i = 0; i < limit; i++) {
    if (token.test(rows[i].map(norm).join(" | "))) return i;
  }
  return 0;
}

function index(headers: string[], aliases: string[]): number {
  const normalized = headers.map(norm);
  for (const alias of aliases) {
    const found = normalized.findIndex((h) => h === alias || h.startsWith(alias) || h.includes(alias));
    if (found >= 0) return found;
  }
  return -1;
}

function isTotal(row: string[]): boolean {
  return row.some((cell) => /total/i.test(cell));
}

function moneyFromRow(headers: string[], row: string[], categoryAliases: string[], placeAliases: string[]): MoneyEntry | null {
  if (isTotal(row) || row.every((cell) => !cell.trim())) return null;
  const col = {
    vehicle: index(headers, ["nome veicolo", "veicolo"]),
    km: index(headers, ["contachilometri", "odometro"]),
    date: index(headers, ["data"]),
    time: index(headers, ["ora"]),
    total: index(headers, ["costo totale", "importo", "costo"]),
    category: index(headers, categoryAliases),
    place: index(headers, placeAliases),
    driver: index(headers, ["conducente"]),
    payment: index(headers, ["metodo di pagamento", "pagamento"]),
    reason: index(headers, ["motivo"]),
    notes: index(headers, ["note"]),
  };
  const cell = (i: number) => (i >= 0 ? row[i] ?? "" : "");
  try {
    return buildMoney({
      veicolo: cell(col.vehicle),
      km: cell(col.km),
      data: cell(col.date),
      ora: cell(col.time),
      totale: cell(col.total),
      categoria: cell(col.category),
      luogo: cell(col.place),
      conducente: cell(col.driver),
      pagamento: cell(col.payment),
      motivo: cell(col.reason),
      note: cell(col.notes),
    });
  } catch {
    return null;
  }
}

export function importExpenseRows(rows: string[][]): { items: MoneyEntry[]; skipped: number } {
  return importMoney(rows, /tipologia di spesa|costo totale/, ["tipologia di spesa", "tipologia", "categoria"], ["spesa locale", "luogo"]);
}

export function importMaintenanceRows(rows: string[][]): { items: MoneyEntry[]; skipped: number } {
  return importMoney(rows, /tipologia di manutenzione|costo totale/, ["tipologia di manutenzione", "tipologia", "categoria"], ["manutenzione locale", "luogo"]);
}

function importMoney(rows: string[][], headerToken: RegExp, category: string[], place: string[]): { items: MoneyEntry[]; skipped: number } {
  if (!rows.length) return { items: [], skipped: 0 };
  const headerAt = findHeader(rows, headerToken);
  const headers = rows[headerAt];
  const items: MoneyEntry[] = [];
  let skipped = 0;
  for (const row of rows.slice(headerAt + 1)) {
    const item = moneyFromRow(headers, row, category, place);
    if (!item) {
      if (row.some((cell) => cell.trim()) && !isTotal(row)) skipped++;
      continue;
    }
    items.push(item);
  }
  return { items, skipped };
}

export function importReminderRows(rows: string[][]): { items: ServiceReminder[]; skipped: number } {
  if (!rows.length) return { items: [], skipped: 0 };
  const headerAt = findHeader(rows, /contachilometri|tipo|data/);
  const headers = rows[headerAt];
  const col = {
    vehicle: index(headers, ["nome veicolo", "veicolo"]),
    kind: index(headers, ["tipo"]),
    date: index(headers, ["data"]),
    km: index(headers, ["contachilometri", "odometro"]),
  };
  const items: ServiceReminder[] = [];
  let skipped = 0;
  for (const row of rows.slice(headerAt + 1)) {
    if (row.every((cell) => !cell.trim()) || isTotal(row)) continue;
    const cell = (i: number) => (i >= 0 ? row[i] ?? "" : "");
    try {
      items.push(buildServiceReminder({
        veicolo: cell(col.vehicle),
        tipo: cell(col.kind),
        data: cell(col.date),
        km: cell(col.km),
      }));
    } catch {
      skipped++;
    }
  }
  return { items, skipped };
}

export function importVehicleRows(rows: string[][]): Partial<Vehicle> | null {
  if (rows.length < 2) return null;
  const headerAt = findHeader(rows, /nome veicolo|targa|marca/);
  const headers = rows[headerAt].map(norm);
  const row = rows[headerAt + 1];
  if (!row) return null;
  const pick = (...aliases: string[]) => {
    const i = headers.findIndex((h) => aliases.some((alias) => h.includes(alias)));
    return i >= 0 ? row[i] ?? "" : "";
  };
  const patch = vehiclePatch({
    nome: pick("nome veicolo"),
    attivo: pick("attivo"),
    tipo: pick("tipo di veicolo"),
    marca: pick("marca"),
    modello: pick("modello"),
    targa: pick("targa"),
    anno: pick("anno"),
    batteria: pick("capacit"),
    telaio: pick("telaio"),
    note: pick("note"),
  });
  if (patch.name && !/xpower|mg4/i.test(patch.name) && patch.model) {
    patch.name = patch.model;
  }
  return patch;
}
