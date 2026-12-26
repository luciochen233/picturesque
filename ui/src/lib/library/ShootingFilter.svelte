<script lang="ts">
  import { t } from "../i18n";
  import type { NumberRange } from "../api";
  import type { Filters } from "./filters.svelte";
  import {
    SETTINGS,
    STOPS,
    settingValue,
    withEnd,
    type Setting,
  } from "./shooting";

  /** Ranges of ISO, shutter speed, aperture and focal length. */
  interface Props {
    filters: Filters;
  }

  let { filters }: Props = $props();

  const ENDS = [
    { end: "min", label: "filter.settingFrom" },
    { end: "max", label: "filter.settingTo" },
  ] as const;

  /** Whether a value would leave nothing between the two ends. */
  function beyond(range: NumberRange, end: keyof NumberRange, value: number) {
    return end === "min"
      ? range.max !== undefined && value > range.max
      : range.min !== undefined && value < range.min;
  }

  function choose(setting: Setting, end: keyof NumberRange, value: string) {
    filters.shooting = withEnd(
      filters.shooting,
      setting,
      end,
      value === "" ? null : Number(value),
    );
  }
</script>

{#each SETTINGS as setting (setting)}
  {@const name = t(`filter.setting.${setting}`)}
  {@const range = filters.shooting[setting] ?? {}}
  <div class="setting" role="group" aria-label={name}>
    <span>{name}</span>
    <div class="ends">
      {#each ENDS as { end, label } (end)}
        {#if end === "max"}<span aria-hidden="true">–</span>{/if}
        <select
          value={range[end] ?? ""}
          onchange={(e) => choose(setting, end, e.currentTarget.value)}
          aria-label={t(label, { setting: name })}
          data-testid={`filter-${setting}-${end}`}
        >
          <option value="">{t("filter.any")}</option>
          {#each STOPS[setting] as stop (stop)}
            <option value={stop} disabled={beyond(range, end, stop)}
              >{settingValue(setting, stop)}</option
            >
          {/each}
        </select>
      {/each}
    </div>
  </div>
{/each}

<style>
  .setting {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    font-size: 0.85rem;
  }

  .ends {
    display: flex;
    align-items: center;
    gap: 0.35rem;
  }

  select {
    flex: 1;
    min-width: 0;
  }
</style>
