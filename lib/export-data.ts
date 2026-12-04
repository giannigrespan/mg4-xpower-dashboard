import { GROK_BILL_HEADERS, GROK_CHARGE_HEADERS, GROK_WALLBOX_HEADERS } from "./grok";
import { round } from "./format";
import { withDistances } from "./stats";
import type { Store } from "./types";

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
