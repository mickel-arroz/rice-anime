/* ===================== A: una fila baja, y se decide en la card =====================
   Cada card lleva la carátula, el nombre y "No me interesa". Al quitar una, "Deshacer" ocupa su hueco. */
views6.A = view7({
  name: "Fila baja",
  nuevos() {
    const slugs = fila();
    if (!vista7() || !slugs.length || S.loading) return "";
    const card = (slug) => S.gone7.includes(slug)
      ? `<li class="gone7"><p>Quitaste ${name7(slug)}</p>${button(`Deshacer<span class="sr">: ${esc(animes[slug].title)}</span>`, `undo7:${slug}`, "outline", offNet())}</li>`
      : `<li class="card7"><button type="button" class="open7" data-a="open:${slug}"><span class="image7" aria-hidden="true">${poster(slug)}</span><span class="text7">${name7(slug)}</span></button><button type="button" class="no7" data-a="discard:${slug}" ${offNet()}>No me interesa<span class="sr">: ${esc(animes[slug].title)}</span></button></li>`;
    return `<section class="new7" aria-labelledby="nuevos7"><div class="head7"><h2 id="nuevos7">Animes nuevos</h2><button type="button" class="b skip7">Saltar a Estoy viendo</button>${S.offline ? '<p class="why7">Para quitar uno hace falta conexión con la API.</p>' : ""}<div class="arrows7">${arrow(-1)}${arrow(1)}</div></div><ul class="row7" aria-labelledby="nuevos7">${slugs.map(card).join("")}</ul></section>`;
  },
});
