import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as api from "../api";
import CritiqueCard from "./CritiqueCard.svelte";
import { STATUS } from "./critique.test";

afterEach(cleanup);

describe("CritiqueCard", () => {
  it("counts critiques, not photos", () => {
    render(CritiqueCard, { status: STATUS });
    expect(screen.getByTestId("activity-critique-count")).toHaveTextContent(
      "3 / 10 critiques written",
    );
    expect(screen.queryByTestId("activity-critique-styles")).toBeNull();
  });

  it("shows how far each style is when more than one runs", () => {
    render(CritiqueCard, {
      status: {
        ...STATUS,
        total: 10,
        styles: [
          ...STATUS.styles,
          { style: "backup", critiqued: 0, stale: 0, missing: 0, total: 0 },
        ],
      },
    });
    const styles = screen.getByTestId("activity-critique-styles");
    expect(styles).toHaveTextContent("Amateur: 3 / 10");
    expect(styles).toHaveTextContent("Backup-worthy: 0 / 0");
    expect(
      screen.getByRole("progressbar", { name: "Progress of Amateur" }),
    ).toHaveValue(3);
  });

  it("says when no style runs", async () => {
    const onsettings = vi.fn();
    render(CritiqueCard, {
      status: { ...STATUS, running: false, total: 0, styles: [] },
      onsettings,
    });
    expect(screen.getByTestId("activity-critique-no-style")).toHaveTextContent(
      "No style is set to run in the background.",
    );
    await fireEvent.click(
      screen.getByRole("button", { name: "Open Settings" }),
    );
    expect(onsettings).toHaveBeenCalled();
  });

  it("offers to start what waits for an idle computer, and to wait again", async () => {
    const call = vi.spyOn(api, "runNow").mockResolvedValue(null);
    const waiting = {
      ...STATUS,
      running: false,
      paused: { kind: "in_use", minutes: 15 } as const,
    };
    const { rerender } = render(CritiqueCard, { status: waiting });
    await fireEvent.click(screen.getByRole("button", { name: "Run now" }));
    expect(call).toHaveBeenLastCalledWith("critic", true);

    await rerender({ status: { ...waiting, paused: null, run_now: true } });
    await fireEvent.click(
      screen.getByRole("button", { name: "Wait until the computer is idle" }),
    );
    expect(call).toHaveBeenLastCalledWith("critic", false);

    // Something to put right: starting would not help.
    await rerender({
      status: { ...waiting, paused: { kind: "problem", message: "No model." } },
    });
    expect(screen.queryByRole("button", { name: "Run now" })).toBeNull();
  });
});
