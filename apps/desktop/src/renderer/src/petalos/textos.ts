export interface Area {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Lo que avanza en un paso. */
const stepAhead = 7;
/** Lo que tarda en recuperar todo su color. */
const fadeLength = 36;

const isOpaque = (element: Element) => {
  const { backgroundColor } = getComputedStyle(element);
  return backgroundColor.startsWith("rgb(");
};

/**
 * Dónde están los textos e iconos que van directamente sobre el fondo, en coordenadas de la página. Los de una
 * card o un panel no cuentan: su relleno ya tapa los pétalos.
 */
export function findTextos(root: Element | null): Area[] {
  if (!root) return [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (node instanceof SVGSVGElement) return NodeFilter.FILTER_ACCEPT;
      if (node instanceof SVGElement) return NodeFilter.FILTER_REJECT;
      if (node instanceof Element) {
        return isOpaque(node) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP;
      }
      return node.nodeValue?.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
    },
  });
  const areas: Area[] = [];
  const range = document.createRange();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    range.selectNode(node);
    for (const { left, top, right, bottom } of range.getClientRects()) {
      areas.push({
        left: left + scrollX,
        top: top + scrollY,
        right: right + scrollX,
        bottom: bottom + scrollY,
      });
    }
  }
  return areas;
}

/**
 * De 0, detrás de un texto, a 1, lejos de todos. Es continuo: el pétalo se atenúa y vuelve poco a poco. `reach`
 * es lo que mide desde su centro: antes de tocar el texto, ya va atenuado entero.
 */
export function clearance(areas: readonly Area[], x: number, y: number, reach: number) {
  let nearest = Number.POSITIVE_INFINITY;
  for (const { left, top, right, bottom } of areas) {
    const distance = Math.hypot(Math.max(left - x, 0, x - right), Math.max(top - y, 0, y - bottom));
    nearest = Math.min(nearest, distance);
  }
  const progress = Math.min(Math.max((nearest - reach - stepAhead) / fadeLength, 0), 1);
  return progress * progress * (3 - 2 * progress);
}
