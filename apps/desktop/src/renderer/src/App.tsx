import { useEffect, useState } from "react";
import type { ApiStatus } from "../../shared/ipc.ts";

const messages: Record<ApiStatus | "checking", string> = {
  checking: "Consultando la API…",
  ok: "API: ok",
  unavailable:
    "No se pudo conectar con la API. Revisa tu conexión a internet o inténtalo más tarde.",
};

export function App() {
  const [status, setStatus] = useState<ApiStatus | "checking">("checking");

  useEffect(() => {
    window.riceAnime.getApiStatus().then(setStatus);
  }, []);

  return (
    <main>
      <h1>rice-anime</h1>
      <p role="status">{messages[status]}</p>
    </main>
  );
}
