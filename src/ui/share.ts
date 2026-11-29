/**
 * Getting things out of the app: the system share sheet where there is one,
 * the clipboard everywhere else, and file downloads.
 */

export type ShareOutcome = 'shared' | 'copied' | 'cancelled' | 'failed';

export function canShare(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.share === 'function';
}

export async function copyText(text: string): Promise<boolean> {
  try {
    // Only exists on secure pages (https or localhost).
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Permission refused or the document is not focused: try the old way.
  }
  const field = document.createElement('textarea');
  field.value = text;
  field.setAttribute('readonly', '');
  field.style.cssText = 'position:fixed;top:0;left:0;opacity:0;';
  document.body.append(field);
  field.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  field.remove();
  return ok;
}

/**
 * Open the share sheet; where there is none, copy `fallback` instead (by
 * default the link, or the text when there is no link).
 */
export async function shareOrCopy(
  data: { title: string; text: string; url?: string },
  fallback: string = data.url ?? data.text,
): Promise<ShareOutcome> {
  if (canShare()) {
    try {
      await navigator.share(data);
      return 'shared';
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled';
      // Anything else (not allowed, unsupported data): fall through to copying.
    }
  }
  return (await copyText(fallback)) ? 'copied' : 'failed';
}

export function download(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  // Give the browser a moment to start the download before the URL goes away.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
