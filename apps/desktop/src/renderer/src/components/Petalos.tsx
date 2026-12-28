import { useEffect, useRef } from "react";
import type { AjusteDePetalos } from "../../../shared/petalos.ts";
import { useMediaQuery } from "../media.ts";
import { useAjusteDePetalos } from "../petalos/ajuste.ts";
import { createAnimacion } from "../petalos/animacion.ts";
import { useTheme } from "../theme.ts";
import { useMainState } from "../useMainState.ts";
import styles from "./Petalos.module.css";

export const useMotionReduced = () => useMediaQuery("(prefers-reduced-motion: reduce)");

/** Pétalos de cerezo que caen detrás de todo lo de la pantalla, si se admite movimiento y no se han quitado. */
export function Petalos() {
  const ajuste = useAjusteDePetalos();
  const isMotionReduced = useMotionReduced();
  if (!ajuste?.isEnabled || isMotionReduced) return null;
  return (
    <div className={styles.petalos} aria-hidden="true">
      <Caida ajuste={ajuste} hasTextos />
    </div>
  );
}

/** Un trozo del fondo con los pétalos a su tamaño. Si no se admite movimiento, están quietos. */
export function MuestraDePetalos({ ajuste }: { ajuste: AjusteDePetalos }) {
  const isMotionReduced = useMotionReduced();
  return (
    <div className={styles.muestra} role="img" aria-label="Así se ven los pétalos">
      <Caida ajuste={ajuste} isStill={isMotionReduced} />
    </div>
  );
}

interface CaidaProps {
  ajuste: AjusteDePetalos;
  /** Caen detrás de los textos de la página. */
  hasTextos?: boolean;
  isStill?: boolean;
}

function Caida({ ajuste, hasTextos = false, isStill = false }: CaidaProps) {
  const { onWindowShownChange, isWindowShown } = window.riceAnime;
  const theme = useTheme();
  const isShown = useMainState(onWindowShownChange, isWindowShown, false);
  const ref = useRef<HTMLCanvasElement>(null);
  const animacion = useRef<ReturnType<typeof createAnimacion>>(null);

  useEffect(() => {
    if (!ref.current) return;
    const created = createAnimacion(ref.current, hasTextos ? document.body : null);
    animacion.current = created;
    return created.stop;
  }, [hasTextos]);
  useEffect(() => animacion.current?.setShown(isShown && !isStill), [isShown, isStill]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: los colores se leen del CSS, que cambia con el tema.
  useEffect(() => animacion.current?.configure(ajuste), [ajuste, theme]);

  return <canvas ref={ref} />;
}
