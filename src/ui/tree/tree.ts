/**
 * The tree, drawn as SVG from the layout data. Nothing here knows about
 * keying or playback: callers say which nodes are lit and which one is being
 * held down, and the renderer works out what changed.
 *
 * A node's look is three stacked shapes: a tinted face (idle), a coloured fill
 * that pops (dit) or stretches (dah) when lit, and an ink outline on top.
 */

import { S } from '../../strings';
import { svg } from '../dom';
import { motionOK } from '../motion';
import { NODE, TREE_LAYOUT, nodeBox, type EdgeLine, type NodeBox } from './layout';
import { throwSparks } from './sparks';

export interface TreeView {
  el: SVGSVGElement;
  /** Light exactly these nodes. `held` is also lit, and shown pressed in. */
  setLit(lit: readonly string[], held?: string | null): void;
  clear(): void;
  /** Celebrate a signal locking in: the node pops and throws a few sparks. */
  burst(code: string): void;
  /**
   * How long a dah's bar takes to fill, so it fills for exactly as long as its
   * tone sounds during playback. Null goes back to the quick default.
   */
  setFillTime(code: string, ms: number | null): void;
  /** The antenna is transmitting (a tone is sounding). */
  setLive(on: boolean): void;
  setLabels(show: boolean): void;
  /**
   * Heatmap mode. Each node fills up like a gauge to its level (0-1); nodes
   * missing from the map are shown as "no data yet". Pass null to leave it.
   */
  setHeat(levels: ReadonlyMap<string, number> | null): void;
  /** Ring one node (a letter picked in a list), or none. */
  setMarked(code: string | null): void;
  /**
   * Grey out nodes not yet learned (Learn mode). Nodes that leave the set pop
   * open. Pass null for a fully open tree.
   */
  setLocked(codes: ReadonlySet<string> | null): void;
  /** Where a node is on screen, or null if there is no such node. */
  rectOf(code: string): DOMRect | null;
}

const SHADOW = { dx: 5, dy: 6 } as const;
const HALO = 10;

let instances = 0;

const round = (v: number) => Math.round(v * 10) / 10;

/** The node's outline shape, centred on the origin: circle for a dit, bar for a dah. */
function shape(node: NodeBox, cls: string, grow = 0): SVGElement {
  if (node.signal === '.') return svg('circle', { class: cls, r: NODE.ditR + grow });
  const w = node.width + grow * 2;
  const hgt = node.height + grow * 2;
  return svg('rect', { class: cls, x: -w / 2, y: -hgt / 2, width: w, height: hgt, rx: NODE.dahRx + grow });
}

/** Which side the branch arrives from. A dah's fill stretches away from it. */
function arrivesFrom(edge: EdgeLine): 'left' | 'right' | 'top' {
  if (edge.x1 < edge.x2) return 'left';
  if (edge.x1 > edge.x2) return 'right';
  return 'top';
}

function antenna(): SVGGElement {
  const { x, y } = TREE_LAYOUT.antenna;
  const top = y - 70;
  const wave = (r: number, side: -1 | 1, ring: 'inner' | 'outer') => {
    const d = round(r * Math.SQRT1_2);
    const px = x + side * d;
    return svg('path', {
      class: 'antenna__wave',
      'data-ring': ring,
      d: `M ${px} ${top - d} A ${r} ${r} 0 0 ${side === 1 ? 1 : 0} ${px} ${top + d}`,
    });
  };
  return svg(
    'g',
    { class: 'antenna' },
    wave(20, -1, 'inner'),
    wave(20, 1, 'inner'),
    wave(34, -1, 'outer'),
    wave(34, 1, 'outer'),
    svg('line', { class: 'antenna__mast', x1: x, y1: y, x2: x, y2: top + 9 }),
    svg('circle', { class: 'antenna__ball', cx: x, cy: top, r: 9 }),
    svg('circle', { class: 'antenna__hub', cx: x, cy: y, r: 10 }),
  );
}

export function createTree(options: { labels?: boolean } = {}): TreeView {
  const id = `tree${++instances}`;
  const nodeEls = new Map<string, SVGGElement>();
  const topEls = new Map<string, SVGGElement>();
  /** Each node's heat gauge and the height of a full gauge. */
  const heatEls = new Map<string, { rect: SVGRectElement; full: number }>();
  const edgeEls = new Map<string, SVGGElement>();
  const edgeByChild = new Map(TREE_LAYOUT.edges.map((e) => [e.child, e]));

  const defs = svg('defs');
  const edgeLayer = svg('g', { class: 'tree__edges' });
  const nodeLayer = svg('g', { class: 'tree__nodes' });
  const fxLayer = svg('g', { class: 'tree__fx' });

  for (const edge of TREE_LAYOUT.edges) {
    // Drawn parent -> child, so the lit line grows in the direction you key.
    const d = `M ${edge.x1} ${edge.y1} L ${edge.x2} ${edge.y2}`;
    const g = svg(
      'g',
      { class: 'edge', 'data-branch': edge.branch },
      svg('path', { class: 'edge__base', d }),
      svg('path', { class: 'edge__ink', d, pathLength: 1 }),
      svg('path', { class: 'edge__color', d, pathLength: 1 }),
    );
    edgeEls.set(edge.child, g);
    edgeLayer.append(g);
  }

  TREE_LAYOUT.nodes.forEach((node, i) => {
    const dah = node.signal === '-';
    const clipId = `${id}-clip${i}`;
    defs.append(svg('clipPath', { id: clipId }, shape(node, '')));
    // The heat gauge: a rectangle that rises from the bottom of the node.
    const w = node.width;
    const hgt = node.height;
    const heat = svg('rect', { class: 'node__heat', x: -w / 2, y: hgt / 2, width: w, height: 0 });
    heatEls.set(node.code, { rect: heat, full: hgt });
    let fill: SVGElement;
    if (dah) {
      // A plain rectangle that grows inside a bar-shaped window.
      fill = svg(
        'g',
        { 'clip-path': `url(#${clipId})` },
        svg('rect', {
          class: 'node__fill',
          x: -w / 2,
          y: -hgt / 2,
          width: w,
          height: hgt,
        }),
      );
    } else {
      fill = shape(node, 'node__fill');
    }

    const top = svg(
      'g',
      { class: 'node__top' },
      shape(node, 'node__face'),
      svg('g', { 'clip-path': `url(#${clipId})` }, heat),
      fill,
      shape(node, 'node__outline'),
      svg('text', { class: 'node__label', dy: '0.36em' }, node.letter),
    );
    const edge = edgeByChild.get(node.code);
    const g = svg(
      'g',
      {
        class: `node ${dah ? 'node--dah' : 'node--dit'}`,
        'data-branch': node.branch,
        'data-from': edge ? arrivesFrom(edge) : 'top',
        transform: `translate(${node.x} ${node.y})`,
      },
      shape(node, 'node__halo', HALO),
      svg('g', { transform: `translate(${SHADOW.dx} ${SHADOW.dy})` }, shape(node, 'node__shadow')),
      top,
    );
    nodeEls.set(node.code, g);
    topEls.set(node.code, top);
    nodeLayer.append(g);
  });

  const el = svg(
    'svg',
    {
      class: 'tree',
      viewBox: `0 0 ${TREE_LAYOUT.width} ${TREE_LAYOUT.height}`,
      role: 'img',
      'aria-label': S.tree.label,
    },
    defs,
    edgeLayer,
    antenna(),
    nodeLayer,
    fxLayer,
  );

  let litNow = new Set<string>();
  let heldNow: string | null = null;

  const toggle = (code: string, on: boolean) => {
    nodeEls.get(code)?.classList.toggle('is-lit', on);
    edgeEls.get(code)?.classList.toggle('is-lit', on);
  };

  function setLit(lit: readonly string[], held: string | null = null): void {
    const want = new Set(lit);
    if (held !== null) want.add(held);
    for (const code of litNow) if (!want.has(code)) toggle(code, false);
    for (const code of want) if (!litNow.has(code)) toggle(code, true);
    if (held !== heldNow) {
      if (heldNow !== null) nodeEls.get(heldNow)?.classList.remove('is-held');
      if (held !== null) nodeEls.get(held)?.classList.add('is-held');
    }
    litNow = want;
    heldNow = held;
  }

  function burst(code: string): void {
    const node = nodeBox(code);
    const top = topEls.get(code);
    if (!node || !top || !motionOK() || typeof top.animate !== 'function') return;
    top.animate(
      [{ transform: 'scale(1)' }, { transform: 'scale(1.16)', offset: 0.4 }, { transform: 'scale(1)' }],
      { duration: 240, easing: 'ease-out' },
    );
    throwSparks(fxLayer, node);
  }

  const setLabels = (show: boolean) => el.classList.toggle('tree--nolabels', !show);

  function setHeat(levels: ReadonlyMap<string, number> | null): void {
    el.classList.toggle('tree--heat', levels !== null);
    for (const node of TREE_LAYOUT.nodes) {
      const g = nodeEls.get(node.code)!;
      const { rect, full } = heatEls.get(node.code)!;
      const level = levels?.get(node.code);
      g.classList.toggle('is-nodata', levels !== null && level === undefined);
      const h = level === undefined ? 0 : Math.max(0, Math.min(1, level)) * full;
      rect.setAttribute('y', String(round(full / 2 - h)));
      rect.setAttribute('height', String(round(h)));
      if (level === undefined) g.removeAttribute('data-heat');
      else g.setAttribute('data-heat', String(Math.min(4, Math.floor(level * 5))));
    }
  }

  let lockedNow: ReadonlySet<string> = new Set();
  function setLocked(codes: ReadonlySet<string> | null): void {
    const next = codes ?? new Set<string>();
    for (const node of TREE_LAYOUT.nodes) {
      const was = lockedNow.has(node.code);
      const is = next.has(node.code);
      nodeEls.get(node.code)?.classList.toggle('is-locked', is);
      edgeEls.get(node.code)?.classList.toggle('is-locked', is);
      if (was && !is && motionOK()) {
        topEls.get(node.code)?.animate(
          [{ transform: 'scale(0.6)' }, { transform: 'scale(1.25)', offset: 0.5 }, { transform: 'scale(1)' }],
          { duration: 420, easing: 'ease-out' },
        );
        throwSparks(fxLayer, nodeBox(node.code)!);
      }
    }
    lockedNow = next;
  }

  let marked: string | null = null;
  function setMarked(code: string | null): void {
    if (marked !== null) nodeEls.get(marked)?.classList.remove('is-marked');
    if (code !== null) nodeEls.get(code)?.classList.add('is-marked');
    marked = code;
  }
  setLabels(options.labels ?? true);

  return {
    el,
    setLit,
    clear: () => setLit([]),
    burst,
    setLive: (on) => el.classList.toggle('is-live', on),
    setLabels,
    setFillTime(code, ms) {
      const g = nodeEls.get(code);
      if (!g) return;
      if (ms === null) g.style.removeProperty('--fill-ms');
      else g.style.setProperty('--fill-ms', `${Math.round(ms)}ms`);
    },
    setHeat,
    setMarked,
    setLocked,
    rectOf: (code) => topEls.get(code)?.getBoundingClientRect() ?? null,
  };
}
