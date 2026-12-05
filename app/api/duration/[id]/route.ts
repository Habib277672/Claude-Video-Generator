import { NextResponse } from "next/server";
import { detectProjectDuration } from "@/lib/render";
import { store } from "@/lib/state";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const project = store.projects.get(id);
  if (!project) {
    return NextResponse.json({ error: "Unknown project" }, { status: 404 });
  }

  try {
    const duration = await detectProjectDuration(project);
    return NextResponse.json({ duration });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Duration detection failed",
      },
      { status: 500 },
    );
  }
}
