"use client";

export function TempField({
  value,
  manual,
  onSave,
}: {
  value: number | null;
  manual: boolean;
  onSave: (temp: number | null) => Promise<unknown>;
}) {
  return (
    <label className="field">
      <span className="label">{manual ? "Correzione °C" : "T media °C Treviso"}</span>
      <input
        className="input"
        key={value ?? "vuoto"}
        type="number"
        step="0.1"
        inputMode="decimal"
        defaultValue={value ?? ""}
        aria-label="Temperatura media del mese"
        onBlur={(event) => {
          const raw = event.target.value.trim().replace(",", ".");
          const next = raw === "" ? null : Number(raw);
          if (next === value || (next === null && value === null)) return;
          if (next !== null && !Number.isFinite(next)) return;
          void onSave(next).catch((err: Error) => alert(err.message));
        }}
      />
    </label>
  );
}
