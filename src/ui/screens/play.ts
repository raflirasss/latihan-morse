/**
 * Play: the card, the key and the output strip. Key anything; the path lights
 * up as you go and the letter drops into the strip after a short pause.
 */

import { unlockAudio } from '../../audio/context';
import { playTimeline, type Playback } from '../../audio/scheduler';
import { sfx } from '../../audio/sfx';
import { pathTo, type Letter } from '../../core/morse';
import { buildTimeline } from '../../core/timeline';
import { CLASSIC_PLAYBACK } from '../../core/timing';
import type { Screen } from '../../router';
import { getSettings, onSettings, setSettings } from '../../storage/store';
import { S } from '../../strings';
import { icon } from '../components/icons';
import { TAPE_MAX, createStrip } from '../components/strip';
import { h } from '../dom';
import { createKeying } from '../keying';
import { createTree } from '../tree/tree';

/** What has been keyed this session. Survives a trip to Settings, not a reload. */
let tape = '';

export const playScreen: Screen = (root) => {
  const tree = createTree({ labels: getSettings().showLabels });
  const strip = createStrip(tape);
  const card = h('div', { class: 'card' }, tree.el);

  const keyBtn = h(
    'button',
    { class: 'btn btn--key', type: 'button' },
    h('span', { class: 'btn__big' }, S.play.key),
    h('span', { class: 'btn__small' }, S.play.keyHint),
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

  const addLetter = (letter: Letter, code: string) => {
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

  function stopPlayback(): void {
    if (!playback) return;
    playback.stop();
    playback = null;
    tree.clear();
    tree.setLive(false);
    showPlaying(false);
  }

  const keying = createKeying(tree, {
    onPress: stopPlayback, // your key always wins over the demo
    onDown(down) {
      card.classList.toggle('is-down', down);
      keyBtn.classList.toggle('is-down', down);
    },
    onPending: (code) => strip.setPending(code),
    // Only your own letters get the landing pop. The HELP demo stays pure
    // beeps, so it sounds like the card and nothing else.
    onLetter(letter, code) {
      addLetter(letter, code);
      sfx.land();
    },
    onSpace: addSpace,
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
    addSpace();
    showPlaying(true);
    playback = playTimeline(buildTimeline('HELP', CLASSIC_PLAYBACK), {
      signalStart(s) {
        tree.setLit(pathTo(s.code), s.code);
        tree.setLive(true);
      },
      signalEnd(s) {
        tree.setLit(pathTo(s.code));
        tree.setLive(false);
        tree.burst(s.code);
      },
      letterEnd: (l) => addLetter(l.letter, l.code),
      letterClear: () => tree.clear(),
      done() {
        playback = null;
        showPlaying(false);
      },
    });
  }

  const showLabels = (show: boolean) => {
    tree.setLabels(show);
    labelsBtn.setAttribute('aria-pressed', String(show));
  };
  showLabels(getSettings().showLabels);
  const offSettings = onSettings((s) => showLabels(s.showLabels));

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
    keying.reset();
    tape = '';
    strip.clear();
  });

  root.append(
    h(
      'section',
      { class: 'play' },
      h('h1', { class: 'visually-hidden' }, S.play.title),
      h('div', { class: 'play__top' }, strip.el, clearBtn),
      card,
      h(
        'div',
        { class: 'play__side' },
        keyBtn,
        h('div', { class: 'play__row' }, helpBtn, labelsBtn),
        h('p', { class: 'play__hint' }, S.play.hint),
      ),
    ),
  );

  return () => {
    alive = false;
    stopPlayback();
    keying.destroy();
    strip.destroy();
    offSettings();
  };
};
