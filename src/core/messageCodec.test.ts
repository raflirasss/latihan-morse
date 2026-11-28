import { describe, expect, it } from 'vitest';
import { MESSAGE_MAX, decodeMessage, encodeMessage, guessMatches, prepareMessage } from './messageCodec';

describe('prepareMessage', () => {
  it('keeps only letters and single spaces, uppercased', () => {
    expect(prepareMessage('  meet me @ 9, ok? ')).toBe('MEET ME OK');
    expect(prepareMessage('<script>alert(1)</script>')).toBe('SCRIPT ALERT SCRIPT');
    expect(prepareMessage('123 !!!')).toBe('');
  });

  it('cuts at 60 characters without leaving a trailing space', () => {
    const long = 'ABCDE '.repeat(20);
    const out = prepareMessage(long);
    expect(out.length).toBeLessThanOrEqual(MESSAGE_MAX);
    expect(out).toBe(out.trim());
    expect(prepareMessage('A'.repeat(200))).toHaveLength(MESSAGE_MAX);
  });
});

describe('round trip', () => {
  it('returns the message for every salt', () => {
    for (let salt = 0; salt < 256; salt++) {
      expect(decodeMessage(encodeMessage('HELLO WORLD', salt))).toEqual({ ok: true, text: 'HELLO WORLD' });
    }
  });

  it('handles one letter, the alphabet and the longest message', () => {
    const longest = 'THE QUICK BROWN FOX JUMPS OVER THE LAZY DOG AND KEEPS RUNNING'.slice(0, MESSAGE_MAX);
    for (const text of ['E', 'A B', 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', longest]) {
      for (const salt of [0, 1, 77, 255]) {
        expect(decodeMessage(encodeMessage(text, salt))).toEqual({ ok: true, text });
      }
    }
  });

  it('sanitises on the way in', () => {
    expect(decodeMessage(encodeMessage('sos, now!', 9))).toEqual({ ok: true, text: 'SOS NOW' });
    expect(encodeMessage('!!!')).toBe('');
    expect(encodeMessage('')).toBe('');
  });

  it('produces URL-safe payloads of a sensible size', () => {
    const payload = encodeMessage('A'.repeat(MESSAGE_MAX), 200);
    expect(payload).toMatch(/^1[A-Za-z0-9_-]+$/);
    expect(payload.length).toBeLessThanOrEqual(1 + Math.ceil(((MESSAGE_MAX + 3) * 4) / 3));
  });

  it('does not show the message in the payload', () => {
    const payload = encodeMessage('SECRET', 3);
    expect(payload.toUpperCase()).not.toContain('SECRET');
    // Plain base64 of the text would start like this.
    expect(payload).not.toContain('U0VDUkVU');
  });

  it('gives the same message different links for different salts', () => {
    expect(encodeMessage('SAME', 1)).not.toBe(encodeMessage('SAME', 2));
    expect(encodeMessage('SAME', 1)).toBe(encodeMessage('SAME', 1));
  });

  it('wraps the salt into one byte', () => {
    expect(encodeMessage('HI', 256 + 5)).toBe(encodeMessage('HI', 5));
  });
});

describe('invalid payloads', () => {
  const good = encodeMessage('HELLO WORLD', 42);

  it('rejects empty and unknown-version payloads', () => {
    expect(decodeMessage('')).toEqual({ ok: false, reason: 'empty' });
    expect(decodeMessage('2' + good.slice(1))).toEqual({ ok: false, reason: 'version' });
    expect(decodeMessage('hello')).toEqual({ ok: false, reason: 'version' });
  });

  it('rejects characters outside base64url', () => {
    for (const bad of ['1ab+c', '1ab/c', '1ab=c', '1ab c', '1<b>', '1%20%20']) {
      expect(decodeMessage(bad)).toEqual({ ok: false, reason: 'malformed' });
    }
  });

  it('rejects payloads that are too short or too long', () => {
    expect(decodeMessage('1')).toEqual({ ok: false, reason: 'malformed' });
    expect(decodeMessage('1AA')).toEqual({ ok: false, reason: 'malformed' });
    expect(decodeMessage('1' + 'A'.repeat(400))).toEqual({ ok: false, reason: 'malformed' });
  });

  it('rejects a truncated link', () => {
    for (let cut = 1; cut < good.length - 1; cut++) {
      expect(decodeMessage(good.slice(0, -cut)).ok).toBe(false);
    }
  });

  it('rejects every single-character change', () => {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    let accepted = 0;
    for (let i = 1; i < good.length; i++) {
      for (const ch of alphabet) {
        if (ch === good[i]) continue;
        const result = decodeMessage(good.slice(0, i) + ch + good.slice(i + 1));
        if (result.ok) accepted++;
      }
    }
    expect(accepted).toBe(0);
  });

  it('never returns anything but clean text, whatever it is fed', () => {
    let seed = 12345;
    const rand = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    for (let n = 0; n < 5000; n++) {
      const length = 1 + Math.floor(rand() * 40);
      let payload = '1';
      for (let i = 0; i < length; i++) payload += alphabet[Math.floor(rand() * 64)];
      const result = decodeMessage(payload);
      if (result.ok) {
        expect(result.text).toMatch(/^[A-Z]+( [A-Z]+)*$/);
        expect(result.text.length).toBeLessThanOrEqual(MESSAGE_MAX);
      }
    }
  });
});

describe('guessMatches', () => {
  it('ignores case, spaces and punctuation', () => {
    expect(guessMatches('hello world', 'HELLO WORLD')).toBe(true);
    expect(guessMatches('  Hello,World! ', 'HELLO WORLD')).toBe(true);
    expect(guessMatches('h e l l o w o r l d', 'HELLO WORLD')).toBe(true);
  });

  it('rejects wrong and empty guesses', () => {
    expect(guessMatches('hello', 'HELLO WORLD')).toBe(false);
    expect(guessMatches('hello worlds', 'HELLO WORLD')).toBe(false);
    expect(guessMatches('', 'HELLO')).toBe(false);
    expect(guessMatches('', '')).toBe(false);
  });
});
