import { NextRequest, NextResponse } from "next/server";
import { toCsv } from "@/lib/csv";
import { billExportRows, chargeExportRows, drivvoChargeRows, expenseExportRows, maintenanceExportRows, reminderExportRows, tripExportRows, wallboxExportRows } from "@/lib/export-data";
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
      const tables: Record<string, { name: string; rows: (string | number)[][] }> = {
        ricariche: { name: "mg4-ricariche.csv", rows: chargeExportRows(store) },
        wallbox: { name: "mg4-wallbox.csv", rows: wallboxExportRows(store) },
        bollette: { name: "mg4-bollette.csv", rows: billExportRows(store) },
        spese: { name: "mg4-spese.csv", rows: expenseExportRows(store) },
        manutenzioni: { name: "mg4-manutenzioni.csv", rows: maintenanceExportRows(store) },
        promemoria: { name: "mg4-promemoria.csv", rows: reminderExportRows(store) },
        viaggi: { name: "mg4-viaggi.csv", rows: tripExportRows(store) },
      };
      const chosen = tables[kind] ?? tables.ricariche;
      const table = chosen.rows;
      const filename = chosen.name;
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
      { name: "Rifornimenti", rows: drivvoChargeRows(store) },
      { name: "Wallbox", rows: wallboxExportRows(store) },
      { name: "Bollette", rows: billExportRows(store) },
      { name: "Spese", rows: expenseExportRows(store) },
      { name: "Manutenzioni", rows: maintenanceExportRows(store) },
      { name: "Promemoria", rows: reminderExportRows(store) },
      { name: "Viaggi", rows: tripExportRows(store) },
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
