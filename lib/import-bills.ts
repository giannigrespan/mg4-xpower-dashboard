import { parseNumber, round } from "./format";
import type { Bill } from "./types";

export type BillImport = {
  bills: Bill[];
  skippedInvalid: number;
  errors: string[];
};

function norm(value: string): string {
  return value.toLowerCase().replace(/\s+/g, " ").trim();
}

function monthOf(raw: string): string | null {
  const s = raw.trim();
  const iso = s.match(/^(\d{4})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}`;
  const it = s.match(/^(\d{1,2})[/.](\d{4})$/);
  if (it) return `${it[2]}-${it[1].padStart(2, "0")}`;
  const named = s.toLowerCase();
  const months = ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"];
  const year = named.match(/(\d{4})/);
  const index = months.findIndex((m) => named.startsWith(m));
  if (year && index >= 0) return `${year[1]}-${String(index + 1).padStart(2, "0")}`;
  return null;
}

export function importBillRows(rows: string[][]): BillImport {
  const limit = Math.min(rows.length, 15);
  let headerAt = -1;
  for (let i = 0; i < limit; i++) {
    const joined = rows[i].map(norm).join(" | ");
    if ((joined.includes("mese") || joined.includes("month")) && (joined.includes("kwh") || joined.includes("consumo") || joined.includes("costo"))) {
      headerAt = i;
      break;
    }
  }
  if (headerAt < 0) return { bills: [], skippedInvalid: 0, errors: ["Intestazioni bolletta non trovate."] };
  const headers = rows[headerAt].map(norm);
  const idx = (aliases: string[]) => headers.findIndex((h) => aliases.some((a) => h.includes(a)));
  const col = {
    month: idx(["mese", "month", "periodo"]),
    kwh: idx(["consumo", "kwh"]),
    cost: idx(["costo totale", "costo", "totale eur", "spesa"]),
    fixed: idx(["fissi", "fissa", "accise"]),
    provisional: idx(["provvisor"]),
    notes: idx(["note"]),
  };
  const bills: Bill[] = [];
  let skippedInvalid = 0;
  const errors: string[] = [];
  for (let i = headerAt + 1; i < rows.length; i++) {
    const row = rows[i];
    if (!row || row.every((cell) => !cell.trim())) continue;
    const month = monthOf(col.month >= 0 ? row[col.month] ?? "" : "");
    const kwh = col.kwh >= 0 ? parseNumber(row[col.kwh] ?? "") : null;
    const cost = col.cost >= 0 ? parseNumber(row[col.cost] ?? "") : null;
    if (!month || kwh === null || kwh < 0 || cost === null || cost < 0) {
      skippedInvalid++;
      if (errors.length < 12) errors.push(`Riga ${i + 1}: mese, kWh o importo non leggibili.`);
      continue;
    }
    const fixed = col.fixed >= 0 ? parseNumber(row[col.fixed] ?? "") : 0;
    const flag = col.provisional >= 0 ? (row[col.provisional] ?? "").toLowerCase() : "";
    bills.push({
      id: crypto.randomUUID(),
      month,
      totalKwh: round(kwh, 1),
      totalEur: round(cost, 2),
      fixedEur: round(fixed ?? 0, 2),
      provisional: /s[iì]|yes|true|provvisor/.test(flag),
      notes: (col.notes >= 0 ? row[col.notes] : "").slice(0, 300),
    });
  }
  return { bills, skippedInvalid, errors };
}
