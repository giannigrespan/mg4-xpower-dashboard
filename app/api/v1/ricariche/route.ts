import { NextRequest, NextResponse } from "next/server";
import { jsonError } from "@/lib/guard";
import { applyOp } from "@/lib/ops";
import { apiTokenConfigured, checkApiToken } from "@/lib/session";
import { withDistances } from "@/lib/stats";
import { locked, readStore, writeStore } from "@/lib/store";
import { AppError, type Charge } from "@/lib/types";
import { ensureTemperatures } from "@/lib/weather";

export const dynamic = "force-dynamic";

function present(charge: Charge) {
  return {
    id: charge.id,
    data: charge.at,
    km: charge.odometerKm,
    kwh: charge.kwh,
    prezzo: charge.pricePerKwh,
    totale: charge.totalEur,
    luogo: charge.location,
    posto: charge.place,
    note: charge.notes,
    tipoRicarica: charge.chargeType ?? "",
    batteriaIniziale: charge.batteryStart ?? null,
    batteriaFinale: charge.batteryEnd ?? null,
    durataMinuti: charge.durationMin ?? null,
    conducente: charge.driver ?? "",
    pagamento: charge.paymentMethod ?? "",
    motivo: charge.reason ?? "",
  };
}

function authorize(req: NextRequest) {
  if (!apiTokenConfigured()) {
    throw new AppError(503, "API_TOKEN non configurato, oppure più corto di 16 caratteri.");
  }
  if (!checkApiToken(req.headers.get("authorization"))) {
    throw new AppError(401, "Token non valido.");
  }
}

export async function GET(req: NextRequest) {
  try {
    authorize(req);
    const limit = Math.min(50, Math.max(1, Number(req.nextUrl.searchParams.get("limit") ?? 20)));
    const store = await locked(() => readStore());
    const recent = withDistances(store.charges).slice(-limit).reverse();
    const last = recent[0];
    return NextResponse.json({
      ricariche: recent.map(present),
      ultimoKm: last?.odometerKm ?? null,
      prezzoDefault: store.vehicle.defaultPricePerKwh,
    });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    authorize(req);
    const body = await req.json().catch(() => null);
    const result = await locked(async () => {
      const store = await readStore();
      const next = applyOp(store, { op: "add-charge", source: "api", input: body });
      if (!next.changed) return next;
      const temps = await ensureTemperatures(next.store);
      const saved = temps.store;
      await writeStore(saved);
      return { ...next, store: saved };
    });
    const charge = result.info.charge as Charge;
    return NextResponse.json(
      { ricarica: present(charge), duplicata: Boolean(result.info.duplicate) },
      { status: result.info.duplicate ? 200 : 201 },
    );
  } catch (error) {
    return jsonError(error);
  }
}
