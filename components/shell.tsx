"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { StoreProvider, useStore } from "./store";

const links = [
  { href: "/", label: "Home" },
  { href: "/ricariche", label: "Ricariche" },
  { href: "/viaggi", label: "Viaggi" },
  { href: "/wallbox", label: "Wallbox" },
  { href: "/bollette", label: "Bollette" },
  { href: "/registro", label: "Registro" },
  { href: "/dati", label: "Dati" },
];

export function Shell({ children }: { children: React.ReactNode }) {
  return (
    <StoreProvider>
      <Frame>{children}</Frame>
    </StoreProvider>
  );
}

function Frame({ children }: { children: React.ReactNode }) {
  const { store, error, storage } = useStore();
  const pathname = usePathname();
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const sync = () => setOnline(navigator.onLine);
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    sync();
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
    };
  }, []);

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.href = "/login";
  }

  const plate = store?.vehicle.plate ? ` · ${store.vehicle.plate}` : "";
  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <h1>{store?.vehicle.name || "MG4 XPOWER"}</h1>
          <p>
            Energia e ricariche{plate}
            {store ? ` · ${store.vehicle.batteryKwh} kWh` : ""}
          </p>
        </div>
        <button className="btn btn-ghost btn-small" type="button" onClick={() => void logout()}>
          Esci
        </button>
      </header>
      <nav className="tabbar" aria-label="Sezioni">
        {links.map((link) => {
          const active = link.href === "/" ? pathname === "/" || pathname.startsWith("/mese/") : pathname.startsWith(link.href);
          return (
            <Link key={link.href} href={link.href} className={active ? "active" : undefined} aria-current={active ? "page" : undefined}>
              <Icon name={link.label} />
              {link.label}
            </Link>
          );
        })}
      </nav>
      <main className="main">
        {!online ? <p className="banner">Sei offline. Puoi guardare l'ultima schermata, ma i dati non si aggiornano.</p> : null}
        {error ? <p className="banner error">{error}</p> : null}
        {storage === "unconfigured" ? (
          <section className="banner error">
            <strong>Archivio non collegato</strong>
            I dati non restano salvati finché non crei uno store Blob privato nel progetto Vercel e lo colleghi. I passaggi sono nella pagina Dati e nel README.
          </section>
        ) : null}
        {children}
      </main>
    </div>
  );
}

function Icon({ name }: { name: string }) {
  const common = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, "aria-hidden": true as const };
  if (name === "Home") {
    return (
      <svg {...common}>
        <path d="M4 11.5 12 4l8 7.5V20a1 1 0 0 1-1 1h-5v-6H10v6H5a1 1 0 0 1-1-1z" />
      </svg>
    );
  }
  if (name === "Ricariche") {
    return (
      <svg {...common}>
        <path d="M13 2 4 14h7l-1 8 10-14h-7z" />
      </svg>
    );
  }
  if (name === "Viaggi") {
    return (
      <svg {...common}>
        <path d="M4 16c2-4 4-4 6 0s4 4 6 0 4-4 4 0" />
        <circle cx="6" cy="16" r="1.4" fill="currentColor" stroke="none" />
        <circle cx="18" cy="16" r="1.4" fill="currentColor" stroke="none" />
      </svg>
    );
  }
  if (name === "Wallbox") {
    return (
      <svg {...common}>
        <rect x="7" y="3" width="10" height="18" rx="2" />
        <path d="M10 7h4M12 17v2" />
      </svg>
    );
  }
  if (name === "Bollette") {
    return (
      <svg {...common}>
        <path d="M7 3h8l3 3v15H7z" />
        <path d="M15 3v4h4M9 12h6M9 16h4" />
      </svg>
    );
  }
  if (name === "Registro") {
    return (
      <svg {...common}>
        <path d="M8 4h9a1 1 0 0 1 1 1v14H8a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" />
        <path d="M8 8h7M8 12h7M8 16h4" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 8v4M12 16h.01" />
    </svg>
  );
}
