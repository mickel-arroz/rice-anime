import { join } from "node:path";
import { powershell } from "../powershell.ts";

export interface Certificado {
  /** En base64, como el secreto `WIN_CSC_LINK`. */
  pfx: string;
  clave: string;
  huella: string;
}

/** Uno de usar y tirar, hecho igual que el del dueño del repo. */
export async function certificadoDePrueba(): Promise<Certificado> {
  const { pfx, clave, huella } = JSON.parse(
    await powershell(". $env:SCRIPT; New-CertificadoDeFirma | ConvertTo-Json", {
      SCRIPT: join(import.meta.dirname, "certificado.ps1"),
    }),
  );
  return { pfx, clave, huella };
}

export interface Firma {
  huella: string;
  nombre: string;
  /** El archivo no cambió desde que se firmó. Que el certificado sea de confianza es otra cosa. */
  intacta: boolean;
}

/** La firma que Windows ve en un archivo, o `null` si no lleva. */
export async function leerFirma(file: string): Promise<Firma | null> {
  const signature = await powershell(
    `$firma = Get-AuthenticodeSignature -LiteralPath $env:ARCHIVO
    if ($firma.Status -eq 'NotSigned') { exit }
    @{
      huella = $firma.SignerCertificate.Thumbprint
      nombre = $firma.SignerCertificate.Subject
      intacta = "$($firma.Status)" -in 'Valid', 'UnknownError', 'NotTrusted'
    } | ConvertTo-Json`,
    { ARCHIVO: file },
  );
  return signature ? JSON.parse(signature) : null;
}
