/**
 * Header colour per side: every known country, franchise, county and state gets its own (dark enough for white text);
 * anything else gets a stable hue from its name, so no team is ever left grey. Matches the lower-cased name with
 * Women / U19 / A stripped, so one colour serves a club's men's, women's and age-group sides.
 */
const KNOWN: [RegExp, string, string?][] = [
  // --- international (prefix: also matches Women / U19 / A / Champions / Emerging)
  [/^india\b/, "#1f56c4"],
  [/^australia\b/, "#c9a400"],
  [/^england\b/, "#1c2f6e"],
  [/^south africa\b/, "#1c7a45", "#c9a400"],
  [/^new zealand\b/, "#222831"],
  [/^pakistan\b/, "#1b6b3a", "#1c2f6e"],
  [/^sri lanka\b/, "#1f3f9a"],
  [/^bangladesh\b/, "#0f7a4a", "#a3263a"],
  [/^west indies\b/, "#7a1f33"],
  [/^afghanistan\b/, "#1769aa"],
  [/^zimbabwe\b/, "#b3261e"],
  [/^ireland\b/, "#128a4a"],
  [/^scotland\b/, "#1d3f8f"],
  [/^netherlands\b/, "#d4660a"],
  [/^nepal\b/, "#b3243b"],
  [/^namibia\b/, "#1d4fa0"],
  [/^(united arab emirates|uae)\b/, "#8a1c2b"],
  [/^oman\b/, "#b3202a"],
  [/^(united states|usa)\b/, "#1c3a7a"],
  [/^canada\b/, "#b3202a"],
  [/^papua new guinea\b/, "#b8860b"],
  [/^hong kong\b/, "#b3202a"],
  [/^singapore\b/, "#b3202a"],
  [/^malaysia\b/, "#1c3a7a"],
  [/^kenya\b/, "#b3202a"],
  [/^uganda\b/, "#c9a000"],
  [/^tanzania\b/, "#1c5fb0"],
  [/^nigeria\b/, "#128a4a"],
  [/^ghana\b/, "#c9a000"],
  [/^botswana\b/, "#4fa3d9"],
  [/^zambia\b/, "#1c7a45"],
  [/^jersey\b/, "#b3202a"],
  [/^guernsey\b/, "#b3202a"],
  [/^denmark\b/, "#b3202a"],
  [/^germany\b/, "#2b3240"],
  [/^italy\b/, "#1c5fb0"],
  [/^spain\b/, "#b3202a"],
  [/^france\b/, "#1c3a7a"],
  [/^japan\b/, "#b3202a"],
  [/^thailand\b/, "#1c3a7a"],
  [/^bahrain\b/, "#b3202a"],
  [/^kuwait\b/, "#1c7a45"],
  [/^qatar\b/, "#6a1f3a"],
  [/^saudi arabia\b/, "#1c7a45"],
  [/^bermuda\b/, "#b3202a"],
  [/^argentina\b/, "#4fa3d9"],
  [/^brazil\b/, "#1c7a45"],
  [/^icc\b/, "#1c2f6e"],
  // --- IPL / WPL
  [/mumbai indians/, "#1c5fb0"],
  [/chennai super kings/, "#c9a000"],
  [/royal challengers/, "#b3202a"],
  [/kolkata knight riders/, "#4b2a82"],
  [/rajasthan royals/, "#c2418a"],
  [/delhi (capitals|daredevils)/, "#1c4fa0"],
  [/(punjab kings|kings xi punjab)/, "#b3202a"],
  [/sunrisers hyderabad/, "#d4660a"],
  [/gujarat titans/, "#1f2f55"],
  [/gujarat giants/, "#d4660a"],
  [/gujarat lions/, "#d4660a"],
  [/lucknow super giants/, "#1b8aa6"],
  [/deccan chargers/, "#3a4a7a"],
  [/pune warriors/, "#1f4f9a"],
  [/rising pune/, "#5b2a86"],
  [/kochi tuskers/, "#6a2a86"],
  [/up warriorz/, "#c2418a"],
  // --- Big Bash / WBBL
  [/melbourne renegades/, "#b3202a"],
  [/melbourne stars/, "#2a8f4a"],
  [/sydney sixers/, "#c2418a"],
  [/sydney thunder/, "#b8a000"],
  [/brisbane heat/, "#d4660a"],
  [/adelaide strikers/, "#1c5fb0"],
  [/perth scorchers/, "#d4760a"],
  [/hobart hurricanes/, "#5b2a86"],
  // --- SA20 and SA domestic
  [/joburg super kings/, "#c9a000"],
  [/durban'?s super giants/, "#1b8aa6"],
  [/pretoria capitals/, "#1c4fa0"],
  [/paarl royals/, "#c2418a"],
  [/mi cape town/, "#1c5fb0"],
  [/sunrisers eastern cape/, "#d4660a"],
  [/^titans$/, "#1c5fb0"],
  [/^lions$/, "#b3202a"],
  [/^dolphins$/, "#1b8aa6"],
  [/^cape cobras/, "#1c5fb0"],
  [/^warriors$/, "#b3202a"],
  [/^knights$/, "#c9a000"],
  [/^tuskers$/, "#d4660a"],
  [/^impi$/, "#2a8f4a"],
  [/^rocks$/, "#1c7a45"],
  // --- PSL
  [/islamabad united/, "#c2202a"],
  [/karachi kings/, "#1c5fb0"],
  [/lahore qalandars/, "#2a8f4a"],
  [/multan sultans/, "#1c7a45"],
  [/peshawar zalmi/, "#c9a000"],
  [/quetta gladiators/, "#5b2a86"],
  [/rawalpindiz/, "#1c2f6e"],
  // --- CPL
  [/barbados royals/, "#1c5fb0"],
  [/barbados tridents/, "#1c4fa0"],
  [/trinbago/, "#4b2a82"],
  [/trinidad (&|and) tobago/, "#b3202a"],
  [/guyana amazon/, "#1c7a45"],
  [/jamaica tallawahs/, "#2a8f4a"],
  [/st lucia (kings|stars)/, "#c9a000"],
  [/st lucia zouks/, "#1c5fb0"],
  [/antigua/, "#b3202a"],
  [/st kitts/, "#b3202a"],
  // --- Sri Lanka (LPL)
  [/^jaffna/, "#b3202a"],
  [/^colombo/, "#5b2a86"],
  [/^kandy/, "#d4660a"],
  [/^galle/, "#1c5fb0"],
  [/^dambulla/, "#1c7a45"],
  [/^b-love/, "#d4660a"],
  // --- Bangladesh (BPL)
  [/^dhaka/, "#1c4fa0"],
  [/^(minister group dhaka|durdanto dhaka)/, "#1c4fa0"],
  [/^(chattogram|chittagong)/, "#b3202a"],
  [/^(comilla|cumilla)/, "#1c5fb0"],
  [/^khulna/, "#2a8f4a"],
  [/^(rajshahi|durbar rajshahi|duronto rajshahi)/, "#d4660a"],
  [/^rangpur/, "#5b2a86"],
  [/^sylhet/, "#1b8aa6"],
  [/^(barisal|barishal|fortune barishal)/, "#c2418a"],
  [/^noakhali/, "#1c7a45"],
  // --- The Hundred
  [/birmingham phoenix/, "#d4660a"],
  [/london spirit/, "#1c2f6e"],
  [/manchester originals/, "#b3202a"],
  [/manchester super giants/, "#1b8aa6"],
  [/northern superchargers/, "#1c5fb0"],
  [/oval invincibles/, "#1c7a45"],
  [/southern brave/, "#2a3a8a"],
  [/trent rockets/, "#c9a000"],
  [/welsh fire/, "#b3202a"],
  [/sunrisers leeds/, "#d4660a"],
  [/mi london/, "#1c5fb0"],
  // --- English counties
  [/^birmingham bears/, "#b3202a"],
  [/^derbyshire/, "#c9a000"],
  [/^durham/, "#1c2f6e"],
  [/^essex/, "#1c4fa0"],
  [/^glamorgan/, "#1c2f6e"],
  [/^gloucestershire/, "#b3202a"],
  [/^hampshire/, "#1c4fa0"],
  [/^kent/, "#1c2f6e"],
  [/^lancashire/, "#b3202a"],
  [/^leicestershire/, "#1c7a45"],
  [/^middlesex/, "#b3202a"],
  [/^northamptonshire/, "#b3202a"],
  [/^nottinghamshire/, "#1c7a45"],
  [/^somerset/, "#b3202a"],
  [/^surrey/, "#1c2f6e"],
  [/^sussex/, "#1c4fa0"],
  [/^warwickshire/, "#4b2a82"],
  [/^worcestershire/, "#1c5fb0"],
  [/^yorkshire/, "#1c2f6e"],
  // --- MLC / ILT20
  [/los angeles knight riders/, "#4b2a82"],
  [/mi new york/, "#1c5fb0"],
  [/san francisco unicorns/, "#b3202a"],
  [/seattle orcas/, "#1b8aa6"],
  [/texas super kings/, "#c9a000"],
  [/washington freedom/, "#b3202a"],
  [/desert vipers/, "#1b8aa6"],
  [/dubai capitals/, "#1c4fa0"],
  [/gulf giants/, "#d4660a"],
  [/mi emirates/, "#1c5fb0"],
  [/sharjah warriors/, "#5b2a86"],
  [/abu dhabi knight riders/, "#4b2a82"],
  // --- Indian states
  [/^mumbai$/, "#1c5fb0"],
  [/^delhi$/, "#1c4fa0"],
  [/^karnataka/, "#b3202a"],
  [/^tamil nadu/, "#c9a000"],
  [/^(maharashtra|goa)/, "#d4660a"],
  [/^(uttar pradesh|up)\b/, "#1c5fb0"],
  [/^(bengal|baroda)/, "#1c4fa0"],
  [/^(gujarat|saurashtra)$/, "#1f2f55"],
  [/^(rajasthan|punjab|haryana|himachal|jammu|uttarakhand|chandigarh)/, "#3a4a7a"],
  [/^(kerala|madhya pradesh|odisha|assam|vidarbha|andhra|hyderabad \(india\)|jharkhand|bihar|railways|services|tripura|puducherry|chhattisgarh|manipur|meghalaya|mizoram|nagaland|sikkim|arunachal)/, "#6a2a86"],
  // --- West Indies islands
  [/^(barbados|jamaica empress|jamaica$)/, "#1c5fb0"],
  [/^(guyana)$/, "#1c7a45"],
  [/^(leeward|windward) islands/, "#7a1f33"],
  [/^trinidad/, "#b3202a"],
  [/^jamaica kingsmen/, "#c9a000"],
  // --- South African provinces / franchises
  [/^(western province|cape town blitz)/, "#1c4fa0"],
  [/^(north west|north-west)/, "#b3202a"],
  [/^(kwazulu|durban heat)/, "#1b8aa6"],
  [/^(limpopo|mpumalanga)/, "#d4660a"],
  [/^(boland|border|northern cape|eastern cape|garden route|nelson mandela|tshwane|jozi|paarl rocks)/, "#2b4a8a"],
  // --- English women's franchises
  [/^central sparks/, "#b3202a"],
  [/^northern diamonds|^yorkshire diamonds/, "#c9a000"],
  [/^south east stars|^surrey stars/, "#1c2f6e"],
  [/^southern vipers/, "#1c4fa0"],
  [/^western storm/, "#1c5fb0"],
  [/^(sunrisers|lightning|loughborough lightning|thunder|lancashire thunder)$/, "#d4660a"],
  [/^(sapphires|supernovas|trailblazers|velocity|tornadoes|the blaze|spirit|falcons)$/, "#5b2a86"],
  // --- Nepal / Canada / UAE / Ireland
  [/^(kathmandu|biratnagar|chitwan|janakpur|karnali|lumbini|pokhara|sudur)/, "#b3243b"],
  [/^(brampton|mississauga|montreal|toronto|vancouver)/, "#b3202a"],
  [/^(sharjah|abu dhabi|ajman|dubai|fujairah|emirates)/, "#8a1c2b"],
  [/^(leinster|munster|dublin|belfast)/, "#128a4a"],
  [/^(edinburgh|glasgow)/, "#1d3f8f"],
  [/^(rotterdam|amsterdam)/, "#d4660a"],
  // --- Australian / NZ domestic
  [/^new south wales/, "#1c6fb0"],
  [/^queensland/, "#7a1f33"],
  [/^victoria$/, "#1c2f6e"],
  [/^south australia/, "#b3202a"],
  [/^western australia/, "#c9a000"],
  [/^tasmania/, "#1c7a45"],
  [/^act meteors/, "#1c5fb0"],
  [/^auckland/, "#1c4fa0"],
  [/^canterbury/, "#b3202a"],
  [/^(central districts|central stags)/, "#7a1f33"],
  [/^(northern districts|northern brave|northern knights)/, "#1c3a7a"],
  [/^otago/, "#d4660a"],
  [/^wellington/, "#c9a000"],
];

const key = (name: string) => name.toLowerCase().replace(/\s*\(.*?\)\s*/g, " ").replace(/\b(women|under-?19|u19|a)$/i, "").trim();

function hue(c: string): number {
  const hsl = /^hsl\((\d+)/.exec(c);
  if (hsl) return Number(hsl[1]);
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255);
  const mx = Math.max(r, g, b), d = mx - Math.min(r, g, b);
  if (!d) return 0;
  const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}

export function teamColor(name: string): string {
  const k = key(name);
  for (const [re, c] of KNOWN) if (re.test(k)) return c;
  let h = 0;
  for (const ch of k) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return `hsl(${h} 50% 30%)`;
}

/** Both sides' colours: when the two are close in hue (two green teams) the second takes its alternate, else a slate. */
export function teamColors(a: string, b: string): [string, string] {
  const ca = teamColor(a), cb = teamColor(b);
  const d = Math.abs(hue(ca) - hue(cb));
  if (Math.min(d, 360 - d) > 40) return [ca, cb];
  const alt = KNOWN.find(([re]) => re.test(key(b)))?.[2];
  return [ca, alt && alt !== ca ? alt : "#2b3240"];
}
