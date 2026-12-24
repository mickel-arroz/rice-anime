import type { Dispositivo, Usuario } from "@rice-anime/shared";
import { useEffect, useState } from "react";
import type { TokenProtection } from "../../../shared/ipc.ts";
import type { AnimeEncontrado, JkanimeState } from "../../../shared/jkanime.ts";
import { AccountMenu } from "../components/AccountMenu.tsx";
import { AnimePanel } from "../components/AnimePanel.tsx";
import { Button } from "../components/Button.tsx";
import { DeskLayout } from "../components/DeskLayout.tsx";
import { Notice } from "../components/Notice.tsx";
import { PageTitle } from "../components/PageTitle.tsx";
import { SearchForm } from "../components/SearchForm.tsx";
import { SearchResults } from "../components/SearchResults.tsx";
import { StatusStrip, StripButton } from "../components/StatusStrip.tsx";
import { WatchingList, WatchingListLoading } from "../components/WatchingList.tsx";
import { useAnimeSearch, useJkanimeState } from "../jkanime.ts";
import { closedChangeFailures, stripNotices } from "../messages.ts";
import { type Seguimientos, useSeguimientos } from "../seguimientos.ts";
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
  const seguimientos = useSeguimientos();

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
      {seguimientos.failures
        // El del detalle abierto se dice en él.
        .filter(({ slug }) => slug !== opened?.slug)
        .map(({ slug, title, kind }) => (
          <Notice
            key={slug}
            action={
              <Button variant="secondary" onClick={() => seguimientos.dismissFailure(slug)}>
                Entendido
              </Button>
            }
          >
            {closedChangeFailures[kind](title)}
          </Notice>
        ))}
      {search ? (
        <SearchResults
          search={search}
          needsVerification={jkanime.needsVerification}
          isFollowed={(slug) => seguimientos.find(slug) !== undefined}
          onRetry={() => start(search.text)}
          onOpen={setOpened}
          onClose={() => {
            setText("");
            close();
          }}
        />
      ) : (
        <Watching seguimientos={seguimientos} offline={offline} onOpen={setOpened} />
      )}
      {opened && (
        <AnimePanel
          key={opened.slug}
          slug={opened.slug}
          title={opened.title}
          needsVerification={jkanime.needsVerification}
          seguimientos={seguimientos}
          offline={offline}
          onClose={() => {
            seguimientos.dismissFailure(opened.slug);
            setOpened(null);
          }}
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

interface WatchingProps {
  seguimientos: Seguimientos;
  offline: boolean;
  onOpen: (anime: AnimeEncontrado) => void;
}

function Watching({
  seguimientos: { seguimientos, failed, retry },
  offline,
  onOpen,
}: WatchingProps) {
  const [protection, setProtection] = useState<TokenProtection>("encrypted");

  useEffect(() => {
    window.riceAnime.getTokenProtection().then(setProtection);
  }, []);

  const warning = protectionWarnings[protection];

  const content = () => {
    if (seguimientos) return <WatchingList seguimientos={seguimientos} onOpen={onOpen} />;
    if (failed || offline) {
      const action = (
        <Button variant="outline" onClick={retry}>
          Reintentar
        </Button>
      );
      return <Notice action={action}>No pudimos cargar los Animes que sigues.</Notice>;
    }
    return (
      <>
        <p role="status" className="visually-hidden">
          Cargando los Animes que sigues
        </p>
        <WatchingListLoading />
      </>
    );
  };

  return (
    <>
      {warning && <Notice>{warning}</Notice>}
      <PageTitle>Estoy viendo</PageTitle>
      <section aria-label="Estoy viendo" aria-busy={!seguimientos && !failed && !offline}>
        {content()}
      </section>
    </>
  );
}
