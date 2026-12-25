/** Una web de la que la app saca los Animes y sus Episodios. */
export interface Sitio {
  /** Queda en los datos guardados: no se cambia. */
  id: SitioId;
  /** Como se le llama en los textos. */
  name: string;
  /** Su página de inicio, con la barra final. */
  url: string;
  /** De dónde salen sus imágenes: no se admite ninguna de otra parte. */
  imagesUrl: string;
}

export type SitioId = "jkanime";

export const jkanime: Sitio = {
  id: "jkanime",
  name: "jkanime",
  url: "https://jkanime.net/",
  imagesUrl: "https://cdn.jkdesa.com/",
};

/** Todos, en el orden en que se usan. Es el mismo para todos los Usuarios. */
export const sitios = [jkanime] as const satisfies readonly Sitio[];

/** El que la app usa para todo mientras funcione. */
export const sitioPrincipal: Sitio = sitios[0];
