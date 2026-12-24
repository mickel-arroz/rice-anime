import { type Dispatch, type SetStateAction, useEffect, useState } from "react";

/** Un estado del proceso principal, al día. `initial` es lo que se muestra hasta conocerlo. */
export function useMainState<State, Initial>(
  subscribe: (listener: Dispatch<SetStateAction<State | Initial>>) => () => void,
  request: () => Promise<State>,
  initial: Initial,
) {
  const [state, setState] = useState<State | Initial>(initial);

  useEffect(() => {
    // Primero se escucha y después se pregunta, para no perder ningún cambio.
    const unsubscribe = subscribe(setState);
    request().then(setState);
    return unsubscribe;
  }, [subscribe, request]);

  return state;
}
