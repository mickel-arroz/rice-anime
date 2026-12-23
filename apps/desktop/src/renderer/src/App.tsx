import { useEffect, useState } from "react";
import type { ApiStatus } from "../../shared/ipc.ts";
import styles from "./App.module.css";
import { EntryLayout } from "./components/EntryLayout.tsx";
import { Skeleton } from "./components/Skeleton.tsx";

const messages: Record<ApiStatus | "checking", string> = {
  checking: "Consultando la API…",
  ok: "API: ok",
  unavailable:
    "No se pudo conectar con la API. Revisa tu conexión a internet o inténtalo más tarde.",
};

export function App() {
  const [status, setStatus] = useState<ApiStatus | "checking">("checking");
  const checking = status === "checking";

  useEffect(() => {
    window.riceAnime.getApiStatus().then(setStatus);
  }, []);

  return (
    <EntryLayout>
      <p className={styles.intro}>
        Sigue los Animes que estás viendo en jkanime y deja que cada Episodio nuevo llegue solo a tu
        computadora.
      </p>
      <div className={styles.notice} aria-busy={checking}>
        {checking && <Skeleton height={15} />}
        <p role="status" className={checking ? "visually-hidden" : undefined}>
          {messages[status]}
        </p>
      </div>
    </EntryLayout>
  );
}
