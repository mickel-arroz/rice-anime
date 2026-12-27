import { tipoNames } from "../etiquetas.ts";
import {
  countOfFiltrosDeBusqueda,
  type FiltrosDeBusqueda,
  type Sigo,
  sinFiltrosDeBusqueda,
} from "../filtros-de-busqueda.ts";
import { Filtrar, GrupoDeFiltros } from "./Filtrar.tsx";
import { MenuGroup, MenuRadio, MenuSeparator } from "./ui/MenuItems.tsx";

const sigoNames: Record<Sigo, string> = {
  all: "Todos",
  following: "Estoy viendo",
  "not-following": "Sin seguir",
};
const sigos: Sigo[] = ["all", "following", "not-following"];

interface FiltrarBusquedaProps {
  filtros: FiltrosDeBusqueda;
  onChange: (filtros: FiltrosDeBusqueda) => void;
}

/** El botón que filtra los resultados de una búsqueda. */
export const FiltrarBusqueda = ({ filtros, onChange }: FiltrarBusquedaProps) => (
  <Filtrar count={countOfFiltrosDeBusqueda(filtros)} onClear={() => onChange(sinFiltrosDeBusqueda)}>
    <MenuGroup>
      {sigos.map((sigo) => (
        <MenuRadio
          key={sigo}
          isChecked={filtros.sigo === sigo}
          onSelect={() => onChange({ ...filtros, sigo })}
        >
          {sigoNames[sigo]}
        </MenuRadio>
      ))}
    </MenuGroup>
    <MenuSeparator />
    <GrupoDeFiltros
      title="Tipo"
      names={tipoNames}
      marcados={filtros.tipos}
      onChange={(tipos) => onChange({ ...filtros, tipos })}
    />
  </Filtrar>
);
