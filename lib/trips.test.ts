import { describe, expect, it } from "vitest";
import { parseCsv } from "./csv";
import { importSheets } from "./import-all";
import { applyOp } from "./ops";
import { emptyStore } from "./store";
import { assessTrip, consumptionByLength, consumptionByTemperature, importAbrpRows, parseDurationMin, parsePlace, tripStats } from "./trips";

const header = "Attività,Orario di inizio,Orario di fine,Durata,Distanza [km],Luogo di partenza,Luogo di arrivo,SoC alla partenza,SoC di arrivo,Energia aggiunta [kWh],Contachilometri alla partenza [km],Contachilometri all'arrivo [km],Veicolo";

function guida(start: string, end: string, duration: string, km: number, socStart: number, socEnd: number) {
  return `Guida,${start},${end},${duration},${km},"45.100000, 12.200000\n(Via Esempio)","45.200000, 12.300000\n(Via Destinazione)",${socStart},${socEnd},,,,"MG esempio"`;
}

describe("viaggi ABRP", () => {
  it("legge ore e minuti e il luogo con coordinate", () => {
    expect(parseDurationMin("1 ore 13 min")).toBe(73);
    expect(parseDurationMin("29 min")).toBe(29);
    expect(parsePlace("45.100000, 12.200000\n(Via Esempio)")).toEqual({ label: "Via Esempio", lat: 45.1, lon: 12.2 });
  });

  it("segna inaffidabili i SoC mancanti, i glitch, i tratti corti e i consumi estremi", () => {
    expect(assessTrip(0, 0, 40, 61.7).reason).toBe("SoC mancante");
    expect(assessTrip(0.5, 0.5, 20, 61.7).unreliable).toBe(true);
    expect(assessTrip(0.8, 0.7, 2, 61.7).reason).toBe("Sotto 3 km");
    const wild = assessTrip(0.9, 0.1, 5, 61.7);
    expect(wild.unreliable).toBe(true);
    const steady = assessTrip(0.8, 0.65, 40, 61.7);
    expect(steady.unreliable).toBe(false);
    expect(steady.kwh).toBeCloseTo(61.7 * 0.15, 2);
  });

  it("importa solo le guide e non duplica un export sovrapposto", () => {
    const csv = [
      "ABRP Activities",
      "",
      header,
      guida("02/11/2025 08:15", "02/11/2025 09:02", "47 min", 38, 0.8, 0.65),
      guida("02/11/2025 18:00", "02/11/2025 18:02", "2 min", 1, 0.5, 0.49),
      guida("03/11/2025 08:00", "03/11/2025 08:40", "40 min", 30, 0, 0),
      "Ricarica,03/11/2025 21:00,03/11/2025 23:00,2 ore,0,,,,0.5,0.5,0,,,MG esempio",
      "648 tragitti,,,9 giorni 54 min,15954,,,,,,,,",
    ].join("\n");
    const parsed = importAbrpRows(parseCsv(csv));
    expect(parsed.trips).toHaveLength(3);
    expect(parsed.trips[0]).toMatchObject({ startedAt: "2025-11-02T08:15", km: 38, fromLabel: "Via Esempio", unreliable: false, source: "abrp" });
    expect(parsed.trips[2].socStart).toBeNull();
    const sheets = importSheets([{ name: "ABRP 2025-10-24 to 2026-11-22", rows: parseCsv(csv) }]);
    expect(sheets.trips).toHaveLength(3);
    expect(sheets.charges).toHaveLength(0);
    let store = emptyStore();
    store = applyOp(store, { op: "import-trips", trips: parsed.trips }).store;
    const again = applyOp(store, { op: "import-trips", trips: parsed.trips });
    expect(again.info).toMatchObject({ added: 0, duplicates: 3 });
    expect(again.store.trips).toHaveLength(3);
    const stats = tripStats(again.store.trips);
    expect(stats.trips).toBe(3);
    expect(stats.reliable).toBe(1);
    expect(consumptionByLength(again.store.trips).find((item) => item.label === "30–60 km")?.kwh100).toBeTypeOf("number");
    const temps = consumptionByTemperature(again.store.trips, [{ date: "2025-11-02", c: 11.2 }]);
    expect(temps[0].label).toBe("10–15 °C");
    const removed = applyOp(again.store, { op: "delete-range", from: "2025-11-02", to: "2025-11-02", types: ["viaggi"] });
    expect(removed.store.trips.map((trip) => trip.startedAt.slice(0, 10))).toEqual(["2025-11-03"]);
  });
});
