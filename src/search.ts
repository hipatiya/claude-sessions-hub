/**
 * Case-insensitive substring match: returns true when the (trimmed) query is
 * empty, or when any of the candidate fields contains it.
 */
export function matchesQuery(query: string, fields: Array<string | undefined>): boolean {
  const q = query.trim().toLowerCase();
  if (!q) {
    return true;
  }
  return fields.some((f) => typeof f === 'string' && f.toLowerCase().includes(q));
}
