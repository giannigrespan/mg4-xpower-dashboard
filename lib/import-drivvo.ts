import { buildCharge, type ChargeInput } from "./charges";
import { parseNumber } from "./format";
import type { Charge } from "./types";

export type DrivvoImport = {
  charges: Charge[];
  skippedNonElectric: number;
  skippedInvalid: number;
  errors: string[];
};

function norm(value: string): string {
  return value.toLowerCase().replace(/\s+/g, " ").trim();
}

function findHeader(rows: string[][]): number {
  const limit = Math.min(rows.length, 25);
  for (let i = 0; i < limit; i++) {
    const joined = rows[i].map(norm).join(" | ");
    const hasDate = /(^|\s)data(\s|$)|(^|\s)date(\s|$)/.test(joined) || joined.includes("data");
    const hasOdo = /contachilometri|odometro|odometer/.test(joined);
    const hasVol = /volume|quantit|energia caricata/.test(joined);
    if (hasDate && (hasOdo || hasVol)) return i;
  }
  return -1;
}

function findCol(headers: string[], aliases: string[]): number {
  const normalized = headers.map(norm);
  for (const alias of aliases) {
    const index = normalized.findIndex((h) => h === alias || h.startsWith(`${alias} `) || h.startsWith(`${alias}(`) || h.includes(alias));
    if (index >= 0) return index;
  }
  return -1;
}

function findVolume(headers: string[]): number {
  const normalized = headers.map(norm);
  const direct = normalized.findIndex(
    (h) => h === "volume" || h.startsWith("volume ") || h.startsWith("volume(") || h.includes("quantit") || h === "litri" || h.includes("kwh caric") || h.includes("energia caricata"),
  );
  if (direct >= 0) return direct;
  return normalized.findIndex((h) => h.includes("kwh") && !h.includes("prezzo") && !h.includes("costo") && !h.includes("100") && !h.includes("consumo"));
}

function isElectricFuel(fuel: string): boolean {
  const s = fuel.trim().toLowerCase();
  if (!s) return true;
  return /elettr|electric|kwh|bev|corrente/.test(s);
}

function locationFrom(station: string, tipo: string): "casa" | "pubblica" {
  const place = station.toLowerCase();
  const kind = tipo.toLowerCase();
  if (/casa|home|wallbox|silla|garage/.test(place)) return "casa";
  if (/^casa|^home/.test(kind)) return "casa";
  if (/^pubblic/.test(kind)) return "pubblica";
  if (!place.trim()) return "casa";
  return "pubblica";
}

export function importDrivvoRows(rows: string[][], defaultPrice = 0.2): DrivvoImport {
  const headerAt = findHeader(rows);
  if (headerAt < 0) {
    return { charges: [], skippedNonElectric: 0, skippedInvalid: 0, errors: ["Intestazioni Drivvo non trovate (serve almeno data e odometro o volume)."] };
  }
  const headers = rows[headerAt];
  const col = {
    date: findCol(headers, ["data", "date"]),
    odo: findCol(headers, ["contachilometri", "odometro", "odometer"]),
    fuel: findCol(headers, ["carburante", "combustibile", "tipo di carburante", "fuel"]),
    price: findCol(headers, ["prezzo / kwh", "prezzo/kwh", "prezzo al kwh", "prezzo unitario", "prezzo", "price"]),
    cost: findCol(headers, ["costo totale", "costo ricarica", "total cost", "costo"]),
    volume: findVolume(headers),
    distance: findCol(headers, ["distanza", "distance"]),
    station: findCol(headers, ["distributore", "stazione", "posto", "station", "luogo"]),
    notes: findCol(headers, ["note", "notes", "osserv"]),
    chargeType: headers.map(norm).findIndex((h) => (h.includes("ricarica") || h.includes("charging")) && !h.includes("carburante") && !h.includes("costo") && !h.includes("prezzo")),
    batteryStart: findCol(headers, ["batteria iniziale"]),
    batteryEnd: findCol(headers, ["batteria finale"]),
  };

  const charges: Charge[] = [];
  let skippedNonElectric = 0;
  let skippedInvalid = 0;
  const errors: string[] = [];

  for (let i = headerAt + 1; i < rows.length; i++) {
    const row = rows[i];
    if (!row || row.every((cell) => !cell.trim())) continue;
    const line = i + 1;
    const fuel = col.fuel >= 0 ? row[col.fuel] ?? "" : "";
    if (fuel.trim() && !isElectricFuel(fuel)) {
      skippedNonElectric++;
      continue;
    }
    const kwh = col.volume >= 0 ? parseNumber(row[col.volume] ?? "") : null;
    const odo = col.odo >= 0 ? parseNumber(row[col.odo] ?? "") : null;
    if (kwh === null || kwh <= 0) {
      skippedInvalid++;
      if (errors.length < 12) errors.push(`Riga ${line}: kWh mancanti o a zero.`);
      continue;
    }
    if (odo === null) {
      skippedInvalid++;
      if (errors.length < 12) errors.push(`Riga ${line}: odometro mancante.`);
      continue;
    }
    const priceCell = col.price >= 0 ? parseNumber(row[col.price] ?? "") : null;
    const costCell = col.cost >= 0 ? parseNumber(row[col.cost] ?? "") : null;
    let pricePerKwh: number;
    if (priceCell !== null) pricePerKwh = priceCell;
    else if (costCell !== null && kwh > 0) pricePerKwh = roundPrice(costCell / kwh);
    else pricePerKwh = defaultPrice;
    const station = col.station >= 0 ? row[col.station] ?? "" : "";
    const tipo = col.chargeType >= 0 ? row[col.chargeType] ?? "" : "";
    const distance = col.distance >= 0 ? parseNumber(row[col.distance] ?? "") : null;
    const input: ChargeInput = {
      at: col.date >= 0 ? row[col.date] : undefined,
      odometerKm: odo,
      kwh,
      pricePerKwh,
      location: locationFrom(station, tipo),
      place: station,
      notes: col.notes >= 0 ? row[col.notes] : "",
      chargeType: /^(ac|dc)\b/i.test(tipo.trim()) ? tipo.trim() : undefined,
      batteryStart: col.batteryStart >= 0 ? parseNumber(row[col.batteryStart] ?? "") ?? undefined : undefined,
      batteryEnd: col.batteryEnd >= 0 ? parseNumber(row[col.batteryEnd] ?? "") ?? undefined : undefined,
      distanceKm: distance && distance > 0 ? distance : undefined,
      source: "drivvo",
    };
    try {
      charges.push(buildCharge(input, { defaultPrice }));
    } catch (error) {
      skippedInvalid++;
      if (errors.length < 12) errors.push(`Riga ${line}: ${error instanceof Error ? error.message : "non valida"}`);
    }
  }

  return { charges, skippedNonElectric, skippedInvalid, errors };
}

function roundPrice(n: number): number {
  return Math.round(n * 10000) / 10000;
}
