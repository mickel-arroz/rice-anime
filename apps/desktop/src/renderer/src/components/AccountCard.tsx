import type { Usuario } from "@rice-anime/shared";
import { useEffect, useState } from "react";
import styles from "./AccountCard.module.css";
import { Button } from "./Button.tsx";
import { Card } from "./Card.tsx";
import { Skeleton } from "./Skeleton.tsx";

/** "Tu cuenta": el Usuario con sesión, y cómo cerrarla. */
export function AccountCard({ usuario }: { usuario: Usuario }) {
  const [signingOut, setSigningOut] = useState(false);

  const signOut = () => {
    setSigningOut(true);
    window.riceAnime.signOut();
  };

  return (
    <Card aria-label="Tu cuenta">
      <div className={styles.account}>
        <Avatar name={usuario.name} />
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

export function AccountCardSkeleton() {
  return (
    <Card aria-label="Tu cuenta">
      <div className={styles.account}>
        <Skeleton width={48} height={48} borderRadius="50%" />
        <div className={styles.skeletonText}>
          <Skeleton width="60%" height={15} />
          <Skeleton width="85%" height={13} />
        </div>
      </div>
      <Skeleton height={44} borderRadius={8} />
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
