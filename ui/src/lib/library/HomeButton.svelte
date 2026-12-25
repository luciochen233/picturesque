<script lang="ts">
  import { t } from "../i18n";
  import Icon from "../components/Icon.svelte";

  /** The way back to the grid from the views that cover it. */
  interface Props {
    onclick: () => void;
    testid: string;
  }

  let { onclick, testid }: Props = $props();
</script>

<button
  type="button"
  class="home"
  {onclick}
  title={t("loupe.homeTitle")}
  data-testid={testid}><Icon name="home" /> {t("loupe.home")}</button
>

<style>
  .home {
    flex-shrink: 0;
    height: 2.5rem;
    padding: 0 1.1rem 0 0.9rem;
    background: #34342f;
    border-color: #6b6b66;
    color: #fff;
    font-size: 1rem;
    font-weight: 600;
    --icon-size: 1.35rem;
  }

  .home:hover {
    background: #45453f;
    border-color: #9a9a94;
  }
</style>
