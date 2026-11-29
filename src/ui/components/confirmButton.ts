/**
 * A button for things that cannot be undone. The first press arms it and
 * changes its words to ask again; a second press within a few seconds does it.
 * Left alone, it disarms itself.
 */

import { h } from '../dom';

const ARMED_MS = 4000;

export interface ConfirmButton {
  el: HTMLButtonElement;
  destroy(): void;
}

export function confirmButton(label: string, armedLabel: string, onConfirm: () => void, className = 'btn btn--quiet'): ConfirmButton {
  const el = h('button', { class: className, type: 'button' }, label);
  let timer = 0;

  const disarm = () => {
    window.clearTimeout(timer);
    timer = 0;
    el.textContent = label;
    el.classList.remove('is-armed');
  };

  el.addEventListener('click', () => {
    if (timer === 0) {
      el.textContent = armedLabel;
      el.classList.add('is-armed');
      timer = window.setTimeout(disarm, ARMED_MS);
      return;
    }
    disarm();
    onConfirm();
  });
  el.addEventListener('blur', disarm);

  return { el, destroy: disarm };
}
