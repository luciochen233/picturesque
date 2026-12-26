import { afterEach, describe, expect, it, vi } from "vitest";
import {
  automaticTitle,
  projectDays,
  projectSubtitle,
  projectTitle,
} from "./project-title";

const project = {
  name: null as string | null,
  place: "Lisbon" as string | null,
  first_day: "2026-05-03" as string | null,
  last_day: "2026-05-07" as string | null,
};

/** The spaces around the dash are narrow ones in some versions of ICU. */
const plain = (text: string) => text.replace(/\s/g, " ");

afterEach(() => vi.unstubAllEnvs());

describe("projectTitle", () => {
  it("is the name, when there is one", () => {
    const named = { ...project, name: "Our wedding" };
    expect(projectTitle(named)).toBe("Our wedding");
    expect(plain(automaticTitle(named))).toBe("Lisbon, May 3 – 7, 2026");
    expect(plain(projectSubtitle(named))).toBe("Lisbon · May 3 – 7, 2026");
  });

  it.each([
    [{}, "Lisbon, May 3 – 7, 2026"],
    [{ last_day: "2026-05-03" }, "Lisbon, May 3, 2026"],
    [{ last_day: "2026-06-01" }, "Lisbon, May 3 – June 1, 2026"],
    [{ last_day: "2027-01-02" }, "Lisbon, May 3, 2026 – January 2, 2027"],
    [{ place: null }, "May 3 – 7, 2026"],
    [{ first_day: null, last_day: null }, "Lisbon"],
    [{ place: null, first_day: null, last_day: null }, "Untitled project"],
    [{ name: "  " }, "Lisbon, May 3 – 7, 2026"],
  ])("is made of place and days for %o", (over, expected) => {
    expect(plain(projectTitle({ ...project, ...over }))).toBe(expected);
  });

  it.each(["Pacific/Kiritimati", "America/Los_Angeles"])(
    "has the picture's days with the computer in %s",
    (zone) => {
      vi.stubEnv("TZ", zone);
      expect(plain(projectDays(project))).toBe("May 3 – 7, 2026");
    },
  );

  it("does not repeat the days below a title made of them", () => {
    expect(projectSubtitle(project)).toBe("");
  });
});
