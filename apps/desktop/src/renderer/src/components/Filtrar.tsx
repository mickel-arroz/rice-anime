import { type ReactNode, type RefObject, useRef } from "react";
import { type Marcados, toggled } from "../filtros.ts";
import { useFocusOnRemoval } from "../focus.ts";
import { Empty } from "./Empty.tsx";
import { Button } from "./ui/Button.tsx";
import { Icon } from "./ui/Icon.tsx";
import { Menu } from "./ui/Menu.tsx";
import { MenuAction, MenuCheckbox, MenuGroup, MenuSeparator } from "./ui/MenuItems.tsx";

/* Lo común de los filtros, sea lo que sea lo que se filtra. */

interface FiltrarProps {
  /** Cuántos hay puestos. */
  count: number;
  onClear: () => void;
  /** Sus grupos, separados con `MenuSeparator`. */
  children: ReactNode;
}

/** El botón de filtrar. Con alguno puesto lleva un punto, y su nombre dice cuántos. */
export const Filtrar = ({ count, onClear, children }: FiltrarProps) => (
  <Menu
    label="Filtrar"
    value={count > 0 ? `${count} ${count === 1 ? "activo" : "activos"}` : undefined}
    face={{ kind: "icon", icon: <Icon name="filter" />, hasDot: count > 0 }}
  >
    {children}
    {count > 0 && (
      <>
        <MenuSeparator />
        <MenuAction onSelect={onClear}>Quitar filtros</MenuAction>
      </>
    )}
  </Menu>
);

interface GrupoDeFiltrosProps<T extends string> {
  title: string;
  /** Las opciones, en su orden, y cómo se llaman. */
  names: Record<T, string>;
  marcados: Marcados<T>;
  onChange: (marcados: Marcados<T>) => void;
}

/** Opciones de las que se marcan las que se quieran. */
export function GrupoDeFiltros<T extends string>(props: GrupoDeFiltrosProps<T>) {
  const { title, names, marcados, onChange } = props;
  return (
    <MenuGroup title={title}>
      {(Object.keys(names) as T[]).map((one) => (
        <MenuCheckbox
          key={one}
          isChecked={marcados.includes(one)}
          onToggle={() => onChange(toggled(marcados, one))}
        >
          {names[one]}
        </MenuCheckbox>
      ))}
    </MenuGroup>
  );
}

interface NingunoPasaProps {
  title: string;
  children: string;
  onClear: () => void;
  /** Recibe el foco al quitarlos, como en `useFocusOnRemoval`. */
  next?: RefObject<HTMLElement | null>;
}

/** Lo que se ve en lugar de la lista si ninguno pasa los filtros. */
export function NingunoPasa({ title, children, onClear, next }: NingunoPasaProps) {
  const place = useRef<HTMLDivElement>(null);
  // Al quitarlos se va, con su botón.
  useFocusOnRemoval(place, next);
  return (
    <div ref={place}>
      <Empty
        title={title}
        action={
          <Button variant="secondary" onClick={onClear}>
            Quitar filtros
          </Button>
        }
      >
        {children}
      </Empty>
    </div>
  );
}
