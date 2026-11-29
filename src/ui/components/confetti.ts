/**
 * Confetti for the big moments only (a solved daily, later a level up). The
 * pieces are dots and dashes in the branch colours, of course.
 */

import { motionOK } from '../motion';

const COLOURS = ['i', 'a', 'n', 'm', 'e', 't'] as const;

export function confetti(from: DOMRect | null = null, count = 46): void {
  if (!motionOK() || typeof document.body.animate !== 'function') return;

  const originX = from ? from.left + from.width / 2 : window.innerWidth / 2;
  const originY = from ? from.top + from.height / 3 : window.innerHeight / 3;

  for (let i = 0; i < count; i++) {
    const dah = i % 3 === 0;
    const piece = document.createElement('span');
    piece.className = `confetti ${dah ? 'confetti--dah' : 'confetti--dit'}`;
    piece.dataset.branch = COLOURS[i % COLOURS.length]!;
    piece.setAttribute('aria-hidden', 'true');
    piece.style.left = `${originX}px`;
    piece.style.top = `${originY}px`;
    document.body.append(piece);

    const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.3;
    const speed = 260 + Math.random() * 320;
    const dx = Math.cos(angle) * speed;
    const peak = Math.sin(angle) * speed;
    const fall = window.innerHeight * (0.5 + Math.random() * 0.4);
    const spin = (Math.random() - 0.5) * 900;

    const flight = piece.animate(
      [
        { transform: 'translate(0, 0) rotate(0deg)', opacity: 1 },
        { transform: `translate(${dx * 0.7}px, ${peak}px) rotate(${spin * 0.4}deg)`, opacity: 1, offset: 0.35 },
        { transform: `translate(${dx}px, ${peak + fall}px) rotate(${spin}deg)`, opacity: 0 },
      ],
      { duration: 1300 + Math.random() * 700, easing: 'cubic-bezier(0.2, 0.6, 0.4, 1)' },
    );
    flight.onfinish = () => piece.remove();
    flight.oncancel = () => piece.remove();
  }
}
