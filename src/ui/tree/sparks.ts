/**
 * The particle burst thrown when a node locks in. The shape of the burst
 * repeats the signal, so it reads without colour: a dit scatters dots in a
 * ring, a dah shoots dashes out sideways.
 */

import { svg } from '../dom';
import type { NodeBox } from './layout';

const round = (v: number) => Math.round(v * 10) / 10;

export function throwSparks(layer: SVGGElement, node: NodeBox): void {
  const dah = node.signal === '-';
  const count = dah ? 6 : 8;

  for (let i = 0; i < count; i++) {
    let dx: number;
    let dy: number;
    let spark: SVGElement;

    if (dah) {
      // Three dashes to each side, in three lanes.
      const side = i % 2 === 0 ? 1 : -1;
      const lane = Math.floor(i / 2) - 1;
      const along = side * (72 + Math.random() * 26);
      const across = lane * 22 + (Math.random() - 0.5) * 10;
      // Dashes fly along the bar: sideways for a flat one, up and down for an upright one.
      dx = node.upright ? across : along;
      dy = node.upright ? along : across;
      spark = node.upright
        ? svg('rect', { class: 'spark', x: node.x - 4, y: node.y - 9, width: 8, height: 18, rx: 4 })
        : svg('rect', { class: 'spark', x: node.x - 9, y: node.y - 4, width: 18, height: 8, rx: 4 });
    } else {
      const angle = (i / count) * Math.PI * 2 + Math.random() * 0.5;
      const distance = 54 + Math.random() * 22;
      dx = Math.cos(angle) * distance;
      dy = Math.sin(angle) * distance;
      spark = svg('circle', { class: 'spark', cx: node.x, cy: node.y, r: 5.5 });
    }

    spark.setAttribute('data-branch', node.branch);
    layer.append(spark);
    const flight = spark.animate(
      [
        { transform: 'translate(0px, 0px) scale(1)', opacity: 1 },
        { transform: `translate(${round(dx)}px, ${round(dy)}px) scale(0.3)`, opacity: 0 },
      ],
      { duration: 400 + Math.random() * 160, easing: 'cubic-bezier(0.15, 0.75, 0.3, 1)' },
    );
    const remove = () => spark.remove();
    flight.onfinish = remove;
    flight.oncancel = remove;
  }
}
