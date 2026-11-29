/**
 * Challenge mode: sixty seconds, the whole alphabet. A word plays on the tree
 * (names hidden); type it or key it. Right answers score word length times a
 * combo multiplier; a miss or a skip resets the multiplier. Personal best is
 * kept.
 */

import { unlockAudio } from '../../audio/context';
import type { Playback } from '../../audio/scheduler';
import { sfx } from '../../audio/sfx';
import { ROUND_MS, isNewBest, multiplier, pickWord, wordPoints } from '../../core/challenge';
import { cleanGuess, grade, localDay, wordForDay } from '../../core/daily';
import { isLetter } from '../../core/morse';
import { playbackTiming } from '../../core/settings';
import { recordGuess, weakness } from '../../core/stats';
import { buildTimeline } from '../../core/timeline';
import type { Screen } from '../../router';
import { getProgress, getSettings, getStats, updateProgress, updateStats } from '../../storage/store';
import { S } from '../../strings';
import { createCard } from '../components/card';
import { createCombo } from '../components/combo';
import { icon } from '../components/icons';
import { h } from '../dom';
import { createKeying } from '../keying';
import { createTree } from '../tree/tree';
import { playOnTree } from '../treePlayback';

const T = S.challenge;

export const challengeScreen: Screen = (root) => {
  const tree = createTree({ labels: false });
  const card = createCard(tree);
  const combo = createCombo();
  // Today's daily word never shows up here, so the challenge cannot spoil it.
  const dailyWord = wordForDay(localDay(new Date()));

  let state: 'ready' | 'running' | 'over' = 'ready';
  let word = '';
  let used = new Set<string>();
  let score = 0;
  let solved = 0;
  let endsAt = 0;
  let frame = 0;
  let playback: Playback | null = null;
  let alive = true;

  // ---- Pieces ------------------------------------------------------------------

  const clock = h('span', { class: 'hud__value' });
  const clockBar = h('span', { class: 'meter__fill' });
  const scoreEl = h('span', { class: 'hud__value' }, '0');
  const multEl = h('span', { class: 'hud__mult' });
  const hud = h(
    'div',
    { class: 'hud' },
    h('div', { class: 'hud__item' }, h('span', { class: 'hud__label' }, T.time), clock),
    h('div', { class: 'hud__item' }, h('span', { class: 'hud__label' }, T.score), scoreEl, multEl),
    h('div', { class: 'meter meter--time', 'aria-hidden': 'true' }, clockBar),
  );

  const lengthHint = h('p', { class: 'readout' });
  const input = h('input', {
    class: 'input input--guess',
    id: 'challenge-guess',
    type: 'text',
    maxlength: 12,
    autocomplete: 'off',
    autocapitalize: 'characters',
    spellcheck: 'false',
    enterkeyhint: 'go',
    'aria-describedby': 'challenge-hint',
  });
  const marks = h('div', { class: 'board__row', 'aria-hidden': 'true' });
  const feedback = h('p', { class: 'status', role: 'status' });
  const replayBtn = h('button', { class: 'btn', type: 'button' }, icon('play'), T.replay);
  const skipBtn = h('button', { class: 'btn btn--quiet', type: 'button' }, T.skip);
  const form = h(
    'form',
    { class: 'stack', novalidate: true },
    lengthHint,
    h('div', { class: 'field' }, h('label', { class: 'field__label', for: 'challenge-guess' }, T.guess), input),
    h('p', { class: 'field__hint', id: 'challenge-hint' }, T.hint),
    h('div', { class: 'row' }, h('button', { class: 'btn btn--go', type: 'submit' }, T.check), replayBtn, skipBtn),
    marks,
    feedback,
  );
  const running = h('div', { class: 'stack', hidden: true }, hud, form);

  const bestLine = h('p', { class: 'readout' });
  const startBtn = h('button', { class: 'btn btn--go', type: 'button' }, icon('play'), T.start);
  const ready = h('div', { class: 'stack' }, h('p', {}, T.lead), bestLine, h('div', { class: 'row' }, startBtn));

  const overVerdict = h('p', { class: 'reveal__verdict' });
  const overLine = h('p', {});
  const overBest = h('p', { class: 'readout' });
  const againBtn = h('button', { class: 'btn btn--go', type: 'button' }, T.again);
  const over = h(
    'div',
    { class: 'stack reveal', hidden: true, tabindex: -1 },
    overVerdict,
    overLine,
    overBest,
    h('div', { class: 'row' }, againBtn, h('a', { class: 'btn', href: '#/learn' }, T.back)),
  );

  const paintBest = () => {
    const best = getProgress().challengeBest;
    bestLine.textContent = best > 0 ? T.best(best) : '';
  };
  paintBest();

  // ---- Round -------------------------------------------------------------------

  function stopSound(): void {
    playback?.stop();
    playback = null;
  }

  function play(): void {
    stopSound();
    void unlockAudio().then(() => {
      if (!alive || state !== 'running') return;
      playback = playOnTree(tree, buildTimeline(word, playbackTiming(getSettings())), {
        done: () => {
          playback = null;
        },
      });
    });
  }

  function nextWord(): void {
    const stats = getStats();
    word = pickWord(used, (l) => (isLetter(l) ? weakness(stats, l) : 1), Math.random, dailyWord);
    used.add(word);
    input.value = '';
    marks.replaceChildren();
    lengthHint.textContent = T.letters(word.length);
    play();
  }

  const paintScore = () => {
    scoreEl.textContent = String(score);
    multEl.textContent = T.multiplier(multiplier(combo.value));
  };

  function tick(now: number): void {
    frame = 0;
    if (state !== 'running') return;
    const left = Math.max(0, endsAt - now);
    clock.textContent = T.seconds(Math.ceil(left / 1000));
    clockBar.style.width = `${(left / ROUND_MS) * 100}%`;
    hud.classList.toggle('is-hurry', left < 10_000);
    if (left <= 0) {
      end();
      return;
    }
    frame = requestAnimationFrame(tick);
  }

  function begin(): void {
    state = 'running';
    used = new Set();
    score = 0;
    solved = 0;
    combo.reset();
    paintScore();
    feedback.textContent = '';
    ready.hidden = true;
    over.hidden = true;
    running.hidden = false;
    endsAt = performance.now() + ROUND_MS;
    frame = requestAnimationFrame(tick);
    nextWord();
    input.focus({ preventScroll: true });
  }

  function end(): void {
    state = 'over';
    stopSound();
    keying.reset();
    tree.clear();
    if (frame) cancelAnimationFrame(frame);
    frame = 0;

    const before = getProgress().challengeBest;
    const best = isNewBest(score, before);
    updateProgress((p) => ({
      ...p,
      challengePlayed: p.challengePlayed + 1,
      challengeBest: Math.max(p.challengeBest, score),
    }));
    overVerdict.textContent = best ? T.newBest : T.over;
    over.classList.toggle('reveal--solved', best);
    overLine.textContent = T.result(score, solved);
    overBest.textContent = best ? '' : T.toBeat(before);
    running.hidden = true;
    over.hidden = false;
    over.focus({ preventScroll: true });
    if (best) sfx.chime();
    paintBest();
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (state !== 'running') return;
    const guess = cleanGuess(input.value);
    if (guess === '') return;
    updateStats((s) => recordGuess(s, guess, word));
    if (guess === word) {
      const gained = wordPoints(word, combo.value);
      score += gained;
      solved++;
      combo.hit(true);
      paintScore();
      feedback.textContent = T.plus(gained);
      sfx.chime();
      nextWord();
      return;
    }
    combo.hit(false);
    paintScore();
    card.wrong();
    feedback.textContent = T.wrong;
    marks.replaceChildren(
      ...grade(guess, word).map((m, i) =>
        h('span', { class: `slot slot--${m}` }, guess[i] ?? '', h('span', { class: 'slot__mark' }, m === 'hit' ? '●' : '▬')),
      ),
    );
    input.select();
  });

  replayBtn.addEventListener('click', play);
  skipBtn.addEventListener('click', () => {
    if (state !== 'running') return;
    combo.hit(false);
    paintScore();
    feedback.textContent = '';
    nextWord();
  });
  startBtn.addEventListener('click', begin);
  againBtn.addEventListener('click', begin);

  // ---- The card as a key ---------------------------------------------------------

  const keying = createKeying(tree, {
    onPress: stopSound,
    onDown: (down) => card.el.classList.toggle('is-down', down),
    onLetter(letter) {
      if (state !== 'running') return;
      input.value = (cleanGuess(input.value) + letter).slice(0, 12);
    },
    onInvalid: () => card.wrong(),
  });
  keying.addArea(card.el);

  root.append(
    h(
      'div',
      { class: 'duo' },
      h(
        'div',
        { class: 'duo__head' },
        h(
          'header',
          { class: 'page__head' },
          h('div', { class: 'page__title-row' }, h('h1', {}, T.title), combo.el),
        ),
        h('a', { class: 'back-link', href: '#/learn' }, S.learn.back),
      ),
      card.el,
      h('section', { class: 'panel duo__side' }, ready, running, over),
    ),
  );

  return () => {
    alive = false;
    state = 'over';
    stopSound();
    if (frame) cancelAnimationFrame(frame);
    keying.destroy();
  };
};
