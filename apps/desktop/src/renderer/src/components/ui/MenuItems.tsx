import { type ReactNode, useContext, useId } from "react";
import { Icon } from "./Icon.tsx";
import styles from "./Menu.module.css";
import { CloseMenu } from "./Menu.tsx";

/* Lo que va dentro de un `Menu`. */

interface MenuGroupProps {
  title?: string;
  /** En dos columnas, si son muchas y cortas. Se leen de arriba abajo. */
  isWide?: boolean;
  children: ReactNode;
}

/** Opciones que van juntas. De las `MenuRadio` de un grupo solo hay una elegida. */
export function MenuGroup({ title, isWide = false, children }: MenuGroupProps) {
  const titleId = useId();
  return (
    // biome-ignore lint/a11y/useSemanticElements: un `fieldset` no puede ir en un menú.
    <div role="group" aria-labelledby={title ? titleId : undefined}>
      {title && (
        <div id={titleId} className={styles.title}>
          {title}
        </div>
      )}
      <div className={isWide ? styles.columns : undefined}>{children}</div>
    </div>
  );
}

export const MenuSeparator = () => <hr className={styles.separator} />;

interface MenuRadioProps {
  isChecked: boolean;
  onSelect: () => void;
  children: string;
}

/** Una de varias, de las que se elige una. Elegirla cierra el desplegable. */
export function MenuRadio({ isChecked, onSelect, children }: MenuRadioProps) {
  const close = useContext(CloseMenu);
  return (
    <button
      type="button"
      role="menuitemradio"
      aria-checked={isChecked}
      tabIndex={-1}
      className={styles.item}
      onClick={() => {
        close();
        if (!isChecked) onSelect();
      }}
    >
      {children}
      {isChecked && (
        <span className={styles.chosen}>
          <Icon name="check" size={16} strokeWidth={2.5} />
        </span>
      )}
    </button>
  );
}

interface MenuCheckboxProps {
  isChecked: boolean;
  onToggle: () => void;
  children: string;
}

/** Una de varias, de las que se marcan las que se quieran. El desplegable sigue abierto. */
export const MenuCheckbox = ({ isChecked, onToggle, children }: MenuCheckboxProps) => (
  <button
    type="button"
    role="menuitemcheckbox"
    aria-checked={isChecked}
    tabIndex={-1}
    className={styles.item}
    onClick={onToggle}
  >
    <span className={styles.box}>
      {isChecked && <Icon name="check" size={12} strokeWidth={3.5} />}
    </span>
    {children}
  </button>
);

interface MenuActionProps {
  icon?: ReactNode;
  /** Qué hace, si el texto no lo dice. Solo lo oye un lector de pantalla. */
  description?: string;
  disabled?: boolean;
  onSelect: () => void;
  children: ReactNode;
}

/** Algo que se hace. Pulsarla cierra el desplegable. */
export function MenuAction(props: MenuActionProps) {
  const { icon, description, disabled = false, onSelect, children } = props;
  const close = useContext(CloseMenu);
  return (
    <button
      type="button"
      role="menuitem"
      aria-description={description}
      aria-disabled={disabled}
      tabIndex={-1}
      className={styles.item}
      onClick={() => {
        if (disabled) return;
        // Antes: si abre un panel, al cerrarlo el foco vuelve al botón.
        close();
        onSelect();
      }}
    >
      {icon && <span className={styles.icon}>{icon}</span>}
      {children}
    </button>
  );
}
