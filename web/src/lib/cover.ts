/**
 * Generated book covers: each book gets one of COVER_PALETTES colour schemes
 * and COVER_PATTERNS patterns, picked from a stable hash of its id. The CSS
 * draws them from data attributes (data-palette, data-pattern), so the strict
 * CSP needs no style attributes and no images are downloaded.
 */
export const COVER_PALETTES = 7;
export const COVER_PATTERNS = 5;

/** FNV-1a: tiny, stable and well spread for short strings. */
function hash(id: string): number {
  let h = 0x811c9dc5;
  for (const ch of id) {
    h ^= ch.codePointAt(0) ?? 0;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

export function coverFor(bookId: string): { palette: number; pattern: number } {
  const h = hash(bookId);
  return { palette: h % COVER_PALETTES, pattern: (h >>> 8) % COVER_PATTERNS };
}
