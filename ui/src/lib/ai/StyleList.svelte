<script lang="ts">
  import { t } from "../i18n";
  import {
    countRulePhotos,
    photoFacets,
    projects,
    type CriticPreset,
  } from "../api";
  import { toRule, type DraftRule } from "./photo-rule";
  import { RuleChoices } from "./rule-choices.svelte";
  import { ruleProblemText, ruleText } from "./rule-text";
  import RuleEditor from "./RuleEditor.svelte";
  import { styleName, styleNote, type StyleDraft } from "./styles";

  /** The styles of critique: which run in the background, and for which
   * photos. */
  interface Props {
    styles: StyleDraft[];
  }

  let { styles = $bindable() }: Props = $props();

  const uid = $props.id();
  /** The style whose photos are being chosen. */
  let open = $state<CriticPreset | null>(null);

  const choices = new RuleChoices({ photoFacets, projects });
  $effect(() => void choices.load());

  function toggle(style: CriticPreset) {
    open = open === style ? null : style;
    // Photos may have come in since the settings were opened.
    if (open) void choices.load();
  }

  function change(style: CriticPreset, to: Partial<StyleDraft>) {
    styles = styles.map((s) => (s.style === style ? { ...s, ...to } : s));
  }

  function photosText(photos: DraftRule): string {
    const rule = toRule(photos);
    return rule
      ? t("critic.styles.photos", {
          photos: ruleText(rule, choices.projectTitle),
        })
      : t("critic.styles.unfinished", {
          problem: ruleProblemText(photos) ?? "",
        });
  }
</script>

<section class="styles" aria-labelledby="{uid}-title">
  <h3 id="{uid}-title">{t("critic.styles")}</h3>
  <p class="hint muted">{t("critic.stylesHint")}</p>
  <ul>
    {#each styles as s (s.style)}
      {@const name = styleName(s.style)}
      {@const editing = open === s.style}
      <li data-testid="critic-style-{s.style}">
        <div class="head">
          <strong>{name}</strong>
          <label class="run">
            <input
              type="checkbox"
              role="switch"
              checked={s.run}
              onchange={(e) =>
                change(s.style, { run: e.currentTarget.checked })}
              aria-label={t("critic.styles.runLabel", { style: name })}
              aria-describedby="{uid}-{s.style}-note"
              data-testid="critic-run-{s.style}"
            />
            {t("critic.styles.run")}
          </label>
        </div>
        <p class="hint muted" id="{uid}-{s.style}-note">{styleNote(s.style)}</p>
        <div class="photos">
          <span
            class:idle={!s.run}
            class:missing={!toRule(s.photos)}
            data-testid="critic-photos-{s.style}">{photosText(s.photos)}</span
          >
          <button
            class="link"
            aria-expanded={editing}
            aria-controls="{uid}-{s.style}-rule"
            aria-label={t(
              editing
                ? "critic.styles.closeLabel"
                : "critic.styles.changeLabel",
              { style: name },
            )}
            onclick={() => toggle(s.style)}
            data-testid="critic-choose-{s.style}"
            >{t(
              editing ? "critic.styles.close" : "critic.styles.change",
            )}</button
          >
        </div>
        <div id="{uid}-{s.style}-rule" hidden={!editing}>
          {#if editing}
            <RuleEditor
              rule={s.photos}
              onchange={(photos) => change(s.style, { photos })}
              label={t("critic.rule.label", { style: name })}
              {choices}
              count={countRulePhotos}
            />
          {/if}
        </div>
      </li>
    {/each}
  </ul>
</section>

<style>
  .styles {
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
  }

  h3 {
    font-size: 0.9rem;
  }

  .hint {
    margin: 0;
    font-size: 0.85rem;
  }

  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  li {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    padding: 0.6rem 0.75rem;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    font-size: 0.9rem;
  }

  .head,
  .photos {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.2rem 1rem;
  }

  .run {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    font-size: 0.85rem;
  }

  .photos span {
    overflow-wrap: anywhere;
  }

  .idle {
    color: var(--muted);
  }

  .missing {
    color: var(--warn);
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
</style>
