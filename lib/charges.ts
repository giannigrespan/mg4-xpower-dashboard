import { parseFlexibleDate, parseNumber, round, romeNow } from "./format";
import { AppError, type Charge, type ChargeSource, type LocationKind } from "./types";

export type ChargeInput = {
  at?: string;
  odometerKm: number;
  kwh: number;
  pricePerKwh?: number;
  location?: LocationKind;
  place?: string;
  notes?: string;
  chargeType?: string;
  batteryStart?: number;
  batteryEnd?: number;
  distanceKm?: number;
  durationMin?: number;
  driver?: string;
  paymentMethod?: string;
  reason?: string;
  fullCharge?: boolean;
  declaredConsumption?: number;
  source?: ChargeSource;
};

export function buildCharge(input: ChargeInput, opts?: { id?: string; defaultPrice?: number }): Charge {
  const kwh = input.kwh;
  const odometerKm = input.odometerKm;
  if (!Number.isFinite(kwh) || kwh <= 0 || kwh > 300) {
    throw new AppError(400, "I kWh devono essere maggiori di zero e non oltre 300.");
  }
  if (!Number.isFinite(odometerKm) || odometerKm < 0 || odometerKm > 2_000_000) {
    throw new AppError(400, "I chilometri dell'odometro non sono validi.");
  }
  const fallback = opts?.defaultPrice ?? 0.2;
  const price = input.pricePerKwh === undefined ? fallback : input.pricePerKwh;
  if (!Number.isFinite(price) || price < 0 || price > 5) {
    throw new AppError(400, "Il prezzo al kWh deve essere tra 0 e 5 euro.");
  }
  const at = input.at ? parseFlexibleDate(input.at) : romeNow();
  if (!at) throw new AppError(400, "Data o ora non leggibili.");
  const location: LocationKind = input.location === "pubblica" ? "pubblica" : "casa";
  return {
    id: opts?.id ?? crypto.randomUUID(),
    at,
    odometerKm: round(odometerKm, 1),
    kwh: round(kwh, 3),
    pricePerKwh: round(price, 4),
    totalEur: round(kwh * price, 2),
    location,
    place: (input.place ?? (location === "casa" ? "Casa" : "")).trim().slice(0, 120),
    notes: (input.notes ?? "").trim().slice(0, 500),
    chargeType: clean(input.chargeType, 40),
    batteryStart: percentOrUndefined(input.batteryStart),
    batteryEnd: percentOrUndefined(input.batteryEnd),
    distanceKm: input.distanceKm && input.distanceKm > 0 ? round(input.distanceKm, 1) : undefined,
    durationMin: minutesOrUndefined(input.durationMin),
    driver: clean(input.driver, 80),
    paymentMethod: clean(input.paymentMethod, 80),
    reason: clean(input.reason, 120),
    fullCharge: typeof input.fullCharge === "boolean" ? input.fullCharge : undefined,
    declaredConsumption: finiteIn(input.declaredConsumption, 0, 1000),
    source: input.source ?? "manuale",
  };
}

function clean(value: string | undefined, max: number): string | undefined {
  const text = value?.trim().slice(0, max);
  return text ? text : undefined;
}

function percentOrUndefined(n: number | undefined): number | undefined {
  if (n === undefined || !Number.isFinite(n) || n < 0 || n > 100) return undefined;
  return round(n, 1);
}

function minutesOrUndefined(n: number | undefined): number | undefined {
  if (n === undefined || !Number.isFinite(n) || n < 0 || n > 10000) return undefined;
  return Math.round(n);
}

function finiteIn(n: number | undefined, min: number, max: number): number | undefined {
  if (n === undefined || !Number.isFinite(n) || n < min || n > max) return undefined;
  return round(n, 3);
}

export function sameCharge(a: Pick<Charge, "at" | "odometerKm" | "kwh">, b: Pick<Charge, "at" | "odometerKm" | "kwh">): boolean {
  return (
    a.at.slice(0, 16) === b.at.slice(0, 16) &&
    Math.abs(a.odometerKm - b.odometerKm) < 0.2 &&
    Math.abs(a.kwh - b.kwh) < 0.05
  );
}

function asNumber(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") return parseNumber(value) ?? undefined;
  return undefined;
}

export function chargeInputFromApi(body: unknown, source: ChargeSource = "api"): ChargeInput {
  if (!body || typeof body !== "object") throw new AppError(400, "Corpo della richiesta non valido.");
  const b = body as Record<string, unknown>;
  const odometerKm = asNumber(b.km ?? b.odometro ?? b.odometerKm ?? b.odometer);
  const kwh = asNumber(b.kwh ?? b.kWh ?? b.energia);
  if (odometerKm === undefined) throw new AppError(400, "Manca il campo km (odometro).");
  if (kwh === undefined) throw new AppError(400, "Manca il campo kwh.");
  const priceRaw = b.prezzo ?? b.price ?? b.pricePerKwh;
  const pricePerKwh = priceRaw === undefined || priceRaw === null || priceRaw === "" ? undefined : asNumber(priceRaw);
  if (priceRaw !== undefined && priceRaw !== null && priceRaw !== "" && pricePerKwh === undefined) {
    throw new AppError(400, "Il prezzo non è un numero.");
  }
  const luogo = String(b.luogo ?? b.location ?? "").trim().toLowerCase();
  let location: LocationKind | undefined;
  if (!luogo) location = undefined;
  else if (luogo.startsWith("pub") || luogo === "public" || luogo === "colonnina") location = "pubblica";
  else if (luogo.startsWith("cas") || luogo === "home" || luogo === "wallbox") location = "casa";
  else throw new AppError(400, "Luogo non valido: usa casa o pubblica.");
  const atRaw = b.data ?? b.date ?? b.at;
  const tipoRaw = String(b.tipoRicarica ?? b.tipo ?? b.chargeType ?? "").trim();
  const tipo = /^(ac|dc)\b/i.test(tipoRaw) ? tipoRaw : undefined;
  return {
    at: atRaw === undefined || atRaw === null ? undefined : String(atRaw),
    odometerKm,
    kwh,
    pricePerKwh,
    location,
    place: typeof (b.posto ?? b.place ?? b.stazione ?? b.distributore) === "string" ? String(b.posto ?? b.place ?? b.stazione ?? b.distributore) : undefined,
    notes: typeof (b.note ?? b.notes) === "string" ? String(b.note ?? b.notes) : undefined,
    chargeType: tipo,
    batteryStart: asNumber(b.batteriaIniziale ?? b.batteryStart),
    batteryEnd: asNumber(b.batteriaFinale ?? b.batteryEnd),
    durationMin: asNumber(b.durataMinuti ?? b.durata ?? b.durationMin),
    driver: typeof (b.conducente ?? b.driver) === "string" ? String(b.conducente ?? b.driver) : undefined,
    paymentMethod: typeof (b.pagamento ?? b.paymentMethod) === "string" ? String(b.pagamento ?? b.paymentMethod) : undefined,
    reason: typeof (b.motivo ?? b.reason) === "string" ? String(b.motivo ?? b.reason) : undefined,
    fullCharge: boolish(b.pieno ?? b.fullCharge),
    declaredConsumption: asNumber(b.consumo ?? b.declaredConsumption),
    distanceKm: asNumber(b.distanza ?? b.distanceKm),
    source,
  };
}

function boolish(value: unknown): boolean | undefined {
  if (typeof value === "boolean") return value;
  if (typeof value !== "string" || !value.trim()) return undefined;
  if (/^(s[iì]|yes|true|1)$/i.test(value.trim())) return true;
  if (/^(no|false|0)$/i.test(value.trim())) return false;
  return undefined;
}

export function chargeInputFromForm(body: unknown): ChargeInput {
  return chargeInputFromApi(body, "manuale");
}
