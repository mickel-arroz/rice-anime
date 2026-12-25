/* ===================== B: carátulas =====================
   La carátula manda, como en los resultados. "No me interesa" es un aspa en su esquina, y "Deshacer" sale
   junto al título, solo para el último. */
views6.B = view7({
  name: "Carátulas",
  nuevos() {
    const slugs = vivos();
    const gone = S.gone7.at(-1);
    if (!vista7() || (!slugs.length && !gone) || S.loading) return "";
    const card = (slug) => `<li class="tile7"><button type="button" class="open7" data-a="open:${slug}"><span class="image7" aria-hidden="true">${poster(slug)}</span><span class="text7">${name7(slug)}</span></button><button type="button" class="no7" data-a="discard:${slug}" aria-label="No me interesa: ${esc(animes[slug].title)}" title="No me interesa" ${offNet()}><span><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg></span></button></li>`;
    const said = gone ? `<div class="said7"><span>Quitaste ${esc(animes[gone].title)}</span>${button("Deshacer", `undo7:${gone}`, "outline", offNet())}</div>` : "";
    return `<section class="new7" aria-labelledby="nuevos7"><div class="head7"><h2 id="nuevos7">Animes nuevos</h2>${said}</div>${slugs.length ? `<div class="wrap7">${arrow(-1, "prev")}<ul class="row7" aria-labelledby="nuevos7">${slugs.map(card).join("")}</ul>${arrow(1, "next")}</div>` : ""}</section>`;
  },
});
