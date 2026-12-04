import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { parseCsv } from "./csv";
import { importSheets } from "./import-all";
import { applyOp } from "./ops";
import { emptyStore } from "./store";
import { monthlyRows } from "./stats";
import { mergeDailyTemps, monthTemp } from "./weather";
import { readWorkbook } from "./read-workbook";

describe("fogli Drivvo al plurale e campi extra", () => {
  const csv = [
    "Nome veicolo,Contachilometri (km),Data,Ora,Carburante,Prezzo / gal,Costo totale,Volume,Pieno,Tipo di ricarica,Batteria iniziale (%),Batteria finale (%),Durata (min),Distributore di benzina,Conducente,Metodo di pagamento,Motivo,Note",
    "Auto esempio,25000,26/08/2025,06:15,Elettrico,0.20,4.00,20,Sì,AC,20,80,95,Casa,Conducente esempio,Carta esempio,notturna,esempio",
    "Auto esempio,25300,27/08/2025,09:00,Benzina,1.8,50,30,Sì,AC,10,90,0,Q8,X,Contanti,,no",
  ].join("\n");

  it("unisce data e ora e conserva AC, batteria, durata e pagamento", () => {
    const parsed = importSheets([{ name: "Rifornimenti", rows: parseCsv(csv) }]);
    expect(parsed.charges).toHaveLength(1);
    expect(parsed.skippedNonElectric).toBe(1);
    expect(parsed.charges[0]).toMatchObject({
      at: "2025-08-26T06:15",
      chargeType: "AC",
      batteryStart: 20,
      batteryEnd: 80,
      durationMin: 95,
      driver: "Conducente esempio",
      paymentMethod: "Carta esempio",
      reason: "notturna",
      fullCharge: true,
      place: "Casa",
      location: "casa",
    });
  });

  it("arricchisce una ricarica già presente senza duplicarla né cambiare i kWh", () => {
    const first = applyOp(emptyStore(), {
      op: "add-charge",
      source: "api",
      input: { data: "2025-08-26T06:15", km: 25000, kwh: 20, prezzo: 0.2, luogo: "casa" },
    });
    const imported = importSheets([{ name: "Rifornimento", rows: parseCsv(csv) }]);
    const second = applyOp(first.store, { op: "import-charges", charges: imported.charges });
    expect(second.store.charges).toHaveLength(1);
    expect(second.info.enriched).toBe(1);
    expect(second.store.charges[0].kwh).toBe(20);
    expect(second.store.charges[0].driver).toBe("Conducente esempio");
    expect(second.store.charges[0].source).toBe("api");
  });
});

describe("spese, manutenzioni, promemoria e storico", () => {
  it("importa i fogli e salta la riga dei totali", async () => {
    const workbook = new ExcelJS.Workbook();
    const spese = workbook.addWorksheet("Spese");
    spese.addRow(["Nome veicolo", "Contachilometri (km)", "Data", "Ora", "Costo totale", "Tipologia di spesa", "Spesa locale", "Conducente", "Metodo di pagamento", "Motivo", "Note"]);
    spese.addRow(["Auto esempio", 1000, "11/10/2026", "09:00", 120, "Assicurazione esempio", "Agenzia esempio", "", "Carta", "", "esempio"]);
    const manu = workbook.addWorksheet("Manutenzioni");
    manu.addRow(["Nome veicolo", "Contachilometri (km)", "Data", "Ora", "Costo totale", "Tipologia di manutenzione", "Manutenzione locale", "Note"]);
    manu.addRow(["Auto esempio", 1100, "06/11/2026", "11:00", 80, "Controllo esempio", "Officina esempio", "esempio"]);
    manu.addRow(["", "", "", "TOTAL=", 80]);
    const prom = workbook.addWorksheet("Promemoria");
    prom.addRow(["Nome veicolo", "Tipo", "Data", "Contachilometri (km)"]);
    prom.addRow(["Auto esempio", "Revisione esempio", "01/06/2027", 35000]);
    const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
    const parsed = importSheets(await readWorkbook(buffer));
    expect(parsed.expenses).toHaveLength(1);
    expect(parsed.expenses[0]).toMatchObject({ totalEur: 120, category: "Assicurazione esempio", at: "2026-10-11T09:00" });
    expect(parsed.maintenance).toHaveLength(1);
    expect(parsed.serviceReminders[0]).toMatchObject({ dueOn: "2027-06-01", odometerKm: 35000, kind: "Revisione esempio" });

    let store = emptyStore();
    store.charges = [{ id: "c", at: "2026-01-01T08:00", odometerKm: 1, kwh: 1, pricePerKwh: 0.2, totalEur: 0.2, location: "casa", place: "", notes: "", source: "manuale" }];
    store = applyOp(store, { op: "import-expenses", items: parsed.expenses }).store;
    store = applyOp(store, { op: "import-legacy", months: [{ mese: "Mar 2026", km: 10, kwh: 2, costo: 1, euroKm: 0.1, kwhGratuiti: 0, sessioni: 3, fonte: "Esempio", bolletta: 15, temp: 10 }] }).store;
    expect(store.charges).toHaveLength(1);
    expect(store.expenses).toHaveLength(1);
    expect(store.legacyMonths[0]).toMatchObject({ month: "2026-03", sessions: 3, billEur: 15 });
    expect(store.bills[0]).toMatchObject({ month: "2026-03", totalEur: 15, totalKwh: 0 });
    const again = applyOp(store, { op: "import-legacy", months: [{ mese: "2026-03", km: 10, kwh: 2, costo: 1, sessioni: 3, bolletta: 99 }] });
    expect(again.store.bills).toHaveLength(1);
    expect(again.store.bills[0].totalEur).toBe(15);
  });
});

describe("temperature di Treviso", () => {
  it("non sovrascrive i giorni già memorizzati, tranne gli ultimi due", () => {
    const merged = mergeDailyTemps(
      [{ date: "2026-12-01", c: 4 }, { date: "2026-12-03", c: 1 }],
      [{ date: "2026-12-01", c: 9 }, { date: "2026-12-03", c: 8 }, { date: "2026-12-04", c: 3 }],
      "2026-12-04",
    );
    expect(merged).toEqual([
      { date: "2026-12-01", c: 4 },
      { date: "2026-12-03", c: 8 },
      { date: "2026-12-04", c: 3 },
    ]);
  });

  it("usa la media dei giorni e lascia vincere la correzione manuale", () => {
    const store = emptyStore();
    store.dailyTemps = [
      { date: "2026-06-01", c: 20 },
      { date: "2026-06-02", c: 22 },
    ];
    store.charges = [{ id: "c", at: "2026-06-01T08:00", odometerKm: 1, kwh: 10, pricePerKwh: 0.2, totalEur: 2, location: "casa", place: "", notes: "", source: "manuale" }];
    expect(monthTemp(store, "2026-06").c).toBe(21);
    expect(monthlyRows(store)[0].temp).toBe(21);
    const corrected = applyOp(store, { op: "set-month", month: "2026-06", avgTempC: 30 });
    expect(monthTemp(corrected.store, "2026-06")).toEqual({ c: 30, manual: true });
    const cleared = applyOp(corrected.store, { op: "set-month", month: "2026-06", avgTempC: null });
    expect(monthTemp(cleared.store, "2026-06").c).toBe(21);
  });
});
