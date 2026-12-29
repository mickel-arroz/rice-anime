import type { Orden } from "../../../shared/seguimientos.ts";
import { estadoNames, tipoNames } from "../etiquetas.ts";
import { countOfFiltros, type Filtros, sinFiltros } from "../filtros.ts";
import { ordenNames } from "../orden.ts";
import { Filtrar, GrupoDeFiltros } from "./Filtrar.tsx";
import { Ordenar } from "./Ordenar.tsx";
import { MenuSeparator } from "./ui/MenuItems.tsx";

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
      <Ordenar names={ordenNames} orden={orden} onChange={onOrdenChange} />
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
