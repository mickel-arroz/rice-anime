/* ===================== C: en cada Anime =====================
   Nada nuevo fuera del Anime: lo que espera algo se dice en su fila y se resuelve ahí. La búsqueda
   apila los dos Sitios. Las Fichas se comparan con sus casillas, una fila por Sitio. */
views6.C = (() => {
  const A = views6.A;
  function strip() {
    const [title, detail, tone = ""] = S.offline ? ["Se perdió la conexión con la API", "Ves lo último que cargó.", "problem"] : S.move?.of ? ["Pasando tus Animes a AnimeAV1", `${S.move.n} de ${S.move.of}`, "busy"] : news() ? [...says(), "update"] : revision6();
    return `<div class="strip strip6 c6 ${tone}"><span class="mark"></span><p role="status"><strong>${title}</strong>${detail ? `<span>${detail}</span>` : ""}</p>${revButton("link")}<small id="porque">${whyNot() ?? ""}</small>${news() ? act5("").replace('class="b "', 'class="main6"') : ""}</div>`;
  }
  const top = () => {
    const out = [];
    if (down() && !S.query) out.push(note(`${downWhy()}: usamos jkanime`, S.av1 === "cambio" ? "Hace falta una versión nueva de rice-anime." : S.av1 === "verifica" ? "Pásala para volver a AnimeAV1." : "Volvemos a probar en 12 min.", S.av1 === "verifica" ? button("Pasar verificación", "verify", "outline") : "", S.av1 === "verifica" ? "" : "problem"));
    if (S.move === "fin") out.push(note(MOVED[0], MOVED[1], button("Entendido", "gotmove")));
    if (S.jk === "verifica" && !S.wait.length) out.push(note(VERIFY, verifyText(), button("Pasar verificación", "verify", "outline")));
    return out.join("");
  };
  /** La línea que se pega a la fila de un Anime. */
  function line(slug) {
    const rows = S.wait.filter(([s]) => s === slug);
    if (!rows.length) return "";
    const cause = rows[0][2];
    const eps = rows.map(([, n]) => n);
    return `<div class="line6"><p><strong>${list6(eps)}</strong> ${eps.length === 1 ? "espera" : "esperan"} ${cause === "verifica" ? "la verificación de jkanime" : "que elijas cuál es en jkanime"}</p>${cause === "verifica" ? button("Pasar verificación", "verify", "outline") : button("Elegir", `choose:${slug}:${JK}`, "outline", net())}</div>`;
  }
  function watching() {
    let html = A.watching();
    for (const slug of Object.keys(S.follows)) { const l = line(slug); if (l) html = html.replace(new RegExp(`(<button type="button" class="row" data-a="open:${slug}">.*?</button>)`, "s"), (m) => `<div class="joined6">${m}${l}</div>`); }
    return html;
  }
  function downloads() {
    let html = noneLeft(downloadsF5());
    for (const [slug] of bySlug(S.wait)) html = html.replace(new RegExp(`(data-a="open:${slug}">[^<]*</button></h3>.*?<div class="cells">.*?</button></div>)`, "s"), (m) => `${m}${line(slug)}`);
    return html;
  }
  /* Los dos Sitios, uno debajo del otro. */
  function results() {
    const block = (site, body) => `<section class="stack6"><h2>En ${site}</h2>${body}</section>`;
    const list = (site) => (hits(site).length ? tiles(hits(site)) : noHits(site));
    const jk = S.searching === "cargando" ? loadingTiles(JK) : S.searching === "verifica" ? verifyBox(JK) : S.searching === "caido" ? downBox(JK, "injk") : S.tab === JK ? list(JK) : note("", "Todavía no hemos buscado ahí. Puede pedirte una verificación.", button("Buscar en jkanime", "injk", "outline"));
    return `<div class="head"><h1>Resultados de “${esc(S.query)}”</h1>${button("Volver a Estoy viendo", "viendo")}</div>${block(AV1, down() ? note(downWhy(), "Usamos jkanime mientras tanto.", "", "problem") : list(AV1))}${block(JK, jk)}`;
  }
  /* La numeración de cada Ficha, casilla a casilla. */
  function rows(slug) {
    const top6 = last(slug);
    const from = Math.max(1, top6 - 8);
    const strip9 = (end) => `<span class="rowcells">${range(9).map((i) => from + i - 1).map((n) => `<span class="c ${n <= end ? "ok" : "upcoming"}">${pad(n)}</span>`).join("")}</span>`;
    const line6 = (site) => {
      const c = S.choose?.site === site ? S.choose : null;
      const on = has(slug, site);
      const body = !c ? (on ? `${strip9(fichasOf(slug)[site].last ?? top6)}<p>${fichaText(slug, site)}</p>` : `<p>${fichaText(slug, site)}</p>`)
        : c.state === "cargando" ? `<p class="sr" role="status">Buscando en ${site}</p>${skel("100%", 34)}${skel("100%", 34)}` : c.state === "verifica" ? verifyBox(site) : c.state === "vacio" ? note("", `${site} no tiene ningún Anime con ese nombre.`)
          : `${c.failed ? note("No pudimos guardar la Ficha", "La API no respondió.", "", "problem") : ""}<div class="cands" role="radiogroup" aria-label="Animes de ${site}">${candidates[site].map(([s, , end], i) => `<label class="cand ${c.pick === i ? "on" : ""}"><input type="radio" name="cand" value="${i}" data-a="cand:${i}" ${c.pick === i ? "checked" : ""}><span class="ctext"><strong>${animes[s].title}</strong>${c.pick === i ? (c.read ? strip9(end) : skel("100%", 34)) : ""}</span></label>`).join("")}</div>`;
      const act = c ? `${button("Cancelar", "nochoose", "quiet")}${button("Ninguno", "none")}${button(c.saving ? "Guardando" : "Es este", "use", "outline", c.read && !c.saving ? "" : "disabled")}` : `${button(on ? "Cambiar" : "Elegir", `choose:${slug}:${site}`, "", net())}${on && has(slug, other(site)) ? button("Quitar", `remove:${site}`, "quiet", net()) : ""}`;
      return `<div class="num6"><h4>${site}</h4><div>${body}</div><div class="acts6">${act}</div></div>`;
    };
    return `<section class="block nums6" data-fichas aria-label="Fichas">${line6(AV1)}${line6(JK)}</section>`;
  }
  function detail() {
    const { slug } = S;
    if (S.loading || S.picking !== null) return detailF3();
    let html = detailF5().replace("</h2>", () => `</h2>${tag6(slug)}`);
    const notes = [S.offer && note(offerTitle(), offerText(), offerButtons()), S.late && note(lateTitle, lateText(slug), S.late === "elige" ? button("Elegir", `choose:${slug}:${JK}`, "outline", net()) : "")].filter(Boolean).join("");
    return html.replace('<section class="block"', () => `${notes}${rows(slug)}<section class="block"`);
  }
  return { name: "En cada Anime", strip, top, watching, dock: A.dock, results, downloads, detail };
})();
