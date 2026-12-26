import { describe, expect, it } from "vitest";
import {
  SETTINGS,
  STOPS,
  rangeText,
  settingValue,
  withEnd,
  type Setting,
} from "./shooting";

describe("shooting settings", () => {
  it("offers values in order, named like on a camera", () => {
    for (const setting of SETTINGS) {
      const sorted = [...STOPS[setting]].sort((a, b) => a - b);
      expect(STOPS[setting], setting).toEqual(sorted);
    }
    const names = (s: Setting) => STOPS[s].map((v) => settingValue(s, v));
    expect(names("iso").slice(0, 2)).toEqual(["100", "200"]);
    expect(names("shutter")).toContain("1/8000 s");
    expect(names("shutter")).toContain("1/60 s");
    expect(names("shutter")).toContain("30 s");
    expect(names("aperture")).toContain("f/2.8");
    expect(names("focal_length")).toContain("85 mm");
  });

  it.each([
    ["iso", { min: 3200 }, "ISO 3200 or higher"],
    ["iso", { max: 800 }, "ISO 800 or lower"],
    ["iso", { min: 400, max: 1600 }, "ISO 400 – 1600"],
    ["iso", { min: 400, max: 400 }, "ISO 400"],
    ["shutter", { max: 1 / 250 }, "1/250 s or faster"],
    ["shutter", { min: 2 }, "2 s or slower"],
    ["shutter", { min: 1 / 1000, max: 1 / 60 }, "1/1000 s – 1/60 s"],
    ["aperture", { max: 2.8 }, "f/2.8 or wider"],
    ["aperture", { min: 8 }, "f/8 or narrower"],
    ["focal_length", { min: 85 }, "85 mm or longer"],
    ["focal_length", { max: 35 }, "35 mm or shorter"],
  ] as const)("says %s %j in words", (setting, range, text) => {
    expect(rangeText(setting, range)).toBe(text);
  });

  it("changes one end, and forgets a range open at both", () => {
    const low = withEnd({}, "iso", "min", 400);
    expect(low).toEqual({ iso: { min: 400 } });
    const both = withEnd(low, "iso", "max", 1600);
    expect(both).toEqual({ iso: { min: 400, max: 1600 } });
    const other = withEnd(both, "aperture", "max", 2.8);
    expect(withEnd(other, "iso", "min", null)).toEqual({
      iso: { max: 1600 },
      aperture: { max: 2.8 },
    });
    expect(withEnd(low, "iso", "min", null)).toEqual({});
    // The one it was made from is as before.
    expect(low).toEqual({ iso: { min: 400 } });
  });
});
