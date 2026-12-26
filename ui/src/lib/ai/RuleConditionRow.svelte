<script lang="ts">
  import { t } from "../i18n";
  import Icon from "../components/Icon.svelte";
  import { projectTitle } from "../library/project-title";
  import { settingValue, STOPS } from "../library/shooting";
  import {
    conditionProblem,
    FLAGS,
    FORMATS,
    SPANS,
    STARS,
    toCondition,
    valueText,
    type DraftCondition,
    type Measure,
    type Span,
  } from "./photo-rule";
  import type { RuleChoices } from "./rule-choices.svelte";
  import { conditionText, example, problemText, sentence } from "./rule-text";
  import RuleNameInput from "./RuleNameInput.svelte";

  /** One condition of a photo rule, to change or remove. */
  interface Props {
    condition: DraftCondition;
    choices: RuleChoices;
    onchange: (condition: DraftCondition) => void;
    onremove: () => void;
  }

  let { condition, choices, onchange, onremove }: Props = $props();

  const uid = $props.id();
  const problem = $derived(conditionProblem(condition));
  const formats = Object.entries(FORMATS) as [keyof typeof FORMATS, string][];
  /** A suggested project can go again as photos arrive, so only those the
   * user kept or made are offered. */
  const projects = $derived(
    (choices.projects ?? []).filter((p) => !p.suggested),
  );

  const name = $derived.by(() => {
    switch (condition.kind) {
      case "range":
        return condition.measure === "faces"
          ? t("loupe.faces")
          : t(`filter.setting.${condition.measure}`);
      case "flag":
        return t("filter.flag");
      case "rating":
        return t("filter.rating");
      case "best":
        return t("filter.series");
      case "format":
        return t("critic.rule.format");
      default:
        return t(`filter.${condition.kind}`);
    }
  });

  /** The condition with some of its values changed. */
  const change = (to: object) =>
    onchange({ ...condition, ...to } as DraftCondition);

  function asSentence(c: DraftCondition): string {
    const plain = toCondition(c);
    return sentence(plain, conditionText(plain, choices.projectTitle));
  }

  const spanText = (measure: Measure, span: Span) =>
    span === "max" || span === "min"
      ? t(`critic.rule.span.${span}.${measure}`)
      : t(`critic.rule.span.${span}`);

  /** Usual values to choose from while typing. */
  const usual = (measure: Measure) =>
    measure === "faces"
      ? []
      : STOPS[measure].map((stop) => ({
          value: valueText(measure, stop),
          label: settingValue(measure, stop),
        }));
</script>

<div
  class="row"
  role="group"
  aria-label={name}
  data-condition={condition.id}
  data-testid="rule-condition"
>
  <span class="name" aria-hidden="true">{name}</span>
  <span class="value">
    {#if condition.kind === "flag"}
      <select
        value={condition.flag}
        onchange={(e) => change({ flag: e.currentTarget.value })}
        aria-label={name}
        data-testid="rule-flag"
      >
        {#each FLAGS as flag (flag)}
          <option value={flag}>{asSentence({ ...condition, flag })}</option>
        {/each}
      </select>
    {:else if condition.kind === "rating"}
      <select
        value={condition.min}
        onchange={(e) => change({ min: Number(e.currentTarget.value) })}
        aria-label={name}
        data-testid="rule-rating"
      >
        {#each STARS as min (min)}
          <option value={min}>{asSentence({ ...condition, min })}</option>
        {/each}
      </select>
    {:else if condition.kind === "best"}
      <span>{asSentence(condition)}</span>
    {:else if condition.kind === "format"}
      <select
        value={condition.format}
        onchange={(e) => change({ format: e.currentTarget.value })}
        aria-label={name}
        data-testid="rule-format"
      >
        {#each formats as [format, label] (format)}
          <option value={format}
            >{format === "heif" ? t("critic.rule.heif") : label}</option
          >
        {/each}
      </select>
    {:else if condition.kind === "camera" || condition.kind === "lens"}
      <RuleNameInput
        kind={condition.kind}
        value={condition.name}
        known={condition.kind === "camera" ? choices.cameras : choices.lenses}
        label={name}
        describedby={problem ? `${uid}-problem` : undefined}
        onchange={(to) => change({ name: to })}
      />
    {:else if condition.kind === "range"}
      {@const { measure, span } = condition}
      {#if measure === "aperture"}<span>f/</span>{/if}
      <input
        type="text"
        value={condition.value}
        oninput={(e) => change({ value: e.currentTarget.value })}
        list="{uid}-usual"
        placeholder={example(measure)}
        aria-label={name}
        aria-invalid={problem === "unclear"}
        aria-describedby={problem ? `${uid}-problem` : undefined}
        spellcheck="false"
        data-testid="rule-value"
      />
      {#if measure === "focal_length" && span !== "between"}<span
          >{t("critic.rule.mm")}</span
        >{/if}
      <select
        value={span}
        onchange={(e) => change({ span: e.currentTarget.value })}
        aria-label={t("critic.rule.limit", { label: name })}
        data-testid="rule-span"
      >
        {#each SPANS as option (option)}
          <option value={option}>{spanText(measure, option)}</option>
        {/each}
      </select>
      {#if span === "between"}
        {#if measure === "aperture"}<span>f/</span>{/if}
        <input
          type="text"
          value={condition.to}
          oninput={(e) => change({ to: e.currentTarget.value })}
          list="{uid}-usual"
          aria-label={t("critic.rule.upTo", { label: name })}
          aria-invalid={problem === "unclear"}
          aria-describedby={problem ? `${uid}-problem` : undefined}
          spellcheck="false"
          data-testid="rule-to"
        />
        {#if measure === "focal_length"}<span>{t("critic.rule.mm")}</span>{/if}
      {/if}
      <datalist id="{uid}-usual">
        {#each usual(measure) as stop (stop.value)}
          <option value={stop.value}>{stop.label}</option>
        {/each}
      </datalist>
    {:else if condition.kind === "project"}
      {@const { project } = condition}
      <select
        value={project === null ? "" : String(project)}
        onchange={(e) => change({ project: Number(e.currentTarget.value) })}
        aria-label={name}
        aria-describedby={problem ? `${uid}-problem` : undefined}
        data-testid="rule-project"
      >
        {#if project === null}
          <option value="" disabled>{t("critic.rule.choose")}</option>
        {:else if !projects.some((p) => p.id === project)}
          <option value={String(project)}>{asSentence(condition)}</option>
        {/if}
        {#each projects as p (p.id)}
          <option value={String(p.id)}>{projectTitle(p)}</option>
        {/each}
      </select>
    {/if}
  </span>
  <button
    class="remove"
    onclick={onremove}
    aria-label={t("critic.rule.remove", {
      condition: problem ? name : asSentence(condition),
    })}
    title={t("critic.rule.remove", {
      condition: problem ? name : asSentence(condition),
    })}
    data-testid="rule-remove"><Icon name="x-mark" /></button
  >
  {#if problem}
    <p class="note missing" id="{uid}-problem" data-testid="rule-problem">
      {problemText(condition, problem)}
    </p>
  {/if}
  {#if condition.kind === "best"}
    <p class="note muted">{t("critic.rule.bestHint")}</p>
  {:else if condition.kind === "range" && condition.measure === "focal_length"}
    <p class="note muted">{t("critic.rule.focalHint")}</p>
  {/if}
</div>

<style>
  .row {
    display: grid;
    grid-template-columns: 6.5rem minmax(0, auto) auto;
    align-items: center;
    gap: 0.2rem 0.6rem;
    font-size: 0.85rem;
  }

  .name {
    color: var(--muted);
  }

  .value {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.35rem;
  }

  .value select,
  .value input {
    padding: 0.25rem 0.45rem;
    max-width: 100%;
  }

  .value input {
    width: 5.5rem;
  }

  .remove {
    padding: 0.2rem;
    border: none;
    background: none;
    color: var(--muted);
  }

  .remove:hover {
    color: var(--fg);
  }

  .note {
    grid-column: 2 / -1;
    margin: 0;
    font-size: 0.8rem;
  }

  .missing {
    color: var(--warn);
  }
</style>
