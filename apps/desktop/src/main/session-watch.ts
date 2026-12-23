const minute = 60_000;

/**
 * Cada cuánto se comprueba la sesión. El plan gratuito de Workers da 100.000 peticiones al día para
 * todos los Dispositivos: a este ritmo, uno que nunca se apaga gasta unas 100.
 */
const connectedMs = 15 * minute;
/** Sin conexión se prueba más seguido, para recuperarse pronto. */
const disconnectedMs = minute;
/** Volver a la ventana muchas veces seguidas no repite la comprobación. */
const focusGapMs = minute;

/**
 * Comprueba la sesión mientras la app está abierta. `refresh` devuelve si hubo conexión. Devuelve
 * la función a la que hay que avisar cuando el Usuario enfoca la ventana.
 */
export function watchSession(refresh: () => Promise<boolean>) {
  let checkedAt = Date.now();
  let timer = setTimeout(check, connectedMs);

  async function check() {
    clearTimeout(timer);
    checkedAt = Date.now();
    const connected = await refresh().catch(() => false);
    clearTimeout(timer);
    timer = setTimeout(check, connected ? connectedMs : disconnectedMs);
  }

  return () => {
    if (Date.now() - checkedAt >= focusGapMs) check();
  };
}
