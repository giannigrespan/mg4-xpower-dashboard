"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { Operation } from "@/lib/ops";
import type { StorageMode, Store } from "@/lib/types";

type MutateResult = {
  store: Store;
  storage: StorageMode;
  info?: Record<string, unknown>;
  changed?: boolean;
};

type StoreApi = {
  store: Store | null;
  storage: StorageMode;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  mutate: (op: Operation) => Promise<MutateResult>;
};

const Ctx = createContext<StoreApi | null>(null);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [store, setStore] = useState<Store | null>(null);
  const [storage, setStorage] = useState<StorageMode>("local");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const res = await fetch("/api/store", { cache: "no-store" });
    if (res.status === 401) {
      window.location.href = "/login";
      return;
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error || "Non riesco a leggere l'archivio.");
      setStorage(data.storage || "unconfigured");
      setStore(null);
      setLoading(false);
      return;
    }
    setStore(data.store);
    setStorage(data.storage);
    setError(null);
    setLoading(false);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const syncedFor = useRef("");
  useEffect(() => {
    if (!store?.charges.length) return;
    const key = `${store.charges.length}:${store.tempSyncedOn}`;
    if (syncedFor.current === key) return;
    syncedFor.current = key;
    let alive = true;
    fetch("/api/temperature", { method: "POST" })
      .then(async (res) => {
        if (!alive || !res.ok) return;
        const data = await res.json();
        if (data.store) setStore(data.store);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [store?.charges.length, store?.tempSyncedOn]);

  const mutate = useCallback(async (op: Operation) => {
    const res = await fetch("/api/mutate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(op),
    });
    if (res.status === 401) {
      window.location.href = "/login";
      throw new Error("Accesso richiesto.");
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Operazione non riuscita.");
    setStore(data.store);
    setStorage(data.storage);
    setError(null);
    return data as MutateResult;
  }, []);

  return <Ctx.Provider value={{ store, storage, loading, error, refresh, mutate }}>{children}</Ctx.Provider>;
}

export function useStore() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("Archivio non disponibile.");
  return ctx;
}
