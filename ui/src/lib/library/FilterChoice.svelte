<script lang="ts" generics="T extends string | boolean | null">
  /** One of several values, as a row of buttons. */
  interface Props {
    label: string;
    options: readonly { value: T; label: string; title?: string }[];
    value: T;
    /** The buttons' test ids are this and their value. */
    testid: string;
  }

  let { label, options, value = $bindable(), testid }: Props = $props();
</script>

<div class="toggles" role="radiogroup" aria-label={label}>
  {#each options as option (option.value)}
    <button
      role="radio"
      aria-checked={value === option.value}
      class:on={value === option.value}
      title={option.title}
      onclick={() => (value = option.value)}
      data-testid={`${testid}-${option.value}`}>{option.label}</button
    >
  {/each}
</div>

<style>
  .toggles {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
  }

  button {
    padding: 0.2rem 0.55rem;
    font-size: 0.82rem;
    border-radius: 999px;
  }

  button.on {
    background: var(--fg);
    color: var(--bg);
    border-color: var(--fg);
  }
</style>
