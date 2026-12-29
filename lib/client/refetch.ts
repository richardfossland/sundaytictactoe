// Regulator for «hent på nytt» — REN (ingen React), så reglene kan enhetstestes.
//
// Et sanntidshint når alle mobilene i samme øyeblikk. Uten regulator koster
// N hint med N mobiler N×N hentinger, og det er det som kneler databasen:
//
//   1. Aldri to hentinger samtidig.
//   2. Et hint som kommer MENS en henting pågår, mistes ikke: nøyaktig én
//      henting til kjøres etterpå.
//   3. `minGapMs`: hint-styrte hentinger starter aldri tettere enn dette. Det
//      første hintet etter en rolig periode går straks; resten samles i én.
//   4. `jitterMs`: sprer mobilene over 0..jitter ms så de ikke treffer samtidig.
//
// `now()` går utenom 3 og 4 (første lasting, egne handlinger, fanen vises igjen).

export interface RefetcherOptions {
  jitterMs?: number;
  minGapMs?: number;
  random?: () => number;
  clock?: () => number;
}

export class Refetcher {
  private inFlight = false;
  private queued: "none" | "hint" | "now" = "none";
  private timer: ReturnType<typeof setTimeout> | null = null;
  private lastStart = -Infinity;
  private disposed = false;

  constructor(
    private readonly run: () => Promise<unknown>,
    private readonly opts: RefetcherOptions = {},
  ) {}

  /** Hint fra sanntid eller poll: samles, spres og holdes over minGapMs. */
  request(): void {
    if (this.disposed || this.timer !== null) return;
    if (this.inFlight) {
      if (this.queued === "none") this.queued = "hint";
      return;
    }
    const jitter = Math.floor((this.opts.random ?? Math.random)() * (this.opts.jitterMs ?? 0));
    const gap = this.lastStart + (this.opts.minGapMs ?? 0) - this.now_();
    const delay = Math.max(0, gap) + jitter;
    if (delay <= 0) return this.kick();
    this.timer = setTimeout(() => {
      this.timer = null;
      this.kick();
    }, delay);
  }

  /** Hent straks. */
  now(): void {
    if (this.disposed) return;
    this.clearTimer();
    if (this.inFlight) {
      this.queued = "now";
      return;
    }
    this.kick();
  }

  dispose(): void {
    this.disposed = true;
    this.clearTimer();
    this.queued = "none";
  }

  private now_(): number {
    return (this.opts.clock ?? Date.now)();
  }

  private clearTimer(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }

  private kick(): void {
    this.inFlight = true;
    this.lastStart = this.now_();
    // `run` håndterer egne feil; svelg likevel, så et kast aldri låser plassen.
    void Promise.resolve()
      .then(this.run)
      .catch(() => {})
      .then(() => {
        this.inFlight = false;
        const next = this.queued;
        this.queued = "none";
        if (this.disposed || next === "none") return;
        if (next === "now") this.now();
        else this.request();
      });
  }
}
