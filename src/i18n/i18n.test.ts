import { describe, expect, it } from 'vitest';
import { pickLang } from '../strings';
import { EN } from './en';
import { ID } from './id';

/** Every path to a leaf ("daily.title", ...), and what kind of value is there. */
function shape(obj: unknown, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {};
  if (Array.isArray(obj)) {
    out[prefix] = `array:${obj.length}`;
    return out;
  }
  if (typeof obj === 'object' && obj !== null) {
    for (const [k, v] of Object.entries(obj)) Object.assign(out, shape(v, prefix ? `${prefix}.${k}` : k));
    return out;
  }
  out[prefix] = typeof obj;
  return out;
}

describe('languages', () => {
  it('Indonesian has exactly the same keys and kinds of value as English', () => {
    expect(shape(ID)).toEqual(shape(EN));
  });

  it('Indonesian functions take the same arguments and give text', () => {
    const walk = (en: unknown, id: unknown, path: string) => {
      if (typeof en === 'function' && typeof id === 'function') {
        expect(id.length, path).toBe(en.length);
        const args = Array.from({ length: en.length }, (_, i) => (i === 0 ? 3 : 7));
        expect(typeof id(...args), path).toBe('string');
        return;
      }
      if (typeof en === 'object' && en !== null && !Array.isArray(en)) {
        for (const k of Object.keys(en)) walk((en as never)[k], (id as never)[k], `${path}.${k}`);
      }
    };
    walk(EN, ID, 'S');
  });

  it('actually translates: most text differs from English', () => {
    const texts = (o: unknown): string[] =>
      typeof o === 'string' ? [o] : typeof o === 'object' && o !== null ? Object.values(o).flatMap(texts) : [];
    const en = texts(EN);
    const id = texts(ID);
    const same = en.filter((t, i) => t === id[i]).length;
    expect(same / en.length).toBeLessThan(0.25);
  });
});

describe('pickLang', () => {
  it('follows the device when set to automatic', () => {
    expect(pickLang('auto', ['id-ID', 'en-US'])).toBe('id');
    expect(pickLang('auto', ['en-GB', 'id'])).toBe('id');
    expect(pickLang('auto', ['en-US'])).toBe('en');
    expect(pickLang('auto', [])).toBe('en');
  });

  it('uses a fixed choice as it is', () => {
    expect(pickLang('en', ['id-ID'])).toBe('en');
    expect(pickLang('id', ['en-US'])).toBe('id');
  });
});
