// PROTOTIPO DESECHABLE (rama prototype/jkanime-spike). No es código de producción.
// Pregunta: ¿puede Electron (1) mostrar la Verificación anti-bots de jkanime para que el Usuario
// la resuelva a mano, (2) reutilizar esa sesión para leer jkanime y (3) sacar el Enlace directo
// de cada Servidor de video escuchando la red de una ventana oculta?
const { app, BrowserWindow, session, ipcMain } = require('electron');
const path = require('node:path');
const parse = require('./parse');

const BASE = parse.BASE;
const PARTITION = 'persist:rice-anime-PROTOTYPE-wipe-me';
const MEDIA_URL = /\.(mp4|m3u8|mkv|webm)(\?|$)/i;
const MEDIA_TYPE = /^video\/|mpegurl/i;

let panel;
let ses;
const listeners = new Set();
const state = {
  verificacion: 'sin probar',
  cookie: null,
  mostrarVentanas: false,
  lecturaRapida: null,
  ultimos: null,
  busqueda: null,
  anime: null,
  episodio: null,
  pruebas: {},
  log: [],
};

function push() { panel?.webContents.send('state', state); }
function log(msg) {
  state.log.unshift(`${new Date().toLocaleTimeString()}  ${msg}`);
  state.log = state.log.slice(0, 100);
  push();
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const isChallenge = (title, html) =>
  /un momento|just a moment|attention required/i.test(title || '') || /challenges\.cloudflare\.com\/turnstile|cf-chl-/i.test(html || '');

async function refreshCookie() {
  const c = (await ses.cookies.get({ name: 'cf_clearance' }))[0];
  state.cookie = c
    ? { dominio: c.domain, expira: c.expirationDate ? new Date(c.expirationDate * 1000).toLocaleString() : 'al cerrar' }
    : null;
}

function makeWindow(show) {
  const w = new BrowserWindow({
    show, width: 1100, height: 760, title: 'jkanime (prototipo)',
    webPreferences: { partition: PARTITION, autoplayPolicy: 'no-user-gesture-required', contextIsolation: true, sandbox: true },
  });
  w.webContents.setAudioMuted(true);
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' })); // bloquea popups de anuncios
  return w;
}

// Carga una página en una ventana (oculta salvo que se pida) y devuelve su HTML y las XHR vistas.
async function loadPage(url, { waitMs = 3000 } = {}) {
  const w = makeWindow(state.mostrarVentanas);
  const id = w.webContents.id;
  const xhr = [];
  let status = null;
  const onResp = (d) => {
    if (d.webContentsId !== id) return;
    if (d.resourceType === 'mainFrame' && status === null) status = d.statusCode;
    if (d.resourceType === 'xhr' || d.resourceType === 'fetch') xhr.push(`${d.statusCode} ${d.url}`);
  };
  listeners.add(onResp);
  try {
    await w.loadURL(url, { httpReferrer: BASE }).catch((e) => log(`Aviso al cargar ${url}: ${e.code || e.message}`));
    await sleep(waitMs);
    const html = await w.webContents.executeJavaScript('document.documentElement.outerHTML');
    const title = w.getTitle();
    if (isChallenge(title, html)) {
      state.verificacion = 'necesaria';
      log(`Verificación anti-bots pedida al abrir ${url} (HTTP ${status}). Pulsa "Abrir verificación".`);
      return { challenge: true, status };
    }
    return { html, title, status, xhr };
  } finally {
    listeners.delete(onResp);
    w.destroy();
  }
}

// ¿Basta con una petición HTTP normal usando las cookies de la sesión, sin abrir ventana?
async function fastRead(url) {
  try {
    const r = await ses.fetch(url, { headers: { Referer: BASE } });
    const text = await r.text();
    const ok = r.ok && !isChallenge('', text);
    state.lecturaRapida = { url, http: r.status, resultado: ok ? 'funciona' : 'bloqueada por Cloudflare' };
  } catch (e) {
    state.lecturaRapida = { url, http: null, resultado: `error: ${e.message}` };
  }
}

const actions = {
  async verificar() {
    const w = makeWindow(true);
    log('Abrí jkanime en una ventana visible. Resuelve la verificación si aparece.');
    state.verificacion = 'esperando al Usuario';
    push();
    w.loadURL(BASE).catch(() => {});
    const start = Date.now();
    while (!w.isDestroyed() && Date.now() - start < 5 * 60_000) {
      await sleep(1000);
      if (w.isDestroyed() || w.webContents.isLoading()) continue;
      const html = await w.webContents.executeJavaScript('document.documentElement.outerHTML').catch(() => '');
      if (html && !isChallenge(w.getTitle(), html) && /jkanime/i.test(html)) {
        await refreshCookie();
        state.verificacion = state.cookie ? 'resuelta' : 'no hizo falta (sin cookie cf_clearance)';
        log(`Verificación: ${state.verificacion}. Cerrando la ventana en 3 s.`);
        await sleep(3000);
        if (!w.isDestroyed()) w.destroy();
        await fastRead(BASE);
        return;
      }
    }
    if (!w.isDestroyed()) w.destroy();
    if (state.verificacion === 'esperando al Usuario') state.verificacion = 'no se resolvió (5 min)';
  },

  async ultimos() {
    const p = await loadPage(BASE);
    if (p.challenge) return;
    const eps = parse.episodeLinks(p.html);
    state.ultimos = { http: p.status, total: eps.length, episodios: eps.slice(0, 40) };
    log(`Últimos agregados: ${eps.length} enlaces de Episodio encontrados.`);
    await fastRead(BASE);
  },

  async buscar(q) {
    if (!q) return log('Escribe un nombre para buscar.');
    const url = `${BASE}buscar/${encodeURIComponent(q)}/`;
    const p = await loadPage(url);
    if (p.challenge) return;
    const res = parse.animeLinks(p.html).filter((a) => a.texto || a.imagen);
    state.busqueda = { q, url, http: p.status, total: res.length, animes: res.slice(0, 30) };
    log(`Búsqueda "${q}": ${res.length} Animes.`);
  },

  async anime(input) {
    if (!input) return log('Escribe el slug o la URL del Anime.');
    const url = /^https?:/.test(input) ? input : `${BASE}${input.replace(/^\/+|\/+$/g, '')}/`;
    const slug = url.replace(BASE, '').split('/')[0];
    const p = await loadPage(url, { waitMs: 5000 });
    if (p.challenge) return;
    const eps = parse.episodeLinks(p.html).filter((e) => e.slug === slug);
    state.anime = {
      url, slug, http: p.status, ...parse.meta(p.html),
      episodios: eps.map((e) => e.numero), episodiosEnHtml: eps.length,
      xhr: p.xhr.slice(0, 25), pistas: parse.hints(p.html, /episod|pagination|ajax/i),
    };
    log(`Anime ${slug}: ${eps.length} Episodios en el HTML, ${p.xhr.length} XHR vistas.`);
  },

  async episodio(input) {
    if (!input) return log('Escribe la URL del Episodio.');
    const p = await loadPage(input, { waitMs: 4000 });
    if (p.challenge) return;
    const sv = parse.servers(p.html);
    state.episodio = { url: input, http: p.status, servidores: sv, pistas: sv.length ? [] : parse.hints(p.html, /server|video|remote/i) };
    state.pruebas = {};
    log(`Episodio: ${sv.length} Servidores de video encontrados.`);
  },

  async probar(i) {
    const s = state.episodio?.servidores?.[i];
    if (!s?.url) return log('Ese servidor no tiene URL.');
    state.pruebas[i] = { estado: 'probando…' };
    push();
    const w = makeWindow(state.mostrarVentanas);
    const id = w.webContents.id;
    const found = [];
    const onResp = (d) => {
      if (d.webContentsId !== id || d.statusCode >= 400) return;
      const ct = (d.responseHeaders?.['content-type'] || d.responseHeaders?.['Content-Type'] || [''])[0];
      if (MEDIA_URL.test(d.url) || MEDIA_TYPE.test(ct)) found.push({ url: d.url, tipo: ct || '?' });
    };
    listeners.add(onResp);
    const t0 = Date.now();
    try {
      w.loadURL(s.url, { httpReferrer: BASE }).catch(() => {});
      while (!found.length && Date.now() - t0 < 25_000 && !w.isDestroyed()) {
        await sleep(2000);
        for (const f of w.webContents.mainFrame.framesInSubtree) {
          f.executeJavaScript(`(() => {
            document.querySelectorAll('video').forEach(v => { v.muted = true; v.play().catch(() => {}); });
            const b = document.querySelector('.vjs-big-play-button, .plyr__control--overlaid, .jw-icon-display, .jw-display-icon-container, [aria-label*="play" i], button.play, #play');
            if (b) b.click();
          })()`).catch(() => {});
        }
      }
    } finally {
      listeners.delete(onResp);
      if (!w.isDestroyed()) w.destroy();
    }
    if (!found.length) {
      state.pruebas[i] = { estado: 'sin enlace', ms: Date.now() - t0 };
      return log(`${s.nombre}: no apareció ningún video en 25 s.`);
    }
    const link = found[0];
    const prueba = await rangeTest(link.url, s.url);
    state.pruebas[i] = { estado: 'ok', ms: Date.now() - t0, enlace: link.url, tipo: link.tipo, otros: found.length - 1, prueba };
    log(`${s.nombre}: Enlace directo en ${Date.now() - t0} ms (${link.tipo}).`);
  },

  async probarTodos() {
    const n = state.episodio?.servidores?.length || 0;
    for (let i = 0; i < n; i++) await actions.probar(i);
  },

  async mostrar() { state.mostrarVentanas = !state.mostrarVentanas; },

  async limpiar() {
    await ses.clearStorageData();
    Object.assign(state, { verificacion: 'sin probar', cookie: null, lecturaRapida: null });
    log('Borré cookies y datos de la sesión del prototipo.');
  },
};

// ¿Se puede descargar ese enlace fuera del reproductor? Pide solo el primer MB, no guarda nada.
async function rangeTest(url, playerUrl) {
  try {
    const referer = new URL(playerUrl).origin + '/';
    const r = await ses.fetch(url, { headers: { Range: 'bytes=0-1048575', Referer: referer } });
    const ct = r.headers.get('content-type') || '?';
    const res = { http: r.status, tipo: ct, rango: r.headers.get('content-range') || null, tamano: r.headers.get('content-length') };
    if (/mpegurl/i.test(ct) || /\.m3u8/i.test(url)) res.playlist = (await r.text()).split('\n').slice(0, 8).join(' | ');
    else await r.body?.cancel();
    return res;
  } catch (e) {
    return { error: e.message };
  }
}

app.whenReady().then(async () => {
  ses = session.fromPartition(PARTITION);
  ses.webRequest.onResponseStarted((d) => listeners.forEach((f) => f(d)));
  await refreshCookie();
  panel = new BrowserWindow({
    width: 1280, height: 900, title: 'PROTOTIPO jkanime — rice-anime',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true },
  });
  panel.loadFile(path.join(__dirname, 'panel.html'));
  panel.webContents.on('did-finish-load', push);
  panel.on('closed', () => app.quit());
  ipcMain.handle('do', async (_e, action, arg) => {
    try { await actions[action](arg); } catch (e) { log(`Error en ${action}: ${e.message}`); }
    push();
  });
});
app.on('window-all-closed', () => app.quit());
