import type { RequestListener } from "node:http";

/**
 * API falsa con una sesión, en la que esta PC descarga y no le toca nada. Cuenta las Sincronizaciones. Se puede
 * decir cómo se llaman el Usuario, su correo y su PC.
 */
export function fakeApi({ name = "Ana Pérez", email = "ana@example.com", pc = "PC-DE-ANA" } = {}) {
  const api = { syncs: 0 };
  const listener: RequestListener = (request, response) => {
    const now = new Date().toISOString();
    const answers: Record<string, unknown> = {
      "/dispositivo": {
        id: "0b7e6a52-3c1d-4f0a-9a55-5d1c3f1f2a10",
        name: pc,
        os: process.platform === "linux" ? "Linux" : "Windows 11",
        linkedAt: now,
        lastSeenAt: now,
        downloadsSince: now,
      },
      "/descargas": [],
    };
    if (request.url === "/descargas") api.syncs++;
    const usuario = { id: "u1", name, email, photoUrl: null };
    response.setHeader("content-type", "application/json");
    response.end(JSON.stringify(answers[request.url ?? ""] ?? usuario));
  };
  return { api, listener };
}
