// A short reading note for a tipster whose own wording needs explaining, shared by the site and the app. Pure; no DOM.

const NOTES = {
  x_iamenaam: {
    title: "How Enaam's lays are graded",
    items: [
      "“Laid 2 stakes” means he wins 2 if the lay holds, so a lay at 1.5 shows 1u risked; greens and exits use his posted price and count as one result.",
    ],
  },
};

/** The note for a tipster key, or null. */
export function tipsterNote(key) {
  return NOTES[key] || null;
}
