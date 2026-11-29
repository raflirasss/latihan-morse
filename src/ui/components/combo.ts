/**
 * The combo counter: consecutive right answers. It pops on every hit, makes a
 * bigger fuss at milestones, and visibly drops on a miss.
 */

import { isMilestone } from '../../core/progression';
import { S } from '../../strings';
import { h } from '../dom';
import { motionOK } from '../motion';

export interface Combo {
  el: HTMLElement;
  /** Record an answer. Returns the new combo. */
  hit(correct: boolean): number;
  /** Back to zero, quietly (a new round). */
  reset(): void;
  readonly value: number;
}

export function createCombo(onMilestone?: (n: number) => void): Combo {
  let value = 0;
  const count = h('span', { class: 'combo__count' }, '0');
  // The visible counter stays quiet for screen readers; milestones are announced.
  const announce = h('span', { class: 'visually-hidden', 'aria-live': 'polite' });
  const el = h('p', { class: 'combo', 'data-level': '0' }, h('span', { class: 'combo__word' }, S.combo.word), count, announce);

  const bump = (cls: string) => {
    if (!motionOK()) return;
    el.classList.remove('is-pop', 'is-big', 'is-drop');
    void el.offsetWidth;
    el.classList.add(cls);
  };

  return {
    el,
    get value() {
      return value;
    },
    reset() {
      value = 0;
      count.textContent = '0';
      el.dataset.level = '0';
    },
    hit(correct) {
      const before = value;
      value = correct ? value + 1 : 0;
      count.textContent = String(value);
      // Warmer colour as the run grows: 0, 1-4, 5-9, 10+.
      el.dataset.level = String(value === 0 ? 0 : value < 5 ? 1 : value < 10 ? 2 : 3);
      if (correct && isMilestone(value)) {
        bump('is-big');
        announce.textContent = S.combo.milestone(value);
        onMilestone?.(value);
      } else if (correct) {
        bump('is-pop');
      } else if (before > 0) {
        bump('is-drop');
      }
      return value;
    },
  };
}
