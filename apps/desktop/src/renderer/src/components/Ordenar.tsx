import { Icon } from "./ui/Icon.tsx";
import { Menu } from "./ui/Menu.tsx";
import { MenuRadio } from "./ui/MenuItems.tsx";

interface OrdenarProps<T extends string> {
  /** Los órdenes, como se ofrecen, y cómo se llaman. */
  names: Record<T, string>;
  orden: T;
  onChange: (orden: T) => void;
}

/** El botón de ordenar, sea lo que sea lo que se ordena. Su nombre dice el orden puesto. */
export const Ordenar = <T extends string>({ names, orden, onChange }: OrdenarProps<T>) => (
  <Menu label="Ordenar" value={names[orden]} face={{ kind: "icon", icon: <Icon name="sort" /> }}>
    {(Object.keys(names) as T[]).map((one) => (
      <MenuRadio key={one} isChecked={one === orden} onSelect={() => onChange(one)}>
        {names[one]}
      </MenuRadio>
    ))}
  </Menu>
);
