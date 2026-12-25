import { useEffect, useRef } from "react";
import { useMediaQuery } from "../media.ts";
import { createAnimacion } from "../petalos/animacion.ts";
import { useTheme } from "../theme.ts";
import { useMainState } from "../useMainState.ts";
import styles from "./Petalos.module.css";

/** Pétalos de cerezo que caen detrás de todo lo de la pantalla, si se admite movimiento. */
export function Petalos() {
  const isMotionReduced = useMediaQuery("(prefers-reduced-motion: reduce)");
  return isMotionReduced ? null : <Caida />;
}

function Caida() {
  const { onWindowShownChange, isWindowShown } = window.riceAnime;
  const theme = useTheme();
  const isShown = useMainState(onWindowShownChange, isWindowShown, false);
  const ref = useRef<HTMLCanvasElement>(null);
  const animacion = useRef<ReturnType<typeof createAnimacion>>(null);

  useEffect(() => {
    if (!ref.current) return;
    const created = createAnimacion(ref.current, document.body);
    animacion.current = created;
    return created.stop;
  }, []);
  useEffect(() => animacion.current?.setShown(isShown), [isShown]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: los colores se leen del CSS, que cambia con el tema.
  useEffect(() => animacion.current?.recolor(), [theme]);

  return (
    <div className={styles.petalos} aria-hidden="true">
      <canvas ref={ref} />
    </div>
  );
}
