<#
Para el dueño del repo: crea el certificado que firma la app en Windows y lo guarda, con su
contraseña, como secretos de GitHub Actions. No queda ninguna copia en esta PC ni se muestra nada
secreto. Explicado en docs/guias/firma-windows.md.
#>
param([string]$Repo = 'mickel-arroz/rice-anime')

$ErrorActionPreference = 'Stop'
# Sin esto, PowerShell podría anteponer una marca invisible a lo que recibe gh.
$OutputEncoding = New-Object Text.ASCIIEncoding
. (Join-Path $PSScriptRoot 'certificado.ps1')

if (-not (Get-Command gh -ErrorAction SilentlyContinue)) {
    throw 'Falta GitHub CLI: instálalo desde https://cli.github.com y entra con «gh auth login».'
}
$names = gh secret list --repo $Repo --json name --jq '.[].name'
if ($LASTEXITCODE -ne 0) {
    throw "GitHub CLI no puede ver los secretos de $Repo. Entra con «gh auth login» en la cuenta dueña del repo."
}
if ($names -contains 'WIN_CSC_LINK') {
    Write-Host "$Repo ya tiene un certificado. Las próximas versiones se firmarían con otro."
    if ((Read-Host '¿Reemplazarlo? (s/N)') -notin 's', 'si', 'sí') { return }
}

$certificate = New-CertificadoDeFirma
# Por la entrada estándar: en la línea de comandos quedarían a la vista de otros programas.
foreach ($secret in @(
        @{ name = 'WIN_CSC_KEY_PASSWORD'; value = $certificate.clave },
        @{ name = 'WIN_CSC_LINK'; value = $certificate.pfx }
    )) {
    $secret.value | gh secret set $secret.name --repo $Repo
    if ($LASTEXITCODE -ne 0) {
        throw "No se pudo guardar $($secret.name). Los dos secretos van juntos: vuelve a correr este script."
    }
}

Write-Host ''
Write-Host "Listo. $Repo firmará con este certificado hasta el $($certificate.hasta.ToString('yyyy-MM-dd'))."
Write-Host "Huella, que no es secreta: $($certificate.huella)"
