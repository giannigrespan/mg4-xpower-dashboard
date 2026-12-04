"use client";

import { useState } from "react";

export function LoginForm() {
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Accesso non riuscito.");
      window.location.href = "/";
    } catch (err) {
      setError(err instanceof Error ? err.message : "Accesso non riuscito.");
      setBusy(false);
    }
  }

  return (
    <main className="login-screen">
      <form className="card login-card" onSubmit={(event) => void submit(event)}>
        <div>
          <h1>MG4 XPOWER</h1>
          <p className="muted">Registro ricariche, wallbox e bollette.</p>
        </div>
        <label className="field">
          <span className="label">PIN o password</span>
          <input
            className="input"
            type="password"
            name="password"
            autoComplete="current-password"
            required
            value={pin}
            onChange={(event) => setPin(event.target.value)}
          />
        </label>
        {error ? <p className="bad">{error}</p> : null}
        <button className="btn btn-primary btn-block" type="submit" disabled={busy}>
          {busy ? "Entro…" : "Entra"}
        </button>
      </form>
    </main>
  );
}
