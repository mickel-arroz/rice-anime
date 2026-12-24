import type { Dispositivo, Usuario } from "@rice-anime/shared";
import { useEffect, useState } from "react";
import type { TokenProtection } from "../../../shared/ipc.ts";
import type { AnimeEncontrado, JkanimeState } from "../../../shared/jkanime.ts";
import { AccountMenu } from "../components/AccountMenu.tsx";
import { AnimePanel } from "../components/AnimePanel.tsx";
import { DeskLayout } from "../components/DeskLayout.tsx";
import { EmptyEpisodioGrid } from "../components/EpisodioGrid.tsx";
import { Notice } from "../components/Notice.tsx";
import { PageTitle } from "../components/PageTitle.tsx";
import { SearchForm } from "../components/SearchForm.tsx";
import { SearchResults } from "../components/SearchResults.tsx";
import { StatusStrip, StripButton } from "../components/StatusStrip.tsx";
import { useAnimeSearch, useJkanimeState } from "../jkanime.ts";
import { stripNotices } from "../messages.ts";
import styles from "./HomeScreen.module.css";

const protectionWarnings: Partial<Record<TokenProtection, string>> = {
  weak: "Tu sesión se guarda con un cifrado débil, porque este sistema no tiene un llavero disponible. Instala uno, como GNOME Keyring o KWallet, para protegerla.",
  "not-stored":
    "Este sistema no ofrece cifrado, así que tu sesión no se guarda. Tendrás que iniciar sesión cada vez que abras la app.",
};

interface HomeScreenProps {
  usuario: Usuario;
  dispositivo: Dispositivo;
  /** La API dejó de responder; lo que se ve es de la última vez que respondió. */
  offline: boolean;
}

/** La "Mesa única": todo lo de la app a la vista, en una sola pantalla. */
export function HomeScreen({ usuario, dispositivo, offline }: HomeScreenProps) {
  const [text, setText] = useState("");
  const { search, start, close } = useAnimeSearch();
  const jkanime = useJkanimeState();
  const [opened, setOpened] = useState<AnimeEncontrado | null>(null);

  return (
    <DeskLayout
      search={<SearchForm text={text} onChange={setText} onSearch={start} />}
      connection={
        <span className={styles.connection}>
          <span className={offline ? styles.offline : styles.connected} aria-hidden="true" />
          {offline ? "Sin conexión" : "Conectado"}
        </span>
      }
      account={<AccountMenu usuario={usuario} dispositivo={dispositivo} />}
      strip={<HomeStrip offline={offline} jkanime={jkanime} />}
    >
      {search ? (
        <SearchResults
          search={search}
          needsVerification={jkanime.needsVerification}
          onRetry={() => start(search.text)}
          onOpen={setOpened}
          onClose={() => {
            setText("");
            close();
          }}
        />
      ) : (
        <Watching />
      )}
      {opened && (
        <AnimePanel
          key={opened.slug}
          slug={opened.slug}
          title={opened.title}
          needsVerification={jkanime.needsVerification}
          onClose={() => setOpened(null)}
        />
      )}
    </DeskLayout>
  );
}

/** Un aviso a la vez, el más urgente: sin API, verificación y fallo de jkanime. */
function HomeStrip({ offline, jkanime }: { offline: boolean; jkanime: JkanimeState }) {
  if (offline) return <StatusStrip notice={stripNotices.offline} />;
  if (jkanime.needsVerification) {
    return (
      <StatusStrip
        notice={stripNotices.verification}
        action={
          <StripButton onClick={() => window.riceAnime.openVerification()}>
            Pasar verificación
          </StripButton>
        }
      />
    );
  }
  return <StatusStrip notice={jkanime.problem && stripNotices[jkanime.problem]} />;
}

function Watching() {
  const [protection, setProtection] = useState<TokenProtection>("encrypted");

  useEffect(() => {
    window.riceAnime.getTokenProtection().then(setProtection);
  }, []);

  const warning = protectionWarnings[protection];

  return (
    <>
      {warning && <Notice>{warning}</Notice>}
      <PageTitle>Estoy viendo</PageTitle>
      <section className={styles.empty} aria-label="Estoy viendo">
        <EmptyEpisodioGrid />
        <h2>Todavía no sigues ningún Anime</h2>
        <p>Escribe un nombre en el buscador de arriba para encontrar Animes en jkanime.</p>
      </section>
    </>
  );
}
