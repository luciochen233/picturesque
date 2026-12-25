import { expect, it } from "vitest";
import { coverPage } from "./cover";

it("keeps the page dark while any view covers it", () => {
  const dark = () => document.documentElement.classList.contains("covered");
  const loupe = coverPage();
  expect(dark()).toBe(true);
  // One view opens before the other has closed.
  const compare = coverPage();
  loupe();
  expect(dark()).toBe(true);
  compare();
  expect(dark()).toBe(false);
});
