import type { Sitio } from "@rice-anime/shared";
import { type RefObject, useRef } from "react";
import type { Busqueda, Paso } from "../busqueda.ts";
import { useFocusAfter } from "../focus.ts";
import styles from "./RecorridoDeSitios.module.css";
import { Button } from "./ui/Button.tsx";

interface RecorridoDeSitiosProps {
  busqueda: Busqueda;
  onView: (sitio: Sitio) => void;
  onSearchOtros: () => void;
}

/** Los Sitios de una búsqueda, por prioridad, con lo que dio cada uno, y cómo seguir por los que faltan. */
export function RecorridoDeSitios({ busqueda, onView, onSearchOtros }: RecorridoDeSitiosProps) {
  const { pasos, contenido, quedanOtros } = busqueda;
  const isSearching = contenido.name === "loading";
  const current = useRef<HTMLElement>(null);
  // Al terminar se pueden ir el botón que la pidió y lo que ocupaba el lugar de los resultados.
  useFocusAfter(isSearching, current, true);
  return (
    <div className={styles.recorrido}>
      <ol aria-label="Sitios, por orden">
        {pasos.map((paso) => (
          <li key={paso.sitio.id}>
            <PasoDeSitio paso={paso} current={current} onView={() => onView(paso.sitio)} />
          </li>
        ))}
      </ol>
      {quedanOtros && (
        <Button variant="outline" disabled={isSearching} onClick={onSearchOtros}>
          Buscar en otros sitios
        </Button>
      )}
      <p aria-live="polite" className="visually-hidden">
        {announcementOf(busqueda)}
      </p>
    </div>
  );
}

interface PasoDeSitioProps {
  paso: Paso;
  /** El que se ve, para darle el foco. */
  current: RefObject<HTMLElement | null>;
  onView: () => void;
}

function PasoDeSitio({ paso, current, onView }: PasoDeSitioProps) {
  const { sitio, va, isCurrent, canView } = paso;
  const receiver = (element: HTMLElement | null) => {
    if (!isCurrent) return;
    current.current = element;
  };
  const text = (
    <>
      {sitio.name} <small>{va.name === "read" ? <Count {...va} /> : comoVa[va.name]}</small>
    </>
  );
  if (canView) {
    return (
      <Button ref={receiver} variant="plain" aria-current={isCurrent || undefined} onClick={onView}>
        {text}
      </Button>
    );
  }
  return (
    <span
      ref={receiver}
      tabIndex={isCurrent ? -1 : undefined}
      aria-current={isCurrent || undefined}
    >
      {text}
    </span>
  );
}

const comoVa: Record<Exclude<Paso["va"]["name"], "read">, string> = {
  "sin-mirar": "sin mirar",
  buscando: "buscando…",
  verification: "pide verificación",
  "no-responde": "no responde",
};

function Count({ count, hasMore }: { count: number; hasMore: boolean }) {
  if (count === 0) return "ninguno";
  return (
    <>
      {count}
      {hasMore && "+"}
      <span className="visually-hidden">{count === 1 ? " resultado" : " resultados"}</span>
    </>
  );
}

/** Lo que oye quien usa un lector de pantalla. Un problema lo anuncia su aviso. */
function announcementOf({ contenido, pasos }: Busqueda) {
  const { name } = contenido.sitio;
  if (contenido.name === "loading") return `Buscando en ${name}`;
  if (contenido.name === "problem") return "";
  const fallidos = pasos
    .filter(({ va }) => va.name === "no-responde")
    .map(({ sitio }) => `${sitio.name} no responde. `);
  const seVe = contenido.animes.length > 0 ? `Ves los resultados de ${name}.` : "";
  return `Búsqueda terminada. ${fallidos.join("")}${seVe}`.trim();
}
