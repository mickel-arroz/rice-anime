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

export type SitioId = "animeav1" | "jkanime";

export const animeav1 = {
  id: "animeav1",
  name: "AnimeAV1",
  url: "https://animeav1.com/",
  imagesUrl: "https://cdn.animeav1.com/",
} as const satisfies Sitio;

export const jkanime = {
  id: "jkanime",
  name: "jkanime",
  url: "https://jkanime.net/",
  imagesUrl: "https://cdn.jkdesa.com/",
} as const satisfies Sitio;

/** Todos, en el orden en que se usan. Es el mismo para todos los Usuarios. */
export const sitios = [animeav1, jkanime] as const satisfies readonly Sitio[];

const byId: Record<SitioId, Sitio> = { animeav1, jkanime };
/** El Sitio con ese identificador. */
export const sitioOf = (id: SitioId) => byId[id];

/** El que se usa primero. */
export const sitioPrincipal = animeav1;
/** El que tiene lo que al principal le falta. */
export const sitioRespaldo = jkanime;

/** El único que lee la Revisión, hasta que lea también AnimeAV1 (#44). */
export const sitioDeRevision = jkanime;
/** El único del que se descarga, hasta que se pueda también de AnimeAV1 (#48). */
export const sitioDeDescargas = jkanime;
