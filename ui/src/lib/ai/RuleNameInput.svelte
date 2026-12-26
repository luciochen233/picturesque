<script lang="ts">
  import { tick } from "svelte";
  import { t } from "../i18n";
  import { unknownName } from "./rule-choices.svelte";

  /** A camera or lens of the library, or part of a name to type. */
  interface Props {
    kind: "camera" | "lens";
    value: string;
    /** The library's names, the most used first. */
    known: readonly string[];
    label: string;
    describedby?: string;
    onchange: (value: string) => void;
  }

  let { kind, value, known, label, describedby, onchange }: Props = $props();

  /** The list's entry for typing; no camera is called that. */
  const TYPED = "\u0000";

  /** Whether the user chose to type, or to take a name from the list. */
  let choseTyping = $state<boolean | null>(null);
  const typing = $derived(
    known.length === 0 ||
      (choseTyping ?? (value !== "" && !known.includes(value))),
  );
  const unknown = $derived(typing && unknownName(value, known));

  let list: HTMLSelectElement | undefined = $state();
  let field: HTMLInputElement | undefined = $state();

  async function choose(chosen: string) {
    choseTyping = chosen === TYPED;
    // What was chosen before stays, to be shortened.
    if (!choseTyping) onchange(chosen);
    await tick();
    (choseTyping ? field : list)?.focus();
  }
</script>

{#if known.length > 0}
  <select
    bind:this={list}
    value={typing ? TYPED : value}
    onchange={(e) => void choose(e.currentTarget.value)}
    aria-label={label}
    aria-describedby={describedby}
    data-testid="rule-name-choice"
  >
    <option value="" disabled>{t("critic.rule.choose")}</option>
    {#each known as name (name)}
      <option value={name}>{name}</option>
    {/each}
    <option value={TYPED}>{t("critic.rule.part")}</option>
  </select>
{/if}
{#if typing}
  <input
    type="text"
    bind:this={field}
    {value}
    oninput={(e) => onchange(e.currentTarget.value)}
    aria-label={t("critic.rule.nameOf", { label })}
    aria-describedby={describedby}
    spellcheck="false"
    data-testid="rule-name"
  />
{/if}
{#if unknown}
  <span class="hint muted" data-testid="rule-name-hint"
    >{t(
      kind === "camera" ? "critic.rule.noCamera" : "critic.rule.noLens",
    )}</span
  >
{/if}

<style>
  select,
  input {
    padding: 0.25rem 0.45rem;
    max-width: 100%;
  }

  input {
    width: 11rem;
  }

  .hint {
    flex-basis: 100%;
    font-size: 0.8rem;
  }
</style>
