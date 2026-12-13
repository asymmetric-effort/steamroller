#!/usr/bin/env node
/**
 * CLI entry point for steamroller.
 * Handles argument parsing, config loading, watch mode, and build execution.
 *
 * @module cli/main
 */

import { parseCli } from "./parse-cli.js";
import { resolveConfigPath, loadConfigFile } from "./config-loader.js";
import { rollup } from "../steamroller.js";
import { watch } from "../watch-entry.js";
import { createDevServer } from "../server/dev-server.js";
import {
  getCollectedDiagnostics,
  filterByLogLevel,
  formatDiagnostic,
  type LogLevel,
} from "../diagnostics/formatter.js";
import { VERSION } from "../version.js";
import type { RollupOptions } from "../types.js";

/**
 * Print usage help to stdout.
 */
export const printHelp = (): void => {
  const helpText = `steamroller v${VERSION}

Usage: steamroller [options]

Options:
  -i, --input <file>      Input file
  -o, --output.file <f>   Output file
  -d, --output.dir <dir>  Output directory
  -f, --format <fmt>      Output format (es, iife)
  -c, --config [file]     Config file (default: rollup.config.js)
  -w, --watch             Watch mode
  -m, --sourcemap         Generate source maps
  --name <name>           Name for IIFE/UMD
  --globals <pairs>       Global variable names (e.g., jquery:jQuery)
  --external <ids>        External module IDs
  --target <target>       ECMAScript target (es2020, es2021, es2022, esnext)
  --analyze [format]      Analyze bundle (text, json, html)
  --import-map            Generate importmap.json alongside output
  --strict                Treat any/cast/unchecked as errors (strict mode)
  --silent                Suppress output
  --version               Show version
  --help                  Show help

Commands:
  dev, serve              Start dev server with HMR
    --port <port>         Dev server port (default: 3000)
    --host <host>         Dev server host (default: localhost)
    --https               Enable HTTPS
    --cert <path>         TLS certificate file
    --key <path>          TLS key file
  preview                 Serve production build locally
    --port <port>         Preview server port (default: 4173)
    --host <host>         Preview server host (default: localhost)
`;
  process.stdout.write(helpText);
};

/**
 * Print version string to stdout.
 */
export const printVersion = (): void => {
  process.stdout.write(`steamroller v${VERSION}\n`);
};

/**
 * Main CLI execution logic.
 * Parses arguments, loads config if specified, and runs build or watch mode.
 */
export const run = async (): Promise<void> => {
  const args = process.argv.slice(2);

  if (args.includes("--help") || args.includes("-h")) {
    printHelp();
    process.exit(0);
  }

  if (args.includes("--version") || args.includes("-v")) {
    printVersion();
    process.exit(0);
  }

  // Handle dev/serve command
  if (args[0] === "serve" || args[0] === "dev") {
    await runServe(args.slice(1));
    return;
  }

  // Handle preview command
  if (args[0] === "preview") {
    await runPreview(args.slice(1));
    return;
  }

  const parsed = parseCli(args);

  let configs: ReadonlyArray<RollupOptions> = [
    { ...parsed.inputOptions, output: parsed.outputOptions },
  ];

  if (parsed.command.configFile !== false) {
    const configPath = await resolveConfigPath(parsed.command, process.cwd());
    if (configPath) {
      const loaded = await loadConfigFile(configPath, {
        watch: parsed.command.watch,
        silent: parsed.command.silent,
        perf: parsed.command.perf,
        environment: parsed.command.environment,
      });
      configs = loaded;
    }
  }

  if (parsed.command.watch) {
    const watcher = watch(configs);
    watcher.on("event", (event) => {
      if (event.code === "BUNDLE_END") {
        const output = event.output ? event.output.join(", ") : "bundle";
        const duration = event.duration ?? 0;
        process.stdout.write(`created ${output} in ${duration}ms\n`);
      }
      if (event.code === "ERROR") {
        const errorMsg = event.error?.message ?? "Unknown error";
        process.stderr.write(`${errorMsg}\n`);
      }
    });
    return;
  }

  for (let i = 0; i < configs.length; i++) {
    const config = configs[i];
    const start = Date.now();
    const build = await rollup(config);
    const rawOutput = config.output;
    const baseOpts = Array.isArray(rawOutput) ? rawOutput[0] : rawOutput;
    let outputOpts = baseOpts;
    if (parsed.command.analyze !== false) {
      outputOpts = { ...outputOpts, analyze: parsed.command.analyze };
    }
    if (parsed.command.importMap) {
      outputOpts = { ...outputOpts, importMap: true };
    }
    const output = await build.write(outputOpts ?? {});
    const duration = Date.now() - start;
    const fileName = output.output[0]?.fileName ?? "bundle";
    process.stdout.write(`created ${fileName} in ${duration}ms\n`);
    await build.close();
  }

  // Output diagnostics filtered by log level
  const logLevel: LogLevel = parsed.command.quiet
    ? "quiet"
    : parsed.command.verbose
      ? "verbose"
      : "normal";
  const diagnostics = filterByLogLevel(getCollectedDiagnostics(), logLevel);
  for (const diag of diagnostics) {
    process.stderr.write(formatDiagnostic(diag) + "\n");
  }
};

/**
 * Run the dev server with HMR.
 *
 * @param args - Arguments after the "serve" command
 */
const runServe = async (args: ReadonlyArray<string>): Promise<void> => {
  let port = 3000;
  let host = "localhost";
  let https = false;
  let cert: string | undefined;
  let key: string | undefined;

  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--port" && i + 1 < args.length) {
      port = parseInt(args[i + 1], 10);
      i++;
    } else if (args[i] === "--host" && i + 1 < args.length) {
      host = args[i + 1];
      i++;
    } else if (args[i] === "--https") {
      https = true;
    } else if (args[i] === "--cert" && i + 1 < args.length) {
      cert = args[i + 1];
      https = true;
      i++;
    } else if (args[i] === "--key" && i + 1 < args.length) {
      key = args[i + 1];
      https = true;
      i++;
    }
  }

  // Load config file for server settings (server.https, server.port, server.host)
  const configPath = await resolveConfigPath(
    { configFile: true },
    process.cwd(),
  );
  if (configPath) {
    try {
      const configs = await loadConfigFile(configPath);
      const config = configs[0];
      const serverConfig = (config as Record<string, unknown>).server as
        | {
            port?: number;
            host?: string;
            https?: { cert: string; key: string };
          }
        | undefined;
      if (serverConfig) {
        if (serverConfig.port && port === 3000) port = serverConfig.port;
        if (serverConfig.host && host === "localhost") host = serverConfig.host;
        if (serverConfig.https && !cert && !key) {
          cert = serverConfig.https.cert;
          key = serverConfig.https.key;
          https = true;
        }
      }
    } catch {
      // Config file not found or invalid — use CLI args only
    }
  }

  const httpsConfig = https && cert && key ? { cert, key } : undefined;

  const server = createDevServer({ port, host, https: httpsConfig });
  const protocol = httpsConfig ? "https" : "http";

  server.on("listening", () => {
    process.stdout.write(
      `steamroller dev server running at ${protocol}://${host}:${port}\n`,
    );
  });

  server.on("error", (err: unknown) => {
    const msg = err instanceof Error ? (err as Error).message : String(err);
    process.stderr.write(`Server error: ${msg}\n`);
  });

  await server.listen();
};

/**
 * Run the preview server for production builds.
 *
 * @param args - Arguments after the "preview" command
 */
const runPreview = async (args: ReadonlyArray<string>): Promise<void> => {
  let port = 4173;
  let host = "localhost";

  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--port" && i + 1 < args.length) {
      port = parseInt(args[i + 1], 10);
      i++;
    } else if (args[i] === "--host" && i + 1 < args.length) {
      host = args[i + 1];
      i++;
    }
  }

  const { createPreviewServer } = await import("../server/preview-server.js");
  const server = createPreviewServer({ port, host });

  server.on("listening", () => {
    process.stdout.write(`steamroller preview at http://${host}:${port}\n`);
  });

  server.on("error", (err: unknown) => {
    const msg = err instanceof Error ? (err as Error).message : String(err);
    process.stderr.write(`Preview error: ${msg}\n`);
  });

  await server.listen();
};

/**
 * Handle fatal errors from the CLI run, writing message to stderr and exiting.
 *
 * @param error - The caught error value
 */
export const handleError = (error: unknown): void => {
  const msg = error instanceof Error ? error.message : String(error);
  process.stderr.write(`${msg}\n`);
  process.exit(1);
};

run().catch(handleError);
