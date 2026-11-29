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

export const DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'] as const;
export type Digit = (typeof DIGITS)[number];

/** The punctuation in everyday use (ITU-R M.1677-1). */
export const PUNCTUATION = ['.', ',', '?', "'", '/', '(', ')', ':', '=', '+', '-', '"', '@'] as const;
export type Punct = (typeof PUNCTUATION)[number];

/** Anything that can be keyed: a letter, a digit or a punctuation mark. */
export type Char = Letter | Digit | Punct;

export const CHARS: readonly Char[] = [...LETTERS, ...DIGITS, ...PUNCTUATION];

/** Every character's code. Letters are on the card's tree; the rest go past its edge. */
export const CODES: Readonly<Record<Char, string>> = {
  ...MORSE,
  '1': '.----',
  '2': '..---',
  '3': '...--',
  '4': '....-',
  '5': '.....',
  '6': '-....',
  '7': '--...',
  '8': '---..',
  '9': '----.',
  '0': '-----',
  '.': '.-.-.-',
  ',': '--..--',
  '?': '..--..',
  "'": '.----.',
  '/': '-..-.',
  '(': '-.--.',
  ')': '-.--.-',
  ':': '---...',
  '=': '-...-',
  '+': '.-.-.',
  '-': '-....-',
  '"': '.-..-.',
  '@': '.--.-.',
};

/** The antenna: where every letter starts. */
export const ROOT = '';

const LETTER_BY_CODE: ReadonlyMap<string, Letter> = new Map(LETTERS.map((l) => [MORSE[l], l]));

export function isLetter(ch: string): ch is Letter {
  return ch.length === 1 && ch >= 'A' && ch <= 'Z';
}

const CHAR_BY_CODE: ReadonlyMap<string, Char> = new Map(CHARS.map((c) => [CODES[c], c]));
const CHAR_SET: ReadonlySet<string> = new Set(CHARS);

/** Every code that some character starts with: the keying tree, which goes past the card. */
const PREFIXES: ReadonlySet<string> = new Set(
  CHARS.flatMap((c) => Array.from(CODES[c], (_, i) => CODES[c].slice(0, i + 1))),
);

export function isChar(ch: string): ch is Char {
  return CHAR_SET.has(ch);
}

/** The character a complete code stands for, or null (no such code, or only part of one). */
export function charAt(code: string): Char | null {
  return CHAR_BY_CODE.get(code) ?? null;
}

/**
 * The next step when keying: like childOf, but it may go past the card's
 * edge, as long as it still leads to a digit or punctuation mark.
 */
export function nextCode(code: string, signal: Signal): string | null {
  const next = code + signal;
  return PREFIXES.has(next) ? next : null;
}

/** Is this code on the card's tree (a letter, or the antenna)? */
export function onCard(code: string): boolean {
  return code === ROOT || LETTER_BY_CODE.has(code);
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

/** A character's colour family: letters take their branch, digits and punctuation have none. */
export function charBranch(ch: string): Branch | null {
  return isLetter(ch) ? branchOf(MORSE[ch]) : null;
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

/**
 * Uppercase text keeping every character Morse has (letters, digits,
 * punctuation) and single spaces. Anything else becomes a gap.
 */
export function cleanText(input: string): string {
  return Array.from(input.toUpperCase(), (ch) => (isChar(ch) ? ch : ' '))
    .join('')
    .replace(/ +/g, ' ')
    .trim();
}

/** Uppercase A-Z and single spaces only. Everything else becomes a gap. */
export function sanitizeText(input: string): string {
  return input
    .toUpperCase()
    .replace(/[^A-Z]+/g, ' ')
    .trim();
}

/** "HI MOM" -> ".... .. / -- --- --". Digits and punctuation are kept too. */
export function encodeText(text: string): string {
  return cleanText(text)
    .split(' ')
    .filter(Boolean)
    .map((word) => Array.from(word, (ch) => CODES[ch as Char]).join(' '))
    .join(' / ');
}

/**
 * ".... .. / -- --- --" -> "HI MOM". Characters are separated by a space,
 * words by "/" (or two or more spaces). Unknown codes decode to "?" (which is
 * also ..--..; a lone "?" in the output means one or the other).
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
        .map((code) => charAt(code) ?? '?')
        .join(''),
    )
    .filter(Boolean)
    .join(' ');
}
