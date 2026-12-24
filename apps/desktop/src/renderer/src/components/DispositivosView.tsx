import type { DispositivoVinculado } from "@rice-anime/shared";
import { useState } from "react";
import type { DispositivosState } from "../../../shared/dispositivos.ts";
import { agoText, momentText } from "../dates.ts";
import { useNow } from "../useNow.ts";
import { Button } from "./Button.tsx";
import { DispositivoRow } from "./DispositivoRow.tsx";
import styles from "./DispositivosView.module.css";
import { Empty } from "./Empty.tsx";
import { Notice } from "./Notice.tsx";
import { Skeleton } from "./Skeleton.tsx";
import { ViewHead } from "./ViewHead.tsx";

interface DispositivosViewProps extends DispositivosState {
  offline: boolean;
  /** Hay una Sincronización pedida con "Actualizar". */
  isSyncing: boolean;
  onSync: () => void;
  onRetry: () => void;
  onClose: () => void;
}

/** Los Dispositivos del Usuario, en el lugar de "Estoy viendo". */
export function DispositivosView(props: DispositivosViewProps) {
  const { dispositivos, syncedAt, failed, offline, isSyncing, onSync, onRetry, onClose } = props;
  const now = useNow();
  const leadText = () => {
    if (offline && dispositivos) {
      return "Sin conexión con la API: ves lo último que cargó, y no puedes renombrar ni desvincular.";
    }
    const definition = "Un Dispositivo está activo si se usó en las últimas 24 horas.";
    return syncedAt ? `${definition} Actualizado ${agoText(new Date(syncedAt), now)}.` : definition;
  };
  const content = () => {
    if (dispositivos) return <DispositivoList {...{ dispositivos, offline, now }} />;
    if (!failed && !offline) return <DispositivosLoading />;
    return (
      <Notice
        failure
        action={
          <Button variant="outline" onClick={onRetry}>
            Reintentar
          </Button>
        }
      >
        No pudimos cargar tus Dispositivos.
      </Notice>
    );
  };

  return (
    <>
      <ViewHead title="Dispositivos" onClose={onClose}>
        <Button variant="secondary" disabled={offline || isSyncing} onClick={onSync}>
          {isSyncing ? "Actualizando" : "Actualizar"}
        </Button>
      </ViewHead>
      <p className={styles.lead}>{leadText()}</p>
      {content()}
    </>
  );
}

interface DispositivoListProps {
  dispositivos: DispositivoVinculado[];
  offline: boolean;
  now: Date;
}

function DispositivoList({ dispositivos, offline, now }: DispositivoListProps) {
  /** El que se está renombrando: solo uno a la vez. */
  const [editing, setEditing] = useState<string | null>(null);
  /** El que no se pudo renombrar. */
  const [failed, setFailed] = useState<string | null>(null);
  const failedName = dispositivos.find(({ id }) => id === failed)?.name;

  const edit = (id: string | null) => {
    setEditing(id);
    setFailed(null);
  };

  async function rename({ id, name: current }: DispositivoVinculado, name: string) {
    if (name === current) return edit(null);
    setFailed(null);
    const isRenamed = await window.riceAnime.renameDispositivo(id, name).catch(() => false);
    if (!isRenamed) setFailed(id);
    // Mientras se guardaba, pudo empezar a renombrar otro.
    else setEditing((editing) => (editing === id ? null : editing));
  }

  return (
    <>
      {failedName !== undefined && (
        <Notice failure title={`No pudimos cambiar el nombre de ${failedName}`}>
          La API no respondió. Inténtalo de nuevo.
        </Notice>
      )}
      <ul className={styles.list} aria-label="Tus Dispositivos">
        {dispositivos.map((dispositivo) => (
          <DispositivoRow
            key={dispositivo.id}
            dispositivo={dispositivo}
            seenText={
              dispositivo.current
                ? "En uso ahora"
                : `Visto: ${momentText(new Date(dispositivo.lastSeenAt), now)}`
            }
            offline={offline}
            isEditing={editing === dispositivo.id}
            onEdit={() => edit(dispositivo.id)}
            onCancel={() => edit(null)}
            onRename={(name) => rename(dispositivo, name)}
          />
        ))}
      </ul>
      {dispositivos.length === 1 && (
        <Empty title="Solo tienes este Dispositivo">
          Instala rice-anime en otra computadora y entra con la misma cuenta de Google. Aparecerá
          aquí.
        </Empty>
      )}
    </>
  );
}

const skeletons = Array.from({ length: 3 }, (_, index) => index);

function DispositivosLoading() {
  return (
    <div className={styles.list} aria-busy="true">
      <p role="status" className="visually-hidden">
        Cargando tus Dispositivos
      </p>
      {skeletons.map((index) => (
        <div key={index} className={styles.loading}>
          <span>
            <Skeleton width={180} height={18} />
            <Skeleton width="70%" height={13} />
          </span>
          <Skeleton width={114} height={44} borderRadius={8} />
        </div>
      ))}
    </div>
  );
}
