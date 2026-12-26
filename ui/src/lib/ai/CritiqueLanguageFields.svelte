<script lang="ts">
  import { i18n, LANGUAGES, t } from "../i18n";

  interface Props {
    /** `""` writes in the language of the app. */
    language: string;
    /** Whether the background critic also translates the critiques there
     * are. */
    translate: boolean;
    /** Whether the background critic is on. */
    background: boolean;
  }

  let {
    language = $bindable(),
    translate = $bindable(),
    background,
  }: Props = $props();
</script>

<div class="language">
  <label class="inline">
    {t("critic.language")}

    <select bind:value={language} data-testid="critic-language">
      <option value=""
        >{t("critic.languageApp", {
          name: LANGUAGES[i18n.language]!.name,
        })}</option
      >
      {#each Object.entries(LANGUAGES) as [code, { name }] (code)}
        <option value={code}>{name}</option>
      {/each}
    </select>
  </label>
  <p class="hint muted">{t("critic.languageHint")}</p>
  {#if background}
    <label class="inline">
      <input
        type="checkbox"
        bind:checked={translate}
        data-testid="critic-translate"
      />
      {t("critic.translate")}
    </label>
  {/if}
</div>

<style>
  .language {
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
  }

  .inline {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    font-size: 0.9rem;
    flex-wrap: wrap;
  }

  .hint {
    margin: 0;
    font-size: 0.85rem;
  }
</style>
