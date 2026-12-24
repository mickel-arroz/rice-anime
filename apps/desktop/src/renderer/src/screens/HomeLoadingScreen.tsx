import { DeskLayout } from "../components/DeskLayout.tsx";
import { PageTitle } from "../components/PageTitle.tsx";
import { Skeleton } from "../components/Skeleton.tsx";
import { UltimosAgregadosLoading } from "../components/UltimosAgregados.tsx";
import { WatchingListLoading } from "../components/WatchingList.tsx";

/** La "Mesa única" mientras la API responde de quién es la sesión. */
export function HomeLoadingScreen() {
  return (
    <DeskLayout
      busy
      search={<Skeleton height={44} borderRadius={8} />}
      connection={<Skeleton width={90} height={14} />}
      account={<Skeleton width={44} height={44} borderRadius="50%" />}
      aside={<UltimosAgregadosLoading />}
    >
      <p role="status" className="visually-hidden">
        Cargando tu cuenta
      </p>
      <PageTitle>Estoy viendo</PageTitle>
      <WatchingListLoading />
    </DeskLayout>
  );
}
