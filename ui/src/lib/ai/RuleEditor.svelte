<script lang="ts">
  import { tick } from "svelte";
  import { t } from "../i18n";
  import type { PhotoRule, RuleCount } from "../api";
  import AddCondition from "./AddCondition.svelte";
  import {
    MAX_CONDITIONS,
    MAX_GROUPS,
    toRule,
    withChange,
    withCondition,
    withGroup,
    withoutCondition,
    withoutGroup,
    type DraftCondition,
    type DraftGroup,
    type DraftRule,
  } from "./photo-rule";
  import type { RuleChoices } from "./rule-choices.svelte";
  import { RuleCounter } from "./rule-count.svelte";
  import RuleConditionRow from "./RuleConditionRow.svelte";

  /** Chooses photos: groups of conditions, of which any one is enough. */
  interface Props {
    rule: DraftRule;
    onchange: (rule: DraftRule) => void;
    /** Names the editor for screen readers. */
    label: string;
    choices: RuleChoices;
    /** How many photos a rule matches. */
    count: (rule: PhotoRule) => Promise<RuleCount>;
  }

  let { rule, onchange, label, choices, count }: Props = $props();

  let root: HTMLElement | undefined = $state();

  const counter = new RuleCounter((asked) => count(asked));
  /** As text, so only a rule that asks for something else is counted. */
  const finished = $derived(JSON.stringify(toRule(rule)));
  $effect(() => {
    counter.ask(JSON.parse(finished) as PhotoRule | null);
    return () => counter.stop();
  });

  /** Changes the rule and moves the keyboard to a control within `focus`,
   * since the one just used may be gone. */
  async function change(next: DraftRule, focus = "") {
    onchange(next);
    await tick();
    const control = (within: string) =>
      root?.querySelector<HTMLElement>(`${within} :is(button, input, select)`);
    (control(focus) ?? control(""))?.focus();
  }

  function add(group: DraftGroup | null, condition: DraftCondition) {
    const next = withCondition(rule, group?.id ?? null, condition);
    void change(next, `[data-condition="${condition.id}"]`);
  }

  function remove(group: DraftGroup, condition: DraftCondition) {
    const near = group.all.find((c) => c.id !== condition.id);
    void change(
      withoutCondition(rule, condition.id),
      near ? `[data-condition="${near.id}"]` : "[data-group]",
    );
  }

  function addGroup() {
    const next = withGroup(rule);
    void change(next, `[data-group="${next.any.at(-1)!.id}"]`);
  }
</script>

<div
  class="editor"
  role="group"
  aria-label={label}
  bind:this={root}
  data-testid="rule-editor"
>
  {#if rule.any.length === 0}
    <p class="lead">{t("critic.rule.start")}</p>
    <AddCondition
      cameras={choices.cameras}
      onadd={(condition) => add(null, condition)}
    />
  {/if}
  {#each rule.any as group, i (group.id)}
    {@const lead = t(
      group.all.length === 0
        ? "critic.rule.emptyGroup"
        : group.all.length === 1
          ? "critic.rule.group"
          : "critic.rule.groupAll",
    )}
    {#if i > 0}
      <p class="either">{t("critic.rule.either")}</p>
    {/if}
    <div
      class="group"
      role="group"
      aria-label={lead}
      data-group={group.id}
      data-testid="rule-group"
    >
      <p class="lead">{lead}</p>
      {#each group.all as condition (condition.id)}
        <RuleConditionRow
          {condition}
          {choices}
          onchange={(to) => onchange(withChange(rule, to))}
          onremove={() => remove(group, condition)}
        />
      {/each}
      {#if group.all.length < MAX_CONDITIONS}
        <AddCondition
          cameras={choices.cameras}
          taken={group.all}
          onadd={(condition) => add(group, condition)}
        />
      {/if}
      {#if group.all.length === 0}
        <button
          class="link"
          onclick={() =>
            void change(withoutGroup(rule, group.id), "[data-group]")}
          data-testid="rule-remove-group">{t("common.cancel")}</button
        >
      {/if}
    </div>
  {/each}
  {#if rule.any.length > 0}
    <div class="actions">
      {#if rule.any.length < MAX_GROUPS && rule.any.every((g) => g.all.length > 0)}
        <button class="small" onclick={addGroup} data-testid="rule-add-group"
          >{t("critic.rule.addGroup")}</button
        >
      {/if}
      <button
        class="link"
        onclick={() => void change({ any: [] })}
        data-testid="rule-clear">{t("critic.rule.clear")}</button
      >
    </div>
  {/if}
  <p class="count" role="status" data-testid="rule-count">
    {#if counter.state.kind === "counted"}
      {t("critic.rule.count", {
        photos: counter.state.count.photos,
        count: counter.state.count.total,
      })}
    {:else if counter.state.kind === "counting"}
      <span class="muted">{t("critic.rule.counting")}</span>
    {:else if counter.state.kind === "failed"}
      <span class="error-text"
        >{t("critic.rule.countFailed", { error: counter.state.error })}</span
      >
    {:else}
      <span class="muted">{t("critic.rule.countLater")}</span>
    {/if}
  </p>
</div>

<style>
  .editor {
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
    padding-top: 0.35rem;
  }

  p {
    margin: 0;
  }

  .lead {
    font-size: 0.85rem;
    color: var(--muted);
  }

  .group {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.4rem;
    padding: 0.5rem 0.6rem;
    border-radius: var(--radius-sm);
    background: var(--surface-2);
  }

  .either {
    padding-left: 0.6rem;
    font-weight: 600;
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.4rem 1rem;
  }

  .small {
    padding: 0.25rem 0.6rem;
    font-size: 0.85rem;
  }

  .link {
    border: none;
    background: none;
    padding: 0;
    color: var(--muted);
    font-size: 0.85rem;
    text-decoration: underline;
    text-underline-offset: 2px;
  }

  .link:hover {
    background: none;
    color: var(--fg);
  }

  .count {
    font-weight: 600;
    font-size: 0.85rem;
  }

  .count span {
    font-weight: 400;
  }
</style>
