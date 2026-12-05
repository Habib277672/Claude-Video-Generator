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
  if (!job) {
    return NextResponse.json({ error: "Unknown job" }, { status: 404 });
  }

  return NextResponse.json({
    status: job.status,
    percent: job.percent,
    message: job.message,
    error: job.error,
  });
}
