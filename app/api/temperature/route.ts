import { NextRequest, NextResponse } from "next/server";
import { jsonError, requireUser } from "@/lib/guard";
import { locked, readStore, storageMode, writeStore } from "@/lib/store";
import { ensureTemperatures, WEATHER_CREDIT } from "@/lib/weather";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    requireUser(req);
    const result = await locked(async () => {
      const store = await readStore();
      const next = await ensureTemperatures(store);
      if (next.store !== store) await writeStore(next.store);
      return next;
    });
    return NextResponse.json({
      store: result.store,
      storage: storageMode(),
      updated: result.store !== undefined && result.added >= 0 && result.store.tempSyncedOn !== "",
      added: result.added,
      error: result.error ?? null,
      fonte: WEATHER_CREDIT,
    });
  } catch (error) {
    return jsonError(error);
  }
}
