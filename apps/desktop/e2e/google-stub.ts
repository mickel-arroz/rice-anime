import { createFakeGoogle } from "../../api/src/testing-login.ts";

/**
 * Se carga en la API local con `node --import`: responde por la ruta de tokens de Google e impide
 * cualquier otra petición hacia afuera.
 */
globalThis.fetch = createFakeGoogle(process.env.GOOGLE_CLIENT_ID ?? "");
