/**
 * @module server/preview-server
 * @description Static file server for previewing production builds.
 * Serves pre-built output with correct headers, SPA fallback,
 * and pre-compressed file support. Never rebuilds or modifies files.
 */

import { createServer, type Server as HttpServer } from "node:http";
import { resolve, join, extname } from "node:path";
import { readFileSync, existsSync, statSync } from "node:fs";
import { createPriorityEnforcer } from "./priority-enforcer.js";
import { toRFC9218Priority } from "./request-priority.js";

/** MIME type mapping. */
const MIME_TYPES: Readonly<Record<string, string>> = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".eot": "application/vnd.ms-fontobject",
  ".wasm": "application/wasm",
  ".map": "application/json",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml",
};

/** Preview server configuration. */
export interface PreviewServerConfig {
  /** Port to listen on (default: 4173). */
  readonly port?: number;
  /** Host to bind to (default: "localhost"). */
  readonly host?: string;
  /** Build output directory to serve (default: "dist"). */
  readonly outDir?: string;
}

/** Event types for the preview server. */
type PreviewEventType = "listening" | "close" | "error";
type EventListener = (...args: ReadonlyArray<unknown>) => void;

/** Check if a filename looks like it has a content hash. */
const isHashedFilename = (name: string): boolean =>
  /\.[a-zA-Z0-9]{6,12}\.\w+$/.test(name) || /-[a-f0-9]{8,}\.\w+$/.test(name);

/**
 * Preview server instance. Serves pre-built static files.
 */
export class PreviewServer {
  readonly port: number;
  readonly host: string;
  readonly outDir: string;
  private readonly httpServer: HttpServer;
  private readonly listeners: Map<PreviewEventType, EventListener[]> =
    new Map();
  private isListening = false;

  constructor(config: PreviewServerConfig = {}) {
    this.port = config.port ?? 4173;
    this.host = config.host ?? "localhost";
    this.outDir = resolve(config.outDir ?? "dist");
    const enforcer = createPriorityEnforcer();

    this.httpServer = createServer((req, res) => {
      // Register request priority and attach RFC 9218 header to response
      const priorityHeader =
        (req.headers["priority"] as string | undefined) ?? null;
      const { priority, done } = enforcer.registerRequest(priorityHeader);
      res.setHeader("Priority", toRFC9218Priority(priority));
      res.on("finish", done);
      const url = req.url ?? "/";
      const pathname = decodeURIComponent(url.split("?")[0]);

      // Sanitize path: resolve, verify within outDir, then derive a
      // clean relative path from the validated result. This ensures
      // the final filePath is constructed from trusted components only.
      const candidate = resolve(join(this.outDir, pathname));
      if (
        !candidate.startsWith(this.outDir + "/") &&
        candidate !== this.outDir
      ) {
        res.writeHead(403, { "Content-Type": "text/plain" });
        res.end("Forbidden");
        return;
      }
      const safeSuffix = candidate.slice(this.outDir.length);
      const filePath = join(this.outDir, safeSuffix);

      // Try to serve the exact file
      if (this.serveFile(req, res, filePath)) return;

      // Serve pre-compressed zstd variant if available (§9.1: zstd only)
      const accept = req.headers["accept-encoding"] ?? "";
      if (accept.includes("zstd")) {
        const zstPath = join(this.outDir, safeSuffix + ".zst");
        if (existsSync(zstPath) && statSync(zstPath).isFile()) {
          const content = readFileSync(zstPath);
          const ext = extname(filePath);
          const contentType = MIME_TYPES[ext] ?? "application/octet-stream";
          res.writeHead(200, {
            "Content-Type": contentType,
            "Content-Encoding": "zstd",
            ...this.getCacheHeaders(pathname),
          });
          res.end(content);
          return;
        }
      }

      // SPA fallback: serve index.html for paths that don't match a file
      const indexPath = join(this.outDir, "index.html");
      if (existsSync(indexPath) && statSync(indexPath).isFile()) {
        const content = readFileSync(indexPath);
        res.writeHead(200, {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-cache",
        });
        res.end(content);
        return;
      }

      res.writeHead(404, { "Content-Type": "text/plain" });
      res.end("Not Found");
    });
  }

  /**
   * Try to serve a file from the output directory.
   * @returns true if the file was served
   */
  private serveFile(
    _req: import("node:http").IncomingMessage,
    res: import("node:http").ServerResponse,
    filePath: string,
  ): boolean {
    // Try exact path
    if (!existsSync(filePath) || !statSync(filePath).isFile()) {
      // Try with index.html for directory paths
      const indexPath = join(filePath, "index.html");
      if (existsSync(indexPath) && statSync(indexPath).isFile()) {
        const content = readFileSync(indexPath);
        res.writeHead(200, {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-cache",
        });
        res.end(content);
        return true;
      }
      return false;
    }

    const content = readFileSync(filePath);
    const ext = extname(filePath);
    const contentType = MIME_TYPES[ext] ?? "application/octet-stream";
    const basename = filePath.split("/").pop() ?? "";
    const cacheHeaders = this.getCacheHeaders(basename);

    res.writeHead(200, {
      "Content-Type": contentType,
      ...cacheHeaders,
    });
    res.end(content);
    return true;
  }

  /**
   * Get cache headers. Hashed files get immutable caching.
   */
  private getCacheHeaders(pathname: string): Record<string, string> {
    if (isHashedFilename(pathname)) {
      return { "Cache-Control": "max-age=31536000, immutable" };
    }
    return { "Cache-Control": "no-cache" };
  }

  on(event: PreviewEventType, listener: EventListener): this {
    let arr = this.listeners.get(event);
    if (!arr) {
      arr = [];
      this.listeners.set(event, arr);
    }
    arr.push(listener);
    return this;
  }

  private emit(event: PreviewEventType, ...args: unknown[]): void {
    const arr = this.listeners.get(event);
    if (arr) {
      for (const fn of arr) fn(...args);
    }
  }

  listen(): Promise<void> {
    return new Promise((resolvePromise, reject) => {
      if (this.isListening) {
        resolvePromise();
        return;
      }

      this.httpServer.on("error", (err) => {
        this.emit("error", err);
        reject(err);
      });

      this.httpServer.listen(this.port, this.host, () => {
        this.isListening = true;
        this.emit("listening");
        resolvePromise();
      });
    });
  }

  close(): Promise<void> {
    return new Promise((resolvePromise) => {
      if (!this.isListening) {
        resolvePromise();
        return;
      }
      this.httpServer.close(() => {
        this.isListening = false;
        this.emit("close");
        resolvePromise();
      });
    });
  }
}

/**
 * Factory function for creating a preview server.
 */
export const createPreviewServer = (
  config?: PreviewServerConfig,
): PreviewServer => new PreviewServer(config);
