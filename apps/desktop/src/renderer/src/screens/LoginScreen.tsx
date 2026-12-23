import { useEffect, useState } from "react";
import type { ApiStatus } from "../../../shared/ipc.ts";
import { Button } from "../components/Button.tsx";
import { EntryLayout } from "../components/EntryLayout.tsx";
import { GoogleIcon } from "../components/GoogleIcon.tsx";
import { Notice } from "../components/Notice.tsx";
import { apiUnavailable } from "../messages.ts";
import styles from "./LoginScreen.module.css";

interface LoginScreenProps {
  /** La última sesión se cerró aquí, pero la API no pudo revocarla. */
  revocationFailed: boolean;
}

export function LoginScreen({ revocationFailed }: LoginScreenProps) {
  const [apiStatus, setApiStatus] = useState<ApiStatus>();

  useEffect(() => {
    window.riceAnime.getApiStatus().then(setApiStatus);
  }, []);

  return (
    <EntryLayout footer="Solo pedimos tu nombre, correo y foto de Google.">
      <p className={styles.intro}>
        Sigue los Animes que estás viendo en jkanime y deja que cada Episodio nuevo llegue solo a tu
        computadora.
      </p>
      {revocationFailed && (
        <Notice>
          Cerraste sesión en esta computadora, pero no pudimos avisarle a la API. Esa sesión se
          cerrará sola en unos días.
        </Notice>
      )}
      {apiStatus === "unavailable" && <Notice>{apiUnavailable}</Notice>}
      <div className={styles.actions}>
        {/* #4 lo activa y añade la espera del navegador (diseño 02). */}
        <Button variant="primary" disabled aria-describedby="login-hint">
          <GoogleIcon />
          Iniciar sesión con Google
        </Button>
        <p id="login-hint" className={styles.hint}>
          El inicio de sesión con Google todavía no está disponible.
        </p>
      </div>
    </EntryLayout>
  );
}
