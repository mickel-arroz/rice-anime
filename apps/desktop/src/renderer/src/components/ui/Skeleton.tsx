import type { CSSProperties } from "react";
import styles from "./Skeleton.module.css";

type SkeletonProps = Pick<CSSProperties, "width" | "height" | "borderRadius">;

/**
 * Ocupa el lugar de un dato mientras carga. Es solo visual: quien lo usa marca su contenedor con
 * `aria-busy` y anuncia la carga con un texto en `role="status"`.
 */
export function Skeleton({ width = "100%", height, borderRadius }: SkeletonProps) {
  return (
    <span className={styles.skeleton} style={{ width, height, borderRadius }} aria-hidden="true" />
  );
}

/** El hueco de un texto, con la forma de otro: una barra por cada línea que ocuparía. */
export const SkeletonText = ({ children }: { children: string }) => (
  <span className={styles.text} aria-hidden="true">
    {children}
  </span>
);
