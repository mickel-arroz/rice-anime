/* ---------- Barra del prototipo ---------- */
const all6 = Object.keys(views6);
if (all6.includes(params.get("variante"))) V = params.get("variante");
if (!clean) {
  document.body.classList.add("conbarra");
  const keys = Object.keys(states6);
  const many = all6.length > 1;
  const bar = document.createElement("div");
  bar.className = "bar";
  bar.innerHTML = `${many ? `${all6.map((id) => `<button type="button" class="txt" data-bar="${id}">${id}<span class="long">, ${views6[id].name.toLowerCase()}</span></button>`).join("")}<hr>` : ""}<button type="button" data-step="-1" aria-label="Escenario anterior">‹</button><select aria-label="Escenario">${keys.map((k) => `<option value="${k}">${k.slice(0, 2)}. ${states6[k][0]}</option>`).join("")}</select><button type="button" data-step="1" aria-label="Escenario siguiente">›</button>`;
  const go = (k) => { clearTimeout(timer6); load(k); scrollTo(0, 0); render(); };
  const step = (by) => go(keys[(keys.indexOf(key) + by + keys.length) % keys.length]);
  bar.addEventListener("click", (event) => {
    const target = event.target.closest("button");
    if (!target) return;
    event.stopPropagation();
    if (target.dataset.step) return step(Number(target.dataset.step));
    V = target.dataset.bar; go(key);
  });
  bar.querySelector("select").onchange = (event) => go(event.target.value);
  document.body.append(bar);
  sync6 = () => { bar.querySelector("select").value = key; for (const el of bar.querySelectorAll("[data-bar]")) el.ariaPressed = String(el.dataset.bar === V); };
  if (many) document.addEventListener("keydown", (event) => {
    const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!by || event.target.matches("input, select, .row7 *")) return;
    V = all6[(all6.indexOf(V) + by + all6.length) % all6.length];
    go(key);
  });
  // La que baja avanza sola: así se ve que lo que espera no la detiene.
  setInterval(() => { if (S.now?.stage === "bajando") tick(); }, 250);
}
load(key);
render();
