// PROTOTIPO DESECHABLE. Pregunta: ¿dónde vive Descargas en la Mesa única? Prototipo de F3 (#14). Datos inventados; nada se descarga de verdad.
// #e=<escenario>&tema=claro|oscuro&limpio=1  ("limpio" quita la barra amarilla y congela el avance)

/* ---------- Datos ---------- */
const range = (last, ...more) =>
  [...Array.from({ length: last }, (_, i) => i + 1), ...more].sort((a, b) => a - b);
const animes = {
  "faro-de-sal": { title: "Faro de Sal", eps: range(12, 6.5), when: "hoy, 20:39", ink: ["#e98a9c", "#5b2a6e", "#ffd98a"], text: "Una guardiana de faro descubre que la luz que cuida no guía barcos, sino recuerdos. Cada noche llega uno distinto a la orilla." },
  "kitsune-express": { title: "Kitsune Express: Entregas de Medianoche", eps: range(8), when: "hoy, 20:39", ink: ["#a7c957", "#386641", "#f2e8cf"], text: "Una mensajera mitad zorro reparte paquetes entre el mundo de los vivos y el de los espíritus, siempre con tres minutos de retraso." },
  "los-mil-mares": { title: "Los Mil Mares", eps: range(1124, 1122.5), when: "ayer, 20:51", ink: ["#a7c957", "#2f5a48", "#f2e8cf"], text: "Una tripulación de cartógrafos navega un océano que cambia de forma cada noche. Llevan más de mil Episodios intentando dibujarlo entero." },
  "acero-y-ciruelo": { title: "Acero y Ciruelo", eps: range(17, 13.5), when: "hoy, 10:02", ink: ["#8fb8ed", "#1d3461", "#f76c5e"], text: "Un herrero retirado acepta forjar una última espada para la hija del hombre que lo venció." },
  "club-de-astronomia": { title: "El Club de Astronomía No Mira las Estrellas", eps: range(24), when: "20 dic, 14:51", ink: ["#a7c957", "#386641", "#f2e8cf"], text: "Cinco estudiantes mantienen vivo un club sin telescopio, sin profesor y sin la menor idea de astronomía." },
  "taller-de-gigantes": { title: "Taller de Gigantes", eps: range(5), when: "hoy, 10:02", ink: ["#f4a259", "#5b8e7d", "#26323f"], text: "En un taller de barrio reparan robots de cincuenta metros. El presupuesto nunca alcanza y el dueño nunca lo admite." },
  "invierno-en-el-anden-7": { title: "Invierno en el Andén 7", eps: range(11), when: "ayer, 18:40", ink: ["#e98a9c", "#5b2a6e", "#ffd98a"], text: "Dos desconocidos esperan el mismo tren todos los días. El tren dejó de pasar hace un año." },
  "cero-gravedad": { title: "Cero Gravedad", eps: range(1), when: "hoy, 20:39", ink: ["#8fb8ed", "#1d3461", "#f76c5e"], text: "Una liga juvenil de balonmano en una estación orbital a punto de cerrar." },
};
const latest = [["faro-de-sal", 12], ["cero-gravedad", 1], ["kitsune-express", 8], ["acero-y-ciruelo", 17], ["taller-de-gigantes", 5], ["los-mil-mares", 1124], ["invierno-en-el-anden-7", 11]];

const special = (n) => !Number.isInteger(n);
const pad = (n) => (special(n) ? String(n) : String(n).padStart(2, "0"));
const last = (slug) => animes[slug].eps.filter((n) => !special(n)).at(-1);
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const es = (n, d = 0) => n.toFixed(d).replace(".", ",");
const TOTAL = 310;

/* Por qué falló una Descarga. Sin `retry`, reintentar no lo arregla. */
const reasons = {
  enlace: { title: "Ningún Servidor de video dio un enlace", text: "Probamos los 5 que tiene jkanime para este Episodio.", retry: true },
  red: { title: "Se cortó la conexión", text: "Pasó en los 4 intentos. La próxima vez sigue desde el 71 %.", retry: true },
  jkanime: { title: "jkanime no respondió", text: "El sitio puede estar caído.", retry: true },
  incompleto: { title: "El archivo llegó incompleto", text: "Pesa menos de lo que anunció el Servidor de video.", retry: true },
  permiso: { title: "Windows no dejó escribir en la carpeta", text: "Revisa los permisos de D:\\Anime\\Los Mil Mares.", retry: true },
  ruta: { title: "La ruta es demasiado larga para Windows", text: "Pasa de 260 caracteres. Elige una Carpeta raíz más corta.", folder: true },
  pagina: { title: "jkanime cambió su página y la app no puede leerla", text: "Reintentar no lo arregla: hace falta una versión nueva de rice-anime." },
  ajeno: { title: "Ya hay un archivo que no creó la app", text: "Es 05.mkv y no lo vamos a sobrescribir. Muévelo o cámbiale el nombre, y reintenta.", retry: true },
};

/* ---------- Estado base y escenarios ---------- */
const base = () => ({
  view: "viendo", slug: null, sel: undefined, picking: null, ajustes: false, menu: false, picker: false, toasts: false, sheet: false, query: "",
  on: true, folder: "D:\\Anime", free: "84 GB libres", loading: false, offline: false, verify: false, syncing: false, synced: "hace 4 min",
  folderError: null, saveError: false, saving: false, strip: null,
  follows: { "faro-de-sal": 9, "kitsune-express": 1, "los-mil-mares": 1120, "acero-y-ciruelo": 15, "club-de-astronomia": 25 },
  now: { slug: "faro-de-sal", n: 11, stage: "bajando", p: 46 },
  queue: [["faro-de-sal", 12], ["kitsune-express", 6], ["kitsune-express", 7], ["kitsune-express", 8], ["acero-y-ciruelo", 17]],
  dl: {
    "faro-de-sal": { 9: { s: "ok", when: "hoy, 20:44" }, 10: { s: "ok", when: "hoy, 20:47" } },
    "kitsune-express": { 1: { s: "ok", when: "15 dic, 21:10" }, 2: { s: "ok", when: "15 dic, 21:14" }, 3: { s: "missing", when: "15 dic, 21:19" }, 4: { s: "ok", when: "15 dic, 21:23" }, 5: { s: "failed", why: "enlace", when: "hoy, 20:51" } },
    "los-mil-mares": { 1120: { s: "ok", when: "20 dic, 22:02" }, 1121: { s: "ok", when: "20 dic, 22:08" }, 1122: { s: "changed", when: "21 dic, 22:01" }, 1123: { s: "cancelled", when: "ayer, 22:15" }, 1124: { s: "ok", when: "ayer, 22:20" } },
    "acero-y-ciruelo": { 15: { s: "ok", had: true, when: "hoy, 10:05" }, 16: { s: "ok", had: true, when: "hoy, 10:05" } },
  },
});
const idle = { now: null, queue: [], dl: { "faro-de-sal": Object.fromEntries([9, 10, 11, 12].map((n) => [n, { s: "ok", when: `hoy, 20:${40 + n}` }])), "kitsune-express": Object.fromEntries(range(8).map((n) => [n, { s: "ok", when: "15 dic, 21:10" }])), "los-mil-mares": Object.fromEntries([1120, 1121, 1122, 1123, 1124].map((n) => [n, { s: "ok", when: "20 dic, 22:02" }])), "acero-y-ciruelo": { 15: { s: "ok", had: true, when: "hoy, 10:05" }, 16: { s: "ok", had: true, when: "hoy, 10:05" }, 17: { s: "ok", when: "hoy, 10:12" } } } };
const off = { ...idle, on: false, folder: null, dl: {} };
const D = { view: "descargas" };
const at = (stage, more = {}) => ({ ...D, now: { slug: "faro-de-sal", n: 11, stage, p: 46, ...more } });

const scenarios = {
  "01-inicio": ["Inicio, con una Descarga en curso", {}],
  "02-inicio-cargando": ["Inicio cargando", { loading: true }],
  "03-inicio-sin-descargar": ["Inicio, esta PC aún no descarga", off],
  "04-descargas": ["Descargas: bajando", D],
  "05-buscando-enlace": ["Descargas: buscando el enlace", at("enlace", { server: 2, p: 0 })],
  "06-sin-tamano": ["Descargas: el Servidor no dice el tamaño", at("sintamano", { p: 0 })],
  "07-verificando": ["Descargas: comprobando el archivo", at("verificando", { p: 100 })],
  "08-al-dia": ["Descargas: al día", { ...D, ...idle }],
  "09-vacia": ["Descargas: sin nada todavía", { ...D, ...idle, dl: {}, follows: {} }],
  "10-desactivadas": ["Descargas: esta PC no descarga", { ...D, ...off }],
  "11-cargando": ["Descargas: cargando", { ...D, loading: true }],
  "12-reintentando": ["Espera: se cortó, reintento en 40 s", at("reintento", { cause: "red" })],
  "13-verificacion": ["Espera: verificación de jkanime", { ...at("verificacion", { p: 0 }), verify: true }],
  "14-sin-espacio": ["Espera: sin espacio en el disco", { ...at("espacio"), free: "142 MB libres" }],
  "15-carpeta-no-encontrada": ["Espera: la Carpeta raíz no está", { ...at("carpeta"), free: null }],
  "16-sin-conexion": ["Sin conexión con la API", { ...D, offline: true }],
  "17-reanudada": ["Descargas: reanudada al abrir la app", at("bajando", { resumed: true, p: 52 })],
  "18-fallidas": ["Fallidas: todos los motivos", { ...D, now: null, queue: [], dl: { "kitsune-express": { 5: { s: "failed", why: "enlace", when: "hoy, 20:51" }, 6: { s: "failed", why: "red", when: "hoy, 20:58" }, 7: { s: "failed", why: "jkanime", when: "hoy, 21:02" }, 8: { s: "failed", why: "incompleto", when: "hoy, 21:09" } }, "los-mil-mares": { 1123: { s: "failed", why: "permiso", when: "ayer, 22:15" }, 1124: { s: "failed", why: "ruta", when: "ayer, 22:16" } }, "acero-y-ciruelo": { 17: { s: "failed", why: "pagina", when: "hoy, 10:12" } } } }],
  "19-recientes": ["Recientes: todos los resultados", { ...D, now: null, queue: [], dl: { "faro-de-sal": { 9: { s: "ok", when: "hoy, 20:44" } }, "kitsune-express": { 3: { s: "missing", when: "15 dic, 21:19" } }, "los-mil-mares": { 1122: { s: "changed", when: "21 dic, 22:01" }, 1123: { s: "cancelled", when: "ayer, 22:15" } }, "acero-y-ciruelo": { 16: { s: "ok", had: true, when: "hoy, 10:05" } } } }],
  "20-ajustes-primera-vez": ["Ajustes: primera vez", { ...off, ajustes: true }],
  "21-ajustes-activado": ["Ajustes: activado", { ajustes: true }],
  "22-ruta-prohibida": ["Ajustes: carpeta del sistema", { ...off, ajustes: true, folderError: "sistema" }],
  "23-raiz-de-disco": ["Ajustes: raíz de un disco", { ajustes: true, folderError: "raiz" }],
  "24-no-se-guardo": ["Ajustes: no se pudo guardar", { ...off, folder: "D:\\Anime", ajustes: true, saveError: true }],
  "25-ajustes-sin-conexion": ["Ajustes sin conexión", { ajustes: true, offline: true }],
  "26-carpeta-cambiada": ["Ajustes: Carpeta raíz cambiada", { ajustes: true, folder: "E:\\Series", moved: "D:\\Anime" }],
  "27-detalle": ["Detalle: estado de cada Episodio", { slug: "faro-de-sal" }],
  "28-detalle-fallida": ["Detalle: Descarga fallida", { slug: "kitsune-express" }],
  "29-no-esta-en-la-carpeta": ["Detalle: no está en la carpeta", { slug: "kitsune-express", sel: 3 }],
  "30-el-archivo-cambio": ["Detalle: el archivo cambió", { slug: "los-mil-mares", sel: 1122 }],
  "31-ya-estaba-en-el-disco": ["Detalle: ya estaba en el disco", { slug: "acero-y-ciruelo", sel: 16 }],
  "32-archivo-ajeno": ["Detalle: archivo que no creó la app", { slug: "kitsune-express", sel: 5, ajeno: true }],
  "33-detalle-cancelada": ["Detalle: Descarga cancelada", { slug: "los-mil-mares", sel: 1123 }],
  "34-detalle-pc-no-descarga": ["Detalle: esta PC no descarga", { ...off, slug: "faro-de-sal" }],
  "35-detalle-sin-conexion": ["Detalle sin conexión", { slug: "kitsune-express", offline: true, sel: 3 }],
  "36-elegir-inicio": ["Detalle: elegir el Episodio de inicio", { slug: "invierno-en-el-anden-7", picking: 8 }],
  "37-detalle-cargando": ["Detalle cargando", { slug: "faro-de-sal", loading: true }],
  "38-notificaciones": ["Notificaciones del sistema", { toasts: true }],
  "39-casillas": ["Lámina: qué significa cada casilla", { sheet: true }],
  "40-inicio-sin-espacio": ["Inicio: el pie avisa que no queda espacio", { ...at("espacio"), view: "viendo", free: "142 MB libres" }],
  "41-inicio-verificacion": ["Inicio: la Descarga espera la verificación", { ...at("verificacion", { p: 0 }), view: "viendo", verify: true }],
};

const params = new URLSearchParams(location.hash.slice(1));
const clean = params.get("limpio") === "1";
let theme = params.get("tema") === "claro" ? "claro" : "oscuro";
let key = scenarios[params.get("e")] ? params.get("e") : "01-inicio";
let V = ["A", "B", "C"].includes(params.get("variante")) ? params.get("variante") : "A";
let S;
let entered = false;
function load(next) {
  key = next;
  S = { ...base(), ...structuredClone(scenarios[key][1]) };
  if (S.moved) lose();
  if (S.ajeno) S.dl["kitsune-express"][5].why = "ajeno";
  entered = false;
  if (!clean) history.replaceState(null, "", `#variante=${V}&e=${key}&tema=${theme}`);
}

/** Al cambiar la Carpeta raíz, lo ya bajado se queda en la anterior. */
function lose() { for (const eps of Object.values(S.dl)) for (const r of Object.values(eps)) if (["ok", "changed"].includes(r.s)) r.s = "missing"; }

/* ---------- Estado de un Episodio en esta PC ---------- */
const labels = { ok: "Descargado", downloading: "Bajando", queued: "En cola", failed: "Descarga fallida", missing: "No está en la carpeta", changed: "El archivo cambió", cancelled: "Descarga cancelada", special: "Episodio especial", off: "No se descarga" };
const isNow = (slug, n) => S.now?.slug === slug && S.now.n === n;
function stateOf(slug, n, start = S.follows[slug]) {
  if (isNow(slug, n)) return "downloading";
  if (S.queue.some(([a, b]) => a === slug && b === n)) return "queued";
  if (S.dl[slug]?.[n]) return S.dl[slug][n].s;
  if (special(n)) return "special";
  return start !== undefined && n >= start && S.on && S.picking !== null ? "queued" : "off";
}
const file = (slug, n) => `${S.folder ?? "D:\\Anime"}\\${animes[slug].title.replace(/[:?*"<>|/\\]/g, "")}\\${pad(n)}.mp4`;

function cell(slug, n, { tag = "span", cls = "", attrs = "", state = stateOf(slug, n), start = false } = {}) {
  const live = state === "downloading";
  const waiting = live && ["enlace", "sintamano"].includes(S.now?.stage);
  const classes = ["c", state, special(n) && "special", start && "start", waiting && "working", cls].filter(Boolean).join(" ");
  const style = live ? ` style="--p:${S.now?.p ?? 46}%" data-live="cell"` : "";
  return `<${tag} class="${classes}" data-n="${pad(n)}"${style} ${attrs}><span class="sr">Episodio ${n}, ${labels[state]}${start ? ", Episodio de inicio" : ""}</span><span aria-hidden="true">${pad(n)}</span></${tag}>`;
}
const swatch = (cls) => `<i class="c ${cls}" ${cls.startsWith("downloading") ? 'style="--p:50%" data-n=""' : ""}></i>`;
const button = (text, act, kind = "", more = "") => `<button type="button" class="b ${kind}" data-a="${act}" ${more}>${text}</button>`;
const skel = (w, h, r = 6) => `<span class="skel" style="width:${w};height:${h}px;border-radius:${r}px"></span>`;
const poster = (slug) => {
  const [sky, land, sun] = animes[slug].ink;
  const x = 50 + ((slug.length * 17) % 90);
  return `<svg viewBox="0 0 200 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="200" height="300" fill="${sky}"/><circle cx="${x}" cy="105" r="44" fill="${sun}"/><path d="M0 175 L60 140 L135 188 L200 150 V300 H0Z" fill="${land}"/><path d="M0 232 Q100 200 200 236 V300 H0Z" fill="${land}" style="filter:brightness(.7)"/></svg>`;
};

/* ---------- La Descarga en curso ---------- */
function nowInfo() {
  const { slug, n, stage, p, server, cause, resumed } = S.now;
  const got = `${es((TOTAL * p) / 100)} MB de ${TOTAL} MB`;
  const left = Math.round((TOTAL * (1 - p / 100)) / 4.8);
  const drive = `${(S.folder ?? "D:").slice(0, 2)}`;
  const info = {
    enlace: { stage: "Buscando el enlace del video", text: `Servidor de video ${server} de 5. Cada uno puede tardar hasta 25 segundos.`, dock: `Buscando el enlace, Servidor de video ${server} de 5` },
    bajando: { stage: `${p} %, a 4,8 MB/s`, text: `${got}. ${left > 0 ? `Quedan unos ${left} s.` : ""}${resumed ? " Siguió desde el 46 %, donde se quedó al cerrar la app." : ""}`, dock: `Bajando, ${p} %, a 4,8 MB/s` },
    sintamano: { stage: "142 MB, a 4,8 MB/s", text: "Este Servidor de video no dice cuánto pesa el archivo, así que no sabemos cuánto falta.", dock: "Bajando, 142 MB, a 4,8 MB/s" },
    verificando: { stage: "Comprobando el archivo", text: "Ya bajó entero. Comprobamos que esté en la carpeta y pese lo que debe.", dock: "Comprobando el archivo" },
    reintento: { warn: `${reasons[cause]?.title}`, stage: "Reintento 2 de 3 en 40 s", text: `Seguirá desde el ${p} %. No tienes que hacer nada.`, dock: `${reasons[cause]?.title}. Reintento 2 de 3 en 40 s` },
    verificacion: { ask: true, warn: "jkanime pide una verificación", stage: "La Descarga espera a que la pases", text: "Después sigue sola, sin que repitas nada.", button: button("Pasar verificación", "verify", "primary"), dock: "Espera la verificación de jkanime" },
    espacio: { warn: `No queda espacio en ${drive}`, stage: "Faltan 26 MB para este Episodio", text: "Libera espacio y la cola sigue sola. La app nunca borra archivos.", button: button("Comprobar de nuevo", "resume"), dock: `No queda espacio en ${drive}`, problem: true },
    carpeta: { warn: "No encontramos la Carpeta raíz", stage: `${S.folder} no está`, text: "Si es un disco externo, conéctalo y la cola sigue sola.", button: button("Cambiar carpeta", "picker"), dock: "No encontramos la Carpeta raíz", problem: true },
  }[stage];
  return { ...info, slug, n };
}

/* ---------- Piezas ---------- */
function header() {
  const sun = theme === "claro" ? '<circle cx="12" cy="12" r="5"/><path d="M12 1v3M12 20v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M1 12h3M20 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>' : '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>';
  return `<header class="header"><span class="brand">rice-anime</span>
    <form data-form><input name="q" type="search" aria-label="Buscar un Anime en jkanime" placeholder="Buscar un Anime en jkanime" value="${esc(S.query)}"><button class="b">Buscar</button></form>
    <span class="connection"><span class="dot ${S.offline ? "off" : ""}"></span>${S.offline ? "Sin conexión" : "Conectado"}</span>
    <button type="button" class="theme" data-a="theme"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">${sun}</svg>Tema ${theme}</button>
    <div class="account"><button type="button" class="avatar" data-a="menu" aria-expanded="${S.menu}" aria-label="Tu cuenta y este Dispositivo">AP</button>
    ${S.menu ? `<div class="popover"><p><strong>Ana Pérez</strong><span>ana@example.com</span></p><hr><p><span>Este Dispositivo</span><strong>PC del estudio</strong><span>${S.on ? `Descarga en ${S.folder}` : "No descarga episodios"}</span></p>${button("Ajustes", "ajustes")}</div>` : ""}</div></header>`;
}
function stripA() {
  const [tone, title, detail, act] = S.offline
    ? ["problem", "Se perdió la conexión con la API", "Ves lo último que cargó. La app se reconectará sola."]
    : S.verify
      ? ["action", "jkanime pide una verificación", "Sin ella no podemos buscar, revisar ni descargar.", "verify"]
      : ["", "Próxima Revisión en 1 h 50 min"];
  return `<div class="strip ${tone}"><span class="mark"></span><p role="status"><strong>${title}</strong>${detail ? `<span>${detail}</span>` : ""}</p>${act ? '<button type="button" data-a="verify">Pasar verificación</button>' : ""}<small>Última Revisión: Hoy, 20:41</small></div>`;
}
function asideA() {
  const items = S.loading
    ? range(6).map(() => `<li><span class="latest">${skel("72px", 44)}${skel("130px", 14)}</span></li>`)
    : latest.map(([slug, n]) => `<li><button type="button" class="latest" data-a="open:${slug}"><span class="lthumb">${poster(slug)}</span><span class="ltitle">${animes[slug].title}</span><strong>${pad(n)}</strong></button></li>`);
  return `<aside class="aside"><h2>Últimos agregados</h2><ol>${items.join("")}</ol></aside>`;
}

function watching() {
  if (S.loading) return `<h1>Estoy viendo</h1>${range(4).map(() => `<div class="row">${skel("76px", 104)}<span class="rowtext">${skel("55%", 18)}${skel("35%", 13)}${skel("100%", 34)}</span></div>`).join("")}`;
  const rows = Object.entries(S.follows).map(([slug, start]) => {
    const a = animes[slug];
    const cells = a.eps.slice(-9).map((n) => cell(slug, n, { start: n === start })).join("");
    const next = last(slug) + 1;
    return `<button type="button" class="row" data-a="open:${slug}"><span class="thumb">${poster(slug)}</span><span class="rowtext"><strong>${a.title}</strong><small>Desde el ${start}. Último conocido: ${last(slug)}, ${a.when}</small><span class="rowcells" aria-hidden="true">${cells}<span class="c upcoming ${next === start ? "start" : ""}">${pad(next)}</span></span></span></button>`;
  });
  return `<h1>Estoy viendo</h1>${rows.join("") || '<div class="empty"><h2>Todavía no sigues ningún Anime</h2><p>Escribe un nombre en el buscador de arriba, ábrelo y márcalo como “Estoy viendo”.</p></div>'}`;
}
function results() {
  const plain = (t) => t.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
  const found = Object.keys(animes).filter((slug) => plain(animes[slug].title).includes(plain(S.query)));
  return `<div class="head"><h1>Resultados de “${esc(S.query)}”</h1>${button("Volver a Estoy viendo", "viendo")}</div>${found.length ? `<div class="results">${found.map((slug) => `<button type="button" class="result" data-a="open:${slug}">${poster(slug)}<span>${animes[slug].title}</span></button>`).join("")}</div>` : `<p class="notice">jkanime no tiene ningún Anime con “${esc(S.query)}”. Prueba con menos palabras.</p>`}`;
}

/** El pie: siempre a la vista, menos en la propia pantalla Descargas. */
function dockA() {
  if (S.view === "descargas") return "";
  if (S.loading) return `<footer class="dock">${skel("48px", 48, 4)}<p>${skel("200px", 16)}</p></footer>`;
  if (!S.on) return `<footer class="dock" aria-label="Descargas"><span class="off"></span><p><strong>Esta PC no descarga episodios</strong>Actívalo y los Episodios nuevos bajarán solos.</p>${button("Activar", "ajustes", "outline")}</footer>`;
  const failed = records("failed").length;
  const counts = [S.queue.length && `<span class="count">${S.queue.length} en cola</span>`, failed && `<span class="warn">${failed} ${failed === 1 ? "falló" : "fallaron"}</span>`].filter(Boolean).join("");
  const go = button("Ver Descargas", "descargas");
  if (!S.now) {
    const done = records("ok")[0];
    return `<footer class="dock" aria-label="Descargas">${done ? cell(done.slug, done.n) : '<span class="off"></span>'}<p><strong>Al día</strong>${done ? `Lo último: ${animes[done.slug].title}, Episodio ${done.n}` : "Los Episodios nuevos de lo que sigues bajarán solos."}</p>${counts}${go}</footer>`;
  }
  const info = nowInfo();
  return `<footer class="dock ${info.warn && !info.ask ? "problem" : ""}" aria-label="Descargas">${cell(info.slug, info.n)}<p>${info.problem ? `<strong>${info.dock}</strong>${info.stage}` : `<strong>${animes[info.slug].title}</strong><span data-live="dock">${info.dock}</span>`}</p>${counts}${go}</footer>`;
}

const records = (...states) =>
  Object.entries(S.dl).flatMap(([slug, eps]) => Object.entries(eps).filter(([, r]) => states.includes(r.s)).map(([n, r]) => ({ slug, n: Number(n), ...r })))
    .sort((a, b) => rank(b.when) - rank(a.when));
const rank = (when) => { const [day, time] = when.split(", "); const d = day === "ahora" ? 60 : day === "hoy" ? 50 : day === "ayer" ? 40 : Number.parseInt(day, 10); return d * 1e4 + Number((time ?? "0:0").replace(":", "")); };

const again = (slug, n, text = "Volver a descargar") => button(text, `again:${slug}:${n}`, "", S.offline ? "disabled" : "");
/** Lo que se dice de un Episodio, igual en Descargas y en el Detalle. */
function told({ slug, n, ...r }) {
  switch (r.s) {
    case "ok": return { text: r.had ? "Ya estaba en el disco, así que no se bajó." : "Descargado", action: "" };
    case "missing": return { warn: "No está en la carpeta", text: "Se borró o se movió. No se baja solo otra vez.", action: again(slug, n) };
    case "changed": return { warn: "El archivo cambió", text: "Ya no pesa lo mismo que cuando lo bajamos.", action: again(slug, n) };
    case "cancelled": return { text: "La cancelaste. No se baja sola otra vez.", action: again(slug, n, "Reintentar") };
    case "failed": {
      const why = reasons[r.why];
      return { warn: why.title, text: why.text, action: why.retry ? again(slug, n, "Reintentar") : why.folder ? button("Cambiar carpeta", "picker") : "" };
    }
  }
}
function item(r) {
  const { warn, text, action } = told(r);
  return `<li>${cell(r.slug, r.n)}<p><strong>${animes[r.slug].title}</strong>${warn ? `<b>${warn}.</b> ` : ""}${text}${r.s === "ok" && !r.had ? ` ${r.when}` : ""}</p>${action}</li>`;
}

function downloadsA() {
  const back = button("Volver a Estoy viendo", "viendo");
  if (S.loading) return `<div class="head"><h1>Descargas</h1><div>${back}</div></div><p class="sr" role="status">Cargando las Descargas</p>${skel("60%", 14)}${skel("100%", 176, 12)}<div class="section"><h2>En cola</h2><ul class="list">${range(3).map(() => `<li>${skel("48px", 48, 4)}${skel("45%", 16)}</li>`).join("")}</ul></div>`;
  if (!S.on) return `<div class="head"><h1>Descargas</h1><div>${back}</div></div><div class="empty"><h2>Esta PC no descarga episodios</h2><p>Actívalo, elige una carpeta y los Episodios nuevos de lo que sigues bajarán solos a esta computadora.</p>${button("Activar en Ajustes", "ajustes", "primary")}</div>`;
  const sync = button(S.syncing ? "Actualizando" : "Actualizar", "sync", "", S.offline || S.syncing ? "disabled" : "");
  const failed = records("failed");
  const recent = records("ok", "missing", "changed", "cancelled").slice(0, 20);
  const groups = Object.entries(Object.groupBy(S.queue, ([slug]) => slug));
  let out = `<div class="head"><h1>Descargas</h1><div>${sync}${back}</div></div>
    <p class="sub">En ${S.folder}${S.free ? `, ${S.free}` : ""}. <button type="button" class="link" data-a="ajustes">Ajustes</button><br><span role="status">${S.syncing ? "Buscando qué le toca a esta PC" : S.offline ? "Sin conexión con la API: no sabemos si hay Episodios nuevos" : `Actualizado ${S.synced}`}</span></p>`;
  if (S.offline) out += `<div class="notice"><p>${S.now ? "Lo que ya está en cola sigue bajando. " : ""}“Reintentar” y “Volver a descargar” vuelven cuando haya conexión con la API.</p></div>`;
  if (S.now) {
    const i = nowInfo();
    out += `<section class="now ${i.ask ? "needs" : i.warn ? "alert" : ""}" aria-label="Descarga en curso">${cell(i.slug, i.n, { cls: pad(i.n).length > 3 ? "long" : "" })}<div class="nowtext"><h2>${animes[i.slug].title}</h2>${i.warn ? `<p class="warn">${i.warn}</p>` : ""}<p class="stage" data-live="stage">${i.stage}</p><p data-live="text">${i.text}</p>${i.button ?? (S.now.stage === "verificando" ? "" : button("Cancelar", "cancel"))}</div></section>`;
  } else if (!failed.length && !recent.length) {
    out += Object.keys(S.follows).length
      ? '<div class="empty"><h2>Nada por descargar</h2><p>Cuando salga un Episodio de un Anime que sigues, bajará solo y lo verás aquí.</p></div>'
      : '<div class="empty"><h2>Todavía no hay nada que descargar</h2><p>Busca un Anime y márcalo como “Estoy viendo”. Sus Episodios bajarán solos y los verás aquí.</p></div>';
  } else if (!failed.length) out += '<div class="notice"><p><strong>Al día</strong>Esta PC tiene todos los Episodios que le tocan.</p></div>';
  if (failed.length) out += `<section class="section"><h2>Fallidas</h2><p>Se intentan otra vez después de la próxima Revisión, en 1 h 50 min.</p><ul class="list">${failed.map(item).join("")}</ul></section>`;
  if (groups.length) {
    const stuck = S.now && ["verificacion", "espacio", "carpeta"].includes(S.now.stage);
    out += `<section class="section"><h2>En cola</h2><p>${stuck ? "La cola espera a la Descarga en curso." : "Bajan de uno en uno, del más antiguo al más nuevo."}</p><ul class="list">${groups.map(([slug, eps]) => `<li><p><strong>${animes[slug].title}</strong>${eps.length === 1 ? "1 Episodio" : `${eps.length} Episodios`}</p><span class="queue">${eps.map(([, n]) => cell(slug, n)).join("")}</span></li>`).join("")}</ul></section>`;
  }
  if (recent.length) out += `<section class="section"><h2>Recientes</h2><ul class="list">${recent.map(item).join("")}</ul></section>`;
  return out;
}

/* ---------- Detalle ---------- */
function legend(slug, shown) {
  const states = new Set(shown.map((n) => (S.picking === null ? stateOf(slug, n) : special(n) ? "special" : n >= S.picking ? "queued" : "off")));
  const names = { ok: "Descargado", downloading: "Bajando", queued: S.picking !== null ? "Se descargará" : "En cola", failed: "Falló", missing: "No está en la carpeta", changed: "El archivo cambió", cancelled: "Cancelada", special: "Especial" };
  const items = Object.entries(names).filter(([s]) => states.has(s)).map(([s, name]) => `<span>${swatch(s)}${name}</span>`);
  if (S.follows[slug] !== undefined || S.picking !== null) items.unshift(`<span>${swatch("off start")}Episodio de inicio</span>`);
  return `<p class="legend" aria-hidden="true">${items.join("")}</p>`;
}
function inspect(slug, n) {
  const start = S.follows[slug];
  const state = n === null ? null : stateOf(slug, n);
  let title; let text; let action = ""; let warn = false;
  if (n === null) [title, text] = ["Pulsa un Episodio", "Verás qué pasó con él en esta PC."];
  else if (state === "downloading") { const i = nowInfo(); [title, text, action] = [i.warn ?? (n === S.now.n && S.now.stage === "bajando" ? "Bajando" : i.stage), i.warn ? i.stage : S.now.stage === "bajando" ? i.stage : i.text, i.button ?? (S.now.stage === "verificando" ? "" : button("Cancelar", "cancel"))]; warn = !!i.warn; }
  else if (state === "queued") [title, text] = ["En cola", "Baja en cuanto terminen los anteriores."];
  else if (state === "special") [title, text] = ["Episodio especial", "Los especiales no se descargan solos."];
  else if (state === "off") [title, text] = ["Sin descargar", start === undefined ? "No sigues este Anime." : n < start ? `Es anterior al ${start}, tu Episodio de inicio.` : "Salió antes de que esta PC empezara a descargar."];
  else {
    const r = { slug, n, ...S.dl[slug][n] };
    const t = told(r);
    [title, text, action, warn] = [t.warn ?? labels[state], t.warn ? t.text : state === "ok" ? `${r.had ? "Ya estaba en el disco" : `Bajó ${r.when}`}. ${file(slug, n)}` : t.text, t.action || (state === "ok" ? again(slug, n) : ""), !!t.warn];
  }
  return `<div class="inspect" role="status"><p><strong class="${warn ? "warn" : ""}">${n === null ? "" : `Episodio ${n}. `}${title}</strong><span class="path">${text}</span></p>${action}</div>`;
}
/** Sin nada elegido, se abre en lo que pide atención. */
function selected(slug, shown) {
  if (S.sel !== undefined) return S.sel;
  for (const s of ["failed", "downloading", "missing", "changed"]) { const hit = shown.find((n) => stateOf(slug, n) === s); if (hit) return hit; }
  return null;
}
function detail() {
  const { slug, picking } = S;
  const a = animes[slug];
  const start = picking ?? S.follows[slug];
  const top = last(slug);
  const shown = a.eps.filter((n) => Math.floor((Math.floor(n) - 1) / 100) === Math.floor((top - 1) / 100));
  const sel = picking === null ? selected(slug, shown) : null;
  const cells = shown.map((n) =>
    picking !== null
      ? cell(slug, n, { tag: "button", state: special(n) ? "special" : n >= picking ? "queued" : "off", start: n === picking, cls: n === picking ? "pick sel" : "pick", attrs: `type="button" data-a="pick:${n}" aria-pressed="${n === picking}" ${special(n) ? "disabled" : ""}` })
      : cell(slug, n, { tag: "button", start: n === start, cls: n === sel ? "sel" : "", attrs: `type="button" data-a="sel:${n}" aria-pressed="${n === sel}"` }));
  const tally = [["ok", "descargados", "descargado"], ["queued", "en cola", "en cola"], ["failed", "fallaron", "falló"]].map(([s, many, one]) => { const c = shown.filter((n) => stateOf(slug, n) === s).length; return c && `${c} ${c === 1 ? one : many}`; }).filter(Boolean).join(", ");
  const body = S.loading
    ? `<p class="sr" role="status">Leyendo el Anime</p><div class="phead">${skel("104px", 148, 8)}<div class="rowtext">${skel("70%", 26)}${skel("100%", 14)}${skel("90%", 14)}</div></div>${skel("100%", 260, 12)}`
    : `<div class="phead"><span class="cover">${poster(slug)}</span><div><h2>${a.title}</h2><p>${a.text}</p></div></div>
      ${!S.on ? `<div class="notice"><p><strong>Esta PC no descarga episodios</strong>Lo que sigues bajará en tus otras PC que sí descargan.</p>${button("Activar", "ajustes", "outline")}</div>` : ""}
      ${picking !== null ? '<p class="ask">¿Desde qué Episodio lo descargamos? Pulsa su casilla.</p>' : ""}
      <section class="block" aria-label="Episodios"><p>${a.eps.length === 1 ? "1 Episodio" : `${a.eps.length} Episodios`}, el último detectado ${a.when}${tally && picking === null ? `.<br>En esta PC: ${tally}` : ""}</p><div class="cells">${cells.join("")}</div>${legend(slug, shown)}${picking === null && S.follows[slug] !== undefined ? inspect(slug, sel) : ""}</section>`;
  const count = picking === null ? 0 : top - picking + 1;
  const foot = picking !== null
    ? `<p role="status">${count < 1 ? `Solo nuevos: nada de lo publicado, empieza en el ${picking}` : count === 1 ? `Descarga el ${picking} y los que salgan después` : `Descarga ${count} ya publicados y los que salgan después`}</p><div>${button("Cancelar", "nopick", "quiet")}${button(picking > top ? "Desde el último" : "Solo nuevos", `pick:${picking > top ? top : top + 1}`, "outline")}${button(`Seguir desde el ${picking}`, "follow", "primary")}</div>`
    : `${S.offline ? "<p>Para seguir, dejar de ver o volver a descargar hace falta conexión con la API.</p>" : ""}${button("Cerrar", "close", "quiet")}${S.loading ? "" : S.follows[slug] !== undefined ? button("Dejar de ver", "unfollow", "", S.offline ? "disabled" : "") : button("Estoy viendo", `pick:${top}`, "primary", S.offline ? "disabled" : "")}`;
  return side(a.title, body, foot);
}
const side = (label, body, foot) => `<div class="veil"><button type="button" class="outside" data-a="close" aria-label="Cerrar" tabindex="-1"></button><section class="panel ${entered ? "" : "enter"}" role="dialog" aria-modal="true" aria-label="${esc(label)}"><div class="pbody" data-scroll>${body}</div><footer class="pfoot">${foot}</footer></section></div>`;

/* ---------- Ajustes ---------- */
const folderErrors = {
  sistema: ["C:\\Program Files\\Anime", "Es una carpeta de Windows y la app no escribe en ellas."],
  raiz: ["E:\\", "Es la raíz de un disco. Crea una carpeta dentro y elige esa, por ejemplo E:\\Anime."],
  permiso: ["D:\\Privado", "Windows no deja escribir en esa carpeta. Elige otra."],
};
function settings() {
  const missing = S.now?.stage === "carpeta";
  const err = S.folderError && folderErrors[S.folderError];
  const state = S.saving ? "Guardando" : S.on ? "Activado" : "Desactivado";
  const body = `<h2>Ajustes</h2>
    ${S.saveError ? `<div class="notice problem" role="alert"><p><strong>No pudimos guardar el cambio</strong>La API no respondió y esta PC sigue sin descargar. Inténtalo de nuevo.</p>${button("Reintentar", "toggle", "outline")}</div>` : ""}
    <section class="set"><div class="setrow"><div><h3 id="descarga">Esta PC descarga episodios</h3></div><button type="button" class="switch" role="switch" aria-checked="${S.on}" aria-labelledby="descarga" data-a="toggle" ${S.offline || S.saving ? "disabled" : ""}>${state}<i></i></button></div>
      <p>${S.offline ? "Sin conexión con la API no se puede cambiar." : S.on ? "Baja lo que salga desde que lo activaste, hoy a las 20:39. Si lo desactivas, la Descarga en curso se detiene, y al volver a activarlo cuenta desde ese momento." : `Baja lo que salga desde que lo actives, no lo anterior. ${S.folder ? "" : "Al activarlo te pedimos la carpeta."}`}</p></section>
    <section class="set"><div class="setrow"><div><h3>Carpeta raíz</h3><p class="folder">${S.folder ?? "Sin elegir"}</p>${missing ? '<p class="warn">No está. Si es un disco externo, conéctalo.</p>' : S.folder && S.free ? `<p>${S.free}</p>` : ""}</div>${button(S.folder ? "Cambiar carpeta" : "Elegir carpeta", "picker")}</div>
      ${err ? `<div class="notice problem" role="alert"><p><strong>No se puede usar ${err[0]}</strong>${err[1]}${S.folder ? ` Seguimos en ${S.folder}.` : ""}</p></div>` : ""}
      ${S.moved ? `<div class="notice" role="status"><p><strong>Carpeta raíz cambiada</strong>Lo que ya bajaste sigue en ${S.moved}: la app no mueve archivos. Esos Episodios saldrán como “No está en la carpeta” y no se bajarán solos otra vez.</p></div>` : ""}
      <p>La app crea una carpeta por Anime y nombra cada archivo con su número. Solo escribe aquí dentro y nunca borra nada.</p>
      <pre class="tree">${S.folder ?? "Tu carpeta"}
  Faro de Sal
    09.mp4
    10.mp4
  Kitsune Express Entregas de Medianoche
    01.mp4</pre></section>`;
  return side("Ajustes", body, button("Cerrar", "close", "quiet"));
}

/* ---------- Fuera de la app ---------- */
const picker = () => `<div class="veil system"><section class="window" role="dialog" aria-label="Selector de carpetas"><header>Elegir la Carpeta raíz</header><div><p>Aquí se abre el selector de carpetas de Windows. En el prototipo, elige una:</p>${[["D:\\Anime", "ok"], ["E:\\Series", "ok"], ["E:\\ (raíz de un disco)", "raiz"], ["C:\\Program Files\\Anime (carpeta de Windows)", "sistema"], ["D:\\Privado (sin permiso)", "permiso"], ["Cancelar", "no"]].map(([t, v]) => `<button type="button" data-a="folder:${v}:${v === "ok" ? t.replaceAll(":", "¦") : ""}">${t}</button>`).join("")}</div></section></div>`;
const logo = '<svg viewBox="0 0 100 100" aria-hidden="true"><rect width="100" height="100" rx="22.5" fill="#9AA8FF"/><g transform="translate(7 8.792) scale(3.583)" fill="none" stroke="#10132A" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10a4 4 0 0 1 4 -4h10a4 4 0 0 1 4 4v6a4 4 0 0 1 -4 4h-10a4 4 0 0 1 -4 -4v-6"/><path d="M8 3l2 3M16 3l-2 3M9 13v-2M15 11v2"/></g></svg>';
const toasts = () => `<div class="desktop"><p>Prototipo: así avisa el sistema. Al pulsar una se abre Descargas.</p>${[["Episodio descargado", "Faro de Sal, Episodio 11"], ["Descarga fallida", "Kitsune Express: Entregas de Medianoche, Episodio 5. Ningún Servidor de video dio un enlace."], ["No queda espacio en D:", "La cola espera. Libera espacio y sigue sola."], ["No encontramos la Carpeta raíz", "D:\\Anime no está. Si es un disco externo, conéctalo."]].map(([t, d]) => `<button type="button" class="toast" data-a="fromtoast">${logo}<span><small>rice-anime</small><strong>${t}</strong>${d}</span></button>`).join("")}</div>`;
const sheet = () => {
  const c = (n, state, cls = "") => `<span class="c ${state} ${cls}" data-n="${n}" style="--p:46%">${n}</span>`;
  const rows = [
    [c("09", "ok"), "Descargado", "Relleno: está en esta PC"],
    [c("11", "downloading"), "Bajando", "Se llena según avanza"],
    [c("12", "queued"), "En cola o Se descargará", "Solo el borde: todavía vacío"],
    [c("05", "failed"), "Falló", "Borde de aviso y esquina doblada"],
    [c("03", "missing"), "No está en la carpeta", "El relleno se quedó en rayas"],
    [c("22", "changed"), "El archivo cambió", "Relleno, con la esquina doblada"],
    [c("23", "cancelled"), "Cancelada", "Número tachado"],
    [c("02", "off"), "No se descarga", "Apagada: anterior al inicio o sin seguir"],
    [c("6.5", "special"), "Episodio especial", "Borde discontinuo"],
    [c("13", "upcoming"), "Aún no sale", "Borde punteado"],
    [c("09", "off", "start"), "Episodio de inicio", "Una barra, que se suma a cualquier estado"],
    [c("09", "ok", "start"), "Inicio y descargado", "Los dos a la vez, sin pelear por el color"],
  ];
  return `<div class="sheet"><h1>Casillas</h1><p>Una casilla es un sitio para un archivo: vacía mientras espera, se llena al bajar y queda rellena cuando el Episodio está en esta PC.</p><div class="block"><ul>${rows.map(([a, b, d]) => `<li>${a}<p><strong>${b}</strong>${d}</p></li>`).join("")}</ul></div></div>`;
};


/* ---------- Variantes: dónde vive Descargas ----------
   Tres variantes en la misma página, con #variante=A|B|C o las flechas del teclado. */
const variants = { A: "Pie y pantalla", B: "Tablero por Anime", C: "Columna fija" };
function variantState() { if (V === "C" && S.view === "descargas") { S.view = "viendo"; S.tab = "descargas"; } S.tab ??= "descargas"; }

/* A: lo propuesto. B y C no tienen pie. */
function dock() { return V === "A" ? dockA() : ""; }

/* B: la entrada está en la franja, a la derecha. */
function strip() {
  if (V !== "B" || S.view === "descargas") return stripA();
  let inside;
  if (S.loading) inside = "Cargando Descargas";
  else if (!S.on) inside = "Esta PC no descarga";
  else {
    const failed = records("failed").length;
    const i = S.now && nowInfo();
    inside = `${S.now ? cell(i.slug, i.n) : ""}<span data-live="${i ? "dock" : ""}" class="${i?.warn && !i.ask ? "warn" : ""}">${i ? i.dock : "Descargas al día"}</span>${failed ? `<span class="warn">${failed} ${failed === 1 ? "falló" : "fallaron"}</span>` : ""}`;
  }
  return stripA().replace(/<small>.*?<\/small>/, `<button type="button" class="striplink" data-a="${S.on ? "descargas" : "ajustes"}">${inside}</button>`);
}
/* B: una fila por Anime. No hay listas por estado: la casilla lo dice y al pulsarla se abre debajo. */
function boardB() {
  const slugs = Object.keys(animes).filter((slug) => S.dl[slug] || S.queue.some(([s]) => s === slug) || S.now?.slug === slug);
  const seen = (slug) => animes[slug].eps.filter((n) => !["off", "special"].includes(stateOf(slug, n)));
  const pickFirst = () => { for (const s of [S.now && nowInfo().warn ? "downloading" : "", "failed", "downloading", "missing", "changed", "ok"]) for (const slug of slugs) for (const n of seen(slug)) if (stateOf(slug, n) === s) return `${slug}/${n}`; };
  const chosen = S.board ?? pickFirst();
  if (!slugs.length) return null;
  const counts = (slug) => ["downloading", "queued", "failed", "missing", "changed"].map((s) => { const c = seen(slug).filter((n) => stateOf(slug, n) === s).length; const t = { downloading: "bajando", queued: "en cola", failed: c === 1 ? "falló" : "fallaron", missing: c === 1 ? "no está" : "no están", changed: c === 1 ? "cambió" : "cambiaron" }[s]; return c && `${c} ${t}`; }).filter(Boolean).join(", ") || "Al día";
  const rows = slugs.map((slug) => {
    const cells = seen(slug).map((n) => { const id = `${slug}/${n}`; return cell(slug, n, { tag: "button", start: n === S.follows[slug], cls: id === chosen ? "sel" : "", attrs: `type="button" data-a="board:${id}" aria-pressed="${id === chosen}"` }); }).join("");
    const [cs, cn] = (chosen ?? "").split("/");
    return `<div class="boardrow"><div><h2>${animes[slug].title}</h2>${counts(slug)}</div><div class="cells">${cells}</div>${cs === slug ? inspect(slug, Number(cn)) : ""}</div>`;
  });
  return `<div class="block board">${rows.join("")}</div><p class="legend">${[["ok", "Descargado"], ["downloading", "Bajando"], ["queued", "En cola"], ["failed", "Falló"], ["missing", "No está en la carpeta"], ["changed", "El archivo cambió"], ["cancelled", "Cancelada"]].map(([s, t]) => `<span>${swatch(s)}${t}</span>`).join("")}</p>`;
}
function downloads() {
  if (V !== "B" || S.loading || !S.on) return downloadsA();
  const board = boardB();
  if (!board) return downloadsA();
  const full = downloadsA();
  const head = full.slice(0, full.indexOf("</p>", full.indexOf('class="sub"')) + 4);
  return `${head}${S.offline ? '<div class="notice"><p>Lo que ya está en cola sigue bajando. “Reintentar” y “Volver a descargar” vuelven cuando haya conexión con la API.</p></div>' : ""}${board}`;
}

/* C: la columna derecha es Descargas. No hay otra pantalla. */
function aside() {
  if (V === "B" && S.view === "descargas") return "";
  if (V !== "C") return asideA();
  const failed = records("failed").length;
  const tabs = `<div class="tabs" role="tablist"><button type="button" role="tab" aria-selected="${S.tab === "descargas"}" data-a="tab:descargas">Descargas</button><button type="button" role="tab" aria-selected="${S.tab !== "descargas"}" data-a="tab:ultimos">Últimos agregados</button></div>`;
  if (S.tab !== "descargas") return asideA().replace("<h2>Últimos agregados</h2>", tabs);
  const body = downloadsA().replace(/<div class="head">.*?<\/div><\/div>/s, "").replace("Activar en Ajustes", "Activar");
  const sync = S.on && !S.loading ? `<button type="button" class="link" data-a="sync" ${S.offline || S.syncing ? "disabled" : ""}>Actualizar</button>` : "";
  return `<aside class="aside" data-scroll-c>${tabs}${body.replace("Ajustes</button><br>", `Ajustes</button> ${sync}<br>`)}</aside>`;
}


/* ---------- Pintar ---------- */
const root = document.getElementById("root");
function render() {
  variantState();
  document.documentElement.dataset.theme = theme;
  const focus = document.activeElement?.dataset?.a;
  const scroll = root.querySelector("[data-scroll]")?.scrollTop;
  const modal = S.slug || S.ajustes || S.picker;
  const main = S.query ? results() : S.view === "descargas" ? downloads() : watching();
  const side_ = root.querySelector("[data-scroll-c]")?.scrollTop;
  root.innerHTML = S.toasts ? toasts() : S.sheet ? sheet()
    : `<div class="app" ${modal ? "inert" : ""}>${header()}${strip()}<div class="columns v${V} ${V === "B" && S.view === "descargas" && !S.query ? "solo" : ""}"><main class="main">${main}</main>${aside()}</div>${dock()}</div>${S.ajustes ? settings() : S.slug ? detail() : ""}${S.picker ? picker() : ""}`;
  if (side_ && root.querySelector("[data-scroll-c]")) root.querySelector("[data-scroll-c]").scrollTop = side_;
  const panel = root.querySelector("[data-scroll]");
  if (panel && entered && scroll) panel.scrollTop = scroll;
  if (S.ajustes || S.slug) entered = true; else entered = false;
  if (focus) root.querySelector(`[data-a="${CSS.escape(focus)}"]`)?.focus({ preventScroll: true });
  const select = document.querySelector(".bar select");
  if (select) select.value = key;
}

/* ---------- Acciones ---------- */
function put(slug, n, record) { (S.dl[slug] ??= {})[n] = record; }
function next() {
  const [first] = S.queue.splice(0, 1);
  S.now = first && S.on ? { slug: first[0], n: first[1], stage: "enlace", server: 1, p: 0 } : null;
}
const acts = {
  theme() { theme = theme === "claro" ? "oscuro" : "claro"; },
  menu() { S.menu = !S.menu; },
  ajustes() { S.menu = false; S.ajustes = true; entered = false; },
  descargas() { S.view = "descargas"; S.query = ""; scrollTo(0, 0); },
  viendo() { S.view = "viendo"; S.query = ""; scrollTo(0, 0); },
  open(slug) { S.slug = slug; S.sel = undefined; S.picking = null; },
  close() { if (S.ajustes) { S.ajustes = false; S.folderError = null; S.moved = null; S.saveError = false; } else { S.slug = null; S.picking = null; } },
  sel(n) { S.sel = Number(n); },
  pick(n) { S.picking = Number(n); },
  nopick() { S.picking = null; },
  follow() { const { slug, picking } = S; S.follows = { [slug]: picking, ...S.follows }; if (S.on) for (const n of animes[slug].eps) if (n >= picking && !special(n) && !S.dl[slug]?.[n]) S.queue.push([slug, n]); S.picking = null; if (!S.now) next(); },
  unfollow() { delete S.follows[S.slug]; S.queue = S.queue.filter(([s]) => s !== S.slug); S.slug = null; },
  cancel() { put(S.now.slug, S.now.n, { s: "cancelled", when: "ahora" }); next(); },
  again(slug, n) { delete S.dl[slug][n]; S.queue.unshift([slug, Number(n)]); if (!S.now) next(); },
  verify() { S.verify = false; if (S.now?.stage === "verificacion") Object.assign(S.now, { stage: "enlace", server: 1 }); },
  resume() { Object.assign(S.now, { stage: "bajando" }); S.free = "84 GB libres"; },
  sync() { S.syncing = true; setTimeout(() => { S.syncing = false; S.synced = "ahora mismo"; render(); }, 1400); },
  picker() { S.picker = true; },
  folder(kind, path) {
    S.picker = false;
    if (kind === "no") { S.turning = false; return; }
    if (kind !== "ok") { S.folderError = kind; S.ajustes = true; return; }
    const before = S.folder;
    S.folder = path.replaceAll("¦", ":"); S.folderError = null; S.free = "84 GB libres";
    if (before && before !== S.folder) { S.moved = before; lose(); }
    if (S.now?.stage === "carpeta") S.now.stage = "bajando";
    if (S.turning) { S.turning = false; save(true); }
  },
  toggle() { S.saveError = false; if (!S.on && !S.folder) { S.turning = true; S.picker = true; } else save(!S.on); },
  fromtoast() { S.toasts = false; S.view = "descargas"; },
};
function save(on) { S.saving = true; setTimeout(() => { S.saving = false; S.on = on; if (!on) { S.now = null; S.queue = []; } render(); }, 900); }

document.addEventListener("click", (event) => {
  const target = event.target.closest("[data-a]");
  if (!target) { if (S.menu && !event.target.closest(".popover")) { S.menu = false; render(); } return; }
  const [name, ...args] = target.dataset.a.split(":");
  acts[name]?.(...args);
  render();
});
document.addEventListener("submit", (event) => { event.preventDefault(); S.query = new FormData(event.target).get("q").trim(); render(); });
document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  if (S.picker) acts.folder("no"); else if (S.menu) S.menu = false; else if (S.slug || S.ajustes) acts.close();
  render();
});

/* Avance de mentira: solo con la barra a la vista. */
let wait = 0;
function tick() {
  const n = S.now;
  if (!n || !S.on || S.toasts || S.sheet || S.loading) return;
  if (n.stage === "bajando" && n.p < 100) {
    n.p = Math.min(100, n.p + 1);
    const i = nowInfo();
    for (const el of root.querySelectorAll('[data-live="cell"]')) el.style.setProperty("--p", `${n.p}%`);
    for (const [k, v] of [["stage", i.stage], ["text", i.text], ["dock", i.dock]]) { const el = root.querySelector(`[data-live="${k}"]`); if (el) el.textContent = v; }
    return;
  }
  // Los escenarios que muestran una espera se quedan quietos.
  if (["05", "06", "07"].includes(key.slice(0, 2)) && !S.moving) return;
  if (++wait < 8) return;
  wait = 0;
  if (n.stage === "enlace") Object.assign(n, { stage: "bajando", p: 0 });
  else if (n.stage === "bajando") n.stage = "verificando";
  else if (n.stage === "verificando") { put(n.slug, n.n, { s: "ok", when: "ahora" }); S.moving = true; next(); }
  else return;
  render();
}

if (!clean) {
  document.body.classList.add("conbarra");
  const keys = Object.keys(scenarios);
  const bar = document.createElement("div");
  bar.className = "bar";
  bar.setAttribute("role", "toolbar");
  bar.setAttribute("aria-label", "Prototipo");
  bar.innerHTML = `<button type="button" aria-label="Escenario anterior">←</button><select aria-label="Escenario">${keys.map((k) => `<option value="${k}">${k.slice(0, 2)}. ${scenarios[k][0]}</option>`).join("")}</select><button type="button" aria-label="Escenario siguiente">→</button>`;
  const step = (by) => { load(keys[(keys.indexOf(key) + by + keys.length) % keys.length]); scrollTo(0, 0); render(); };
  bar.firstChild.onclick = () => step(-1);
  bar.lastChild.onclick = () => step(1);
  bar.children[1].onchange = (event) => { load(event.target.value); scrollTo(0, 0); render(); };
  document.body.append(bar);
  setInterval(tick, 250);
}
Object.assign(acts, { board(id) { S.board = id; }, tab(t) { S.tab = t; } });
if (!clean) {
  const vbar = document.createElement("div");
  vbar.className = "bar vbar"; vbar.setAttribute("role", "toolbar"); vbar.setAttribute("aria-label", "Variantes");
  vbar.innerHTML = '<button type="button" aria-label="Variante anterior">←</button><strong></strong><button type="button" aria-label="Variante siguiente">→</button>';
  const name = () => { vbar.children[1].textContent = `${V}. ${variants[V]}`; };
  const turn = (by) => { V = "ABC"[("ABC".indexOf(V) + by + 3) % 3]; load(key); scrollTo(0, 0); render(); name(); };
  vbar.firstChild.onclick = () => turn(-1);
  vbar.lastChild.onclick = () => turn(1);
  addEventListener("keydown", (e) => { if (e.target.closest?.("input, select, textarea")) return; if (e.key === "ArrowRight") turn(1); if (e.key === "ArrowLeft") turn(-1); });
  document.body.append(vbar);
  name();
}
load(key);
render();
