import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import AdmZip from "adm-zip";
import { NextResponse } from "next/server";
import { findRoot, rel, walk, WORK_DIR } from "@/lib/files";
import { store } from "@/lib/state";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const form = await request.formData();
    const file = form.get("zip");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "No file" }, { status: 400 });
    }

    const id = crypto.randomBytes(6).toString("hex");
    const dir = path.join(WORK_DIR, id);
    fs.mkdirSync(dir, { recursive: true });

    try {
      new AdmZip(Buffer.from(await file.arrayBuffer())).extractAllTo(dir, true);
    } catch {
      fs.rmSync(dir, { recursive: true, force: true });
      return NextResponse.json(
        { error: "Could not read that zip file." },
        { status: 400 },
      );
    }

    const root = findRoot(dir);
    const files = walk(root);
    const html = files
      .filter((f) => /\.html?$/i.test(f))
      .map((f) => rel(root, f));

    if (!html.length) {
      fs.rmSync(dir, { recursive: true, force: true });
      return NextResponse.json(
        { error: "No .html file found in the zip." },
        { status: 400 },
      );
    }

    const audio = files
      .filter((f) => /\.(mp3|wav|ogg|m4a|aac)$/i.test(f))
      .map((f) => rel(root, f));
    const isMix = (f: string) =>
      /(final[-_ ]?mix|mix[-_ ]?final|mixdown|full[-_ ]?mix|master)/i.test(
        path.basename(f),
      );
    audio.sort((a, b) => Number(isMix(b)) - Number(isMix(a)));

    const entry = html.includes("index.html") ? "index.html" : html[0];
    store.projects.set(id, { root, entry });

    return NextResponse.json({ id, html, audio, entry });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Upload failed" },
      { status: 500 },
    );
  }
}
