import { describe, expect, it } from 'vitest';
import {
  cancel,
  commit,
  keySignal,
  initialState,
  isIdle,
  press,
  release,
  tick,
  type ClassifierEvent,
  type ClassifierState,
} from './classifier';
import { MORSE, letterAt } from './morse';
import { DEFAULT_TIMING } from './timing';

const CFG = DEFAULT_TIMING.input; // threshold 200, letter 600, word 1400

type Action = ['press' | 'release' | 'tick' | 'cancel' | 'commit', number];

/** Drive the classifier with a fake timeline and collect everything it emits. */
function run(actions: Action[], from: ClassifierState = initialState()) {
  let state = from;
  const events: ClassifierEvent[] = [];
  for (const [kind, t] of actions) {
    const step =
      kind === 'press'
        ? press(state, t, CFG)
        : kind === 'release'
          ? release(state, t, CFG)
          : kind === 'cancel'
            ? cancel(state, t)
            : kind === 'commit'
              ? commit(state, t, CFG)
              : tick(state, t, CFG);
    state = step.state;
    events.push(...step.events);
  }
  return { state, events };
}

/** Key a code with comfortable timing starting at `t0`. Returns the actions and the last release time. */
function key(code: string, t0 = 0): { actions: Action[]; end: number } {
  const actions: Action[] = [];
  let t = t0;
  for (const signal of code) {
    actions.push(['press', t]);
    t += signal === '.' ? 80 : 320;
    actions.push(['release', t]);
    t += 120;
  }
  return { actions, end: t - 120 };
}

const types = (events: ClassifierEvent[]) => events.map((e) => e.type);
const letters = (events: ClassifierEvent[]) =>
  events.flatMap((e) => (e.type === 'letter' ? [e.letter] : e.type === 'space' ? [' '] : [])).join('');

describe('dit or dah', () => {
  it('reports the dit child as where an early release would land', () => {
    const { events } = run([['press', 0]]);
    expect(events).toEqual([{ type: 'down', preview: '.', fresh: true }]);
  });

  it('locks a short press in as a dit', () => {
    const { events, state } = run([['press', 0], ['release', 90]]);
    expect(events.at(-1)).toEqual({ type: 'signal', signal: '.', code: '.' });
    expect(state.code).toBe('.');
  });

  it('swaps to the dah child once the press crosses the threshold', () => {
    const { events } = run([['press', 0], ['tick', 199], ['tick', 200], ['tick', 260], ['release', 340]]);
    expect(events).toEqual([
      { type: 'down', preview: '.', fresh: true },
      { type: 'swap', from: '.', preview: '-' },
      { type: 'signal', signal: '-', code: '-' },
    ]);
  });

  it('treats a press of exactly the threshold as a dah, one ms less as a dit', () => {
    expect(run([['press', 0], ['release', 199]]).events.at(-1)).toMatchObject({ signal: '.' });
    expect(run([['press', 0], ['release', 200]]).events.at(-1)).toMatchObject({ signal: '-' });
  });

  it('still emits the swap when no tick ran before the release', () => {
    const { events } = run([['press', 1000], ['release', 1400]]);
    expect(types(events)).toEqual(['down', 'swap', 'signal']);
  });

  it('keeps a very long hold as a single dah', () => {
    const { events, state } = run([['press', 0], ['tick', 250], ['tick', 5000], ['release', 12_000]]);
    expect(types(events)).toEqual(['down', 'swap', 'signal']);
    expect(state.code).toBe('-');
  });

  it('does not commit anything while the key is held', () => {
    const { events } = run([...key('.').actions, ['press', 200], ['tick', 5000]]);
    expect(types(events)).not.toContain('letter');
  });

  it('ignores a second press while one is down, and a release with nothing down', () => {
    const base = run([['press', 0]]);
    expect(press(base.state, 50, CFG)).toEqual({ state: base.state, events: [] });
    const idle = initialState();
    expect(release(idle, 10, CFG)).toEqual({ state: idle, events: [] });
    expect(cancel(idle, 10)).toEqual({ state: idle, events: [] });
  });
});

describe('letters', () => {
  it('keys .-.. through E, A, R, L and outputs L', () => {
    const { actions, end } = key(MORSE.L);
    const { events } = run([...actions, ['tick', end + 600]]);
    const path = events.flatMap((e) => (e.type === 'signal' ? [letterAt(e.code)] : []));
    expect(path).toEqual(['E', 'A', 'R', 'L']);
    expect(events.at(-1)).toEqual({ type: 'letter', letter: 'L', code: '.-..' });
  });

  it('decodes every letter of the alphabet', () => {
    for (const [letter, code] of Object.entries(MORSE)) {
      const { actions, end } = key(code);
      expect(letters(run([...actions, ['tick', end + 600]]).events)).toBe(letter);
    }
  });

  it('commits at exactly letterCommit of silence, not one ms sooner', () => {
    const { actions, end } = key('.-');
    const before = run([...actions, ['tick', end + 599]]);
    expect(types(before.events)).not.toContain('letter');
    expect(before.state.code).toBe('.-');

    const after = run([...actions, ['tick', end + 600]]);
    expect(letters(after.events)).toBe('A');
    expect(after.state.code).toBe('');
  });

  it('continues the same letter when the next press comes just under the commit', () => {
    const { actions, end } = key('.');
    const { events } = run([...actions, ['press', end + 599], ['release', end + 650], ['tick', end + 1300]]);
    expect(letters(events)).toBe('I');
  });

  it('commits the letter first when the next press arrives at the commit boundary', () => {
    const { actions, end } = key('.');
    const { events } = run([...actions, ['press', end + 600]]);
    expect(events.slice(-2)).toEqual([
      { type: 'letter', letter: 'E', code: '.' },
      { type: 'down', preview: '.', fresh: true },
    ]);
  });

  it('handles very fast taps', () => {
    const taps: Action[] = [
      ['press', 0], ['release', 12],
      ['press', 15], ['release', 26],
      ['press', 30], ['release', 41],
    ];
    expect(letters(run([...taps, ['tick', 641]]).events)).toBe('S');
  });

  it('gives the same result however often tick is called', () => {
    const { actions, end } = key('-.-.');
    const sparse = run([...actions, ['tick', end + 700]]);
    const dense: Action[] = [];
    let i = 0;
    for (let t = 0; t <= end + 700; t += 7) {
      while (i < actions.length && actions[i]![1] <= t) dense.push(actions[i++]!);
      dense.push(['tick', t]);
    }
    expect(letters(run(dense).events)).toBe('C');
    expect(letters(sparse.events)).toBe('C');
  });

  it('commits a letter only once', () => {
    const { actions, end } = key('-');
    const { events } = run([...actions, ['tick', end + 600], ['tick', end + 700], ['tick', end + 900]]);
    expect(letters(events)).toBe('T');
  });
});

describe('words', () => {
  it('inserts a space at exactly wordCommit of silence', () => {
    const { actions, end } = key('.');
    expect(letters(run([...actions, ['tick', end + 1399]]).events)).toBe('E');
    expect(letters(run([...actions, ['tick', end + 1400]]).events)).toBe('E ');
  });

  it('emits letter then space when one late tick covers both', () => {
    const { actions, end } = key('--');
    expect(types(run([...actions, ['tick', end + 9000]]).events).slice(-2)).toEqual(['letter', 'space']);
  });

  it('never inserts a leading or a double space', () => {
    expect(run([['tick', 5000], ['tick', 10_000]]).events).toEqual([]);
    const { actions, end } = key('.');
    const { events } = run([...actions, ['tick', end + 1400], ['tick', end + 4000], ['tick', end + 9000]]);
    expect(letters(events)).toBe('E ');
  });

  it('skips the space when the next letter starts in time', () => {
    const first = key('....');
    const second = key('..', first.end + 1000);
    const { events } = run([...first.actions, ...second.actions, ['tick', second.end + 600]]);
    expect(letters(events)).toBe('HI');
  });

  it('spells words separated by long pauses', () => {
    const h = key('....');
    const i = key('..', h.end + 800);
    const m = key('--', i.end + 1600);
    const { events, state } = run([...h.actions, ...i.actions, ...m.actions, ['tick', m.end + 2000]]);
    expect(letters(events)).toBe('HI M ');
    expect(isIdle(state)).toBe(true);
  });
});

describe('invalid paths', () => {
  it('rejects a signal at the end of every path as soon as the key goes down', () => {
    // Nothing is longer than C (-.-.): no character starts -.-. + anything.
    const { actions, end } = key(MORSE.C);
    const { events, state } = run([...actions, ['press', end + 150]]);
    expect(events.at(-1)).toEqual({ type: 'invalid', at: '-.-.' });
    expect(state.code).toBe('');

    const after = run([['release', end + 250], ['tick', end + 900]], state);
    expect(after.events).toEqual([]);
    expect(after.state.code).toBe('');
  });

  it('rejects any signal after 0, 5 or the longest punctuation', () => {
    for (const code of ['-----', '.....', '.-.-.-']) {
      const { actions, end } = key(code);
      expect(run([...actions, ['press', end + 100]]).events.at(-1)).toEqual({ type: 'invalid', at: code });
    }
  });

  it('rejects a dah where only a dit can follow (after X)', () => {
    const { actions, end } = key(MORSE.X);
    const start = end + 100;
    const { events, state } = run([...actions, ['press', start], ['tick', start + 200]]);
    expect(types(events).slice(-2)).toEqual(['down', 'invalid']);
    expect(state.code).toBe('');
    // Releasing the rejected press keys nothing.
    expect(run([['release', start + 400]], state).events).toEqual([]);
  });

  it('rejects a dit released where only a dah can follow (after L)', () => {
    const { actions, end } = key(MORSE.L);
    const { events, state } = run([...actions, ['press', end + 100], ['release', end + 160]]);
    expect(events.filter((e) => e.type === 'down').at(-1)).toMatchObject({ preview: null, fresh: false });
    expect(events.at(-1)).toEqual({ type: 'invalid', at: '.-..' });
    expect(state.code).toBe('');
  });

  it('rejects stopping part-way, on a code that is not a character', () => {
    // ..-- is on the way to 2 and ?, but is nothing on its own.
    const { actions, end } = key('..--');
    const { events } = run([...actions, ['tick', end + 600]]);
    expect(events.at(-1)).toEqual({ type: 'invalid', at: '..--' });
    expect(letters(events)).toBe('');
  });

  it('goes past the card to digits and punctuation', () => {
    for (const [ch, code] of [['5', '.....'], ['0', '-----'], ['2', '..---'], ['?', '..--..'], ['/', '-..-.']]) {
      const { actions, end } = key(code!);
      expect(letters(run([...actions, ['tick', end + 600]]).events)).toBe(ch);
    }
  });

  it('allows the dah after U and R now (towards 2, ? and +)', () => {
    const { actions, end } = key('.-.-.');
    expect(letters(run([...actions, ['tick', end + 600]]).events)).toBe('+');
  });

  it('recovers cleanly: the next letter works and the word still gets its space', () => {
    const c = key(MORSE.C);
    const bad: Action[] = [['press', c.end + 100], ['release', c.end + 150]]; // past the end, C is lost
    const e = key('.', c.end + 400);
    const i = key('..', e.end + 700);
    const { events } = run([...c.actions, ...bad, ...e.actions, ...i.actions, ['tick', i.end + 1400]]);
    expect(types(events)).toContain('invalid');
    expect(letters(events)).toBe('EI ');
  });
});

describe('cancel', () => {
  it('drops the press without keying anything', () => {
    const { events, state } = run([['press', 0], ['cancel', 90]]);
    expect(events).toEqual([
      { type: 'down', preview: '.', fresh: true },
      { type: 'abort', preview: '.' },
    ]);
    expect(state.code).toBe('');
    expect(state.pressedAt).toBeNull();
  });

  it('un-lights the dah preview when cancelled after the swap', () => {
    const { events } = run([['press', 0], ['tick', 300], ['cancel', 350]]);
    expect(events.at(-1)).toEqual({ type: 'abort', preview: '-' });
  });

  it('keeps the signals already locked in', () => {
    const { actions, end } = key('.-');
    const { events } = run([...actions, ['press', end + 100], ['cancel', end + 180], ['tick', end + 180 + 600]]);
    expect(letters(events)).toBe('A');
  });
});

describe('isIdle', () => {
  it('reports pending work', () => {
    expect(isIdle(initialState())).toBe(true);
    expect(isIdle(run([['press', 0]]).state)).toBe(false);
    const keyed = run(key('.').actions);
    expect(isIdle(keyed.state)).toBe(false); // letter pending
    const committed = run([['tick', 80 + 600]], keyed.state);
    expect(isIdle(committed.state)).toBe(false); // space pending
    expect(isIdle(run([['tick', 80 + 1400]], committed.state).state)).toBe(true);
  });
});

describe('commit (send it now)', () => {
  it('commits a half-keyed letter at once, long before the pause', () => {
    const { actions, end } = key('.-..');
    const { events, state } = run([...actions, ['commit', end + 20]]);
    expect(events.at(-1)).toEqual({ type: 'letter', letter: 'L', code: '.-..' });
    expect(state.code).toBe('');
  });

  it('does not commit the same letter again when the pause comes', () => {
    const { actions, end } = key('-');
    const { events } = run([...actions, ['commit', end + 10], ['tick', end + 700]]);
    expect(letters(events)).toBe('T');
  });

  it('ends the word at once when nothing is pending', () => {
    const { actions, end } = key('..');
    const { events, state } = run([...actions, ['commit', end + 10], ['commit', end + 30]]);
    expect(letters(events)).toBe('I ');
    expect(isIdle(state)).toBe(true);
  });

  it('still closes the word by itself after a forced letter', () => {
    const { actions, end } = key('--');
    expect(letters(run([...actions, ['commit', end + 10], ['tick', end + 1400]]).events)).toBe('M ');
  });

  it('lets fast keying go letter, commit, letter with no waiting at all', () => {
    const h = key('....');
    const i = key('..', h.end + 60);
    const { events } = run([...h.actions, ['commit', h.end + 30], ...i.actions, ['commit', i.end + 30], ['commit', i.end + 50]]);
    expect(letters(events)).toBe('HI ');
  });

  it('does nothing while the key is held, or with nothing keyed', () => {
    const held = run([['press', 0]]);
    expect(commit(held.state, 50, CFG)).toEqual({ state: held.state, events: [] });
    expect(run([['commit', 0], ['commit', 10]]).events).toEqual([]);
  });

  it('settles anything already due first', () => {
    const { actions, end } = key('.');
    // The letter is long overdue; commit then only has the word left to end.
    const { events } = run([...actions, ['commit', end + 900]]);
    expect(letters(events)).toBe('E ');
  });
});

describe('keySignal (paddle elements)', () => {
  const paddleCfg = { dotDashThreshold: 200, letterCommit: 200, wordCommit: 500 };

  it('steps along the tree and commits after the silence that follows the element', () => {
    let state = initialState();
    const events: ClassifierEvent[] = [];
    for (const [signal, start] of [['.', 0], ['-', 200]] as const) {
      const step = keySignal(state, signal, start, start + (signal === '.' ? 100 : 300), paddleCfg);
      state = step.state;
      events.push(...step.events);
    }
    // Still sounding / just ended: no commit yet.
    expect(tick(state, 600, paddleCfg).events).toEqual([]);
    const done = tick(state, 700, paddleCfg);
    expect(done.events).toEqual([{ type: 'letter', letter: 'A', code: '.-' }]);
    expect(events.map((e) => e.type)).toEqual(['signal', 'signal']);
  });

  it('rejects a paddle element past the end of every path', () => {
    let state = initialState();
    for (const [signal, start] of [['-', 0], ['.', 200], ['-', 400], ['.', 600]] as const) {
      state = keySignal(state, signal, start, start + 100, paddleCfg).state;
    }
    expect(keySignal(state, '.', 800, 900, paddleCfg).events).toEqual([{ type: 'invalid', at: '-.-.' }]);
  });
});
