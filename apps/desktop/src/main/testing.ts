import type { SessionState } from "../shared/ipc.ts";
import type { SignedInSession } from "./session.ts";

const linkedAt = "2026-12-23T10:00:00.000Z";

/** Una sesión iniciada, para los tests. */
export const signedIn = ({
  id = "ana",
  offline = false,
  downloadsSince = null as string | null,
} = {}): SignedInSession => ({
  status: "signed-in",
  usuario: { id, name: id, email: `${id}@example.com`, photoUrl: null },
  dispositivo: {
    id: "d",
    name: "PC",
    os: "Linux",
    linkedAt,
    lastSeenAt: linkedAt,
    downloadsSince,
  },
  offline,
});

export const signedOut: SessionState = {
  status: "signed-out",
  revocationFailed: false,
  loginError: null,
  unlinked: false,
};
