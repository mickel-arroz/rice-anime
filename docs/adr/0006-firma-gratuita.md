# Firma gratuita, aceptando advertencias

La app se distribuye desde un repo público de GitHub. Se firma solo con métodos gratis: un certificado autofirmado en Windows, firma ad-hoc en macOS y nada en Linux. SmartScreen y Gatekeeper pueden mostrar una advertencia la primera vez. La firma real cuesta: Azure Trusted Signing anda por unos 10 USD al mes y Apple Developer cuesta 99 USD al año. Intentaremos SignPath Foundation, que firma gratis proyectos open source, pero puede rechazar el proyecto por lo que descarga.

Un certificado autofirmado no es de confianza en la computadora de nadie más. Por eso la app no comprueba la firma de las actualizaciones de Windows (`verifyUpdateCodeSignature: false`): las rechazaría todas, y como lo comprueba la copia ya instalada, una versión posterior no podría arreglarlo. Lo que las protege es HTTPS y el SHA-512 que publica cada Release.

En macOS la app no se actualiza sola, porque el sistema exige una firma de Apple para reemplazarla: avisa y abre la página de descarga. Con el `.deb` hace lo mismo, porque instalarlo pide la contraseña de administrador. Windows y la AppImage sí se actualizan solas, siempre después de pedir permiso.
