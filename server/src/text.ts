/** Remove accents, so "Wangari" finds "Wangarĩ" and "Sao Tome" finds "São Tomé". */
export const fold = (s: string): string => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/[’‘ʼ]/g, "'");

export const slugify = (s: string): string =>
  fold(s).toLowerCase().replace(/'/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70);

/** Turn what a visitor typed into a safe tsquery. The last word also matches as a prefix. */
export function toTsQuery(input: string): string | null {
  const words = fold(input).toLowerCase().match(/[\p{L}\p{N}]+/gu)?.slice(0, 8);
  if (!words?.length) return null;
  return words.map((w, i) => (i === words.length - 1 ? `${w}:*` : w)).join(' & ');
}

/** SQL for a weighted search column. The parameters must already be folded. */
export const searchSql = (a: string, b: string, c: string): string =>
  `setweight(to_tsvector('english', ${a}), 'A') || setweight(to_tsvector('english', ${b}), 'B') || setweight(to_tsvector('english', ${c}), 'C')`;
