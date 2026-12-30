/** Lo que dice de sí cada Sitio, antes de saber cuáles hay. */
interface SitioDefinition {
  /** Queda en los datos guardados: no se cambia. */
  id: string;
  /** Como se le llama en los textos. */
  name: string;
  /** Su página de inicio, con la barra final. */
  url: string;
  /** De dónde salen sus imágenes: no se admite ninguna de otra parte. */
  imagesUrl: string;
  /** No pide la Verificación anti-bots. Si no, puede pedirla. */
  isLibre: boolean;
  /** Los relacionados que da la página de un Anime traen su carátula. */
  hasCoversInRelacionados: boolean;
}

/** Una web de la que la app saca los Animes y sus Episodios. */
export interface Sitio extends SitioDefinition {
  id: SitioId;
}

export const animeav1 = {
  id: "animeav1",
  name: "AnimeAV1",
  url: "https://animeav1.com/",
  imagesUrl: "https://cdn.animeav1.com/",
  isLibre: true,
  hasCoversInRelacionados: true,
} as const satisfies SitioDefinition;

export const jkanime = {
  id: "jkanime",
  name: "jkanime",
  url: "https://jkanime.net/",
  imagesUrl: "https://cdn.jkdesa.com/",
  isLibre: false,
  hasCoversInRelacionados: false,
} as const satisfies SitioDefinition;

/**
 * Todos los que la app ha usado. No se quita ninguno: sin él no se entenderían los datos guardados.
 */
export const sitiosConocidos = [animeav1, jkanime] as const satisfies readonly SitioDefinition[];

export type SitioId = (typeof sitiosConocidos)[number]["id"];

/** Los que se usan, por prioridad. Es la misma lista para todos los Usuarios. */
export const sitiosActivos: readonly Sitio[] = [
  // Comentar una línea apaga ese Sitio, sin borrar nada de lo guardado de él.
  animeav1,
  jkanime,
];

/** El Sitio con ese identificador, esté activo o no. */
export const sitioOf = (id: SitioId) => sitiosConocidos.find((sitio) => sitio.id === id) as Sitio;

/** Algo de cada Sitio conocido. */
export const porSitio = <T>(of: (id: SitioId) => T) =>
  Object.fromEntries(sitiosConocidos.map(({ id }) => [id, of(id)])) as Record<SitioId, T>;

/** La forma que le da cada Sitio a la página de una Ficha, desde su raíz. */
export const fichaPaths: Record<SitioId, (slug: string) => string> = {
  animeav1: (slug) => `media/${slug}`,
  jkanime: (slug) => `${slug}/`,
};

/** La forma que le da cada Sitio a la página de un Episodio, desde su raíz. */
export const episodioPaths: Record<SitioId, (slug: string, number: number) => string> = {
  animeav1: (slug, number) => `media/${slug}/${number}`,
  jkanime: (slug, number) => `${slug}/${number}/`,
};

/**
 * Otra lista de activos, para las pruebas: sus identificadores en orden, separados por comas. Sin ella, la de
 * verdad. Solo la leen la API local y la app sin empaquetar.
 */
export const sitiosActivosFrom = (ids: string | undefined): readonly Sitio[] =>
  ids
    ? ids.split(",").map((id) => {
        const sitio = sitiosConocidos.find((one) => one.id === id);
        if (!sitio) throw new Error(`No se conoce el Sitio "${id}"`);
        return sitio;
      })
    : sitiosActivos;

/** Todos, como cuando la lista era una sola. Lo nuevo usa los activos o los conocidos. */
export const sitios = sitiosConocidos;
/** El que se usa primero. */
export const sitioPrincipal = animeav1;
/** El que tiene lo que al principal le falta. */
export const sitioRespaldo = jkanime;
/** El que no es ese. */
export const otroSitio = (id: SitioId): Sitio =>
  id === sitioPrincipal.id ? sitioRespaldo : sitioPrincipal;

/** Cuánto se anidan, como mucho, los datos de una página. Sobra, y queda lejos de llenar la pila. */
export const maxLiteralDepth = 100;
