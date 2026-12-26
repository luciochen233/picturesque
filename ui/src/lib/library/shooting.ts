import { t } from "../i18n";
import type { NumberRange } from "../api";

/** A shooting setting to filter by, named as in `PhotoQuery`. */
export type Setting = "iso" | "shutter" | "aperture" | "focal_length";

/** The ranges asked for; a setting without one is not filtered by. */
export type Shooting = Partial<Record<Setting, NumberRange>>;

/** The values offered, as cameras and lenses name them: shutter speeds in
 * seconds, focal lengths in millimetres. */
export const STOPS: Record<Setting, readonly number[]> = {
  iso: [100, 200, 400, 800, 1600, 3200, 6400, 12800, 25600],
  shutter: [
    ...[8000, 4000, 2000, 1000, 500, 250, 125, 60, 30, 15, 8, 4, 2].map(
      (part) => 1 / part,
    ),
    ...[1, 2, 4, 8, 15, 30],
  ],
  aperture: [1.2, 1.4, 1.8, 2, 2.8, 4, 5.6, 8, 11, 16, 22],
  focal_length: [14, 20, 24, 28, 35, 50, 70, 85, 105, 135, 200, 300, 400, 600],
};

export const SETTINGS = Object.keys(STOPS) as Setting[];

/** `shooting` with one end of a range changed (`null`: open). */
export function withEnd(
  shooting: Shooting,
  setting: Setting,
  end: keyof NumberRange,
  value: number | null,
): Shooting {
  const range = { ...shooting[setting] };
  if (value === null) delete range[end];
  else range[end] = value;
  const changed = { ...shooting, [setting]: range };
  if (Object.keys(range).length === 0) delete changed[setting];
  return changed;
}

/** A value in a list of its setting, such as "400" or "1/250 s". */
export function settingValue(setting: Setting, value: number): string {
  switch (setting) {
    case "iso":
      return String(value);
    case "shutter":
      return t("filter.value.shutter", {
        value: value < 1 ? `1/${Math.round(1 / value)}` : value,
      });
    case "aperture":
      return t("filter.value.aperture", { value });
    case "focal_length":
      return t("filter.value.focal_length", { value });
  }
}

/** What a range asks for in words, such as "1/250 s or faster". */
export function rangeText(setting: Setting, { min, max }: NumberRange): string {
  const value = (v: number) => settingValue(setting, v);
  if (max === undefined)
    return min === undefined
      ? ""
      : t(`filter.chip.atLeast.${setting}`, { value: value(min) });
  if (min === undefined)
    return t(`filter.chip.atMost.${setting}`, { value: value(max) });
  const both =
    min === max
      ? value(min)
      : t("filter.chip.range", { from: value(min), to: value(max) });
  return setting === "iso" ? t("filter.chip.iso", { value: both }) : both;
}
