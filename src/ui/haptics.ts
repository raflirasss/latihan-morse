/**
 * Vibration, where the device has it. iOS Safari has no `navigator.vibrate`,
 * so there this quietly does nothing.
 */

import { gestureSeen } from '../audio/context';

export function buzz(pattern: number | number[]): void {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  // Browsers refuse to vibrate before the first accepted gesture, and say so in the console.
  if (!gestureSeen()) return;
  try {
    navigator.vibrate(pattern);
  } catch {
    // Blocked by a permissions policy or called before any user gesture.
  }
}
