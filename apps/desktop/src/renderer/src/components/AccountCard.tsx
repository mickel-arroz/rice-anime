import type { Usuario } from "@rice-anime/shared";
import { useState } from "react";
import styles from "./AccountCard.module.css";
import { Avatar } from "./Avatar.tsx";
import { Button } from "./ui/Button.tsx";
import { Card } from "./ui/Card.tsx";

/** "Tu cuenta": el Usuario con sesión, y cómo cerrarla. */
export function AccountCard({ usuario, photo }: { usuario: Usuario; photo: string | null }) {
  const [signingOut, setSigningOut] = useState(false);

  const signOut = () => {
    setSigningOut(true);
    window.riceAnime.signOut();
  };

  return (
    <Card aria-label="Tu cuenta">
      <div className={styles.account}>
        <Avatar name={usuario.name} photo={photo} />
        <div className={styles.text}>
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
