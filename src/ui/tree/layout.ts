/**
 * Where everything sits on the card. The grid is copied from the reference
 * card; pixel positions and edges are derived from it and from the codes in
 * core/morse. This file is pure geometry and touches no DOM.
 */

import {
  LETTERS,
  MORSE,
  ROOT,
  TREE_EDGES,
  branchOf,
  letterAt,
  type Branch,
  type Letter,
  type Signal,
} from '../../core/morse';

/** Grid cell (column, row) of every letter, as printed on the card. */
export const GRID: Readonly<Record<Letter, readonly [col: number, row: number]>> = {
  // Row 0, either side of the antenna
  O: [0, 0], M: [1, 0], T: [2, 0], E: [3, 0], I: [4, 0], S: [5, 0], H: [6, 0],
  // M branch
  Q: [0, 1], G: [1, 1], Z: [1, 2],
  // Under I and S
  U: [4, 1], F: [4, 2], V: [5, 1],
  // N branch
  Y: [0, 3], K: [1, 3], N: [2, 3], C: [1, 4],
  // A branch
  A: [3, 3], R: [4, 3], L: [5, 3],
  // D branch
  X: [1, 5], D: [2, 5], B: [2, 6],
  // W branch
  W: [3, 5], P: [4, 5], J: [3, 6],
};

const COL_STEP = 100;
const ROW_STEP = 108;
/** Extra room between columns 2 and 3, where the antenna stands. */
const ANTENNA_GAP = 60;
const PAD_X = 60;
/** Headroom for the antenna mast above row 0. */
const PAD_TOP = 112;
const PAD_BOTTOM = 62;

/** Node shapes, in the same units as the layout. */
export const NODE = { ditR: 31, dahW: 76, dahH: 54, dahRx: 19 } as const;

export function cellX(col: number): number {
  return PAD_X + col * COL_STEP + (col >= 3 ? ANTENNA_GAP : 0);
}

export function cellY(row: number): number {
  return PAD_TOP + row * ROW_STEP;
}

export interface NodeBox {
  code: string;
  letter: Letter;
  /** The last signal of the code. It decides the shape: dit = circle, dah = bar. */
  signal: Signal;
  branch: Branch;
  col: number;
  row: number;
  x: number;
  y: number;
  /**
   * A dah bar lies along the branch it hangs from, as on the card: upright
   * under a vertical branch (U, V, A, W, J), flat beside a horizontal one.
   */
  upright: boolean;
  /** Size of the node's shape. */
  width: number;
  height: number;
}

export interface EdgeLine {
  parent: string;
  child: string;
  signal: Signal;
  branch: Branch;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

function branchFor(code: string): Branch {
  const branch = branchOf(code);
  if (branch === null) throw new Error('The root has no branch');
  return branch;
}

const nodes: NodeBox[] = LETTERS.map((letter) => {
  const code = MORSE[letter];
  const [col, row] = GRID[letter];
  const signal: Signal = code.endsWith('.') ? '.' : '-';
  const parent = letterAt(code.slice(0, -1));
  // Same column as the parent means the branch comes straight down.
  const upright = signal === '-' && parent !== null && GRID[parent][0] === col;
  const dit = NODE.ditR * 2;
  return {
    code,
    letter,
    signal,
    branch: branchFor(code),
    col,
    row,
    x: cellX(col),
    y: cellY(row),
    upright,
    width: signal === '.' ? dit : upright ? NODE.dahH : NODE.dahW,
    height: signal === '.' ? dit : upright ? NODE.dahW : NODE.dahH,
  };
});

const BY_CODE: ReadonlyMap<string, NodeBox> = new Map(nodes.map((n) => [n.code, n]));

const antenna = { x: (cellX(2) + cellX(3)) / 2, y: cellY(0) } as const;

function point(code: string): { x: number; y: number } {
  if (code === ROOT) return antenna;
  const node = BY_CODE.get(code);
  if (!node) throw new Error(`No tree position for "${code}"`);
  return node;
}

const edges: EdgeLine[] = TREE_EDGES.map((edge) => {
  const from = point(edge.parent);
  const to = point(edge.child);
  return {
    parent: edge.parent,
    child: edge.child,
    signal: edge.signal,
    branch: branchFor(edge.child),
    x1: from.x,
    y1: from.y,
    x2: to.x,
    y2: to.y,
  };
});

export const TREE_LAYOUT = {
  width: cellX(6) + PAD_X,
  height: cellY(6) + PAD_BOTTOM,
  antenna,
  nodes: nodes as readonly NodeBox[],
  edges: edges as readonly EdgeLine[],
} as const;

export function nodeBox(code: string): NodeBox | null {
  return BY_CODE.get(code) ?? null;
}
