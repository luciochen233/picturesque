import { describe, expect, it } from "vitest";
import { BACKEND_TEXTS } from "./backend/texts";
import { I18n } from "./i18n.svelte";
import { LANGUAGES, type BackendCatalog } from "./languages";

const RUST = Object.values(
  import.meta.glob<string>("/../crates/*/src/**/*.rs", {
    query: "?raw",
    import: "default",
    eager: true,
  }),
);

/** Text with every placeholder, `{name}` or `{:.1}`, as `{}`, and Rust's
 * doubled braces single. */
function plain(text: string): string {
  return text
    .replace(/\{+[^{}\s"]*\}+/g, "{}")
    .replaceAll("{{", "{")
    .replaceAll("}}", "}");
}

/** The Rust sources, string literals as they read when running. */
const code = plain(
  RUST.join("\n")
    .replace(/\\\n\s*/g, "")
    .replaceAll('\\"', '"'),
);

/** `text` with something in each placeholder. */
function filled(text: string): string {
  return text.replace(/\{(\w+)\}/g, (_, name: string) => `<${name}>`);
}

function in_(language: string): I18n {
  const i18n = new I18n(LANGUAGES, () => [], null);
  i18n.choose(language);
  return i18n;
}

const translated = Object.entries(LANGUAGES).flatMap(([code, { backend }]) =>
  backend ? [[code, backend] as const] : [],
);

describe("texts of the backend", () => {
  it.each(BACKEND_TEXTS)("the backend still writes: %s", (text) => {
    expect(RUST.length).toBeGreaterThan(100);
    // Not `toContain`: a failure would print all of the code.
    expect(code.includes(plain(text))).toBe(true);
  });

  it("are listed once", () => {
    expect(new Set(BACKEND_TEXTS).size).toBe(BACKEND_TEXTS.length);
  });

  it.each(translated)(
    "%s fills in what the English text has",
    (code, backend: BackendCatalog) => {
      const i18n = in_(code);
      for (const [english, translation] of Object.entries(backend))
        expect(i18n.backend(filled(english)), english).toBe(
          filled(translation),
        );
    },
  );
});

describe("in Chinese", () => {
  const i18n = in_("zh-Hans");
  it.each([
    // A reason inside a sentence.
    [
      "Cannot use `/Volumes/Card` as the library folder: it is not writable. Choose an existing folder you can write to.",
      "无法将“/Volumes/Card”用作图库文件夹：无法写入。请选择一个你可以写入的现有文件夹。",
    ],
    [
      "Several critiques in a row failed: Cannot critique the photo: the model did not answer: timeout.",
      "连续多次点评失败：无法点评照片：模型没有响应：timeout。",
    ],
    // Pieces put together by the backend.
    [
      "Named in 24% of your recent critiques (12 photos); 2.1× as often (ISO above 3200)",
      "在你近期 24% 的点评中被提到（12 张照片）；出现频率是平时的 2.1 倍（ISO 高于 3200）",
    ],
    ["DSC_1.JPG: no RAW or image file", "DSC_1.JPG：没有 RAW 或图像文件"],
    ["Horizons are tilting", "地平线倾斜"],
    // Unknown text stays as it is.
    ["Something new: happened. Twice.", "Something new: happened. Twice."],
    ["", ""],
  ])("%s", (english, chinese) => {
    expect(i18n.backend(english)).toBe(chinese);
  });

  it("puts advice and its addition for a setting together", () => {
    const text = i18n.backend(
      `${BACKEND_TEXTS.find((t) => t.startsWith("Look for more light"))!} ${BACKEND_TEXTS.find((t) => t.startsWith("Your noisy photos"))!}`,
    );
    expect(text).toMatch(/^提高 ISO 之前.*降噪。你的噪点照片.*光线。$/);
  });
});

it("English stays as the backend wrote it", () => {
  expect(in_("en").backend("By date")).toBe("By date");
});
