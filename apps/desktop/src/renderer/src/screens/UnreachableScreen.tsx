import { EntryLayout } from "../components/EntryLayout.tsx";
import { Button } from "../components/ui/Button.tsx";
import { Notice } from "../components/ui/Notice.tsx";
import { apiUnavailable } from "../messages.ts";

/** Hay una sesión guardada, pero la API no responde. */
export function UnreachableScreen() {
  return (
    <EntryLayout>
      <Notice>{apiUnavailable}</Notice>
      <Button variant="primary" onClick={() => window.riceAnime.retrySession()}>
        Reintentar
      </Button>
      <Button variant="secondary" onClick={() => window.riceAnime.signOut()}>
        Cerrar sesión
      </Button>
    </EntryLayout>
  );
}
