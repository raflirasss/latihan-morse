/**
 * A letter drill, one question at a time.
 *
 * - Listen: a letter plays on the tree with the names hidden; you name it by
 *   tapping a letter, typing it, or keying it back on the card.
 * - Send: a letter is shown; you key it on the card.
 * - Mixed: either, at random.
 *
 * Questions are picked by weight: shaky letters (from your stats) and the
 * letters being learned right now come up more often.
 */

import { unlockAudio } from '../../audio/context';
import type { Playback } from '../../audio/scheduler';
import { sfx } from '../../audio/sfx';
import { MORSE, branchOf, isLetter, pathTo, type Letter } from '../../core/morse';
import { drillWeight, pickWeighted, scoreAnswer } from '../../core/progression';
import { playbackTiming } from '../../core/settings';
import { recordHeard, weakness } from '../../core/stats';
import { buildTimeline } from '../../core/timeline';
import { getSettings, getStats, updateStats } from '../../storage/store';
import { S } from '../../strings';
import { h } from '../dom';
import type { TreeView } from '../tree/tree';
import { playOnTree } from '../treePlayback';
import type { Card } from './card';

const T = S.drill;

export type DrillMode = 'listen' | 'send' | 'mixed';

export interface DrillOptions {
  tree: TreeView;
  card: Card;
  /** Letters that can be asked. */
  pool: readonly Letter[];
  /** Letters being learned right now; asked more often. */
  fresh: readonly Letter[];
  mode: DrillMode;
  /** Points needed to pass, or null to go on for ever. */
  target: number | null;
  onAnswer?(correct: boolean): void;
  onPass?(): void;
}

export interface Drill {
  el: HTMLElement;
  /** Ask the first question. Call from a user gesture so audio can start. */
  start(): void;
  /** A letter keyed on the card. */
  keyed(letter: Letter): void;
  /** A path keyed that the tree does not have. */
  invalid(): void;
  /** The key went down: stop anything playing so the user can be heard. */
  interrupt(): void;
  destroy(): void;
}

/** Pause after a right answer, and after a wrong one (longer: there is something to see). */
const NEXT_AFTER_RIGHT = 750;
const NEXT_AFTER_WRONG = 2100;

const pretty = (code: string) => code.replace(/\./g, '·').replace(/-/g, '–');

export function createDrill(o: DrillOptions): Drill {
  const { tree, card } = o;
  let kind: 'listen' | 'send' = o.mode === 'send' ? 'send' : 'listen';
  let current: Letter | null = null;
  let last: Letter | undefined;
  /** Waiting for an answer (false while showing feedback). */
  let open = false;
  let points = 0;
  let right = 0;
  let total = 0;
  let playback: Playback | null = null;
  let timer = 0;
  let alive = true;

  // ---- Pieces ----------------------------------------------------------------

  const title = h('h2', { class: 'panel__title' });
  const ask = h('p', { class: 'drill__ask' });
  const target = h('div', { class: 'drill__target', 'aria-hidden': 'true' });
  const feedback = h('p', { class: 'status drill__feedback', role: 'status' });
  const meter = h('div', { class: 'meter', 'aria-hidden': 'true' }, h('span', { class: 'meter__fill' }));
  const meterText = h('p', { class: 'readout' });
  const replay = h('button', { class: 'btn', type: 'button' });
  const choices = h('div', { class: 'choices', role: 'group', 'aria-label': T.choices });
  const choiceBtns = new Map<Letter, HTMLButtonElement>();

  const sorted = [...o.pool].sort();
  for (const letter of sorted) {
    const b = h(
      'button',
      { class: 'choice', type: 'button', 'data-branch': branchOf(MORSE[letter]) },
      letter,
    );
    b.addEventListener('click', () => answerListen(letter));
    choiceBtns.set(letter, b);
    choices.append(b);
  }

  const el = h(
    'div',
    { class: 'stack drill' },
    title,
    ask,
    target,
    h('div', { class: 'row' }, replay),
    choices,
    feedback,
    o.target === null ? meterText : h('div', { class: 'stack stack--tight' }, meter, meterText),
  );

  const paintMeter = () => {
    if (o.target === null) {
      meterText.textContent = total === 0 ? '' : T.tally(right, total);
      return;
    }
    meterText.textContent = T.progress(Math.min(points, o.target), o.target);
    (meter.firstElementChild as HTMLElement).style.width = `${(Math.min(points, o.target) / o.target) * 100}%`;
  };
  paintMeter();

  // ---- Sound -----------------------------------------------------------------

  function stopSound(): void {
    playback?.stop();
    playback = null;
  }

  function playLetter(letter: Letter, labels: boolean): void {
    stopSound();
    tree.setLabels(labels);
    void unlockAudio().then(() => {
      if (!alive) return;
      playback = playOnTree(tree, buildTimeline(letter, playbackTiming(getSettings())), {
        done: () => {
          playback = null;
        },
      });
    });
  }

  // ---- Questions ---------------------------------------------------------------

  function nextQuestion(): void {
    window.clearTimeout(timer);
    stopSound();
    for (const b of choiceBtns.values()) b.classList.remove('is-right', 'is-wrong');
    feedback.textContent = '';
    if (o.mode === 'mixed') kind = Math.random() < 0.5 ? 'listen' : 'send';

    const stats = getStats();
    // No immediate repeats, except with two letters, where that would make the order predictable.
    const avoid = o.pool.length >= 3 ? last : undefined;
    current = pickWeighted(o.pool, (l) => drillWeight(l, o.fresh, (x) => weakness(stats, x)), Math.random, avoid);
    last = current;
    open = true;

    if (kind === 'listen') {
      title.textContent = T.listenTitle;
      ask.textContent = T.listenAsk;
      target.hidden = true;
      choices.hidden = false;
      replay.textContent = T.hear;
      tree.clear();
      playLetter(current, false);
    } else {
      title.textContent = T.sendTitle;
      ask.textContent = T.sendAsk;
      target.hidden = false;
      target.dataset.branch = branchOf(MORSE[current]) ?? '';
      target.replaceChildren(h('span', { class: 'drill__letter' }, current), h('span', { class: 'drill__code' }));
      choices.hidden = true;
      replay.textContent = T.showMe;
      tree.clear();
      tree.setLabels(getSettings().showLabels);
    }
  }

  function settle(correct: boolean): void {
    total++;
    if (correct) right++;
    if (o.target !== null) points = scoreAnswer(points, correct);
    paintMeter();
    o.onAnswer?.(correct);
    if (correct) sfx.chime();
    else card.wrong();

    if (o.target !== null && points >= o.target) {
      open = false;
      timer = window.setTimeout(() => {
        if (alive) o.onPass?.();
      }, NEXT_AFTER_RIGHT);
    }
  }

  function answerListen(letter: Letter): void {
    if (!open || kind !== 'listen' || current === null) return;
    open = false;
    const want = current;
    const correct = letter === want;
    updateStats((s) => recordHeard(s, want, correct));

    // Show where it lives: the whole path, with names.
    stopSound();
    tree.setLabels(true);
    tree.setLit(pathTo(MORSE[want]));
    choiceBtns.get(want)?.classList.add('is-right');
    if (!correct) choiceBtns.get(letter)?.classList.add('is-wrong');
    feedback.textContent = correct ? T.right : T.wasActually(want);

    settle(correct);
    if (o.target !== null && points >= o.target) return;
    if (!correct) {
      // Hear the right one again while its path is lit.
      timer = window.setTimeout(() => playLetter(want, true), 500);
    }
    const wait = correct ? NEXT_AFTER_RIGHT : NEXT_AFTER_WRONG;
    window.setTimeout(() => {
      if (alive && !open && (o.target === null || points < o.target)) nextQuestion();
    }, wait);
  }

  function answerSend(letter: Letter | null): void {
    if (!open || kind !== 'send' || current === null) return;
    const want = current;
    const correct = letter === want;
    if (correct) {
      open = false;
      feedback.textContent = T.right;
      settle(true);
      if (o.target !== null && points >= o.target) return;
      timer = window.setTimeout(() => {
        if (alive) nextQuestion();
      }, NEXT_AFTER_RIGHT);
      return;
    }
    // Wrong: same letter again, now with its code shown as a hint.
    feedback.textContent = letter === null ? T.noBranch : T.keyedInstead(letter, want, pretty(MORSE[want]));
    target.querySelector('.drill__code')!.textContent = pretty(MORSE[want]);
    settle(false);
  }

  replay.addEventListener('click', () => {
    if (current === null) return;
    // In Send, "Show me" plays the target with its name visible: a demonstration.
    playLetter(current, kind === 'send' || !open);
  });

  // Typing a letter answers a Listen question.
  const onKey = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    if (e.target instanceof Element && e.target.closest('input, textarea, select')) return;
    const letter = e.key.toUpperCase();
    if (letter.length === 1 && isLetter(letter) && o.pool.includes(letter)) {
      e.preventDefault();
      answerListen(letter);
    }
  };
  window.addEventListener('keydown', onKey);

  return {
    el,
    start() {
      nextQuestion();
    },
    keyed(letter) {
      if (kind === 'listen') answerListen(letter);
      else answerSend(letter);
    },
    invalid() {
      if (kind === 'send') answerSend(null);
    },
    interrupt: stopSound,
    destroy() {
      alive = false;
      open = false;
      window.clearTimeout(timer);
      stopSound();
      window.removeEventListener('keydown', onKey);
    },
  };
}
