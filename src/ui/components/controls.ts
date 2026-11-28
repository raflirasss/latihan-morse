/** Form controls for the Settings screen: a labelled slider and a labelled switch. */

import { h } from '../dom';

export interface SliderControl {
  el: HTMLElement;
  set(value: number): void;
  setDisabled(disabled: boolean): void;
}

export interface SliderOptions {
  id: string;
  label: string;
  hint?: string;
  min: number;
  max: number;
  step: number;
  value: number;
  format(value: number): string;
  /** Fires continuously while dragging. */
  onInput(value: number): void;
  /** Fires once when the user lets go. */
  onCommit?(value: number): void;
}

export function slider(o: SliderOptions): SliderControl {
  const hintId = `${o.id}-hint`;
  const output = h('output', { class: 'field__value', for: o.id });
  const input = h('input', {
    class: 'range',
    type: 'range',
    id: o.id,
    min: o.min,
    max: o.max,
    step: o.step,
    value: o.value,
    'aria-describedby': o.hint ? hintId : null,
  });

  const paint = (value: number) => {
    const text = o.format(value);
    output.textContent = text;
    input.setAttribute('aria-valuetext', text);
    input.style.setProperty('--fill', `${((value - o.min) / (o.max - o.min)) * 100}%`);
  };
  paint(o.value);

  input.addEventListener('input', () => {
    paint(input.valueAsNumber);
    o.onInput(input.valueAsNumber);
  });
  input.addEventListener('change', () => o.onCommit?.(input.valueAsNumber));

  const el = h(
    'div',
    { class: 'field' },
    h('div', { class: 'field__head' }, h('label', { class: 'field__label', for: o.id }, o.label), output),
    input,
    o.hint ? h('p', { class: 'field__hint', id: hintId }, o.hint) : null,
  );

  return {
    el,
    set(value) {
      if (input.valueAsNumber !== value) input.value = String(value);
      paint(value);
    },
    setDisabled(disabled) {
      input.disabled = disabled;
      el.classList.toggle('is-disabled', disabled);
    },
  };
}

export interface SwitchControl {
  el: HTMLElement;
  set(on: boolean): void;
}

export interface SwitchOptions {
  id: string;
  label: string;
  hint?: string;
  value: boolean;
  onChange(on: boolean): void;
}

export function toggle(o: SwitchOptions): SwitchControl {
  const labelId = `${o.id}-label`;
  const hintId = `${o.id}-hint`;
  const button = h(
    'button',
    {
      class: 'switch',
      type: 'button',
      role: 'switch',
      id: o.id,
      'aria-checked': String(o.value),
      'aria-labelledby': labelId,
      'aria-describedby': o.hint ? hintId : null,
    },
    h('span', { class: 'switch__knob' }),
  );
  button.addEventListener('click', () => o.onChange(button.getAttribute('aria-checked') !== 'true'));

  const el = h(
    'div',
    { class: 'field field--switch' },
    h(
      'div',
      { class: 'field__text' },
      h('span', { class: 'field__label', id: labelId }, o.label),
      o.hint ? h('p', { class: 'field__hint', id: hintId }, o.hint) : null,
    ),
    button,
  );
  // Clicking the words flips the switch too, like a real <label> would.
  el.addEventListener('click', (e) => {
    if (e.target instanceof Node && !button.contains(e.target)) button.click();
  });

  return {
    el,
    set(on) {
      button.setAttribute('aria-checked', String(on));
    },
  };
}
