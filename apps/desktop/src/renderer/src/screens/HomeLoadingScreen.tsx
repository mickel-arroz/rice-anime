import { Card } from "../components/Card.tsx";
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
          <Card aria-label="Tu cuenta">
            <div className={styles.account}>
              <Skeleton width={48} height={48} borderRadius="50%" />
              <div className={styles.accountSkeleton}>
                <Skeleton width="60%" height={15} />
                <Skeleton width="85%" height={13} />
              </div>
            </div>
            <Skeleton height={44} borderRadius={8} />
          </Card>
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
