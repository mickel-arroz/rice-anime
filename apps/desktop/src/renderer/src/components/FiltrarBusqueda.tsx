import { tipoNames } from "../etiquetas.ts";
import { countActivos, type FiltroBusqueda, type Sigo, sinFiltro } from "../filtro-busqueda.ts";
import { Filtrar, GrupoDeFiltros } from "./Filtrar.tsx";
import { MenuGroup, MenuRadio, MenuSeparator } from "./ui/MenuItems.tsx";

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

/** El botón que filtra los resultados de una búsqueda. */
export const FiltrarBusqueda = ({ filtro, onChange }: FiltrarBusquedaProps) => (
  <Filtrar count={countActivos(filtro)} onClear={() => onChange(sinFiltro)}>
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
    <GrupoDeFiltros
      title="Tipo"
      names={tipoNames}
      marcados={filtro.tipos}
      onChange={(tipos) => onChange({ ...filtro, tipos })}
    />
  </Filtrar>
);
