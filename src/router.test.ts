import { describe, expect, it } from 'vitest';
import { parseHash } from './router';

describe('parseHash', () => {
  it('splits a hash into route name and params', () => {
    expect(parseHash('#/play')).toEqual(['play']);
    expect(parseHash('#/m/abc123')).toEqual(['m', 'abc123']);
  });

  it('copes with empty and sloppy hashes', () => {
    expect(parseHash('')).toEqual([]);
    expect(parseHash('#')).toEqual([]);
    expect(parseHash('#/')).toEqual([]);
    expect(parseHash('#play')).toEqual(['play']);
    expect(parseHash('#//settings//')).toEqual(['settings']);
  });

  it('decodes escaped segments and tolerates broken escapes', () => {
    expect(parseHash('#/m/a%20b')).toEqual(['m', 'a b']);
    expect(parseHash('#/m/%E0%A4%A')).toEqual(['m', '%E0%A4%A']);
  });
});
