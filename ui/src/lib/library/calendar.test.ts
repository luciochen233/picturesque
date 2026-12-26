import { describe, expect, it, vi } from "vitest";
import { ApiError, type CalendarDay } from "../api";
import { Calendar } from "./calendar.svelte";

const day = (day: string): CalendarDay => ({
  day,
  photos: 1,
  series: 0,
  cover_id: 1,
});

/** Answers when told to, in any order. */
function deferred() {
  const answers: ((days: CalendarDay[]) => void)[] = [];
  const calendarDays = vi.fn(
    () => new Promise<CalendarDay[]>((resolve) => answers.push(resolve)),
  );
  return { api: { calendarDays }, answers };
}

describe("Calendar", () => {
  it("keeps the newest answer when an older one arrives after it", async () => {
    const { api, answers } = deferred();
    const calendar = new Calendar(api);
    const first = calendar.load({});
    const second = calendar.load({ min_rating: 3 });
    answers[1]!([day("2026-05-03")]);
    await second;
    answers[0]!([day("2026-05-03"), day("2024-01-01")]);
    await first;
    expect(calendar.days).toHaveLength(1);
    expect(calendar.filtered).toBe(true);
  });

  it("asks again for the same photos", async () => {
    const calendarDays = vi.fn().mockResolvedValue([]);
    const calendar = new Calendar({ calendarDays });
    await calendar.load({ lens: "50mm" });
    await calendar.load();
    expect(calendarDays).toHaveBeenLastCalledWith({ lens: "50mm" });
  });

  it("keeps the days when loading fails, and says why", async () => {
    const calendarDays = vi
      .fn()
      .mockResolvedValueOnce([day("2026-05-03")])
      .mockRejectedValueOnce(new ApiError("internal", "disk is gone"))
      .mockResolvedValueOnce([]);
    const calendar = new Calendar({ calendarDays });
    await calendar.load({});
    await calendar.load();
    expect(calendar.error).toBe("disk is gone");
    expect(calendar.index.byDay.has("2026-05-03")).toBe(true);
    await calendar.load();
    expect(calendar.error).toBeNull();
  });
});
