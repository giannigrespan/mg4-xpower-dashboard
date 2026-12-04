import { NextRequest, NextResponse } from "next/server";
import { jsonError, requireUser } from "@/lib/guard";
import { applyOp, type Operation } from "@/lib/ops";
import { locked, readStore, storageMode, writeStore } from "@/lib/store";
import { AppError } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    requireUser(req);
    const body = (await req.json().catch(() => null)) as Operation | null;
    if (!body || typeof body !== "object" || !("op" in body)) {
      throw new AppError(400, "Operazione mancante.");
    }
    const result = await locked(async () => {
      const current = await readStore();
      const next = applyOp(current, body);
      if (next.changed) await writeStore(next.store);
      return next;
    });
    return NextResponse.json({ store: result.store, storage: storageMode(), info: result.info, changed: result.changed });
  } catch (error) {
    return jsonError(error);
  }
}
