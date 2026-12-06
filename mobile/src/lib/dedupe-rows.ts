/**
 * One row per line. The scored rows can carry the same line twice (the same player, stat, line, side, innings and start); the list keys rows by that identity, and a repeated key leaves
 * an empty cell in the list. The first copy wins (the order is already decided by the caller).
 */
export function rowIdentity(r: { idx?: unknown; stat?: unknown; line?: unknown; side?: unknown; inn?: unknown; start?: unknown }): string {
  return [r.idx, r.stat, r.line, r.side, r.inn, r.start].join("|");
}

export function dedupeRows<R extends object>(rows: readonly R[]): R[] {
  const seen = new Set<string>();
  const out: R[] = [];
  for (const r of rows) {
    const k = rowIdentity(r as never);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(r);
  }
  return out;
}
