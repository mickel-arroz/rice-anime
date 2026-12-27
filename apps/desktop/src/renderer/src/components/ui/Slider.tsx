import styles from "./Slider.module.css";

interface SliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
}

/** Un tanto por ciento que se elige arrastrando, o con las flechas. Dice cuánto es. */
export function Slider({ label, value, onChange, ...range }: SliderProps) {
  const text = `${value} %`;
  return (
    <label className={styles.slider}>
      <span>{label}</span>
      <output>{text}</output>
      <input
        type="range"
        {...range}
        aria-label={label}
        aria-valuetext={text}
        value={value}
        onChange={({ target }) => onChange(target.valueAsNumber)}
      />
    </label>
  );
}
