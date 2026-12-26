import type { BackgroundCritiqueStatus } from "../api";
import { formatTimeLeft } from "../ai/duration";
import { styleName } from "../ai/styles";
import { pauseText } from "./pause";
import type { Ring } from "./ring";
import { t } from "../i18n";

/** Critiques still to write: missing ones and outdated ones. */
export function critiqueLeft(s: BackgroundCritiqueStatus): number {
  return s.missing + s.stale;
}

/** The first line: what it is doing now (or why it waits). */
export function critiqueHeadline(s: BackgroundCritiqueStatus): string {
  const left = critiqueLeft(s);
  if (s.paused && left > 0)
    return t("critique.pausedLine", { reason: pauseText(s.paused) });
  if (left > 0)
    return t(s.running ? "critique.runningLine" : "critique.waitingLine", {
      done: s.critiqued,
      total: s.total,
    });
  return s.styles.length === 0
    ? t("critique.noStyle")
    : t("critique.allLine", { count: s.total });
}

/** How far each style is; nothing when only one runs, as the counts are
 * its own. */
export function critiqueStyleLines(s: BackgroundCritiqueStatus): string[] {
  if (s.styles.length < 2) return [];
  return s.styles.map((p) =>
    t("critique.styleLine", {
      style: styleName(p.style),
      done: p.critiqued,
      total: p.total,
    }),
  );
}

/** Redo count, speed and time left; not the headline or failures. */
export function critiqueExtraLines(s: BackgroundCritiqueStatus): string[] {
  const left = critiqueLeft(s);
  const lines: string[] = [];
  if (s.stale > 0) lines.push(t("critique.redo", { count: s.stale }));
  if (left > 0 && s.seconds_per_photo !== null)
    lines.push(
      t("critique.perCritique", { seconds: Math.round(s.seconds_per_photo) }),
    );
  if (left > 0 && s.seconds_left !== null)
    lines.push(
      t("critique.timeLeft", { time: formatTimeLeft(s.seconds_left) }),
    );
  return lines;
}

/** The failure line, or `null` when nothing failed. */
export function critiqueFailedLine(s: BackgroundCritiqueStatus): string | null {
  return s.failed > 0 ? t("critique.failedLine", { count: s.failed }) : null;
}

/** All lines, for the pill's title and popover. */
export function critiqueDetails(s: BackgroundCritiqueStatus): string[] {
  const failed = critiqueFailedLine(s);
  return [
    critiqueHeadline(s),
    ...critiqueStyleLines(s),
    ...critiqueExtraLines(s),
    ...(failed ? [failed] : []),
  ];
}

/**
 * The header's second pill. N = `critiqued` (current model and rubric),
 * M = `total` (= critiqued + stale + missing), both critiques of every
 * style that runs. `null` when the background critic is off, has no style
 * to run, or is idle with nothing to do.
 */
export function critiqueRing(s: BackgroundCritiqueStatus | null): Ring | null {
  if (!s || !s.enabled || s.styles.length === 0) return null;
  const left = critiqueLeft(s);
  if (left === 0 && !s.running && !s.paused) return null;
  const progress = s.total > 0 ? s.critiqued / s.total : 1;

  const paused = !!s.paused && !s.running;
  return {
    label: t(paused ? "critique.ringPaused" : "critique.ring", {
      done: s.critiqued,
      total: s.total,
    }),
    tone: paused ? "paused" : "busy",
    progress,
    failed: s.failed,
    details: critiqueDetails(s),
  };
}
