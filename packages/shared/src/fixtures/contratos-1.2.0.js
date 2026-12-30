import { z } from "zod";

// packages/shared/src/constants/catalogo.ts
const maxDescriptionLength = 5e3;
// packages/shared/src/constants/descargas.ts
/** Cuántos Episodios sueltos caben en una petición. Ningún Anime tiene tantos. */
const maxSueltosPerRequest = 5e3;
/** Los motivos que son cosa de un Sitio. Su valor queda guardado. */
const sitioReasons = {
  unresponsive: "sitio-unresponsive",
  changed: "sitio-changed",
  /** Siguió pidiendo la Verificación anti-bots en sus reproductores, y los demás no sirvieron. */
  verification: "sitio-verification",
};
// packages/shared/src/constants/sitios.ts
const animeav1 = {
  id: "animeav1",
  name: "AnimeAV1",
  url: "https://animeav1.com/",
  imagesUrl: "https://cdn.animeav1.com/",
};
const jkanime = {
  id: "jkanime",
  name: "jkanime",
  url: "https://jkanime.net/",
  imagesUrl: "https://cdn.jkdesa.com/",
};
/** Todos, en el orden en que se usan. Es el mismo para todos los Usuarios. */
const sitios = [animeav1, jkanime];
const byId = {
  animeav1,
  jkanime,
};
/** El Sitio con ese identificador. */
const sitioOf = (id) => byId[id];
// packages/shared/src/constants/vistos.ts
/** De cuánto en cuánto van. */
const calificacionStep = 0.5;
/** Los Vistos se filtran por tramos de su Calificación: los dos extremos entran. En el orden en que se ofrecen. */
const tramosDeCalificacion = {
  five: {
    min: 5,
    max: 5,
  },
  four: {
    min: 4,
    max: 4.5,
  },
  three: {
    min: 3,
    max: 3.5,
  },
  less: {
    min: 1,
    max: 2.5,
  },
};
/** Cómo se ordena "Vistos". Queda guardado en el disco de cada PC: no se cambian. */
const ordenesDeVistos = ["marked", "rated", "az"];
// packages/shared/src/fichas.ts
/** Una Ficha en un solo texto. Queda en los datos guardados: no se cambia. */
const fichaKey = ({ sitio, slug }) => `${sitio}/${slug}`;
// packages/shared/src/contract/catalogo.ts
const sitioId = z.enum(sitios.map(({ id }) => id));
/** Los Sitios los hacen con el título completo: hay alguno de más de 200 caracteres. */
const fichaSlug = z
  .string()
  .max(300)
  .regex(/^[\w-]+$/);
/** De qué Ficha se habla. El mismo slug en dos Sitios son dos Fichas. */
const fichaRef = z.object({
  sitio: sitioId,
  slug: fichaSlug,
});
/**
 * Una Ficha que el Usuario quitó de un Anime, según el reloj de la API. Las Descargas que salieron de ella
 * hasta entonces siguen siendo de ese Anime.
 */
const fichaAnterior = fichaRef.extend({ removedAt: z.iso.datetime() });
/** El número de un Episodio, tal como lo publica su Sitio. Puede tener decimales. */
const episodioNumber = z
  .number()
  .min(0)
  .max(99999)
  .refine((number) => /^\d+(\.\d{1,3})?$/.test(String(number)), "Tiene demasiados decimales");
const episodioUpload = z.object({
  number: episodioNumber,
  /** Cuándo lo publicó su Sitio, si se sabe. */
  publishedAt: z.iso.datetime().optional(),
});
/** Solo de su Sitio: quien la usa lo comprueba con `hasOwnImage`. */
const imageUrl = z
  .string()
  .max(500)
  .regex(/^[^\s\\]*$/);
/** Si trae una imagen, es de su Sitio. */
const hasOwnImage = (one) =>
  one.imageUrl === null || one.imageUrl.startsWith(sitioOf(one.sitio).imagesUrl);
const foreignImage = "No es una imagen de su Sitio";
/**
 * La lista de Episodios de una Ficha la última vez que se leyó hasta el final. Con ella se piden solo
 * los que faltan. No se deduce del Catálogo, que conserva los Episodios que su Sitio quita.
 */
const listedEpisodios = z.object({
  count: z.number().int().min(0).max(1e5),
  /** El número del último de la lista, o `null` si estaba vacía. */
  last: episodioNumber.nullable(),
});
/** El siguiente Episodio de un Anime en emisión, y cuándo debería publicarlo su Sitio. */
const expectedEpisodio = z.object({
  number: episodioNumber,
  at: z.iso.datetime(),
});
/** Qué es un Anime, con las mismas palabras para todos los Sitios. */
const tipoDeAnime = z.enum(["series", "movie", "ova", "ona", "special"]);
/**
 * Si un Anime que ya comenzó va a tener más Episodios, según su Sitio. Uno por estrenar no tiene ninguno de
 * los dos.
 */
const estadoDeAnime = z.enum(["airing", "finished"]);
/**
 * El tipo y el estado de un Anime al consultarlos: el de su Ficha del primer Sitio que lo diga. No están si
 * ninguno lo dice, o si la API usa uno que esta versión no conoce; el estado, tampoco sin ningún Episodio.
 */
const suTipo = tipoDeAnime.optional().catch(void 0);
const suEstado = estadoDeAnime.optional().catch(void 0);
z.object({
  title: z.string().trim().min(1).max(300),
  imageUrl: imageUrl.nullable(),
  description: z
    .string()
    .trim()
    .max(maxDescriptionLength)
    .transform((text) => text || null)
    .nullable(),
  /** `null` es que no se espera ninguno. Sin él no se sabe, y se conserva el guardado. */
  expected: expectedEpisodio.nullable().optional(),
  /** Manda la última lectura: `null` es que su Sitio no dice ninguno que se use, y borra el guardado. */
  tipo: tipoDeAnime.nullable(),
  estado: estadoDeAnime.nullable(),
  episodios: z.array(episodioUpload).max(200),
  /** Solo con la última parte: dice que la lista ya está completa en el Catálogo. */
  listed: listedEpisodios.optional(),
});
const episodio = z.object({
  number: z.number(),
  /** Cuándo se detectó por primera vez. La pone la API y nunca cambia. */
  detectedAt: z.iso.datetime(),
});
const ficha = fichaRef.extend({
  title: z.string(),
  imageUrl: z.string().nullable(),
  description: z.string().nullable(),
  updatedAt: z.iso.datetime(),
  /** Los que dice su Sitio, si se saben. */
  tipo: suTipo,
  estado: suEstado,
  /** `null` si su lista todavía no se ha leído completa. */
  listed: listedEpisodios.nullable(),
  /** `null` si no se espera ninguno o no se sabe. Sin él, la API es de antes y no lo dice. */
  expected: expectedEpisodio.nullable().optional(),
  /** De menor a mayor número. */
  episodios: z.array(episodio),
});
// packages/shared/src/contract/revision.ts
const revisionStatus = z.object({
  /** La hora de la API: el reloj de un Dispositivo puede estar mal. */
  now: z.iso.datetime(),
  /** Cuándo terminó la última Revisión completada, o `null` si no ha habido ninguna. */
  lastCompletedAt: z.iso.datetime().nullable(),
  /** Desde cuándo se puede hacer la siguiente. `null` es que ya. */
  nextAt: z.iso.datetime().nullable(),
  /** Desde cuándo la puede pedir el Usuario. `null` es que ya. */
  manualAt: z.iso.datetime().nullable(),
  /**
   * Cuándo se guardó la última lista de Últimos agregados, o `null` si no hay ninguna. También la
   * cambia una Revisión que después se canceló.
   */
  ultimosAt: z.iso.datetime().nullable(),
  /** Quién revisa ahora: el Dispositivo que pregunta (`here`), otro, o nadie. */
  running: z.enum(["here", "elsewhere"]).nullable(),
});
const fichaPorRevisar = fichaRef.extend({
  listed: listedEpisodios.nullable(),
  /** El siguiente que debería publicar su Sitio. `null` si no se espera ninguno, o no se sabe. */
  expected: expectedEpisodio.nullable(),
  /** Lo leyó hace menos de una hora una Revisión que se canceló: no hace falta repetirlo. */
  alreadyRevised: z.boolean(),
});
/** Un Anime con algún Seguimiento, por su Ficha del primer Sitio que lo tiene. */
const revisionFicha = fichaPorRevisar.extend({
  /**
   * Las que tiene además en el Sitio de respaldo: una, o varias si cada Usuario la corrigió a su manera. Solo
   * hacen falta si el principal no se puede leer.
   */
  respaldos: z.array(fichaPorRevisar),
});
/** Un Anime que va atrasado en el Sitio principal, por su Ficha de ahí. */
const animeAtrasado = fichaRef.extend({
  title: z.string(),
  /** Las que tiene en el Sitio de respaldo, donde puede que ya esté. */
  respaldos: z.array(fichaPorRevisar),
  /** Le falta la Ficha de respaldo a algún Usuario, y toca buscarla. */
  needsSearch: z.boolean(),
});
const animesAtrasados = z.array(animeAtrasado);
const revisionLock = z.object({
  status: revisionStatus,
  /** Las Fichas que hay que revisar, o `null` si no se concedió el candado. */
  fichas: z.array(revisionFicha).nullable(),
});
z.object({ result: z.enum(["completed", "cancelled"]) });
// packages/shared/src/contract/animes-nuevos.ts
/** Un Alta, como la lee la Revisión. */
const alta = fichaRef
  .extend({
    title: z.string().trim().min(1).max(300),
    /** Su carátula, si el Sitio la da ahí. */
    imageUrl: imageUrl.nullable(),
    /** Si el Sitio lo dice ahí. Sin él, se conserva el que ya se supiera. */
    tipo: tipoDeAnime.optional(),
    /** Cuándo lo añadió su Sitio. Sin ella, cuenta desde que se detectó. */
    addedAt: z.iso.datetime().optional(),
  })
  .refine(hasOwnImage, foreignImage);
/** Puede no haber ninguno. */
const altasUpload = z
  .array(alta)
  .max(500)
  .refine((list) => new Set(list.map(fichaKey)).size === list.length, "Repite un Anime");
/** Uno por Anime, con el título y la carátula de su Ficha del primer Sitio que lo tiene. */
const animeNuevo = fichaRef.extend({
  /**
   * Todas las del Anime, en el orden de los Sitios: la primera es la de arriba. También las que se llaman igual
   * y todavía no están emparejadas.
   */
  fichas: z.array(fichaRef).min(1),
  title: z.string(),
  imageUrl: z.string().nullable(),
  tipo: suTipo,
  estado: suEstado,
  /**
   * Cuántos Episodios tiene, especiales incluidos. El que está en varias Fichas cuenta una vez. No va si no se ha
   * leído la lista de ninguna.
   */
  episodioCount: z.number().optional(),
  /** Desde cuándo es nuevo, según el reloj de la API. */
  since: z.iso.datetime(),
  /** El Usuario lo descartó y lo deshizo: ya lo conoce, aunque fuera en otro Dispositivo. */
  isRestored: z.boolean().optional(),
});
const animesNuevos = z.array(animeNuevo);
/** Las que falta leer. */
const animesNuevosPorLeer = z.array(fichaPorRevisar);
z.object({
  /** Las que se le conocen al Anime. Vale también para las que tenga emparejadas, ahora o después. */
  fichas: z.array(fichaRef).min(1).max(20),
  /** `false` lo deshace. */
  isDiscarded: z.boolean(),
});
// packages/shared/src/contract/dispositivo.ts
const dispositivoId = z.uuid();
z.object({
  /** Con el que empieza. Después lo cambia el Usuario, y registrarse otra vez no lo toca. */
  name: z.string().trim().min(1).max(255),
  /** Sistema operativo, como se muestra: "Windows 11". */
  os: z.string().trim().min(1).max(100),
});
z.object({ name: z.string().trim().min(1).max(40) });
z.object({ reason: z.literal("Dispositivo desvinculado") });
z.object({ enabled: z.boolean() });
const dispositivo = z.object({
  id: dispositivoId,
  name: z.string(),
  os: z.string(),
  linkedAt: z.iso.datetime(),
  lastSeenAt: z.iso.datetime(),
  /** Desde cuándo es un Dispositivo descargador, o `null` si no descarga. */
  downloadsSince: z.iso.datetime().nullable(),
});
/** Un Dispositivo, visto desde el que hace la petición. */
const dispositivoVinculado = dispositivo.extend({
  /** Dispositivo activo: habló con la API en las últimas 24 horas. Lo calcula la API. */
  active: z.boolean(),
  /** Es el que hace la petición. */
  current: z.boolean(),
});
const dispositivosVinculados = z.array(dispositivoVinculado);
// packages/shared/src/contract/descargas.ts
/** Un Episodio que un Dispositivo tiene que descargar. */
const episodioEnCola = z.object({
  number: episodioNumber,
  /** Ya había bajado bien: se pidió volver a descargarlo. */
  isAgain: z.boolean(),
  /** Se pidió a mano: toca aunque el Dispositivo no sea descargador. */
  isRequested: z.boolean(),
  /**
   * Desde cuándo se puede bajar, si acaba de publicarse. `null` es que ya, y siempre lo es en lo que se pidió a
   * mano. Una cola guardada por una versión anterior no lo trae.
   */
  readyAt: z.iso.datetime().nullable().default(null),
});
/** Los Episodios de una Ficha que un Dispositivo tiene que descargar. */
const animeEnCola = fichaRef.extend({
  /** Todas las de su Anime, en el orden de los Sitios. */
  fichas: z.array(fichaRef).min(1),
  /** Las que el Usuario quitó de él, si quitó alguna. */
  anteriores: z.array(fichaAnterior).optional(),
  /** El del Anime: el de la primera de esas Fichas. */
  title: z.string(),
  /** `null` si ya no lo sigue, y solo toca lo que se pidió a mano. */
  startEpisodio: z.number().nullable(),
  /** De menor a mayor, y nunca vacía. */
  episodios: z.array(episodioEnCola).min(1),
});
/**
 * La cola de un Dispositivo, en orden: Anime por Anime, y de cada uno, lo más antiguo primero. Un
 * Episodio está una sola vez, en el primer Sitio que lo tiene.
 */
const cola = z.array(animeEnCola);
/** Cómo terminó una Descarga: exitosa, fallida o cancelada. Lo demás es local del Dispositivo. */
const descargaResult = z.enum(["completed", "failed", "cancelled"]);
/** Por qué terminó así. El primero es de una exitosa que no hizo falta bajar; los demás, fallos. */
const descargaReason = z.enum([
  "already-on-disk",
  "no-link",
  "dubbed-only",
  "network",
  sitioReasons.unresponsive,
  sitioReasons.changed,
  sitioReasons.verification,
  "incomplete",
  "not-writable",
  "foreign-file",
  "path-too-long",
  "unknown",
]);
/**
 * Qué se pide: `retry` es "Reintentar" una fallida o una cancelada, y `redownload`, "Volver a
 * descargar" una exitosa. `download` es "Descargar también aquí" uno sin Descarga exitosa en ese
 * Dispositivo; vale para cualquiera del Catálogo, aunque no se siga su Anime.
 */
const solicitudKind = z.enum(["retry", "redownload", "download"]);
fichaRef.extend({
  number: episodioNumber,
  kind: solicitudKind,
});
fichaRef.extend({ numbers: z.array(episodioNumber).min(1).max(maxSueltosPerRequest) });
/** Una Descarga que terminó, como la cuenta su Dispositivo. La Ficha es de la que salió. */
const descargaReport = fichaRef.extend({
  number: episodioNumber,
  result: descargaResult,
  reason: descargaReason.nullable(),
  /** El nombre del Servidor de video que se usó, si se llegó a usar alguno. */
  videoServer: z.string().min(1).max(50).nullable(),
  attempts: z.int().min(1).max(100),
  /** Lo que pesa el archivo, si se sabe. */
  sizeBytes: z.int().nonnegative().nullable(),
  /** Según el reloj del Dispositivo. Con el Episodio, dice de qué Descarga se trata. */
  startedAt: z.iso.datetime(),
});
z.array(descargaReport).min(1).max(200);
const descargaReportsResult = z.object({
  /** El lugar en la lista de las que no se registraron: su Episodio no está en el Catálogo. */
  unknown: z.array(z.int()),
});
const descargaRegistrada = descargaReport
  .pick({
    sitio: true,
    slug: true,
    number: true,
    result: true,
    reason: true,
    attempts: true,
    sizeBytes: true,
  })
  .extend({
    videoServer: descargaReport.shape.videoServer.optional(),
    /** Según el reloj de la API. */
    finishedAt: z.iso.datetime(),
  });
/** De menor a mayor y, de un Episodio, de la más antigua a la más reciente. Los Episodios sin ninguna Descarga terminada no están. */
const animeDescargas = z.array(descargaRegistrada);
/** Lo de un Anime en un Dispositivo. */
const animeEnDispositivo = z.object({
  dispositivoId,
  /**
   * De menor a mayor, y uno por Episodio: su última Descarga exitosa o, si nunca hubo una, la última que
   * terminó. Los Episodios sin ninguna no están.
   */
  episodios: z.array(
    descargaRegistrada.pick({
      number: true,
      result: true,
      finishedAt: true,
    }),
  ),
});
/** Los Dispositivos sin ninguna Descarga terminada de ese Anime no están. */
const animeEnDispositivos = z.array(animeEnDispositivo);
// packages/shared/src/contract/emparejamiento.ts
/** La Ficha que se sigue. Con el título se busca en el otro Sitio. */
const fichaPorEmparejar = fichaRef.extend({ title: z.string() });
const porEmparejar = z.array(fichaPorEmparejar);
z.discriminatedUnion("found", [
  z.object({
    found: z.literal("one"),
    slug: fichaSlug,
  }),
  z.object({ found: z.literal("none") }),
  z.object({ found: z.literal("unclear") }),
]);
/**
 * Cómo quedó: emparejada, sin Ficha en el otro Sitio, o sin poder decidirlo. Su valor queda guardado.
 */
const emparejamientoResult = z.enum(["paired", "missing", "unclear"]);
/** Lo que decidió la API: un candidato que no es claro queda como `unclear`. */
const emparejamiento = z.object({ result: emparejamientoResult });
// packages/shared/src/contract/seguimiento.ts
const seguimientoRequest = z.object({
  /** Un Episodio especial no puede ser el de inicio, así que es un entero. */
  startEpisodio: z.number().int().min(0).max(1e5),
});
/**
 * Uno por Anime. La Ficha, el título y la imagen son los del primer Sitio que lo tiene, aunque se
 * siguiera desde otro; los Episodios, los de todas sus Fichas.
 */
const seguimiento = fichaRef.extend({
  /** Todas las del Anime, en el orden de los Sitios: la primera es la de arriba. */
  fichas: z.array(fichaRef).min(1),
  /** Las que el Usuario quitó de él, si quitó alguna. */
  anteriores: z.array(fichaAnterior).optional(),
  /** Ya se buscó en el Sitio principal, y ahí no está. */
  isSoloEnRespaldo: z.boolean(),
  title: z.string(),
  imageUrl: z.string().nullable(),
  tipo: suTipo,
  estado: suEstado,
  startEpisodio: z.number(),
  createdAt: z.iso.datetime(),
  /** El último Episodio no especial del Catálogo, o `null` si no hay ninguno. */
  lastEpisodio: z
    .object({
      number: z.number(),
      detectedAt: z.iso.datetime(),
      /** Cuándo salió, si se sabe: no de uno que ya estaba al leer su Anime por primera vez. */
      publishedAt: z.iso.datetime().optional(),
    })
    .nullable(),
  /** Los números de los últimos Episodios, especiales incluidos, de menor a mayor. */
  recentEpisodios: z.array(z.number()),
  /**
   * Los anteriores a esos, si los hay, para una card ancha. Van aparte porque la 1.0.0 dibuja todos los recientes,
   * quepan o no.
   */
  previousEpisodios: z.array(z.number()).optional(),
});
const seguimientos = z.array(seguimiento);
// packages/shared/src/contract/fichas-de-anime.ts
/**
 * Por qué es esa Ficha, o por qué no hay:
 * - `own`: es la que el Anime ya tenía; por ejemplo, porque es la única.
 * - `paired`: se emparejó sola. `chosen`: la eligió el Usuario.
 * - `pending`: no se ha buscado en ese Sitio.
 * - `unclear`: hay varias parecidas. `missing`: no se encontró.
 * - `none`: el Usuario dijo que no está.
 */
const fichaEstado = z.enum(["own", "paired", "chosen", "pending", "unclear", "missing", "none"]);
const fichaDeAnime = z.object({
  sitio: sitioId,
  estado: fichaEstado,
  /**
   * Se buscó y no se encontró, pero desde entonces salió otro Episodio o pasó mucho tiempo: puede que ya
   * esté, y toca buscarla otra vez.
   */
  isOutdated: z.boolean().optional(),
  /** `null` si el Anime no tiene ninguna en ese Sitio. */
  ficha: z
    .object({
      slug: fichaSlug,
      title: z.string(),
      imageUrl: z.string().nullable(),
      /** Su lista se leyó hasta el final alguna vez. Si no, solo se conocen Episodios sueltos. */
      isListed: z.boolean(),
      /** El menor y el mayor de los que se conocen, y cuándo se detectó el mayor. `null` si ninguno. */
      episodios: z
        .object({
          first: z.number(),
          last: z.number(),
          lastDetectedAt: z.iso.datetime(),
        })
        .nullable(),
    })
    .nullable(),
});
const fichasDeAnime = z.object({
  /** Uno por Sitio, en su orden. */
  sitios: z.array(fichaDeAnime),
  /** Los de todas sus Fichas, de menor a mayor: el mismo número es el mismo Episodio. */
  episodios: z.array(episodio),
  tipo: suTipo,
  estado: suEstado,
  /** Las que el Usuario quitó de él, si quitó alguna. */
  anteriores: z.array(fichaAnterior).optional(),
  /** El Episodio que el Sitio principal ya debería tener y no tiene, si el Usuario sigue el Anime. */
  atraso: z
    .object({
      number: z.number(),
      /** Para cuándo se esperaba. `null` si se lo saltó: ya tiene el siguiente. */
      expectedAt: z.iso.datetime().nullable(),
    })
    .optional(),
});
z.object({
  /** `null`: el Anime no está en ese Sitio. */
  slug: fichaSlug.nullable(),
  /**
   * El Episodio de inicio nuevo de su Seguimiento. Hace falta si la Ficha elegida no llega al que tiene;
   * sin él, la API no guarda nada.
   */
  startEpisodio: seguimientoRequest.shape.startEpisodio.optional(),
});
// packages/shared/src/contract/session.ts
const usuario = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  photoUrl: z.string().nullable(),
});
// packages/shared/src/contract/ultimos-agregados.ts
/** Un Episodio de la lista. */
const ultimoAgregado = fichaRef
  .extend({
    /** El título del Anime. */
    title: z.string().trim().min(1).max(300),
    number: episodioNumber,
    /** La que trae la página de inicio, que no es la portada del Anime. */
    imageUrl: imageUrl.nullable(),
    /** Cuándo lo publicó su Sitio, si se sabe. Solo va al subirla. */
    publishedAt: z.iso.datetime().optional(),
  })
  .refine(hasOwnImage, foreignImage);
const ultimosAgregados = z.array(ultimoAgregado);
/** Un Sitio siempre tiene alguno: una lista vacía es que no se leyó bien, y no borra la guardada. */
const ultimosAgregadosUpload = ultimosAgregados
  .min(1)
  .max(500)
  .refine(
    (list) => new Set(list.map((one) => `${fichaKey(one)}/${one.number}`)).size === list.length,
    "Repite un Episodio",
  );
z.object({
  ultimos: ultimosAgregadosUpload,
  nuevos: altasUpload,
});
// packages/shared/src/contract/vistos.ts
const calificacion = z.number().min(1).max(5).multipleOf(calificacionStep);
z.object({ calificacion });
/** Uno de la lista, con lo que enseña su card. Hay uno por Anime. La Ficha, el título y la imagen son los del primer Sitio que lo tiene. */
const visto = fichaRef.extend({
  /** Todas las del Anime, en el orden de los Sitios: la primera es la de arriba. */
  fichas: z.array(fichaRef).min(1),
  title: z.string(),
  imageUrl: z.string().nullable(),
  tipo: suTipo,
  estado: suEstado,
  calificacion: z.number(),
});
/** Lo que se sabe de cada Visto sin pedir la lista: para reconocerlo en otras pantallas y para su Detalle. */
const vistoEnIndice = visto
  .pick({
    fichas: true,
    calificacion: true,
  })
  .extend({
    /** Cuándo se marcó, o cuándo lo terminó por última vez si lo volvió a seguir. */
    markedAt: z.iso.datetime(),
    /** El Episodio de inicio con el que volvería a "Estoy viendo", si se seguía al marcarlo. */
    startEpisodio: z.number().optional(),
  });
/** Sube en 1 con cada cambio en los Vistos de un Usuario, desde donde sea. Si es la misma, no cambió ninguno. */
const version = z.number().int().min(0);
const indiceDeVistos = z.object({
  version,
  vistos: z.array(vistoEnIndice),
});
/** Un cambio guardado, y la versión en la que quedaron los Vistos. */
const vistoGuardado = z.object({
  version,
  visto: vistoEnIndice,
});
/** `seguimiento`: con el que queda un Anime al dejar de ser Visto, o `null` si no se sigue. */
const vistoQuitado = z.object({
  version,
  seguimiento: seguimiento.nullable(),
});
const tramos = Object.keys(tramosDeCalificacion);
/** Varios valores en un solo parámetro, separados por comas. Sin él, ninguno. */
const lista = (one) =>
  z
    .string()
    .default("")
    .transform((text) => (text === "" ? [] : text.split(",")))
    .pipe(z.array(one));
z.object({
  orden: z.enum(ordenesDeVistos),
  calificaciones: lista(z.enum(tramos)),
  tipos: lista(tipoDeAnime),
  cuantos: z.coerce.number().int().min(1).max(100).default(20),
  /** La Ficha del último que ya se tiene: se piden los que van detrás. */
  despues: z
    .string()
    .transform((key) => {
      const [sitio, slug] = key.split("/");
      return {
        sitio,
        slug,
      };
    })
    .pipe(fichaRef)
    .optional(),
  /** Con `despues`, la versión de los que ya se tienen. */
  version: z.coerce.number().pipe(version).optional(),
}).refine(({ despues, version }) => (despues === void 0) === (version === void 0));
// packages/shared/entrada.mjs
const contratos = {
  usuario,
  dispositivo,
  dispositivosVinculados,
  seguimientos,
  seguimiento,
  cola,
  animeDescargas,
  animeEnDispositivos,
  descargaReportsResult,
  indiceDeVistos,
  tandaDeVistos: z.object({
    version,
    vistos: z.array(visto),
    /** Cuántos traerá la siguiente tanda, `vistosPorTanda` como mucho. Con 0, no hay más. */
    siguen: z.number().int().min(0),
  }),
  vistoGuardado,
  vistoQuitado,
  animesNuevos,
  animesNuevosPorLeer,
  ultimosAgregados,
  revisionStatus,
  revisionLock,
  animesAtrasados,
  porEmparejar,
  emparejamiento,
  ficha,
  fichasDeAnime,
};

export { contratos };
