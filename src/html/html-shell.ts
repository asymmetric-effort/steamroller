/**
 * @module html/html-shell
 * @description Generates the index.html shell carrying the bootstrap script
 * and an upgrade message for old browsers. No hand-written HTML input needed.
 */

import { generateBootstrap } from "../build/bootstrap.js";

/** Options for HTML shell generation. */
export interface HtmlShellOptions {
  /** Page title. Defaults to "Loading..." */
  readonly title?: string;
  /** Background color CSS value. Defaults to "#ffffff" */
  readonly backgroundColor?: string;
  /** HTML language attribute. Defaults to "en" */
  readonly lang?: string;
  /** Custom spinner SVG. Must use CSS/SMIL animation only (no JS). */
  readonly spinnerSvg?: string;
}

/** Default SVG spinner with CSS animation. */
const DEFAULT_SPINNER = `<svg width="40" height="40" viewBox="0 0 40 40" xmlns="http://www.w3.org/2000/svg">
  <circle cx="20" cy="20" r="16" fill="none" stroke="#888" stroke-width="3" stroke-dasharray="80" stroke-dashoffset="60">
    <animateTransform attributeName="transform" type="rotate" from="0 20 20" to="360 20 20" dur="1s" repeatCount="indefinite"/>
  </circle>
</svg>`;

/**
 * Escape a string for safe inclusion in HTML.
 */
const escapeHtml = (str: string): string => {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
};

/**
 * Generate a complete index.html shell.
 *
 * The shell includes:
 * - DOCTYPE, html, head, body structure
 * - Meta charset and viewport
 * - Page title
 * - Inline bootstrap IIFE script (first executable content)
 * - Background color CSS
 * - SVG spinner with CSS animation
 * - Upgrade message for old browsers (noscript + data attribute)
 *
 * @param options - Configuration options.
 * @returns The complete HTML string.
 */
export const generateHtmlShell = (options?: HtmlShellOptions): string => {
  const title = options?.title ?? "Loading...";
  const bgColor = options?.backgroundColor ?? "#ffffff";
  const lang = options?.lang ?? "en";
  const spinner = options?.spinnerSvg ?? DEFAULT_SPINNER;

  // Validate spinner has no script tags
  if (/<script/i.test(spinner)) {
    throw new Error(
      "Spinner SVG must not contain <script> tags. Use CSS or SMIL animation only.",
    );
  }

  const bootstrap = generateBootstrap();
  const escapedTitle = escapeHtml(title);

  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapedTitle}</title>
<style>
body{margin:0;background-color:${bgColor};display:flex;align-items:center;justify-content:center;min-height:100vh;font-family:system-ui,sans-serif}
.sr-loading{text-align:center;color:#666}
.sr-loading p{margin-top:16px}
</style>
</head>
<body>
<div class="sr-loading" data-steamroller-upgrade>
${spinner}
<p>Loading...</p>
</div>
<noscript><p>This application requires JavaScript. Please enable JavaScript or upgrade your browser.</p></noscript>
<script>${bootstrap}</script>
</body>
</html>`;
};
