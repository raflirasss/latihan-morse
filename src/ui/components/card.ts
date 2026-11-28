/** The card a tree sits on, and its "that path does not exist" shake. */

import { sfx } from '../../audio/sfx';
import { h } from '../dom';
import type { TreeView } from '../tree/tree';

export interface Card {
  el: HTMLElement;
  /** Shake (or blush, with reduced motion) and thud. */
  wrong(): void;
}

/** `still` cards only show playback: they are not a key and let the page scroll under a finger. */
export function createCard(tree: TreeView, options: { still?: boolean } = {}): Card {
  const el = h('div', { class: options.still ? 'card card--still' : 'card' }, tree.el);
  el.addEventListener('animationend', (e) => {
    if (e.target === el) el.classList.remove('is-wrong');
  });
  return {
    el,
    wrong() {
      sfx.oops();
      el.classList.remove('is-wrong');
      void el.offsetWidth; // restart the animation if it is already running
      el.classList.add('is-wrong');
    },
  };
}
