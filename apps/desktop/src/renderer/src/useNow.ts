import { clockTickMs, secondMs } from "@rice-anime/shared";
import { useEffect, useState } from "react";

/** Vuelve a dibujar pasado ese momento, sin esperar a la siguiente vuelta de `useNow`. */
export function useWakeAt(time: string | null) {
  const [, setWoken] = useState<string | null>(null);

  useEffect(() => {
    const left = time ? Date.parse(time) - Date.now() : 0;
    if (left <= 0) return;
    const timer = setTimeout(() => setWoken(time), left + secondMs);
    return () => clearTimeout(timer);
  }, [time]);
}

/** La hora actual, al día mientras la ventana sigue abierta. */
export function useNow(everyMs = clockTickMs) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), everyMs);
    return () => clearInterval(timer);
  }, [everyMs]);

  return now;
}
