import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { spawn, type ChildProcess } from "node:child_process";
import puppeteer, { type Browser, type CDPSession, type Page } from "puppeteer";
import ffmpegPath from "ffmpeg-static";
import { isInside, MIME, WORK_DIR } from "./files";
import type { ConvertOptions, Job, Project } from "./state";

const FFMPEG = ffmpegPath ?? "ffmpeg";
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

type SetProgress = (percent: number, message: string) => void;

function startServer(root: string, entry: string): Promise<http.Server> {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      try {
        const raw = decodeURIComponent((req.url ?? "/").split("?")[0]);
        const pathname = raw === "/" ? `/${entry}` : raw;
        const file = path.resolve(root, `.${pathname.startsWith("/") ? pathname : `/${pathname}`}`);
        if (
          !isInside(root, file) ||
          !fs.existsSync(/*turbopackIgnore: true*/ file) ||
          fs.statSync(/*turbopackIgnore: true*/ file).isDirectory()
        ) {
          res.writeHead(404);
          res.end();
          return;
        }
        res.writeHead(200, {
          "Content-Type":
            MIME[path.extname(file).toLowerCase()] ?? "application/octet-stream",
        });
        fs.createReadStream(/*turbopackIgnore: true*/ file).pipe(res);
      } catch {
        res.writeHead(400);
        res.end();
      }
    });
    server.listen(0, "127.0.0.1", () => resolve(server));
  });
}

function runFfmpeg(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const proc = spawn(/*turbopackIgnore: true*/ FFMPEG, args, {
      stdio: "ignore",
    });
    proc.on("close", (code) =>
      code === 0
        ? resolve()
        : reject(new Error(`ffmpeg failed (${code})`)),
    );
  });
}

export async function launchBrowser(options: {
  width: number;
  height: number;
}): Promise<Browser> {
  const args = [
    "--autoplay-policy=no-user-gesture-required",
    "--hide-scrollbars",
    `--window-size=${options.width},${options.height}`,
  ];
  if (process.env.PUPPETEER_NO_SANDBOX === "1") {
    args.push("--no-sandbox", "--disable-setuid-sandbox");
  }

  const launchOptions = {
    executablePath: process.env.CHROME_PATH || undefined,
    args,
    defaultViewport: {
      width: options.width,
      height: options.height,
      deviceScaleFactor: 1,
    },
  };

  if (!process.env.CHROME_PATH) {
    try {
      return await puppeteer.launch({ ...launchOptions, headless: "shell" });
    } catch {
      return puppeteer.launch({ ...launchOptions, headless: true });
    }
  }
  return puppeteer.launch({ ...launchOptions, headless: true });
}

async function detectDuration(page: Page): Promise<number> {
  return page.evaluate(async () => {
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const win = window as unknown as Record<string, unknown>;
    const groups: number[][] = [[], [], []];

    const add = (group: number, value: unknown) => {
      if (typeof value === "number" && Number.isFinite(value) && value > 0.1) {
        groups[group].push(value);
      }
    };

    if (win.MIX && typeof win.MIX === "object") {
      add(0, (win.MIX as Record<string, unknown>).total);
    }
    for (const key of [
      "__TOTAL",
      "__totalDuration",
      "__duration",
      "TOTAL_DURATION",
    ]) {
      add(0, win[key]);
    }
    for (const meta of document.querySelectorAll(
      'meta[name="duration"], meta[property="video:duration"], meta[itemprop="duration"]',
    )) {
      const content = (meta.getAttribute("content") ?? "").trim();
      if (/^\d+(\.\d+)?$/.test(content)) {
        add(0, parseFloat(content));
      } else {
        const parts = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:([\d.]+)S)?$/i.exec(content);
        if (parts) {
          add(
            0,
            (+(parts[1] ?? 0)) * 3600 +
              (+(parts[2] ?? 0)) * 60 +
              (+(parts[3] ?? 0)),
          );
        }
      }
    }

    const media = [...document.querySelectorAll<HTMLMediaElement>("audio, video")];
    await Promise.race([
      Promise.all(
        media.map((element) => {
          if (element.readyState >= 1 || element.error) return null;
          return new Promise<void>((resolve) => {
            element.addEventListener("loadedmetadata", () => resolve(), {
              once: true,
            });
            element.addEventListener("error", () => resolve(), { once: true });
            setTimeout(resolve, 4000);
            try {
              element.load();
            } catch {}
          });
        }),
      ),
      wait(5000),
    ]);
    for (const element of media) add(1, element.duration);

    if (document.getAnimations) {
      for (const animation of document.getAnimations()) {
        try {
          const timing = animation.effect?.getComputedTiming();
          const end = timing?.endTime;
          if (typeof end === "number" && Number.isFinite(end) && end > 0) {
            add(2, end / 1000);
          }
        } catch {}
      }
    }

    for (const group of groups) {
      if (group.length) return Math.max(...group);
    }
    return 0;
  });
}

export async function detectProjectDuration(project: Project): Promise<number> {
  let server: http.Server | undefined;
  let browser: Browser | undefined;
  try {
    server = await startServer(project.root, project.entry);
    const address = server.address();
    const port = typeof address === "object" && address ? address.port : 0;
    const url = `http://127.0.0.1:${port}/${project.entry}`;
    browser = await launchBrowser({ width: 1080, height: 1920 });
    const page = await browser.newPage();
    await page.goto(url + (url.includes("?") ? "&" : "?") + "still=0", {
      waitUntil: "load",
      timeout: 60000,
    });
    const duration = await detectDuration(page);
    return Math.round(duration * 100) / 100;
  } finally {
    try {
      if (browser) await browser.close();
    } catch {}
    try {
      if (server) server.close();
    } catch {}
  }
}

async function loadSeekable(page: Page, url: string): Promise<boolean> {
  await page.goto(url + (url.includes("?") ? "&" : "?") + "still=0", {
    waitUntil: "load",
    timeout: 60000,
  });
  return page
    .evaluate(async () => {
      const win = window as unknown as Record<string, unknown>;
      const started = performance.now();
      while (
        typeof win.__seek !== "function" &&
        performance.now() - started < 3000
      ) {
        await new Promise((r) => setTimeout(r, 50));
      }
      if (typeof win.__seek !== "function") return false;
      if (!("__ready" in win)) {
        try {
          await Promise.race([
            document.fonts.ready,
            new Promise((r) => setTimeout(r, 3000)),
          ]);
        } catch {}
        return true;
      }
      const readyAt = performance.now();
      while (win.__ready !== true && performance.now() - readyAt < 10000) {
        await new Promise((r) => setTimeout(r, 50));
      }
      return true;
    })
    .catch(() => false);
}

async function recordFrames(
  page: Page,
  ff: ChildProcess,
  options: ConvertOptions,
  set: SetProgress,
): Promise<void> {
  const total = Math.round(options.duration * options.fps);
  for (let i = 0; i < total; i++) {
    await page.evaluate(
      (time) =>
        (window as unknown as { __seek: (t: number) => void }).__seek(time),
      i / options.fps,
    );
    const frame = await page.screenshot({
      type: "jpeg",
      quality: 90,
      optimizeForSpeed: true,
    });
    if (!ff.stdin!.write(frame)) {
      await new Promise<void>((resolve) =>
        ff.stdin!.once("drain", () => resolve()),
      );
    }
    if (i % 5 === 0 || i === total - 1) {
      set(
        6 + Math.floor((82 * (i + 1)) / total),
        `Rendering frame ${i + 1} / ${total}…`,
      );
    }
  }
}

async function recordScreencast(
  page: Page,
  client: CDPSession,
  ff: ChildProcess,
  options: ConvertOptions,
  set: SetProgress,
): Promise<void> {
  let latest: Buffer | null = null;

  client.on(
    "Page.screencastFrame",
    async ({ data, sessionId }: { data: string; sessionId: number }) => {
      latest = Buffer.from(data, "base64");
      try {
        await client.send("Page.screencastFrameAck", { sessionId });
      } catch {}
    },
  );

  await client.send("Page.startScreencast", {
    format: "jpeg",
    quality: 95,
    maxWidth: options.width,
    maxHeight: options.height,
    everyNthFrame: 1,
  });

  while (!latest) await sleep(10);

  if (options.click) {
    try {
      await page.click(options.click);
    } catch {}
  }

  const total = Math.round(options.duration * options.fps);
  const started = Date.now();
  let written = 0;

  while (written < total) {
    const should = Math.floor(((Date.now() - started) / 1000) * options.fps);
    while (written <= should && written < total) {
      if (!ff.stdin!.write(latest)) {
        await new Promise<void>((resolve) =>
          ff.stdin!.once("drain", () => resolve()),
        );
      }
      written++;
    }
    set(
      6 + Math.round((82 * written) / total),
      `Recording… ${Math.floor(written / options.fps)}s / ${options.duration}s`,
    );
    await sleep(5);
  }

  await client.send("Page.stopScreencast");
}

export async function convert(
  jobId: string,
  project: Project,
  options: ConvertOptions,
  job: Job,
): Promise<void> {
  const set: SetProgress = (percent, message) => {
    job.percent = percent;
    job.message = message;
  };

  const silent = path.join(WORK_DIR, `${jobId}-silent.mp4`);
  const final = path.join(WORK_DIR, `${jobId}.mp4`);
  let server: http.Server | undefined;
  let browser: Browser | undefined;
  let ff: ChildProcess | undefined;

  try {
    set(2, "Starting…");
    server = await startServer(project.root, options.entry || project.entry);
    const address = server.address();
    const port = typeof address === "object" && address ? address.port : 0;
    const entry = options.entry || project.entry;
    const url = `http://127.0.0.1:${port}/${entry}`;

    ff = spawn(
      /*turbopackIgnore: true*/ FFMPEG,
      [
        "-y",
        "-f",
        "image2pipe",
        "-framerate",
        String(options.fps),
        "-c:v",
        "mjpeg",
        "-i",
        "-",
        "-vf",
        `scale=${options.width}:${options.height}:flags=lanczos,format=yuv420p`,
        "-c:v",
        "libx264",
        "-preset",
        "medium",
        "-crf",
        "18",
        "-r",
        String(options.fps),
        "-movflags",
        "+faststart",
        silent,
      ],
      { stdio: ["pipe", "ignore", "ignore"] },
    );
    const ffDone = new Promise<number | null>((resolve) => {
      ff!.on("close", (code) => resolve(code));
    });

    set(4, "Launching Chrome…");
    browser = await launchBrowser(options);
    const page = await browser.newPage();

    set(5, "Loading page…");
    const seekable = await loadSeekable(page, url);
    if (seekable) {
      set(6, "Rendering frames…");
      await recordFrames(page, ff, options, set);
    } else {
      await page.goto(url, { waitUntil: "networkidle0", timeout: 60000 });
      await sleep(options.wait);
      const client = await page.createCDPSession();
      await recordScreencast(page, client, ff, options, set);
    }

    await browser.close();
    browser = undefined;
    server.close();
    server = undefined;

    ff.stdin!.end();
    set(92, "Encoding video…");
    const code = await ffDone;
    if (code !== 0) throw new Error(`ffmpeg failed (${code})`);

    const audioFile = options.audio
      ? path.resolve(project.root, options.audio)
      : null;

    if (
      audioFile &&
      isInside(project.root, audioFile) &&
      fs.existsSync(audioFile)
    ) {
      set(96, "Adding audio…");
      const args = [
        "-y",
        "-i",
        silent,
        "-i",
        audioFile,
        "-map",
        "0:v",
        "-map",
        "1:a",
        "-c:v",
        "copy",
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        "-t",
        String(options.duration),
      ];
      if (options.audioDelay > 0) {
        args.splice(3, 0, "-itsoffset", String(options.audioDelay));
      }
      await runFfmpeg([...args, final]);
      fs.rmSync(silent, { force: true });
    } else {
      fs.renameSync(silent, final);
    }

    job.file = final;
    job.status = "done";
    job.percent = 100;
    job.message = "Done!";
  } catch (error) {
    console.error(error);
    job.status = "error";
    job.error = error instanceof Error ? error.message : String(error);
    job.message = "Failed";
  } finally {
    try {
      if (ff) {
        ff.stdin?.destroy();
        ff.kill();
      }
    } catch {}
    try {
      if (browser) await browser.close();
    } catch {}
    try {
      if (server) server.close();
    } catch {}
  }
}
