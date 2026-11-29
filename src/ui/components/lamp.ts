/**
 * The lamp: the whole screen goes dark and blinks with the code. A tap
 * anywhere stops it. Used by the translator's screen flash and the SOS egg.
 */

import { h } from '../dom';

export interface Lamp {
  show(): void;
  hide(): void;
  set(on: boolean): void;
  destroy(): void;
}

export function createLamp(label: string, onStop: () => void, variant: 'white' | 'alarm' = 'white'): Lamp {
  const el = h('button', { class: `lamp lamp--${variant}`, type: 'button', hidden: true }, label);
  el.addEventListener('click', onStop);
  // The lamp sits on top of everything, including the key; a press on it must not key.
  el.dataset.noKey = '';
  document.body.append(el);

  const hide = () => {
    el.hidden = true;
    el.classList.remove('is-on');
  };

  return {
    show() {
      el.hidden = false;
      el.focus({ preventScroll: true });
    },
    hide,
    set: (on) => el.classList.toggle('is-on', on),
    destroy() {
      hide();
      el.remove();
    },
  };
}
