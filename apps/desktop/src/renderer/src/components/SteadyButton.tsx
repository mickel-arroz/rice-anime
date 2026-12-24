import { type ComponentProps, useRef } from "react";
import { useFocusOnRemoval } from "../focus.ts";
import { Button } from "./Button.tsx";

/**
 * Un botón que no pierde el foco, para lo que tarda o lo hace desaparecer. Desactivado lo conserva,
 * porque sigue en su sitio; si se quita, el foco pasa a lo que lo rodea.
 */
export function SteadyButton({ disabled, onClick, ...props }: ComponentProps<typeof Button>) {
  const button = useRef<HTMLButtonElement>(null);
  useFocusOnRemoval(button);
  return (
    <Button
      {...props}
      ref={button}
      aria-disabled={disabled}
      onClick={disabled ? undefined : onClick}
    />
  );
}
