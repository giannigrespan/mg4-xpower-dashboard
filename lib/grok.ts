/**
 * Intestazioni che il progetto MG-Xpower (src/driveSync.ts, identifyAndParseCsv)
 * classifica da sole come Drivvo, wallbox o bolletta.
 *
 * Il rilevamento Drivvo richiede UNA colonna che contenga insieme
 * (km oppure distanza) e (ricarica, dichiarato, caricata oppure drivvo).
 */

export const GROK_CHARGE_HEADERS = [
  "Data",
  "Km percorsi drivvo",
  "Consumo dichiarato",
  "Energia caricata kWh",
  "Tipo ricarica",
  "Costo ricarica EUR",
  "Odometro km",
  "Prezzo EUR per kWh",
  "Luogo",
  "Note",
  "Tipo AC DC",
  "Batteria iniziale %",
  "Batteria finale %",
  "Durata min",
  "Conducente",
  "Metodo di pagamento",
  "Motivo",
] as const;

export const GROK_WALLBOX_HEADERS = [
  "Data ora",
  "kWh erogati wallbox",
  "Potenza media kW",
  "Durata minuti",
] as const;

export const GROK_BILL_HEADERS = [
  "Mese",
  "Consumo totale kWh",
  "Costo totale EUR",
  "Costi fissi EUR",
  "Provvisoria",
  "Note",
] as const;

export type GrokKind = "drivvo" | "wallbox" | "bollette" | "abrp" | "unknown";

export function grokKind(headers: string[]): GrokKind {
  const header = headers.map((h) => h.toLowerCase().trim());
  const isAbrp = header.some(
    (h) => h.includes("soc") || h.includes("inizio %") || h.includes("fine %") || h.includes("abrp"),
  );
  const isDrivvo = header.some(
    (h) =>
      (h.includes("km") || h.includes("distanza")) &&
      (h.includes("ricarica") || h.includes("dichiarato") || h.includes("caricata") || h.includes("drivvo")),
  );
  const isWallbox = header.some(
    (h) => h.includes("erogati") || h.includes("wallbox") || h.includes("potenza media") || h.includes("durata"),
  );
  const isBolletta = header.some((h) => h.includes("mese") || h.includes("costo totale") || h.includes("bolletta"));
  if (isAbrp) return "abrp";
  if (isDrivvo) return "drivvo";
  if (isWallbox) return "wallbox";
  if (isBolletta) return "bollette";
  return "unknown";
}
