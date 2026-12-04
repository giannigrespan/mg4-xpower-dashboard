"use client";

import { useEffect } from "react";
import { romeToday } from "@/lib/format";
import { reminderStatus } from "@/lib/stats";
import type { Store } from "@/lib/types";

export function ReminderBanner({ store }: { store: Store }) {
  const status = reminderStatus(store);
  useEffect(() => {
    if (!status?.overdue || typeof Notification === "undefined" || Notification.permission !== "granted") return;
    const key = `mg4-promemoria-${romeToday()}`;
    if (localStorage.getItem(key)) return;
    localStorage.setItem(key, "1");
    new Notification("MG4 XPOWER", { body: status.text, icon: "/icons/icon-192.png" });
  }, [status]);
  if (!status) return null;
  return (
    <section className={status.overdue ? "banner overdue" : "banner"}>
      <strong>{status.overdue ? "Promemoria ricarica" : "Prossima ricarica"}</strong>
      {status.text}
    </section>
  );
}
