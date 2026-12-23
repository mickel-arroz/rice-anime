# La Revisión corre en la app de escritorio, no en la nube

jkanime está detrás de una Verificación anti-bots de Cloudflare: una prueba del 2026-12-19 devolvió 403 con el reto de Turnstile. Un cron en la nube sale desde IPs de datacenter, que Cloudflare bloquea, y nadie podría resolver el reto. Por eso la Revisión la hace cualquier Dispositivo que tenga la app abierta, cada 4 horas. El Usuario resuelve la Verificación anti-bots a mano cuando la app se lo pide, y el resultado se comparte por la API.

## Consequences

Si ningún Dispositivo está encendido, nadie revisa. El primero que se encienda se pone al día con los Episodios atrasados.
