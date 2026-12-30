import { type FichaDeAnime, type FichasDeAnime, type SitioId, sitioOf } from "@rice-anime/shared";
import { useEffect, useRef, useState } from "react";
import { fichasIntro, fichaText, removalText } from "../fichas.ts";
import { FichaCover } from "./FichaCover.tsx";
import styles from "./FichasSection.module.css";
import { Button } from "./ui/Button.tsx";
import { ConfirmDialog } from "./ui/ConfirmDialog.tsx";
import { Notice } from "./ui/Notice.tsx";
import { Skeleton } from "./ui/Skeleton.tsx";

interface FichasSectionProps {
  /** El título del Anime. */
  title: string;
  /** `null` si todavía no se saben. */
  fichas: FichasDeAnime | null;
  failed: boolean;
  offline: boolean;
  /** Se viene de elegir una Ficha: recibe el foco el botón de ese Sitio o, si se guardó, el título. */
  focusOn: SitioId | "title" | null;
  onRetry: () => void;
  onChoose: (sitio: SitioId) => void;
  /** Quita la de ese Sitio. Devuelve si se pudo guardar. */
  onRemove: (sitio: SitioId) => Promise<boolean>;
}

const chooseId = (sitio: SitioId) => `elegir-ficha-${sitio}`;

/** Qué Ficha tiene el Anime en cada Sitio, para corregirlas. */
export function FichasSection(props: FichasSectionProps) {
  const { title, fichas, failed, offline, focusOn, onRetry, onChoose, onRemove } = props;
  const [removing, setRemoving] = useState<SitioId | null>(null);
  const [removal, setRemoval] = useState<"saving" | "failed" | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const isRemoved = useRef(false);

  // biome-ignore lint/correctness/useExhaustiveDependencies: solo al volver de elegir una.
  useEffect(() => {
    if (focusOn === null) return;
    const opener = focusOn === "title" ? null : document.getElementById(chooseId(focusOn));
    (opener ?? heading.current)?.focus();
  }, []);

  const remove = async (sitio: SitioId) => {
    setRemoval("saving");
    const isSaved = await onRemove(sitio);
    setRemoval(isSaved ? null : "failed");
    if (!isSaved) return;
    isRemoved.current = true;
    setRemoving(null);
  };
  // Al cerrarse, el diálogo devuelve el foco a "Quitar", que ya no está. Antes de cerrarse no lo suelta.
  useEffect(() => {
    if (removing || !isRemoved.current) return;
    isRemoved.current = false;
    heading.current?.focus();
  }, [removing]);

  const content = () => {
    if (!fichas) {
      if (failed && !offline) {
        const action = (
          <Button variant="outline" onClick={onRetry}>
            Reintentar
          </Button>
        );
        return (
          <Notice failure action={action}>
            No pudimos comprobar sus Fichas.
          </Notice>
        );
      }
      if (offline) return <p>Sin conexión con la API no sabemos qué Ficha tiene en cada Sitio.</p>;
      return (
        <>
          <Skeleton width="70%" height={14} />
          <Skeleton height={84} borderRadius={8} />
          <Skeleton height={84} borderRadius={8} />
        </>
      );
    }
    const { sitios } = fichas;
    const canRemove = sitios.filter(({ ficha }) => ficha).length > 1;
    return (
      <>
        <p>{fichasIntro(sitios)}</p>
        <ul>
          {sitios.map((one) => (
            <FichaRow
              key={one.sitio}
              one={one}
              sitios={sitios}
              canRemove={canRemove}
              offline={offline}
              onChoose={() => onChoose(one.sitio)}
              onRemove={() => {
                setRemoval(null);
                setRemoving(one.sitio);
              }}
            />
          ))}
        </ul>
      </>
    );
  };

  return (
    <section
      className={styles.fichas}
      aria-labelledby="fichas"
      aria-busy={!fichas && !failed && !offline}
    >
      <h3 ref={heading} id="fichas" tabIndex={-1}>
        Fichas
      </h3>
      {content()}
      {removing && (
        <ConfirmDialog
          title={`¿Quitar la Ficha de ${sitioOf(removing).name}?`}
          cancel="Cancelar"
          confirm={removal === "saving" ? "Guardando" : "Quitar Ficha"}
          danger
          isConfirming={removal === "saving"}
          disabled={offline}
          onClose={() => setRemoving(null)}
          onConfirm={() => remove(removing)}
        >
          <p>{removalText(removing, title, fichas?.sitios ?? [])}</p>
          <p className={styles.secondary}>Puedes elegir otra cuando quieras.</p>
          {removal === "failed" && (
            <p role="alert" className={styles.failure}>
              No pudimos quitarla. La API no respondió. Inténtalo de nuevo.
            </p>
          )}
        </ConfirmDialog>
      )}
    </section>
  );
}

interface FichaRowProps {
  one: FichaDeAnime;
  /** Lo que hay en todos, por prioridad. */
  sitios: FichaDeAnime[];
  /** El Anime tiene otra: esta se puede cambiar o quitar. */
  canRemove: boolean;
  offline: boolean;
  onChoose: () => void;
  onRemove: () => void;
}

function FichaRow({ one, sitios, canRemove, offline, onChoose, onRemove }: FichaRowProps) {
  const { sitio, estado, ficha } = one;
  const { name } = sitioOf(sitio);
  return (
    <li>
      <FichaCover ficha={ficha} />
      <div className={styles.text}>
        <h4>
          {ficha ? (
            <Button
              variant="link"
              aria-label={`${name}: ver el Anime y sus Episodios, en el navegador`}
              onClick={() => window.riceAnime.openEnSitio({ sitio, slug: ficha.slug }, null)}
            >
              {name}
            </Button>
          ) : (
            name
          )}
        </h4>
        {ficha && <p className={styles.title}>{ficha.title}</p>}
        <p>{fichaText(one, sitios)}</p>
      </div>
      {(!ficha || canRemove) && (
        <div className={styles.actions}>
          <Button
            id={chooseId(sitio)}
            variant={estado === "unclear" ? "outline" : "secondary"}
            disabled={offline}
            aria-label={`${ficha ? "Cambiar" : "Elegir"} la Ficha de ${name}`}
            onClick={onChoose}
          >
            {ficha ? "Cambiar" : "Elegir"}
          </Button>
          {ficha && (
            <Button
              variant="quiet"
              disabled={offline}
              aria-label={`Quitar la Ficha de ${name}`}
              onClick={onRemove}
            >
              Quitar
            </Button>
          )}
        </div>
      )}
    </li>
  );
}
