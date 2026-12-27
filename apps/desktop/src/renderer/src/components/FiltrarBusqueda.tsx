import { tipoDeAnime } from "@rice-anime/shared";
import { tipoNames } from "../etiquetas.ts";
import {
  countActivos,
  type FiltroBusqueda,
  type Sigo,
  sinFiltro,
  withTipoToggled,
} from "../filtro-busqueda.ts";
import { Icon } from "./ui/Icon.tsx";
import { Menu } from "./ui/Menu.tsx";
import { MenuAction, MenuCheckbox, MenuGroup, MenuRadio, MenuSeparator } from "./ui/MenuItems.tsx";

const sigoNames: Record<Sigo, string> = {
  all: "Todos",
  following: "Estoy viendo",
  "not-following": "Sin seguir",
};
const sigos: Sigo[] = ["all", "following", "not-following"];

interface FiltrarBusquedaProps {
  filtro: FiltroBusqueda;
  onChange: (filtro: FiltroBusqueda) => void;
}

/** El botón que filtra los resultados de una búsqueda, con un punto si hay algún filtro puesto. */
export function FiltrarBusqueda({ filtro, onChange }: FiltrarBusquedaProps) {
  const activos = countActivos(filtro);
  return (
    <Menu
      label="Filtrar"
      value={activos > 0 ? `${activos} ${activos === 1 ? "activo" : "activos"}` : undefined}
      face={{ kind: "icon", icon: <Icon name="filter" />, hasDot: activos > 0 }}
    >
      <MenuGroup>
        {sigos.map((sigo) => (
          <MenuRadio
            key={sigo}
            isChecked={filtro.sigo === sigo}
            onSelect={() => onChange({ ...filtro, sigo })}
          >
            {sigoNames[sigo]}
          </MenuRadio>
        ))}
      </MenuGroup>
      <MenuSeparator />
      <MenuGroup title="Tipo">
        {tipoDeAnime.options.map((tipo) => (
          <MenuCheckbox
            key={tipo}
            isChecked={filtro.tipos.includes(tipo)}
            onToggle={() => onChange(withTipoToggled(filtro, tipo))}
          >
            {tipoNames[tipo]}
          </MenuCheckbox>
        ))}
      </MenuGroup>
      {activos > 0 && (
        <>
          <MenuSeparator />
          <MenuAction onSelect={() => onChange(sinFiltro)}>Quitar filtros</MenuAction>
        </>
      )}
    </Menu>
  );
}
