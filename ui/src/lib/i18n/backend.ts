import type { BackendCatalog } from "./languages";

/** How two translated pieces are put together in a language. */
export type Join = {
  /** "First sentence. Second sentence." */
  sentences: (first: string, second: string) => string;
  /** "one thing; another" */
  clauses: (first: string, second: string) => string;
  /** "file name: what happened" */
  about: (first: string, second: string) => string;
};

type Template = { pattern: RegExp; names: string[]; translation: string };

const PLACEHOLDER = /\{(\w+)\}/g;
/** Texts kept translated: lists show the same few again and again. */
const KEEP = 500;

/** Finds the translation of a text the backend wrote in English
 * (`backend/texts.ts`): as it is, by a template with something filled in,
 * or piece by piece. What it does not know stays English. */
export class BackendTranslator {
  private readonly exact = new Map<string, string>();
  private readonly templates: Template[] = [];
  private readonly known = new Map<string, string>();

  constructor(
    catalog: BackendCatalog,
    private readonly join: Join,
  ) {
    for (const [english, translation] of Object.entries(catalog)) {
      this.exact.set(english, translation);
      const names = [...english.matchAll(PLACEHOLDER)].map((m) => m[1]!);
      if (names.length === 0) continue;
      const literal = english.split(/\{\w+\}/).map(escape);
      this.templates.push({
        pattern: new RegExp(`^${literal.join("(.+?)")}$`, "s"),
        names,
        translation,
      });
    }
    // The template that says the most about a text wins.
    const said = (t: Template) => t.pattern.source.length;
    this.templates.sort((a, b) => said(b) - said(a));
  }

  translate(text: string): string {
    let translation = this.known.get(text);
    if (translation === undefined) {
      translation = this.find(text);
      if (this.known.size >= KEEP) this.known.clear();
      this.known.set(text, translation);
    }
    return translation;
  }

  private find(text: string): string {
    const exact = this.exact.get(text);
    if (exact !== undefined) return exact;
    const clauses = this.clauses(text, true);
    if (clauses !== null) return clauses;
    for (const { pattern, names, translation } of this.templates) {
      const match = pattern.exec(text);
      if (match) {
        const values = new Map(names.map((name, i) => [name, match[i + 1]!]));
        return translation.replace(PLACEHOLDER, (whole, name: string) => {
          const value = values.get(name);
          return value === undefined ? whole : this.translate(value);
        });
      }
    }
    return this.pieces(text) ?? text;
  }

  /** A text made of known pieces, or null when none is known. */
  private pieces(text: string): string | null {
    for (const at of positions(text, ". ")) {
      const first = this.exact.get(text.slice(0, at + 1));
      if (first !== undefined)
        return this.join.sentences(first, this.translate(text.slice(at + 2)));
    }
    const clauses = this.clauses(text, false);
    if (clauses !== null) return clauses;
    for (const at of positions(text, ": ")) {
      const rest = text.slice(at + 2);
      const translated = this.translate(rest);
      if (translated !== rest)
        return this.join.about(text.slice(0, at), translated);
    }
    return null;
  }

  /** "one thing; another" when both are known, or one of them. */
  private clauses(text: string, both: boolean): string | null {
    for (const at of positions(text, "; ")) {
      const [a, b] = [text.slice(0, at), text.slice(at + 2)];
      const [first, second] = [this.translate(a), this.translate(b)];
      const known = [first !== a, second !== b];
      if (both ? known.every(Boolean) : known.some(Boolean))
        return this.join.clauses(first, second);
    }
    return null;
  }
}

const translators = new WeakMap<BackendCatalog, BackendTranslator>();

/** The translator for a catalog, made on first use. */
export function translatorOf(
  catalog: BackendCatalog,
  join: Join,
): BackendTranslator {
  let translator = translators.get(catalog);
  if (!translator) {
    translator = new BackendTranslator(catalog, join);
    translators.set(catalog, translator);
  }
  return translator;
}

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function* positions(text: string, separator: string): Generator<number> {
  for (
    let at = text.indexOf(separator);
    at > 0;
    at = text.indexOf(separator, at + 1)
  )
    yield at;
}
