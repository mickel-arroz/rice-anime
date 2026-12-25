/* ===================== A: cada cosa en su sitio =====================
   La franja habla de los Sitios y la Revisión; Descargas gana el grupo "Te esperan"; el Detalle, la
   sección "Fichas"; elegir una ocupa el mismo panel, como elegir el Episodio de inicio. */
views6.A = (() => {
  /** Un aviso a la vez, del más urgente al menos. */
  function said() {
    if (S.up === "reiniciando") return [...says(), "busy"];
    if (S.offline) return ["Se perdió la conexión con la API", "Ves lo último que cargó. La app se reconectará sola.", "problem"];
    if (S.av1 === "verifica") return ["AnimeAV1 pide una verificación", S.jk === "verifica" ? "jkanime también. Pasa primero esta: con ella casi nunca hace falta la otra." : "Mientras no la pases, usamos jkanime.", "action", "verify"];
    if (S.jk === "verifica") return [VERIFY, verifyText(), "action", "verify"];
    if (S.rev === "error" || S.rev === "aqui" || S.rev === "otro") return revision6();
    if (S.av1 === "caido" && S.jk === "caido") return ["AnimeAV1 y jkanime no responden", "Lo intentaremos otra vez en unos 15 min. Lo que sigues está guardado.", "problem"];
    // La versión nueva puede ser la que sepa leer la página: gana a este aviso.
    if (S.av1 === "cambio" && !news()) return ["AnimeAV1 cambió su página: usamos jkanime", "Hace falta una versión nueva de rice-anime para volver a leerlo.", "problem"];
    if (S.av1 === "caido") return ["AnimeAV1 no responde: usamos jkanime", "Volvemos a probar en 12 min. No tienes que hacer nada.", "problem"];
    if (S.move?.of) return ["Pasando tus Animes a AnimeAV1", `${S.move.n} de ${S.move.of}. Puedes seguir usando la app.`, "busy"];
    if (news()) return [...says(), "update", S.up === "lista" ? "restart" : "page"];
    return revision6();
  }
  function strip() {
    const [title, detail, tone = "", act] = said();
    const label = { verify: "Pasar verificación", restart: "Reiniciar para actualizar", page: "Abrir página de descarga" }[act];
    const why = whyNot();
    return `<div class="strip strip6 ${tone}"><span class="mark"></span><p role="status"><strong>${title}</strong>${detail ? `<span>${detail}</span>` : ""}</p>${label ? `<button type="button" class="main6" data-a="${act}">${label}</button>` : ""}<span class="rev6"><small id="porque">${lastRev()}${why ? `<br>${why}` : ""}</small>${revButton()}</span></div>`;
  }
  const top = () => (S.move === "fin" && S.view === "viendo" && !S.query ? note(MOVED[0], `${MOVED[1]} Si alguno sí está en AnimeAV1, ábrelo y elige su Ficha.`, button("Entendido", "gotmove")) : "");
  function watching() {
    let html = watchingF5();
    for (const slug of Object.keys(S.follows)) if (onlyJk(slug)) html = html.replace(`<strong>${animes[slug].title}</strong>`, `<span class="rowhead"><strong>${animes[slug].title}</strong>${tag6(slug)}</span>`);
    for (const [slug, rows] of bySlug(S.wait)) html = html.replace(new RegExp(`(data-a="open:${slug}">.*?</small>)`, "s"), (m) => m.replace("</small>", `. <span class="ask6">${plural(rows.length, "te espera", "te esperan")}</span></small>`));
    return html;
  }
  function dock() {
    let html = noneLeft(dockF5());
    if (!S.wait.length) return html;
    if (!S.now && !S.queue.length) return html.replace(/<span class="c ok.*?<\/span><\/span>|<span class="off"><\/span>/, cell(S.wait[0][0], S.wait[0][1]));
    return html.replace(/(<span class="warn">\d+ fall|<button type="button" class="b "[^>]*data-a="descargas")/, `<span class="ask6">${plural(S.wait.length, "te espera", "te esperan")}</span>$1`);
  }

  /* Búsqueda: el Sitio de los resultados se dice bajo el título. Nunca se mezclan. */
  function results() {
    const site = S.tab ?? AV1;
    const back = button("Volver a Estoy viendo", "viendo");
    const head = `<div class="head"><h1>Resultados de “${esc(S.query)}”</h1>${back}</div>`;
    const lead = down() ? `<p class="sub">Son de jkanime, porque ${downWhy().replace("AnimeAV1 pide una verificación", "AnimeAV1 pide una verificación que falta pasar")}.</p>`
      : site === JK ? '<p class="sub" tabindex="-1" data-h>Son de jkanime. <button type="button" class="link" data-a="inav1">Volver a los de AnimeAV1</button></p>' : "";
    if (S.searching === "cargando") return head + lead + loadingTiles(site);
    if (S.searching === "verifica") return head + lead + verifyBox(site);
    if (S.searching === "caido") return head + lead + downBox(site, "injk");
    const slugs = hits(site);
    const offer = site === AV1 ? `<section class="more6"><div><h2>${slugs.length ? "¿No es ninguno de estos?" : "Puede que esté en jkanime"}</h2><p>jkanime tiene Animes que AnimeAV1 no tiene. Puede pedirte una verificación.</p></div>${button("Buscar en jkanime", "injk", "outline")}</section>` : "";
    return head + lead + (slugs.length ? tiles(slugs) : noHits(site)) + offer;
  }

  /* Descargas: "Te esperan" va entre la que baja y las fallidas. Un grupo por lo que hay que hacer. */
  function waiting() {
    if (!S.wait.length) return "";
    const cells = (rows) => `<ul class="wcells">${bySlug(rows).map(([slug, eps]) => `<li><span>${eps.map(([, n]) => cell(slug, n)).join("")}</span><button type="button" class="link plain" data-a="open:${slug}">${animes[slug].title}</button></li>`).join("")}</ul>`;
    const verify = waitingFor("verifica");
    const groups = [
      verify.length && `<li><div class="wtext"><h3>${VERIFY}</h3><p>Pásala una vez y ${verify.length === 1 ? "sigue solo" : `siguen solos los ${verify.length}`}. En cada Revisión miramos también si ya salieron en AnimeAV1.</p>${cells(verify)}</div>${button("Pasar verificación", "verify", "outline")}</li>`,
      ...bySlug(waitingFor("elige")).map(([slug, rows]) => `<li><div class="wtext"><h3>${chooseTitle(slug)}</h3><p>${chooseText(slug)}</p>${cells(rows)}</div>${button("Elegir Ficha", `choose:${slug}:${JK}`, "outline", net())}</li>`),
    ].filter(Boolean);
    return `<section class="section wait6" aria-labelledby="esperan"><h2 id="esperan" tabindex="-1" data-h>Te esperan</h2><p>${S.now || S.queue.length ? "Necesitan algo de ti. Los demás siguen bajando, y estos no cuentan como fallidos." : "Necesitan algo de ti. No hay nada más en cola."}</p><ul>${groups.join("")}</ul></section>`;
  }
  function downloads() {
    const html = noneLeft(downloadsF5());
    const at = html.indexOf('<section class="section">');
    return at < 0 ? html + waiting() : html.slice(0, at) + waiting() + html.slice(at);
  }

  /* Detalle */
  function fichas(slug) {
    const both = has(slug, AV1) && has(slug, JK);
    const rows = [AV1, JK].map((site) => {
      const on = has(slug, site);
      const acts6 = !on ? button("Elegir", `choose:${slug}:${site}`, fichasOf(slug)[site] === "dudosa" ? "outline" : "", net()) : both ? `${button("Cambiar", `choose:${slug}:${site}`, "", net())}${button("Quitar", `remove:${site}`, "quiet", net())}` : "";
      return `<li><span class="fcover">${on ? poster(slug) : ""}</span><div><h4>${site}</h4>${on ? `<p class="ftitle">${animes[slug].title}</p>` : ""}<p>${fichaText(slug, site)}</p></div>${acts6 ? `<div class="acts6">${acts6}</div>` : ""}</li>`;
    });
    return `<section class="fichas6" data-fichas aria-labelledby="fichas"><h3 id="fichas" tabindex="-1" data-h>Fichas</h3><p>Lo que publica cada Sitio de este Anime. ${both ? "Si una es de otro, cámbiala o quítala." : has(slug, AV1) ? "" : "El nombre y la portada salen de jkanime."}</p><ul>${rows.join("")}</ul></section>`;
  }
  function detail() {
    const { slug } = S;
    if (S.choose) return choosePanel();
    if (S.loading) return detailF3().replace(/(<\/div>)(<footer)/, `<div class="fichas6"><h3>Fichas</h3>${skel("70%", 14)}${skel("100%", 84, 8)}${skel("100%", 84, 8)}</div>$1$2`);
    if (S.picking !== null) return detailF3();
    let html = detailF5();
    html = html.replace("</h2>", () => `</h2>${tag6(slug)}`);
    html = html.replace("Para seguir, dejar de ver o pedir una Descarga", "Para seguir, dejar de ver, cambiar una Ficha o pedir una Descarga");
    const notes = [
      S.offer && note(offerTitle(), offerText(), offerButtons()),
      S.late && note(lateTitle, lateText(slug), S.late === "elige" ? button("Elegir Ficha", `choose:${slug}:${JK}`, "outline", net()) : ""),
    ].filter(Boolean).join("");
    html = html.replace('<section class="block"', () => `${notes}<section class="block"`);
    return html.replace('</section></div><footer class="pfoot">', () => `</section>${fichas(slug)}</div><footer class="pfoot">`);
  }

  /* Elegir la Ficha: en el mismo panel, con la que ya hay arriba para comparar. */
  function choosePanel() {
    const { slug, choose: c } = S;
    const { site } = c;
    const against = other(site);
    const list = c.state === "cargando" ? `<p class="sr" role="status">Buscando en ${site}</p><div class="cands" aria-busy="true">${range(3).map(() => `<span class="cand">${skel("20px", 20, 10)}${skel("48px", 68, 6)}<span class="ctext">${skel("55%", 16)}${skel("75%", 13)}</span></span>`).join("")}</div>`
      : c.state === "verifica" ? verifyBox(site)
        : c.state === "caido" ? downBox(site, `choose:${slug}:${site}`)
          : c.state === "vacio" ? note("", `${site} no tiene ningún Anime con ese nombre. Prueba con menos palabras, o con el nombre original.`)
            : `<div class="cands" role="radiogroup" aria-label="Animes de ${site}">${candidates[site].map(([s, url], i) => `<label class="cand ${c.pick === i ? "on" : ""}"><input type="radio" name="cand" value="${i}" data-a="cand:${i}" ${c.pick === i ? "checked" : ""}><span class="fcover">${poster(s)}</span><span class="ctext"><strong>${animes[s].title}</strong><small>${url}</small>${c.pick === i ? compared(slug, site) : ""}</span></label>`).join("")}</div>`;
    const body = `<h2 tabindex="-1" data-h>¿Cuál es este Anime en ${site}?</h2>
      ${c.failed ? note("No pudimos guardar la Ficha", "La API no respondió. Inténtalo de nuevo.", "", "problem") : ""}
      <div class="ref6"><span class="fcover">${poster(slug)}</span><div><h3>${animes[slug].title}</h3><p>En ${against} hay ${rangeText(last(slug))}. El último se detectó ${animes[slug].when}.</p></div></div>
      <form class="csearch" data-cands><input type="search" aria-label="Buscar este Anime en ${site}" value="${esc(animes[slug].title)}"><button class="b">Buscar</button></form>${list}`;
    const ready = c.pick !== undefined && c.read && !c.saving;
    return side(`Elegir la Ficha de ${site}`, body, `<p class="hint6">Lo que elijas solo te afecta a ti.</p>${button("Volver", "nochoose", "quiet")}<div>${button(`No está en ${site}`, "none", "", net())}${button(c.saving ? "Guardando" : "Usar esta Ficha", "use", "primary", ready ? net() : "disabled")}</div>`);
  }
  return { name: "Cada cosa en su sitio", strip, top, watching, dock, results, downloads, detail };
})();
