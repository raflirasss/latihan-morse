import { describe, expect, it } from 'vitest';
import { encodeWav } from './wav';

const ascii = (view: DataView, offset: number, length: number) =>
  String.fromCharCode(...Array.from({ length }, (_, i) => view.getUint8(offset + i)));

describe('encodeWav', () => {
  const samples = new Float32Array([0, 0.5, -0.5, 1, -1]);
  const view = new DataView(encodeWav(samples, 22_050));

  it('writes a canonical 44-byte PCM header', () => {
    expect(view.byteLength).toBe(44 + samples.length * 2);
    expect(ascii(view, 0, 4)).toBe('RIFF');
    expect(view.getUint32(4, true)).toBe(view.byteLength - 8);
    expect(ascii(view, 8, 4)).toBe('WAVE');
    expect(ascii(view, 12, 4)).toBe('fmt ');
    expect(view.getUint32(16, true)).toBe(16);
    expect(view.getUint16(20, true)).toBe(1); // PCM
    expect(view.getUint16(22, true)).toBe(1); // mono
    expect(view.getUint32(24, true)).toBe(22_050);
    expect(view.getUint32(28, true)).toBe(22_050 * 2); // byte rate
    expect(view.getUint16(32, true)).toBe(2); // block align
    expect(view.getUint16(34, true)).toBe(16); // bits per sample
    expect(ascii(view, 36, 4)).toBe('data');
    expect(view.getUint32(40, true)).toBe(samples.length * 2);
  });

  it('converts floats to little-endian 16-bit samples', () => {
    const pcm = Array.from(samples, (_, i) => view.getInt16(44 + i * 2, true));
    expect(pcm).toEqual([0, 16384, -16384, 32767, -32768]);
  });

  it('clips samples outside -1..1 instead of wrapping', () => {
    const loud = new DataView(encodeWav(new Float32Array([3, -3, NaN]), 8000));
    expect(loud.getInt16(44, true)).toBe(32767);
    expect(loud.getInt16(46, true)).toBe(-32768);
    expect(loud.getInt16(48, true)).toBe(0);
  });

  it('follows the sample rate through the header', () => {
    const cd = new DataView(encodeWav(new Float32Array(10), 44_100));
    expect(cd.getUint32(24, true)).toBe(44_100);
    expect(cd.getUint32(28, true)).toBe(88_200);
  });

  it('produces a valid header for silence of zero length', () => {
    const empty = new DataView(encodeWav(new Float32Array(0), 22_050));
    expect(empty.byteLength).toBe(44);
    expect(empty.getUint32(4, true)).toBe(36);
    expect(empty.getUint32(40, true)).toBe(0);
  });
});
