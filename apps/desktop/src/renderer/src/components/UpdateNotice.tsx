import { actualizacionNews, releasePageLabel, useActualizaciones } from "../actualizaciones.ts";
import { Notice } from "./Notice.tsx";
import { RestartToUpdate } from "./RestartToUpdate.tsx";
import { SteadyButton } from "./SteadyButton.tsx";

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
  const { title, detail } = news.notice;
  const actions = {
    ready: <RestartToUpdate seDetiene={nothing} button={NoticeButton} />,
    available: (
      <NoticeButton onClick={() => window.riceAnime.openReleasePage()}>
        {releasePageLabel}
      </NoticeButton>
    ),
    restarting: null,
  };
  return (
    <Notice title={title} waiting={news.name === "restarting"} action={actions[news.name]}>
      {detail}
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
