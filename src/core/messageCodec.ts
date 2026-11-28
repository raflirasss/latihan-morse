/**
 * Secret messages travel inside the link itself: `#/m/<payload>`.
 *
 * The payload is a version character followed by base64url of
 * `[salt, ...scrambled letters, checksum (2 bytes)]`. The scrambling is only there so
 * the answer cannot be read off the address bar at a glance; it is not
 * encryption and does not pretend to be. The checksum catches links that were
 * cut short or mistyped, so a broken link says so instead of playing nonsense.
 */

import { sanitizeText } from './morse';

export const MESSAGE_MAX = 60;

const VERSION = '1';
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const B64_INDEX: ReadonlyMap<string, number> = new Map(Array.from(B64, (ch, i) => [ch, i]));

export type DecodeResult =
  | { ok: true; text: string }
  | { ok: false; reason: 'empty' | 'version' | 'malformed' | 'corrupt' };

/** What a message is allowed to be: A-Z and single spaces, at most 60 characters. */
export function prepareMessage(input: string): string {
  return sanitizeText(input).slice(0, MESSAGE_MAX).trim();
}

/** A guess is right if the letters match; case, spaces and punctuation do not count. */
export function guessMatches(guess: string, answer: string): boolean {
  const letters = (s: string) => s.toUpperCase().replace(/[^A-Z]/g, '');
  const want = letters(answer);
  return want !== '' && letters(guess) === want;
}

function toBase64Url(bytes: readonly number[]): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i]!;
    const b = bytes[i + 1];
    const c = bytes[i + 2];
    out += B64[a >> 2]!;
    out += B64[((a & 3) << 4) | ((b ?? 0) >> 4)]!;
    if (b !== undefined) out += B64[((b & 15) << 2) | ((c ?? 0) >> 6)]!;
    if (c !== undefined) out += B64[c & 63]!;
  }
  return out;
}

function fromBase64Url(text: string): number[] | null {
  if (text.length % 4 === 1) return null;
  const bytes: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (const ch of text) {
    const value = B64_INDEX.get(ch);
    if (value === undefined) return null;
    buffer = (buffer << 6) | value;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((buffer >> bits) & 0xff);
    }
  }
  // Leftover bits must be zero padding, otherwise two payloads could decode alike.
  if ((buffer & ((1 << bits) - 1)) !== 0) return null;
  return bytes;
}

/** The scrambling byte for position `i`. Depends on the salt, so equal messages get different links. */
function mask(salt: number, i: number): number {
  let k = (salt ^ 0xa7) + i * 53;
  k = (k * 73 + 41) & 0xff;
  return k ^ (k >> 3);
}

/** 16 bits, as [high, low]. Length and salt are mixed in, so a cut-off link fails too. */
function checksum(values: readonly number[], salt: number): [number, number] {
  let sum = (0x5d3a ^ (salt * 257) ^ (values.length * 131)) & 0xffff;
  values.forEach((v, i) => {
    sum = (sum * 31 + v + i * 7 + 1) & 0xffff;
  });
  return [sum >> 8, sum & 0xff];
}

/**
 * Encode a message. The text is sanitised first; an empty result gives "".
 * `salt` is random by default and only exists as a parameter for tests.
 */
export function encodeMessage(input: string, salt: number = Math.floor(Math.random() * 256)): string {
  const text = prepareMessage(input);
  if (text === '') return '';
  const s = salt & 0xff;
  // 0 is a space, 1-26 are A-Z.
  const values = Array.from(text, (ch) => (ch === ' ' ? 0 : ch.charCodeAt(0) - 64));
  const bytes = [s, ...values.map((v, i) => v ^ mask(s, i)), ...checksum(values, s)];
  return VERSION + toBase64Url(bytes);
}

export function decodeMessage(payload: string): DecodeResult {
  if (payload === '') return { ok: false, reason: 'empty' };
  if (payload[0] !== VERSION) return { ok: false, reason: 'version' };

  const bytes = fromBase64Url(payload.slice(1));
  if (!bytes || bytes.length < 4 || bytes.length > MESSAGE_MAX + 3) return { ok: false, reason: 'malformed' };

  const salt = bytes[0]!;
  const values = bytes.slice(1, -2).map((b, i) => b ^ mask(salt, i));
  if (values.some((v) => v > 26)) return { ok: false, reason: 'corrupt' };
  const [high, low] = checksum(values, salt);
  if (high !== bytes[bytes.length - 2] || low !== bytes[bytes.length - 1]) {
    return { ok: false, reason: 'corrupt' };
  }

  const text = values.map((v) => (v === 0 ? ' ' : String.fromCharCode(64 + v))).join('');
  // Only accept what the encoder would have produced: no stray or doubled spaces.
  if (prepareMessage(text) !== text) return { ok: false, reason: 'corrupt' };
  return { ok: true, text };
}
