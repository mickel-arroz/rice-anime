import { clockTickMs } from "@rice-anime/shared";
import { useEffect, useState } from "react";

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
