import type { ReactNode, Ref } from "react";
import { PageTitle } from "./PageTitle.tsx";
import { Button } from "./ui/Button.tsx";
import styles from "./ViewHead.module.css";

interface ViewHeadProps {
  title: string;
  /** Para darle el foco. */
  titleRef?: Ref<HTMLHeadingElement>;
  /** Sus otros botones. */
  children?: ReactNode;
  onClose: () => void;
}

/** La cabecera de lo que ocupa el lugar de "Estoy viendo", y cómo volver. */
export function ViewHead({ title, titleRef, children, onClose }: ViewHeadProps) {
  return (
    <div className={styles.head}>
      <PageTitle ref={titleRef}>{title}</PageTitle>
      <div>
        {children}
        <Button variant="secondary" onClick={onClose}>
          Volver a Estoy viendo
        </Button>
      </div>
    </div>
  );
}
