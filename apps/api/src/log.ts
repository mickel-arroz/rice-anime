import { DrizzleQueryError } from "drizzle-orm";

export type LogError = (...details: unknown[]) => void;

/**
 * Registra errores sin los parámetros de las consultas que fallaron: uno de ellos puede ser el
 * token de una sesión. De esos errores queda solo la causa que dio la base.
 */
export function withoutQueryParams(logError: LogError): LogError {
  return (...details) => logError(...details.map(databaseCause));
}

function databaseCause(detail: unknown) {
  for (let error = detail; error instanceof Error; error = error.cause) {
    if (error instanceof DrizzleQueryError) return error.cause;
  }
  return detail;
}
