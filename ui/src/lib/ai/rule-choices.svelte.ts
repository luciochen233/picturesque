import type { PhotoFacets, ProjectView } from "../api";
import { projectTitle } from "../library/project-title";

/** Backend calls the choices need (injectable for tests). */
export interface ChoicesApi {
  photoFacets(): Promise<Pick<PhotoFacets, "cameras" | "lenses">>;
  projects(): Promise<ProjectView[]>;
}

/** What the library has to choose from in a photo rule. */
export class RuleChoices {
  /** Names as the app shows them, the most used first. */
  cameras = $state.raw<string[]>([]);
  lenses = $state.raw<string[]>([]);
  /** `null` until they are loaded. */
  projects = $state.raw<ProjectView[] | null>(null);

  constructor(private readonly api: ChoicesApi) {}

  /** Without an answer the known choices stay; names can still be typed. */
  async load(): Promise<void> {
    await Promise.all([
      this.api
        .photoFacets()
        .then(({ cameras, lenses }) => {
          const byUse = <T>(list: { value: T; count: number }[]) =>
            [...list].sort((a, b) => b.count - a.count).map((c) => c.value);
          this.cameras = byUse(cameras)
            .map((c) => c.label)
            .filter((name, i, all) => all.indexOf(name) === i);
          this.lenses = byUse(lenses);
        })
        .catch(() => {}),
      this.api
        .projects()
        .then((projects) => (this.projects = projects))
        .catch(() => {}),
    ]);
  }

  /** The title of a project: `null` when it is gone, `undefined` while the
   * projects are not loaded. */
  projectTitle = (id: number): string | null | undefined => {
    if (this.projects === null) return undefined;
    const project = this.projects.find((p) => p.id === id);
    return project ? projectTitle(project) : null;
  };
}

/** The characters of a name that count, each with its place in it. */
const letters = (text: string) =>
  [...text.toLowerCase()]
    .map((letter, at) => ({ letter, at }))
    .filter(({ letter }) => !/[\s_-]/.test(letter));

/** Whether the app finds `wanted` in `name`: "Z8" is in "Nikon Z 8", but
 * "Z 5" is not in "Nikon Z 50". Mirrors `crates/core/src/names.rs`. */
export function nameMatches(name: string, wanted: string): boolean {
  if (!/[\p{L}\p{N}]/u.test(wanted)) return false;
  const text = letters(wanted).map(({ letter }) => letter);
  const whole = [...name.toLowerCase()];
  const digit = (letter?: string) => /^\p{N}$/u.test(letter ?? "");
  const inName = letters(name);
  return inName.some((first, i) => {
    const part = inName.slice(i, i + text.length);
    return (
      part.length === text.length &&
      part.every(({ letter }, k) => letter === text[k]) &&
      !(digit(text[0]) && digit(whole[first.at - 1])) &&
      !(digit(text.at(-1)) && digit(whole[part.at(-1)!.at + 1]))
    );
  });
}

/** Whether a typed name is worth a warning: no camera or lens of the
 * library has it. */
export function unknownName(name: string, known: readonly string[]): boolean {
  if (name.trim() === "" || known.length === 0) return false;
  return !known.some((k) => nameMatches(k, name));
}
