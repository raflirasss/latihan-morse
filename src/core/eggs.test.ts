import { describe, expect, it } from 'vitest';
import { eggFor, eraseLastWord } from './eggs';

describe('eggFor', () => {
  it('finds the hidden words', () => {
    expect(eggFor('SOS')).toBe('sos');
    expect(eggFor('CQ')).toBe('cq');
    expect(eggFor('HH')).toBe('hh');
    expect(eggFor('SK')).toBe('sk');
  });

  it('ignores everything else, including near misses', () => {
    for (const word of ['', 'SO', 'SOSO', 'S', 'HELP', 'constructor', 'toString']) {
      expect(eggFor(word)).toBeNull();
    }
  });
});

describe('eraseLastWord', () => {
  it('removes HH and the word before it', () => {
    expect(eraseLastWord('HELLO WROLD HH')).toBe('HELLO ');
    expect(eraseLastWord('OOPS HH')).toBe('');
  });

  it('copes with HH as the very first word', () => {
    expect(eraseLastWord('HH')).toBe('');
  });
});
