import type { QuitadasOffer } from "../fichas.ts";
import styles from "./QuitadasNotice.module.css";
import { Notice } from "./ui/Notice.tsx";
import { SteadyButton } from "./ui/SteadyButton.tsx";

interface QuitadasNoticeProps {
  offer: QuitadasOffer;
  /** Sin conexión, o mientras se pide algo, no se puede pedir. Dejarlos así no necesita a la API. */
  cannotAsk: boolean;
  onKeep: () => void;
  onRedownload: (numbers: number[]) => void;
}

/** Lo que bajó de una Ficha que ya no es del Anime: se ofrece volver a descargarlo, o dejarlo así. */
export function QuitadasNotice({ offer, cannotAsk, onKeep, onRedownload }: QuitadasNoticeProps) {
  const { title, text, keep, redownload } = offer;
  const action = (
    <div className={styles.actions}>
      <SteadyButton variant="quiet" onClick={onKeep}>
        {keep}
      </SteadyButton>
      {redownload && (
        <SteadyButton
          variant="outline"
          disabled={cannotAsk}
          onClick={() => onRedownload(redownload.numbers)}
        >
          {redownload.text}
        </SteadyButton>
      )}
    </div>
  );
  return (
    <Notice title={title} action={action}>
      {text}
    </Notice>
  );
}
