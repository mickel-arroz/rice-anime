import type { Dispositivo, Usuario } from "@rice-anime/shared";
import { useEffect, useRef, useState } from "react";
import { AccountCard } from "./AccountCard.tsx";
import styles from "./AccountMenu.module.css";
import { Avatar, usePhoto } from "./Avatar.tsx";
import { DispositivoCard } from "./DispositivoCard.tsx";

interface AccountMenuProps {
  usuario: Usuario;
  dispositivo: Dispositivo;
  onOpenAjustes: () => void;
}

/** El menú del avatar, con "Tu cuenta" y "Este Dispositivo". Se cierra con Escape o fuera de él. */
export function AccountMenu({ usuario, dispositivo, onOpenAjustes }: AccountMenuProps) {
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const photo = usePhoto();

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    const closeOutside = (event: Event) => {
      if (!container.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("focusin", closeOutside);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("focusin", closeOutside);
    };
  }, [open]);

  return (
    <div ref={container} className={styles.menu}>
      <button
        ref={button}
        type="button"
        className={styles.button}
        aria-label="Tu cuenta y este Dispositivo"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Avatar name={usuario.name} photo={photo} size="small" />
      </button>
      {open && (
        <div className={styles.popover}>
          <AccountCard usuario={usuario} photo={photo} />
          <DispositivoCard
            dispositivo={dispositivo}
            onOpenAjustes={() => {
              setOpen(false);
              // Al cerrar Ajustes, el foco vuelve aquí: su botón ya no está.
              button.current?.focus();
              onOpenAjustes();
            }}
          />
        </div>
      )}
    </div>
  );
}
