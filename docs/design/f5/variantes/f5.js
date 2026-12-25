/* ===================== F5 =====================
   #variante=A|B|C&e=<estado>&lugar=inicio|ajustes|menu&tema=claro|oscuro&limpio=1 */
const variants = { A: "En la franja", B: "En tu cuenta", C: "En la columna" };
let V = variants[params.get("variante")] ? params.get("variante") : "A";
let place = ["inicio", "ajustes", "menu"].includes(params.get("lugar")) ? params.get("lugar") : "ajustes";
const NEW = "1.4.0";

const mac = { sys: "mac", folder: "/Users/ana/Anime" };
const deb = { sys: "deb", folder: "/home/ana/Anime" };
const states = {
  "01-al-dia": ["Al día", { up: "aldia" }],
  "02-buscando": ["Buscando", { up: "buscando" }],
  "03-descargando": ["Descargando", { up: "bajando" }],
  "04-lista": ["Lista para reiniciar", { up: "lista", ...idle }],
  "05-con-descarga": ["Reiniciar con una Descarga en curso", { up: "lista", ask: true }],
  "06-reiniciando": ["Reiniciando", { up: "reiniciando" }],
  "07-nueva-macos": ["Versión nueva, en macOS", { up: "nueva", ...mac }],
  "08-nueva-deb": ["Versión nueva, con el .deb", { up: "nueva", ...deb }],
  "09-sin-conexion": ["Error de red al buscar", { up: "error" }],
  "10-no-se-descargo": ["Error de red al descargar", { up: "errorbajar" }],
  "11-nunca": ["Nunca se ha buscado", { up: "nunca", last: null }],
  "12-sin-instalar": ["App sin instalar (desarrollo)", { up: "dev", last: null }],
  "13-con-verificacion": ["Lista, y jkanime pide verificación", { up: "lista", verify: true, now: { slug: "faro-de-sal", n: 11, stage: "verificacion", p: 46 } }],
  "14-notificacion": ["Notificación del sistema", { up: "lista", toast5: true }],
};
key = states[params.get("e")] ? params.get("e") : "04-lista";

function load(next) {
  key = next;
  S = { ...base(), ...f4base(), ver: "1.3.0", last: "hoy, 20:39", upp: 46, sys: "windows", ask: false, later: false, ...structuredClone(states[key][1]) };
  if (place === "menu" && V !== "B") place = "inicio";
  S.ajustes = place === "ajustes";
  S.menu = place === "menu";
  // En B, el permiso se pide dentro de Ajustes.
  if (V === "B" && S.ask) { S.ajustes = true; S.menu = false; }
  entered = false;
  save5();
}
const save5 = () => { if (!clean) history.replaceState(null, "", `#variante=${V}&e=${key}&lugar=${place}&tema=${theme}`); };

/* ---------- Lo que se dice: igual en las tres ---------- */
const RETRY = "Revisa tu conexión a internet. La app lo intenta otra vez al abrirse, o en 24 horas.";
const says = () => ({
  aldia: ["Al día", `Se buscó ${S.last}. La app busca sola al abrirse y cada 24 horas.`],
  buscando: ["Buscando actualizaciones", S.last ? `La última vez fue ${S.last}.` : "Es la primera vez que se busca."],
  bajando: [`Descargando la versión ${NEW}`, `<span data-upp>${S.upp}</span>&nbsp;% de 112 MB. Puedes seguir usando la app.`],
  lista: [`La versión ${NEW} está lista`, "Reinicia la app para usarla."],
  reiniciando: ["Reiniciando para actualizar", `La app se cierra y vuelve a abrirse sola en la versión ${NEW}.`],
  nueva: [`Hay una versión nueva: ${NEW}`, S.sys === "mac" ? "En macOS se instala a mano: bájala de la página de descarga y reemplaza la app." : "El paquete .deb se instala a mano: bájalo de la página de descarga y ábrelo."],
  error: ["No pudimos buscar actualizaciones", RETRY],
  errorbajar: [`No pudimos descargar la versión ${NEW}`, RETRY],
  nunca: ["Todavía no se ha buscado", "La app busca sola al abrirse y cada 24 horas."],
  dev: ["Esta copia no se actualiza", "Corre desde el código fuente. Solo la app instalada busca actualizaciones."],
})[S.up];
const failed5 = () => S.up.startsWith("error");
/** Lo único que se anuncia fuera de Ajustes. */
const news = () => ["lista", "nueva", "reiniciando"].includes(S.up);
const version = () => (S.up === "dev" ? "Versión de desarrollo" : `Versión ${S.ver}`);
const act5 = (kind = "outline") => S.up === "lista" ? button("Reiniciar para actualizar", "restart", kind) : S.up === "nueva" ? button("Abrir página de descarga", "page", kind) : "";
const check = (kind = "") => button("Buscar actualizaciones", "check", kind, ["buscando", "bajando", "reiniciando", "dev"].includes(S.up) ? "disabled" : "");
const progress = () => (S.up === "bajando" ? `<span class="bar5" role="progressbar" aria-label="Descargando la versión ${NEW}" aria-valuenow="${S.upp}" style="--p:${S.upp}%"><i></i></span>` : "");
const ASK = "¿Reiniciar ahora?";
const askText = () => S.now ? `Está bajando ${animes[S.now.slug].title}, Episodio ${S.now.n}, y va por el <span data-askp>${S.now.p}</span>&nbsp;%. Se detiene al cerrar la app y se retoma cuando vuelva a abrirse, aunque puede que empiece de cero.` : "No hay ninguna Descarga en curso.";
const askButtons = () => `${button("Ahora no", "noask")}${button("Reiniciar ahora", "dorestart", "outline")}`;

/* ---------- Ajustes ---------- */
/** A: una tarjeta más, al final, con la forma de Carpeta raíz. */
function cardA() {
  const [title, text] = says();
  return `<section class="set" aria-labelledby="up5"><div class="setrow"><div><h3 id="up5">Actualizaciones</h3><p class="folder">${version()}</p></div>${check()}</div>
    <p class="now5 ${failed5() ? "warn" : ""}" role="${failed5() ? "alert" : "status"}">${title}</p>${progress()}<p>${text}</p>${act5() ? `<div class="acts5">${act5()}</div>` : ""}</section>`;
}
/** B: arriba del todo, la versión instalada y la nueva como casillas. */
function cardB() {
  const [title, text] = says();
  const box = (n, state, label, more = "") => `<li><span class="c ${state}" data-n="${n}" ${more}>${n}</span>${label}</li>`;
  const second = {
    buscando: box("?", "upcoming working", "Buscando"),
    bajando: box(NEW, "downloading", "Bajando", `style="--p:${S.upp}%"`),
    lista: box(NEW, "ok", "Lista"),
    reiniciando: box(NEW, "ok working", "Instalando"),
    nueva: box(NEW, "queued", "Disponible"),
    errorbajar: box(NEW, "failed", "No bajó"),
  }[S.up] ?? "";
  const body = S.ask
    ? `<div class="ask5" role="alertdialog" aria-label="${ASK}"><h4>${ASK}</h4><p>${askText()}</p><div class="acts5">${askButtons()}</div></div>`
    : `<div class="acts5">${act5()}${check()}</div>`;
  return `<section class="set" aria-labelledby="up5"><h3 id="up5">Versión de rice-anime</h3><div class="vers"><ol>${box(S.up === "dev" ? "dev" : S.ver, "ok", S.up === "dev" ? "Sin instalar" : "Instalada")}${second}</ol><div><p class="now5 ${failed5() ? "warn" : ""}" role="${failed5() ? "alert" : "status"}">${title}</p><p>${text}</p></div></div>${body}</section>`;
}
/** C: en el pie del panel, siempre a la vista. */
function footC() {
  const [title, text] = says();
  const close = button("Cerrar", "close", "quiet");
  if (S.ask) return `<p role="alertdialog" aria-label="${ASK}"><strong>${ASK}</strong>${askText()}</p><div class="acts5">${askButtons()}<span class="gap5"></span>${close}</div>`;
  const plain = ["aldia", "nunca", "buscando"].includes(S.up);
  const short = { aldia: `Al día. Se buscó ${S.last}`, nunca: "Todavía no se ha buscado", buscando: "Buscando" }[S.up];
  return `${plain ? "" : `<p role="${failed5() ? "alert" : "status"}"><strong class="${failed5() ? "warn" : ""}">${title}</strong><span class="dim">${text}</span></p><span class="ver5">${version()}</span>${progress()}`}
    ${plain ? `<span class="foot5"><strong>${version()}</strong><span class="dim" role="status">${short}</span></span>` : ""}<div class="acts5">${check()}${act5()}<span class="gap5"></span>${close}</div>`;
}
function settings() {
  let html = settingsF4();
  if (S.sys === "mac") html = html.replace("en la bandeja del sistema", "en la barra de menús");
  if (V === "A") return html.replace("</pre></section>", () => `</pre></section>${cardA()}`);
  if (V === "B") return html.replace("<h2>Ajustes</h2>", () => `<h2>Ajustes</h2>${cardB()}`);
  return html.replace(/<footer class="pfoot">.*?<\/footer>/s, () => `<footer class="pfoot">${footC()}</footer>`);
}

/* ---------- Fuera de Ajustes ---------- */
/** A: cede ante la API, la verificación y jkanime; gana a "Próxima Revisión". */
function strip() {
  if (V !== "A" || !news() || S.offline || S.verify) return stripF4();
  const [title, text] = says();
  const act = act5("").replace('class="b "', "");
  return `<div class="strip ${S.up === "reiniciando" ? "busy" : "update"}"><span class="mark"></span><p role="status"><strong>${title}</strong><span>${text}</span></p>${act}<small>Última Revisión: Hoy, 20:41</small></div>`;
}
/** B: una marca en el avatar y, dentro, lo primero del menú. */
function header() {
  let html = headerF4();
  if (S.sys !== "windows") html = html.replace("Descarga en D:\\Anime", `Descarga en ${S.folder}`);
  if (V !== "B" || !news()) return html;
  const [title, text] = says();
  html = html.replace('aria-label="Tu cuenta y este Dispositivo">AP', `aria-label="Tu cuenta y este Dispositivo. ${title}">AP<span class="badge" aria-hidden="true"></span>`);
  return html.replace('<div class="popover">', `<div class="popover"><div class="up5"><p><strong>${title}</strong><span>${text}</span></p>${act5()}</div><hr>`);
}
/** C: un aviso encima de la columna. "Más tarde" lo quita hasta que se vuelva a abrir la app. */
function noticeC() {
  if (V !== "C" || !news() || S.later) return "";
  const [title, text] = says();
  if (S.ask && !S.ajustes) return `<div class="notice" role="alertdialog" aria-label="${ASK}"><p><strong>${ASK}</strong>${askText()}</p><div class="acts5">${askButtons()}</div></div>`;
  return `<div class="notice"><p role="status"><strong>${title}</strong>${text}</p>${act5() ? `<div class="acts5">${button("Más tarde", "later", "quiet")}${act5()}</div>` : ""}</div>`;
}
const toast5 = () => `<div class="desktop"><p>Prototipo: así avisa el sistema. Una vez por versión, y solo con la ventana cerrada o detrás de otra.<br>Al pulsarla se abre la app; nunca reinicia sola. La primera es de Windows y AppImage; la segunda, de macOS y .deb.</p>${[[`rice-anime ${NEW} está lista`, "Reinicia la app cuando quieras. Las Descargas se retoman después."], [`Hay una versión nueva: rice-anime ${NEW}`, "Bájala de la página de descarga."]].map(([t, d], i) => `<button type="button" class="toast" data-a="fromtoast5:${i}">${logo}<span><small>rice-anime</small><strong>${t}</strong>${d}</span></button>`).join("")}</div>`;

/* ---------- Pintar ---------- */
function render() {
  document.documentElement.dataset.theme = theme;
  const focus = document.activeElement?.dataset?.a;
  const old = root.querySelector("[data-scroll]")?.scrollTop;
  const dialog = V === "A" && S.ask;
  const unlink = S.unlinking && S.pcs.find((p) => p.id === S.unlinking);
  const main = S.query ? results() : S.view === "dispositivos" ? devicesView() : S.view === "descargas" ? downloads() : watching();
  const modal = S.ajustes || S.slug || S.picker || dialog || unlink;
  root.innerHTML = S.toast5 ? toast5()
    : `<div class="app" ${modal ? "inert" : ""}>${header()}${strip()}<div class="columns"><main class="main">${noticeC()}${main}</main>${aside()}</div>${dock()}</div><div ${dialog ? "inert" : ""}>${S.ajustes ? settings() : S.slug ? detail() : ""}</div>${dialog ? `<div class="veil system"><section class="dialog"><div class="confirm" role="alertdialog" aria-label="${ASK}"><h2>${ASK}</h2><p>${askText()}</p><div>${askButtons()}</div></div></section></div>` : ""}${unlink ? `<div class="veil system"><section class="dialog">${confirmBox(unlink)}</section></div>` : ""}${S.picker ? picker() : ""}`;
  const panel = root.querySelector("[data-scroll]");
  // En A la tarjeta es la última: el prototipo baja solo hasta ella. En la app habría que desplazarse.
  if (panel) panel.scrollTop = entered ? old : V === "A" && S.ajustes ? panel.scrollHeight : 0;
  entered = !!(S.ajustes || S.slug);
  // Al pedir permiso, el foco va a "Ahora no"; al cancelar, vuelve al botón. Lo que está detrás no cuenta.
  const target = S.ask && focus === "restart" ? "noask" : !S.ask && focus === "noask" ? "restart" : focus;
  if (target) [...root.querySelectorAll(`[data-a="${CSS.escape(target)}"]`)].find((el) => !el.closest("[inert]"))?.focus({ preventScroll: true });
  for (const el of document.querySelectorAll("[data-bar]")) el.ariaPressed = String([V, place].includes(el.dataset.bar));
  const select = document.querySelector(".bar select");
  if (select) { select.value = key; document.querySelector('[data-bar="menu"]').hidden = V !== "B"; }
}

/* ---------- Acciones ---------- */
let timer;
const later5 = (ms, run) => { clearTimeout(timer); timer = setTimeout(() => { run(); render(); }, ms); };
Object.assign(acts, {
  check() {
    const was = S.up;
    S.up = "buscando"; S.later = false;
    later5(1600, () => {
      S.last = "ahora mismo";
      if (was === "nueva" || was === "lista") S.up = was;
      else if (S.ver === NEW || was === "error") S.up = "aldia";
      else { S.up = "bajando"; S.upp = 0; }
    });
  },
  // Pulsar el botón ya es dar permiso; con una Descarga en curso se explica antes qué le pasa.
  restart() {
    if (!S.now) return acts.dorestart();
    S.ask = true;
    if (V === "B") { S.menu = false; if (!S.ajustes) { S.ajustes = true; entered = false; } }
  },
  noask() { S.ask = false; },
  dorestart() {
    S.ask = false; S.up = "reiniciando";
    later5(3000, () => { S.up = "aldia"; S.ver = NEW; S.last = "ahora mismo"; S.ajustes = S.menu = false; if (S.now) S.now.resumed = true; });
  },
  page() { S.menu = false; },
  later() { S.later = true; },
  fromtoast5(i) { load(i === "1" ? "07-nueva-macos" : "04-lista"); S.ajustes = false; },
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && S.ask) { event.stopImmediatePropagation(); S.ask = false; render(); }
}, true);

/* ---------- Barra del prototipo ---------- */
if (!clean) {
  document.body.classList.add("conbarra");
  const keys = Object.keys(states);
  const bar = document.createElement("div");
  bar.className = "bar";
  const pick = (id, text) => `<button type="button" class="txt" data-bar="${id}">${text}</button>`;
  bar.innerHTML = `${Object.entries(variants).map(([id, name]) => pick(id, `${id}<span class="long">, ${name.toLowerCase()}</span>`)).join("")}<hr><button type="button" data-step="-1" aria-label="Estado anterior">‹</button><select aria-label="Estado">${keys.map((k) => `<option value="${k}">${k.slice(0, 2)}. ${states[k][0]}</option>`).join("")}</select><button type="button" data-step="1" aria-label="Estado siguiente">›</button><hr>${pick("inicio", "Inicio")}${pick("menu", "Menú")}${pick("ajustes", "Ajustes")}`;
  const go = (k) => { clearTimeout(timer); load(k); scrollTo(0, 0); render(); };
  bar.addEventListener("click", (event) => {
    const target = event.target.closest("button");
    if (!target) return;
    event.stopPropagation();
    const { bar: id, step } = target.dataset;
    if (step) return go(keys[(keys.indexOf(key) + Number(step) + keys.length) % keys.length]);
    if (variants[id]) V = id; else place = id;
    go(key);
  });
  bar.querySelector("select").onchange = (event) => go(event.target.value);
  document.body.append(bar);
  document.addEventListener("keydown", (event) => {
    const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!by || event.target.matches("input, select")) return;
    const ids = Object.keys(variants);
    V = ids[(ids.indexOf(V) + by + ids.length) % ids.length];
    go(key);
  });
  setInterval(() => {
    if (S.up !== "reiniciando") tick();
    const p = root.querySelector("[data-askp]");
    if (p && S.now) p.textContent = S.now.p;
    if (S.up !== "bajando") return;
    S.upp += 1;
    if (S.upp >= 100) { S.up = "lista"; return render(); }
    for (const el of root.querySelectorAll("[data-upp]")) el.textContent = S.upp;
    for (const el of root.querySelectorAll(".bar5, .vers .downloading")) el.style.setProperty("--p", `${S.upp}%`);
    root.querySelector(".bar5")?.setAttribute("aria-valuenow", S.upp);
  }, 250);
}
load(key);
render();
