/**
 * Is this a touch-first device (a phone or tablet)? Decided by how the main
 * pointer works, not by screen size: a small laptop window is still a
 * computer, and a tablet with a mouse plugged in counts as one too.
 */

const query =
  typeof matchMedia === 'function' ? matchMedia('(hover: none) and (pointer: coarse)') : null;

export function isTouchFirst(): boolean {
  return query?.matches ?? false;
}

/** Hear about it changing (a mouse plugged into a tablet). Returns the unsubscribe function. */
export function onDeviceChange(listener: () => void): () => void {
  query?.addEventListener('change', listener);
  return () => query?.removeEventListener('change', listener);
}
