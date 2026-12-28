import { type Orden, ordenes } from "../../../shared/seguimientos.ts";
import { estadoNames, tipoNames } from "../etiquetas.ts";
import { countOfFiltros, type Filtros, sinFiltros } from "../filtros.ts";
import { ordenNames } from "../orden.ts";
import { Filtrar, GrupoDeFiltros } from "./Filtrar.tsx";
import { Icon } from "./ui/Icon.tsx";
import { Menu } from "./ui/Menu.tsx";
import { MenuRadio, MenuSeparator } from "./ui/MenuItems.tsx";

interface OrdenYFiltrosProps {
  orden: Orden;
  onOrdenChange: (orden: Orden) => void;
  filtros: Filtros;
  onFiltrosChange: (filtros: Filtros) => void;
}

/** Los dos botones del título de "Estoy viendo". */
export function OrdenYFiltros(props: OrdenYFiltrosProps) {
  const { orden, onOrdenChange, filtros, onFiltrosChange } = props;
  return (
    <>
      <Menu
        label="Ordenar"
        value={ordenNames[orden]}
        face={{ kind: "icon", icon: <Icon name="sort" /> }}
      >
        {ordenes.map((one) => (
          <MenuRadio key={one} isChecked={one === orden} onSelect={() => onOrdenChange(one)}>
            {ordenNames[one]}
          </MenuRadio>
        ))}
      </Menu>
      <Filtrar count={countOfFiltros(filtros)} onClear={() => onFiltrosChange(sinFiltros)}>
        <GrupoDeFiltros
          title="Tipo"
          names={tipoNames}
          marcados={filtros.tipos}
          onChange={(tipos) => onFiltrosChange({ ...filtros, tipos })}
        />
        <MenuSeparator />
        <GrupoDeFiltros
          title="Estado"
          names={estadoNames}
          marcados={filtros.estados}
          onChange={(estados) => onFiltrosChange({ ...filtros, estados })}
        />
      </Filtrar>
    </>
  );
}
