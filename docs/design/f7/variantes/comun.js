/* ===================== F7 =====================
   #e=<escenario>&tema=claro|oscuro&limpio=1, y en variantes.html también variante=A|B|C */
const LONG = "Reencarné como el Farero Más Débil del Reino, pero mi Luz Secreta Atrae a Todos los Dragones y Ahora la Princesa, la Bibliotecaria y el Rey Demonio Quieren Vivir en mi Torre Aunque Solo Tenga una Cama y Ninguna Intención de Salvar el Mundo";
const nuevo = (title, ink, text, eps = [1], more = {}) => ({ title, eps, when: "hoy, 20:39", ink, text, ...more });
Object.assign(animes, {
  "linterna-de-invierno": nuevo("La Linterna de Invierno", ["#7fb7d6", "#27405e", "#ffe2a8"], "Cada solsticio, una aldea enciende la misma linterna. Este año, por primera vez, alguien la apaga a propósito."),
  "sastre-de-nubes": nuevo("El Sastre de Nubes: Segunda Temporada", ["#c9b6e4", "#4b3b6b", "#fff1c9"], "El taller reabre tras la tormenta, con un aprendiz que le tiene miedo a las alturas.", [13]),
  "farero-debil": nuevo(LONG, ["#f2a65a", "#6b2737", "#ffe9b0"], "Un oficinista despierta en lo alto de un faro. No sabe pelear, pero su luz no se apaga nunca."),
  "orbita-baja": nuevo("Órbita Baja", ["#232a5c", "#0c102b", "#f76c5e"], "Dos basureras espaciales encuentran un satélite que todavía emite música.", [1, 2]),
  "ojos-de-cobre": nuevo("Ojos de Cobre: La Película", ["#d98c5f", "#3b2a2a", "#f7d9a8"], "Una relojera recorre el país para devolverle la vista a su autómata."),
  "tres-minutos": nuevo("Tres Minutos de Lluvia", ["#8aa6a3", "#2d4a4c", "#dfeee4"], "Siempre llueve tres minutos al día en el barrio, y siempre en el mismo patio.", [1, 2, 3], { blank: true }),
  "cartografa": nuevo("La Cartógrafa de los Sueños Ajenos", ["#e07a8b", "#442051", "#ffd98a"], "Dibuja mapas de lo que sueñan los demás para que no se pierdan al volver.", [1, 2]),
  "tranvia": nuevo("Último Tranvía a la Costa", ["#6fb1a0", "#1f3d46", "#ffcf8a"], "El conductor de la última línea recoge cada noche a los mismos cinco pasajeros."),
  "huerto": nuevo("El Huerto del Dragón Jubilado", ["#a8c66c", "#41602f", "#ffe08a"], "Después de seiscientos años de batallas, solo quiere que le crezcan los tomates.", [1, 2]),
});
animes["cero-gravedad"].when = "hoy, 20:39";
/** Del más nuevo al más antiguo, como los da la API. */
const TODOS = ["cero-gravedad", "sastre-de-nubes", "farero-debil", "linterna-de-invierno", "tres-minutos", "orbita-baja", "ojos-de-cobre", "cartografa", "tranvia", "huerto"];

/* ---------- Escenarios ---------- */
const states7 = {
  "01-inicio": ["Más de las que caben, al principio", {}],
  "02-en-medio": ["Tras pulsar la flecha: hay a los dos lados", { x7: 3 }],
  "03-al-final": ["Al final de la fila", { x7: 99 }],
  "04-caben-todas": ["Caben todas: sin flechas", { nuevos: ["cero-gravedad", "sastre-de-nubes", "linterna-de-invierno"] }],
  "05-una-sola": ["Una sola", { nuevos: ["cero-gravedad"] }],
  "06-titulo-largo-y-sin-caratula": ["Un título de más de 200 letras y una sin carátula", { nuevos: ["farero-debil", "tres-minutos", "orbita-baja"] }],
  "07-foco": ["El foco del teclado en una card", { focus7: "open:sastre-de-nubes" }],
  "08-saltar": ["El foco del teclado en Saltar a Estoy viendo", { focus7: "skip7" }],
  "09-no-me-interesa": ["No me interesa: se ofrece Deshacer", { gone7: ["sastre-de-nubes"] }],
  "10-varios-quitados": ["Varios quitados seguidos", { gone7: ["sastre-de-nubes", "farero-debil"] }],
  "11-quitado-el-ultimo": ["Se quitó el último: la sección espera", { nuevos: ["cero-gravedad"], gone7: ["cero-gravedad"] }],
  "12-no-se-pudo-quitar": ["No se pudo guardar No me interesa", { note7: ["discard", "sastre-de-nubes"], fail7: true }],
  "13-no-se-pudo-deshacer": ["No se pudo guardar Deshacer", { gone7: ["sastre-de-nubes"], note7: ["undo", "sastre-de-nubes"], fail7: true }],
  "14-sin-animes-nuevos": ["No hay ninguno, o carga, o falló: nada", { nuevos: [] }],
  "15-sin-conexion": ["Sin conexión con la API", { offline: true }],
  "16-con-verificacion": ["Con la franja pidiendo la verificación", { jk: "verifica", queue: [["faro-de-sal", 12]], wait: [["kitsune-express", 6, "verifica"], ["kitsune-express", 7, "verifica"]] }],
  "17-con-av1-caido": ["Con AnimeAV1 sin responder", { av1: "caido" }],
  "18-con-aviso-del-inicio": ["Con un aviso sobre Estoy viendo", { move: "fin" }],
  "19-detalle": ["Pulsar una card abre su Detalle", { slug: "sastre-de-nubes" }],
  "20-ya-lo-sigo": ["Al seguirlo sale de la sección", { follows: { "sastre-de-nubes": 13, ...base().follows }, queue: [...base().queue, ["sastre-de-nubes", 13]] }],
  "21-no-se-pudo-seguir": ["No se pudo seguir: vuelve a salir", { note7: ["follow", "sastre-de-nubes"] }],
  "22-con-una-busqueda": ["Con una búsqueda abierta no sale", { query: "mare" }],
  "23-en-descargas": ["En Descargas no sale", { view: "descargas" }],
  "24-ajustes": ["Ajustes: activado", { ajustes: true, foot7: true }],
  "25-ajustes-apagado": ["Ajustes: apagado", { ajustes: true, foot7: true, avisar: false }],
  "26-ajustes-sin-carpeta": ["Ajustes: sin Carpeta raíz y sin descargar", { ...off, ajustes: true }],
  "27-notificaciones": ["La notificación, con uno, dos y varios", { toast7: true }],
};
for (const k of Object.keys(states6)) delete states6[k];
Object.assign(states6, states7);
key = states6[params.get("e")] ? params.get("e") : "01-inicio";

const OFFER = 10000;
function load(next) {
  clearTimeout(offer7);
  loadF6(next);
  S = { nuevos: [...TODOS], gone7: [], x7: 0, note7: null, fail7: false, focus7: null, avisar: true, toast7: false, foot7: false, ...S };
  left7 = null;
  if (!clean && S.gone7.length) restart7();
}

/* ---------- Animes nuevos ---------- */
let offer7;
let left7 = null;
/** Los que se ven: sin los que ya sigue ni los que quitó. */
const vivos = () => S.nuevos.filter((s) => S.follows[s] === undefined && !S.gone7.includes(s));
/** En qué orden van, con el hueco de los que se acaban de quitar. */
const fila = () => S.nuevos.filter((s) => S.follows[s] === undefined);
const vista7 = () => !S.query && S.view === "viendo";
const chevron = (by) => `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${by < 0 ? "M15 5l-7 7 7 7" : "M9 5l7 7-7 7"}"/></svg>`;
const arrow = (by, cls = "") => `<button type="button" class="arrow7 ${cls}" data-go7="${by}" aria-label="${by < 0 ? "Animes nuevos anteriores" : "Animes nuevos siguientes"}" title="${by < 0 ? "Anteriores" : "Siguientes"}">${chevron(by)}</button>`;
const name7 = (slug) => `<span class="title7" title="${esc(animes[slug].title)}">${esc(animes[slug].title)}</span>`;
const offNet = () => (S.offline ? 'aria-disabled="true"' : "");

const notes7 = {
  discard: (t) => `No pudimos quitar “${t}” de los Animes nuevos. Inténtalo de nuevo.`,
  undo: (t) => `No pudimos deshacerlo: “${t}” sigue fuera de los Animes nuevos. Inténtalo de nuevo, o búscalo.`,
  follow: (t) => `No pudimos marcar “${t}” como “Estoy viendo”. Ábrelo e inténtalo de nuevo.`,
};
const top7 = () => (S.note7 ? `<div class="notice"><p role="alert">${notes7[S.note7[0]](esc(animes[S.note7[1]].title))}</p>${button("Entendido", "gotnote7")}</div>` : "");

/** Un solo plazo para todos: 10 s desde el último, sin contar mientras la mano está en la fila. */
const busy7 = () => { const el = root.querySelector(".row7"); return !!el && (el.matches(":hover") || !!el.querySelector(":focus-visible")); };
function restart7() {
  clearTimeout(offer7);
  if (!S.gone7.length) return;
  offer7 = setTimeout(() => { if (busy7()) return restart7(); end7(); render(); }, clean ? 1e9 : OFFER);
}
/** La card que ocupa el lugar de otra: la que va detrás o, si era la última, la de delante. */
const near7 = (slug) => { const at = S.nuevos.indexOf(slug); return [...S.nuevos.slice(at + 1), ...S.nuevos.slice(0, Math.max(at, 0)).reverse()].find((s) => vivos().includes(s)); };
/** Termina la oferta: los huecos se cierran. Si el foco estaba en uno, pasa a lo que ocupa su lugar. */
function end7() {
  const had = document.activeElement?.dataset?.a?.match(/^undo7:(.*)/)?.[1];
  if (had) { const to = near7(had); S.focus7 = to ? `open:${to}` : "skipmain7"; }
  clearTimeout(offer7); S.nuevos = S.nuevos.filter((s) => !S.gone7.includes(s)); S.gone7 = []; }
Object.assign(acts, {
  discard(slug) {
    if (S.offline) return;
    S.note7 = null;
    if (!S.gone7.includes(slug)) S.gone7.push(slug);
    S.focus7 = `undo7:${slug}`;
    restart7();
    if (S.fail7) setTimeout(() => { S.gone7 = S.gone7.filter((s) => s !== slug); S.note7 = ["discard", slug]; S.fail7 = false; S.focus7 = `discard:${slug}`; render(); }, 900);
  },
  undo7(slug) {
    if (S.offline) return;
    S.note7 = null;
    S.gone7 = S.gone7.filter((s) => s !== slug);
    S.focus7 = `discard:${slug}`;
    if (S.fail7) setTimeout(() => { S.gone7.push(slug); S.note7 = ["undo", slug]; S.fail7 = false; S.focus7 = `undo7:${slug}`; render(); restart7(); }, 900);
  },
  gotnote7() { S.note7 = null; },
  avisar() { S.avisar = !S.avisar; },
});
/** Al cerrar el Detalle el foco vuelve a la card que lo abrió o, si ya no está, a la que ocupa su lugar. */
let opener7 = null;
document.addEventListener("click", (event) => { const el = event.target.closest('[data-a^="open:"]'); if (el) opener7 = el.closest(".row7, .new7") ? el.dataset.a.slice(5) : null; }, true);
const closeF6 = acts.close;
acts.close = () => {
  const was = S.ajustes ? null : opener7;
  closeF6();
  if (!was || S.slug) return;
  const to = vivos().includes(was) ? was : near7(was);
  S.focus7 = to ? `open:${to}` : "skipmain7";
  opener7 = null;
};
// Salir del Inicio también termina la oferta.
for (const name of ["descargas", "dispositivos"]) { const was = acts[name]; acts[name] = () => { end7(); was(); }; }
document.addEventListener("submit", () => end7(), true);

/* ---------- Las flechas ---------- */
/** Adónde va la fila: si se pulsa otra vez antes de llegar, cuenta desde ahí. */
let goal7 = null;
function arrows7() {
  const row = root.querySelector(".row7");
  if (!row) return;
  const end = row.scrollWidth - row.clientWidth;
  for (const el of root.querySelectorAll("[data-go7]")) {
    el.hidden = end <= 1;
    const by = Number(el.dataset.go7);
    if (by < 0 ? row.scrollLeft <= 1 : row.scrollLeft >= end - 1) el.ariaDisabled = "true"; else el.removeAttribute("aria-disabled");
  }
  const skip = root.querySelector(".skip7");
  if (skip) skip.hidden = end <= 1;
}
const toMain7 = () => { const main = root.querySelector("main"); main.tabIndex = -1; main.style.outline = "none"; main.focus({ preventScroll: true }); };
function go7(by) {
  const row = root.querySelector(".row7");
  const card = row.firstElementChild;
  const step = card.offsetWidth + 12;
  const pad = Number.parseFloat(getComputedStyle(row).paddingLeft);
  const whole = Math.max(1, Math.floor((row.clientWidth - pad + 12) / step));
  const from = goal7 ?? row.scrollLeft;
  goal7 = Math.max(0, Math.min(row.scrollWidth - row.clientWidth, (Math.round(from / step) + by * whole) * step));
  row.scrollTo({ left: goal7 });
}
document.addEventListener("click", (event) => {
  const el = event.target.closest("[data-go7], .skip7");
  if (!el) return;
  event.stopImmediatePropagation();
  if (el.matches(".skip7")) return toMain7();
  if (el.ariaDisabled !== "true") go7(Number(el.dataset.go7));
}, true);
addEventListener("resize", () => arrows7());

/* ---------- Ajustes ---------- */
/** En el orden de ahora: la Carpeta raíz primero, y sin ella no se puede activar la descarga. */
function settings() {
  const [head, desc, boot, folder, update] = settingsF6().split(/(?=<section class="set")/);
  const text = S.avisar
    ? "Cuando salga alguno y la app esté en segundo plano, te lo dice una notificación. Solo vale para esta PC."
    : "Los sigues viendo en el Inicio. Si lo activas, avisará de los que salgan desde ese momento.";
  const avisar = `<section class="set" aria-labelledby="avisar7"><div class="setrow"><div><h3 id="avisar7">Avisar de Animes nuevos</h3></div><button type="button" class="switch" role="switch" aria-checked="${S.avisar}" aria-labelledby="avisar7" data-a="avisar">${S.avisar ? "Activado" : "Desactivado"}<i></i></button></div><p>${text}</p></section>`;
  const [root7, down7] = S.folder ? [folder, desc]
    : [folder.replace('class="b "', 'class="b primary"'), desc.replace(/data-a="toggle"/, 'data-a="toggle" disabled').replace(/<p>.*?<\/p>/, "<p>Para activarlo, elige antes la Carpeta raíz.</p>")];
  return head + root7 + down7 + boot + avisar + update;
}

/* ---------- La notificación ---------- */
/** Con uno, su nombre. Con varios, cuántos son y los dos más nuevos. */
function toast7(slugs) {
  const names = slugs.map((s) => esc(animes[s].title));
  if (slugs.length === 1) return ["Anime nuevo", names[0]];
  return [`${slugs.length} Animes nuevos`, slugs.length === 2 ? names.join(" y ") : `${names[0]}, ${names[1]} y ${slugs.length - 2} más`];
}
const toasts7 = () => `<div class="desktop"><p>Prototipo: así avisa el sistema, solo con la app en segundo plano. Una por Revisión como máximo.<br>Al pulsarla se abre la ventana en el Inicio, en “Estoy viendo”.</p>${[["cero-gravedad"], ["cero-gravedad", "orbita-baja"], ["cero-gravedad", "sastre-de-nubes", "linterna-de-invierno", "orbita-baja", "huerto"], ["farero-debil"]].map(toast7).map(([t, d]) => `<button type="button" class="toast" data-a="goto:01-inicio">${logo}<span><small>rice-anime</small><strong>${t}</strong><span class="many7">${d}</span></span></button>`).join("")}</div>`;

/* ---------- Pintar ---------- */
const A6 = views6.A;
delete views6.A;
/** Lo de F6 no cambia: solo se suma la sección, y su aviso sobre "Estoy viendo". */
const detail7 = () => {
  const { eps } = animes[S.slug] ?? { eps: [] };
  const html = A6.detail();
  // Con un solo Episodio, y con una temporada que no empieza en el 1.
  return eps.length === 1 ? html.replace("1 Episodios,", "1 Episodio,").replace(/Episodios del 1 al \d+\. E|Solo el Episodio 1\. E/, `Solo el Episodio ${eps[0]}. E`) : html;
};
const view7 = (more) => ({ ...A6, top: () => top7() + A6.top(), detail: detail7, ...more });
let first7 = true;
let painting7 = false;
function render() {
  if (S.toast7) { document.documentElement.dataset.theme = theme; root.innerHTML = toasts7(); sync6?.(); return; }
  const x = root.querySelector(".row7")?.scrollLeft;
  painting7 = true;
  renderF6();
  painting7 = false;
  const row = root.querySelector(".row7");
  if (row) {
    const step = row.firstElementChild ? row.firstElementChild.offsetWidth + 12 : 0;
    row.scrollTo({ left: x ?? S.x7 * step, behavior: "instant" });
    row.addEventListener("scroll", arrows7, { passive: true });
    row.addEventListener("scrollend", () => { goal7 = null; });
    // Con el teclado, la card entera queda a la vista: Chromium no mueve la fila si ya se ve un trozo.
    row.addEventListener("focusin", (event) => { if (event.target.matches(":focus-visible")) event.target.closest("li").scrollIntoView({ block: "nearest", inline: "nearest" }); });
    for (const type of ["mouseleave", "focusout"]) row.addEventListener(type, () => { if (!painting7) restart7(); });
    arrows7();
  }
  if (S.foot7 && S.ajustes) { S.foot7 = false; const p = root.querySelector("[data-scroll]"); p.scrollTop = p.scrollHeight; }
  if (S.focus7 === "skipmain7") { S.focus7 = null; toMain7(); }
  if (S.focus7) { const el = root.querySelector(`[data-a="${CSS.escape(S.focus7)}"], .${CSS.escape(S.focus7)}`); S.focus7 = null; el?.focus({ focusVisible: first7 ? true : undefined }); }
  first7 = false;
}
