import { NextRequest, NextResponse } from "next/server";
import { toCsv } from "@/lib/csv";
import { billExportRows, chargeExportRows, wallboxExportRows } from "@/lib/export-data";
import { jsonError, requireUser } from "@/lib/guard";
import { writeWorkbook } from "@/lib/read-workbook";
import { locked, readStore } from "@/lib/store";
import { AppError } from "@/lib/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  try {
    requireUser(req);
    const format = req.nextUrl.searchParams.get("format") ?? "xlsx";
    const kind = req.nextUrl.searchParams.get("kind") ?? "tutto";
    const store = await locked(() => readStore());
    if (format === "csv") {
      const table =
        kind === "wallbox" ? wallboxExportRows(store) : kind === "bollette" ? billExportRows(store) : chargeExportRows(store);
      const filename = kind === "wallbox" ? "mg4-wallbox.csv" : kind === "bollette" ? "mg4-bollette.csv" : "mg4-ricariche.csv";
      return new NextResponse(toCsv(table), {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="${filename}"`,
          "Cache-Control": "no-store",
        },
      });
    }
    if (format !== "xlsx") throw new AppError(400, "Formato non valido.");
    const buffer = await writeWorkbook([
      { name: "Ricariche", rows: chargeExportRows(store) },
      { name: "Wallbox", rows: wallboxExportRows(store) },
      { name: "Bollette", rows: billExportRows(store) },
    ]);
    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": 'attachment; filename="mg4-xpower.xlsx"',
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return jsonError(error);
  }
}
