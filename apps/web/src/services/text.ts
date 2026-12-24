const MAX_ON_SCREEN = 500;

/** Replace whole words, ignoring case. Both arguments are plain text, not patterns. */
export function replaceWord(text: string, original: string, corrected: string): string {
  if (!original) return text;
  const escaped = original.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // \b only knows ASCII letters, so it never matches around Devanagari words.
  const word = new RegExp(`(?<![\\p{L}\\p{M}\\p{N}_])${escaped}(?![\\p{L}\\p{M}\\p{N}_])`, 'giu');
  return text.replace(word, () => corrected);
}

/** Append, dropping the oldest entries: the page otherwise slows down over a long conversation. */
export function keepRecent<T>(list: T[], item: T): T[] {
  return [...list, item].slice(-MAX_ON_SCREEN);
}

/** The database stores UTC as "2026-12-24 10:46:19", which Date would otherwise read as local time. */
export const fromServerTime = (value: string): Date => new Date(`${value.replace(' ', 'T')}Z`);
