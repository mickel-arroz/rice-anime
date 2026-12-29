import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/geist-mono";
// La variable se ve igual, pero sus letras tardan más del doble en prepararse, con la ventana parada.
import "@fontsource/geist-pixel";
import "./styles/tokens.css";
import "./styles/global.css";
import { App } from "./App.tsx";

const root = document.getElementById("root");
if (!root) throw new Error("Falta #root en index.html");

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
