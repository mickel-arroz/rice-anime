import * as fs from "node:fs/promises";

/**
 * Cuántas operaciones de archivos hay a la vez. Node las hace en cuatro hilos, los mismos en los que busca los
 * nombres de internet, hasta dos a la vez: así esos dos siempre están libres, aunque el disco no responda.
 */
const maxOperations = 2;

/** Lo que se hace con un archivo abierto. */
export type OpenFile = Pick<
  fs.FileHandle,
  "fd" | "close" | "read" | "stat" | "sync" | "truncate" | "write"
>;

/** Las operaciones de `node:fs/promises` que se usan en el disco del Usuario, unas pocas a la vez. */
export function createArchivos() {
  let running = 0;
  const waiting: (() => void)[] = [];

  /** Espera su turno, por orden, y hace una sola operación: si hiciera otra dentro, podría esperarse a sí misma. */
  async function inTurn<T>(operation: () => Promise<T>): Promise<T> {
    if (running < maxOperations) running++;
    // Quien termina deja su sitio al siguiente.
    else await new Promise<void>((resolve) => waiting.push(resolve));
    try {
      return await operation();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else running--;
    }
  }

  /** La misma operación, cuando le toque. */
  const limited = <Operation extends (...args: never[]) => Promise<unknown>>(
    operation: Operation,
  ) => ((...args) => inTurn(() => operation(...args))) as Operation;

  return {
    access: limited(fs.access),
    lstat: limited(fs.lstat),
    mkdir: limited(fs.mkdir),
    readdir: limited(fs.readdir),
    realpath: limited(fs.realpath),
    rename: limited(fs.rename),
    stat: limited(fs.stat),
    statfs: limited(fs.statfs),
    async open(path: string, flags: string | number): Promise<OpenFile> {
      const handle = await inTurn(() => fs.open(path, flags));
      return {
        fd: handle.fd,
        close: limited(handle.close.bind(handle)),
        read: limited(handle.read.bind(handle)),
        stat: limited(handle.stat.bind(handle)),
        sync: limited(handle.sync.bind(handle)),
        truncate: limited(handle.truncate.bind(handle)),
        write: limited(handle.write.bind(handle)),
      };
    },
  };
}
