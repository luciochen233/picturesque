<script lang="ts">
  import Icon from "./Icon.svelte";
  import { moveInMenu, placeMenu, type OpenMenu } from "./menu";

  interface Props extends OpenMenu {
    /** The menu is done: an entry was chosen, or it was dismissed. */
    onclose: () => void;
  }

  let { x, y, label, items, onclose }: Props = $props();

  let menu = $state<HTMLElement>();
  let width = $state(0);
  let height = $state(0);
  const left = $derived(placeMenu(x, width, window.innerWidth));
  const top = $derived(placeMenu(y, height, window.innerHeight));

  let current = $state(0);

  /** What had the focus before the menu, which gets it back. */
  const opener = document.activeElement;

  $effect(() => {
    menu?.focus({ preventScroll: true });
    return () => {
      if (opener instanceof HTMLElement) opener.focus({ preventScroll: true });
    };
  });

  $effect(() => {
    const entry = menu?.querySelectorAll<HTMLElement>("[role=menuitem]");
    entry?.[current]?.focus({ preventScroll: true });
  });

  function choose(index: number) {
    const item = items[index];
    onclose();
    item?.run();
  }

  // Captured first: while the menu is open, no key reaches the view below.
  function onkeydown(e: KeyboardEvent) {
    e.stopImmediatePropagation();
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const to = moveInMenu(e.key, current, items.length);
    if (to !== null) current = to;
    else if (e.key === "Enter" || e.key === " ") choose(current);
    else if (e.key === "Escape" || e.key === "Tab") onclose();
    e.preventDefault();
  }

  function outside(e: Event) {
    if (!(e.target instanceof Node && menu?.contains(e.target))) onclose();
  }
</script>

<svelte:window
  onkeydowncapture={onkeydown}
  onpointerdowncapture={outside}
  onscrollcapture={outside}
  onwheelcapture={outside}
  onblur={onclose}
  onresize={onclose}
/>

<div
  class="menu"
  role="menu"
  tabindex="-1"
  aria-label={label}
  bind:this={menu}
  bind:offsetWidth={width}
  bind:offsetHeight={height}
  style:left={`${left}px`}
  style:top={`${top}px`}
  oncontextmenu={(e) => e.preventDefault()}
  data-testid="context-menu"
>
  {#each items as item, i (item.id)}
    {#if item.separated && i > 0}
      <div class="line" role="separator"></div>
    {/if}
    <button
      role="menuitem"
      tabindex="-1"
      class:current={i === current}
      onpointermove={() => (current = i)}
      onclick={() => choose(i)}
      data-testid={`menu-${item.id}`}
    >
      <span class="mark"
        >{#if item.icon}<Icon name={item.icon} />{/if}</span
      >
      <span class="text">{item.label}</span>
      {#if item.key}<kbd aria-hidden="true">{item.key}</kbd>{/if}
    </button>
  {/each}
</div>

<style>
  .menu {
    position: fixed;
    z-index: 25;
    min-width: 14rem;
    max-width: calc(100vw - 16px);
    max-height: calc(100vh - 16px);
    overflow-y: auto;
    padding: 5px;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--surface);
    box-shadow: var(--shadow-lg);
    outline: none;
    user-select: none;
  }

  button {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    width: 100%;
    padding: 0.35rem 0.6rem;
    border: none;
    border-radius: var(--radius-sm);
    background: none;
    font-size: 0.88rem;
    text-align: left;
    outline: none;
  }

  /* The entry the keys act on: marked by a bar too, not by color alone. */
  button.current {
    background: color-mix(in srgb, var(--accent) 18%, var(--surface));
    box-shadow: inset 3px 0 0 var(--accent);
  }

  .mark {
    display: inline-flex;
    width: 1.15rem;
    color: var(--muted);
  }

  .text {
    flex: 1;
  }

  kbd {
    padding: 0 0.4em;
    border: 1px solid var(--border);
    border-radius: 4px;
    color: var(--muted);
    font-family: inherit;
    font-size: 0.75rem;
  }

  .line {
    height: 1px;
    margin: 5px 6px;
    background: var(--border);
  }
</style>
