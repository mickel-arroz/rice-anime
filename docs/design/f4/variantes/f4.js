/* ===================== F4 =====================
   #variante=A|B|C&e=<escenario>&tema=claro|oscuro&limpio=1 */
const variants = { A: "Marcas en la casilla", B: "Tabla por Episodio", C: "Cambiar de Dispositivo" };
let V = variants[params.get("variante")] ? params.get("variante") : "A";

const okAll = (...ns) => Object.fromEntries(ns.map((n) => [n, { s: "ok", when: "hoy, 18:20" }]));
const f4base = () => ({
  pcs: [
    { id: "estudio", name: "PC del estudio", os: "Windows", me: true, active: true, seen: "Ahora" },
    { id: "laptop", name: "Laptop", os: "macOS", active: true, seen: "Hoy, 18:20", on: true },
    { id: "cuarto", name: "PC del cuarto", os: "Linux", active: false, seen: "14 dic, 22:10", on: false },
  ],
  there: {
    laptop: { "faro-de-sal": okAll(7, 8, 9, 10, 11, 12), "kitsune-express": okAll(1, 2, 3, 4, 5, 6, 7, 8), "los-mil-mares": okAll(1118, 1119, 1120, 1121, 1122, 1122.5, 1123, 1124), "acero-y-ciruelo": okAll(15, 16, 17), "invierno-en-el-anden-7": okAll(9, 10, 11) },
    cuarto: { "faro-de-sal": { 9: { s: "ok", when: "13 dic, 21:40" }, 10: { s: "failed", when: "14 dic, 22:01" } }, "los-mil-mares": okAll(1120, 1121) },
  },
  editing: null, unlinking: null, opened: null, tab: "estudio", login: false, notice: null, tray: null, boot: false, noTray: false,
});
const quiet = { now: null, queue: [] };
const manual = { ...off, ...quiet, dl: {}, folder: "D:\\Anime" };

const f4scenarios = {
  "01-dispositivos": ["Dispositivos", { devices: true }],
  "02-renombrar": ["Dispositivos: renombrar", { devices: true, editing: "laptop", opened: "laptop" }],
  "03-desvincular": ["Dispositivos: confirmar desvincular", { devices: true, unlinking: "cuarto", opened: "cuarto" }],
  "04-solo-esta-pc": ["Dispositivos: solo este", { devices: true, solo: true }],
  "05-cargando": ["Dispositivos cargando", { devices: true, loadingPcs: true }],
  "06-sin-conexion": ["Dispositivos sin conexión", { devices: true, offline: true, opened: "laptop" }],
  "07-detalle": ["Detalle: faltan 2 aquí, la Laptop los tiene", { ...quiet, slug: "faro-de-sal", sel: 11 }],
  "08-detalle-no-descarga": ["Detalle: esta PC no descarga sola", { ...manual, slug: "faro-de-sal", sel: 9 }],
  "09-detalle-sin-carpeta": ["Detalle: sin Carpeta raíz (pulsa Descargar)", { ...manual, folder: null, slug: "kitsune-express", sel: 1 }],
  "10-detalle-largo": ["Detalle: Anime con más de mil Episodios", { ...quiet, slug: "los-mil-mares", sel: 1118 }],
  "11-detalle-solo": ["Detalle: solo tengo esta PC", { slug: "faro-de-sal", solo: true }],
  "12-detalle-sin-conexion": ["Detalle sin conexión", { ...quiet, slug: "faro-de-sal", sel: 11, offline: true }],
  "13-iniciar-con-el-sistema": ["Ajustes: Iniciar con el sistema", { ajustes: true }],
  "14-linux-sin-bandeja": ["Ajustes: Linux sin bandeja", { ajustes: true, noTray: true }],
  "15-primer-cierre": ["Primera vez que cierras la ventana", { tray: "cierre" }],
  "16-bandeja": ["Bandeja: menú y estados del icono", { tray: "menu" }],
  "17-desvinculada": ["Login: esta PC se desvinculó", { login: true }],
  "18-inicio": ["Inicio", {}],
};
if (!f4scenarios[key]) key = f4scenarios[params.get("e")] ? params.get("e") : "01-dispositivos";

function load(next) {
  key = next;
  S = { ...base(), ...f4base(), ...structuredClone(f4scenarios[key][1]) };
  if (S.solo) S.pcs.length = 1;
  if (S.devices) V === "C" ? (S.ajustes = true) : (S.view = "dispositivos");
  entered = false;
  save4();
}
const save4 = () => { if (!clean) history.replaceState(null, "", `#variante=${V}&e=${key}&tema=${theme}`); };

/* ---------- Estado por Dispositivo ---------- */
const others = () => S.pcs.filter((p) => !p.me);
const on = (p, slug, n) => (p.me ? stateOf(slug, n) : (S.there[p.id]?.[slug]?.[n]?.s ?? "none"));
const when = (p, slug, n) => (p.me ? S.dl[slug]?.[n]?.when : S.there[p.id]?.[slug]?.[n]?.when);
const word = { ...labels, none: "No lo tiene", off: "No lo tiene", special: "No lo tiene" };
const here = (slug, n) => !["off", "special"].includes(stateOf(slug, n));
const elsewhere = (slug, n) => others().some((p) => on(p, slug, n) === "ok");
const lacking = (slug) => S.follows[slug] === undefined ? [] : animes[slug].eps.filter((n) => !special(n) && n >= S.follows[slug] && ["off", "failed", "cancelled"].includes(stateOf(slug, n)));
const net = () => (S.offline ? "disabled" : "");
const alsoHere = (slug, n, text = "Descargar también aquí") => (!here(slug, n) && elsewhere(slug, n) ? button(text, `also:${slug}:${n}`, "", net()) : "");
function gap(slug) {
  const l = lacking(slug);
  if (!l.length || !others().length && S.on) return "";
  return `<div class="gap"><p><strong style="color:#e8eaf6">A esta PC le ${l.length === 1 ? "falta 1 Episodio" : `faltan ${l.length} Episodios`}</strong><br>${l.length === 1 ? `El ${l[0]}` : `Del ${l[0]} al ${l.at(-1)}`}, desde tu Episodio de inicio.</p>${button("Descargar los que faltan aquí", `missing:${slug}`, "outline", net())}</div>`;
}
const status = (p) => `<span class="state"><span class="dot ${p.active ? "" : "off"}"></span>${p.active ? "Activo" : "Inactivo"}</span>`;
const downs = (p) => ((p.me ? S.on : p.on) ? "Descarga episodios" : "No descarga episodios");
const seen = (p) => (p.me ? "En uso ahora" : `Visto: ${p.seen}`);

/* ---------- Dispositivos ---------- */
const renameForm = (p) => `<form class="rename" data-rename="${p.id}"><input name="name" aria-label="Nombre del Dispositivo" value="${esc(p.name)}" maxlength="40" autocomplete="off"><button class="b outline">Guardar</button>${button("Cancelar", "norename", "quiet")}</form>`;
const confirmBox = (p) => `<div class="confirm" role="alertdialog" aria-label="Desvincular ${esc(p.name)}"><h2 class="pcname">¿Desvincular ${esc(p.name)}?</h2><p>Se cierra la sesión en esa computadora y deja de recibir Descargas. No se borra ningún archivo, y su historial se conserva.</p><p class="dim">Si vuelves a entrar desde ella, contará como un Dispositivo nuevo.</p><div>${button("Cancelar", "nounlink")}${button("Desvincular", `dounlink:${p.id}`, "danger")}</div></div>`;
const actions = (p) => `<div class="acts">${button("Renombrar", `rename:${p.id}`, "", net())}${p.me ? "" : button("Desvincular", `unlink:${p.id}`, "quiet", net())}</div>`;
const lead = () => S.offline ? "Sin conexión con la API: ves lo último que cargó, y no puedes renombrar ni desvincular." : `Un Dispositivo está activo si se usó en las últimas 24 horas. Actualizado ${S.synced}.`;
const alone = () => S.pcs.length === 1 ? `<div class="empty"><h2>Solo tienes este Dispositivo</h2><p>Instala rice-anime en otra computadora y entra con la misma cuenta de Google. Aparecerá aquí.</p></div>` : "";
const devHead = () => `<div class="head"><h1>Dispositivos</h1><div>${button(S.syncing ? "Actualizando" : "Actualizar", "sync", "", S.offline || S.syncing ? "disabled" : "")}${button("Volver a Estoy viendo", "viendo")}</div></div><p class="sub">${lead()}</p>`;

function devicesA() {
  const rows = S.loadingPcs
    ? range(3).map(() => `<li><div>${skel("180px", 18)}<br>${skel("70%", 13)}</div>${skel("220px", 44, 8)}</li>`)
    : S.pcs.map((p) => `<li>${S.editing === p.id ? renameForm(p) : `<div><p class="line"><span class="pcname">${esc(p.name)}</span>${p.me ? '<span class="tag">Este Dispositivo</span>' : ""}</p><p class="line dim">${status(p)}<span>${p.os}</span><span>${seen(p)}</span></p><p class="dim">${downs(p)}</p></div>${actions(p)}`}</li>`);
  return `${devHead()}<ul class="pcs">${rows.join("")}</ul>${S.loadingPcs ? "" : alone()}`;
}
function devicesB() {
  const cards = S.loadingPcs
    ? range(3).map(() => `<li class="card">${skel("90px", 20)}${skel("70%", 26)}${skel("100%", 90)}${skel("60%", 44, 8)}</li>`)
    : S.pcs.map((p) => `<li class="card ${p.me ? "me" : ""} ${p.active ? "" : "idle"}">${S.unlinking === p.id ? confirmBox(p) : `<div class="top">${status(p)}${p.me ? '<span class="tag">Este Dispositivo</span>' : ""}</div>${S.editing === p.id ? renameForm(p) : `<h2>${esc(p.name)}</h2>`}<dl><dt>Sistema</dt><dd>${p.os}</dd><dt>Visto</dt><dd>${p.seen}</dd><dt>Descarga</dt><dd>${(p.me ? S.on : p.on) ? "Sí, sola" : "No"}</dd></dl>${S.editing === p.id ? "" : actions(p)}`}</li>`);
  return `${devHead()}<ul class="cards">${cards.join("")}</ul>${S.loadingPcs ? "" : alone()}`;
}
function devicesC() {
  const rows = S.loadingPcs
    ? range(3).map(() => `<li><span class="open">${skel("60%", 34)}</span></li>`)
    : S.pcs.map((p) => {
      const open = S.opened === p.id;
      const more = !open ? "" : `<div class="more">${S.unlinking === p.id ? confirmBox(p) : S.editing === p.id ? renameForm(p) : `<p>${downs(p)}. ${seen(p)}.</p>${actions(p)}`}</div>`;
      return `<li><button type="button" class="open" data-a="fold:${p.id}" aria-expanded="${open}"><span><strong>${esc(p.name)}</strong><span class="dim">${p.os}${p.me ? ", este Dispositivo" : `. ${seen(p)}`}</span></span>${status(p)}<span aria-hidden="true">${open ? "−" : "+"}</span></button>${more}</li>`;
    });
  return `<section class="set"><h3>Dispositivos</h3><p>${lead()}</p><ul class="fold">${rows.join("")}</ul>${S.pcs.length === 1 ? "<p>Entra con la misma cuenta en otra computadora y aparecerá aquí.</p>" : ""}</section>`;
}

/* ---------- Detalle ---------- */
function detail() {
  if (S.picking !== null || S.loading) return detailF3();
  const { slug } = S;
  const a = animes[slug];
  const start = S.follows[slug];
  const shown = a.eps.filter((n) => Math.floor((Math.floor(n) - 1) / 100) === Math.floor((last(slug) - 1) / 100));
  const sel = selected(slug, shown);
  const intro = `<p>${a.eps.length} Episodios, el último detectado ${a.when}.${S.on ? "" : "<br>Esta PC no descarga sola. Puedes pedirle Episodios a mano."}</p>`;
  const grid = { A: marked, B: table, C: tabbed }[V](slug, shown, sel, start);
  const body = `<div class="phead"><span class="cover">${poster(slug)}</span><div><h2>${a.title}</h2><p>${a.text}</p></div></div><section class="block" aria-label="Episodios">${intro}${grid}</section>`;
  const foot = `${S.offline ? "<p>Para seguir, dejar de ver o pedir una Descarga hace falta conexión con la API.</p>" : ""}${button("Cerrar", "close", "quiet")}${start !== undefined ? button("Dejar de ver", "unfollow", "", net()) : button("Estoy viendo", `pick:${last(slug)}`, "primary", net())}`;
  return side(a.title, body, foot);
}
function marked(slug, shown, sel, start) {
  const list = others();
  const cells = shown.map((n) => {
    const marks = list.length ? `<span class="marks" aria-hidden="true">${list.map((p) => `<i class="${on(p, slug, n) === "ok" ? "ok" : "none"}"></i>`).join("")}</span>` : "";
    const also = list.filter((p) => on(p, slug, n) === "ok").map((p) => p.name);
    return cell(slug, n, { tag: "button", start: n === start, cls: n === sel ? "sel" : "", attrs: `type="button" data-a="sel:${n}" aria-pressed="${n === sel}"` }).replace(/<\/button>$/, `${also.length ? `<span class="sr">, también en ${also.join(" y ")}</span>` : ""}${marks}</button>`);
  });
  const key4 = list.length ? `<p class="legend" aria-hidden="true">${list.map((p, i) => `<span><span class="marksample">${list.map((_, j) => `<i class="${i === j ? "on" : ""}"></i>`).join("")}</span>Descargado en ${esc(p.name)}</span>`).join("")}</p>` : "";
  let where = "";
  if (!list.length) where = inspect(slug, sel);
  else if (sel === null) where = inspect(slug, null);
  else {
    const main = here(slug, sel) ? inspect(slug, sel) : `<div class="inspect" role="status"><p><strong>Episodio ${sel}. No está en esta PC</strong>${elsewhere(slug, sel) ? "Se descargó en otro Dispositivo." : "Ninguno de tus Dispositivos lo tiene."}</p>${alsoHere(slug, sel)}</div>`;
    where = `${main}<div class="wherelist"><ul>${list.map((p) => `<li><strong>${esc(p.name)}</strong><span class="${on(p, slug, sel) === "failed" ? "warn" : ""}">${word[on(p, slug, sel)]}${when(p, slug, sel) ? `, ${when(p, slug, sel)}` : ""}</span></li>`).join("")}</ul></div>`;
  }
  return `${gap(slug)}<div class="cells ${list.length ? "marked" : ""}">${cells.join("")}</div>${legend(slug, shown)}${key4}${where}`;
}
function table(slug, shown, sel, start) {
  const rows = [...shown].reverse().slice(0, S.all ? 200 : 12).map((n) => {
    const act = here(slug, n) ? ({ failed: again(slug, n, "Reintentar"), cancelled: again(slug, n, "Reintentar"), missing: again(slug, n), changed: again(slug, n) }[stateOf(slug, n)] ?? "") : alsoHere(slug, n, "Bajar aquí");
    return `<tr><td>${cell(slug, n, { start: n === start })}</td>${S.pcs.map((p) => { const s = on(p, slug, n); const has = !["none", "off", "special"].includes(s); return `<td><span class="mini">${has ? `${swatch(s)}${{ missing: "No está", changed: "Cambió", failed: "Falló", cancelled: "Cancelada" }[s] ?? labels[s]}` : '<span aria-label="No lo tiene">·</span>'}</span></td>`; }).join("")}<td>${act}</td></tr>`;
  });
  const more = shown.length > 12 && !S.all ? button(`Ver los ${shown.length}`, "all") : "";
  return `${gap(slug)}<div class="tablewrap"><table class="eptable"><thead><tr><th>Episodio</th>${S.pcs.map((p) => `<th>${p.me ? "Esta PC" : esc(p.name)}</th>`).join("")}<th><span class="sr">Acción</span></th></tr></thead><tbody>${rows.join("")}</tbody></table></div>${more}`;
}
function tabbed(slug, shown, sel, start) {
  const pc = S.pcs.find((p) => p.id === S.tab) ?? S.pcs[0];
  const count = (p) => shown.filter((n) => on(p, slug, n) === "ok").length;
  const tabs = S.pcs.length < 2 ? "" : `<div class="tabs" role="tablist" aria-label="Dispositivo">${S.pcs.map((p) => `<button type="button" role="tab" aria-selected="${p === pc}" data-a="tab:${p.id}"><strong>${p.me ? "Esta PC" : esc(p.name)}</strong>${count(p)} descargados</button>`).join("")}</div>`;
  const cells = shown.map((n) => { const s = on(pc, slug, n); return cell(slug, n, { tag: "button", state: s === "none" ? (special(n) ? "special" : "off") : s, start: n === start, cls: n === sel ? "sel" : "", attrs: `type="button" data-a="sel:${n}" aria-pressed="${n === sel}"` }); });
  let info;
  if (sel === null) info = inspect(slug, null);
  else if (pc.me && here(slug, sel)) info = inspect(slug, sel);
  else {
    const have = S.pcs.filter((p) => p !== pc && on(p, slug, sel) === "ok").map((p) => (p.me ? "esta PC" : esc(p.name)));
    const s = on(pc, slug, sel);
    const title = pc.me ? "No está en esta PC" : `${word[s]} en ${esc(pc.name)}`.replace("No lo tiene en", "No está en");
    info = `<div class="inspect" role="status"><p><strong class="${s === "failed" ? "warn" : ""}">Episodio ${sel}. ${title}</strong>${when(pc, slug, sel) ? `${when(pc, slug, sel)}. ` : ""}${have.length ? `Está en ${have.join(" y ")}.` : pc.me ? "Ningún Dispositivo lo tiene." : "No está en ningún otro."}</p>${alsoHere(slug, sel)}</div>`;
  }
  return `${tabs}<div class="cells">${cells.join("")}</div>${info}${gap(slug)}`;
}

/* ---------- Ajustes ---------- */
function settings() {
  const boot = `<section class="set"><div class="setrow"><div><h3 id="boot">Iniciar con el sistema</h3></div><button type="button" class="switch" role="switch" aria-checked="${S.boot}" aria-labelledby="boot" data-a="boot">${S.boot ? "Activado" : "Desactivado"}<i></i></button></div><p>${S.noTray ? "rice-anime arranca con la ventana minimizada al encender la computadora." : "rice-anime arranca sola al encender la computadora, sin abrir la ventana. La encuentras en la bandeja del sistema."}</p></section>`;
  const tray = S.noTray ? `<div class="notice"><p><strong>Tu escritorio no muestra iconos de bandeja</strong>Al cerrar la ventana, la app se minimiza y sigue descargando. En GNOME puedes instalar la extensión AppIndicator para tener el icono.</p>${button("Entendido", "gottray")}</div>` : "";
  const html = settingsF3();
  const first = html.indexOf('<section class="set"');
  const second = html.indexOf('<section class="set"', first + 1);
  const devices = V === "C" ? devicesC() : "";
  const [a, b, c] = [html.slice(0, first), html.slice(first, second), html.slice(second)];
  return V === "C" && S.devices ? `${a}${devices}${b}${boot}${c}` : `${a}${tray}${b}${boot}${c.replace('</div><footer class="pfoot">', `${devices}</div><footer class="pfoot">`)}`;
}

/* ---------- Cabecera, pie y Descargas ---------- */
function header() {
  let html = headerF3();
  if (V === "A") html = html.replace("Ajustes</button></div>", `Ajustes</button>${button("Dispositivos", "dispositivos")}</div>`);
  if (V === "B") html = html.replace(/<span class="connection">.*?<\/span>.*?<\/span>/s, `<button type="button" class="chip" data-a="dispositivos"><span class="dot ${S.offline ? "off" : ""}"></span>${S.offline ? "Sin conexión" : `${S.pcs.length} ${S.pcs.length === 1 ? "Dispositivo" : "Dispositivos"}`}</button>`);
  const me = S.pcs.find((p) => p.me).name;
  return html.replace("PC del estudio", esc(me));
}
/** Con algo pedido a mano, el pie y Descargas se ven aunque esta PC no descargue sola. */
function asIfOn(f) { const was = S.on; if (S.now || S.queue.length) S.on = true; const out = f(); S.on = was; return out; }
const dock = () => asIfOn(dockF3);
const downloads = () => asIfOn(downloadsF3);
function next() { const [first] = S.queue.splice(0, 1); S.now = first ? { slug: first[0], n: first[1], stage: "enlace", server: 1, p: 0 } : null; }

/* ---------- Fuera de la app ---------- */
const ico = (badge, small = "") => `<span class="ico ${small}">${logo}${badge ? `<b class="${badge}"></b>` : ""}</span>`;
function tray() {
  const states = [["", "Normal", "rice-anime"], ["down", "Con Descargas en curso", "Bajando Faro de Sal, Episodio 11"], ["ask", "Hace falta la verificación", "jkanime pide una verificación"]];
  return S.tray === "cierre"
    ? `<div class="desktop"><p>Prototipo: cierras la ventana por primera vez. Solo sale esa vez.</p><button type="button" class="toast" data-a="fromtray">${logo}<span><small>rice-anime</small><strong>rice-anime sigue abierta</strong>Revisa y descarga desde la bandeja del sistema. Para cerrarla del todo, usa Salir en su icono.</span></button><div class="tray">${ico("down")}<span>20:41</span></div></div>`
    : `<div class="desktop"><p>Prototipo: el icono en la bandeja, su texto al pasar el ratón y su menú.</p><div class="states">${states.map(([b, t, d]) => `<div>${ico(b)}${ico(b, "small")}<strong>${t}</strong>${d}</div>`).join("")}</div><div class="traymenu" role="menu"><p>Bajando Faro de Sal, Episodio 11</p><hr><button type="button" role="menuitem" data-a="fromtray">Abrir rice-anime</button><button type="button" role="menuitem">Actualizar</button><hr><button type="button" role="menuitem">Salir</button></div><div class="tray">${ico("down")}<span>20:41</span></div></div>`;
}
const login = () => `<div class="login"><div><h1>rice-anime</h1><div class="notice" role="alert"><p><strong>Desvinculaste esta computadora</strong>Lo hiciste desde otro de tus Dispositivos. Tus archivos siguen aquí. Si vuelves a entrar, contará como un Dispositivo nuevo y no bajará lo anterior.</p></div>${button("Continuar con Google", "relogin", "primary")}</div></div>`;

/* ---------- Pintar ---------- */
function render() {
  document.documentElement.dataset.theme = theme;
  const focus = document.activeElement?.dataset?.a;
  const scroll = root.querySelector("[data-scroll]")?.scrollTop;
  const ask = S.unlinking && V === "A" && S.pcs.find((p) => p.id === S.unlinking);
  const modal = S.slug || S.ajustes || S.picker || ask;
  const devices = S.view === "dispositivos";
  const main = S.query ? results() : devices ? (V === "B" ? devicesB() : devicesA()) : S.view === "descargas" ? downloads() : watching();
  const full = devices && V === "B" && !S.query;
  root.innerHTML = S.tray ? tray() : S.login ? login()
    : `<div class="app" ${modal ? "inert" : ""}>${header()}${strip()}<div class="columns ${full ? "full" : ""}"><main class="main">${main}</main>${full ? "" : aside()}</div>${dock()}</div>${S.ajustes ? settings() : S.slug ? detail() : ""}${ask ? `<div class="veil system"><section class="dialog">${confirmBox(ask)}</section></div>` : ""}${S.picker ? picker() : ""}`;
  const panel = root.querySelector("[data-scroll]");
  if (panel && entered && scroll) panel.scrollTop = scroll;
  entered = !!(S.ajustes || S.slug);
  const input = root.querySelector("[data-rename] input");
  if (input) { input.focus(); input.select(); }
  else if (focus) root.querySelector(`[data-a="${CSS.escape(focus)}"]`)?.focus({ preventScroll: true });
  const select = document.querySelector(".bar select");
  if (select) select.value = key;
  const label = document.querySelector(".vbar span");
  if (label) label.textContent = `${V} (${variants[V]})`;
}

/* ---------- Acciones ---------- */
/** Sin Carpeta raíz, primero se pide; al elegirla, sigue sola. */
function withFolder(run) { if (S.folder) run(); else { S.want = run; S.picker = true; } }
const enqueue = (slug, ns) => { for (const n of ns) { if (S.dl[slug]?.[n]) delete S.dl[slug][n]; S.queue.push([slug, n]); } if (!S.now) next(); };
const folderF3 = acts.folder;
Object.assign(acts, {
  dispositivos() { S.menu = false; S.view = "dispositivos"; S.query = ""; scrollTo(0, 0); },
  rename(id) { S.editing = id; S.unlinking = null; },
  norename() { S.editing = null; },
  unlink(id) { S.unlinking = id; S.editing = null; },
  nounlink() { S.unlinking = null; },
  dounlink(id) { S.pcs = S.pcs.filter((p) => p.id !== id); S.unlinking = null; },
  fold(id) { S.opened = S.opened === id ? null : id; S.editing = S.unlinking = null; },
  tab(id) { S.tab = id; },
  all() { S.all = true; },
  also(slug, n) { withFolder(() => enqueue(slug, [Number(n)])); },
  missing(slug) { withFolder(() => enqueue(slug, lacking(slug))); },
  boot() { S.boot = !S.boot; },
  gottray() { S.noTray = false; },
  fromtray() { S.tray = null; },
  relogin() { S.login = false; },
  folder(kind, path) { folderF3(kind, path); if (kind === "ok" && S.want) { S.want(); S.moved = null; } S.want = null; },
});
document.addEventListener("submit", (event) => {
  const id = event.target.dataset.rename;
  if (!id) return;
  event.preventDefault(); event.stopImmediatePropagation();
  const name = new FormData(event.target).get("name").trim();
  if (name) S.pcs.find((p) => p.id === id).name = name;
  S.editing = null; render();
}, true);
document.addEventListener("keydown", (event) => { if (event.key === "Escape" && (S.editing || S.unlinking)) { event.stopImmediatePropagation(); S.editing = S.unlinking = null; render(); } }, true);

/* ---------- Barras del prototipo ---------- */
if (!clean) {
  document.body.classList.add("conbarra");
  const keys = Object.keys(f4scenarios);
  const bar = document.createElement("div");
  bar.className = "bar";
  bar.innerHTML = `<button type="button" aria-label="Escenario anterior">‹</button><select aria-label="Escenario">${keys.map((k) => `<option value="${k}">${k.slice(0, 2)}. ${f4scenarios[k][0]}</option>`).join("")}</select><button type="button" aria-label="Escenario siguiente">›</button>`;
  const go = (k) => { load(k); scrollTo(0, 0); render(); };
  const step = (by) => go(keys[(keys.indexOf(key) + by + keys.length) % keys.length]);
  bar.firstChild.onclick = () => step(-1);
  bar.lastChild.onclick = () => step(1);
  bar.children[1].onchange = (event) => go(event.target.value);
  const vbar = document.createElement("div");
  vbar.className = "bar vbar";
  vbar.innerHTML = '<button type="button" aria-label="Variante anterior">←</button><span></span><button type="button" aria-label="Variante siguiente">→</button>';
  const flip = (by) => { const all = Object.keys(variants); V = all[(all.indexOf(V) + by + all.length) % all.length]; go(key); };
  vbar.firstChild.onclick = () => flip(-1);
  vbar.lastChild.onclick = () => flip(1);
  document.addEventListener("keydown", (event) => {
    if (event.target.closest?.("input, textarea, select, [contenteditable]")) return;
    if (event.key === "ArrowLeft") flip(-1); else if (event.key === "ArrowRight") flip(1);
  });
  document.body.append(bar, vbar);
  setInterval(tick, 250);
}
load(key);
render();
