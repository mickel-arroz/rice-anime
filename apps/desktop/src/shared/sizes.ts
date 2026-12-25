import { mib } from "@rice-anime/shared";

const units = ["MB", "GB", "TB"];
const small = new Intl.NumberFormat("es", { maximumFractionDigits: 1 });
const large = new Intl.NumberFormat("es", { maximumFractionDigits: 0 });

/** Un tamaño como lo muestra el explorador de archivos: "84 GB", "4,2 GB" o "310 MB". */
export function sizeText(bytes: number) {
  let value = bytes / mib;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${(value < 10 ? small : large).format(value)} ${units[unit]}`;
}
