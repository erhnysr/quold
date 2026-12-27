// Serves the built pages and the relay from one origin.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { createRelay } from "./relay.mjs";

const root = process.env.DIST ?? fileURLToPath(new URL("../dist", import.meta.url));
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const relay = createRelay();
const csp = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src *; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";

createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  const m = /^\/api\/relay\/([^/]+)$/.exec(url.pathname);
  if (m) {
    let box = "";
    if (req.method === "POST") for await (const part of req) if ((box += part).length > 20_000) return res.writeHead(413).end();
    const out = relay.handle({ method: req.method, channel: m[1], from: url.searchParams.get("from"), after: Number(url.searchParams.get("after")) || 0, box });
    return res.writeHead(out.status, { "content-type": "application/json", "cache-control": "no-store" }).end(out.body ? JSON.stringify(out.body) : "");
  }
  const path = normalize(url.pathname === "/" ? "/index.html" : extname(url.pathname) ? url.pathname : url.pathname + ".html");
  try {
    const file = await readFile(join(root, path));
    res.writeHead(200, { "content-type": types[extname(path)] ?? "application/octet-stream", "content-security-policy": csp, "referrer-policy": "no-referrer", "x-content-type-options": "nosniff" }).end(file);
  } catch { res.writeHead(404).end("Not found"); }
}).listen(process.env.PORT ?? 4173);
