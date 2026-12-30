import { useEffect, useState } from "react";
import type { ApiStatus, LoginError } from "../../../shared/ipc.ts";
import { EntryLayout } from "../components/EntryLayout.tsx";
import { GoogleIcon } from "../components/GoogleIcon.tsx";
import { Hint } from "../components/Hint.tsx";
import { Button } from "../components/ui/Button.tsx";
import { Notice } from "../components/ui/Notice.tsx";
import { apiUnavailable, loginErrors } from "../messages.ts";
import { useSitiosActivos } from "../sitio.ts";
import styles from "./LoginScreen.module.css";

interface LoginScreenProps {
  /** La última sesión se cerró aquí, pero la API aún no ha podido revocarla. */
  revocationFailed: boolean;
  /** Por qué falló el último intento de iniciar sesión. */
  loginError: LoginError | null;
  /** Este Dispositivo se desvinculó desde otro. */
  unlinked: boolean;
}

/** "A, B o C". */
const oneOf = new Intl.ListFormat("es", { type: "disjunction" });

export function LoginScreen({ revocationFailed, loginError, unlinked }: LoginScreenProps) {
  const [apiStatus, setApiStatus] = useState<ApiStatus>();
  const sitios = useSitiosActivos();

  useEffect(() => {
    window.riceAnime.getApiStatus().then(setApiStatus);
  }, []);

  return (
    <EntryLayout footer="Solo pedimos tu nombre, correo y foto de Google.">
      <p className={styles.intro}>
        Sigue los Animes que estás viendo y cada Episodio nuevo se descarga solo en tu computadora,
        desde {oneOf.format(sitios.map(({ name }) => name))}.
      </p>
      {unlinked && (
        <Notice title="Desvinculaste esta computadora">
          Lo hiciste desde otro de tus Dispositivos. Tus archivos siguen aquí. Si vuelves a entrar,
          contará como un Dispositivo nuevo y no bajará lo anterior.
        </Notice>
      )}
      {revocationFailed && (
        <Notice>
          Cerraste sesión en esta computadora, pero no pudimos avisarle a la API. La app lo volverá
          a intentar sola; hasta entonces, esa sesión sigue abierta en el servidor.
        </Notice>
      )}
      {loginError && <Notice>{loginErrors[loginError]}</Notice>}
      {apiStatus === "unavailable" && <Notice>{apiUnavailable}</Notice>}
      <div className={styles.actions}>
        <Button
          variant="primary"
          aria-describedby="login-hint"
          onClick={() => window.riceAnime.signIn()}
        >
          <GoogleIcon />
          Iniciar sesión con Google
        </Button>
        <Hint id="login-hint">
          Se abrirá tu navegador. Cuando aceptes, vuelves aquí con la sesión iniciada.
        </Hint>
      </div>
    </EntryLayout>
  );
}
