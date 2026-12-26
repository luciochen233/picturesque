import type { PauseReason } from "../api";
import { backendText, t } from "../i18n";

/** Reasons without anything to fill in, with their messages. */
const TEXT = {
  screen_in_use: "pause.screenInUse",
  busy: "pause.busy",
  memory: "pause.memory",
  import: "pause.import",
  analysis: "pause.analysis",
  battery: "pause.battery",
  cache_full: "pause.cacheFull",
  catalog_full: "pause.catalogFull",
} as const;

/** Why background work waits, to follow "paused: "; no full stop. */
export function pauseText(reason: PauseReason): string {
  if (reason.kind === "problem")
    return backendText(reason.message).replace(/[.。]$/, "");
  if (reason.kind === "in_use")
    return t("pause.inUse", { count: reason.minutes });
  return t(TEXT[reason.kind]);
}

/** Whether the user may start the work all the same: it waits only so as
 * not to disturb. */
export function canRunNow(reason: PauseReason | null): boolean {
  return (
    reason !== null &&
    ["in_use", "screen_in_use", "busy", "battery"].includes(reason.kind)
  );
}
