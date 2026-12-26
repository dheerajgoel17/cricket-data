/* eslint-disable @typescript-eslint/no-explicit-any */
/** "India won the toss and chose to bat", from a past game's `tw` / `td`; empty when the toss is not recorded. */
export function tossLine(store: any, m: number) {
  const M = store?.M;
  const won = M?.tw?.[m];
  if (!(won >= 0)) return "";
  const chose = M.td[m] === 1 ? " and chose to bat" : M.td[m] === 0 ? " and chose to field" : "";
  return `${store.teamName(won)} won the toss${chose}`;
}
