import { describe, expect, it } from 'vitest';
import { LETTERS, MORSE, ROOT, letterAt } from '../../core/morse';
import { GRID, NODE, TREE_LAYOUT, cellX, nodeBox } from './layout';

/** The card as printed in the brief: letter(col,row). */
const CARD =
  'O00 M10 T20 E30 I40 S50 H60 Q01 G11 Z12 U41 F42 V51 ' +
  'Y03 K13 N23 C14 A33 R43 L53 X15 D25 B26 W35 P45 J36';

describe('tree layout', () => {
  it('places all 26 letters on the cells printed on the card', () => {
    const placed = LETTERS.map((l) => `${l}${GRID[l][0]}${GRID[l][1]}`).sort();
    expect(placed).toEqual(CARD.split(' ').sort());
    expect(TREE_LAYOUT.nodes).toHaveLength(26);
  });

  it('never puts two letters in the same cell', () => {
    const cells = new Set(TREE_LAYOUT.nodes.map((n) => `${n.col},${n.row}`));
    expect(cells.size).toBe(26);
  });

  it('derives each shape from the last signal of the code', () => {
    for (const node of TREE_LAYOUT.nodes) {
      expect(node.code).toBe(MORSE[node.letter]);
      expect(node.signal).toBe(node.code.at(-1));
    }
    expect(nodeBox(MORSE.E)?.signal).toBe('.');
    expect(nodeBox(MORSE.T)?.signal).toBe('-');
    expect(nodeBox(MORSE.L)?.signal).toBe('.');
    expect(nodeBox(MORSE.J)?.signal).toBe('-');
    expect(nodeBox(ROOT)).toBeNull();
  });

  it('pushes column 3 further right and stands the antenna in the gap', () => {
    const step = cellX(1) - cellX(0);
    expect(cellX(2) - cellX(1)).toBe(step);
    expect(cellX(3) - cellX(2)).toBeGreaterThan(step);
    expect(cellX(4) - cellX(3)).toBe(step);
    expect(TREE_LAYOUT.antenna.x).toBe((cellX(2) + cellX(3)) / 2);
    expect(TREE_LAYOUT.antenna.y).toBe(nodeBox(MORSE.E)!.y);
  });

  it('connects every parent and child with a straight orthogonal line', () => {
    expect(TREE_LAYOUT.edges).toHaveLength(26);
    for (const e of TREE_LAYOUT.edges) {
      const horizontal = e.y1 === e.y2 && e.x1 !== e.x2;
      const vertical = e.x1 === e.x2 && e.y1 !== e.y2;
      expect(horizontal || vertical, `${letterAt(e.parent) ?? 'ROOT'} -> ${letterAt(e.child)}`).toBe(true);
    }
  });

  it('starts both root edges at the antenna', () => {
    const fromRoot = TREE_LAYOUT.edges.filter((e) => e.parent === ROOT);
    expect(fromRoot.map((e) => letterAt(e.child)).sort()).toEqual(['E', 'T']);
    for (const e of fromRoot) {
      expect([e.x1, e.y1]).toEqual([TREE_LAYOUT.antenna.x, TREE_LAYOUT.antenna.y]);
    }
  });

  it('never runs a line through a letter it does not belong to', () => {
    for (const e of TREE_LAYOUT.edges) {
      for (const n of TREE_LAYOUT.nodes) {
        if (n.code === e.parent || n.code === e.child) continue;
        const onLine =
          e.y1 === e.y2
            ? n.y === e.y1 && n.x > Math.min(e.x1, e.x2) && n.x < Math.max(e.x1, e.x2)
            : n.x === e.x1 && n.y > Math.min(e.y1, e.y2) && n.y < Math.max(e.y1, e.y2);
        expect(onLine, `${letterAt(e.child)} line crosses ${n.letter}`).toBe(false);
      }
    }
  });

  it('keeps every node inside the card with room for its outline and shadow', () => {
    const margin = 12;
    for (const n of TREE_LAYOUT.nodes) {
      const halfW = n.signal === '.' ? NODE.ditR : NODE.dahW / 2;
      const halfH = n.signal === '.' ? NODE.ditR : NODE.dahH / 2;
      expect(n.x - halfW).toBeGreaterThanOrEqual(margin);
      expect(n.x + halfW).toBeLessThanOrEqual(TREE_LAYOUT.width - margin);
      expect(n.y - halfH).toBeGreaterThanOrEqual(margin);
      expect(n.y + halfH).toBeLessThanOrEqual(TREE_LAYOUT.height - margin);
    }
  });

  it('leaves a visible stretch of line between neighbouring nodes', () => {
    for (const e of TREE_LAYOUT.edges) {
      if (e.parent === ROOT) continue;
      const a = nodeBox(e.parent)!;
      const b = nodeBox(e.child)!;
      const horizontal = e.y1 === e.y2;
      const half = (n: typeof a) =>
        horizontal ? (n.signal === '.' ? NODE.ditR : NODE.dahW / 2) : n.signal === '.' ? NODE.ditR : NODE.dahH / 2;
      const distance = Math.abs(horizontal ? e.x2 - e.x1 : e.y2 - e.y1);
      expect(distance - half(a) - half(b)).toBeGreaterThanOrEqual(20);
    }
  });

  it('stands a dah bar upright under a vertical branch, as on the card', () => {
    const upright = TREE_LAYOUT.nodes.filter((n) => n.upright).map((n) => n.letter).sort().join('');
    expect(upright).toBe('AJUVW');
    for (const n of TREE_LAYOUT.nodes) {
      if (n.signal === '.') expect(n.width).toBe(n.height);
      else if (n.upright) expect(n.height).toBeGreaterThan(n.width);
      else expect(n.width).toBeGreaterThan(n.height);
    }
  });

  it('leaves room between an upright bar and the node below it', () => {
    const u = nodeBox(MORSE.U)!;
    const f = nodeBox(MORSE.F)!;
    expect(f.y - f.height / 2 - (u.y + u.height / 2)).toBeGreaterThan(20);
  });
});
