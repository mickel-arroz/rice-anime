// PROTOTIPO. Barra para cambiar de variante y de escenario; no es parte del diseño.
import { useEffect } from "react";
import { nextVariant, type Proto, type Scenario, scenarios } from "./proto.ts";
import styles from "./Switcher.module.css";

const names = { A: "Barra lateral", B: "Mesa única", C: "Lista y detalle" };

export function Switcher({ p }: { p: Proto }) {
  const cycle = (step: 1 | -1) => p.go({ variant: nextVariant(p.variant, step) });

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (target.closest("input, textarea, select, dialog, [contenteditable]")) return;
      if (event.key === "ArrowRight") cycle(1);
      if (event.key === "ArrowLeft") cycle(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (import.meta.env.PROD) return null;
  return (
    <div
      className={styles.bar}
      role="toolbar"
      aria-label="Prototipo"
      style={{ bottom: p.variant === "C" ? 72 : 14 }}
    >
      <button type="button" aria-label="Variante anterior" onClick={() => cycle(-1)}>
        ←
      </button>
      <strong>
        {p.variant} ({names[p.variant]})
      </strong>
      <button type="button" aria-label="Variante siguiente" onClick={() => cycle(1)}>
        →
      </button>
      <select
        aria-label="Escenario"
        value={p.scenario}
        onChange={(event) => p.go({ scenario: event.target.value as Scenario })}
      >
        {Object.entries(scenarios).map(([key, label]) => (
          <option key={key} value={key}>
            {label}
          </option>
        ))}
      </select>
    </div>
  );
}
