/**
 * Learn. Three views on one route:
 *
 * - `#/learn`: the level map, with the tree showing what is open so far.
 * - `#/learn/<n>`: level n. Listen, then Send, and on some levels a secret
 *   message to read before the next branch opens.
 * - `#/learn/practice`: an endless mixed drill over everything open.
 */

import { unlockAudio } from '../../audio/context';
import type { Playback } from '../../audio/scheduler';
import { sfx } from '../../audio/sfx';
import { cleanGuess, grade } from '../../core/daily';
import { CODES, charBranch, letterAt, type Char } from '../../core/morse';
import {
  LEVELS,
  TARGET,
  canPlay,
  lettersThrough,
  lockedCodes,
  poolOf,
  stepsOf,
  type Step,
} from '../../core/progression';
import { learnTiming } from '../../core/settings';
import { recordGuess } from '../../core/stats';
import { buildTimeline } from '../../core/timeline';
import type { Screen } from '../../router';
import { getProgress, getSettings, updateProgress, updateStats } from '../../storage/store';
import { S } from '../../strings';
import { createCard, type Card } from '../components/card';
import { createCombo, type Combo } from '../components/combo';
import { confetti } from '../components/confetti';
import { createDrill, type Drill } from '../components/drill';
import { icon } from '../components/icons';
import { h } from '../dom';
import { createKeying, type Keying } from '../keying';
import { createTree, type TreeView } from '../tree/tree';
import { playOnTree } from '../treePlayback';

const T = S.learn;

/** Everything open once `completed` levels are done: those, plus the next one. */
function openLetters(completed: number): Char[] {
  return lettersThrough(Math.min(completed, LEVELS.length - 1));
}

const letterTiles = (letters: readonly Char[]) =>
  h(
    'span',
    { class: 'mini-tiles' },
    ...letters.map((l) => h('span', { class: 'mini-tile', 'data-branch': charBranch(l) }, l)),
  );

const head = (title: string, lead: string, extra?: Node) =>
  h(
    'header',
    { class: 'page__head' },
    h('div', { class: 'page__title-row' }, h('h1', {}, title), extra ?? null),
    lead ? h('p', {}, lead) : null,
  );

/** A card that is also the key, wired to whatever drill or step is active. */
function keyCard(onLetter: (l: Char) => void, onInvalid: () => void, onPress: () => void): {
  tree: TreeView;
  card: Card;
  keying: Keying;
} {
  const tree = createTree({ labels: getSettings().showLabels });
  const card = createCard(tree);
  const keying = createKeying(tree, {
    onPress,
    onDown: (down) => card.el.classList.toggle('is-down', down),
    onLetter: (letter) => onLetter(letter),
    onInvalid() {
      card.wrong();
      onInvalid();
    },
  });
  keying.addArea(card.el);
  return { tree, card, keying };
}

/** A combo counter whose best run is kept on record. */
function trackCombo(): { combo: Combo; hit(correct: boolean): void } {
  const combo = createCombo();
  return {
    combo,
    hit(correct) {
      const n = combo.hit(correct);
      if (n > getProgress().bestCombo) updateProgress((p) => ({ ...p, bestCombo: n }));
    },
  };
}

// ---- Hub ---------------------------------------------------------------------

function hub(root: HTMLElement): () => void {
  const progress = getProgress();
  const tree = createTree({ labels: getSettings().showLabels });
  const card = createCard(tree, { still: true });
  tree.setLocked(lockedCodes(openLetters(progress.completed)));

  const levels = h(
    'ol',
    { class: 'levels' },
    ...LEVELS.map((level, i) => {
      const state = i < progress.completed ? 'done' : i === progress.completed ? 'next' : 'locked';
      const label = state === 'done' ? T.done : state === 'next' ? T.next : T.locked;
      return h(
        'li',
        { class: `level level--${state}` },
        h(
          'div',
          { class: 'level__text' },
          h('span', { class: 'level__name' }, T.level(i + 1)),
          letterTiles(level.letters),
          h('span', { class: 'level__state' }, label, level.message ? ` · ${T.secret}` : ''),
        ),
        state === 'locked'
          ? h('span', { class: 'level__lock', 'aria-hidden': 'true' })
          : h(
              'a',
              { class: `btn ${state === 'next' ? 'btn--go' : ''}`, href: `#/learn/${i + 1}` },
              state === 'next' ? T.start : T.again,
            ),
      );
    }),
  );

  const best = progress.bestCombo > 0 ? h('p', { class: 'chip' }, S.combo.best(progress.bestCombo)) : undefined;

  root.append(
    h(
      'div',
      { class: 'duo' },
      h('div', { class: 'duo__head' }, head(T.title, T.lead, best)),
      card.el,
      h(
        'div',
        { class: 'duo__side stack' },
        h('section', { class: 'panel' }, h('h2', { class: 'panel__title' }, T.levels), levels),
        h(
          'section',
          { class: 'panel' },
          h('h2', { class: 'panel__title' }, T.practiceTitle),
          h('p', { class: 'panel__lead' }, T.practiceLead),
          h('a', { class: 'btn', href: '#/learn/practice' }, T.practiceGo),
        ),
        h(
          'section',
          { class: 'panel' },
          h('h2', { class: 'panel__title' }, T.challengeTitle),
          h('p', { class: 'panel__lead' }, T.challengeLead),
          progress.challengeBest > 0 ? h('p', { class: 'readout' }, T.challengeBest(progress.challengeBest)) : null,
          h('a', { class: 'btn', href: '#/challenge' }, T.challengeGo),
        ),
        h(
          'section',
          { class: 'panel' },
          h('h2', { class: 'panel__title' }, T.speedTitle),
          h('p', { class: 'panel__lead' }, T.speedLead),
          progress.speedBest10 > 0 ? h('p', { class: 'readout' }, T.speedBest((progress.speedBest10 / 10).toFixed(1))) : null,
          h('a', { class: 'btn', href: '#/speed' }, T.speedGo),
        ),
      ),
    ),
  );
  return () => {};
}

// ---- Secret message step -------------------------------------------------------

function messageStep(tree: TreeView, card: Card, message: string, onPass: () => void) {
  let playback: Playback | null = null;
  let played = false;
  let alive = true;
  const letters = message.replace(/ /g, '');

  const playBtn = h('button', { class: 'btn btn--go', type: 'button' });
  const show = (on: boolean) =>
    playBtn.replaceChildren(icon(on ? 'stop' : 'play'), on ? T.stop : played ? T.messageAgain : T.messagePlay);
  show(false);
  const stop = () => {
    playback?.stop();
    playback = null;
    show(false);
  };
  playBtn.addEventListener('click', () => {
    if (playback) {
      stop();
      return;
    }
    void unlockAudio().then(() => {
      if (!alive) return;
      played = true;
      show(true);
      tree.setLabels(false);
      playback = playOnTree(tree, buildTimeline(message, learnTiming(getSettings())), {
        done() {
          playback = null;
          show(false);
        },
      });
    });
  });

  const input = h('input', {
    class: 'input input--guess',
    id: 'learn-message',
    type: 'text',
    maxlength: 80,
    autocomplete: 'off',
    autocapitalize: 'characters',
    spellcheck: 'false',
  });
  const marks = h('div', { class: 'board__row', 'aria-hidden': 'true' });
  const feedback = h('p', { class: 'status', role: 'status' });
  const form = h(
    'form',
    { class: 'stack', novalidate: true },
    h('div', { class: 'field' }, h('label', { class: 'field__label', for: 'learn-message' }, T.messageGuess), input),
    h('div', { class: 'row' }, h('button', { class: 'btn', type: 'submit' }, T.messageCheck)),
    marks,
    feedback,
  );
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const guess = cleanGuess(input.value);
    if (guess === '') return;
    updateStats((s) => recordGuess(s, guess, letters));
    if (guess === letters) {
      stop();
      sfx.chime();
      onPass();
      return;
    }
    card.wrong();
    feedback.textContent = T.messageWrong;
    marks.replaceChildren(
      ...grade(guess, letters).map((m, i) =>
        h('span', { class: `slot slot--${m}` }, guess[i] ?? '', h('span', { class: 'slot__mark' }, m === 'hit' ? '●' : '▬')),
      ),
    );
  });

  return {
    el: h(
      'div',
      { class: 'stack' },
      h('h2', { class: 'panel__title' }, T.messageTitle),
      h('p', { class: 'panel__lead' }, T.messageLead),
      h('p', { class: 'readout' }, S.challenge.letters(letters.length)),
      h('div', { class: 'row' }, playBtn),
      form,
    ),
    /** Keyed letters land in the answer box. */
    keyed(letter: Char) {
      input.value = cleanGuess(input.value) + letter;
    },
    interrupt: stop,
    destroy() {
      alive = false;
      stop();
    },
  };
}

// ---- A level ---------------------------------------------------------------------

function level(root: HTMLElement, index: number): () => void {
  const def = LEVELS[index]!;
  const steps = stepsOf(index);
  /** The tree shows everything learned; the drills ask this level's own group. */
  const pool = lettersThrough(index);
  const asked = poolOf(index);
  const { combo, hit } = trackCombo();

  /** Whatever currently owns the key: a drill or the message step. */
  let active: { keyed(l: Char): void; invalid?(): void; interrupt(): void; destroy(): void } | null = null;
  const { tree, card, keying } = keyCard(
    (l) => active?.keyed(l),
    () => active?.invalid?.(),
    () => active?.interrupt(),
  );
  tree.setLocked(lockedCodes(pool));

  const stepNames: Record<Step, string> = { listen: T.stepListen, send: T.stepSend, message: T.stepMessage };
  const stepEls = steps.map((s) => h('li', { class: 'steps__item' }, stepNames[s]));
  const stepList = h('ol', { class: 'steps', 'aria-label': T.steps }, ...stepEls);
  const body = h('div', { class: 'stack' });
  const panel = h('section', { class: 'panel duo__side' }, stepList, body);

  const parents = [...new Set(def.letters.map((l) => letterAt(CODES[l].slice(0, -1))).filter((p) => p !== null))];

  function run(stepIndex: number): void {
    active?.destroy();
    active = null;
    keying.reset();
    stepEls.forEach((el, i) => {
      el.classList.toggle('is-done', i < stepIndex);
      el.classList.toggle('is-now', i === stepIndex);
      if (i === stepIndex) el.setAttribute('aria-current', 'step');
      else el.removeAttribute('aria-current');
    });
    if (stepIndex >= steps.length) {
      finish();
      return;
    }

    const step = steps[stepIndex]!;
    if (step === 'message') {
      const m = messageStep(tree, card, def.message!, () => run(stepIndex + 1));
      active = m;
      body.replaceChildren(m.el);
      return;
    }
    const drill: Drill = createDrill({
      tree,
      card,
      pool: asked,
      fresh: def.letters,
      mode: step,
      target: TARGET[step],
      onAnswer: hit,
      onPass: () => run(stepIndex + 1),
    });
    active = drill;
    body.replaceChildren(drill.el);
    drill.start();
  }

  function finish(): void {
    const firstTime = index >= getProgress().completed;
    updateProgress((p) => ({ ...p, completed: Math.max(p.completed, index + 1) }));
    tree.setLabels(getSettings().showLabels);
    tree.clear();

    const next = LEVELS[index + 1];
    // The next branch pops open on the tree.
    if (next) tree.setLocked(lockedCodes(lettersThrough(index + 1)));

    body.replaceChildren(
      h(
        'div',
        { class: 'stack reveal reveal--solved', tabindex: -1 },
        h('p', { class: 'reveal__verdict' }, firstTime ? T.levelUp : T.levelDone),
        next ? h('p', {}, T.opened(next.letters.join(' '))) : h('p', {}, T.allDone),
        h(
          'div',
          { class: 'row' },
          next ? h('a', { class: 'btn btn--go', href: `#/learn/${index + 2}` }, T.nextLevel) : null,
          h('a', { class: 'btn', href: '#/learn' }, T.back),
        ),
      ),
    );
    (body.firstElementChild as HTMLElement).focus({ preventScroll: true });
    sfx.chime();
    if (firstTime) confetti(card.el.getBoundingClientRect());
  }

  // Intro: a gesture is needed before the first sound anyway.
  const startBtn = h('button', { class: 'btn btn--go', type: 'button' }, icon('play'), T.start);
  startBtn.addEventListener('click', () => run(0));
  body.append(
    h('h2', { class: 'panel__title' }, T.newLetters),
    letterTiles(def.letters),
    h(
      'p',
      {},
      def.group === 'numbers'
        ? T.introNumbers(def.letters.join(' '))
        : def.group === 'signs'
          ? T.introSigns(def.letters.join(' '))
          : index === 0
            ? T.introFirst
            : T.intro(def.letters.join(' '), parents.join(' and ')),
    ),
    h('p', { class: 'field__hint' }, T.introGo),
    h('div', { class: 'row' }, startBtn),
  );
  stepEls[0]?.classList.add('is-now');

  // While on the intro, show where the new letters are.
  tree.setLit(def.letters.map((l) => CODES[l]));

  root.append(
    h(
      'div',
      { class: 'duo' },
      h(
        'div',
        { class: 'duo__head' },
        head(T.level(index + 1), '', combo.el),
        h('a', { class: 'back-link', href: '#/learn' }, T.back),
      ),
      card.el,
      panel,
    ),
  );

  return () => {
    active?.destroy();
    keying.destroy();
  };
}

// ---- Mixed practice --------------------------------------------------------------

function practice(root: HTMLElement): () => void {
  const pool = openLetters(getProgress().completed);
  const { combo, hit } = trackCombo();
  let drill: Drill | null = null;
  const { tree, card, keying } = keyCard(
    (l) => drill?.keyed(l),
    () => drill?.invalid(),
    () => drill?.interrupt(),
  );
  tree.setLocked(lockedCodes(pool));

  drill = createDrill({
    tree,
    card,
    pool,
    fresh: [],
    mode: 'mixed',
    target: null,
    onAnswer: hit,
  });

  const startBtn = h('button', { class: 'btn btn--go', type: 'button' }, icon('play'), T.start);
  const body = h('div', { class: 'stack' }, h('p', { class: 'panel__lead' }, T.practiceLead), h('div', { class: 'row' }, startBtn));
  startBtn.addEventListener('click', () => {
    body.replaceChildren(drill!.el);
    drill!.start();
  });

  root.append(
    h(
      'div',
      { class: 'duo' },
      h(
        'div',
        { class: 'duo__head' },
        head(T.practiceHeading, '', combo.el),
        h('a', { class: 'back-link', href: '#/learn' }, T.back),
      ),
      card.el,
      h('section', { class: 'panel duo__side' }, body),
    ),
  );

  return () => {
    drill?.destroy();
    keying.destroy();
  };
}

export const learnScreen: Screen = (root, params) => {
  const which = params[0];
  if (which === undefined) return hub(root);
  if (which === 'practice') return practice(root);
  const n = Number(which) - 1;
  if (!canPlay(n, getProgress().completed)) {
    location.replace('#/learn');
    return () => {};
  }
  return level(root, n);
};
