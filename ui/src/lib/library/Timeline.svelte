<script lang="ts">
  import { untrack } from "svelte";
  import { i18n, t } from "../i18n";
  import { menuPoint } from "../components/menu";
  import {
    cardsOf,
    computeLayout,
    rowTopOf,
    visibleRows,
    type Layout,
    type Section,
  } from "./layout";
  import GroupHeader from "./GroupHeader.svelte";
  import type { GroupRun } from "./groups";
  import type { ClickKeys, Selection } from "./selection.svelte";
  import SeriesFrames from "./SeriesFrames.svelte";
  import type { MenuTarget } from "./series-menu";
  import { stackOf } from "./stack";
  import type { LibraryStore } from "./store.svelte";
  import Tile from "./Tile.svelte";
  import { hasLeaves, leafColor, opensLeaf, seriesLabel } from "./series-label";

  interface Props {
    store: LibraryStore;
    selection: Selection;
    /** Double-click or Enter on a photo. */
    onopen?: (index: number) => void;
    /** Called with the current layout, for keyboard navigation. */
    onlayout?: (layout: Layout) => void;
    /** Called with the ids of the loaded photos on screen, and the index
     * of the first one. */
    onvisible?: (photoIds: number[], first: number) => void;
    /** Whether series are stacked to their best photo. */
    stacked?: boolean;
    /** Stacked series the user expanded. */
    expanded?: ReadonlySet<number>;
    /** The stack button of a series was pressed, on photo `photoId`. */
    onstack?: (seriesId: number, photoId: number) => void;
    /** Show quality scores on tiles. */
    showQuality?: boolean;
    /** The header of a series was clicked. */
    onselectrun?: (run: GroupRun, keys: ClickKeys) => void;
    /** Compare or Split was pressed on the header of a series. */
    oncompare?: (seriesId: number) => void;
    onsplit?: (seriesId: number) => void;
    /** A photo or a series was right-clicked at a point of the window. */
    onmenu?: (target: MenuTarget, at: { x: number; y: number }) => void;
  }

  let {
    store,
    selection,
    onopen,
    onlayout,
    onvisible,
    stacked = false,
    expanded = new Set(),
    onstack,
    showQuality = false,
    onselectrun,
    oncompare,
    onsplit,
    onmenu,
  }: Props = $props();

  // Leaves room for series frames between tiles.
  const GAP = 12;
  const HEADER = 44;
  /** Between a card's edge and its tiles, and between cards. */
  const CARD_PAD = 12;
  const CARD_GAP = 28;
  const OVERSCAN = 600;
  /** Below this width, headers show only the icons of their actions. */
  const NARROW = 760;

  let viewport: HTMLDivElement | undefined = $state();
  let width = $state(0);
  let height = $state(0);
  let scrollTop = $state(0);

  const computed = $derived(
    computeLayout(
      store.sections,
      {
        width: Math.max(0, width),
        minTile: 180,
        gap: GAP,
        headerHeight: HEADER,
      },
      store.runs && {
        runs: store.runs,
        headerHeight: HEADER,
        gap: CARD_GAP,
        pad: CARD_PAD,
      },
    ),
  );
  $effect(() => {
    onlayout?.(computed);
  });
  const rows = $derived(
    visibleRows(computed.rows, scrollTop, height, OVERSCAN),
  );
  // Whole cards, however few of their rows are on screen.
  const cards = $derived(cardsOf(rows));

  $effect(() => {
    if (!viewport) return;
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      width = entry.contentRect.width;
      height = entry.contentRect.height;
    });
    observer.observe(viewport);
    return () => observer.disconnect();
  });

  // Load the photos the visible rows need.
  $effect(() => {
    let last = -1;
    for (const r of rows)
      if (r.kind === "tiles") last = Math.max(last, r.end - 1);
    if (last >= 0) void store.ensureLoaded(last);
  });

  // Report the photos on screen (without overscan).
  $effect(() => {
    if (!onvisible) return;
    const ids: number[] = [];
    let first = -1;
    for (const r of visibleRows(computed.rows, scrollTop, height, 0))
      if (r.kind === "tiles")
        for (let i = r.start; i < r.end; i++) {
          const photo = store.photos[i];
          if (!photo) continue;
          if (first < 0) first = i;
          ids.push(photo.id);
        }
    onvisible(ids, Math.max(0, first));
  });

  /** The photo last kept in view, and where its row was. */
  let kept: { id: number | undefined; top: number } | null = null;

  // Keep the focused photo in view. When only the layout changed (a
  // refresh), the view follows a photo that was on screen, but does not
  // jump back to one the user scrolled away from.
  $effect(() => {
    const focus = selection.focus;
    const { rows, tile } = computed;
    if (!viewport) return;
    const top = focus === null ? null : rowTopOf(rows, focus);
    const before = kept;
    if (focus === null || top === null) {
      kept = null;
      return;
    }
    kept = { id: untrack(() => store.photos[focus]?.id), top };
    const { scrollTop: from, clientHeight } = viewport;
    if (
      before &&
      before.id === kept.id &&
      kept.id !== undefined &&
      (before.top + tile <= from || before.top >= from + clientHeight)
    )
      return;
    if (top < from) viewport.scrollTop = top - HEADER;
    else if (top + tile > from + clientHeight)
      viewport.scrollTop = top + tile - clientHeight + GAP;
  });

  let frame = 0;
  function onscroll() {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => (scrollTop = viewport?.scrollTop ?? 0));
  }

  const dayFormat = $derived(
    new Intl.DateTimeFormat(i18n.language, {
      weekday: "short",
      day: "numeric",
      month: "long",
      year: "numeric",
    }),
  );

  function dayLabel(section: Section): string {
    if (section.label) return section.label;
    if (section.day === null) return t("timeline.noDate");
    const [y, m, d] = section.day.split("-").map(Number);
    return dayFormat.format(new Date(y!, (m ?? 1) - 1, d ?? 1));
  }

  const keysOf = (e: MouseEvent): ClickKeys => ({
    shift: e.shiftKey,
    toggle: e.ctrlKey || e.metaKey,
  });

  /** Whether every photo of a run is selected. */
  const isSelected = ({ start, group }: GroupRun) =>
    selection.hasRange(start, start + group.count - 1);

  /** The button in a series' header that shows its stacked photos or stacks
   * them again, when there is anything to show. */
  function stackRun({ group }: GroupRun) {
    const id = group.series_id;
    if (!stacked || id === null) return undefined;
    if (!expanded.has(id) && group.count === group.size) return undefined;
    return () => onstack?.(id, id);
  }

  // The web view's own menu (Reload, Save image) has no place here.
  function oncontextmenu(e: MouseEvent) {
    e.preventDefault();
    const at = e.target instanceof Element ? e.target : null;
    const tile = at?.closest<HTMLElement>("[data-index]")?.dataset.index;
    const card = at?.closest<HTMLElement>("[data-card]")?.dataset.card;
    const index = Number(tile ?? card);
    if (tile !== undefined || card !== undefined)
      onmenu?.({ index, header: tile === undefined }, menuPoint(e));
  }
</script>

<div
  class="viewport"
  bind:this={viewport}
  {onscroll}
  {oncontextmenu}
  data-testid="timeline"
  role="presentation"
  tabindex="-1"
>
  <div class="canvas" style:height={`${computed.height}px`}>
    {#each cards as card (card.run.start)}
      <div
        class="card"
        class:selected={isSelected(card.run)}
        style:top={`${card.top}px`}
        style:height={`${card.height}px`}
        data-testid="series-card"
        data-series-id={card.run.group.series_id}
        data-card={card.run.start}
      ></div>
    {/each}
    {#each rows as row (row.kind + row.top)}
      {#if row.kind === "header"}
        <div
          class="header"
          style:top={`${row.top}px`}
          style:height={`${row.height}px`}
          data-testid="day-header"
          data-day={row.section.day ?? "none"}
        >
          <h3>{dayLabel(row.section)}</h3>
          <span class="muted">
            {[
              ...store.places(row.section),
              t("count.photos", { count: row.section.count }),
            ].join(" · ")}
          </span>
        </div>
      {:else if row.kind === "group"}
        {@const { run } = row.card}
        {@const seriesId = run.group.series_id}
        <div
          class="group"
          style:top={`${row.top}px`}
          style:height={`${row.height}px`}
          data-card={run.start}
        >
          <GroupHeader
            group={run.group}
            selected={isSelected(run)}
            narrow={width < NARROW}
            onselect={(e) => onselectrun?.(run, keysOf(e))}
            oncompare={() => seriesId !== null && oncompare?.(seriesId)}
            onsplit={() => seriesId !== null && onsplit?.(seriesId)}
            onmenu={(at) => onmenu?.({ index: run.start, header: true }, at)}
            onstack={stackRun(run)}
            expanded={seriesId !== null && expanded.has(seriesId)}
          />
        </div>
      {:else}
        <div
          class="row"
          style:top={`${row.top}px`}
          style:left={`${computed.inset}px`}
          style:gap={`${GAP}px`}
          data-card={row.card?.run.start}
        >
          <SeriesFrames
            photos={store.photos}
            start={row.start}
            end={row.end}
            tile={computed.tile}
            gap={GAP}
            series={store.runs === null}
          />
          <!-- Keyed by photo too: a reused <img> keeps showing the previous
               photo until the new thumbnail has loaded. -->
          {#each { length: row.end - row.start } as _, k (`${row.start + k}:${store.photos[row.start + k]?.id}`)}
            {@const index = row.start + k}
            {@const photo = store.photos[index]}
            {#if photo}
              {@const leaves = hasLeaves(photo)}
              <Tile
                {photo}
                {index}
                size={computed.tile}
                selected={selection.has(index)}
                focused={selection.focus === index}
                onclick={(e) => selection.click(index, keysOf(e))}
                ondblclick={() => onopen?.(index)}
                ontoggle={() => selection.click(index, { toggle: true })}
                selecting={selection.size > 1}
                stack={stackOf(photo, stacked, expanded)}
                {showQuality}
                label={leaves
                  ? seriesLabel(photo, opensLeaf(store.photos, index))
                  : null}
                leaf={leaves ? leafColor(photo) : null}
                onstack={() =>
                  photo.series_id !== null &&
                  onstack?.(photo.series_id, photo.id)}
              />
            {:else}
              <div
                class="placeholder"
                style:width={`${computed.tile}px`}
                style:height={`${computed.tile}px`}
              ></div>
            {/if}
          {/each}
        </div>
      {/if}
    {/each}
  </div>
</div>

<style>
  .viewport {
    position: relative;
    overflow-y: auto;
    height: 100%;
    /* Room for series frames at the edges. */
    padding: 0 6px 6px;
    outline: none;
  }

  .canvas {
    position: relative;
  }

  .card,
  .header,
  .group,
  .row {
    position: absolute;
    left: 0;
    right: 0;
  }

  /* A series: one raised card around its header and every row. */
  .card {
    border: 1px solid var(--group-border);
    border-radius: 12px;
    background: var(--group);
  }

  .card.selected {
    border-color: var(--info);
    box-shadow: 0 0 0 1px var(--info);
  }

  .header {
    display: flex;
    align-items: baseline;
    gap: 0.8rem;
    padding-top: 0.9rem;
  }

  .header h3 {
    font-size: 1rem;
  }

  .header span {
    font-size: 0.85rem;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .row {
    display: flex;
  }

  .placeholder {
    border-radius: 6px;
    background: var(--surface-2);
  }
</style>
