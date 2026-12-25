import { useTheme } from "../theme.ts";
import styles from "./ThemeToggle.module.css";

const icons = {
  light: (
    <>
      <circle cx="12" cy="12" r="5" />
      <path d="M12 1v3M12 20v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M1 12h3M20 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1" />
    </>
  ),
  dark: <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />,
};

const names = { light: "claro", dark: "oscuro" };

/** Interruptor entre tema claro y oscuro. Su icono es el del actual y, al pulsarlo, pasa al otro. */
export function ThemeToggle() {
  const theme = useTheme();
  const other = theme === "light" ? "dark" : "light";
  const action = `Cambiar a tema ${names[other]}`;

  return (
    <button
      type="button"
      className={styles.toggle}
      aria-label={action}
      title={action}
      onClick={() => window.riceAnime.setTheme(other)}
    >
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        aria-hidden="true"
      >
        {icons[theme]}
      </svg>
    </button>
  );
}
