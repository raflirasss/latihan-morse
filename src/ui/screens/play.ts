/**
 * Play: the card, the key and the output strip. Key anything; the path lights
 * up as you go and the letter drops into the strip after a short pause.
 */

import { unlockAudio } from '../../audio/context';
import type { Playback } from '../../audio/scheduler';
import { sfx } from '../../audio/sfx';
import { eggFor, eraseLastWord, type Egg } from '../../core/eggs';
import { LETTERS, MORSE, isLetter, type Char } from '../../core/morse';
import { playbackTiming } from '../../core/settings';
import { buildTimeline } from '../../core/timeline';
import { CLASSIC_PLAYBACK, playbackFromWpm } from '../../core/timing';
import type { Screen } from '../../router';
import { getProgress, getSettings, onSettings, setSettings, updateProgress } from '../../storage/store';
import { S } from '../../strings';
import { icon } from '../components/icons';
import { createLamp } from '../components/lamp';
import { TAPE_MAX, createStrip } from '../components/strip';
import { createSymbols } from '../components/symbols';
import { h } from '../dom';
import { createKeying } from '../keying';
import { isTouchFirst, onDeviceChange } from '../device';
import { motionOK } from '../motion';
import { createTree } from '../tree/tree';
import { playOnTree } from '../treePlayback';

/** What has been keyed this session. Survives a trip to Settings, not a reload. */
let tape = '';

export const playScreen: Screen = (root) => {
  const tree = createTree({ labels: getSettings().showLabels });
  const strip = createStrip(tape);
  const symbols = createSymbols();
  const card = h('div', { class: 'card' }, tree.el);

  const keyBtn = h(
    'button',
    { class: 'btn btn--key', type: 'button' },
    h('span', { class: 'btn__big' }, S.play.key),
    h('span', { class: 'btn__small' }),
  );
  const helpBtn = h('button', { class: 'btn', type: 'button' });
  const labelsBtn = h('button', { class: 'btn btn--toggle', type: 'button' }, S.play.labels);
  const clearBtn = h(
    'button',
    { class: 'btn btn--icon', type: 'button', 'aria-label': S.play.clear },
    icon('clear'),
  );

  let alive = true;
  let playback: Playback | null = null;
  /** The word being keyed right now, for the easter eggs. */
  let word = '';
  /** An easter egg in progress. */
  let egg: { stop(): void } | null = null;
  const lamp = createLamp(S.eggs.sosStop, () => stopEgg(), 'alarm');
  const announce = h('p', { class: 'visually-hidden', 'aria-live': 'polite' });

  const addLetter = (letter: Char, code: string) => {
    tape = (tape + letter).slice(-TAPE_MAX);
    strip.addLetter(letter, tree.rectOf(code));
  };
  const addSpace = () => {
    if (tape === '' || tape.endsWith(' ')) return;
    tape = (tape + ' ').slice(-TAPE_MAX);
    strip.addSpace();
  };

  const wrong = () => {
    sfx.oops();
    card.classList.remove('is-wrong');
    void card.offsetWidth; // restart the animation if it is already running
    card.classList.add('is-wrong');
  };
  card.addEventListener('animationend', (e) => {
    if (e.target === card) card.classList.remove('is-wrong');
  });

  const showPlaying = (on: boolean) => {
    helpBtn.replaceChildren(icon(on ? 'stop' : 'play'), on ? S.play.stop : S.play.help);
    helpBtn.setAttribute('aria-label', on ? S.play.stopLabel : S.play.helpLabel);
  };
  showPlaying(false);

  /** The HELP demo has put tiles in the strip that need a gap after them. */
  let demoShown = false;

  /** Close off the demo's tiles so your next letter starts a new word. */
  function endDemo(): void {
    playback = null;
    showPlaying(false);
    if (demoShown) strip.addSpace();
    demoShown = false;
  }

  function stopPlayback(): void {
    if (!playback) return;
    playback.stop();
    endDemo();
  }

  function stopEgg(): void {
    egg?.stop();
    egg = null;
    lamp.hide();
  }

  /** Play a short code on the tree as the card's own voice. */
  function sayOnTree(text: string, timing: ReturnType<typeof playbackFromWpm>, flash: boolean, reply: boolean): void {
    void unlockAudio().then(() => {
      if (!alive) return;
      if (flash) lamp.show();
      // Reply tiles live only in the strip, not in the tape, so they need their own gap after them.
      let replied = false;
      const run = playOnTree(tree, buildTimeline(text, timing), {
        signalStart: () => flash && lamp.set(true),
        signalEnd: () => flash && lamp.set(false),
        letterEnd(l) {
          if (!reply) return;
          strip.addLetter(l.letter, tree.rectOf(l.code), true);
          replied = true;
        },
        done: stopEgg,
      });
      egg = {
        stop() {
          run.stop();
          if (replied) strip.addSpace();
        },
      };
    });
  }

  /** SK: every branch lights up, antenna outwards, then the tree goes dark. */
  function goodnight(): void {
    const codes = LETTERS.map((l) => MORSE[l]);
    const start = performance.now();
    const grow = motionOK() ? 140 : 0;
    let frame = 0;
    const step = (now: number) => {
      const t = now - start;
      if (t > grow * 4 + 700) {
        stopEgg();
        return;
      }
      const depth = grow === 0 ? 4 : Math.floor(t / grow) + 1;
      tree.setLit(codes.filter((c) => c.length <= depth));
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    egg = {
      stop() {
        cancelAnimationFrame(frame);
        tree.clear();
      },
    };
  }

  function hatch(found: Egg): void {
    stopEgg();
    switch (found) {
      case 'hh':
        tape = eraseLastWord(tape);
        strip.set(tape);
        announce.textContent = S.eggs.hhSaid;
        return;
      case 'sos':
        // Slow (6 WPM) and red, to stay well under three flashes a second.
        addSpace();
        announce.textContent = S.eggs.sosSaid;
        sayOnTree('SOS', playbackFromWpm(6), motionOK(), false);
        return;
      case 'cq':
        addSpace();
        announce.textContent = S.eggs.cqSaid;
        sayOnTree('HI', playbackTiming(getSettings()), false, true);
        return;
      case 'sk':
        addSpace();
        announce.textContent = S.eggs.skSaid;
        goodnight();
        return;
    }
  }

  const keying = createKeying(tree, {
    // Your key always wins over the demo and the eggs.
    onPress() {
      stopPlayback();
      stopEgg();
    },
    onDown(down) {
      card.classList.toggle('is-down', down);
      keyBtn.classList.toggle('is-down', down);
    },
    onPending(code) {
      strip.setPending(code);
      symbols.setPending(code);
    },
    // Only your own letters get the landing pop. The HELP demo stays pure
    // beeps, so it sounds like the card and nothing else.
    onLetter(letter, code) {
      word += letter;
      addLetter(letter, code);
      if (!isLetter(letter)) symbols.flash(letter);
      sfx.land();
    },
    onSpace() {
      const found = eggFor(word);
      word = '';
      if (found) hatch(found);
      else addSpace();
    },
    onInvalid: wrong,
  });
  keying.addArea(card);
  keying.addArea(keyBtn);

  /** "HELP" in the rhythm of the reference card, lit from the audio clock. */
  async function playHelp(): Promise<void> {
    if (playback) {
      stopPlayback();
      return;
    }
    await unlockAudio(); // no sound is fine: the lights still play
    if (!alive || playback) return;

    keying.reset();
    stopEgg();
    word = '';
    addSpace();
    showPlaying(true);
    playback = playOnTree(tree, buildTimeline('HELP', CLASSIC_PLAYBACK), {
      // The demo's letters are the card talking, not you: hollow tiles, and
      // they stay out of your tape.
      letterEnd(l) {
        strip.addLetter(l.letter, tree.rectOf(l.code), true);
        demoShown = true;
      },
      done: endDemo,
    });
  }

  const hint = h('p', { class: 'play__hint' });
  /**
   * The hints fit the device: on a phone, taps and two fingers; on a computer,
   * whichever keys there (the mouse or the keyboard).
   */
  const showKeyWith = (mode: 'mouse' | 'keyboard') => {
    const touch = isTouchFirst();
    const paddle = getSettings().keyStyle === 'paddle';
    const pick = (t: string, m: string, k: string) => (touch ? t : mode === 'mouse' ? m : k);
    hint.textContent = paddle
      ? pick(S.play.hintPaddleTouch, S.play.hintPaddleMouse, S.play.hintPaddleKeyboard)
      : pick(S.play.hintTouch, S.play.hintMouse, S.play.hintKeyboard);
    keyBtn.querySelector('.btn__small')!.textContent = paddle
      ? pick(S.play.keyHintPaddleTouch, S.play.keyHintPaddleMouse, S.play.keyHintPaddleKeyboard)
      : pick(S.play.keyHintTouch, S.play.keyHintMouse, S.play.keyHintKeyboard);
    keyBtn.querySelector('.btn__big')!.textContent = paddle ? S.play.keyPaddle : S.play.key;
    keyBtn.classList.toggle('is-paddle', paddle);
  };
  showKeyWith(getSettings().keyWith);
  const offDevice = onDeviceChange(() => showKeyWith(getSettings().keyWith));

  const showLabels = (show: boolean) => {
    tree.setLabels(show);
    labelsBtn.setAttribute('aria-pressed', String(show));
  };
  showLabels(getSettings().showLabels);
  const offSettings = onSettings((s) => {
    showLabels(s.showLabels);
    showKeyWith(s.keyWith);
  });

  /**
   * A button clicked with the mouse or a finger gives its focus back, so that
   * Space goes back to being the key. Keyboard users keep their place.
   */
  const onClick = (button: HTMLButtonElement, fn: () => void) =>
    button.addEventListener('click', (e) => {
      fn();
      if (e.detail > 0) button.blur();
    });

  onClick(helpBtn, () => void playHelp());
  onClick(labelsBtn, () => setSettings({ showLabels: !getSettings().showLabels }));
  onClick(clearBtn, () => {
    stopPlayback();
    stopEgg();
    keying.reset();
    word = '';
    tape = '';
    strip.clear();
  });

  // First visit: point at Learn, once. Dismissing or following it hides it for good.
  const progress = getProgress();
  let intro: HTMLElement | null = null;
  if (!progress.introDone && progress.completed === 0) {
    const close = () => {
      updateProgress((p) => ({ ...p, introDone: true }));
      intro?.remove();
    };
    const go = h('a', { class: 'btn btn--go', href: '#/learn/1' }, S.intro.go);
    go.addEventListener('click', close);
    const later = h('button', { class: 'btn btn--quiet', type: 'button' }, S.intro.close);
    later.addEventListener('click', close);
    intro = h(
      'aside',
      { class: 'intro', 'aria-label': S.intro.title, 'data-no-key': '' },
      h('div', { class: 'intro__text' }, h('h2', { class: 'intro__title' }, S.intro.title), h('p', {}, S.intro.text)),
      h('div', { class: 'row' }, go, later),
    );
  }

  root.append(
    h(
      'section',
      { class: 'play' },
      h('h1', { class: 'visually-hidden' }, S.play.title),
      intro,
      h('div', { class: 'play__top' }, strip.el, clearBtn),
      card,
      h(
        'div',
        { class: 'play__side' },
        keyBtn,
        h('div', { class: 'play__row' }, helpBtn, labelsBtn),
        hint,
        symbols.el,
      ),
      announce,
    ),
  );

  return () => {
    alive = false;
    stopPlayback();
    stopEgg();
    lamp.destroy();
    keying.destroy();
    strip.destroy();
    offSettings();
    offDevice();
  };
};
