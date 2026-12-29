/** Local preview at the same subpath as GitHub Pages. */
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".txt": "text/plain" };
export const BASE = "/MOSI-2.0/";
const dist = fileURLToPath(new URL("../../dist/", import.meta.url));

export const createPreview = () => createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
    if (!path.startsWith(BASE)) throw new Error("outside base");
    const file = normalize(path.slice(BASE.length) || "index.html");
    if (file.startsWith("..")) throw new Error("outside root");
    const body = await readFile(join(dist, file));
    res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" }).end(body);
  } catch {
    res.writeHead(404).end("Not found");
  }
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  createPreview().listen(8080, "127.0.0.1", () => console.log(`http://127.0.0.1:8080${BASE}`));
}
