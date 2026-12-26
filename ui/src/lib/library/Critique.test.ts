import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ApiError,
  type CriticPreset,
  type CriticStatus,
  type CritiqueView,
} from "../api";
import { critiqueStyle } from "./critique-style.svelte";
import Critique from "./Critique.svelte";

afterEach(() => {
  cleanup();
  critiqueStyle.chosen = null;
});

const STATUS: CriticStatus = {
  enabled: true,
  backend: "server",
  server: "http://127.0.0.1:11434/v1",
  local: true,
  reachable: true,
  models: ["qwen3-vl:4b"],
  model: "qwen3-vl:4b",
  model_installed: true,
  problem: null,
  suggested: [],
  default_rubric: "- Composition",
};

const CRITIQUE: CritiqueView = {
  style: "amateur",
  language: "en",
  model: "qwen3-vl:4b",
  rating: 7.5,
  score: 0.72,
  summary: "Warm light on a calm lake.",
  strengths: ["golden light"],
  weaknesses: ["kayaks too small"],
  issues: [],
  potential: null,
  fixable: null,
  fix_steps: [],
  improvements: [],
  camera_tips: [],
  outdated: false,
};

describe("Critique", () => {
  it("shows nothing while critiques are off", () => {
    const load = vi.fn(async () => []);
    render(Critique, {
      photoId: 1,
      status: { ...STATUS, enabled: false },
      main: "amateur",
      load,
      run: vi.fn(),
    });
    expect(screen.queryByTestId("critique")).toBeNull();
    expect(load).not.toHaveBeenCalled();
  });

  it("shows a stored critique and can ask again", async () => {
    const run = vi.fn(async () => ({ ...CRITIQUE, rating: 6 }));
    render(Critique, {
      photoId: 1,
      status: STATUS,
      main: "amateur",
      load: async () => [CRITIQUE],
      run,
    });
    expect(await screen.findByTestId("critique-summary")).toHaveTextContent(
      "7.5/10 Warm light on a calm lake.",
    );
    expect(screen.getByTestId("critique-strengths")).toHaveTextContent(
      "golden light",
    );
    expect(screen.getByTestId("critique-weaknesses")).toHaveTextContent(
      "kayaks too small",
    );
    await fireEvent.click(screen.getByTestId("critique-again"));
    expect(run).toHaveBeenCalledWith(1, "amateur", true);
    expect(await screen.findByText("6.0/10")).toBeInTheDocument();
  });

  it("critiques on request and says why it could not", async () => {
    const run = vi
      .fn()
      .mockRejectedValueOnce(
        new ApiError(
          "internal",
          "Cannot critique the photo: no model server answered.",
        ),
      )
      .mockResolvedValueOnce(CRITIQUE);
    render(Critique, {
      photoId: 3,
      status: { ...STATUS, problem: "Run `ollama pull qwen3-vl:4b`." },
      main: "amateur",
      load: async () => [],
      run,
    });
    expect(await screen.findByTestId("critique-problem")).toHaveTextContent(
      "ollama pull",
    );
    await fireEvent.click(screen.getByTestId("critique-run"));
    expect(await screen.findByTestId("critique-error")).toHaveTextContent(
      "no model server answered",
    );
    await fireEvent.click(screen.getByTestId("critique-run"));
    expect(run).toHaveBeenLastCalledWith(3, "amateur", false);
    expect(await screen.findByTestId("critique-summary")).toBeInTheDocument();
    expect(screen.queryByTestId("critique-error")).toBeNull();
  });

  it("shows an outdated critique with a note", async () => {
    render(Critique, {
      photoId: 1,
      status: STATUS,
      main: "amateur",
      load: async () => [{ ...CRITIQUE, outdated: true }],
      run: vi.fn(),
    });
    expect(await screen.findByTestId("critique-summary")).toBeInTheDocument();
    expect(screen.getByTestId("critique-outdated")).toHaveTextContent(
      "Written by an earlier model or prompt",
    );
    expect(screen.getByTestId("critique-again")).toHaveTextContent(
      "Critique again",
    );
  });

  it("says when the stored critique could not be loaded", async () => {
    render(Critique, {
      photoId: 1,
      status: STATUS,
      main: "amateur",
      load: async () => {
        throw new ApiError("internal", "catalog is busy");
      },
      run: vi.fn(),
    });
    expect(await screen.findByTestId("critique-error")).toHaveTextContent(
      "Could not load the critique: catalog is busy",
    );
    expect(screen.getByTestId("critique-run")).toBeInTheDocument();
  });

  describe("styles", () => {
    const BACKUP: CritiqueView = {
      ...CRITIQUE,
      style: "backup",
      rating: 0,
      summary: "A screenshot of a menu.",
      strengths: ["names the place"],
      weaknesses: ["easy to find again"],
      issues: ["exposure"],
      improvements: ["Step closer"],
    };
    const choose = (style: CriticPreset) =>
      fireEvent.change(screen.getByTestId("critique-style"), {
        target: { value: style },
      });
    /** A promise to settle later. */
    function later<T>() {
      let resolve!: (value: T) => void;
      let reject!: (error: unknown) => void;
      const promise = new Promise<T>((yes, no) => {
        resolve = yes;
        reject = no;
      });
      return { promise, resolve, reject };
    }

    it("shows one at a time, the main one first", async () => {
      render(Critique, {
        photoId: 1,
        status: STATUS,
        main: "amateur",
        load: async () => [CRITIQUE, BACKUP],
        run: vi.fn(),
      });
      expect(await screen.findByTestId("critique-summary")).toHaveTextContent(
        "7.5/10 Warm light",
      );
      const styles = screen.getByRole("combobox", { name: "Critique style" });
      expect(styles).toHaveDisplayValue("Amateur: 7.5/10");
      expect(styles).toHaveTextContent("Backup-worthy: 0.0/10");
      await choose("backup");
      expect(screen.getByTestId("critique-summary")).not.toHaveTextContent(
        "Warm light",
      );
    });

    it("words Backup-worthy as reasons to keep, without advice", async () => {
      render(Critique, {
        photoId: 1,
        status: STATUS,
        main: "amateur",
        // The only one it has: shown without asking for it.
        load: async () => [BACKUP],
        run: vi.fn(),
      });
      const summary = await screen.findByTestId("critique-summary");
      expect(summary).toHaveTextContent(
        "Worth keeping: 0.0/10 A screenshot of a menu.",
      );
      expect(screen.getByText("Reasons to keep")).toBeVisible();
      expect(screen.getByText("Reasons it could go")).toBeVisible();
      expect(screen.queryByTestId("critique-issues")).toBeNull();
      expect(screen.queryByTestId("critique-advice")).toBeNull();
    });

    it("asks for any style, and keeps it on the next photo", async () => {
      const run = vi.fn(async () => BACKUP);
      const { rerender } = render(Critique, {
        photoId: 1,
        status: STATUS,
        main: "amateur",
        load: async (id: number) =>
          id === 1 ? [CRITIQUE] : [CRITIQUE, BACKUP],
        run,
      });
      await screen.findByTestId("critique-summary");
      await choose("backup");
      const ask = screen.getByTestId("critique-run");
      expect(ask).toHaveTextContent("Rate how much it is worth keeping");
      await fireEvent.click(ask);
      expect(run).toHaveBeenCalledWith(1, "backup", false);
      expect(await screen.findByText(/Worth keeping/)).toBeVisible();

      await rerender({ photoId: 2 });
      expect(await screen.findByText(/Worth keeping/)).toBeVisible();
      expect(screen.getByTestId("critique-style")).toHaveValue("backup");
    });

    it("keeps a late answer to the style it was asked in", async () => {
      const amateur = later<CritiqueView>();
      const beginner = later<CritiqueView>();
      const answers = { amateur, beginner };
      render(Critique, {
        photoId: 1,
        status: STATUS,
        main: "amateur",
        load: async () => [],
        run: (_: number, style: CriticPreset) =>
          answers[style as "amateur" | "beginner"].promise,
      });
      await fireEvent.click(await screen.findByTestId("critique-run"));
      expect(screen.getByTestId("critique-run")).toBeDisabled();
      await choose("beginner");
      // The other style can be asked meanwhile.
      expect(screen.getByTestId("critique-run")).toBeEnabled();
      amateur.resolve(CRITIQUE);
      await vi.waitFor(() =>
        expect(screen.getByTestId("critique-style")).toHaveTextContent(
          "Amateur: 7.5/10",
        ),
      );
      expect(screen.queryByTestId("critique-summary")).toBeNull();
      await fireEvent.click(screen.getByTestId("critique-run"));
      beginner.reject(new Error("model is gone"));
      expect(await screen.findByTestId("critique-error")).toHaveTextContent(
        "model is gone",
      );
      await choose("amateur");
      expect(screen.queryByTestId("critique-error")).toBeNull();
      expect(screen.getByTestId("critique-summary")).toBeVisible();
    });

    it("never shows a late answer for another photo", async () => {
      const asked = later<CritiqueView>();
      const loads = [later<CritiqueView[]>(), later<CritiqueView[]>()];
      const { rerender } = render(Critique, {
        photoId: 1,
        status: STATUS,
        main: "amateur",
        load: (id: number) => loads[id - 1]!.promise,
        run: () => asked.promise,
      });
      await fireEvent.click(screen.getByTestId("critique-run"));
      await rerender({ photoId: 2 });
      expect(screen.getByTestId("critique-run")).toBeEnabled();
      loads[1]!.resolve([]);
      loads[0]!.resolve([CRITIQUE]);
      asked.resolve(CRITIQUE);
      await new Promise((done) => setTimeout(done));
      expect(screen.queryByTestId("critique-summary")).toBeNull();
    });

    it("prefers a critique just written to the one loaded before it", async () => {
      const stored = later<CritiqueView[]>();
      render(Critique, {
        photoId: 1,
        status: STATUS,
        main: "amateur",
        load: () => stored.promise,
        run: async () => ({ ...CRITIQUE, rating: 9 }),
      });
      await fireEvent.click(screen.getByTestId("critique-run"));
      expect(await screen.findByText("9.0/10")).toBeVisible();
      stored.resolve([CRITIQUE]);
      await new Promise((done) => setTimeout(done));
      expect(screen.getByText("9.0/10")).toBeVisible();
    });
  });

  describe("v2 fields", () => {
    const V2: CritiqueView = {
      ...CRITIQUE,
      issues: ["exposure", "horizon"],
      potential: 8.5,
      fixable: "easy",
      fix_steps: ["Lift the shadows"],
      improvements: ["Step closer to the kayaks"],
      camera_tips: ["Use f/8 at 1/250"],
    };

    async function show(c: CritiqueView) {
      render(Critique, {
        photoId: 1,
        status: STATUS,
        main: "amateur",
        load: async () => [c],
        run: vi.fn(),
      });
      await screen.findByTestId("critique-summary");
    }

    it("shows issue tags and the advice lists", async () => {
      await show(V2);
      const tags = screen.getByTestId("critique-issues");
      expect(tags).toHaveTextContent("Exposure");
      expect(tags).toHaveTextContent("Horizon");
      const advice = screen.getByTestId("critique-advice");
      expect(advice).toHaveTextContent("How to improve");
      expect(advice).toHaveTextContent("Step closer to the kayaks");
      expect(advice).toHaveTextContent("Camera settings");
      expect(advice).toHaveTextContent("Use f/8 at 1/250");
      expect(screen.getByTestId("critique-raw")).toHaveTextContent(
        "Lift the shadows",
      );
    });

    it.each([
      ["not_needed", "Nothing to fix in editing"],
      ["easy", "Easy to improve with editing"],
      ["needs_skill", "Can be improved with editing skill"],
      ["not_fixable", "Not fixable in editing"],
    ] as const)("words fixable %s", async (fixable, text) => {
      await show({ ...V2, fixable });
      expect(screen.getByTestId("critique-raw")).toHaveTextContent(text);
    });

    it("shows the potential only when it is clearly higher", async () => {
      await show({ ...V2, potential: 7.9 });
      expect(screen.queryByTestId("critique-potential")).toBeNull();
      cleanup();
      await show({ ...V2, potential: 8.0 });
      expect(screen.getByTestId("critique-potential")).toHaveTextContent(
        "could reach 8.0/10",
      );
    });

    it("shows none of it for an old critique", async () => {
      await show(CRITIQUE);
      expect(screen.queryByTestId("critique-issues")).toBeNull();
      expect(screen.queryByTestId("critique-advice")).toBeNull();
      expect(screen.queryByTestId("critique-raw")).toBeNull();
    });
  });
});
