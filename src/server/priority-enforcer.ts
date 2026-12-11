/**
 * @module server/priority-enforcer
 * @description Priority enforcement for the dev server. Throttles low-priority
 * responses while high-priority requests are in flight. Implemented explicitly
 * in steamroller code, not relying on the runtime's internal scheduler.
 */

import {
  parseRFC9218Priority,
  type RequestPriority,
} from "./request-priority.js";

/** Enforcer state. */
export interface EnforcerState {
  /** Number of high-priority requests currently in flight. */
  readonly highPriorityInFlight: number;
  /** Whether low-priority responses are being throttled. */
  readonly isThrottling: boolean;
  /** Throttle rate for low-priority responses (bytes per chunk). */
  readonly lowPriorityChunkSize: number;
}

/** Default chunk size for throttled low-priority responses (1 KB). */
const THROTTLED_CHUNK_SIZE = 1024;

/** Full-speed chunk size (64 KB). */
const FULL_CHUNK_SIZE = 65536;

/** Delay between throttled chunks in ms. */
const THROTTLE_DELAY_MS = 50;

/**
 * Create a priority enforcer instance.
 *
 * While high-priority requests are in flight, low-priority responses are
 * actively throttled (reduced throughput). When no high-priority request
 * is active, low-priority responses resume at full throughput.
 */
export const createPriorityEnforcer = (): {
  /** Register a request and get its priority. */
  registerRequest: (priorityHeader: string | null) => {
    priority: RequestPriority;
    done: () => void;
  };
  /** Get the current chunk size for a given priority. */
  getChunkSize: (priority: RequestPriority) => number;
  /** Get the delay between chunks for a given priority. */
  getDelay: (priority: RequestPriority) => number;
  /** Get current enforcer state. */
  getState: () => EnforcerState;
} => {
  let highPriorityCount = 0;

  const isThrottling = (): boolean => highPriorityCount > 0;

  const registerRequest = (
    priorityHeader: string | null,
  ): { priority: RequestPriority; done: () => void } => {
    const priority = parseRFC9218Priority(priorityHeader);

    if (priority === "high") {
      highPriorityCount++;
    }

    const done = (): void => {
      if (priority === "high") {
        highPriorityCount = Math.max(0, highPriorityCount - 1);
      }
    };

    return { priority, done };
  };

  const getChunkSize = (priority: RequestPriority): number => {
    if (priority === "high") return FULL_CHUNK_SIZE;
    return isThrottling() ? THROTTLED_CHUNK_SIZE : FULL_CHUNK_SIZE;
  };

  const getDelay = (priority: RequestPriority): number => {
    if (priority === "high") return 0;
    return isThrottling() ? THROTTLE_DELAY_MS : 0;
  };

  const getState = (): EnforcerState => ({
    highPriorityInFlight: highPriorityCount,
    isThrottling: isThrottling(),
    lowPriorityChunkSize: isThrottling()
      ? THROTTLED_CHUNK_SIZE
      : FULL_CHUNK_SIZE,
  });

  return { registerRequest, getChunkSize, getDelay, getState };
};
