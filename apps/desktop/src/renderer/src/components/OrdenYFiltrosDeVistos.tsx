import type { OrdenDeVistos } from "../../../shared/vistos.ts";
import { tipoNames } from "../etiquetas.ts";
import {
  countOfFiltrosDeVistos,
  type FiltrosDeVistos,
  sinFiltrosDeVistos,
  tramoNames,
} from "../filtros-de-vistos.ts";
import { ordenDeVistosNames } from "../orden-de-vistos.ts";
import { Filtrar, GrupoDeFiltros } from "./Filtrar.tsx";
import { Ordenar } from "./Ordenar.tsx";
import { MenuSeparator } from "./ui/MenuItems.tsx";

interface OrdenYFiltrosDeVistosProps {
  orden: OrdenDeVistos;
  onOrdenChange: (orden: OrdenDeVistos) => void;
  filtros: FiltrosDeVistos;
  onFiltrosChange: (filtros: FiltrosDeVistos) => void;
}

/** Los dos botones del título de "Vistos". */
export function OrdenYFiltrosDeVistos(props: OrdenYFiltrosDeVistosProps) {
  const { orden, onOrdenChange, filtros, onFiltrosChange } = props;
  return (
    <>
      <Ordenar names={ordenDeVistosNames} orden={orden} onChange={onOrdenChange} />
      <Filtrar
        count={countOfFiltrosDeVistos(filtros)}
        onClear={() => onFiltrosChange(sinFiltrosDeVistos)}
      >
        <GrupoDeFiltros
          title="Calificación"
          names={tramoNames}
          marcados={filtros.calificaciones}
          onChange={(calificaciones) => onFiltrosChange({ ...filtros, calificaciones })}
        />
        <MenuSeparator />
        <GrupoDeFiltros
          title="Tipo"
          names={tipoNames}
          marcados={filtros.tipos}
          onChange={(tipos) => onFiltrosChange({ ...filtros, tipos })}
        />
      </Filtrar>
    </>
  );
}
