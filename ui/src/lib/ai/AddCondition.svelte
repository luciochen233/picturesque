<script lang="ts">
  import { t } from "../i18n";
  import type { DraftCondition } from "./photo-rule";
  import {
    commonSuggestions,
    fitting,
    moreSuggestions,
  } from "./rule-suggestions";

  /** Conditions to add with a click: what people ask for most first, the
   * rest behind "More". */
  interface Props {
    /** The library's cameras, the most used first. */
    cameras: readonly string[];
    /** What the group already asks for; with any, the conditions stay folded
     * until asked for. */
    taken?: readonly DraftCondition[];
    onadd: (condition: DraftCondition) => void;
  }

  let { cameras, taken = [], onadd }: Props = $props();

  const uid = $props.id();
  let asked = $state(false);
  let more = $state(false);
  const open = $derived(asked || taken.length === 0);
  const common = $derived(fitting(commonSuggestions(cameras), taken));
  const others = $derived(fitting(moreSuggestions(), taken));

  function add(condition: DraftCondition) {
    asked = false;
    more = false;
    onadd(condition);
  }
</script>

{#if taken.length > 0}
  <button
    class="small"
    aria-expanded={open}
    aria-controls={uid}
    onclick={() => (asked = !asked)}
    data-testid="rule-narrow">{t("critic.rule.narrow")}</button
  >
{/if}
<div class="choices" id={uid} hidden={!open}>
  {#if open}
    {#each more ? [...common, ...others] : common as s (s.id)}
      <button
        class="choice"
        onclick={() => add(s.make())}
        data-testid="rule-add-{s.id}">{s.label}</button
      >
    {/each}
    <button
      class="more"
      aria-expanded={more}
      onclick={() => (more = !more)}
      data-testid="rule-more"
      >{t(more ? "critic.rule.fewer" : "critic.rule.more")}</button
    >
  {/if}
</div>

<style>
  .choices {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
  }

  .choices[hidden] {
    display: none;
  }

  .choice {
    padding: 0.2rem 0.55rem;
    font-size: 0.82rem;
    border-radius: 999px;
  }

  .small {
    padding: 0.2rem 0.55rem;
    font-size: 0.82rem;
  }

  .more {
    border: none;
    background: none;
    padding: 0.2rem 0.3rem;
    color: var(--muted);
    font-size: 0.82rem;
    text-decoration: underline;
    text-underline-offset: 2px;
  }

  .more:hover {
    background: none;
    color: var(--fg);
  }
</style>
