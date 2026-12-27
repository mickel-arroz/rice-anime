import { useState } from "react";

/** Mientras carga, lo último que hubo antes. `null` si ya cargaba al aparecer. */
export function useSettled<T extends object | null>(value: T, isLoading: boolean): T | null {
  const [settled, setSettled] = useState(isLoading ? null : value);
  if (!isLoading && settled !== value) setSettled(value);
  return isLoading ? settled : value;
}
