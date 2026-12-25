import type { Dispositivo, Usuario } from "@rice-anime/shared";
import { useEffect, useRef, useState } from "react";
import { AccountCard } from "./AccountCard.tsx";
import styles from "./AccountMenu.module.css";
import { Avatar, usePhoto } from "./Avatar.tsx";
import { DispositivoCard } from "./DispositivoCard.tsx";
import { Button } from "./ui/Button.tsx";

interface AccountMenuProps {
  usuario: Usuario;
  dispositivo: Dispositivo;
  onOpenAjustes: () => void;
  onOpenDispositivos: () => void;
}

/** El menú del avatar, con "Tu cuenta" y "Este Dispositivo". Se cierra con Escape o fuera de él. */
export function AccountMenu(props: AccountMenuProps) {
  const { usuario, dispositivo, onOpenAjustes, onOpenDispositivos } = props;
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

  const closeAnd = (action: () => void) => () => {
    setOpen(false);
    // El botón pulsado ya no estará. Al cerrar Ajustes, el foco también vuelve aquí.
    button.current?.focus();
    action();
  };

  return (
    <div ref={container} className={styles.menu}>
      <Button
        ref={button}
        variant="plain"
        aria-label="Tu cuenta y este Dispositivo"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Avatar name={usuario.name} photo={photo} size="small" />
      </Button>
      {open && (
        <div className={styles.popover}>
          <AccountCard usuario={usuario} photo={photo} />
          <DispositivoCard
            dispositivo={dispositivo}
            onOpenAjustes={closeAnd(onOpenAjustes)}
            onOpenDispositivos={closeAnd(onOpenDispositivos)}
          />
        </div>
      )}
    </div>
  );
}
