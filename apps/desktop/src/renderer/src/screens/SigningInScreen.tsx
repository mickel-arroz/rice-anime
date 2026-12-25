import { EntryLayout } from "../components/EntryLayout.tsx";
import { Hint } from "../components/Hint.tsx";
import { Button } from "../components/ui/Button.tsx";
import { Notice } from "../components/ui/Notice.tsx";
import styles from "./SigningInScreen.module.css";

/** El login sigue en el navegador del sistema; la app espera el enlace de vuelta. */
export function SigningInScreen() {
  return (
    <EntryLayout
      waiting
      footer="Si el inicio de sesión falla, aquí verás qué pasó y podrás intentarlo de nuevo."
    >
      <Notice waiting>Termina de iniciar sesión en tu navegador.</Notice>
      <Hint>
        Cuando aceptes en Google, el navegador te devuelve aquí solo. Si cerraste la pestaña, ábrela
        otra vez.
      </Hint>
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
