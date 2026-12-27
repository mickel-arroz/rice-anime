import { Component, createRef, type ReactNode } from "react";

interface SteadyListProps {
  className?: string | undefined;
  /** En su orden. */
  items: { key: string; content: ReactNode }[];
}

/** Dónde se veía cada uno. */
type Places = [item: Element, top: number][];

const topOf = (element: Element) => element.getBoundingClientRect().top;
const orderOf = ({ items }: SteadyListProps) => items.map(({ key }) => key).join("\n");

/**
 * Una lista que puede cambiar de orden sola. Si ya se desplazó la página, lo que se estaba mirando se queda
 * donde estaba, aunque suba uno. El foco lo conserva React. Es una clase porque hay que medir justo antes de
 * que cambie la página, y no hay un hook para eso.
 */
export class SteadyList extends Component<SteadyListProps> {
  private readonly list = createRef<HTMLUListElement>();

  override getSnapshotBeforeUpdate(before: SteadyListProps): Places | null {
    const list = this.list.current;
    // Si se ve el principio, lo que sube tiene que verse llegar.
    if (!list || orderOf(before) === orderOf(this.props) || topOf(list) >= 0) return null;
    // El navegador también sujeta la página, pero a uno solo, que puede ser el que sube: se iría con él.
    list.style.overflowAnchor = "none";
    return [...list.children]
      .map((item): Places[number] => [item, topOf(item)])
      .filter(([item, top]) => top < innerHeight && top + item.clientHeight > 0);
  }

  override componentDidUpdate(_props: SteadyListProps, _state: unknown, places: Places | null) {
    const list = this.list.current;
    if (!places || !list) return;
    const shifts = places
      .filter(([item]) => item.isConnected)
      .map(([item, top]) => topOf(item) - top)
      // Casi todos se mueven lo mismo; el que sube, o baja, mucho más.
      .sort((a, b) => Math.abs(a) - Math.abs(b));
    document.scrollingElement?.scrollBy({ top: shifts[0] ?? 0, behavior: "instant" });
    // Cuando ya se pintó.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => list.style.removeProperty("overflow-anchor")),
    );
  }

  override render() {
    const { className, items } = this.props;
    return (
      <ul ref={this.list} className={className}>
        {items.map(({ key, content }) => (
          <li key={key}>{content}</li>
        ))}
      </ul>
    );
  }
}
