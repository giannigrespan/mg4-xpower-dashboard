import { NextRequest, NextResponse } from "next/server";
import { archiveRecords } from "@/lib/api-view";
import { jsonError } from "@/lib/guard";
import { apiTokenConfigured, checkApiToken } from "@/lib/session";
import { locked, readStore } from "@/lib/store";
import { AppError } from "@/lib/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function authorize(req: NextRequest) {
  if (!apiTokenConfigured()) throw new AppError(503, "API_TOKEN non configurato, oppure più corto di 16 caratteri.");
  if (!checkApiToken(req.headers.get("authorization"))) throw new AppError(401, "Token non valido.");
}

/** Lettura completa dell'archivio. Solo Bearer API_TOKEN, senza PIN e senza il limite di 50 di GET /api/v1/ricariche. */
export async function GET(req: NextRequest) {
  try {
    authorize(req);
    const store = await locked(() => readStore());
    return NextResponse.json(archiveRecords(store), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return jsonError(error);
  }
}
