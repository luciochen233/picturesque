import { describe, expect, it } from "vitest";
import type { PauseReason } from "../api";
import { pauseText } from "./pause";

describe("pauseText", () => {
  it.each<[PauseReason, string]>([
    [
      { kind: "in_use", minutes: 15 },
      "until nobody has used the computer for 15 minutes",
    ],
    [{ kind: "battery" }, "the computer runs on battery"],
    // The callers end the sentence themselves.
    [{ kind: "problem", message: "The model is gone." }, "The model is gone"],
  ])("words %j", (reason, text) => {
    expect(pauseText(reason)).toBe(text);
  });
});
