/** The stat's name as it fits on one row line: the long engine labels get a short twin so the price line and its result mark never wrap (the chips and pages keep the full name). */
const SHORT: Record<string, string> = { points: "Perf pts" };

export function rowStatLabel(stat: string, full: string | undefined): string {
  return SHORT[stat] ?? full ?? stat;
}
