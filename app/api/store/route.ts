import { NextRequest, NextResponse } from "next/server";
import { jsonError, requireUser } from "@/lib/guard";
import { locked, readStore, storageMode } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    requireUser(req);
    const store = await locked(() => readStore());
    return NextResponse.json(
      { store, storage: storageMode() },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return jsonError(error);
  }
}
