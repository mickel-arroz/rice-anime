// PROTOTIPO DESECHABLE (rama prototype/f2-pantallas). Tres variantes de las pantallas de F2 (#8) en
// /prototype-f2.html, con ?variant=A|B|C. Ver README.md.
import "./stub.ts";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/geist-mono";
import "../styles/tokens.css";
import "../styles/global.css";
import { useProto } from "./proto.ts";
import { Switcher } from "./Switcher.tsx";
import { VerificationWindow } from "./shared.tsx";
import { VariantA } from "./VariantA.tsx";
import { VariantB } from "./VariantB.tsx";
import { VariantC } from "./VariantC.tsx";

function Prototype() {
  const p = useProto();
  return (
    <>
      {p.variant === "A" && <VariantA p={p} />}
      {p.variant === "B" && <VariantB p={p} />}
      {p.variant === "C" && <VariantC p={p} />}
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
