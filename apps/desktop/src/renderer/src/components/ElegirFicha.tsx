import {
  type FichaDeAnime,
  type FichaElegida,
  type FichaRef,
  type FichasDeAnime,
  fichaKey,
  maxSearchLength,
  type Seguimiento,
  type Sitio,
} from "@rice-anime/shared";
import { useEffect, useRef, useState } from "react";
import type { AnimeEncontrado, AnimeVisto, SitioReading } from "../../../shared/sitios.ts";
import { useCandidatas } from "../candidatas.ts";
import { momentInline } from "../dates.ts";
import type { Descargas } from "../descargas.ts";
import { inicioOf, planStart, type StartChoice } from "../episodio-inicio.ts";
import {
  comparedText,
  conFichaElegida,
  conocidaText,
  dichoDeAnime,
  fichaAddress,
  oldestWith,
} from "../fichas.ts";
import { focusIfLost } from "../focus.ts";
import { offlineSeguimiento } from "../messages.ts";
import { useNow } from "../useNow.ts";
import styles from "./ElegirFicha.module.css";
import { ElegirInicioDeFicha } from "./ElegirInicioDeFicha.tsx";
import { FichaCover } from "./FichaCover.tsx";
import { SearchForm } from "./SearchForm.tsx";
import { SitioNotice } from "./SitioNotice.tsx";
import { Button } from "./ui/Button.tsx";
import { Notice } from "./ui/Notice.tsx";
import { RadioCard } from "./ui/RadioCard.tsx";
import { SidePanelContent } from "./ui/SidePanel.tsx";
import { Skeleton } from "./ui/Skeleton.tsx";

interface ElegirFichaProps {
  /** Una de las Fichas del Anime. */
  ficha: FichaRef;
  /** El título del Anime: es lo primero que se busca. */
  title: string;
  /** Dónde se elige. */
  sitio: Sitio;
  /** Las que el Anime tiene. `null` si todavía no se saben. */
  fichas: FichasDeAnime | null;
  /** Ese Sitio pide la verificación. */
  isBlocked: boolean;
  offline: boolean;
  /** Desde cuándo descarga sola esta PC, o `null` si no lo hace. */
  downloadsSince: string | null;
  descargas: Descargas;
  seguimientoOf: (ficha: FichaRef) => Seguimiento | undefined;
  /** Guarda lo elegido y, si se pudo, cierra. Devuelve si se pudo. */
  onSave: (elegida: FichaElegida) => Promise<boolean>;
  onBack: () => void;
}

/**
 * El Usuario dice cuál es un Anime en un Sitio, entre las Fichas que da una búsqueda. Llena un `SidePanel`,
 * y no guarda nada hasta que lo confirma.
 */
export function ElegirFicha(props: ElegirFichaProps) {
  const { ficha, title, sitio, fichas, isBlocked, offline, downloadsSince, descargas } = props;
  const { onSave, onBack } = props;
  /** La de otro Sitio, el primero que la tenga, para comparar. */
  const conocida = fichas?.sitios.find((one) => one.sitio !== sitio.id && one.ficha) ?? null;
  const [text, setText] = useState(title.slice(0, maxSearchLength));
  const candidatas = useCandidatas(sitio.id, text);
  const { picked, lectura } = candidatas;
  const [saving, setSaving] = useState<"saving" | "failed" | null>(null);
  /** El Episodio de inicio que se elige otra vez, si la elegida no llega al que tiene. */
  const [restart, setRestart] = useState<StartChoice | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const useButton = useRef<HTMLButtonElement>(null);

  useEffect(() => heading.current?.focus(), []);
  const isRestarting = restart !== null;
  // Al volver de elegir el inicio, sigue en el botón que lo abrió.
  useEffect(() => {
    if (!isRestarting) focusIfLost(useButton);
  }, [isRestarting]);

  const isSaving = saving === "saving";
  const save = async (elegida: FichaElegida) => {
    setSaving("saving");
    if (!(await onSave(elegida))) setSaving("failed");
  };

  const visto = lectura?.status === "read" ? lectura.value : null;
  const own = props.seguimientoOf(ficha);
  /** El que queda con la elegida. */
  const seguido = picked && oldestWith(own, props.seguimientoOf(picked));
  const failure = saving === "failed" && (
    <Notice failure reveal title="No pudimos guardar la Ficha">
      La API no respondió. Inténtalo de nuevo.
    </Notice>
  );

  if (restart !== null && picked && visto && seguido) {
    const { estado } = dichoDeAnime(sitio.id, visto, fichas);
    const { episodios, deOtras, emparejados } = conFichaElegida(picked, visto.episodios, fichas);
    const { startEpisodio } = seguido;
    return (
      <ElegirInicioDeFicha
        ficha={picked}
        anime={visto}
        plans={planStart(
          { ficha: picked, episodios, deOtras, isComplete: true, estado },
          {
            ...{ downloadsSince, followedAt: seguido.createdAt },
            descargas: { ...descargas, emparejados: [...descargas.emparejados, emparejados] },
          },
          restart,
        )}
        inicio={
          own?.startEpisodio === startEpisodio
            ? inicioOf(own)
            : { number: startEpisodio, isSoloNuevos: false }
        }
        failure={failure}
        isDownloading={downloadsSince !== null}
        isSaving={isSaving}
        offline={offline}
        onChoose={(choice) => setRestart({ ...restart, ...choice })}
        onBack={() => {
          setSaving(null);
          setRestart(null);
        }}
        onSave={(startEpisodio) => save({ slug: picked.slug, startEpisodio })}
      />
    );
  }

  const confirm = () => {
    if (!picked || !visto) return;
    const last = visto.episodios.at(-1)?.number ?? 0;
    if (seguido && last < seguido.startEpisodio) {
      setSaving(null);
      setRestart({ option: "from", from: null });
    } else save({ slug: picked.slug });
  };

  const footer = () => (
    <>
      <p className={styles.hint}>
        {offline ? offlineSeguimiento : "Lo que elijas solo te afecta a ti."}
      </p>
      <Button variant="quiet" disabled={isSaving} onClick={onBack}>
        Volver
      </Button>
      <div>
        <Button
          variant="secondary"
          disabled={offline || isSaving}
          onClick={() => save({ slug: null })}
        >
          No está en {sitio.name}
        </Button>
        <Button
          ref={useButton}
          variant="primary"
          disabled={offline || isSaving || !visto}
          onClick={confirm}
        >
          {isSaving ? "Guardando" : "Usar esta Ficha"}
        </Button>
      </div>
    </>
  );

  return (
    <SidePanelContent footer={footer}>
      <h2 ref={heading} tabIndex={-1} className={styles.heading}>
        ¿Cuál es este Anime en {sitio.name}?
      </h2>
      {failure}
      <Conocida conocida={conocida} />
      <SearchForm
        label={`Buscar este Anime en ${sitio.name}`}
        text={text}
        onChange={setText}
        onSearch={candidatas.search}
      />
      <Candidatas
        {...candidatas}
        sitio={sitio}
        conocida={conocida}
        isBlocked={isBlocked}
        disabled={isSaving}
        onPick={(candidata) => {
          setSaving(null);
          candidatas.pick(candidata);
        }}
      />
    </SidePanelContent>
  );
}

/** La que ya hay, para comparar. */
function Conocida({ conocida }: { conocida: FichaDeAnime | null }) {
  const now = useNow();
  if (!conocida?.ficha) return <Skeleton height={100} borderRadius={12} />;
  const { ficha } = conocida;
  return (
    <div className={styles.conocida}>
      <FichaCover ficha={ficha} />
      <div>
        <h3 className="plain-title">{ficha.title}</h3>
        <p>{conocidaText(conocida, (iso) => momentInline(new Date(iso), now))}</p>
      </div>
    </div>
  );
}

interface CandidatasProps
  extends Pick<
    ReturnType<typeof useCandidatas>,
    "found" | "retry" | "picked" | "pick" | "lectura"
  > {
  sitio: Sitio;
  conocida: FichaDeAnime | null;
  isBlocked: boolean;
  disabled: boolean;
  onPick: (candidata: AnimeEncontrado) => void;
}

function Candidatas(props: CandidatasProps) {
  const { found, retry, picked, lectura, sitio, conocida, isBlocked, onPick } = props;
  // Lo pendiente espera a la verificación.
  const problemOf = (reading: SitioReading<unknown> | null) => {
    if (!reading || reading.status === "cancelled")
      return isBlocked ? ("verification" as const) : null;
    return reading.status === "read" ? null : reading.status;
  };
  const problem = problemOf(found);
  if (problem) return <SitioNotice sitio={sitio} problem={problem} onRetry={retry} />;
  if (found?.status !== "read") return <LoadingCandidatas sitio={sitio} />;
  if (found.value.length === 0) {
    return (
      <Notice>
        {sitio.name} no tiene ningún Anime con ese nombre. Prueba con menos palabras, o con el
        nombre original.
      </Notice>
    );
  }
  const readProblem = picked && problemOf(lectura);
  return (
    <>
      {picked && readProblem && (
        <SitioNotice sitio={sitio} problem={readProblem} onRetry={() => onPick(picked)} />
      )}
      <div className={styles.candidatas} role="radiogroup" aria-label={`Animes de ${sitio.name}`}>
        {found.value.map((candidata) => {
          const address = fichaAddress(candidata);
          const isPicked = candidata.slug === picked?.slug;
          return (
            <RadioCard
              key={fichaKey(candidata)}
              name="candidata"
              label={`${candidata.title}, ${address}`}
              isChecked={isPicked}
              disabled={props.disabled}
              onPick={() => onPick(candidata)}
            >
              <FichaCover ficha={candidata} />
              <span className={styles.text}>
                <strong>{candidata.title}</strong>
                <small>{address}</small>
                {isPicked && !readProblem && (
                  <Leida lectura={lectura} sitio={sitio} conocida={conocida} />
                )}
              </span>
            </RadioCard>
          );
        })}
      </div>
    </>
  );
}

interface LeidaProps {
  lectura: SitioReading<AnimeVisto | null> | null;
  sitio: Sitio;
  conocida: FichaDeAnime | null;
}

/** Hasta dónde llega la elegida, frente a la que ya hay. */
function Leida({ lectura, sitio, conocida }: LeidaProps) {
  const content = () => {
    if (lectura?.status !== "read") {
      return (
        <>
          <span className="visually-hidden">Leyendo sus Episodios</span>
          <Skeleton width={220} height={14} />
        </>
      );
    }
    if (!lectura.value) return `${sitio.name} ya no tiene este Anime.`;
    const { episodios } = lectura.value;
    const [first, last] = [episodios.at(0), episodios.at(-1)];
    const tramo = first && last ? { first: first.number, last: last.number } : null;
    const { text, isFar } = comparedText(tramo, conocida);
    return <span className={isFar ? styles.far : styles.near}>{text}</span>;
  };
  return (
    <span role="status" className={styles.leida}>
      {content()}
    </span>
  );
}

function LoadingCandidatas({ sitio }: { sitio: Sitio }) {
  return (
    <div className={styles.candidatas} aria-busy="true">
      <p role="status" className="visually-hidden">
        Buscando en {sitio.name}
      </p>
      {[0, 1, 2].map((index) => (
        <div key={index} className={styles.loading}>
          <Skeleton width={20} height={20} borderRadius={10} />
          <Skeleton width={48} height={68} borderRadius={6} />
          <span className={styles.text}>
            <Skeleton width="55%" height={16} />
            <Skeleton width="75%" height={13} />
          </span>
        </div>
      ))}
    </div>
  );
}
