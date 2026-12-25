import { useEffect, useState } from "react";
import type { PasoState } from "../../../shared/emparejador.ts";
import type { TokenProtection } from "../../../shared/ipc.ts";
import type { AnimeConTitulo } from "../../../shared/sitios.ts";
import type { Fuentes } from "../en-esta-pc.ts";
import { pasoFinished } from "../paso.ts";
import type { Seguimientos } from "../seguimientos.ts";
import { PageTitle } from "./PageTitle.tsx";
import { SeguimientoList, SeguimientoListLoading } from "./SeguimientoList.tsx";
import { Button } from "./ui/Button.tsx";
import { Notice } from "./ui/Notice.tsx";

const protectionWarnings: Partial<Record<TokenProtection, string>> = {
  weak: "Tu sesión se guarda con un cifrado débil, porque este sistema no tiene un llavero disponible. Instala uno, como GNOME Keyring o KWallet, para protegerla.",
  "not-stored":
    "Este sistema no ofrece cifrado, así que tu sesión no se guarda. Tendrás que iniciar sesión cada vez que abras la app.",
};

/** Cómo terminó el paso de sus Animes, hasta que lo lee. */
function PasoNotice({ title, text }: ReturnType<typeof pasoFinished>) {
  const dismiss = (
    <Button variant="secondary" onClick={() => window.riceAnime.dismissPaso()}>
      Entendido
    </Button>
  );
  return (
    <Notice title={title} action={dismiss}>
      {text}
    </Notice>
  );
}

interface MisSeguimientosProps {
  seguimientos: Seguimientos;
  descargas: Fuentes;
  percent: number | null;
  offline: boolean;
  paso: PasoState;
  onOpen: (anime: AnimeConTitulo) => void;
}

/** "Estoy viendo", con lo que haya que decir antes. */
export function MisSeguimientos({
  seguimientos: { seguimientos, failed, retry },
  descargas,
  percent,
  offline,
  paso,
  onOpen,
}: MisSeguimientosProps) {
  const [protection, setProtection] = useState<TokenProtection>("encrypted");

  useEffect(() => {
    window.riceAnime.getTokenProtection().then(setProtection);
  }, []);

  const warning = protectionWarnings[protection];

  const content = () => {
    if (seguimientos) return <SeguimientoList {...{ seguimientos, descargas, percent, onOpen }} />;
    if (failed || offline) {
      const action = (
        <Button variant="outline" onClick={retry}>
          Reintentar
        </Button>
      );
      return (
        <Notice failure action={action}>
          No pudimos cargar los Animes que sigues.
        </Notice>
      );
    }
    return (
      <>
        <p role="status" className="visually-hidden">
          Cargando los Animes que sigues
        </p>
        <SeguimientoListLoading />
      </>
    );
  };

  return (
    <>
      {warning && <Notice>{warning}</Notice>}
      {paso?.status === "finished" && <PasoNotice {...pasoFinished(paso)} />}
      <PageTitle>Estoy viendo</PageTitle>
      <section aria-label="Estoy viendo" aria-busy={!seguimientos && !failed && !offline}>
        {content()}
      </section>
    </>
  );
}
