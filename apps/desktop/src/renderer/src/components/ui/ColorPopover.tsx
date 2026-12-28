import {
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  useId,
  useRef,
  useState,
} from "react";
import { Button } from "./Button.tsx";
import styles from "./ColorPopover.module.css";
import { type Hsv, type Rgb, readHex, rgbToHex, toHex, toHsv, toRgb } from "./hsv.ts";
import { Input } from "./Input.tsx";

interface ColorPopoverProps {
  label: string;
  /** Como "#e3a5b9". */
  color: string;
  onChange: (color: string) => void;
  /** Lo que se pulsa para abrirlo. */
  children: ReactNode;
}

/** Un color cualquiera, en un desplegable: arrastrando, con las flechas o escribiéndolo. */
export function ColorPopover({ label, color, onChange, children }: ColorPopoverProps) {
  const id = useId();
  const area = useRef<HTMLDivElement>(null);
  const [last, setLast] = useState(() => toHsv(color));
  // Un gris no tiene tono, ni el negro saturación: se recuerdan los que se eligieron.
  const hsv = toHex(last) === color ? last : toHsv(color);
  const change = (changes: Partial<Hsv>) => {
    const next = { ...hsv, ...changes };
    setLast(next);
    onChange(toHex(next));
  };

  return (
    <>
      <Button variant="plain" popoverTarget={id} aria-haspopup="dialog">
        {children}
      </Button>
      <div
        id={id}
        popover="auto"
        role="dialog"
        aria-label={label}
        className={styles.popover}
        onToggle={({ newState }) => newState === "open" && area.current?.focus()}
      >
        <Area ref={area} {...hsv} onChange={change} />
        <input
          type="range"
          className={styles.hue}
          aria-label="Tono"
          max={360}
          value={Math.round(hsv.hue)}
          onChange={({ target }) => change({ hue: target.valueAsNumber })}
          style={{ color: toHex({ hue: hsv.hue, saturation: 1, brightness: 1 }) }}
        />
        <Fields color={color} onChange={onChange} />
      </div>
    </>
  );
}

interface AreaProps extends Hsv {
  ref: React.Ref<HTMLDivElement>;
  onChange: (changes: Partial<Hsv>) => void;
}

const percent = (part: number) => `${Math.round(part * 100)} %`;
const within = (part: number) => Math.min(1, Math.max(0, part));
const arrows: Record<string, readonly [x: number, y: number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, 1],
  ArrowDown: [0, -1],
};

/** Todos los de un tono: más vivos a la derecha y más claros arriba. */
function Area({ ref, hue, saturation, brightness, onChange }: AreaProps) {
  const pick = (event: PointerEvent<HTMLElement>) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const { left, top, width, height } = event.currentTarget.getBoundingClientRect();
    onChange({
      saturation: within((event.clientX - left) / width),
      brightness: within(1 - (event.clientY - top) / height),
    });
  };
  const move = (event: KeyboardEvent) => {
    const arrow = arrows[event.key];
    if (!arrow) return;
    // Ni desplaza lo de detrás.
    event.preventDefault();
    const step = event.shiftKey ? 0.1 : 0.01;
    onChange({
      saturation: within(saturation + arrow[0] * step),
      brightness: within(brightness + arrow[1] * step),
    });
  };
  return (
    <div
      ref={ref}
      role="slider"
      tabIndex={0}
      aria-label="Saturación y brillo"
      aria-valuenow={Math.round(saturation * 100)}
      aria-valuetext={`Saturación ${percent(saturation)}, brillo ${percent(brightness)}`}
      className={styles.area}
      style={{ backgroundColor: toHex({ hue, saturation: 1, brightness: 1 }) }}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        pick(event);
      }}
      onPointerMove={pick}
      onKeyDown={move}
    >
      <span
        className={styles.thumb}
        style={{
          left: `${saturation * 100}%`,
          top: `${(1 - brightness) * 100}%`,
          backgroundColor: toHex({ hue, saturation, brightness }),
        }}
      />
    </div>
  );
}

const channels = [
  { label: "R", name: "Rojo" },
  { label: "G", name: "Verde" },
  { label: "B", name: "Azul" },
];

/** El mismo color, escrito. */
function Fields({ color, onChange }: Pick<ColorPopoverProps, "color" | "onChange">) {
  const rgb = toRgb(color);
  const readChannel = (text: string, index: number) => {
    if (!/^\d{1,3}$/.test(text) || Number(text) > 255) return null;
    return rgbToHex(rgb.map((part, at) => (at === index ? Number(text) : part)) as unknown as Rgb);
  };
  return (
    <div className={styles.fields}>
      <Field label="Hex" name="Hexadecimal" value={color} read={readHex} onChange={onChange} />
      {channels.map(({ label, name }, index) => (
        <Field
          key={name}
          {...{ label, name, onChange }}
          value={String(rgb[index])}
          read={(text) => readChannel(text, index)}
        />
      ))}
    </div>
  );
}

interface FieldProps {
  label: string;
  name: string;
  value: string;
  /** El color que sale de ese texto, o `null` si no es ninguno. */
  read: (text: string) => string | null;
  onChange: (color: string) => void;
}

/** Mientras se escribe enseña lo escrito, aunque esté a medias; al salir, el color que hay. */
function Field({ label, name, value, read, onChange }: FieldProps) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: el campo es `Input`.
    <label className={styles.field}>
      <span aria-hidden="true">{label}</span>
      <Input
        variant="field"
        aria-label={name}
        aria-invalid={draft !== null && read(draft) === null}
        spellCheck={false}
        value={draft ?? value}
        onFocus={({ target }) => target.select()}
        onChange={({ target }) => {
          setDraft(target.value);
          const color = read(target.value);
          if (color) onChange(color);
        }}
        onBlur={() => setDraft(null)}
      />
    </label>
  );
}
