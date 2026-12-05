import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { convert } from "@/lib/render";
import { store, type ConvertOptions, type Job } from "@/lib/state";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as Record<
    string,
    unknown
  >;

  const project =
    typeof body.id === "string" ? store.projects.get(body.id) : undefined;
  if (!project) {
    return NextResponse.json({ error: "Upload a zip first." }, { status: 400 });
  }

  const num = (value: unknown, fallback: number, min: number, max: number) =>
    Math.min(max, Math.max(min, Number(value) || fallback));

  const options: ConvertOptions = {
    duration: num(body.duration, 30, 1, 1800),
    width: Math.round(num(body.width, 1920, 240, 3840) / 2) * 2,
    height: Math.round(num(body.height, 1080, 240, 3840) / 2) * 2,
    fps: Math.round(num(body.fps, 30, 10, 60)),
    wait: num(body.wait, 1000, 0, 30000),
    audioDelay: num(body.audioDelay, 0, 0, 60),
    audio: typeof body.audio === "string" ? body.audio : "",
    click: typeof body.click === "string" ? body.click : "",
    entry:
      typeof body.entry === "string" && body.entry
        ? body.entry
        : project.entry,
  };

  const jobId = crypto.randomBytes(6).toString("hex");
  const job: Job = { status: "running", percent: 0, message: "Queued…" };
  store.jobs.set(jobId, job);
  void convert(jobId, project, options, job);

  return NextResponse.json({ jobId });
}
