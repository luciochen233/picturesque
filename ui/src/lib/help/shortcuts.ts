import type { MessageKey } from "../i18n";

type HelpKey = MessageKey & `help.${string}`;

/** One keyboard shortcut: keys pressed together, and what they do. */
export interface Shortcut {
  /** Key caps; "key" and "arrow" are placeholders shown translated. */
  keys: string[];
  action: HelpKey;
}

export interface ShortcutGroup {
  /** Stable id for tests, the same in every language. */
  id: string;
  title: HelpKey;
  /** Where the keys work, when not everywhere. */
  note?: HelpKey;
  items: Shortcut[];
}

/** Placeholder key caps, shown in the interface language. */
export const KEY_PLACEHOLDERS: Partial<Record<string, HelpKey>> = {
  key: "help.key.any",
  arrow: "help.key.arrow",
  Space: "help.key.space",
};

/**
 * Every keyboard shortcut, as handled by library-keys, Loupe and
 * compare-keys.
 * Keep in step with those handlers.
 */
export const SHORTCUTS: ShortcutGroup[] = [
  {
    id: "Culling",
    title: "help.group.culling",
    note: "help.culling.note",
    items: [
      { keys: ["P"], action: "help.culling.pick" },
      { keys: ["X"], action: "help.culling.reject" },
      { keys: ["U"], action: "help.culling.unflag" },
      { keys: ["↑", "↓"], action: "help.culling.pickRejectLoupeAnd" },
      { keys: ["1–5"], action: "help.culling.rate1To5" },
      { keys: ["0"], action: "help.culling.clearTheRating" },
      { keys: ["Shift", "key"], action: "help.culling.decideThenGoTo" },
      { keys: ["Ctrl", "Z"], action: "help.culling.undo" },
      { keys: ["Ctrl", "Shift", "Z"], action: "help.culling.redoAlsoCtrly" },
    ],
  },
  {
    id: "Moving",
    title: "help.group.moving",
    items: [
      { keys: ["Ctrl", "1–4"], action: "help.moving.views" },
      {
        keys: ["←", "→", "↑", "↓"],
        action: "help.moving.moveThroughThePhotos",
      },
      { keys: ["Shift", "arrow"], action: "help.moving.extendTheSelection" },
      { keys: ["Ctrl", "A"], action: "help.moving.selectAll" },
      { keys: ["Home"], action: "help.moving.firstPhotoEndLast" },
      { keys: ["Space"], action: "help.moving.openThePhotoIn" },
      { keys: ["Esc"], action: "help.moving.clearTheSelection" },
      { keys: ["/"], action: "help.moving.searchPhotos" },
    ],
  },
  {
    id: "Series",
    title: "help.group.series",
    items: [
      { keys: ["C"], action: "help.series.compareTheSelectionOr" },
      { keys: ["Shift", "C"], action: "help.series.classicCompare" },
      { keys: ["B"], action: "help.series.makeThisTheBest" },
      { keys: ["A"], action: "help.series.rejectTheSuggestedRejects" },
      { keys: ["M"], action: "help.series.merge" },
      { keys: ["S"], action: "help.series.split" },
      { keys: ["J"], action: "help.series.join" },
      { keys: ["Shift", "S"], action: "help.series.splitPose" },
      { keys: ["Shift", "J"], action: "help.series.joinPose" },
    ],
  },
  {
    id: "Loupe",
    title: "help.group.loupe",
    items: [
      { keys: ["←", "→"], action: "help.loupe.previousOrNextPhoto" },
      { keys: ["Z"], action: "help.loupe.zoomTo100" },
      { keys: ["I"], action: "help.loupe.showOrHideThe" },
      { keys: ["R"], action: "help.loupe.switchBetweenTheRaw" },
      { keys: ["V"], action: "help.loupe.compareWithTheBest" },
      { keys: ["Space"], action: "help.loupe.backToTheTimeline" },
    ],
  },
  {
    id: "Compare",
    title: "help.group.compare",
    items: [
      { keys: ["←", "→"], action: "help.compare.previousOrNextPhoto" },
      { keys: ["Home"], action: "help.compare.firstPhotoEndLast" },
      { keys: ["Enter"], action: "help.compare.makeThisThePick" },
      { keys: ["Space"], action: "help.compare.flipThrough" },
      { keys: ["["], action: "help.compare.flipSlowerFaster" },
      { keys: ["L"], action: "help.compare.sideBySideOrFour" },
      { keys: ["Z"], action: "help.compare.zoomAllPhotosTogether" },
      { keys: ["Shift", "arrow"], action: "help.compare.panWhileZoomed" },
      { keys: ["P", "X", "B"], action: "help.compare.pickRejectOrChoose" },
      { keys: ["↑", "↓"], action: "help.compare.pickOrReject" },
      { keys: ["V"], action: "help.compare.preview" },
      { keys: ["Shift", "C"], action: "help.compare.classic" },
      { keys: ["Esc"], action: "help.compare.backToTheTimeline" },
    ],
  },
  {
    id: "Anywhere",
    title: "help.group.anywhere",
    items: [{ keys: ["?"], action: "help.anywhere.showTheseShortcutsAnd" }],
  },
];

const DOCS = "https://denyszorinets.github.io/picturesque/docs";

/** The darktable guide, also linked when a folder is opened. */
export const DARKTABLE_GUIDE = `${DOCS}/getting-started/darktable.html`;

/** Guides opened in the browser from Help. */
export const GUIDES: { label: HelpKey; url: string }[] = [
  {
    label: "help.guide.firstImport",
    url: `${DOCS}/getting-started/first-import.html`,
  },
  {
    label: "help.guide.firstCull",
    url: `${DOCS}/getting-started/first-cull.html`,
  },
  {
    label: "help.guide.darktable",
    url: DARKTABLE_GUIDE,
  },
  { label: "help.guide.docs", url: `${DOCS}/` },
  {
    label: "help.guide.report",
    url: "https://github.com/denyszorinets/picturesque/issues",
  },
];
