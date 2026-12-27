import type { ReactNode, Ref } from "react";
import { PageTitle } from "./PageTitle.tsx";
import { Button } from "./ui/Button.tsx";
import styles from "./ViewHead.module.css";

interface TitleRowProps {
  title: string;
  /** Para darle el foco. */
  titleRef?: Ref<HTMLHeadingElement> | undefined;
  /** Sus botones. */
  children?: ReactNode;
}

/** El título de la columna principal, con sus botones en la misma línea. */
export const TitleRow = ({ title, titleRef, children }: TitleRowProps) => (
  <div className={styles.head}>
    <PageTitle ref={titleRef}>{title}</PageTitle>
    <div>{children}</div>
  </div>
);

interface ViewHeadProps extends TitleRowProps {
  onClose: () => void;
}

/** La cabecera de lo que ocupa el lugar de "Estoy viendo", y cómo volver. */
export const ViewHead = ({ children, onClose, ...title }: ViewHeadProps) => (
  <TitleRow {...title}>
    {children}
    <Button variant="secondary" onClick={onClose}>
      Volver a Estoy viendo
    </Button>
  </TitleRow>
);
