import type { PauseReason } from "../api";
import { t } from "../i18n";

/** Reasons without anything to fill in, with their messages. */
const TEXT = {
  screen_in_use: "pause.screenInUse",
  busy: "pause.busy",
  import: "pause.import",
  analysis: "pause.analysis",
  battery: "pause.battery",
  cache_full: "pause.cacheFull",
  catalog_full: "pause.catalogFull",
} as const;

/** Why background work waits, to follow "paused: "; no full stop. */
export function pauseText(reason: PauseReason): string {
  if (reason.kind === "problem") return reason.message.replace(/\.$/, "");
  if (reason.kind === "in_use")
    return t("pause.inUse", { count: reason.minutes });
  return t(TEXT[reason.kind]);
}
