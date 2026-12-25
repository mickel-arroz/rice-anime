import { sitioOf } from "@rice-anime/shared";
import type { Origen } from "../../shared/descargas.ts";

/** De dónde baja o bajó un video: "de AnimeAV1 con MP4Upload". De los de otra versión solo se sabe el Sitio. */
export const origenText = ({ sitio, videoServer }: Origen) =>
  `de ${sitioOf(sitio).name}${videoServer ? ` con ${videoServer}` : ""}`;
