import { buildCharge } from "./charges";
import { addDays, addMinutes, round } from "./format";
import type { Bill, Store, WallboxSession } from "./types";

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

  return {
    version: 1,
    vehicle: {
      name: "MG4 XPOWER",
      plate: "ES000MP",
      batteryKwh: 64,
      usableKwh: 61.7,
      defaultPricePerKwh: 0.2,
      active: true,
      kind: "Auto",
      brand: "MG",
      model: "MG4 XPOWER",
      year: 2024,
      vin: "",
      notes: "Anagrafica di esempio",
    },
    charges,
    wallbox,
    bills,
    months: [],
    dailyTemps: [],
    tempSyncedOn: "",
    legacyMonths: [
      {
        month: "2026-06",
        km: 1200,
        kwh: 210,
        kwh100: 17.5,
        costEur: 30,
        euroPerKm: 0.025,
        freeKwh: 12,
        sessions: 6,
        source: "Esempio",
        billEur: 48,
        tempC: 22,
        provisional: false,
      },
    ],
    expenses: [
      {
        id: "esempio-spesa-1",
        vehicle: "MG4 XPOWER",
        at: "2026-10-11T09:00",
        odometerKm: 27000,
        totalEur: 120,
        category: "Assicurazione esempio",
        place: "Agenzia esempio",
        driver: "",
        paymentMethod: "Carta esempio",
        reason: "",
        notes: "Dato di esempio, non reale",
      },
    ],
    maintenance: [
      {
        id: "esempio-manutenzione-1",
        vehicle: "MG4 XPOWER",
        at: "2026-11-06T11:00",
        odometerKm: 27500,
        totalEur: 80,
        category: "Controllo esempio",
        place: "Officina esempio",
        driver: "",
        paymentMethod: "",
        reason: "",
        notes: "Dato di esempio, non reale",
      },
    ],
    trips: [],
    serviceReminders: [
      { id: "esempio-promemoria-1", vehicle: "MG4 XPOWER", kind: "Revisione esempio", dueOn: "2027-06-01", odometerKm: 35000 },
    ],
    reminder: { enabled: true, everyDays: 4, everyKm: 300 },
    updatedAt: new Date(0).toISOString(),
  };
}
