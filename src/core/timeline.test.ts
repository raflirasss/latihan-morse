import { describe, expect, it } from 'vitest';
import { buildTimeline } from './timeline';
import { letterAt } from './morse';
import { CLASSIC_PLAYBACK, playbackFromWpm } from './timing';

describe('classic HELP', () => {
  const help = buildTimeline('HELP', CLASSIC_PLAYBACK);

  it('reproduces the rhythm of the reference video', () => {
    const tones = help.signals.map((s) => [s.start, s.end]);
    expect(tones).toEqual([
      // H ....
      [0, 100], [300, 400], [600, 700], [900, 1000],
      // E .           (1650 ms after H ends)
      [2650, 2750],
      // L .-..
      [4400, 4500], [4700, 5040], [5240, 5340], [5540, 5640],
      // P .--.
      [7290, 7390], [7590, 7930], [8130, 8470], [8670, 8770],
    ]);
  });

  it('lights the right node for every signal', () => {
    const lit = help.signals.map((s) => letterAt(s.code));
    expect(lit).toEqual(['E', 'I', 'S', 'H', 'E', 'E', 'A', 'R', 'L', 'E', 'A', 'W', 'P']);
    // .... + . + .-.. + .--.
    expect(help.signals.map((s) => s.signal).join('')).toBe('....' + '.' + '.-..' + '.--.');
  });

  it('holds each path for 900 ms after its last signal', () => {
    for (const letter of help.letters) expect(letter.clearAt - letter.end).toBe(900);
    expect(help.letters.map((l) => l.letter).join('')).toBe('HELP');
    expect(help.duration).toBe(8770 + 900);
  });
});

describe('timeline', () => {
  it('uses the word gap between words', () => {
    const tl = buildTimeline('E E', CLASSIC_PLAYBACK);
    expect(tl.letters[1]!.start - tl.letters[0]!.end).toBe(2800);
  });

  it('plays digits and punctuation, and ignores what Morse has no code for', () => {
    const tl = buildTimeline(' e-t! 73 ', CLASSIC_PLAYBACK);
    expect(tl.text).toBe('E-T 73');
    expect(tl.letters.map((l) => l.letter).join('')).toBe('E-T73');
    expect(tl.letters[1]!.code).toBe('-....-');
  });

  it('returns an empty timeline for empty input', () => {
    expect(buildTimeline('', CLASSIC_PLAYBACK)).toEqual({ text: '', letters: [], signals: [], duration: 0 });
    expect(buildTimeline('~^!', CLASSIC_PLAYBACK).duration).toBe(0);
  });

  it('never overlaps tones and keeps them in order', () => {
    const tl = buildTimeline('THE QUICK BROWN FOX', playbackFromWpm(25));
    for (let i = 1; i < tl.signals.length; i++) {
      expect(tl.signals[i]!.start).toBeGreaterThan(tl.signals[i - 1]!.end);
    }
  });

  it('clears a path before the next letter starts, even at high speed', () => {
    const tl = buildTimeline('SOS', playbackFromWpm(30));
    for (let i = 0; i < tl.letters.length - 1; i++) {
      const current = tl.letters[i]!;
      const next = tl.letters[i + 1]!;
      expect(current.clearAt).toBeGreaterThan(current.end);
      expect(current.clearAt).toBeLessThan(next.start);
    }
    // The last letter has nothing chasing it, so it gets the full hold.
    const last = tl.letters[2]!;
    expect(last.clearAt - last.end).toBe(900);
  });
});
