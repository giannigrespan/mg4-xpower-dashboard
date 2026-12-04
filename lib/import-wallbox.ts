import { parseFlexibleDate, parseNumber, round } from "./format";
import type { WallboxSession } from "./types";

export type WallboxImport = {
  sessions: WallboxSession[];
  skippedInvalid: number;
  errors: string[];
};

function norm(value: string): string {
  return value.toLowerCase().replace(/\s+/g, " ").trim();
}

function findHeader(rows: string[][]): number {
  const limit = Math.min(rows.length, 15);
  for (let i = 0; i < limit; i++) {
    const joined = rows[i].map(norm).join(" | ");
    const hasEnergy = /kwh|energia|energy|erogat/.test(joined);
    const hasWhen = /data|date|ora|start|inizio|started/.test(joined);
    if (hasEnergy && hasWhen) return i;
  }
  return -1;
}

function findCol(headers: string[], aliases: string[]): number {
  const normalized = headers.map(norm);
  for (const alias of aliases) {
    const index = normalized.findIndex((h) => h === alias || h.includes(alias));
    if (index >= 0) return index;
  }
  return -1;
}

function minutesBetween(start: string, end: string): number | undefined {
  const a = start.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  const b = end.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!a || !b) return undefined;
  const da = Date.UTC(+a[1], +a[2] - 1, +a[3], +a[4], +a[5]);
  const db = Date.UTC(+b[1], +b[2] - 1, +b[3], +b[4], +b[5]);
  const minutes = Math.round((db - da) / 60000);
  return minutes > 0 ? minutes : undefined;
}

export function importWallboxRows(rows: string[][]): WallboxImport {
  const headerAt = findHeader(rows);
  if (headerAt < 0) {
    return { sessions: [], skippedInvalid: 0, errors: ["Intestazioni wallbox non trovate."] };
  }
  const headers = rows[headerAt];
  const col = {
    start: findCol(headers, ["started at", "inizio", "data ora", "data", "date", "start"]),
    end: findCol(headers, ["ended at", "fine", "end"]),
    energy: findCol(headers, ["total energy", "kwh erogati", "energia", "energy", "kwh", "erogat"]),
    grid: findCol(headers, ["grid energy", "energia rete", "grid"]),
    power: findCol(headers, ["potenza media", "potenza", "power"]),
    duration: findCol(headers, ["durata", "duration"]),
  };
  const sessions: WallboxSession[] = [];
  let skippedInvalid = 0;
  const errors: string[] = [];

  for (let i = headerAt + 1; i < rows.length; i++) {
    const row = rows[i];
    if (!row || row.every((cell) => !cell.trim())) continue;
    const endRaw = col.end >= 0 ? (row[col.end] ?? "").trim() : "";
    if (/^in corso$/i.test(endRaw)) continue;
    const kwh = col.energy >= 0 ? parseNumber(row[col.energy] ?? "") : null;
    if (kwh === null || kwh <= 0) {
      skippedInvalid++;
      continue;
    }
    const startedAt = parseFlexibleDate(col.start >= 0 ? row[col.start] ?? "" : "");
    if (!startedAt) {
      skippedInvalid++;
      if (errors.length < 12) errors.push(`Riga ${i + 1}: data di inizio non leggibile.`);
      continue;
    }
    const endedAt = endRaw ? parseFlexibleDate(endRaw) ?? "" : "";
    const durationCol = col.duration >= 0 ? parseNumber(row[col.duration] ?? "") : null;
    const durationMin = durationCol && durationCol > 0 ? Math.round(durationCol) : endedAt ? minutesBetween(startedAt, endedAt) : undefined;
    const powerCol = col.power >= 0 ? parseNumber(row[col.power] ?? "") : null;
    const powerKw =
      powerCol && powerCol > 0
        ? round(powerCol, 2)
        : durationMin && durationMin > 0
          ? round(kwh / (durationMin / 60), 2)
          : undefined;
    const grid = col.grid >= 0 ? parseNumber(row[col.grid] ?? "") : null;
    sessions.push({
      id: crypto.randomUUID(),
      startedAt,
      endedAt,
      kwh: round(kwh, 3),
      gridKwh: grid && grid > 0 ? round(grid, 3) : undefined,
      powerKw,
      durationMin,
      notes: "",
    });
  }

  return { sessions, skippedInvalid, errors };
}
