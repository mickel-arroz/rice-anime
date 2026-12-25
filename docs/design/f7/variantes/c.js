/* ===================== C: una línea, y se decide en el Detalle =====================
   Las cards son las de Últimos agregados, solo para abrirlas. "No me interesa" está en el Detalle, junto a
   "Estoy viendo", y "Deshacer" sale en la columna del título. */
views6.C = view7({
  name: "Una línea",
  nuevos() {
    const slugs = vivos();
    const gone = S.gone7.at(-1);
    if (!vista7() || (!slugs.length && !gone) || S.loading) return "";
    const card = (slug) => `<li class="mini7"><button type="button" class="open7" data-a="open:${slug}"><span class="image7" aria-hidden="true">${poster(slug)}</span><span class="text7">${name7(slug)}</span></button></li>`;
    return `<section class="new7 line7" aria-labelledby="nuevos7"><div class="lead7"><h2 id="nuevos7">Animes nuevos</h2>${gone ? `<p>Quitaste uno. <button type="button" class="link" data-a="undo7:${gone}">Deshacer</button></p>` : `<div class="arrows7">${arrow(-1)}${arrow(1)}</div>`}</div><ul class="row7" aria-labelledby="nuevos7">${slugs.map(card).join("")}</ul></section>`;
  },
  detail() {
    const html = detail7();
    const { slug } = S;
    if (S.picking !== null || S.loading || !vivos().includes(slug)) return html;
    return html.replace(/(<button type="button" class="b primary" data-a="pick:)/, `<div>${button("No me interesa", `discardhere:${slug}`, "", net())}$1`).replace("</footer></section></div>", "</div></footer></section></div>");
  },
});
acts.discardhere = (slug) => { acts.close(); acts.discard(slug); };
