import type { SitioId } from "./sitios.ts";
import { dayMs, gib, kib, mib, minuteMs, secondMs } from "./unidades.ts";

/* La cola. */

/** Lo que se espera antes de cada reintento automático con lo mismo. Son tantos como esperas. */
export const descargaRetryMs: readonly number[] = [10 * secondMs, 40 * secondMs, 2 * minuteMs];
/** Los que puede gastar una Descarga entre todos sus Servidores: ninguna detiene la cola sin fin. */
export const maxDescargaRetries = 9;
/** Los de un Servidor cuya página carga y no da ningún video: casi siempre es que ya no lo tiene. */
export const maxSilentRetries = 1;
/** Con la cola parada, cada cuánto se mira si ya se arregló. */
export const colaRecheckMs = 30 * secondMs;
/** Cada cuánto se cuenta el avance. */
export const descargaProgressMs = 500;
/** La velocidad es la de este último rato. */
export const descargaSpeedWindowMs = 5 * secondMs;
/** Cuántos ya descargados se ven de cada Anime en el tablero. El resto está en su Detalle. */
export const tableroDownloadedCount = 8;
/** Lo que se ve en Descargas una que ya terminó. Después sigue en el Detalle de su Anime. */
export const descargasVisiblesDays = 7;
export const descargasVisiblesMs = descargasVisiblesDays * dayMs;

/**
 * Lo que se espera desde que se publica un Episodio hasta bajarlo solo: los Sitios lo publican antes de tener
 * todos sus reproductores.
 */
export const episodioGraceMs = 30 * minuteMs;

/** Cuántas Descargas terminadas caben en una petición. Las demás van en otra. */
export const maxDescargasPerReport = 200;
/** Cuántos Episodios sueltos caben en una petición. Ningún Anime tiene tantos. */
export const maxSueltosPerRequest = 5000;

/* El disco. */

/** Con menos espacio libre en el disco de la Carpeta raíz no empieza ni se reanuda ninguna Descarga. */
export const minFreeBytes = 10 * gib;
/**
 * Lo que puede tardar en aparecer un archivo desde que la app anota que lo va a crear. Si murió en medio, uno
 * vacío de ese momento es el suyo; de otro momento, es del Usuario.
 */
export const maxFileCreationMs = 10 * secondMs;
/** Lo que admite Windows en una ruta, contando el carácter que la termina. */
export const windowsPathLimit = 260;
/** Lo que puede medir la ruta de un archivo, y la de una carpeta, que le guarda sitio a un nombre corto. */
export const maxWindowsPath = { file: windowsPathLimit - 1, folder: windowsPathLimit - 13 };
/** Deja margen para los límites de Windows: 255 por nombre, y el de la ruta. */
export const maxCarpetaLength = 80;

/* La elección del Servidor de video. */

/** Unos Servidores de video de un Sitio, que se prueban a la vez. */
export interface DescargaPaso {
  /**
   * Por su nombre, sin distinguir mayúsculas: cada Sitio los escribe a su manera. `others` son los que no
   * nombra ningún otro paso de ese Sitio, uno a uno y en el orden de la página.
   */
  servidores: readonly string[] | "others";
  /** También los reproductores propios del Sitio, detrás de los que nombra. */
  hasOwn?: boolean;
  /**
   * Dan un enlace pocas veces: solo se prueban si los demás no dieron un video de calidad suficiente, y no se
   * comparan con nadie.
   */
  isLastResort?: boolean;
}

/** En qué orden se prueban los Servidores de un Sitio que no tiene los suyos. */
const pasosComunes: readonly DescargaPaso[] = [
  { servidores: ["MP4Upload"] },
  { servidores: ["Voe"], isLastResort: true },
  { servidores: "others", isLastResort: true },
];
const pasosPropios: Partial<Record<SitioId, readonly DescargaPaso[]>> = {
  jkanime: [
    { servidores: ["Mp4upload"] },
    { servidores: ["VOE", "Streamwish"], hasOwn: true },
    { servidores: "others", isLastResort: true },
  ],
};
/**
 * De qué Servidores se baja un Episodio en ese Sitio, en orden. En qué Sitios se busca, y cuándo, no depende de
 * esto: lo dice la lista de activos.
 */
export const descargaPasosOf = (sitio: SitioId) => pasosPropios[sitio] ?? pasosComunes;

/**
 * Los de AnimeAV1 que no se usan. "HLS", su reproductor propio, rechaza que otro baje el video, y Byse
 * pide demostrar que hay una persona. No se intenta saltar ninguna de las dos cosas.
 */
export const animeav1UnusedServidores: readonly string[] = ["HLS", "Byse"];
/** Los de AnimeFLV: Byse, por lo mismo. */
export const animeflvUnusedServidores: readonly string[] = ["Byse"];

/** Lo que se espera a medir un video. Con una conexión de 0,2 MB/s se tarda hasta 16 s. */
export const measureTimeoutMs = minuteMs;
/**
 * Lo que se espera en el último intento a los que faltan: ahí, uno sin medir pierde contra cualquiera. Es
 * mucho más de lo que tarda el más lento, y uno colgado no detiene la cola para siempre.
 */
export const lastMeasureTimeoutMs = 5 * minuteMs;
/** Lo que se espera antes de volver a medir uno que falló. */
export const remeasureMs = 5 * secondMs;
/** Desde qué medidas un video ya es bueno. Vale una de las dos: el de cine es menos alto. */
export const goodResolution = { width: 1920, height: 1080 };
/**
 * Desde cuáles es suficiente, si nadie lo da mejor: con uno así en un Sitio libre no se visita ninguno con
 * verificación. Uno de menos es lo último, y uno sin medir cuenta como si lo fuera.
 */
export const enoughResolution = { width: 1280, height: 720 };
/**
 * Lo que se espera a los demás cuando uno ya es bueno: solo pueden ganarle por el orden. Con
 * una conexión de 0,2 MB/s, las medidas de un Episodio llegan con hasta 9 s entre la primera y la última.
 */
export const goodMarginMs = 10 * secondMs;
/** Lo que dura, como mucho, el anuncio de un reproductor. */
export const maxAdSeconds = 60;
/**
 * Hasta aquí, un video puede ser un aviso de que el Episodio se eliminó, o uno corto, de unos 3 min. Los demás
 * duran mucho más.
 */
export const maxDoubtfulSeconds = 5 * 60;
/** El reproductor puede enseñar antes un anuncio, que pesa muchísimo menos que el Episodio. */
export const minSizeRatio = 0.1;
/** Las veces que un Servidor puede dar un video con un trozo de menos: la primera pudo ser esta PC. */
export const maxDefective = 2;

/* Los reproductores. */

/**
 * Lo que se espera, como mucho, a que un Servidor de video dé su enlace. Con una conexión de 0,2 MB/s
 * tardan hasta 27 s, y uno que se deja por lento puede ser el de más calidad.
 */
export const enlaceTimeoutMs = minuteMs;
/** Ventanas ocultas abiertas a la vez: cada una es un reproductor con sus anuncios. */
export const maxPlayerWindows = 3;
/** Cada cuánto se mira cómo va un reproductor. */
export const playerCheckMs = 2 * secondMs;
/** Lo que se espera, ya cargado, a uno en el que no se puede pulsar: pocos empiezan solos, y lo hacen pronto. */
export const doubtfulPlayerTimeoutMs = 10 * secondMs;
/** Lo que cuenta, como mucho, la página de un reproductor que ya no tiene el video. */
export const maxRemovedPageLength = 1000;
/** Un marco que no contesta en este tiempo cuenta como ilegible. */
export const frameTimeoutMs = 1.5 * secondMs;
/** Antes, el reproductor puede no estar listo. */
export const playerClickAfterMs = 8 * secondMs;
/** Entre un intento y otro con un reproductor propio del Sitio. */
export const playerTabCheckMs = 2 * secondMs;

/** Lo que se espera a que yt-dlp encuentre el enlace. */
export const ytDlpTimeoutMs = minuteMs;
/** Lo que yt-dlp espera cada respuesta. */
export const ytDlpSocketTimeoutSeconds = 15;
/** Lo que puede ocupar lo que cuenta de una página. */
export const maxYtDlpOutputBytes = 16 * mib;

/* La bajada. */

/** Cuánto puede pasar sin que llegue nada. */
export const descargaStallMs = 30 * secondMs;
/** Lo que hace falta para reconocer un video por su comienzo. */
export const videoSignatureBytes = 64;
/**
 * Al seguir un video se vuelve a pedir este final de lo que ya hay, y tiene que ser igual. Descarta
 * otro video del mismo tamaño, y lo que se perdió si se apagó la computadora.
 */
export const resumeOverlapBytes = mib;
/**
 * Las conexiones que se abren a la vez con el Servidor de un video. Con una lenta e inestable, 4 bajan entre
 * 1,5 y 2,8 veces lo que baja una. Hay Servidores que rechazan más.
 */
export const maxConexiones = 4;
/**
 * Los que admiten otras, por su nombre en minúsculas. MP4Upload limita la velocidad de cada una: con 8 baja
 * cerca del doble que con 4, y con 10, lo mismo que con 8. En los demás, 8 no mejoran nada.
 */
export const conexionesPorServidor: Readonly<Record<string, number>> = { mp4upload: 8 };
/** Lo que tiene que seguir llegando el video para volver a abrir una conexión que se cortó. */
export const recoverConexionMs = 15 * secondMs;
/** Lo mismo con una que el Servidor rechazó: insistir pronto es buscar que nos bloquee. */
export const retryConexionMs = minuteMs;
/**
 * Lo que pide cada conexión de un MP4 de una vez. Más pequeño, serían muchas peticiones; más grande, al
 * final se esperaría por una sola, y habría que escribir muy lejos de lo que ya hay.
 */
export const tramoBytes = 8 * mib;
/** Lo que se escribe de una vez de un MP4. Como llega, en trozos de unos 16 KB, serían cientos de escrituras por segundo. */
export const videoBlockBytes = 256 * kib;
/** Lo que espera como mucho lo que ya llegó a que se junte más: así el avance que se ve no se retrasa. */
export const videoBlockMs = 500;
/** Cada cuánto se guarda qué tramos ya están en el disco. Si la app se corta, se pierde lo de este rato. */
export const tramosSaveMs = 5 * secondMs;
/** Lo que puede ocupar el índice de un video: el de un Episodio pesa cerca de 1 MB. */
export const maxMp4IndexBytes = 64 * mib;
/** Lo que se lee de una vez al revisar las imágenes de un video. Ninguna pesa más. */
export const imagesBlockBytes = 8 * mib;

/** Las veces que se vuelve a pedir un segmento. */
export const maxSegmentRetries = 3;
/** Las veces que un segmento puede llegar dañado antes de creer que el Servidor lo tiene así. */
export const maxSegmentDamaged = 3;
/** Lo que se espera antes de volver a pedir algo. Cada vez, el doble. */
export const segmentRetryMs = secondMs;
/** Lo que se espera, como mucho, entre una vez y otra. */
export const maxSegmentRetryMs = 30 * secondMs;
/**
 * Lo que se insiste con un segmento habiendo internet. Rendirse es empezar de cero, y un Episodio puede
 * tardar media hora; más allá, el Servidor no va a volver y la cola espera por él.
 */
export const segmentPatienceMs = 10 * minuteMs;
/** Lo que se guarda en memoria de una respuesta: un segmento de 10 s no llega a 20 MB. */
export const maxSegmentBytes = 64 * mib;
export const maxHlsListBytes = 8 * mib;
/**
 * Los segmentos que se bajan antes de que ffmpeg los pida, entre todas las listas de un video. Son más que
 * las conexiones: así las otras siguen mientras se espera por uno lento.
 */
export const maxAheadSegments = 8;
/** Uno que pese más no se adelanta: se baja cuando toca. Lo adelantado no pasa de 128 MB en memoria. */
export const maxAheadSegmentBytes = 16 * mib;
/** Lo que puede ocupar la imagen que va delante de un segmento disfrazado. */
export const maxDisguiseBytes = 64 * kib;

/** Lo que puede durar de menos una pista respecto a lo que anuncia su lista, que redondea. */
export const durationTolerance = { ratio: 0.01, seconds: 2 };
/** El hueco más largo que puede tener una pista. Un segmento dura más. */
export const maxGapSeconds = 3;

/** Lo que se guarda de los errores de ffmpeg. */
export const maxFfmpegErrorLength = 2000;

/** Los motivos que son cosa de un Sitio. Su valor queda guardado. */
export const sitioReasons = {
  unresponsive: "sitio-unresponsive",
  changed: "sitio-changed",
  /** Siguió pidiendo la Verificación anti-bots en sus reproductores, y los demás no sirvieron. */
  verification: "sitio-verification",
} as const;
