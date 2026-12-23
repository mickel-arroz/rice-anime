import { useEffect, useState } from "react";
import type { SessionState } from "../../shared/ipc.ts";
import { HomeLoadingScreen } from "./screens/HomeLoadingScreen.tsx";
import { HomeScreen } from "./screens/HomeScreen.tsx";
import { LoginScreen } from "./screens/LoginScreen.tsx";
import { SigningInScreen } from "./screens/SigningInScreen.tsx";
import { UnreachableScreen } from "./screens/UnreachableScreen.tsx";

export function App() {
  const [session, setSession] = useState<SessionState>();

  useEffect(() => {
    // Primero se escucha y después se pregunta, para no perder ningún cambio.
    const unsubscribe = window.riceAnime.onSessionChange(setSession);
    window.riceAnime.getSession().then(setSession);
    return unsubscribe;
  }, []);

  // Leer el token guardado tarda un instante; todavía no se sabe qué pantalla toca.
  if (!session) return null;

  switch (session.status) {
    case "loading":
      return <HomeLoadingScreen />;
    case "signed-in":
      return (
        <HomeScreen
          usuario={session.usuario}
          dispositivo={session.dispositivo}
          offline={session.offline ?? false}
        />
      );
    case "signing-in":
      return <SigningInScreen />;
    case "unreachable":
      return <UnreachableScreen />;
    case "signed-out":
      return (
        <LoginScreen
          revocationFailed={session.revocationFailed ?? false}
          loginError={session.loginError}
        />
      );
  }
}
