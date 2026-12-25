import type { ReactNode, Ref } from "react";
import styles from "./PageTitle.module.css";

interface PageTitleProps {
  children: ReactNode;
  /** Para darle el foco. */
  ref?: Ref<HTMLHeadingElement> | undefined;
}

/** Título de lo que muestra la columna principal. */
export function PageTitle({ children, ref }: PageTitleProps) {
  return (
    <h1 ref={ref} tabIndex={ref ? -1 : undefined} className={styles.title}>
      {children}
    </h1>
  );
}
