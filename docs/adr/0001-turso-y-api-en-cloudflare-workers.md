# Datos en Turso detrás de una API en Cloudflare Workers

Los Usuarios usan la app en varias computadoras que casi nunca están encendidas, así que los datos compartidos (Usuarios, Dispositivos, Animes seguidos, registro de Descargas) viven en Turso, en la nube y con plan gratuito. La app de escritorio nunca habla directo con Turso: pasa por una API pequeña en Cloudflare Workers, que guarda el token de la base de datos y hace el login. Si el token viajara dentro del instalador, cualquiera que lo abriera tendría acceso total a la base de datos.

## Considered Options

- **Una PC como servidor, con acceso por Tailscale**: descartada porque esa PC tendría que estar siempre encendida.
- **Cada PC con sus propios datos, sin sincronizar**: descartada porque el Usuario quiere ver en una PC lo que se descargó en otra.
