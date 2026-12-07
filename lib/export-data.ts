import { GROK_BILL_HEADERS, GROK_CHARGE_HEADERS, GROK_WALLBOX_HEADERS } from "./grok";
import { round } from "./format";
import { withDistances } from "./stats";
import type { MoneyEntry, ServiceReminder, Store } from "./types";

export function chargeExportRows(store: Store): (string | number)[][] {
  const rows = withDistances(store.charges)
    .slice()
    .sort((a, b) => a.at.localeCompare(b.at))
    .map((charge) => {
      const declared = charge.km > 0 ? round((charge.kwh / charge.km) * 100, 1) : "";
      return [
        charge.at.replace("T", " "),
        charge.km || "",
        declared,
        charge.kwh,
        charge.location,
        charge.totalEur,
        charge.odometerKm,
        charge.pricePerKwh,
        charge.place || (charge.location === "casa" ? "Casa" : ""),
        charge.notes,
        charge.chargeType ?? "",
        charge.batteryStart ?? "",
        charge.batteryEnd ?? "",
        charge.durationMin ?? "",
        charge.driver ?? "",
        charge.paymentMethod ?? "",
        charge.reason ?? "",
      ];
    });
  return [[...GROK_CHARGE_HEADERS], ...rows];
}

export function wallboxExportRows(store: Store): (string | number)[][] {
  const rows = [...store.wallbox]
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt))
    .map((session) => [
      session.startedAt.replace("T", " "),
      session.kwh,
      session.powerKw ?? "",
      session.durationMin ?? "",
    ]);
  return [[...GROK_WALLBOX_HEADERS], ...rows];
}

export function billExportRows(store: Store): (string | number)[][] {
  const rows = [...store.bills]
    .sort((a, b) => a.month.localeCompare(b.month))
    .map((bill) => [
      bill.month,
      bill.totalKwh,
      bill.totalEur,
      bill.fixedEur,
      bill.provisional ? "sì" : "no",
      bill.notes,
    ]);
  return [[...GROK_BILL_HEADERS], ...rows];
}

const DRIVVO_CHARGE_HEADERS = [
  "Nome veicolo",
  "Contachilometri (km)",
  "Data",
  "Ora",
  "Carburante",
  "Prezzo / gal",
  "Costo totale",
  "Volume",
  "Pieno",
  "Consumo",
  "Distanza",
  "Tipo di ricarica",
  "Batteria iniziale (%)",
  "Batteria finale (%)",
  "Durata (min)",
  "Distributore di benzina",
  "Conducente",
  "Metodo di pagamento",
  "Motivo",
  "Note",
];

export function drivvoChargeRows(store: Store): (string | number)[][] {
  const rows = withDistances(store.charges)
    .slice()
    .sort((a, b) => a.at.localeCompare(b.at))
    .map((charge) => [
      store.vehicle.model || store.vehicle.name,
      charge.odometerKm,
      charge.at.slice(0, 10).split("-").reverse().join("/"),
      charge.at.slice(11, 16),
      "Elettrico",
      charge.pricePerKwh,
      charge.totalEur,
      charge.kwh,
      charge.fullCharge ? "Sì" : "No",
      charge.declaredConsumption ?? "",
      charge.km || "",
      charge.chargeType ?? "",
      charge.batteryStart ?? "",
      charge.batteryEnd ?? "",
      charge.durationMin ?? "",
      charge.place,
      charge.driver ?? "",
      charge.paymentMethod ?? "",
      charge.reason ?? "",
      charge.notes,
    ]);
  return [DRIVVO_CHARGE_HEADERS, ...rows];
}

function moneyRows(store: Store, items: MoneyEntry[], category: string, place: string): (string | number)[][] {
  const headers = [
    "Nome veicolo",
    "Contachilometri (km)",
    "Data",
    "Ora",
    "Costo totale",
    category,
    place,
    "Conducente",
    "Metodo di pagamento",
    "Motivo",
    "Note",
  ];
  const rows = [...items]
    .sort((a, b) => a.at.localeCompare(b.at))
    .map((item) => [
      item.vehicle || store.vehicle.name,
      item.odometerKm ?? "",
      item.at.slice(0, 10).split("-").reverse().join("/"),
      item.at.slice(11, 16),
      item.totalEur,
      item.category,
      item.place,
      item.driver,
      item.paymentMethod,
      item.reason,
      item.notes,
    ]);
  return [headers, ...rows];
}

export function expenseExportRows(store: Store): (string | number)[][] {
  return moneyRows(store, store.expenses, "Tipologia di spesa", "Spesa locale");
}

export function maintenanceExportRows(store: Store): (string | number)[][] {
  return moneyRows(store, store.maintenance, "Tipologia di manutenzione", "Manutenzione locale");
}

export function reminderExportRows(store: Store): (string | number)[][] {
  const rows = [...store.serviceReminders]
    .sort((a, b) => (a.dueOn || "9999").localeCompare(b.dueOn || "9999"))
    .map((item: ServiceReminder) => [
      item.vehicle || store.vehicle.name,
      item.kind,
      item.dueOn ? item.dueOn.split("-").reverse().join("/") : "",
      item.odometerKm ?? "",
    ]);
  return [["Nome veicolo", "Tipo", "Data", "Contachilometri (km)"], ...rows];
}

export function tripExportRows(store: Store): (string | number)[][] {
  const rows = [...store.trips]
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt))
    .map((trip) => [
      trip.startedAt.replace("T", " "),
      trip.endedAt ? trip.endedAt.replace("T", " ") : "",
      trip.durationMin,
      trip.km,
      trip.fromLabel,
      trip.toLabel,
      trip.socStart ?? "",
      trip.socEnd ?? "",
      trip.kwh ?? "",
      trip.unreliable ? "sì" : "",
      trip.reason,
      trip.vehicle,
    ]);
  return [[
    "Inizio",
    "Fine",
    "Durata min",
    "Distanza km",
    "Partenza",
    "Arrivo",
    "SoC partenza",
    "SoC arrivo",
    "kWh stimati",
    "Inaffidabile",
    "Motivo",
    "Veicolo",
  ], ...rows];
}
