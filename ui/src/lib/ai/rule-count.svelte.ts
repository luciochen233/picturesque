import { ApiError, type PhotoRule, type RuleCount } from "../api";

/** What is known about how many photos a rule matches. */
export type CountState =
  /** The rule is not finished. */
  | { kind: "none" }
  | { kind: "counting" }
  | { kind: "counted"; count: RuleCount }
  | { kind: "failed"; error: string };

/** Counts the photos of a rule while it is edited: a moment after the last
 * change, and only the answer to the latest rule shows. */
export class RuleCounter {
  state = $state.raw<CountState>({ kind: "none" });
  private request = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly count: (rule: PhotoRule) => Promise<RuleCount>,
    private readonly delay = 300,
  ) {}

  /** Counts for `rule`; `null` while it is not finished. */
  ask(rule: PhotoRule | null): void {
    this.stop();
    if (rule === null) {
      this.state = { kind: "none" };
      return;
    }
    this.state = { kind: "counting" };
    const request = this.request;
    this.timer = setTimeout(() => void this.run(rule, request), this.delay);
  }

  /** Forgets the question asked last. */
  stop(): void {
    this.request += 1;
    clearTimeout(this.timer);
  }

  private async run(rule: PhotoRule, request: number): Promise<void> {
    let state: CountState;
    try {
      state = { kind: "counted", count: await this.count(rule) };
    } catch (e) {
      state = { kind: "failed", error: ApiError.from(e).message };
    }
    if (request === this.request) this.state = state;
  }
}
