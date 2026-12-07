import { NextRequest, NextResponse } from "next/server";
import { recordsForDeletion } from "@/lib/api-view";
import { buildTrip } from "@/lib/trips";
import type { Trip } from "@/lib/types";
import { buildCharge, chargeInputFromApi } from "@/lib/charges";
import { monthKey } from "@/lib/entries";
import { jsonError } from "@/lib/guard";
import { applyOp, collectRangeIds, parseDeleteRange, type RangeDeletion } from "@/lib/ops";
import { apiTokenConfigured, checkApiToken } from "@/lib/session";
import { locked, readStore, writeStore } from "@/lib/store";
import { AppError, type Bill, type Charge } from "@/lib/types";
import { ensureTemperatures } from "@/lib/weather";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function authorize(req: NextRequest) {
  if (!apiTokenConfigured()) throw new AppError(503, "API_TOKEN non configurato, oppure più corto di 16 caratteri.");
  if (!checkApiToken(req.headers.get("authorization"))) throw new AppError(401, "Token non valido.");
}

function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function asBill(item: unknown): Bill {
  const b = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
  const month = monthKey(String(b.month ?? b.mese ?? "")) ?? "";
  const num = (value: unknown) => {
    const n = typeof value === "number" ? value : Number(String(value ?? "").replace(",", "."));
    return Number.isFinite(n) ? n : 0;
  };
  return {
    id: typeof b.id === "string" ? b.id : crypto.randomUUID(),
    month,
    totalKwh: num(b.totalKwh ?? b.kwh),
    totalEur: num(b.totalEur ?? b.totale ?? b.importo),
    fixedEur: num(b.fixedEur ?? b.fissi),
    provisional: Boolean(b.provisional ?? b.provvisoria),
    notes: String(b.notes ?? b.note ?? ""),
  };
}

export async function POST(req: NextRequest) {
  try {
    authorize(req);
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") throw new AppError(400, "Corpo JSON non valido.");
    const b = body as Record<string, unknown>;
    const charges: Charge[] = list(b.ricariche).map((item) => {
      const input = chargeInputFromApi(item, "drivvo");
      const source = item && typeof item === "object" && (item as { fonte?: string }).fonte === "api" ? "api" : input.source;
      return buildCharge({ ...input, source: source === "api" ? "api" : "drivvo" });
    });
    const storico = b.storicoDashboard && typeof b.storicoDashboard === "object" ? (b.storicoDashboard as { mesi?: unknown }).mesi : b.mesi;
    if (b.solo_anteprima !== undefined && typeof b.solo_anteprima !== "boolean") {
      throw new AppError(400, "solo_anteprima deve essere true o false.");
    }
    const elimina = b.elimina === undefined ? null : parseDeleteRange(b.elimina);
    const preview = Boolean(elimina && (elimina.preview || b.solo_anteprima === true));
    const hasImport = Boolean(
      (b.veicolo && typeof b.veicolo === "object") ||
        charges.length ||
        list(b.spese).length ||
        list(b.manutenzioni).length ||
        list(b.promemoria).length ||
        list(b.bollette).length ||
        list(b.viaggi).length ||
        list(storico).length,
    );

    const result = await locked(async () => {
      let store = await readStore();
      const plan: RangeDeletion | null = elimina ? collectRangeIds(store, elimina.from, elimina.to, elimina.types) : null;
      const record = plan ? recordsForDeletion(store, plan.ids) : null;
      if (elimina && !preview) {
        store = applyOp(store, { op: "delete-range", from: elimina.from, to: elimina.to, types: elimina.types }).store;
      }
      if (preview && !hasImport) {
        return { info: {} as Record<string, number>, temperatureError: null, giorniTemperatura: store.dailyTemps.length, plan, record, wrote: false };
      }
      const info: Record<string, number> = {};
      if (b.veicolo && typeof b.veicolo === "object") {
        store = applyOp(store, { op: "set-vehicle", vehicle: b.veicolo as never }).store;
        info.veicolo = 1;
      }
      if (charges.length) {
        const step = applyOp(store, { op: "import-charges", charges });
        store = step.store;
        info.ricaricheNuove = Number(step.info.added ?? 0);
        info.ricaricheArricchite = Number(step.info.enriched ?? 0);
        info.ricaricheGiaPresenti = Number(step.info.duplicates ?? 0);
      }
      if (list(b.spese).length) {
        const step = applyOp(store, { op: "import-expenses", items: list(b.spese) });
        store = step.store;
        info.speseNuove = Number(step.info.added ?? 0);
        info.speseGiaPresenti = Number(step.info.duplicates ?? 0);
      }
      if (list(b.manutenzioni).length) {
        const step = applyOp(store, { op: "import-maintenance", items: list(b.manutenzioni) });
        store = step.store;
        info.manutenzioniNuove = Number(step.info.added ?? 0);
        info.manutenzioniGiaPresenti = Number(step.info.duplicates ?? 0);
      }
      if (list(b.promemoria).length) {
        const step = applyOp(store, { op: "import-reminders", items: list(b.promemoria) });
        store = step.store;
        info.promemoriaNuovi = Number(step.info.added ?? 0);
        info.promemoriaGiaPresenti = Number(step.info.duplicates ?? 0);
      }
      if (list(b.bollette).length) {
        const step = applyOp(store, { op: "import-bills", bills: list(b.bollette).map(asBill) });
        store = step.store;
        info.bollette = Number(step.info.added ?? 0);
      }
      if (list(b.viaggi).length) {
        const built = list(b.viaggi)
          .map((item) => buildTrip(item, store.vehicle.usableKwh))
          .filter((item): item is Trip => item !== null);
        const step = applyOp(store, { op: "import-trips", trips: built });
        store = step.store;
        info.viaggiNuovi = Number(step.info.added ?? 0);
        info.viaggiArricchiti = Number(step.info.enriched ?? 0);
        info.viaggiGiaPresenti = Number(step.info.duplicates ?? 0);
        info.viaggiScartati = list(b.viaggi).length - built.length;
      }
      if (list(storico).length) {
        const step = applyOp(store, { op: "import-legacy", months: list(storico) });
        store = step.store;
        info.mesiDashboard = Number(step.info.added ?? 0);
      }
      const temps = await ensureTemperatures(store);
      store = temps.store;
      await writeStore(store);
      return { info, temperatureError: temps.error ?? null, giorniTemperatura: store.dailyTemps.length, plan, record, wrote: true };
    });

    const deletion = result.plan
      ? {
          anteprima: preview,
          eliminati: result.plan.counts,
          idEliminati: result.plan.ids,
          ...(preview ? { record: result.record } : {}),
        }
      : {};

    return NextResponse.json({
      ok: true,
      ...(result.wrote
        ? {
            ...result.info,
            giorniTemperatura: result.giorniTemperatura,
            erroreTemperatura: result.temperatureError,
          }
        : {}),
      ...deletion,
    });
  } catch (error) {
    return jsonError(error);
  }
}
