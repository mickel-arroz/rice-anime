import type { Dispositivo, Usuario } from "@rice-anime/shared";
import { useState } from "react";
import { systemName } from "../../../shared/avisos-descargas.ts";
import { useCarpetaRaiz } from "../ajustes.ts";
import { carpetaTrouble } from "../messages.ts";
import styles from "./AccountMenu.module.css";
import { Avatar, usePhoto } from "./Avatar.tsx";
import { Icon } from "./ui/Icon.tsx";
import { Menu } from "./ui/Menu.tsx";
import { MenuAction, MenuSeparator } from "./ui/MenuItems.tsx";
import { Skeleton } from "./ui/Skeleton.tsx";

interface AccountMenuProps {
  usuario: Usuario;
  dispositivo: Dispositivo;
  onOpenAjustes: () => void;
  onOpenDispositivos: () => void;
}

/** El menú del avatar: quién es el Usuario, qué PC es esta, y lo que no está en ninguna otra parte. */
export function AccountMenu(props: AccountMenuProps) {
  const { usuario, dispositivo, onOpenAjustes, onOpenDispositivos } = props;
  const [isSigningOut, setSigningOut] = useState(false);
  const photo = usePhoto();

  return (
    <div className={styles.menu}>
      <Menu
        label="Tu cuenta y este Dispositivo"
        face={{
          kind: "plain",
          content: <Avatar name={usuario.name} photo={photo} size="small" />,
        }}
        header={
          <div className={styles.usuario}>
            <Avatar name={usuario.name} photo={photo} />
            <div className={styles.text}>
              <Name>{usuario.name}</Name> <Detail>{usuario.email}</Detail>
            </div>
          </div>
        }
      >
        <DispositivoAction dispositivo={dispositivo} onOpenAjustes={onOpenAjustes} />
        <MenuSeparator />
        <MenuAction icon={<Icon name="settings" />} onSelect={onOpenAjustes}>
          Ajustes
        </MenuAction>
        <MenuAction icon={<Icon name="dispositivos" />} onSelect={onOpenDispositivos}>
          Dispositivos
        </MenuAction>
        <MenuSeparator />
        <MenuAction
          icon={<Icon name="signOut" />}
          disabled={isSigningOut}
          onSelect={() => {
            setSigningOut(true);
            window.riceAnime.signOut();
          }}
        >
          Cerrar sesión
        </MenuAction>
      </Menu>
    </div>
  );
}

type DispositivoActionProps = Pick<AccountMenuProps, "dispositivo" | "onOpenAjustes">;

/** Esta PC y su Carpeta raíz, que se abre al pulsarla. Si no hay una que sirva, abre Ajustes. */
function DispositivoAction({ dispositivo, onOpenAjustes }: DispositivoActionProps) {
  const carpeta = useCarpetaRaiz();
  const trouble =
    carpeta === null
      ? "Falta elegir la carpeta"
      : carpeta && carpetaTrouble(carpeta, systemName(dispositivo.os));

  return (
    <MenuAction
      icon={<Icon name="folder" />}
      description={trouble ? "Abre Ajustes" : "Abre la Carpeta raíz"}
      onSelect={async () => {
        if (!(await window.riceAnime.openCarpetaRaiz())) onOpenAjustes();
      }}
    >
      <span className={styles.text}>
        <Name>{dispositivo.name}</Name>
        {carpeta === undefined && <Skeleton height={18} />}
        {carpeta && <Detail>{carpeta.path}</Detail>}
        {trouble && <span className={styles.trouble}>{trouble}</span>}
      </span>
    </MenuAction>
  );
}

/** En una línea. Entero, al pasar el ratón y para el lector de pantalla. */
const Name = ({ children }: { children: string }) => (
  <span className={styles.name} title={children}>
    {children}
  </span>
);
const Detail = ({ children }: { children: string }) => (
  <span className={styles.detail} title={children}>
    {children}
  </span>
);
