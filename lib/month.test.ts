import { describe, expect, it } from "vitest";
import { daysOfMonth, figureDeltas, isMonthKey, monthDetail, monthFigures, shiftMonth } from "./month";
import { emptyStore } from "./store";
import { buildMonthRow, monthlyRows } from "./stats";
import type { Charge, LegacyMonth, Trip } from "./types";

function charge(at: string, odometerKm: number, kwh: number, price: number, location: "casa" | "pubblica" = "casa", notes = ""): Charge {
  return {
    id: `${at}-${odometerKm}`,
    at,
    odometerKm,
    kwh,
    pricePerKwh: price,
    totalEur: Math.round(kwh * price * 100) / 100,
    location,
    place: location === "casa" ? "Casa" : "Colonnina",
    notes,
    source: "manuale",
  };
}

function trip(partial: Partial<Trip> & Pick<Trip, "startedAt" | "km">): Trip {
  return {
    id: partial.id ?? partial.startedAt,
    startedAt: partial.startedAt,
    endedAt: partial.endedAt ?? partial.startedAt,
    durationMin: partial.durationMin ?? 30,
    km: partial.km,
    fromLabel: partial.fromLabel ?? "Casa esempio",
    toLabel: partial.toLabel ?? "Ufficio esempio",
    fromLat: null,
    fromLon: null,
    toLat: null,
    toLon: null,
    socStart: partial.socStart ?? 0.8,
    socEnd: partial.socEnd ?? 0.7,
    kwh: partial.kwh === undefined ? 6 : partial.kwh,
    unreliable: partial.unreliable ?? false,
    reason: partial.reason ?? "",
    source: "abrp",
    vehicle: "MG4 XPOWER",
  };
}

function legacy(month: string, km: number, kwh: number): LegacyMonth {
  return {
    month,
    km,
    kwh,
    kwh100: km > 0 ? Math.round((kwh / km) * 1000) / 10 : null,
    costEur: 40,
    euroPerKm: km > 0 ? Math.round((40 / km) * 1000) / 1000 : null,
    freeKwh: 5,
    sessions: 4,
    source: "Esempio",
    billEur: 55,
    tempC: 11,
    provisional: false,
  };
}

describe("chiave del mese", () => {
  it("accetta solo AAAA-MM", () => {
    expect(isMonthKey("2026-11")).toBe(true);
    expect(isMonthKey("2026-00")).toBe(false);
    expect(isMonthKey("2026-13")).toBe(false);
    expect(isMonthKey("2026-6")).toBe(false);
    expect(isMonthKey("novembre")).toBe(false);
  });

  it("sposta il mese oltre il cambio d'anno", () => {
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2026-11", -12)).toBe("2025-11");
    expect(shiftMonth("2026-13", -1)).toBeNull();
    expect(shiftMonth("2026-06", 1.5)).toBeNull();
  });
});

describe("dettaglio del mese", () => {
  it("riusa i totali della lista e confronta il mese prima e l'anno prima", () => {
    const store = emptyStore();
    store.charges = [
      charge("2026-10-02T08:00", 1000, 20, 0.2),
      charge("2026-10-20T08:00", 1300, 22, 0),
      charge("2026-11-04T08:15", 1600, 18, 0.5, "pubblica", "notte"),
      charge("2026-11-18T19:40", 1900, 15, 0.2, "casa", "casa"),
    ];
    store.bills = [
      { id: "b1", month: "2026-11", totalKwh: 40, totalEur: 28.5, fixedEur: 8, provisional: true, notes: "Ottobre Go" },
      { id: "b0", month: "2026-10", totalKwh: 30, totalEur: 20, fixedEur: 8, provisional: false, notes: "" },
    ];
    store.dailyTemps = [
      { date: "2026-11-04", c: 9.5 },
      { date: "2026-11-12", c: 7 },
    ];
    store.legacyMonths = [legacy("2025-11", 800, 150)];
    store.expenses = [
      {
        id: "e1",
        vehicle: "MG4 XPOWER",
        at: "2026-11-06T09:00",
        odometerKm: 1700,
        totalEur: 120,
        category: "Assicurazione esempio",
        place: "Agenzia",
        driver: "",
        paymentMethod: "Carta",
        reason: "",
        notes: "esempio",
      },
      {
        id: "e2",
        vehicle: "MG4 XPOWER",
        at: "2026-10-01T09:00",
        odometerKm: 900,
        totalEur: 10,
        category: "Altro",
        place: "",
        driver: "",
        paymentMethod: "",
        reason: "",
        notes: "",
      },
    ];
    store.maintenance = [
      {
        id: "m1",
        vehicle: "MG4 XPOWER",
        at: "2026-11-20T11:00",
        odometerKm: 1900,
        totalEur: 80,
        category: "Controllo esempio",
        place: "Officina",
        driver: "",
        paymentMethod: "",
        reason: "",
        notes: "",
      },
    ];
    store.wallbox = [
      { id: "w1", startedAt: "2026-11-18T19:40", endedAt: "2026-11-18T22:00", kwh: 16.8, notes: "notturna" },
    ];
    store.trips = [
      trip({ id: "t1", startedAt: "2026-11-04T08:00", km: 10, kwh: 2 }),
      trip({ id: "t2", startedAt: "2026-11-04T18:00", km: 20, kwh: 4 }),
      trip({ id: "t3", startedAt: "2026-11-12T08:00", km: 30, kwh: 9, unreliable: true, reason: "SoC mancante" }),
      trip({ id: "t4", startedAt: "2026-10-02T08:00", km: 40, kwh: 8 }),
    ];

    const detail = monthDetail(store, "2026-11");
    expect(detail.valid).toBe(true);
    if (!detail.valid) return;
    const listed = monthlyRows(store).find((row) => row.month === "2026-11");
    expect(detail.row).toEqual(listed);
    expect(detail.figures.source).toBe("registro");
    expect(detail.figures.km).toBe(listed?.km);
    expect(detail.figures.kwh).toBe(33);
    expect(detail.figures.freeKwh).toBe(0);
    expect(detail.figures.billEur).toBe(28.5);
    expect(detail.figures.provisional).toBe(true);
    expect(detail.figures.sessions).toBe(1);
    expect(detail.figures.temp).toBe(8.3);
    expect(detail.legacyIsPrimary).toBe(false);

    expect(detail.charges.map((item) => item.at)).toEqual(["2026-11-18T19:40", "2026-11-04T08:15"]);
    expect(detail.charges[1].km).toBe(300);
    expect(detail.charges[1].free).toBe(false);
    expect(detail.charges[1].place).toBe("Colonnina");
    expect(detail.charges[1].notes).toBe("notte");
    expect(detail.charges[0].km).toBe(300);

    expect(detail.previous?.month).toBe("2026-10");
    const kmDelta = detail.previous?.deltas.find((item) => item.key === "km");
    expect(kmDelta?.other).toBe(300);
    expect(kmDelta?.delta).toBe(300);
    const billDelta = detail.previous?.deltas.find((item) => item.key === "billEur");
    expect(billDelta?.delta).toBe(8.5);
    const noisy = figureDeltas(
      { ...detail.figures, temp: 10.1 },
      { ...detail.figures, temp: 8.3 },
    ).find((item) => item.key === "temp");
    expect(noisy?.delta).toBe(1.8);

    expect(detail.yearAgo?.month).toBe("2025-11");
    expect(detail.yearAgo?.figures.source).toBe("storico");
    expect(detail.yearAgo?.figures.km).toBe(800);
    expect(detail.yearAgo?.figures.sessions).toBe(4);
    expect(detail.yearAgo?.deltas.find((item) => item.key === "km")?.delta).toBe(detail.figures.km - 800);

    expect(detail.trips.map((item) => item.id)).toEqual(["t3", "t2", "t1"]);
    expect(detail.tripAggregate.trips).toBe(3);
    expect(detail.tripAggregate.km).toBe(60);
    expect(detail.tripAggregate.kwh100).toBe(20);
    expect(detail.trips[2].temp).toBe(9.5);
    expect(detail.trips[2].kwh100).toBe(20);
    expect(detail.trips[0].kwh100).toBeNull();
    expect(detail.trips[0].temp).toBe(7);

    const fourth = detail.days.find((day) => day.date === "2026-11-04");
    expect(fourth).toMatchObject({ temp: 9.5, km: 30, kwh: 6, kwh100: 20, trips: 2 });
    const twelfth = detail.days.find((day) => day.date === "2026-11-12");
    expect(twelfth?.kwh100).toBeNull();
    expect(twelfth?.km).toBe(30);
    expect(detail.chartDays.map((day) => day.date)).toEqual(["2026-11-04"]);

    expect(detail.bills.map((bill) => bill.id)).toEqual(["b1"]);
    expect(detail.expenses.map((item) => item.id)).toEqual(["e1"]);
    expect(detail.maintenance.map((item) => item.id)).toEqual(["m1"]);
    expect(detail.wallbox.map((item) => item.id)).toEqual(["w1"]);
    expect(detail.prevKnown).toBe("2026-10");
    expect(detail.nextKnown).toBeNull();
  });

  it("per un mese solo storico usa i numeri vecchi e salta i mesi vuoti nella navigazione", () => {
    const store = emptyStore();
    store.legacyMonths = [legacy("2024-05", 1000, 180)];
    store.charges = [charge("2024-07-01T08:00", 5000, 10, 0.2)];
    store.months = [{ month: "2024-06", avgTempC: 22, manual: true }];

    const may = monthDetail(store, "2024-05");
    expect(may.valid).toBe(true);
    if (!may.valid) return;
    expect(may.known).toBe(true);
    expect(may.legacyIsPrimary).toBe(true);
    expect(may.figures.km).toBe(1000);
    expect(may.figures.kwh).toBe(180);
    expect(may.figures.sessions).toBe(4);
    expect(may.figures.billEur).toBe(55);
    expect(may.figures.temp).toBe(11);
    expect(may.figures.kmPerKwh).toBeCloseTo(1000 / 180, 2);
    expect(may.charges).toEqual([]);
    expect(may.previous).toBeNull();
    expect(may.yearAgo).toBeNull();
    expect(may.prevKnown).toBeNull();
    expect(may.nextKnown).toBe("2024-06");

    const june = monthDetail(store, "2024-06");
    expect(june.valid).toBe(true);
    if (!june.valid) return;
    expect(june.figures.source).toBe("registro");
    expect(june.figures.km).toBe(0);
    expect(june.figures.temp).toBe(22);
    expect(june.prevKnown).toBe("2024-05");
    expect(june.nextKnown).toBe("2024-07");

    const gap = monthDetail(store, "2024-08");
    expect(gap.valid).toBe(true);
    if (!gap.valid) return;
    expect(gap.known).toBe(false);
    expect(gap.figures.km).toBe(0);
    expect(gap.prevKnown).toBe("2024-07");
    expect(gap.nextKnown).toBeNull();
  });

  it("non sostituisce le ricariche vere con lo storico dello stesso mese", () => {
    const store = emptyStore();
    store.charges = [charge("2026-06-02T08:00", 1000, 10, 0.2), charge("2026-06-20T08:00", 1400, 12, 0.2)];
    store.legacyMonths = [legacy("2026-06", 9999, 999)];
    const detail = monthDetail(store, "2026-06");
    expect(detail.valid).toBe(true);
    if (!detail.valid) return;
    expect(detail.figures.source).toBe("registro");
    expect(detail.figures.km).toBe(400);
    expect(detail.legacy?.km).toBe(9999);
    expect(detail.legacyIsPrimary).toBe(false);
  });

  it("rifiuta un indirizzo che non è un mese", () => {
    expect(monthDetail(emptyStore(), "ciao").valid).toBe(false);
    expect(monthDetail(emptyStore(), "2026-13").valid).toBe(false);
  });

  it("tiene fuori dal grafico i giorni senza un viaggio affidabile", () => {
    const days = daysOfMonth(
      [trip({ startedAt: "2026-01-03T08:00", km: 12, kwh: null, unreliable: true })],
      [{ date: "2026-01-03", c: 4 }, { date: "2026-01-04", c: 5 }, { date: "2026-02-01", c: 6 }],
      "2026-01",
    );
    expect(days.map((day) => day.date)).toEqual(["2026-01-03", "2026-01-04"]);
    expect(days[0].kwh100).toBeNull();
    expect(days[1]).toMatchObject({ temp: 5, trips: 0, km: 0 });
  });

  it("allinea i totali del registro a buildMonthRow", () => {
    const store = emptyStore();
    store.charges = [charge("2026-03-01T08:00", 1000, 20, 0.2), charge("2026-03-10T08:00", 1300, 22, 0)];
    const row = buildMonthRow(store, "2026-03");
    const figures = monthFigures(row, null);
    expect(figures.km).toBe(300);
    expect(figures.freeKwh).toBe(22);
    expect(figures.cost).toBe(4);
    const other = monthFigures(buildMonthRow(store, "2026-02"), null);
    expect(figureDeltas(figures, other).find((item) => item.key === "kwh100")?.delta).toBeNull();
  });
});
