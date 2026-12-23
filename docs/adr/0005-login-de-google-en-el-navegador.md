# El login con Google se hace en el navegador del sistema

Google no permite iniciar sesión con OAuth dentro de una ventana embebida como la de Electron. Por eso la app abre el navegador del sistema y recibe el resultado por un enlace propio (rice-anime://) o por un puerto local, usando PKCE. El login lo hace Better Auth en la API de Workers, con un cliente OAuth gratuito de Google Cloud que solo pide nombre, correo y foto.
