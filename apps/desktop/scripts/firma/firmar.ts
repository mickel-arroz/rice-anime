import { basename } from "node:path";
import type { CustomWindowsSignTaskConfiguration } from "electron-builder";
import { powershell } from "../powershell.ts";

type Tarea = Pick<CustomWindowsSignTaskConfiguration, "path" | "cscInfo">;

/**
 * Firma un ejecutable de Windows en lugar de electron-builder, que le pasa la contraseña a signtool
 * por la línea de comandos. El certificado se abre en memoria, sin importarlo a ningún almacén.
 *
 * No lleva sello de tiempo: solo alarga la firma de un certificado de confianza, y si el servidor que
 * lo da no responde no se podría publicar.
 */
export async function firmar({ path, cscInfo }: Tarea) {
  if (!cscInfo) {
    console.warn(`Sin certificado: ${basename(path)} queda sin firmar`);
    return;
  }
  if (!("file" in cscInfo)) throw new Error("Solo se firma con un certificado en un archivo");
  await powershell(
    `$certificado = New-Object Security.Cryptography.X509Certificates.X509Certificate2 $env:FIRMA_PFX, $env:FIRMA_CLAVE
    try {
      $firma = Set-AuthenticodeSignature -LiteralPath $env:FIRMA_ARCHIVO -Certificate $certificado -HashAlgorithm SHA256
      # UnknownError es lo normal: nadie confía en un certificado autofirmado.
      if ("$($firma.Status)" -notin 'Valid', 'UnknownError' -or $firma.SignerCertificate.Thumbprint -ne $certificado.Thumbprint) {
        throw "No se pudo firmar $($env:FIRMA_ARCHIVO): $($firma.StatusMessage)"
      }
    } finally { $certificado.Dispose() }`,
    { FIRMA_ARCHIVO: path, FIRMA_PFX: cscInfo.file, FIRMA_CLAVE: cscInfo.password ?? "" },
  );
}
