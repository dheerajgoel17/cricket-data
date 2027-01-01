import { INFO } from "./info";

test("the app credits the base data set, names its licence and links it", () => {
  const text = INFO.data.points.flat().join(" ");
  expect(text).toMatch(/Cricsheet/);
  expect(text).toMatch(/ODC-By 1\.0/);
  expect(text).toMatch(/summaries/); // the licence asks us to say the data was changed
  expect(INFO.data.link?.url).toBe("https://opendatacommons.org/licenses/by/1.0/");
});
