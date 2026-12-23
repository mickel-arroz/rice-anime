import { Button } from "../components/Button.tsx";
import { EntryLayout } from "../components/EntryLayout.tsx";
import styles from "./SigningInScreen.module.css";

/** El login sigue en el navegador del sistema; la app espera el enlace de vuelta. */
export function SigningInScreen() {
  return (
    <EntryLayout
      waiting
      footer="Si el inicio de sesión falla, aquí verás qué pasó y podrás intentarlo de nuevo."
    >
      <div className={styles.waiting}>
        <span className={styles.dot} aria-hidden="true" />
        <p role="status">Termina de iniciar sesión en tu navegador.</p>
      </div>
      <p className={styles.hint}>
        Cuando aceptes en Google, el navegador te devuelve aquí solo. Si cerraste la pestaña, ábrela
        otra vez.
      </p>
      <div className={styles.actions}>
        <Button variant="outline" onClick={() => window.riceAnime.signIn()}>
          Abrir el navegador otra vez
        </Button>
        <Button variant="quiet" onClick={() => window.riceAnime.cancelSignIn()}>
          Cancelar
        </Button>
      </div>
    </EntryLayout>
  );
}
