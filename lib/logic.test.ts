import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { parseCsv } from "./csv";
import { chargeExportRows, billExportRows, wallboxExportRows } from "./export-data";
import { grokKind } from "./grok";
import { importSheets } from "./import-all";
import { importDrivvoRows } from "./import-drivvo";
import { emptyStore } from "./store";
import { applyOp } from "./ops";
import { readWorkbook } from "./read-workbook";
import { addDays, romeNow } from "./format";
import { reminderStatus, withDistances, periodStats, monthlyRows } from "./stats";
import { sampleStore } from "./sample";
import { createSessionToken, isValidSession, checkPin } from "./session";

describe("date e sessione", () => {
  it("converte l'ora UTC in ora di Roma", () => {
    expect(romeNow(new Date("2026-12-04T06:30:00Z"))).toBe("2026-12-04T07:30");
  });

  it("firma e verifica il cookie", () => {
    process.env.APP_PIN = "123456";
    process.env.SESSION_SECRET = "segreto-di-prova-lungo";
    expect(checkPin("123456")).toBe(true);
    expect(checkPin("000000")).toBe(false);
    const token = createSessionToken();
    expect(isValidSession(token)).toBe(true);
    expect(isValidSession(`${token}x`)).toBe(false);
  });
});

describe("statistiche", () => {
  it("attribuisce i km alla differenza di odometro", () => {
    const store = emptyStore();
    store.charges = [
      charge("2026-03-01T08:00", 1000, 20, 0.2),
      charge("2026-03-10T08:00", 1300, 22, 0),
      charge("2026-04-02T08:00", 1600, 18, 0.5, "pubblica"),
    ];
    const enriched = withDistances(store.charges);
    expect(enriched.map((c) => c.km)).toEqual([0, 300, 300]);
    const march = periodStats(enriched.filter((c) => c.at.startsWith("2026-03")));
    expect(march.km).toBe(300);
    expect(march.kwh).toBe(42);
    expect(march.freeKwh).toBe(22);
    expect(march.cost).toBe(4);
    expect(march.kmPerKwh).toBeCloseTo(300 / 42, 2);
    const rows = monthlyRows(store);
    expect(rows.map((r) => r.month)).toEqual(["2026-03", "2026-04"]);
    expect(rows[1].publicKwh).toBe(18);
  });

  it("calcola il promemoria sui giorni e sull'odometro", () => {
    const store = emptyStore();
    store.reminder = { enabled: true, everyDays: 3, everyKm: 250 };
    store.charges = [charge("2026-12-01T08:00", 5000, 10, 0.2)];
    const soon = reminderStatus(store, "2026-12-03");
    expect(soon?.overdue).toBe(false);
    expect(soon?.text).toContain("5.250");
    const late = reminderStatus(store, "2026-12-05");
    expect(late?.overdue).toBe(true);
  });
});

describe("operazioni", () => {
  it("usa 0,20 euro se il prezzo manca e non duplica la stessa ricarica", () => {
    const first = applyOp(emptyStore(), {
      op: "add-charge",
      source: "api",
      input: { data: "2026-12-04T07:30", km: 25000, kwh: 18.4, luogo: "casa" },
    });
    const created = first.info.charge as { pricePerKwh: number; totalEur: number; source: string };
    expect(created.pricePerKwh).toBe(0.2);
    expect(created.totalEur).toBe(3.68);
    expect(created.source).toBe("api");
    const second = applyOp(first.store, {
      op: "add-charge",
      input: { data: "2026-12-04T07:30", km: 25000, kwh: 18.4 },
    });
    expect(second.changed).toBe(false);
    expect(second.info.duplicate).toBe(true);
    expect(second.store.charges).toHaveLength(1);
  });

  it("accetta il prezzo zero come ricarica gratuita", () => {
    const result = applyOp(emptyStore(), {
      op: "add-charge",
      input: { data: "2026-12-04T07:30", km: 100, kwh: 10, prezzo: 0, luogo: "pubblica" },
    });
    const created = result.info.charge as { totalEur: number; location: string };
    expect(created.totalEur).toBe(0);
    expect(created.location).toBe("pubblica");
  });
});

describe("import Drivvo ed export Grok", () => {
  const csv = [
    "##Refuelling",
    '"Contachilometri (km)","Data","Carburante","Prezzo / kWh","Costo totale","Volume","Pieno","Consumo","Distanza","Tipo di ricarica","Distributore di benzina","Note"',
    '"25000.0","2025-08-26 08:15:02","Elettrico","0.2","7.8","39","Sì","5,1 km/kWh","","AC","Casa","esempio"',
    '"25320.0","2025-08-28 09:26:49","Elettrico","0.45","4.32","9.6","Sì","","320.0","DC","Colonnina Nord","esempio"',
    '"25600.0","2025-08-30 18:00:00","Benzina","1.8","90","50","Sì","","280","", "Q8","no"',
  ].join("\n");

  it("legge il foglio Rifornimento e scarta il carburante non elettrico", () => {
    const rows = parseCsv(csv);
    const parsed = importDrivvoRows(rows);
    expect(parsed.skippedNonElectric).toBe(1);
    expect(parsed.charges).toHaveLength(2);
    expect(parsed.charges[0]).toMatchObject({
      odometerKm: 25000,
      kwh: 39,
      pricePerKwh: 0.2,
      totalEur: 7.8,
      location: "casa",
      place: "Casa",
    });
    expect(parsed.charges[0].at.startsWith("2025-08-26T08:15")).toBe(true);
    expect(parsed.charges[1].location).toBe("pubblica");
    expect(parsed.charges[1].place).toBe("Colonnina Nord");
  });

  it("produce CSV che MG-Xpower classifica e che si reimportano", () => {
    const store = emptyStore();
    store.charges = importDrivvoRows(parseCsv(csv)).charges;
    store.wallbox = [
      { id: "w1", startedAt: "2025-08-26T22:00", endedAt: "2025-08-27T06:00", kwh: 43.7, powerKw: 7.4, durationMin: 480, notes: "" },
    ];
    store.bills = [
      { id: "b1", month: "2025-08", totalKwh: 310, totalEur: 74.4, fixedEur: 14, provisional: false, notes: "esempio" },
    ];
    const charges = chargeExportRows(store);
    const wallbox = wallboxExportRows(store);
    const bills = billExportRows(store);
    expect(grokKind(charges[0].map(String))).toBe("drivvo");
    expect(grokKind(wallbox[0].map(String))).toBe("wallbox");
    expect(grokKind(bills[0].map(String))).toBe("bollette");

    const again = importSheets([
      { name: "Ricariche", rows: charges.map((row) => row.map(String)) },
      { name: "Wallbox", rows: wallbox.map((row) => row.map(String)) },
      { name: "Bollette", rows: bills.map((row) => row.map(String)) },
    ]);
    expect(again.charges.map((c) => c.odometerKm).sort()).toEqual([25000, 25320]);
    expect(again.charges.find((c) => c.odometerKm === 25320)?.location).toBe("pubblica");
    expect(again.sessions).toHaveLength(1);
    expect(again.sessions[0].kwh).toBe(43.7);
    expect(again.bills[0]).toMatchObject({ month: "2025-08", totalEur: 74.4 });
  });

  it("legge un xlsx con il foglio Rifornimento e una data Excel", async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Rifornimento");
    sheet.addRow(["Veicolo di esempio"]);
    sheet.addRow(["Contachilometri (km)", "Data", "Carburante", "Prezzo / kWh", "Costo totale", "Volume", "Distributore di benzina", "Note"]);
    sheet.addRow([41000, new Date("2025-08-26T06:15:00Z"), "Elettrico", 0.2, 4, 20, "Casa", "esempio fittizio"]);
    sheet.addRow([41200, "2025-08-27 09:00:00", "Diesel", 1.7, 80, 40, "Q8", "da ignorare"]);
    const other = workbook.addWorksheet("Spesa");
    other.addRow(["Data", "Importo"]);
    other.addRow(["2025-08-01", 12]);
    const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
    const sheets = await readWorkbook(buffer);
    const parsed = importSheets(sheets);
    expect(parsed.usedSheets).toContain("Rifornimento");
    expect(parsed.usedSheets).not.toContain("Spesa");
    expect(parsed.skippedNonElectric).toBe(1);
    expect(parsed.charges).toHaveLength(1);
    expect(parsed.charges[0].at).toBe("2025-08-26T06:15");
    expect(parsed.charges[0].kwh).toBe(20);
    expect(parsed.charges[0].location).toBe("casa");
  });
});

describe("dati di esempio", () => {
  it("non contiene riferimenti personali e copre più mesi", () => {
    const store = sampleStore();
    const blob = JSON.stringify(store);
    expect(blob).not.toMatch(/GP521VR|Grespan|Spresiano/i);
    expect(store.charges.length).toBeGreaterThan(10);
    expect(store.charges.some((c) => c.pricePerKwh === 0)).toBe(true);
    expect(store.charges.some((c) => c.location === "pubblica")).toBe(true);
    expect(store.vehicle.plate).toBe("ES000MP");
    const months = new Set(store.charges.map((c) => c.at.slice(0, 7)));
    expect(months.has("2026-06")).toBe(true);
    expect(months.has("2026-12")).toBe(true);
    expect(addDays("2026-06-20", 11 * 15)).toBe("2026-12-02");
  });
});

function charge(at: string, odometerKm: number, kwh: number, price: number, location: "casa" | "pubblica" = "casa") {
  return {
    id: `${at}-${odometerKm}`,
    at,
    odometerKm,
    kwh,
    pricePerKwh: price,
    totalEur: Math.round(kwh * price * 100) / 100,
    location,
    place: location === "casa" ? "Casa" : "Colonnina",
    notes: "",
    source: "manuale" as const,
  };
}
