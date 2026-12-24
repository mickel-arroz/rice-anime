import { type DispositivoVinculado, dispositivoNameMax } from "@rice-anime/shared";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { Button } from "./Button.tsx";
import styles from "./DispositivoRow.module.css";
import { StatusDot } from "./StatusDot.tsx";

interface DispositivoRowProps {
  dispositivo: DispositivoVinculado;
  /** Cuándo se vio por última vez. */
  seenText: string;
  offline: boolean;
  /** Se le está cambiando el nombre. */
  isEditing: boolean;
  onEdit: () => void;
  onCancel: () => void;
  /** Termina cuando se guardó, o no se pudo. */
  onRename: (name: string) => Promise<void>;
  onUnlink: () => void;
}

/** Un Dispositivo de la lista. Al renombrarlo, el campo ocupa su lugar. */
export function DispositivoRow(props: DispositivoRowProps) {
  const { dispositivo, seenText, offline, isEditing, onEdit, onCancel, onRename, onUnlink } = props;
  const { name, os, active, current, downloadsSince } = dispositivo;
  const renameButton = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);

  // Al cerrarse el campo se pierde el foco, salvo que ya esté en otro sitio.
  useEffect(() => {
    if (wasEditing.current && !isEditing && document.activeElement === document.body) {
      renameButton.current?.focus();
    }
    wasEditing.current = isEditing;
  }, [isEditing]);

  if (isEditing) {
    return (
      <li className={styles.row}>
        <RenameForm name={name} offline={offline} onCancel={onCancel} onRename={onRename} />
      </li>
    );
  }
  return (
    <li className={styles.row}>
      <div className={styles.text}>
        <p className={styles.line}>
          <strong>{name}</strong>
          {current && <span className={styles.tag}>Este Dispositivo</span>}
        </p>
        <p className={styles.line}>
          <span className={styles.state}>
            <StatusDot on={active} />
            {active ? "Activo" : "Inactivo"}
          </span>
          <span>{os}</span>
          <span>{seenText}</span>
        </p>
        <p>{downloadsSince ? "Descarga episodios" : "No descarga episodios"}</p>
      </div>
      <div className={styles.actions}>
        <Button
          ref={renameButton}
          variant="secondary"
          aria-label={`Renombrar ${name}`}
          disabled={offline}
          onClick={onEdit}
        >
          Renombrar
        </Button>
        {!current && (
          <Button
            variant="quiet"
            aria-label={`Desvincular ${name}`}
            disabled={offline}
            onClick={onUnlink}
          >
            Desvincular
          </Button>
        )}
      </div>
    </li>
  );
}

type RenameFormProps = Pick<DispositivoRowProps, "offline" | "onCancel" | "onRename"> & {
  name: string;
};

/** Intro guarda y Escape cancela. */
function RenameForm({ name, offline, onCancel, onRename }: RenameFormProps) {
  // El de red, con el que empieza, puede ser más largo.
  const [text, setText] = useState(name.slice(0, dispositivoNameMax));
  const [isSaving, setSaving] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const wanted = text.trim();

  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, []);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!wanted || isSaving || offline) return;
    // "Guardar" se desactiva y soltaría el foco.
    input.current?.focus();
    setSaving(true);
    await onRename(wanted);
    setSaving(false);
  };

  return (
    <form
      className={styles.form}
      onSubmit={submit}
      onKeyDown={(event) => {
        if (event.key === "Escape" && !isSaving) onCancel();
      }}
    >
      <input
        ref={input}
        aria-label="Nombre del Dispositivo"
        autoComplete="off"
        maxLength={dispositivoNameMax}
        readOnly={isSaving}
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      <Button variant="outline" type="submit" disabled={!wanted || isSaving || offline}>
        Guardar
      </Button>
      <Button variant="quiet" disabled={isSaving} onClick={onCancel}>
        Cancelar
      </Button>
    </form>
  );
}
