<#
Crea un certificado de firma de código autofirmado, con una contraseña al azar. Solo existe en la
memoria: no escribe ningún archivo ni toca los almacenes de certificados de Windows. Sirve en
PowerShell 5.1 y en 7.
#>
function New-CertificadoDeFirma {
    param([int]$Years = 10)
    $crypto = 'System.Security.Cryptography'
    $rsa = New-Object "$crypto.RSACng" 3072
    $request = New-Object "$crypto.X509Certificates.CertificateRequest" @(
        'CN=rice-anime', $rsa,
        [Security.Cryptography.HashAlgorithmName]::SHA256,
        [Security.Cryptography.RSASignaturePadding]::Pkcs1
    )
    # Sirve para firmar código y para nada más: no puede avalar otros certificados.
    $purposes = New-Object "$crypto.OidCollection"
    [void]$purposes.Add((New-Object "$crypto.Oid" '1.3.6.1.5.5.7.3.3'))
    foreach ($extension in @(
            (New-Object "$crypto.X509Certificates.X509BasicConstraintsExtension" $false, $false, 0, $true),
            (New-Object "$crypto.X509Certificates.X509KeyUsageExtension" 'DigitalSignature', $true),
            (New-Object "$crypto.X509Certificates.X509EnhancedKeyUsageExtension" $purposes, $true)
        )) { $request.CertificateExtensions.Add($extension) }

    $now = [DateTimeOffset]::UtcNow
    $certificate = $request.CreateSelfSigned($now.AddDays(-1), $now.AddYears($Years))

    $bytes = New-Object byte[] 32
    $random = [Security.Cryptography.RandomNumberGenerator]::Create()
    $random.GetBytes($bytes)
    $password = [BitConverter]::ToString($bytes).Replace('-', '')
    try {
        [pscustomobject]@{
            pfx    = [Convert]::ToBase64String($certificate.Export('Pfx', $password))
            clave  = $password
            huella = $certificate.Thumbprint
            hasta  = $certificate.NotAfter
        }
    }
    finally {
        $certificate.Dispose()
        $rsa.Dispose()
        $random.Dispose()
    }
}
