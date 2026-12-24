// PROTOTIPO DESECHABLE (rama prototype/f2-pantallas): variante B, "Mesa única", con todos los avisos
// de F2 (#8). Las tres variantes originales están en el commit d9778bf. Ver README.md.
import "./stub.ts";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/geist-mono";
import "../styles/tokens.css";
import "../styles/global.css";
import { Desk } from "./Desk.tsx";
import { useProto } from "./proto.ts";
import { Switcher } from "./Switcher.tsx";
import { MinimizedDesktop, VerificationWindow } from "./shared.tsx";

function Prototype() {
  const p = useProto();
  return (
    <>
      {p.minimized ? <MinimizedDesktop p={p} /> : <Desk p={p} />}
      <VerificationWindow p={p} />
      <Switcher p={p} />
    </>
  );
}

const root = document.getElementById("root");
if (!root) throw new Error("Falta #root");
createRoot(root).render(
  <StrictMode>
    <Prototype />
  </StrictMode>,
);
