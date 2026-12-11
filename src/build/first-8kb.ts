/**
 * @module build/first-8kb
 * @description Ensures the first 8 KB of the output stream contains the
 * page title, background color, animated SVG spinner, and "Loading..." text.
 * All of this must be visible without any JavaScript executing.
 */

import { generateHtmlShell } from "../html/html-shell.js";
import type { HtmlShellOptions } from "../html/html-shell.js";

/** Result of the first-8KB check. */
export interface First8KBResult {
  /** The generated HTML content. */
  readonly html: string;
  /** The byte size of the HTML. */
  readonly byteSize: number;
  /** Whether it fits within 8192 bytes. */
  readonly withinBudget: boolean;
  /** Details about what's included. */
  readonly contents: {
    readonly hasTitle: boolean;
    readonly hasBackgroundColor: boolean;
    readonly hasSpinner: boolean;
    readonly hasLoadingText: boolean;
  };
}

/**
 * Generate and verify the first 8 KB of the output stream.
 *
 * @param options - HTML shell options (title, backgroundColor, spinnerSvg).
 * @param budgetBytes - Maximum bytes for the first paint. Defaults to 8192.
 * @returns The generated HTML and verification results.
 */
export const generateFirst8KB = (
  options?: HtmlShellOptions,
  budgetBytes: number = 8192,
): First8KBResult => {
  const html = generateHtmlShell(options);
  const bytes = new TextEncoder().encode(html);
  const byteSize = bytes.length;

  const title = options?.title ?? "Loading...";
  const bgColor = options?.backgroundColor ?? "#ffffff";

  return {
    html,
    byteSize,
    withinBudget: byteSize <= budgetBytes,
    contents: {
      hasTitle:
        html.includes(`<title>`) && html.includes(title.substring(0, 20)),
      hasBackgroundColor: html.includes(bgColor),
      hasSpinner: html.includes("<svg") || html.includes("<SVG"),
      hasLoadingText: html.includes("Loading"),
    },
  };
};
