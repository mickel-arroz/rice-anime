import { Petalos } from "./components/Petalos.tsx";
import { HomeLoadingScreen } from "./screens/HomeLoadingScreen.tsx";
import { HomeScreen } from "./screens/HomeScreen.tsx";
import { LoginScreen } from "./screens/LoginScreen.tsx";
import { SigningInScreen } from "./screens/SigningInScreen.tsx";
import { UnreachableScreen } from "./screens/UnreachableScreen.tsx";
import { useMainState } from "./useMainState.ts";

export function App() {
  const session = useMainState(window.riceAnime.onSessionChange, window.riceAnime.getSession, null);

  // Leer el token guardado tarda un instante; todavía no se sabe qué pantalla toca.
  if (!session) return null;

  switch (session.status) {
    case "loading":
      return <HomeLoadingScreen />;
    case "signed-in":
      return (
        <>
          <Petalos />
          <HomeScreen
            // Nada de lo que deja un Usuario a la vista es para otro.
            key={session.usuario.id}
            usuario={session.usuario}
            dispositivo={session.dispositivo}
            offline={session.offline}
          />
        </>
      );
    case "signing-in":
      return <SigningInScreen />;
    case "unreachable":
      return <UnreachableScreen />;
    case "signed-out":
      return (
        <LoginScreen
          revocationFailed={session.revocationFailed}
          loginError={session.loginError}
          unlinked={session.unlinked}
        />
      );
  }
}
