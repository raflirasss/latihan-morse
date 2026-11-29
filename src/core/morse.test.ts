import { describe, expect, it } from 'vitest';
import {
  CHARS,
  CODES,
  DIGITS,
  PUNCTUATION,
  charAt,
  cleanText,
  nextCode,
  onCard,
  LETTERS,
  MORSE,
  ROOT,
  TREE_EDGES,
  branchOf,
  childOf,
  decodeMorse,
  encodeText,
  hasNode,
  lastSignal,
  letterAt,
  parentOf,
  pathTo,
  sanitizeText,
} from './morse';

/** International Morse code, ITU-R M.1677-1, section 1.1.1 (letters). */
const ITU: Record<string, string> = {
  A: '.-', B: '-...', C: '-.-.', D: '-..', E: '.', F: '..-.', G: '--.',
  H: '....', I: '..', J: '.---', K: '-.-', L: '.-..', M: '--', N: '-.',
  O: '---', P: '.--.', Q: '--.-', R: '.-.', S: '...', T: '-', U: '..-',
  V: '...-', W: '.--', X: '-..-', Y: '-.--', Z: '--..',
};

/** The edges printed on the reference card, as listed in the brief. */
const CARD_EDGES =
  'ROOT>E ROOT>T E>I I>S S>H I>U U>F S>V E>A A>R R>L A>W W>P W>J ' +
  'T>M M>O M>G G>Q G>Z T>N N>K K>Y K>C N>D D>X D>B';

describe('alphabet', () => {
  it('has all 26 letters matching the ITU standard', () => {
    expect(LETTERS).toHaveLength(26);
    expect({ ...MORSE }).toEqual(ITU);
  });

  it('uses only dots and dashes, at most four per letter', () => {
    for (const letter of LETTERS) expect(MORSE[letter]).toMatch(/^[.-]{1,4}$/);
  });

  it('gives every letter a unique code', () => {
    expect(new Set(Object.values(MORSE)).size).toBe(26);
  });
});

describe('tree', () => {
  it('is closed under prefixes, so every letter is reachable from the root', () => {
    for (const letter of LETTERS) {
      const parent = parentOf(MORSE[letter]);
      expect(parent).not.toBeNull();
      expect(hasNode(parent!)).toBe(true);
    }
  });

  it('derives exactly the edges printed on the card', () => {
    const name = (code: string) => (code === ROOT ? 'ROOT' : letterAt(code));
    const derived = TREE_EDGES.map((e) => `${name(e.parent)}>${name(e.child)}`).sort();
    expect(derived).toEqual(CARD_EDGES.split(' ').sort());
  });

  it('labels each edge with the signal that leads into the child', () => {
    for (const edge of TREE_EDGES) {
      expect(edge.parent + edge.signal).toBe(edge.child);
      expect(lastSignal(edge.child)).toBe(edge.signal);
    }
  });

  it('walks children by signal and stops where the card stops', () => {
    expect(childOf(ROOT, '.')).toBe('.');
    expect(childOf(ROOT, '-')).toBe('-');
    expect(letterAt(childOf('.-', '.')!)).toBe('R');
    // U and R only continue with a dit; O and the four-signal letters are leaves.
    expect(childOf('..-', '-')).toBeNull();
    expect(childOf('.-.', '-')).toBeNull();
    expect(childOf('---', '.')).toBeNull();
    expect(childOf('---', '-')).toBeNull();
    expect(childOf('....', '.')).toBeNull();
  });

  it('has no node that continues with a dah but not a dit', () => {
    for (const letter of LETTERS) {
      const code = MORSE[letter];
      if (childOf(code, '-') !== null) expect(childOf(code, '.')).not.toBeNull();
    }
  });

  it('lists the path to a letter in keying order', () => {
    expect(pathTo(MORSE.L).map(letterAt)).toEqual(['E', 'A', 'R', 'L']);
    expect(pathTo(MORSE.E)).toEqual(['.']);
    expect(pathTo(ROOT)).toEqual([]);
  });

  it('knows the root has no parent, signal or branch', () => {
    expect(parentOf(ROOT)).toBeNull();
    expect(lastSignal(ROOT)).toBeNull();
    expect(branchOf(ROOT)).toBeNull();
    expect(letterAt(ROOT)).toBeNull();
    expect(hasNode(ROOT)).toBe(true);
    expect(hasNode('.....')).toBe(false);
  });

  it('groups letters into the six colour families', () => {
    const family = (b: string) =>
      LETTERS.filter((l) => branchOf(MORSE[l]) === b)
        .slice()
        .sort()
        .join('');
    expect(family('e')).toBe('E');
    expect(family('t')).toBe('T');
    expect(family('i')).toBe('FHISUV');
    expect(family('a')).toBe('AJLPRW');
    expect(family('n')).toBe('BCDKNXY');
    expect(family('m')).toBe('GMOQZ');
  });
});

describe('encode / decode', () => {
  it('encodes words with "/" between them', () => {
    expect(encodeText('HELP')).toBe('.... . .-.. .--.');
    expect(encodeText('hi mom')).toBe('.... .. / -- --- --');
  });

  it('keeps digits and punctuation, drops the rest', () => {
    expect(sanitizeText('  Hi,  mom! 73 ')).toBe('HI MOM');
    expect(cleanText('  Hi,  mom! 73 ')).toBe('HI, MOM 73');
    expect(encodeText('S.O.S')).toBe('... .-.-.- --- .-.-.- ...');
    expect(encodeText('73 !?')).toBe('--... ...-- / ..--..');
    expect(encodeText('~ ^ !')).toBe('');
  });

  it('decodes letters, words and unknown codes', () => {
    expect(decodeMorse('.... . .-.. .--.')).toBe('HELP');
    expect(decodeMorse('.... .. / -- --- --')).toBe('HI MOM');
    expect(decodeMorse('....  ..   --')).toBe('H I M');
    expect(decodeMorse('... ---- ...')).toBe('S?S');
    expect(decodeMorse('')).toBe('');
  });

  it('accepts common look-alike characters', () => {
    expect(decodeMorse('··· −−− ···')).toBe('SOS');
    expect(decodeMorse('... | ___')).toBe('S O');
  });

  it('round-trips every letter and whole sentences', () => {
    for (const letter of LETTERS) expect(decodeMorse(encodeText(letter))).toBe(letter);
    const text = 'THE QUICK BROWN FOX JUMPS OVER THE LAZY DOG';
    expect(decodeMorse(encodeText(text))).toBe(text);
  });
});

/** ITU-R M.1677-1, figures and the punctuation in everyday use. */
const ITU_MORE: Record<string, string> = {
  '1': '.----', '2': '..---', '3': '...--', '4': '....-', '5': '.....',
  '6': '-....', '7': '--...', '8': '---..', '9': '----.', '0': '-----',
  '.': '.-.-.-', ',': '--..--', '?': '..--..', "'": '.----.', '/': '-..-.',
  '(': '-.--.', ')': '-.--.-', ':': '---...', '=': '-...-', '+': '.-.-.',
  '-': '-....-', '"': '.-..-.', '@': '.--.-.',
};

describe('digits and punctuation', () => {
  it('match the ITU standard', () => {
    for (const ch of [...DIGITS, ...PUNCTUATION]) expect(CODES[ch]).toBe(ITU_MORE[ch]);
    expect(CHARS).toHaveLength(26 + 10 + 13);
  });

  it('every code is unique', () => {
    expect(new Set(CHARS.map((c) => CODES[c])).size).toBe(CHARS.length);
  });

  it('keying can go past the card, but only towards a real character', () => {
    expect(nextCode('....', '.')).toBe('.....'); // 5
    expect(nextCode('..-', '-')).toBe('..--'); // on the way to 2 and ?
    expect(onCard('..--')).toBe(false);
    expect(charAt('..--')).toBeNull();
    expect(nextCode('-----', '.')).toBeNull(); // nothing starts 0 + dit
    expect(nextCode('.-.-.-', '.')).toBeNull(); // nothing is 7 signals long
  });

  it('decodes and round-trips everything', () => {
    expect(decodeMorse('--... ...-- / -.. .')).toBe('73 DE');
    const text = 'CQ DE YB1ABC, K? (TEST) A=B+C "OK" 1/2 NAME@HOME.';
    expect(decodeMorse(encodeText(text))).toBe(text);
  });
});
