// Players' Reddit avatars, beside their scores. Only on Reddit: the demo's players are bots
// and have none. A picture that will not load leaves whatever was there before it.
import { el } from './dom.ts';

let own: string | null = null;

/** The player's own avatar, once the server has said (Reddit only). */
export function setMyAvatar(url: string | null): void {
  own = url;
}

export const myAvatar = (): string | undefined => own ?? undefined;

/**
 * A round picture of an avatar, `size` across. If it does not load, `fallback` takes its
 * place, or nothing does.
 */
export function avatarImg(url: string, size: number, fallback?: () => HTMLElement): HTMLElement {
  const img = el('img', { class: 'avatar', src: url, alt: '', width: size, height: size, loading: 'lazy', decoding: 'async', referrerpolicy: 'no-referrer' });
  img.addEventListener('error', () => img.replaceWith(fallback ? fallback() : el('span')), { once: true });
  return img;
}
