import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";

interface Schema<T> {
  safeParse(body: unknown): { success: true; data: T } | { success: false };
}

/** El cuerpo JSON de una petición, validado. Responde 400 si falta o no es válido. */
export async function readBody<T>(c: Context, schema: Schema<T>): Promise<T> {
  const body = schema.safeParse(await c.req.json().catch(() => undefined));
  if (!body.success) throw new HTTPException(400);
  return body.data;
}
