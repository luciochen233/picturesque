<script lang="ts">
  import { t } from "../i18n";
  import Icon from "../components/Icon.svelte";
  import type { Regroup } from "./regroup.svelte";
  import type { SeriesCut } from "./series-cut.svelte";
  import SplitButton from "./SplitButton.svelte";

  /** Merge and Split in the library's bar, always there where series have
   * sections of their own. */
  interface Props {
    regroup: Regroup;
    cut: SeriesCut;
  }

  let { regroup, cut }: Props = $props();

  const title = $derived(
    regroup.mergeable ? t("group.mergeTitle") : t("group.mergeNeeds"),
  );
</script>

<div class="tools" role="group" aria-label={t("group.tools")}>
  <span class="merge" {title}>
    <button
      onclick={() => void regroup.mergeSelected()}
      disabled={!regroup.mergeable}
      {title}
      data-testid="merge-series"><Icon name="link" /> {t("group.merge")}</button
    >
  </span>
  <SplitButton {cut} testid="split-series" />
</div>

<style>
  .tools,
  .merge {
    display: inline-flex;
    gap: 0.35rem;
  }

  .merge:has(button:disabled) {
    cursor: not-allowed;
  }

  button {
    height: 2rem;
    padding: 0.2rem 0.7rem;
    font-size: 0.85rem;
  }

  /* The tooltip of a disabled button comes from around it. */
  button:disabled {
    pointer-events: none;
  }
</style>
