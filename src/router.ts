/**
 * Hash router. `#/play` mounts the "play" screen; anything after the first
 * segment is handed to the screen as params (`#/m/abc` -> ["abc"]).
 */

export type Unmount = () => void;
export type Screen = (root: HTMLElement, params: string[]) => Unmount;

export function parseHash(hash: string): string[] {
  return hash
    .replace(/^#/, '')
    .split('/')
    .filter(Boolean)
    .map((part) => {
      try {
        return decodeURIComponent(part);
      } catch {
        return part;
      }
    });
}

export function startRouter(
  root: HTMLElement,
  routes: Readonly<Record<string, Screen>>,
  fallback: string,
  onChange?: (name: string) => void,
): void {
  let unmount: Unmount | null = null;
  let mounted: string | null = null;

  const render = () => {
    const [name = '', ...params] = parseHash(location.hash);
    const screen = Object.hasOwn(routes, name) ? routes[name] : undefined;
    if (!screen) {
      location.replace(`#/${fallback}`);
      return;
    }
    const key = [name, ...params].join('/');
    if (key === mounted) return;

    unmount?.();
    root.replaceChildren();
    unmount = screen(root, params);
    if (mounted !== null) root.focus({ preventScroll: true });
    mounted = key;
    onChange?.(name);
  };

  window.addEventListener('hashchange', render);
  render();
}
