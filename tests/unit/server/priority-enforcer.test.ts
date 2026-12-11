import { describe, it, expect } from "bun:test";
import { createPriorityEnforcer } from "../../../src/server/priority-enforcer.js";

describe("priority enforcer", () => {
  it("not throttling when no high-priority in flight", () => {
    const enforcer = createPriorityEnforcer();
    expect(enforcer.getState().isThrottling).toBe(false);
    expect(enforcer.getState().highPriorityInFlight).toBe(0);
  });

  it("throttles low-priority when high-priority in flight", () => {
    const enforcer = createPriorityEnforcer();
    const { done } = enforcer.registerRequest("u=1");

    expect(enforcer.getState().isThrottling).toBe(true);
    expect(enforcer.getState().highPriorityInFlight).toBe(1);

    // Low-priority gets small chunks
    expect(enforcer.getChunkSize("low")).toBe(1024);
    expect(enforcer.getDelay("low")).toBe(50);

    // High-priority gets full speed
    expect(enforcer.getChunkSize("high")).toBe(65536);
    expect(enforcer.getDelay("high")).toBe(0);

    done();
    expect(enforcer.getState().isThrottling).toBe(false);
  });

  it("resumes full speed after high-priority completes", () => {
    const enforcer = createPriorityEnforcer();
    const { done } = enforcer.registerRequest("u=1");
    done();

    expect(enforcer.getChunkSize("low")).toBe(65536);
    expect(enforcer.getDelay("low")).toBe(0);
  });

  it("handles multiple concurrent high-priority requests", () => {
    const enforcer = createPriorityEnforcer();
    const r1 = enforcer.registerRequest("u=1");
    const r2 = enforcer.registerRequest("u=0");

    expect(enforcer.getState().highPriorityInFlight).toBe(2);

    r1.done();
    expect(enforcer.getState().isThrottling).toBe(true); // r2 still active

    r2.done();
    expect(enforcer.getState().isThrottling).toBe(false);
  });

  it("low-priority request doesn't trigger throttling", () => {
    const enforcer = createPriorityEnforcer();
    enforcer.registerRequest("u=5");
    expect(enforcer.getState().isThrottling).toBe(false);
  });

  it("null priority header treated as low", () => {
    const enforcer = createPriorityEnforcer();
    const { priority } = enforcer.registerRequest(null);
    expect(priority).toBe("low");
    expect(enforcer.getState().isThrottling).toBe(false);
  });

  it("done() is safe to call multiple times", () => {
    const enforcer = createPriorityEnforcer();
    const { done } = enforcer.registerRequest("u=1");
    done();
    done(); // double call
    expect(enforcer.getState().highPriorityInFlight).toBe(0);
  });
});
