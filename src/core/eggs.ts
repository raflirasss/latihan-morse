/**
 * Small surprises hidden in free keying. Each one is a real piece of radio
 * shorthand; keying it as a word (then pausing) sets it off.
 */

export type Egg =
  /** The distress call: the screen flashes it back. */
  | 'sos'
  /** "Calling any station": the card answers. */
  | 'cq'
  /** The error prosign (sent as eight dits on air): wipes the word before it. */
  | 'hh'
  /** "End of contact": the tree says goodnight. */
  | 'sk';

const EGGS: Readonly<Record<string, Egg>> = { SOS: 'sos', CQ: 'cq', HH: 'hh', SK: 'sk' };

/** The egg a finished word sets off, if any. */
export function eggFor(word: string): Egg | null {
  return Object.hasOwn(EGGS, word) ? EGGS[word]! : null;
}

/** What is left of the strip after "HH": the word before it, and the HH, are gone. */
export function eraseLastWord(tape: string): string {
  const words = tape.trimEnd().split(' ');
  words.pop(); // the HH itself
  words.pop(); // the word it cancels
  const rest = words.join(' ');
  return rest === '' ? '' : `${rest} `;
}
