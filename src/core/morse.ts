/**
 * The Morse alphabet and the binary tree it forms.
 *
 * A tree node is identified by its code: the root (the antenna) is the empty
 * string, and every step down a branch appends one signal. Nothing here is
 * hardcoded per node beyond the alphabet itself; shapes, parents, children and
 * branches are all derived from the codes.
 */

export type Signal = '.' | '-';

export const LETTERS = [
  'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M',
  'N', 'O', 'P', 'Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z',
] as const;

export type Letter = (typeof LETTERS)[number];

/** International Morse code (ITU-R M.1677-1), letters only. */
export const MORSE: Readonly<Record<Letter, string>> = {
  A: '.-',
  B: '-...',
  C: '-.-.',
  D: '-..',
  E: '.',
  F: '..-.',
  G: '--.',
  H: '....',
  I: '..',
  J: '.---',
  K: '-.-',
  L: '.-..',
  M: '--',
  N: '-.',
  O: '---',
  P: '.--.',
  Q: '--.-',
  R: '.-.',
  S: '...',
  T: '-',
  U: '..-',
  V: '...-',
  W: '.--',
  X: '-..-',
  Y: '-.--',
  Z: '--..',
};

/** The antenna: where every letter starts. */
export const ROOT = '';

const LETTER_BY_CODE: ReadonlyMap<string, Letter> = new Map(LETTERS.map((l) => [MORSE[l], l]));

export function isLetter(ch: string): ch is Letter {
  return ch.length === 1 && ch >= 'A' && ch <= 'Z';
}

export function letterAt(code: string): Letter | null {
  return LETTER_BY_CODE.get(code) ?? null;
}

export function hasNode(code: string): boolean {
  return code === ROOT || LETTER_BY_CODE.has(code);
}

/** The node reached by adding one signal, or null if the tree has no such branch. */
export function childOf(code: string, signal: Signal): string | null {
  const next = code + signal;
  return LETTER_BY_CODE.has(next) ? next : null;
}

export function parentOf(code: string): string | null {
  return code === ROOT ? null : code.slice(0, -1);
}

/** The signal that leads into this node. It decides the node's shape. */
export function lastSignal(code: string): Signal | null {
  if (code === ROOT) return null;
  return code.endsWith('.') ? '.' : '-';
}

/** Every node from the first signal down to `code`, in keying order. */
export function pathTo(code: string): string[] {
  const path: string[] = [];
  for (let i = 1; i <= code.length; i++) path.push(code.slice(0, i));
  return path;
}

/**
 * Colour families. E and T are the two root keys; below them the tree splits
 * into four branches named after their top letter.
 */
export type Branch = 'e' | 't' | 'i' | 'a' | 'n' | 'm';

export function branchOf(code: string): Branch | null {
  if (code === ROOT) return null;
  if (code === '.') return 'e';
  if (code === '-') return 't';
  switch (code.slice(0, 2)) {
    case '..':
      return 'i';
    case '.-':
      return 'a';
    case '-.':
      return 'n';
    default:
      return 'm';
  }
}

export interface TreeEdge {
  parent: string;
  child: string;
  signal: Signal;
}

/** All 26 parent -> child links, shallowest first. */
export const TREE_EDGES: readonly TreeEdge[] = LETTERS.map((l) => MORSE[l])
  .sort((a, b) => a.length - b.length || (a < b ? -1 : 1))
  .map((code) => ({
    parent: code.slice(0, -1),
    child: code,
    signal: code.endsWith('.') ? '.' : '-',
  }));

/** Uppercase A-Z and single spaces only. Everything else becomes a gap. */
export function sanitizeText(input: string): string {
  return input
    .toUpperCase()
    .replace(/[^A-Z]+/g, ' ')
    .trim();
}

/** "HI MOM" -> ".... .. / -- --- --" */
export function encodeText(text: string): string {
  return sanitizeText(text)
    .split(' ')
    .filter(Boolean)
    .map((word) =>
      Array.from(word, (ch) => MORSE[ch as Letter]).join(' '),
    )
    .join(' / ');
}

/**
 * ".... .. / -- --- --" -> "HI MOM". Letters are separated by a space, words
 * by "/" (or two or more spaces). Codes that are not letters decode to "?".
 */
export function decodeMorse(morse: string): string {
  const normalised = morse
    .replace(/[·•*]/g, '.')
    .replace(/[_−–—]/g, '-')
    .replace(/[|]/g, '/')
    .replace(/\s{2,}/g, ' / ');

  return normalised
    .split('/')
    .map((word) =>
      word
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .map((code) => letterAt(code) ?? '?')
        .join(''),
    )
    .filter(Boolean)
    .join(' ');
}
