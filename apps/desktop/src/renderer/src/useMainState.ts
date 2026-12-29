import { type Dispatch, type SetStateAction, useEffect, useState } from "react";

/** Un estado del proceso principal, al día. `initial` es lo que se muestra hasta conocerlo. */
export function useMainState<State, Initial>(
  subscribe: (listener: Dispatch<SetStateAction<State | Initial>>) => () => void,
  request: () => Promise<State>,
  initial: Initial,
) {
  const [state, setState] = useState<State | Initial>(initial);

  useEffect(() => {
    // Primero se escucha y después se pregunta, para no perder ningún cambio. Un aviso puede adelantar a la
    // respuesta, que entonces es más vieja que él y ya no sirve.
    let isAnswerNeeded = true;
    const unsubscribe = subscribe((change) => {
      // Una función solo retoca lo que se sabe, como el avance de una Descarga: lo demás aún hay que saberlo.
      if (typeof change !== "function") isAnswerNeeded = false;
      setState(change);
    });
    request().then((answer) => {
      if (isAnswerNeeded) setState(answer);
    });
    return unsubscribe;
  }, [subscribe, request]);

  return state;
}
