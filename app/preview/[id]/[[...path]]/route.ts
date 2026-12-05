import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { NextResponse } from "next/server";
import { isInside, MIME } from "@/lib/files";
import { store } from "@/lib/state";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function toWebStream(file: string, start?: number, end?: number) {
  return Readable.toWeb(
    fs.createReadStream(file, { start, end }),
  ) as unknown as ReadableStream<Uint8Array>;
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string; path?: string[] }> },
) {
  const { id, path: segments } = await params;
  const project = store.projects.get(id);
  if (!project) {
    return new NextResponse("Unknown project", { status: 404 });
  }

  const relPath = segments?.length ? segments.join("/") : project.entry;
  const file = path.resolve(project.root, relPath);
  if (
    !isInside(project.root, file) ||
    !fs.existsSync(file) ||
    !fs.statSync(file).isFile()
  ) {
    return new NextResponse("Not found", { status: 404 });
  }

  const stat = fs.statSync(file);
  const contentType =
    MIME[path.extname(file).toLowerCase()] ?? "application/octet-stream";
  const range = request.headers.get("range");

  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (match) {
      const start = match[1] ? parseInt(match[1], 10) : 0;
      const end = match[2] ? parseInt(match[2], 10) : stat.size - 1;
      if (start <= end && start < stat.size) {
        return new NextResponse(toWebStream(file, start, end), {
          status: 206,
          headers: {
            "Content-Type": contentType,
            "Content-Length": String(end - start + 1),
            "Content-Range": `bytes ${start}-${end}/${stat.size}`,
            "Accept-Ranges": "bytes",
            "Cache-Control": "no-store",
          },
        });
      }
    }
    return new NextResponse("Range Not Satisfiable", {
      status: 416,
      headers: { "Content-Range": `bytes */${stat.size}` },
    });
  }

  return new NextResponse(toWebStream(file), {
    headers: {
      "Content-Type": contentType,
      "Content-Length": String(stat.size),
      "Accept-Ranges": "bytes",
      "Cache-Control": "no-store",
    },
  });
}
