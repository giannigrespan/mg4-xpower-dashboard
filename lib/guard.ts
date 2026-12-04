import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE, isValidSession } from "./session";
import { StorageNotConfiguredError } from "./store";
import { AppError } from "./types";

export function requireUser(req: NextRequest) {
  if (!isValidSession(req.cookies.get(SESSION_COOKIE)?.value)) {
    throw new AppError(401, "Accesso richiesto.");
  }
}

export function jsonError(error: unknown) {
  if (error instanceof StorageNotConfiguredError) {
    return NextResponse.json({ error: error.message, storage: "unconfigured" }, { status: 503 });
  }
  if (error instanceof AppError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  const message = error instanceof Error ? error.message : "Errore imprevisto.";
  console.error(message);
  return NextResponse.json({ error: "Errore imprevisto." }, { status: 500 });
}
