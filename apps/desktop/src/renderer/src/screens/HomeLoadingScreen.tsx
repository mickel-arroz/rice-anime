import { AccountCardSkeleton } from "../components/AccountCard.tsx";
import { DispositivoCardSkeleton } from "../components/DispositivoCard.tsx";
import { HomeLayout } from "../components/HomeLayout.tsx";
import { Skeleton } from "../components/Skeleton.tsx";
import styles from "./HomeScreen.module.css";

/** La pantalla de inicio mientras la API responde de quién es la sesión. */
export function HomeLoadingScreen() {
  return (
    <HomeLayout
      busy
      connection={<Skeleton width={96} height={14} />}
      aside={
        <>
          <AccountCardSkeleton />
          <DispositivoCardSkeleton />
        </>
      }
    >
      <p role="status" className="visually-hidden">
        Cargando tu cuenta
      </p>
      <Skeleton width={320} height={40} />
      <div className={styles.watching}>
        <Skeleton width={180} height={120} />
        <div className={styles.watchingText}>
          <Skeleton width="70%" height={22} />
          <Skeleton height={14} />
          <Skeleton width="85%" height={14} />
        </div>
      </div>
    </HomeLayout>
  );
}
