/** The few pictograms the interface needs, drawn inline so they take the ink colour. */

import { svg } from '../dom';

export type IconName = 'play' | 'stop' | 'clear';

export function icon(name: IconName): SVGSVGElement {
  const el = svg('svg', {
    class: 'icon',
    viewBox: '0 0 24 24',
    width: 22,
    height: 22,
    'aria-hidden': 'true',
    focusable: 'false',
  });
  switch (name) {
    case 'play':
      el.append(
        svg('path', {
          fill: 'currentColor',
          d: 'M7 5.6v12.8a1 1 0 0 0 1.5.87l11-6.4a1 1 0 0 0 0-1.74l-11-6.4A1 1 0 0 0 7 5.6z',
        }),
      );
      break;
    case 'stop':
      el.append(svg('rect', { fill: 'currentColor', x: 6, y: 6, width: 12, height: 12, rx: 2.5 }));
      break;
    case 'clear':
      el.append(
        svg('path', {
          fill: 'none',
          stroke: 'currentColor',
          'stroke-width': 3.2,
          'stroke-linecap': 'round',
          d: 'M7 7l10 10M17 7L7 17',
        }),
      );
      break;
  }
  return el;
}
