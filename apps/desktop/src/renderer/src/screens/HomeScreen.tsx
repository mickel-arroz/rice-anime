import type { Dispositivo, Usuario } from "@rice-anime/shared";
import { useEffect, useState } from "react";
import type { TokenProtection } from "../../../shared/ipc.ts";
import { Button } from "../components/Button.tsx";
import { Card } from "../components/Card.tsx";
import { DispositivoCard } from "../components/DispositivoCard.tsx";
import { EmptyEpisodioGrid } from "../components/EpisodioGrid.tsx";
import { HomeLayout } from "../components/HomeLayout.tsx";
import { Notice } from "../components/Notice.tsx";
import { apiLost } from "../messages.ts";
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

export function HomeScreen({ usuario, dispositivo, offline }: HomeScreenProps) {
  const [protection, setProtection] = useState<TokenProtection>("encrypted");

  useEffect(() => {
    window.riceAnime.getTokenProtection().then(setProtection);
  }, []);

  const warning = protectionWarnings[protection];

  return (
    <HomeLayout
      connection={
        <span className={styles.connection}>
          <span className={offline ? styles.offline : styles.connected} aria-hidden="true" />
          {offline ? "Sin conexión" : "Conectado"}
        </span>
      }
      aside={
        <>
          <AccountCard usuario={usuario} />
          <DispositivoCard dispositivo={dispositivo} />
        </>
      }
    >
      <h1 className={styles.greeting}>Hola, {usuario.name}</h1>
      {offline && <Notice>{apiLost}</Notice>}
      {warning && <Notice>{warning}</Notice>}
      <section className={`${styles.watching} ${styles.empty}`} aria-label="Estoy viendo">
        <EmptyEpisodioGrid />
        <div className={styles.watchingText}>
          <h2>Todavía no sigues ningún Anime</h2>
          <p>
            Pronto podrás buscar Animes de jkanime y marcarlos como "Estoy viendo". Sus Episodios
            nuevos se descargarán solos en esta computadora.
          </p>
        </div>
      </section>
    </HomeLayout>
  );
}

function AccountCard({ usuario }: { usuario: Usuario }) {
  const [signingOut, setSigningOut] = useState(false);

  const signOut = () => {
    setSigningOut(true);
    window.riceAnime.signOut();
  };

  return (
    <Card aria-label="Tu cuenta">
      <div className={styles.account}>
        <Avatar name={usuario.name} />
        <div className={styles.accountText}>
          <p className={styles.name}>{usuario.name}</p>
          <p className={styles.email}>{usuario.email}</p>
        </div>
      </div>
      <Button variant="secondary" disabled={signingOut} onClick={signOut}>
        Cerrar sesión
      </Button>
    </Card>
  );
}

/** La foto de Google, o las iniciales mientras carga y cuando no hay. */
function Avatar({ name }: { name: string }) {
  const [photo, setPhoto] = useState<string | null>(null);

  useEffect(() => {
    window.riceAnime.getPhoto().then(setPhoto);
  }, []);

  if (photo) return <img className={styles.avatar} src={photo} alt="" />;
  return (
    <div className={styles.avatar} aria-hidden="true">
      {initials(name)}
    </div>
  );
}

function initials(name: string) {
  const words = name.split(/\s+/).filter(Boolean);
  return words
    .slice(0, 2)
    .map((word) => [...word][0]?.toUpperCase())
    .join("");
}
