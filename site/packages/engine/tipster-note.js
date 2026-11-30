// A short reading note for a tipster whose own wording needs explaining, shared by the site and the app. Pure; no DOM.

const NOTES = {
  x_iamenaam: {
    title: "How Enaam's lays are graded",
    items: [
      "He sizes a lay by what it wins: “LAID 2 STAKES” wins 2 stakes, and the liability is 2 × (odds − 1).",
      "A lay at 1.5 for 2 stakes is graded as 2 won or 1 lost, and shows 1u (the liability) on its card.",
      "Greens and exits use the price he posts, and a green closes the lay at one combined result.",
    ],
  },
};

/** The note for a tipster key, or null. */
export function tipsterNote(key) {
  return NOTES[key] || null;
}
