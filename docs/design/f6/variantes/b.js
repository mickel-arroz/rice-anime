/* ===================== B: una bandeja =====================
   Todo lo que necesita algo del Usuario va a una bandeja, "Te toca a ti", arriba de la columna. La
   franja enseña siempre los dos Sitios. Las Fichas se comparan lado a lado en un diálogo. */
views6.B = (() => {
  const A = views6.A;
  const chip = (site, state, tone) => `<span class="chip6 ${tone}"><i></i><b>${site}</b> ${state}</span>`;
  function strip() {
    const [title, detail, tone = ""] = S.offline ? ["Sin conexión con la API", "Ves lo último que cargó.", "problem"] : S.move?.of ? ["Pasando tus Animes a AnimeAV1", `${S.move.n} de ${S.move.of}`, "busy"] : revision6();
    const a = { bien: ["en uso", "on"], caido: ["no responde", "bad"], cambio: ["cambió su página", "bad"], verifica: ["pide verificación", "ask"] }[S.av1];
    const j = { bien: down() ? ["en uso", "on"] : ["de respaldo", ""], caido: ["no responde", "bad"], verifica: ["pide verificación", "ask"] }[S.jk];
    return `<div class="strip strip6 b6 ${tone === "problem" ? "problem" : ""}">${chip(AV1, ...a)}${chip(JK, ...j)}<p role="status"><strong>${title}</strong>${detail ? `<span>${detail}</span>` : ""}</p><small id="porque">${whyNot() || lastRev()}</small>${revButton()}</div>`;
  }
  /** Cada tarea: qué, por qué, con qué botón. */
  function tasks() {
    const out = [];
    const n = waitingFor("verifica").length;
    if (S.av1 === "verifica") out.push(["Pasa la verificación de AnimeAV1", "Mientras tanto usamos jkanime.", button("Pasar verificación", "verify", "outline")]);
    if (S.jk === "verifica") out.push(["Pasa la verificación de jkanime", n ? verifyText() : verifyText(), button("Pasar verificación", "verify", "outline"), waitingFor("verifica")]);
    for (const [slug, rows] of bySlug(waitingFor("elige"))) out.push([`Elige cuál es ${animes[slug].title}`, "En jkanime hay varios parecidos.", button("Comparar", `choose:${slug}:${JK}`, "outline", net()), rows]);
    if (S.move === "fin") out.push([MOVED[0], MOVED[1], button("Entendido", "gotmove")]);
    if (news()) { const [t, d] = says(); out.push([t, d, act5("outline")]); }
    return out;
  }
  function top() {
    const list = tasks();
    if (!list.length) return "";
    return `<section class="inbox6" aria-labelledby="toca"><h2 id="toca">Te toca a ti<span>${list.length}</span></h2><ul>${list.map(([t, d, act, rows = []]) => `<li><p><strong>${t}</strong>${d}</p>${rows.length ? `<span class="icells">${rows.map(([s, n]) => cell(s, n)).join("")}</span>` : ""}${act}</li>`).join("")}</ul></section>`;
  }
  /* Los dos Sitios como pestañas, siempre a la vista. */
  function results() {
    const site = S.tab ?? AV1;
    const count = (s) => (s === site && !S.searching ? ` (${hits(s).length})` : "");
    const tab = (s, act) => `<button type="button" role="tab" aria-selected="${s === site}" data-a="${act}" ${s === AV1 && down() ? "disabled" : ""}>En ${s}${count(s)}</button>`;
    const body = S.searching === "cargando" ? loadingTiles(site) : S.searching === "verifica" ? verifyBox(site) : S.searching === "caido" ? downBox(site, "injk") : hits(site).length ? tiles(hits(site)) : noHits(site);
    return `<div class="head"><h1>“${esc(S.query)}”</h1>${button("Volver a Estoy viendo", "viendo")}</div><div class="tabs6" role="tablist">${tab(AV1, "inav1")}${tab(JK, "injk")}</div>${body}`;
  }
  const downloads = () => noneLeft(downloadsF5());
  /* Las Fichas, y elegirlas, en un diálogo a dos columnas. */
  function dialog() {
    const { slug, choose: c } = S;
    const col = (site) => {
      const on = has(slug, site);
      if (c?.site === site) {
        const body = c.state === "cargando" ? `<p class="sr" role="status">Buscando en ${site}</p>${range(3).map(() => skel("100%", 72, 8)).join("")}` : c.state === "verifica" ? verifyBox(site) : c.state === "vacio" ? note("", `${site} no tiene ningún Anime con ese nombre.`)
          : `<div class="cands" role="radiogroup" aria-label="Animes de ${site}">${candidates[site].map(([s], i) => `<label class="cand ${c.pick === i ? "on" : ""}"><input type="radio" name="cand" value="${i}" data-a="cand:${i}" ${c.pick === i ? "checked" : ""}><span class="fcover">${poster(s)}</span><span class="ctext"><strong>${animes[s].title}</strong>${c.pick === i ? compared(slug, site) : ""}</span></label>`).join("")}</div>`;
        return `<section><h3>${site}</h3>${c.failed ? note("No pudimos guardar la Ficha", "La API no respondió.", "", "problem") : ""}${body}<div class="acts6">${button("Ninguno", "none")}${button(c.saving ? "Guardando" : "Es este", "use", "outline", c.read && !c.saving ? "" : "disabled")}</div></section>`;
      }
      return `<section><h3>${site}</h3><span class="big6">${on ? poster(slug) : ""}</span><p><strong>${on ? animes[slug].title : "Sin Ficha"}</strong>${fichaText(slug, site)}</p><div class="acts6">${button(on ? "Cambiar" : "Elegir", `choose:${slug}:${site}`, "", net())}${on && has(slug, other(site)) ? button("Quitar", `remove:${site}`, "quiet", net()) : ""}</div></section>`;
    };
    return `<div class="veil system"><section class="dialog wide6" role="dialog" aria-label="Fichas de ${animes[slug].title}"><h2>¿Son el mismo Anime?</h2><div class="cols6">${col(AV1)}${col(JK)}</div><div class="acts6">${button("Cerrar", S.choose ? "nochoose6" : "open6", "quiet")}</div></section></div>`;
  }
  function detail() {
    const { slug } = S;
    if (S.loading || S.picking !== null) return detailF3();
    const names = [AV1, JK].filter((s) => has(slug, s)).join(" y ");
    let html = detailF5().replace("</h2>", () => `</h2><p class="sites6">Se baja de ${names}. <button type="button" class="link" data-a="open6">Ver Fichas</button></p>`);
    const notes = [S.offer && note(offerTitle(), offerText(), offerButtons()), S.late && note(lateTitle, lateText(slug), S.late === "elige" ? button("Comparar", `choose:${slug}:${JK}`, "outline", net()) : "")].filter(Boolean).join("");
    html = html.replace('<section class="block"', () => `${notes}<section class="block"`);
    return S.choose || S.open6 ? `<div inert>${html}</div>${dialog()}` : html;
  }
  acts.nochoose6 = () => { S.choose = null; S.open6 = false; };
  return { name: "Una bandeja", strip, top, watching: A.watching, dock: A.dock, results, downloads, detail };
})();
