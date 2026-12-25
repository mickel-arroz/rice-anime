/* ===================== F6 =====================
   #e=<escenario>&tema=claro|oscuro&limpio=1, y en variantes.html también variante=A|B|C */
const AV1 = "AnimeAV1";
const JK = "jkanime";
const other = (site) => (site === AV1 ? JK : AV1);
const NOW = "22:51";

/* ---------- Datos ---------- */
Object.assign(animes, {
  "mareas-de-neon": { title: "Mareas de Neón", eps: range(12), when: "3 nov, 19:20", ink: ["#8fb8ed", "#2a1d61", "#f7a35e"], text: "" },
  "cartero-de-las-mareas": { title: "El Cartero de las Mareas", eps: range(24), when: "12 jun, 20:00", ink: ["#f4a259", "#26323f", "#f2e8cf"], text: "" },
  "biblioteca-de-las-mareas": { title: "La Biblioteca de las Mareas", eps: range(10), when: "hoy, 19:12", ink: ["#7fd1c7", "#1f4a5b", "#ffe2a8"], text: "Una biblioteca se hunde un metro al año y su última bibliotecaria decide qué libros suben de planta." },
  "mil-mares-pelicula": { title: "Los Mil Mares: El Mapa Perdido", eps: range(1), when: "", ink: ["#f4a259", "#5b2a3e", "#f2e8cf"], text: "" },
  "mil-mares-24": { title: "Los Mil Mares", eps: range(24), when: "", ink: ["#8fb8ed", "#1d3461", "#ffd98a"], text: "" },
  "club-astronomia-av1": { title: "El Club de Astronomía", eps: range(12), when: "", ink: ["#8fb8ed", "#386641", "#ffd98a"], text: "" },
  "club-astronomia-24": { title: "Club de Astronomía: No Mira las Estrellas", eps: range(24), when: "", ink: ["#a7c957", "#26323f", "#f2e8cf"], text: "" },
});
/** Lo que da cada Sitio al buscar "mare". */
const found6 = { [AV1]: ["los-mil-mares", "mareas-de-neon", "cartero-de-las-mareas"], [JK]: ["biblioteca-de-las-mareas", "los-mil-mares", "cartero-de-las-mareas", "mareas-de-neon"] };
/** Las candidatas al elegir la Ficha: el Anime, su dirección en el Sitio y hasta qué Episodio llega. */
const candidates = {
  [JK]: [["los-mil-mares", "jkanime.net/los-mil-mares", 1124], ["mil-mares-24", "jkanime.net/los-mil-mares-2003", 24], ["mil-mares-pelicula", "jkanime.net/los-mil-mares-el-mapa-perdido", 1]],
  [AV1]: [["club-astronomia-24", "animeav1.com/media/club-de-astronomia-no-mira", 24], ["club-astronomia-av1", "animeav1.com/media/el-club-de-astronomia", 12]],
};

/* Las Fichas de cada Anime. `how`: sola, tuya. Sin Ficha: por qué. */
const auto = { how: "sola" };
const fichas6 = () => ({
  "faro-de-sal": { [AV1]: { ...auto }, [JK]: "sin-usar" },
  "kitsune-express": { [AV1]: { ...auto }, [JK]: { ...auto } },
  "los-mil-mares": { [AV1]: { ...auto }, [JK]: "dudosa" },
  "acero-y-ciruelo": { [AV1]: { ...auto }, [JK]: { ...auto } },
  "club-de-astronomia": { [AV1]: "no-esta", [JK]: { ...auto } },
  "biblioteca-de-las-mareas": { [AV1]: "no-esta", [JK]: { ...auto } },
});
const fichasOf = (slug) => S.fichas[slug] ?? { [AV1]: { ...auto }, [JK]: "sin-usar" };
const has = (slug, site) => typeof fichasOf(slug)[site] === "object";
const onlyJk = (slug) => fichasOf(slug)[AV1] === "no-esta" && has(slug, JK);
const tag6 = (slug) => (onlyJk(slug) ? '<span class="tag">Solo en jkanime</span>' : "");

/** De qué Sitio salió. Lo de antes de F6 es todo de jkanime. */
const cameFrom = (r) => (r.from ? `, de ${r.from[0]} con ${r.from[1]}` : "");
const okFrom = (site, server, when = "hoy, 20:44") => ({ s: "ok", when, from: [site, server] });

Object.assign(reasons, {
  enlace: { title: "Ningún Servidor de video dio un enlace", text: "Probamos 2 en AnimeAV1 y 5 en jkanime.", retry: true },
  jkanime: { title: "jkanime no respondió", text: "AnimeAV1 no tiene este Episodio, y jkanime puede estar caído.", retry: true },
  doblado: { title: "Solo está doblado", text: "AnimeAV1 lo tiene doblado y jkanime no lo tiene. La app solo baja la versión subtitulada.", retry: true },
});

/* ---------- Estado base y escenarios ---------- */
const base6 = () => ({
  av1: "bien", jk: "bien", rev: "libre", move: null, wait: [], from: null, searching: null,
  fichas: fichas6(), choose: null, removing: null, offer: null, late: null, tab: null, open6: false, toast6: false, restart: null, up: "aldia",
});
const waits = [["kitsune-express", 6, "verifica"], ["kitsune-express", 7, "verifica"], ["acero-y-ciruelo", 17, "verifica"], ["los-mil-mares", 1124, "elige"]];
const verif = waits.slice(0, 3);
const busyQ = { queue: [["faro-de-sal", 12], ["kitsune-express", 8]] };
const dlMares = (more) => ({ dl: { ...base().dl, "los-mil-mares": { 1120: { s: "ok", when: "20 dic, 22:02" }, 1121: { s: "ok", when: "20 dic, 22:08" }, 1122: { s: "ok", when: "21 dic, 22:01" }, 1123: okFrom(AV1, "MP4Upload", "ayer, 22:15"), ...more } } });
const apart = { ...busyQ, ...dlMares(), wait: waits, jk: "verifica" };
const choosing = { ...apart, jk: "bien", wait: waits.slice(3), slug: "los-mil-mares" };
const jkSearch = { query: "mare", tab: JK };
const mixed = { "faro-de-sal": { [AV1]: { ...auto }, [JK]: { how: "tuya" } } };
const faroDl = { ...base().dl, "faro-de-sal": { 9: okFrom(JK, "VOE", "hoy, 20:44"), 10: okFrom(JK, "VOE", "hoy, 20:47") } };
const states6 = {
  "01-inicio": ["Franja: Revisar ahora, disponible", {}],
  "02-todavia-no": ["Franja: Revisar ahora, todavía no", { rev: "espera" }],
  "03-revisando": ["Franja: revisando aquí", { rev: "aqui" }],
  "04-revisa-otro": ["Franja: revisa otro Dispositivo", { rev: "otro" }],
  "05-revision-terminada": ["Franja: Revisión recién terminada", { rev: "hecha" }],
  "06-no-se-pudo-revisar": ["Franja: no se pudo empezar", { rev: "error" }],
  "07-sin-conexion": ["Franja: sin conexión con la API", { offline: true }],
  "08-verificacion": ["Franja: jkanime pide la verificación y la cola sigue", { ...apart, ...dlMares({ 1124: okFrom(AV1, "MP4Upload", "ayer, 22:20") }), wait: verif }],
  "09-av1-no-responde": ["Franja: AnimeAV1 no responde", { av1: "caido" }],
  "10-av1-cambio": ["Franja: AnimeAV1 cambió su página", { av1: "cambio" }],
  "11-av1-verificacion": ["Franja: AnimeAV1 pide la verificación", { av1: "verifica" }],
  "12-respaldo-con-verificacion": ["Franja: AnimeAV1 caído y jkanime pide la verificación", { av1: "caido", jk: "verifica", queue: [], now: null, wait: [["faro-de-sal", 11], ["faro-de-sal", 12], ["kitsune-express", 6], ["kitsune-express", 7], ["kitsune-express", 8], ["acero-y-ciruelo", 17]].map((w) => [...w, "verifica"]) }],
  "13-ninguno-responde": ["Franja: no responde ningún Sitio", { av1: "caido", jk: "caido" }],
  "14-pasando-a-av1": ["Franja: los Animes pasan a AnimeAV1", { move: { n: 3, of: 12 } }],
  "15-ya-pasaron": ["Inicio: ya pasaron a AnimeAV1", { move: "fin" }],
  "16-busqueda": ["Búsqueda: ofrece jkanime", { query: "mare" }],
  "17-busqueda-vacia": ["Búsqueda: AnimeAV1 no lo tiene", { query: "biblioteca de las mareas" }],
  "18-buscando-en-jkanime": ["Búsqueda en jkanime: cargando", { ...jkSearch, searching: "cargando" }],
  "19-resultados-de-jkanime": ["Búsqueda en jkanime: resultados", jkSearch],
  "20-jkanime-pide-verificacion": ["Búsqueda en jkanime: pide la verificación", { ...jkSearch, searching: "verifica", jk: "verifica" }],
  "21-jkanime-no-respondio": ["Búsqueda en jkanime: no respondió", { ...jkSearch, searching: "caido" }],
  "22-busqueda-de-respaldo": ["Búsqueda con AnimeAV1 caído", { ...jkSearch, av1: "caido" }],
  "23-te-esperan": ["Descargas: dos causas, y otra Descarga avanza", { ...D, ...apart }],
  "24-solo-te-esperan": ["Descargas: ya solo quedan los que te esperan", { ...D, ...apart, now: null, queue: [] }],
  "25-respaldo-en-curso": ["Descargas: buscando el enlace en jkanime", { ...at("enlace", { site: JK, server: "MP4Upload", p: 0 }), ...busyQ }],
  "26-solo-doblado": ["Descargas: solo está doblado", { ...D, ...busyQ, dl: { ...base().dl, "kitsune-express": { 4: { s: "ok", when: "15 dic, 21:23" }, 5: { s: "failed", why: "doblado", when: "hoy, 20:51" } } } }],
  "27-poco-espacio": ["Descargas: menos de 10 GB libres", { ...at("espacio"), ...busyQ, free: "6,2 GB libres" }],
  "28-de-que-sitio": ["Detalle: de qué Sitio salió", { slug: "faro-de-sal", sel: 9, dl: { ...base().dl, "faro-de-sal": { 9: okFrom(AV1, "MP4Upload"), 10: okFrom(JK, "VOE", "hoy, 20:47") } } }],
  "29-detalle-te-espera": ["Detalle: un Episodio que te espera", { ...apart, slug: "los-mil-mares", sel: 1124 }],
  "30-solo-en-jkanime": ["Detalle: solo en jkanime", { slug: "biblioteca-de-las-mareas" }],
  "31-va-atrasado": ["Detalle: AnimeAV1 va atrasado", { slug: "kitsune-express", sel: 4, late: "busca" }],
  "32-atrasado-sin-ficha": ["Detalle: va atrasado y falta elegir la Ficha", { ...dlMares({ 1124: okFrom(AV1, "MP4Upload", "ayer, 22:20") }), slug: "los-mil-mares", sel: 1123, late: "elige" }],
  "33-fichas": ["Detalle: las Fichas", { slug: "faro-de-sal", dl: faroDl, fichas: { ...fichas6(), ...mixed }, open6: true }],
  "34-fichas-de-uno-solo": ["Detalle: Fichas de un Anime que solo está en jkanime", { slug: "club-de-astronomia", open6: true }],
  "35-fichas-sin-conexion": ["Detalle: Fichas sin conexión", { slug: "faro-de-sal", dl: faroDl, fichas: { ...fichas6(), ...mixed }, open6: true, offline: true }],
  "36-elegir-cargando": ["Elegir Ficha: buscando", { ...choosing, choose: { site: JK, state: "cargando" } }],
  "37-elegir-ficha": ["Elegir Ficha: las candidatas", { ...choosing, choose: { site: JK, pick: 0, read: true } }],
  "38-leyendo-la-elegida": ["Elegir Ficha: leyendo la elegida", { ...choosing, choose: { site: JK, pick: 0, read: false } }],
  "39-numeracion-distinta": ["Elegir Ficha: la numeración no cuadra", { ...choosing, choose: { site: JK, pick: 1, read: true } }],
  "40-elegir-con-verificacion": ["Elegir Ficha: jkanime pide la verificación", { ...apart, slug: "los-mil-mares", choose: { site: JK, state: "verifica" } }],
  "41-elegir-sin-candidatas": ["Elegir Ficha: sin resultados", { ...choosing, choose: { site: JK, state: "vacio" } }],
  "42-no-se-guardo": ["Elegir Ficha: no se pudo guardar", { ...choosing, choose: { site: JK, pick: 0, read: true, failed: true } }],
  "43-elegir-inicio-otra-vez": ["Elegir otra vez el Episodio de inicio", { slug: "club-de-astronomia", choose: { site: AV1, pick: 1, read: true }, restart: 12 }],
  "44-quitar-ficha": ["Quitar una Ficha", { slug: "faro-de-sal", dl: faroDl, fichas: { ...fichas6(), ...mixed }, open6: true, removing: JK }],
  "45-volver-a-descargar": ["Detalle: Episodios de la Ficha equivocada", { slug: "faro-de-sal", sel: 9, dl: faroDl, fichas: { ...fichas6(), "faro-de-sal": { [AV1]: { ...auto }, [JK]: "ninguna" } }, offer: { site: JK, eps: [9, 10] } }],
  "46-detalle-cargando": ["Detalle cargando", { slug: "faro-de-sal", loading: true }],
  "47-notificaciones": ["Notificaciones del sistema", { toast6: true }],
  "48-con-version-nueva": ["Franja: versión nueva y Revisar ahora", { up: "lista" }],
  "49-los-dos-piden-verificacion": ["Franja: los dos Sitios piden la verificación", { av1: "verifica", jk: "verifica" }],
};
let V = "A";
const views6 = {};
key = states6[params.get("e")] ? params.get("e") : "01-inicio";

function load(next) {
  key = next;
  S = { ...base(), ...f4base(), ver: "1.3.0", last: "hoy, 20:39", upp: 46, sys: "windows", ask: false, ...base6(), ...structuredClone(states6[key][1]) };
  // Un Anime que va atrasado no pudo tener un Episodio hoy.
  animes["kitsune-express"].when = S.late ? "14 dic, 20:39" : "hoy, 20:39";
  animes["los-mil-mares"].when = S.late ? "14 dic, 20:51" : "ayer, 20:51";
  entered = false;
  save6();
}
const save6 = () => { if (!clean) history.replaceState(null, "", `#${views6.B ? `variante=${V}&` : ""}e=${key}&tema=${theme}`); };

/* ---------- Lo que se dice: igual en todas ---------- */
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const down = () => S.av1 !== "bien";
const downWhy = () => ({ caido: "AnimeAV1 no responde", cambio: "AnimeAV1 cambió su página", verifica: "AnimeAV1 pide una verificación" })[S.av1];
const waitingFor = (cause) => S.wait.filter(([, , c]) => c === cause);
const list6 = (ns) => (ns.length > 3 ? `Del ${ns[0]} al ${ns.at(-1)}` : ns.length === 1 ? `El ${ns[0]}` : `El ${ns.slice(0, -1).join(", el ")} y el ${ns.at(-1)}`);
const bySlug = (rows) => Object.entries(Object.groupBy(rows, ([slug]) => slug));
const VERIFY = "jkanime pide una verificación";
const verifyText = () => {
  if (down()) return `${downWhy()}, así que sin ella no podemos buscar, revisar ni descargar.`;
  const n = waitingFor("verifica").length;
  if (!n) return "Hace falta para lo que solo está en jkanime. Lo demás sigue con AnimeAV1.";
  return `${n === 1 ? "1 Episodio la espera" : `${n} Episodios la esperan`}.${S.now || S.queue.length ? " Lo demás sigue bajando." : ""}`;
};
const chooseTitle = (slug) => `¿Cuál es ${animes[slug].title} en jkanime?`;
const chooseText = (slug) => { const ns = waitingFor("elige").filter(([s]) => s === slug).map(([, n]) => n); return `Hay varios parecidos y no queremos bajar otro Anime. Al elegirlo ${ns.length === 1 ? `sigue solo su Episodio ${ns[0]}` : `siguen solos sus ${ns.length} Episodios`}.`; };
const lateTitle = `${AV1} va atrasado con este Anime`;
const lateText = (slug) => `Esperábamos el Episodio ${last(slug) + 1} el 21 dic y todavía no lo tiene. ${S.late === "busca" ? "En cada Revisión lo buscamos también en jkanime." : "Elige cuál es en jkanime y lo buscamos también ahí."}`;
const offerTitle = () => `${plural(S.offer.eps.length, "Episodio salió", "Episodios salieron")} de la Ficha que ${S.offer.changed ? "cambiaste" : "quitaste"}`;
const offerText = () => `${list6(S.offer.eps)} ${S.offer.eps.length === 1 ? "puede" : "pueden"} ser de otro Anime. ${S.offer.eps.length === 1 ? "Al volver a descargarlo, el archivo se reemplaza" : "Al volver a descargarlos, cada archivo se reemplaza"} cuando el nuevo está entero.`;
const offerButtons = () => `${button("Dejarlos así", "keep", "quiet")}${button(S.offer.eps.length === 1 ? "Volver a descargarlo" : `Volver a descargar los ${S.offer.eps.length}`, "redo", "outline", net())}`;
const MOVED = ["Tus Animes ya usan AnimeAV1", "Pasaron 9 de 12, con su Episodio de inicio y su historial. Siguen con jkanime, como antes: El Club de Astronomía No Mira las Estrellas y 2 más."];

/** La Revisión: título, detalle y tono. */
function revision6() {
  const n = Object.keys(S.follows).length;
  return {
    libre: ["Próxima Revisión en 1 h 50 min"],
    espera: ["Próxima Revisión en 3 h 54 min"],
    aqui: [`Revisando ${down() ? JK : AV1}`, `2 de ${n} Animes`, "busy"],
    otro: ["Otro Dispositivo está revisando", "Cuando termine verás aquí lo nuevo.", "busy"],
    hecha: ["Revisión terminada", "La próxima es en 4 h."],
    error: ["No pudimos empezar la Revisión", "La API no respondió. Inténtalo de nuevo.", "problem"],
  }[S.rev];
}
const lastRev = () => `Última Revisión: ${{ espera: "Hoy, 22:45", hecha: `Hoy, ${NOW}` }[S.rev] ?? "Hoy, 20:41"}`;
/** Por qué no se puede revisar ahora, o `null`. */
const whyNot = () => (S.offline ? "Sin conexión no se puede revisar" : down() && S.jk === "verifica" ? "Antes, pasa la verificación" : { espera: "Podrás revisar desde las 23:00", hecha: "Podrás revisar desde las 23:06", aqui: "", otro: "Ya revisa otro Dispositivo" }[S.rev] ?? null);
const revButton = (kind = "") => `<button type="button" class="${kind}" data-a="revisar" aria-describedby="porque" ${whyNot() === null ? "" : 'aria-disabled="true"'}>${S.rev === "aqui" ? "Revisando" : "Revisar ahora"}</button>`;

/* ---------- Un Episodio ---------- */
const waitOf = (slug, n) => S.wait.find(([a, b]) => a === slug && b === n);
function stateOf(slug, n, start) { return waitOf(slug, n) && S.picking === null ? "apart" : stateOfF5(slug, n, start); }
function inspect(slug, n) {
  const w = n !== null && waitOf(slug, n);
  if (!w) return inspectF5(slug, n);
  const [title, text, act] = w[2] === "verifica" ? ["Espera la verificación de jkanime", "AnimeAV1 no lo tiene todavía. Al pasarla baja solo, y en cada Revisión miramos si ya salió ahí.", button("Pasar verificación", "verify", "outline")] : ["Espera que elijas la Ficha", "AnimeAV1 no lo tiene, y en jkanime hay varios Animes parecidos.", button("Elegir Ficha", `choose:${slug}:${JK}`, "outline", net())];
  return `<div class="inspect" role="status"><p><strong class="ask6">Episodio ${n}. ${title}</strong><span class="path">${text}</span></p>${act}</div>`;
}
function nowInfo() {
  const info = nowInfoF5();
  const { stage, site = AV1, server = "MP4Upload" } = S.now;
  if (stage === "enlace") return { ...info, text: `${site === JK ? "AnimeAV1 no lo dio. " : ""}Probamos ${typeof server === "number" ? "MP4Upload" : server} en ${site}. Cada Servidor de video puede tardar hasta 25 segundos.`, dock: `Buscando el enlace en ${site}` };
  if (stage === "bajando") return { ...info, text: `${info.text} De ${site}, con ${typeof server === "number" ? "MP4Upload" : server}.` };
  if (stage === "espacio") return { ...info, warn: "Queda poco espacio en D:", stage: "Faltan 3,8 GB para llegar a 10 GB libres", text: "Con menos no empezamos otra Descarga, para no llenarte el disco. Libera espacio y la cola sigue sola.", dock: "Queda poco espacio en D:" };
  return info;
}

/* ---------- Piezas comunes ---------- */
const header = () => headerF5().replaceAll("Buscar un Anime en jkanime", "Buscar un Anime");
function aside() { return down() && S.jk !== "caido" && !S.loading ? asideF5().replace("</h2>", '</h2><p class="from6">De jkanime, mientras AnimeAV1 no está disponible.</p>') : asideF5(); }
const site6 = (title, text, act = "", kind = "") => `<section class="site6 ${kind}" role="alert" aria-label="${title}"><h2>${title}</h2><p>${text}</p>${act}</section>`;
const verifyBox = (site) => site6(`${site} pide una verificación`, "Ábrela, resuélvela y volvemos aquí solos, sin que tengas que repetir nada.", button("Pasar verificación", "verify", "primary"), "needs");
const downBox = (site, act) => site6(`${site} no respondió`, "El Sitio puede estar caído o tu conexión puede estar fallando. Lo que sigues está guardado y no se pierde.", button("Reintentar", act, "outline"));
const note = (title, text, acts = "", kind = "") => `<div class="notice ${kind}" ${kind === "problem" ? 'role="alert"' : ""}><p>${title ? `<strong>${title}</strong>` : ""}${text}</p>${acts ? `<div class="acts6">${acts}</div>` : ""}</div>`;
const tiles = (slugs, mark = tag6) => `<ul class="results">${slugs.map((slug) => `<li><button type="button" class="result" data-a="open:${slug}">${poster(slug)}<span>${animes[slug].title}${S.follows[slug] !== undefined ? "<small>Estoy viendo</small>" : ""}${mark(slug)}</span></button></li>`).join("")}</ul>`;
const loadingTiles = (site) => `<p class="sr" role="status">Buscando en ${site}</p><div class="results" aria-busy="true">${range(6).map(() => skel("100%", 240, 8)).join("")}</div>`;
const plain = (t) => t.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
const hits = (site) => found6[site].filter((slug) => plain(animes[slug].title).includes(plain(S.query)));
const noHits = (site) => note("", `${site} no tiene ningún Anime con “${esc(S.query)}”. ${site === AV1 ? "Prueba con menos palabras, o búscalo en jkanime." : "Prueba con menos palabras."}`);
/** Una Ficha: hasta dónde llega, o por qué no hay. */
const rangeText = (n) => (n === 1 ? "Solo el Episodio 1" : `Episodios del 1 al ${n}`);
function fichaText(slug, site) {
  const f = fichasOf(slug)[site];
  if (typeof f === "object") return `${rangeText(f.last ?? last(slug))}. ${f.how === "tuya" ? "La elegiste tú." : "Emparejada sola."}`;
  return { "sin-usar": "Todavía no ha hecho falta. Si AnimeAV1 no tiene un Episodio, la buscamos solos.", dudosa: "Hay varias parecidas. Elige cuál es.", "no-esta": "No la encontramos. Este Anime sigue con jkanime.", ninguna: "Dijiste que no está aquí." }[f];
}
/** Lo que se sabe de la candidata elegida, frente a la Ficha que ya hay. */
function compared(slug, site) {
  const { pick, read } = S.choose;
  if (pick === undefined) return "";
  const n = candidates[site][pick][2];
  if (!read) return `<span class="read6" role="status"><span class="sr">Leyendo sus Episodios</span>${skel("220px", 14)}</span>`;
  const mine = last(slug);
  return Math.abs(n - mine) <= 2 ? `<span class="read6 fit" role="status">${rangeText(n)}${n === mine ? `, igual que en ${other(site)}` : `. En ${other(site)} llega al ${mine}`}.</span>` : `<span class="read6 warn" role="status">${rangeText(n)}. En ${other(site)} llega al ${mine}: puede ser otra temporada.</span>`;
}
/** Elegir otra vez el Episodio de inicio, porque la Ficha nueva llega a uno anterior. */
function restartPanel() {
  const { slug, restart: top, choose: { site } } = S;
  const at = S.start6 ?? top;
  const cells = range(top).map((n) => cell(slug, n, { tag: "button", state: n >= at ? "queued" : "off", start: n === at, cls: n === at ? "pick sel" : "pick", attrs: `type="button" data-a="start6:${n}" aria-pressed="${n === at}"` })).join("");
  const body = `<div class="phead"><span class="cover">${poster(candidates[site][S.choose.pick][0])}</span><div><h2>${animes[candidates[site][S.choose.pick][0]].title}</h2><p>La Ficha de ${site} llega al Episodio ${top}, y tú empiezas en el ${S.follows[slug]}. Nada cambia hasta que guardes.</p></div></div>
    <p class="ask">¿Desde qué Episodio lo descargamos ahora? Pulsa su casilla.</p>
    <section class="block" aria-label="Episodios"><p>${top} Episodios en ${site}</p><div class="cells">${cells}</div><p class="legend" aria-hidden="true"><span>${swatch("off start")}Episodio de inicio</span><span>${swatch("queued")}Se descargará</span></p></section>`;
  const count = top - at + 1;
  return side("Elegir otra vez el Episodio de inicio", body, `<p role="status">${count < 1 ? `Solo nuevos: nada de lo publicado, empieza en el ${at}` : `Descarga ${plural(count, "ya publicado", "ya publicados")} y los que salgan después`}. Lo que ya tienes no se repite.</p><div>${button("Volver", "norestart", "quiet")}${button(at > top ? "Desde el último" : "Solo nuevos", `start6:${at > top ? top : top + 1}`, "outline")}${button(`Guardar desde el ${at}`, "saverestart", "primary")}</div>`);
}
const removeDialog = () => {
  const site = S.removing;
  return `<div class="veil system"><section class="dialog"><div class="confirm" role="alertdialog" aria-label="¿Quitar la Ficha de ${site}?"><h2>¿Quitar la Ficha de ${site}?</h2><p>${site === JK ? `La app deja de buscar ahí los Episodios de ${animes[S.slug].title}, y no vuelve a emparejarla sola.` : `El nombre, la portada y los Episodios de ${animes[S.slug].title} pasan a salir de jkanime, y la app no vuelve a emparejarla sola.`} Tus archivos y tu historial se conservan.</p><p class="dim">Puedes elegir otra cuando quieras.</p><div>${button("Cancelar", "noremove")}${button("Quitar Ficha", "doremove", "danger")}</div></div></section></div>`;
};
const toasts6 = () => `<div class="desktop"><p>Prototipo: así avisa el sistema, solo con la ventana cerrada o detrás de otra.<br>La primera, una vez por verificación y no por Episodio: abre la verificación. La segunda, una vez por Anime: abre la elección de la Ficha.</p>${[["Hay que pasar la verificación de jkanime", "3 Episodios la esperan. Lo demás sigue bajando.", "08-verificacion"], ["Elige cuál es Los Mil Mares", "En jkanime hay varios parecidos, y su Episodio 1124 espera.", "37-elegir-ficha"]].map(([t, d, to]) => `<button type="button" class="toast" data-a="goto:${to}">${logo}<span><small>rice-anime</small><strong>${t}</strong>${d}</span></button>`).join("")}</div>`;
/** Las esperas ya no son de la Descarga en curso: nada de lo de abajo dice que la cola está parada. */
function noneLeft(html) {
  return S.now || S.queue.length || !S.wait.length ? html : html.replace(/<div class="notice"><p><strong>Al día<\/strong>.*?<\/div>/, "").replace("<strong>Al día</strong>", `<strong>${plural(S.wait.length, "Episodio te espera", "Episodios te esperan")}</strong>`).replace(/Lo último: [^<]*/, "No hay nada más en cola.");
}

/* ---------- Pintar ---------- */
const view6 = () => views6[V];
function render() {
  document.documentElement.dataset.theme = theme;
  const inStrip = !!document.activeElement?.closest?.(".strip");
  const was = document.activeElement?.dataset?.a ?? (document.activeElement === document.body ? S.was6 : undefined);
  S.was6 = was;
  const onTitle = document.activeElement?.matches?.("[data-h]");
  const old = root.querySelector("[data-scroll]")?.scrollTop;
  const oldTitle = root.querySelector(".panel")?.ariaLabel;
  const X = view6();
  const main = S.query ? X.results() : S.view === "dispositivos" ? devicesView() : S.view === "descargas" ? X.downloads() : X.watching();
  const panel6 = S.ajustes ? settings() : S.slug ? (S.restart ? restartPanel() : X.detail()) : "";
  const modal = panel6 || S.picker || S.ask;
  root.innerHTML = S.toast6 ? toasts6()
    : `<div class="app" ${modal ? "inert" : ""}>${header()}${X.strip()}<div class="columns"><main class="main">${X.top?.() ?? ""}${main}</main>${aside()}</div>${X.dock()}</div><div ${S.removing || S.picker || S.ask ? "inert" : ""}>${panel6}</div>${S.removing ? removeDialog() : ""}${S.ask ? `<div class="veil system"><section class="dialog"><div class="confirm" role="alertdialog" aria-label="${ASK}"><h2>${ASK}</h2><p>${askText()}</p><div>${askButtons()}</div></div></section></div>` : ""}${S.picker ? picker() : ""}`;
  const panel = root.querySelector("[data-scroll]");
  const same = panel?.closest(".panel")?.ariaLabel === oldTitle;
  if (panel) panel.scrollTop = entered && same ? old : 0;
  if (panel && !entered && S.open6) panel.querySelector("[data-fichas]")?.scrollIntoView({ block: "end" });
  entered = !!(S.ajustes || S.slug);
  // El foco vuelve a lo que se pulsó. Si ya no está, va a lo que ocupa su lugar.
  const find = (a) => [...root.querySelectorAll(`[data-a="${CSS.escape(a)}"]`)].find((el) => !el.closest("[inert]"));
  const target = S.removing ? find("noremove") : S.ask ? find("noask") : was && (find(was) ?? (panel ? root.querySelector(".panel [data-h], .pfoot button") : (!inStrip && root.querySelector(".main [data-h]")) || root.querySelector(".strip button")));
  (target || (onTitle ? root.querySelector(panel ? ".panel [data-h]" : ".main [data-h]") : null))?.focus({ preventScroll: true });
  sync6?.();
}
let sync6;

/* ---------- Acciones ---------- */
let timer6;
const later6 = (ms, run) => { clearTimeout(timer6); timer6 = setTimeout(() => { run(); render(); }, ms); };
const openF5 = acts.open;
const closeF5 = acts.close;
const requeue = (rows) => { S.wait = S.wait.filter((w) => !rows.includes(w)); S.queue.push(...rows.map(([s, n]) => [s, n])); if (!S.now) next(); };
const leave = (site, slug, changed) => { const eps = Object.entries(S.dl[slug] ?? {}).filter(([, r]) => r.s === "ok" && r.from?.[0] === site).map(([n]) => Number(n)); S.offer = eps.length ? { site, eps, changed } : null; };
Object.assign(acts, {
  revisar() {
    if (whyNot() !== null) return;
    S.rev = "aqui";
    later6(2600, () => { S.rev = "hecha"; });
  },
  verify() {
    if (S.av1 === "verifica") S.av1 = "bien"; else S.jk = "bien";
    if (["verifica"].includes(S.searching)) { S.searching = "cargando"; later6(1200, () => { S.searching = null; }); }
    if (S.choose?.state === "verifica") { S.choose.state = "cargando"; later6(1200, () => { S.choose = { site: S.choose.site }; }); }
    requeue(waitingFor("verifica"));
  },
  injk() { S.tab = JK; S.searching = "cargando"; later6(1200, () => { S.searching = S.jk === "verifica" ? "verifica" : null; }); },
  inav1() { S.tab = AV1; S.searching = null; },
  open(slug) { openF5(slug); S.choose = S.offer = S.late = S.restart = null; S.open6 = false; },
  close() { closeF5(); S.choose = S.offer = S.late = S.restart = null; S.open6 = false; },
  choose(slug, site) { S.slug = slug; S.start6 = undefined; S.choose = { site, state: "cargando" }; later6(1200, () => { S.choose = { site, ...(S.jk === "verifica" && site === JK ? { state: "verifica" } : {}) }; }); },
  nochoose() { S.choose = null; S.open6 = true; },
  // Pulsar una candidata, o llegar a ella con las flechas.
  cand(i) { Object.assign(S.choose, { pick: Number(i), read: false, failed: false }); later6(900, () => { S.choose.read = true; }); },
  use() {
    const { slug, choose: { site, pick } } = S;
    const top = candidates[site][pick][2];
    if (S.follows[slug] > top) { S.restart = top; return; }
    acts.saveficha();
  },
  saveficha() {
    const { slug, choose: { site, pick } } = S;
    S.choose.saving = true;
    later6(900, () => {
      if (has(slug, site)) leave(site, slug, true);
      S.fichas[slug] = { ...fichasOf(slug), [site]: { how: "tuya", last: candidates[site][pick][2] } };
      S.choose = S.restart = null; S.open6 = true;
      requeue(waitingFor("elige").filter(([s]) => s === slug));
    });
  },
  none() { const { slug, choose: { site } } = S; if (has(slug, site)) leave(site, slug, true); S.fichas[slug] = { ...fichasOf(slug), [site]: "ninguna" }; requeue(waitingFor("elige").filter(([s]) => s === slug)); S.choose = null; S.open6 = true; },
  start6(n) { S.start6 = Number(n); },
  norestart() { S.restart = null; },
  saverestart() { S.follows[S.slug] = S.start6 ?? S.restart; acts.saveficha(); },
  remove(site) { S.removing = site; },
  noremove() { S.was6 = `remove:${S.removing}`; document.activeElement.blur(); S.removing = null; },
  doremove() { const { slug, removing: site } = S; leave(site, slug, false); S.fichas[slug] = { ...fichasOf(slug), [site]: "ninguna" }; S.removing = null; },
  keep() { S.offer = null; },
  redo() { const eps = S.offer.eps; S.offer = null; enqueue(S.slug, eps); },
  gotmove() { S.move = null; },
  viendo() { S.view = "viendo"; S.query = ""; S.tab = null; S.searching = null; scrollTo(0, 0); },
  goto(k) { load(k); },
  open6() { S.open6 = !S.open6; },
});
document.addEventListener("submit", (event) => {
  if (event.target.matches("[data-cands]")) { event.preventDefault(); event.stopImmediatePropagation(); acts.choose(S.slug, S.choose.site); render(); return; }
  S.tab = down() ? JK : null; S.searching = null; S.view = "viendo";
}, true);
document.addEventListener("keydown", (event) => { if (event.key === "Escape" && S.removing) { event.stopImmediatePropagation(); acts.noremove(); render(); } }, true);
