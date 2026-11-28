/**
 * Calibration maths: given a handful of the user's taps and holds, find the
 * press length that best separates them.
 */

export const CALIBRATION_SAMPLES = 5;

export type CalibrationResult =
  | { ok: true; tapMs: number; holdMs: number; threshold: number }
  | { ok: false; reason: 'too-few' | 'too-close' };

export function median(values: readonly number[]): number {
  if (values.length === 0) return NaN;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/**
 * The threshold is the midpoint between the typical tap and the typical hold.
 * Medians are used so one fumbled press does not drag the result.
 */
export function calibrateThreshold(
  taps: readonly number[],
  holds: readonly number[],
  limits: { min: number; max: number },
): CalibrationResult {
  if (taps.length < CALIBRATION_SAMPLES || holds.length < CALIBRATION_SAMPLES) {
    return { ok: false, reason: 'too-few' };
  }
  const tapMs = median(taps);
  const holdMs = median(holds);
  // If holds are not clearly longer than taps there is nothing to split.
  if (holdMs - tapMs < 60 || holdMs < tapMs * 1.5) return { ok: false, reason: 'too-close' };

  const midpoint = Math.round((tapMs + holdMs) / 2);
  const threshold = Math.min(limits.max, Math.max(limits.min, midpoint));
  return { ok: true, tapMs: Math.round(tapMs), holdMs: Math.round(holdMs), threshold };
}
