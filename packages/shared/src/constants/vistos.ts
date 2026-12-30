/** Las estrellas que puede tener una Calificación. */
export const minCalificacion = 1;
export const maxCalificacion = 5;
/** De cuánto en cuánto van. */
export const calificacionStep = 0.5;

/** Los Vistos se filtran por tramos de su Calificación: los dos extremos entran. En el orden en que se ofrecen. */
export const tramosDeCalificacion = {
  five: { min: 5, max: 5 },
  four: { min: 4, max: 4.5 },
  three: { min: 3, max: 3.5 },
  less: { min: 1, max: 2.5 },
} as const;
export type TramoDeCalificacion = keyof typeof tramosDeCalificacion;

/** Cómo se ordena "Vistos". Queda guardado en el disco de cada PC: no se cambian. */
export const ordenesDeVistos = ["marked", "rated", "az"] as const;
export type OrdenDeVistos = (typeof ordenesDeVistos)[number];

/** Los Vistos que se piden cada vez, al llegar al final de los que hay. */
export const vistosPorTanda = 20;
/** Los que caben en una petición: para poner al día los que ya se ven. */
export const maxVistosPorPeticion = 100;
/** Las veces que se empieza otra vez a leerlos porque algo cambió mientras se leía. */
export const maxVistosRestarts = 3;
