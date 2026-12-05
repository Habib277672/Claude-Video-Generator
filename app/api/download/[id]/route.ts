import fs from "node:fs";
import { Readable } from "node:stream";
import { NextResponse } from "next/server";
import { store } from "@/lib/state";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const job = store.jobs.get(id);
  if (!job?.file || !fs.existsSync(job.file)) {
    return new NextResponse("Not ready", { status: 404 });
  }

  const stat = fs.statSync(job.file);
  const stream = Readable.toWeb(
    fs.createReadStream(job.file),
  ) as unknown as ReadableStream<Uint8Array>;

  return new NextResponse(stream, {
    headers: {
      "Content-Type": "video/mp4",
      "Content-Length": String(stat.size),
      "Content-Disposition": 'attachment; filename="reel.mp4"',
      "Cache-Control": "no-store",
    },
  });
}
