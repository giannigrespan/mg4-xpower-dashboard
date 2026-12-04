import { NextRequest, NextResponse } from "next/server";
import { jsonError } from "@/lib/guard";
import { SESSION_COOKIE, checkPin, createSessionToken, pinConfigured, sessionMaxAge } from "@/lib/session";
import { AppError } from "@/lib/types";

const attempts = new Map<string, { count: number; resetAt: number }>();

export async function POST(req: NextRequest) {
  try {
    if (!pinConfigured()) {
      throw new AppError(503, "PIN non configurato. Imposta la variabile APP_PIN su Vercel e rideploy.");
    }
    const ip = (req.headers.get("x-forwarded-for") ?? "locale").split(",")[0].trim();
    const now = Date.now();
    const bucket = attempts.get(ip);
    if (bucket && bucket.resetAt > now && bucket.count >= 8) {
      throw new AppError(429, "Troppi tentativi. Riprova tra qualche minuto.");
    }
    const body = (await req.json().catch(() => null)) as { pin?: string } | null;
    const pin = body?.pin ?? "";
    if (!checkPin(pin)) {
      const current = bucket && bucket.resetAt > now ? bucket : { count: 0, resetAt: now + 10 * 60 * 1000 };
      current.count += 1;
      attempts.set(ip, current);
      throw new AppError(401, "PIN non corretto.");
    }
    attempts.delete(ip);
    const res = NextResponse.json({ ok: true });
    res.cookies.set(SESSION_COOKIE, createSessionToken(), {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: sessionMaxAge,
    });
    return res;
  } catch (error) {
    return jsonError(error);
  }
}
