import {
  type AjusteDePetalos,
  type MedidaDePetalos,
  petalosOriginales,
  rangosDePetalos,
} from "../../../shared/petalos.ts";
import { setAjusteDePetalos, useAjusteDePetalos } from "../petalos/ajuste.ts";
import ajustes from "./AjustesPanel.module.css";
import { MuestraDePetalos, useMotionReduced } from "./Petalos.tsx";
import { Button } from "./ui/Button.tsx";
import { Card } from "./ui/Card.tsx";
import { type ColorOption, ColorPicker } from "./ui/ColorPicker.tsx";
import { Skeleton } from "./ui/Skeleton.tsx";
import { Slider } from "./ui/Slider.tsx";
import { Switch } from "./ui/Switch.tsx";

const medidas: { name: MedidaDePetalos; label: string }[] = [
  { name: "size", label: "Tamaño" },
  { name: "count", label: "Cantidad" },
  { name: "speed", label: "Velocidad" },
  { name: "transparency", label: "Transparencia" },
];

/** Se distinguen sobre el fondo de los dos temas. */
const colores: ColorOption<string | null>[] = [
  {
    ...{ label: "Cerezo, el original", value: null },
    sample: "linear-gradient(var(--petalo-punta), var(--petalo-base))",
  },
  { label: "Lila", value: "#a88be0", sample: "#a88be0" },
  { label: "Azul", value: "#6f9be8", sample: "#6f9be8" },
  { label: "Verde", value: "#5bb98c", sample: "#5bb98c" },
  { label: "Ámbar", value: "#dda04a", sample: "#dda04a" },
];

const isOriginal = (ajuste: AjusteDePetalos) =>
  Object.entries(petalosOriginales).every(
    ([name, value]) => ajuste[name as keyof AjusteDePetalos] === value,
  );

/** Los pétalos del fondo: quitarlos, cambiar cómo son, verlos y volver a los originales. */
export function PetalosCard() {
  const ajuste = useAjusteDePetalos();
  const isMotionReduced = useMotionReduced();
  if (!ajuste) return <Skeleton height={120} borderRadius={12} />;
  const change = (changes: Partial<AjusteDePetalos>) =>
    setAjusteDePetalos({ ...ajuste, ...changes });

  return (
    <Card aria-labelledby="petalos">
      <div className={ajustes.row}>
        <h3 id="petalos">Pétalos del fondo</h3>
        <Switch
          labelledBy="petalos"
          isOn={ajuste.isEnabled}
          isSaving={false}
          onToggle={() => change({ isEnabled: !ajuste.isEnabled })}
        />
      </div>
      <p className={ajustes.text}>
        {isMotionReduced
          ? "Tu sistema pide menos movimiento, así que ahora no caen detrás de la app."
          : "Caen detrás de toda la app. Lo que cambies se ve al momento, y solo vale para esta PC."}
      </p>
      {ajuste.isEnabled && (
        <>
          <MuestraDePetalos ajuste={ajuste} />
          {medidas.map(({ name, label }) => (
            <Slider
              key={name}
              {...{ label, ...rangosDePetalos[name] }}
              value={ajuste[name]}
              onChange={(value) => change({ [name]: value })}
            />
          ))}
          <ColorPicker
            label="Color"
            options={colores}
            value={ajuste.color}
            fallback="#e3a5b9"
            onChange={(color) => change({ color })}
          />
          <div>
            <Button
              variant="secondary"
              disabled={isOriginal(ajuste)}
              onClick={() => setAjusteDePetalos(petalosOriginales)}
            >
              Restablecer los originales
            </Button>
          </div>
        </>
      )}
    </Card>
  );
}
