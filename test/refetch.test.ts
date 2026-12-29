import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Refetcher } from "@/lib/client/refetch";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());
const flush = () => vi.advanceTimersByTimeAsync(0);

describe("Refetcher", () => {
  it("første hint går straks, en storm av hint blir én henting til", async () => {
    const run = vi.fn(async () => {});
    const r = new Refetcher(run, { minGapMs: 1000 });
    r.request();
    await flush();
    expect(run).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 100; i++) {
      r.request();
      await vi.advanceTimersByTimeAsync(5);
    }
    expect(run).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(600);
    expect(run).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(5000);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("jevn strøm av hint sulter ikke ut hentingen", async () => {
    const run = vi.fn(async () => {});
    const r = new Refetcher(run, { minGapMs: 1000 });
    for (let i = 0; i < 100; i++) {
      r.request();
      await vi.advanceTimersByTimeAsync(100);
    }
    expect(run.mock.calls.length).toBeGreaterThanOrEqual(9);
    expect(run.mock.calls.length).toBeLessThanOrEqual(11);
  });

  it("hint under en henting gir nøyaktig én til, aldri to samtidig", async () => {
    let done: () => void = () => {};
    let active = 0;
    let max = 0;
    const run = vi.fn(async () => {
      max = Math.max(max, ++active);
      await new Promise<void>((r) => (done = r));
      active--;
    });
    const r = new Refetcher(run);
    r.request();
    await flush();
    r.request();
    r.request();
    done();
    await flush();
    expect(run).toHaveBeenCalledTimes(2);
    done();
    await flush();
    expect(run).toHaveBeenCalledTimes(2);
    expect(max).toBe(1);
  });

  it("now() går utenom pause og spredning, og overtar en ventende henting", async () => {
    const run = vi.fn(async () => {});
    const r = new Refetcher(run, { minGapMs: 5000, jitterMs: 1000, random: () => 0.5 });
    r.now();
    await flush();
    r.request();
    r.now();
    await flush();
    expect(run).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("en feil låser ikke plassen, og dispose stopper alt", async () => {
    const run = vi.fn(async () => {
      throw new Error("nett");
    });
    const r = new Refetcher(run, { jitterMs: 100, random: () => 0.5 });
    r.now();
    await flush();
    r.now();
    await flush();
    expect(run).toHaveBeenCalledTimes(2);
    r.request();
    r.dispose();
    await vi.advanceTimersByTimeAsync(1000);
    expect(run).toHaveBeenCalledTimes(2);
  });
});
