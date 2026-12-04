import { buildCharge } from "./charges";
import { addDays, addMinutes, round } from "./format";
import type { Bill, MonthMeta, Store, WallboxSession } from "./types";

/**
 * Dati chiaramente fittizi, per provare l'interfaccia.
 * Non sono lo storico reale dell'auto.
 */
export function sampleStore(): Store {
  const start = "2026-06-20";
  const charges = Array.from({ length: 16 }, (_, i) => {
    const day = addDays(start, i * 11);
    const kwh = [18, 24.5, 15, 28, 12.4, 22][i % 6];
    const pubblica = i % 5 === 4;
    const gratuita = i % 8 === 7;
    const price = gratuita ? 0 : pubblica ? 0.59 : 0.2;
    const odometerKm = 25000 + i * 210 + (i % 4) * 15;
    const minute = i % 2 === 0 ? "15" : "40";
    const hour = String(7 + (i % 3)).padStart(2, "0");
    return buildCharge(
      {
        at: `${day}T${hour}:${minute}`,
        odometerKm,
        kwh,
        pricePerKwh: price,
        location: pubblica ? "pubblica" : "casa",
        place: pubblica ? "Colonnina esempio" : "Casa esempio",
        notes: "Dato di esempio, non reale",
        source: "esempio",
      },
      { id: `esempio-ricarica-${i + 1}`, defaultPrice: 0.2 },
    );
  });

  const wallbox: WallboxSession[] = charges
    .filter((c) => c.location === "casa")
    .map((c, index) => {
      const kwh = round(c.kwh * 1.12, 1);
      const powerKw = 7.4;
      const durationMin = Math.round((kwh / powerKw) * 60);
      return {
        id: `esempio-wallbox-${index + 1}`,
        startedAt: c.at,
        endedAt: addMinutes(c.at, durationMin),
        kwh,
        powerKw,
        durationMin,
        notes: "Sessione di esempio",
      };
    });

  const byMonth = new Map<string, { home: number }>();
  for (const c of charges) {
    if (c.location !== "casa") continue;
    const month = c.at.slice(0, 7);
    const current = byMonth.get(month) ?? { home: 0 };
    current.home += c.kwh;
    byMonth.set(month, current);
  }
  const bills: Bill[] = [...byMonth.entries()].map(([month, value], index) => ({
    id: `esempio-bolletta-${index + 1}`,
    month,
    totalKwh: round(value.home * 1.12 + 90, 0),
    totalEur: round(value.home * 1.12 * 0.22 + 18, 2),
    fixedEur: 18,
    provisional: index === byMonth.size - 1,
    notes: "Bolletta di esempio",
  }));

  const temps = [22, 25, 24, 18, 12, 7, 5];
  const months: MonthMeta[] = [...byMonth.keys()].sort().map((month, index) => ({
    month,
    avgTempC: temps[index] ?? 10,
  }));

  return {
    version: 1,
    vehicle: {
      name: "MG4 XPOWER",
      plate: "ES000MP",
      batteryKwh: 64,
      defaultPricePerKwh: 0.2,
    },
    charges,
    wallbox,
    bills,
    months,
    reminder: { enabled: true, everyDays: 4, everyKm: 300 },
    updatedAt: new Date(0).toISOString(),
  };
}
