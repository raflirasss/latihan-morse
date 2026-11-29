/**
 * The daily challenge. Today's word plays on the tree (letters hidden), and
 * you have five tries to name it, typed or keyed on the card. Each try is
 * marked letter by letter; the result can be shared without spoiling it.
 */

import { unlockAudio } from '../../audio/context';
import type { Playback } from '../../audio/scheduler';
import { sfx } from '../../audio/sfx';
import {
  DAILY_ATTEMPTS,
  cleanGuess,
  grade,
  isFinished,
  isSolved,
  clockText,
  localDay,
  msUntilNextDay,
  puzzleNumber,
  recordDay,
  shareText,
  streakOn,
  wordForRound,
  type DailyRound,
} from '../../core/daily';
import { LIMITS, playbackTiming } from '../../core/settings';
import { recordGuess } from '../../core/stats';
import { buildTimeline } from '../../core/timeline';
import type { Screen } from '../../router';
import { getDaily, getSettings, nextRound, onSettings, retryRound, setDaily, updateStats } from '../../storage/store';
import { S } from '../../strings';
import { createCard } from '../components/card';
import { confetti } from '../components/confetti';
import { confirmButton } from '../components/confirmButton';
import { slider } from '../components/controls';
import { icon } from '../components/icons';
import { h } from '../dom';
import { createKeying } from '../keying';
import { canShare, shareOrCopy } from '../share';
import { createTree } from '../tree/tree';
import { playOnTree } from '../treePlayback';

const T = S.daily;

export const dailyScreen: Screen = (root) => {
  const today = localDay(new Date());
  const number = puzzleNumber(today);

  // Guesses from an earlier day are history; today starts clean, on the real daily.
  let saved = getDaily();
  if (saved.day !== today) {
    saved = { ...saved, day: today, guesses: [], round: 0, helped: false };
    setDaily(saved);
  }
  /** 0 is the real daily; 1, 2, ... are extra words asked for with "New word". */
  const extra = saved.round;
  const answer = wordForRound(today, extra);
  let guesses = [...saved.guesses];
  /** The letters have been shown this round: it is practice, and does not count. */
  let helped = saved.helped;
  const round = (): DailyRound => ({ guesses, answer });

  const tree = createTree({ labels: false });
  const card = createCard(tree);
  let wpm = getSettings().wpm;
  let playback: Playback | null = null;
  let played = false;
  let alive = true;

  // ---- Playback --------------------------------------------------------------

  const playBtn = h('button', { class: 'btn btn--go', type: 'button' });
  const showPlaying = (on: boolean) => {
    playBtn.replaceChildren(icon(on ? 'stop' : 'play'), on ? T.stop : played ? T.again : T.play);
  };
  showPlaying(false);

  function stop(): void {
    if (!playback) return;
    playback.stop();
    playback = null;
    showPlaying(false);
  }
  playBtn.addEventListener('click', () => {
    if (playback) {
      stop();
      return;
    }
    void unlockAudio().then(() => {
      if (!alive || playback) return;
      keying.reset();
      played = true;
      showPlaying(true);
      playback = playOnTree(tree, buildTimeline(answer, playbackTiming(getSettings(), wpm)), {
        done() {
          playback = null;
          showPlaying(false);
        },
      });
    });
  });

  // Show the letters on the tree: a crutch for beginners. Using it makes the
  // round practice, which then has to be done again without it to count.
  let showing = false;
  const lettersBtn = h(
    'button',
    { class: 'btn btn--toggle', type: 'button', 'aria-pressed': 'false' },
    T.showLetters,
  );
  const helpedNote = h('p', { class: 'field__hint daily__helped', role: 'status' }, T.helpedNote);
  lettersBtn.addEventListener('click', () => {
    showing = !showing;
    lettersBtn.setAttribute('aria-pressed', String(showing));
    tree.setLabels(showing);
    if (showing && !helped) {
      helped = true;
      setDaily({ ...getDaily(), day: today, helped: true });
    }
    helpedNote.hidden = !helped;
  });

  const practiceText = h('p', { class: 'reveal__verdict' });
  const retryBtn = h('button', { class: 'btn btn--go', type: 'button' }, T.retry);
  const practice = h(
    'div',
    { class: 'stack reveal', hidden: true, tabindex: -1 },
    practiceText,
    h('div', { class: 'row' }, retryBtn),
  );

  const speed = slider({
    id: 'daily-speed',
    label: T.speed,
    ...LIMITS.wpm,
    value: wpm,
    format: S.settings.wpm,
    onInput(value) {
      wpm = value;
      stop();
    },
  });

  // ---- The board -------------------------------------------------------------

  const board = h('div', { class: 'board', role: 'list', 'aria-label': T.board });
  const live = h('div', { class: 'board__row board__row--live', 'aria-hidden': 'true' });

  function row(guess: string): HTMLElement {
    const marks = grade(guess, answer);
    const label = T.rowLabel(guess, marks.map((m) => (m === 'hit' ? T.hit : T.miss)).join(', '));
    return h(
      'div',
      { class: 'board__row', role: 'listitem', 'aria-label': label },
      ...Array.from(answer, (_, i) =>
        h(
          'span',
          { class: `slot slot--${marks[i]}`, 'aria-hidden': 'true' },
          guess[i] ?? '',
          h('span', { class: 'slot__mark' }, marks[i] === 'hit' ? '●' : '▬'),
        ),
      ),
    );
  }

  const paintLive = () => {
    const typed = cleanGuess(input.value).slice(0, answer.length);
    live.replaceChildren(
      ...Array.from(answer, (_, i) => h('span', { class: typed[i] ? 'slot slot--typed' : 'slot' }, typed[i] ?? '')),
    );
  };

  // ---- Guessing --------------------------------------------------------------

  const input = h('input', {
    class: 'input input--guess',
    id: 'daily-guess',
    type: 'text',
    maxlength: answer.length + 4,
    autocomplete: 'off',
    autocapitalize: 'characters',
    spellcheck: 'false',
    enterkeyhint: 'done',
    'aria-describedby': 'daily-guess-hint',
  });
  const backspace = h(
    'button',
    { class: 'btn btn--icon', type: 'button', 'aria-label': T.backspace },
    icon('clear'),
  );
  const feedback = h('p', { class: 'status', role: 'status' });
  const form = h(
    'form',
    { class: 'stack', novalidate: true },
    h(
      'div',
      { class: 'field' },
      h('label', { class: 'field__label', for: 'daily-guess' }, T.guess),
      h('div', { class: 'row row--nowrap' }, input, backspace),
      h('p', { class: 'field__hint', id: 'daily-guess-hint' }, T.guessHint(answer.length)),
    ),
    h('div', { class: 'row' }, h('button', { class: 'btn', type: 'submit' }, T.check)),
    feedback,
  );

  input.addEventListener('input', paintLive);
  backspace.addEventListener('click', () => {
    input.value = cleanGuess(input.value).slice(0, -1);
    paintLive();
  });

  // ---- The end ---------------------------------------------------------------

  const verdict = h('p', { class: 'reveal__verdict' });
  const answerTiles = h('div', { class: 'reveal__tiles' });
  const shareBtn = h('button', { class: 'btn btn--go', type: 'button' }, canShare() ? T.share : T.copy);
  const shareStatus = h('p', { class: 'status', role: 'status' });
  const record = h('p', { class: 'readout' });
  // A live countdown to midnight; when it runs out, the screen redraws on the new day.
  const nextWord = h('p', { class: 'field__hint', 'aria-live': 'off' });
  let countdown = 0;
  const tickCountdown = () => {
    const left = msUntilNextDay(new Date());
    nextWord.textContent = T.nextIn(clockText(left));
    if (left <= 0 || localDay(new Date()) !== today) {
      window.clearInterval(countdown);
      cleanup();
      root.replaceChildren();
      cleanup = dailyScreen(root, []);
    }
  };
  const done = h(
    'div',
    { class: 'stack reveal', hidden: true, tabindex: -1 },
    verdict,
    answerTiles,
    h('div', { class: 'row' }, shareBtn),
    shareStatus,
    nextWord,
    record,
  );

  shareBtn.addEventListener('click', () => {
    const text = shareText(number, round(), extra);
    const url = `${location.href.split('#')[0]}#/daily`;
    void shareOrCopy({ title: T.shareTitle, text, url }, `${text}\n${url}`).then((outcome) => {
      if (outcome === 'shared') shareStatus.textContent = T.shared;
      else if (outcome === 'copied') shareStatus.textContent = T.copied;
      else if (outcome === 'failed') shareStatus.textContent = T.copyFailed;
    });
  });

  const streakChip = h('p', { class: 'chip' });
  const paintStreak = () => {
    const d = getDaily();
    streakChip.textContent = T.streak(streakOn(d.streak, today), d.streak.best);
    record.textContent = T.record(d.played, d.won);
  };

  /** A practice (helped) round is over: nothing counts; offer a clean retry. */
  function showPractice(celebrate: boolean): void {
    stop();
    keying.reset();
    const solved = isSolved(round());
    form.hidden = true;
    live.hidden = true;
    lettersBtn.disabled = true;
    practice.hidden = false;
    practiceText.textContent = solved ? T.helpedSolved : T.helpedFailed;
    if (celebrate) {
      practice.focus({ preventScroll: true });
      if (solved) sfx.chime();
      else sfx.oops();
    }
  }

  function showEnd(celebrate: boolean): void {
    lettersBtn.disabled = true;
    stop();
    keying.reset();
    const solved = isSolved(round());
    verdict.textContent = solved ? T.solved(guesses.indexOf(answer) + 1) : T.failed;
    done.classList.toggle('reveal--solved', solved);
    answerTiles.replaceChildren(...Array.from(answer, (ch) => h('span', { class: 'slot slot--hit' }, ch)));
    form.hidden = true;
    live.hidden = true;
    done.hidden = false;
    // The round is over: the letters can come back.
    tree.setLabels(getSettings().showLabels);
    paintStreak();
    if (countdown === 0) {
      tickCountdown();
      countdown = window.setInterval(tickCountdown, 1000);
    }
    if (celebrate) {
      done.focus({ preventScroll: true });
      if (solved) {
        sfx.chime();
        // Confetti is for the real daily; an extra word gets the chime only.
        if (extra === 0) confetti(card.el.getBoundingClientRect());
      }
    }
  }

  function submit(): void {
    const guess = cleanGuess(input.value);
    if (guess.length !== answer.length) {
      feedback.textContent = T.tooShort(guess.length, answer.length);
      return;
    }
    if (guesses.includes(guess)) {
      feedback.textContent = T.already;
      return;
    }

    guesses = [...guesses, guess];
    // With the letters showing it was read, not heard: leave the hearing stats alone.
    if (!helped) updateStats((stats) => recordGuess(stats, guess, answer));
    const finished = isFinished(round());
    const d = getDaily();
    setDaily({
      ...d,
      day: today,
      guesses,
      // Only the real daily counts; extra words are just for fun.
      ...(finished && extra === 0 && !helped && {
        streak: recordDay(d.streak, today, isSolved(round())),
        played: d.played + 1,
        won: d.won + (isSolved(round()) ? 1 : 0),
      }),
    });

    board.insertBefore(row(guess), live);
    input.value = '';
    paintLive();

    if (finished && helped) {
      showPractice(true);
      return;
    }
    if (finished) {
      if (!isSolved(round())) sfx.oops();
      showEnd(true);
      return;
    }
    feedback.textContent = T.wrong(DAILY_ATTEMPTS - guesses.length);
    card.wrong();
  }
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    submit();
  });

  // ---- The card as a key -----------------------------------------------------

  const keying = createKeying(tree, {
    onPress: stop,
    onDown: (down) => card.el.classList.toggle('is-down', down),
    onLetter(letter) {
      if (isFinished(round())) return;
      const typed = cleanGuess(input.value);
      if (typed.length < answer.length) {
        input.value = typed + letter;
        paintLive();
      }
    },
    onInvalid: () => card.wrong(),
  });
  keying.addArea(card.el);

  const offSettings = onSettings((s) => {
    if (isFinished(round())) tree.setLabels(s.showLabels);
  });

  // ---- Page ------------------------------------------------------------------

  for (const guess of guesses) board.append(row(guess));
  board.append(live);
  paintLive();
  paintStreak();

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
          h('div', { class: 'page__title-row' }, h('h1', {}, extra > 0 ? T.titleExtra(number, extra) : T.title(number)), streakChip),
          h('p', {}, extra > 0 ? T.leadExtra : T.lead),
        ),
      ),
      card.el,
      h(
        'section',
        { class: 'panel duo__side' },
        h('p', { class: 'readout' }, T.letters(answer.length)),
        h('div', { class: 'row' }, playBtn, lettersBtn),
        helpedNote,
        speed.el,
        board,
        form,
        practice,
        done,
      ),
    ),
  );

  if (isFinished(round())) {
    if (helped) showPractice(false);
    else showEnd(false);
  }
  helpedNote.hidden = !helped;

  /** What the router calls on leaving. Replaced when the screen redraws itself after a reset. */
  let cleanup = () => {
    window.clearInterval(countdown);
    alive = false;
    stop();
    keying.destroy();
    offSettings();
    reset.destroy();
  };
  retryBtn.addEventListener('click', () => {
    setDaily(retryRound(getDaily(), today));
    cleanup();
    root.replaceChildren();
    cleanup = dailyScreen(root, []);
  });

  const reset = confirmButton(T.reset, T.resetArmed, () => {
    setDaily(nextRound(getDaily(), today));
    cleanup();
    root.replaceChildren();
    cleanup = dailyScreen(root, []);
  });
  const resetBox = h(
    'div',
    { class: 'stack stack--tight daily__reset' },
    reset.el,
    h('p', { class: 'field__hint' }, T.resetNote),
  );
  // Only worth offering once there is something to reset.
  resetBox.hidden = guesses.length === 0;
  board.closest('.panel')?.append(resetBox);
  form.addEventListener('submit', () => {
    resetBox.hidden = guesses.length === 0;
  });

  return () => cleanup();
};
