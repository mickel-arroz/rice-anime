// PROTOTIPO DESECHABLE (rama prototype/jkanime-spike). No es código de producción.
// Funciones puras sobre HTML de jkanime: lo único de aquí que se puede llevar al código real.
const cheerio = require('cheerio');

const BASE = 'https://jkanime.net/';
const RESERVED = new Set([
  'buscar', 'directorio', 'horario', 'top', 'letra', 'genero', 'generos', 'tipo', 'ajax', 'jkplayer',
  'um', 'cdn-cgi', 'assets', 'css', 'js', 'img', 'wp-content', 'perfil', 'login', 'registro', 'lista',
  'animes', 'temporada', 'emision', 'page', 'contacto', 'dmca', 'terminos', 'privacidad', 'usuario',
]);

function abs(href, base = BASE) {
  try { return new URL(href, base).href; } catch { return null; }
}

function imgOf($, el) {
  const img = $(el).find('img').first();
  return img.attr('data-src') || img.attr('data-lazy-src') || img.attr('src') || null;
}

function meta(html) {
  const $ = cheerio.load(html);
  const m = (n) => $(`meta[property="${n}"]`).attr('content') || $(`meta[name="${n}"]`).attr('content') || null;
  return {
    titulo: m('og:title') || $('h1').first().text().trim() || $('title').text().trim() || null,
    imagen: m('og:image'),
    descripcion: m('og:description') || m('description'),
  };
}

// Enlaces del tipo https://jkanime.net/<slug>/<numero>/
function episodeLinks(html, base = BASE) {
  const $ = cheerio.load(html);
  const out = new Map();
  $('a[href]').each((_, a) => {
    const u = abs($(a).attr('href'), base);
    const m = u && u.match(/^https?:\/\/(?:www\.)?jkanime\.net\/([a-z0-9-]+)\/(\d+(?:\.\d+)?)\/?$/i);
    if (!m || RESERVED.has(m[1].toLowerCase())) return;
    const key = `${m[1]}#${m[2]}`;
    if (!out.has(key)) {
      out.set(key, {
        slug: m[1], numero: m[2], url: u,
        texto: $(a).text().replace(/\s+/g, ' ').trim().slice(0, 90), imagen: imgOf($, a),
      });
    }
  });
  return [...out.values()];
}

// Enlaces del tipo https://jkanime.net/<slug>/
function animeLinks(html, base = BASE) {
  const $ = cheerio.load(html);
  const out = new Map();
  $('a[href]').each((_, a) => {
    const u = abs($(a).attr('href'), base);
    const m = u && u.match(/^https?:\/\/(?:www\.)?jkanime\.net\/([a-z0-9-]+)\/?$/i);
    if (!m || RESERVED.has(m[1].toLowerCase())) return;
    const texto = $(a).text().replace(/\s+/g, ' ').trim().slice(0, 90);
    const prev = out.get(m[1]);
    if (!prev || (!prev.texto && texto)) out.set(m[1], { slug: m[1], url: u, texto, imagen: imgOf($, a) || prev?.imagen || null });
  });
  return [...out.values()];
}

// Servidores de video de la página de un Episodio. Prueba varias formas porque no conocemos el HTML.
function servers(html) {
  const out = [];
  const add = (nombre, url, origen) => { if (url && !out.some((s) => s.url === url)) out.push({ nombre, url, origen }); };

  const sv = html.match(/var\s+servers\s*=\s*(\[[\s\S]*?\]);/);
  if (sv) {
    try {
      JSON.parse(sv[1]).forEach((s) => {
        let url = s.remote || s.url || null;
        if (url && !/^https?:/.test(url)) {
          try { const d = Buffer.from(url, 'base64').toString('utf8'); if (/^https?:/.test(d)) url = d; } catch { /* no era base64 */ }
        }
        add(s.server || s.name || '?', url, 'servers[]');
      });
    } catch { add('(servers[] no se pudo leer)', null, 'error'); }
  }

  const re = /video\[(\d+)\]\s*=\s*'([\s\S]*?)';/g;
  let v;
  while ((v = re.exec(html))) {
    const src = (v[2].match(/src="([^"]+)"/) || [])[1];
    if (src) add(`video[${v[1]}]`, abs(src), 'video[]');
  }

  const $ = cheerio.load(html);
  $('iframe[src]').each((_, f) => add('iframe', abs($(f).attr('src')), 'iframe'));
  return out;
}

// Trozos de scripts inline que contienen una palabra: pistas para seguir iterando.
function hints(html, re) {
  const $ = cheerio.load(html);
  const res = [];
  $('script:not([src])').each((_, s) => {
    const t = $(s).html() || '';
    if (re.test(t)) res.push(t.replace(/\s+/g, ' ').slice(0, 500));
  });
  return res.slice(0, 8);
}

module.exports = { BASE, meta, episodeLinks, animeLinks, servers, hints };
