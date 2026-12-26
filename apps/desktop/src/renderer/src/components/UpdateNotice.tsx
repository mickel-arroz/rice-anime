import { actualizacionNews, useActualizaciones } from "../actualizaciones.ts";
import { UpdateAction } from "./UpdateAction.tsx";
import { Notice } from "./ui/Notice.tsx";
import { SteadyButton } from "./ui/SteadyButton.tsx";

/** Sin una sesión no se baja nada: al reiniciar no hay nada que explicar. */
const nothing = { current: null, percent: null };

/**
 * Lo mismo que dice la franja de las actualizaciones, en las pantallas que no la tienen. Si una versión
 * no dejara entrar, sería la única forma de instalar la que lo arregla.
 */
export function UpdateNotice() {
  const state = useActualizaciones();
  const news = state && actualizacionNews(state.status);
  if (!news) return null;
  const { name, notice } = news;
  return (
    <Notice
      title={notice.title}
      waiting={name === "restarting"}
      action={
        name !== "restarting" && (
          <UpdateAction name={name} seDetiene={nothing} button={NoticeButton} />
        )
      }
    >
      {notice.detail}
    </Notice>
  );
}

function NoticeButton({ children, onClick }: { children: string; onClick: () => void }) {
  return (
    <SteadyButton variant="outline" onClick={onClick}>
      {children}
    </SteadyButton>
  );
}
