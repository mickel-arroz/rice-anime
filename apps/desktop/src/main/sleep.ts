/** Espera ese tiempo, o hasta que se detenga. No falla. */
export function sleep(ms: number, signal?: AbortSignal) {
  const { promise, resolve } = Promise.withResolvers<void>();
  const done = () => {
    clearTimeout(timer);
    signal?.removeEventListener("abort", done);
    resolve();
  };
  const timer = setTimeout(done, ms);
  signal?.addEventListener("abort", done, { once: true });
  if (signal?.aborted) done();
  return promise;
}
