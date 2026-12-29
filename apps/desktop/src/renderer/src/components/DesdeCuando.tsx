import { type Ref, useEffect, useId, useRef } from "react";
import {
  confirmText,
  optionText,
  type StartOption,
  type StartPlan,
  type StartPlans,
} from "../episodio-inicio.ts";
import { focusIfLost } from "../focus.ts";
import styles from "./DesdeCuando.module.css";
import { BusyLabel } from "./ui/BusyLabel.tsx";
import { Button } from "./ui/Button.tsx";
import { RadioCard } from "./ui/RadioCard.tsx";

interface StartOptionsProps {
  plans: StartPlans;
  disabled: boolean;
  onPick: (option: StartOption) => void;
}

/**
 * "Desde un Episodio" o "Solo los nuevos", y qué bajará con cada una. El Episodio se elige en sus casillas. De uno
 * finalizado no hay opciones: solo dice desde cuál, y qué bajará.
 */
export function StartOptions({ plans, disabled, onPick }: StartOptionsProps) {
  const group = useRef<HTMLDivElement>(null);
  const { chosen } = plans;

  // Si no hay una casilla elegida que lo reciba.
  useEffect(() => {
    focusIfLost({ current: group.current?.querySelector<HTMLElement>("input:checked") ?? null });
  }, []);

  // Sin Episodios no hay nada entre lo que elegir.
  if (chosen.last === null) return <p role="status">{optionText(chosen)}</p>;
  const { start } = plans.from;
  if (!plans.new) {
    return (
      <p role="status" className={styles.option}>
        {start !== null && <strong>Desde el Episodio {start}</strong>} {optionText(chosen)}
      </p>
    );
  }
  const cards = [
    { plan: plans.from, title: `Desde un Episodio${start === null ? "" : `: el ${start}`}` },
    { plan: plans.new, title: "Solo los nuevos" },
  ];
  return (
    <section className={styles.choice}>
      <div ref={group} className={styles.options} role="radiogroup" aria-label="Desde cuándo">
        {cards.map(({ plan, title }) => (
          <OptionCard
            key={plan.option}
            plan={plan}
            title={title}
            isChecked={plan === chosen}
            // De una lista a medio leer no se sabe cuáles son los nuevos.
            disabled={disabled || (plan.option === "new" && plan.start === null)}
            onPick={() => onPick(plan.option)}
          />
        ))}
      </div>
      {/* Al pulsar una casilla cambia lo que dice su opción, y el foco no está en ella. */}
      <p role="status" className="visually-hidden">
        {optionText(chosen)}
      </p>
    </section>
  );
}

interface OptionCardProps {
  plan: StartPlan;
  title: string;
  isChecked: boolean;
  disabled: boolean;
  onPick: () => void;
}

function OptionCard({ plan, title, ...radio }: OptionCardProps) {
  const text = useId();
  return (
    <RadioCard name="desde-cuando" label={title} describedBy={text} {...radio}>
      <span className={styles.option}>
        <strong>{title}</strong>
        <span id={text}>{optionText(plan)}</span>
      </span>
    </RadioCard>
  );
}

interface ConfirmButtonProps {
  ref?: Ref<HTMLButtonElement>;
  /** "Seguir" o "Guardar". */
  verb: string;
  plans: StartPlans;
  disabled: boolean;
  isSaving: boolean;
  onConfirm: (startEpisodio: number) => void;
}

/** Confirma lo elegido, y lo dice: "Seguir desde el 5". */
export function ConfirmButton(props: ConfirmButtonProps) {
  const { ref, verb, plans, disabled, isSaving, onConfirm } = props;
  const { start } = plans.chosen;
  return (
    <Button
      ref={ref}
      variant="primary"
      disabled={disabled || start === null}
      onClick={() => start !== null && onConfirm(start)}
    >
      <BusyLabel isBusy={isSaving} busy="Guardando">
        {start === null ? "Elige un Episodio" : `${verb} ${confirmText(plans)}`}
      </BusyLabel>
    </Button>
  );
}

interface InicioLineProps {
  /** "Sigues desde el 9". */
  text: string;
  /** Empieza a elegir otro. Sin ella, todavía no se puede. */
  onChange: (() => void) | undefined;
  disabled: boolean;
  /** Se vuelve de elegirlo: el foco sigue en su botón. */
  isBack: boolean;
}

/** Desde cuándo sigue el Usuario el Anime, y el botón para cambiarlo. */
export function InicioLine({ text, onChange, disabled, isBack }: InicioLineProps) {
  const button = useRef<HTMLButtonElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: solo al aparecer.
  useEffect(() => {
    if (isBack) focusIfLost(button);
  }, []);
  return (
    <div className={styles.inicio}>
      <strong>{text}</strong>
      {onChange && (
        <Button ref={button} variant="secondary" disabled={disabled} onClick={onChange}>
          Cambiar el inicio
        </Button>
      )}
    </div>
  );
}
