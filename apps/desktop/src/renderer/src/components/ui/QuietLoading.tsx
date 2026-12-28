import type { ReactNode } from "react";

interface QuietLoadingProps {
  /** Lo que se está haciendo, o `false` si nada. */
  loading: string | false;
  children: ReactNode;
}

/**
 * Lo que había sigue a la vista mientras se carga otra vez. Dentro de un `role="status"`, los lectores de pantalla
 * oyen que carga y, al terminar, el resultado, aunque sea el mismo.
 */
export function QuietLoading({ loading, children }: QuietLoadingProps) {
  return (
    <>
      <span aria-hidden={loading !== false}>{children}</span>
      {loading && <span className="visually-hidden">{loading}</span>}
    </>
  );
}
