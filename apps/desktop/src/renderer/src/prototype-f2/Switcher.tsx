// PROTOTIPO. Barra para cambiar de escenario; no es parte del diseño. `#...&limpio=1` la oculta.
import { useEffect } from "react";
import { type Scenario, scenarios } from "./notices.ts";
import type { Proto } from "./proto.ts";
import styles from "./Switcher.module.css";

const keys = Object.keys(scenarios) as Scenario[];
const hidden = location.hash.includes("limpio=1");

export function Switcher({ p }: { p: Proto }) {
  const cycle = (step: 1 | -1) =>
    p.go({
      scenario: keys[(keys.indexOf(p.scenario) + step + keys.length) % keys.length] ?? "datos",
    });

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (target.closest("input, textarea, select, [contenteditable]")) return;
      if (event.key === "ArrowRight") cycle(1);
      if (event.key === "ArrowLeft") cycle(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (hidden) return null;
  return (
    <div className={styles.bar} role="toolbar" aria-label="Prototipo">
      <button type="button" aria-label="Escenario anterior" onClick={() => cycle(-1)}>
        ←
      </button>
      <select
        aria-label="Escenario"
        value={p.scenario}
        onChange={(event) => p.go({ scenario: event.target.value as Scenario })}
      >
        {keys.map((key) => (
          <option key={key} value={key}>
            {scenarios[key].label}
          </option>
        ))}
      </select>
      <button type="button" aria-label="Escenario siguiente" onClick={() => cycle(1)}>
        →
      </button>
    </div>
  );
}
