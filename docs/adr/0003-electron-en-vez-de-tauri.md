# Electron en vez de Tauri

Elegimos Electron aunque pesa unos 150 MB y Tauri unos 10 MB. Las partes difíciles del proyecto (scraping, obtener el Enlace directo desde un Servidor de video, descargas HLS) dependen del ecosistema de Node: Cheerio, yt-dlp, ventanas ocultas que interceptan la red. Con Tauri el backend sería Rust o un proceso Node aparte. La app es multiplataforma, aunque prioriza Windows.
