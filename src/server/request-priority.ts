/**
 * @module server/request-priority
 * @description Request priority handling for the dev server.
 * Implements RFC 9218 Priority response headers and fetch API priority mapping.
 */

/** Priority levels mapped to RFC 9218 urgency values. */
export type RequestPriority = "high" | "low";

/**
 * Map a request priority to an RFC 9218 Priority header value.
 * RFC 9218 uses `u=N` where N is 0 (highest) to 7 (lowest).
 *
 * @param priority - The request priority.
 * @returns The RFC 9218 Priority header value.
 */
export const toRFC9218Priority = (priority: RequestPriority): string => {
  switch (priority) {
    case "high":
      return "u=1";
    case "low":
      return "u=5";
    default:
      return "u=3"; // default/medium
  }
};

/**
 * Parse an RFC 9218 Priority header value to a request priority.
 *
 * @param header - The Priority header value (e.g., "u=1", "u=5").
 * @returns The parsed priority, or "low" if parsing fails.
 */
export const parseRFC9218Priority = (
  header: string | null | undefined,
): RequestPriority => {
  if (!header) return "low";

  const match = header.match(/u=(\d)/);
  if (!match) return "low";

  const urgency = parseInt(match[1], 10);
  return urgency <= 2 ? "high" : "low";
};

/**
 * Get the Fetch API priority option for a given request priority.
 *
 * @param priority - The request priority.
 * @returns The fetch priority string ("high" or "low").
 */
export const toFetchPriority = (priority: RequestPriority): string => {
  return priority; // Fetch API uses the same "high"/"low" strings
};

/**
 * Validate that a Priority header value conforms to RFC 9218 Structured Fields syntax.
 *
 * @param header - The header value to validate.
 * @returns True if the header is valid RFC 9218.
 */
export const isValidRFC9218 = (header: string): boolean => {
  // RFC 9218 format: u=N[, i] where N is 0-7 and i is optional incremental flag
  return /^u=[0-7](, ?i)?$/.test(header);
};
