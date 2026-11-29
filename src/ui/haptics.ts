/**
 * Vibration, where the device has it. iOS Safari has no `navigator.vibrate`,
 * so there this quietly does nothing.
 */

import { gestureSeen } from '../audio/context';
import { getSettings } from '../storage/store';

/** Can this device vibrate at all? */
export function canVibrate(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
}

export function buzz(pattern: number | number[]): void {
  if (!canVibrate() || !getSettings().vibrate) return;
  // Browsers refuse to vibrate before the first accepted gesture, and say so in the console.
  if (!gestureSeen()) return;
  try {
    navigator.vibrate(pattern);
  } catch {
    // Blocked by a permissions policy or called before any user gesture.
  }
}
