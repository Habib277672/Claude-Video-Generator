import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const WORK_DIR = path.join(os.tmpdir(), "reel-to-mp4");
fs.mkdirSync(WORK_DIR, { recursive: true });

export const MIME: Record<string, string> = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".ogg": "audio/ogg",
  ".m4a": "audio/mp4",
  ".mp4": "video/mp4",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
};

export const rel = (root: string, file: string) =>
  path.relative(root, file).split(path.sep).join("/");

export function walk(dir: string, out: string[] = []): string[] {
  for (const name of fs.readdirSync(dir)) {
    if (name === "node_modules") continue;
    const full = path.join(dir, name);
    if (fs.statSync(full).isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

export function findRoot(dir: string): string {
  if (
    walk(dir).some(
      (file) =>
        path.dirname(file) === dir && file.toLowerCase().endsWith(".html"),
    )
  ) {
    return dir;
  }
  for (const name of fs.readdirSync(dir)) {
    const sub = path.join(dir, name);
    if (
      fs.statSync(sub).isDirectory() &&
      fs.readdirSync(sub).some((entry) => entry.toLowerCase().endsWith(".html"))
    ) {
      return sub;
    }
  }
  return dir;
}

export function isInside(base: string, target: string): boolean {
  const root = path.resolve(base);
  const resolved = path.resolve(target);
  return resolved === root || resolved.startsWith(root + path.sep);
}
