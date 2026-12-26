import { z } from "zod";

/** `GET`: el Usuario de la sesión. */
export const currentUsuarioPath = "/me";
/** `DELETE`: cierra la sesión con la que se hace la petición. */
export const currentSessionPath = "/session";

export const usuario = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  photoUrl: z.string().nullable(),
});
export type Usuario = z.infer<typeof usuario>;
