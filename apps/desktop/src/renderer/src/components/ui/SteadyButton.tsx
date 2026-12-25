import { type ComponentPropsWithoutRef, useRef } from "react";
import { useFocusOnRemoval } from "../../focus.ts";
import { Button } from "./Button.tsx";

/** Un botón que puede desaparecer al pulsarlo: si tenía el foco, pasa a lo que lo rodea. */
export function SteadyButton(props: ComponentPropsWithoutRef<typeof Button>) {
  const button = useRef<HTMLButtonElement>(null);
  useFocusOnRemoval(button);
  return <Button {...props} ref={button} />;
}
