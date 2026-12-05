"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from "react";

type UploadResult = {
  id: string;
  html: string[];
  audio: string[];
  entry: string;
};

type JobStatus = "idle" | "running" | "done" | "error";

const PRESETS = [
  { value: "1920x1080", label: "1920 × 1080 (landscape)" },
  { value: "1080x1920", label: "1080 × 1920 (vertical / Reels)" },
  { value: "1080x1080", label: "1080 × 1080 (square)" },
  { value: "1280x720", label: "1280 × 720 (HD)" },
  { value: "3840x2160", label: "3840 × 2160 (4K)" },
];

const inputClass =
  "w-full rounded-lg border border-line bg-[#10131a] px-3 py-2.5 text-sm text-ink outline-none transition-colors focus:border-accent";
const labelClass =
  "mb-1.5 block text-xs font-medium uppercase tracking-wide text-mute";
const ghostClass =
  "cursor-pointer rounded-lg border border-line bg-transparent px-3 py-2 text-[13px] font-medium text-ink transition-colors hover:border-accent disabled:cursor-not-allowed disabled:opacity-50";
const primaryClass =
  "w-full cursor-pointer rounded-[10px] bg-accent px-4 py-3 text-[15px] font-semibold text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50";
const cardClass = "mb-4 rounded-[14px] border border-line bg-card p-5";

async function readResponse(res: Response): Promise<Record<string, unknown>> {
  const text = await res.text();
  if (!text) return {};
  try {
    const parsed = JSON.parse(text) as unknown;
    return parsed !== null && typeof parsed === "object"
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    if (res.status === 413) {
      return {
        error:
          "Request rejected (413): the payload is too large for this host's limit.",
      };
    }
    return {
      error:
        text.slice(0, 200) || `Request failed (${res.status} ${res.statusText})`,
    };
  }
}

export default function ReelToMp4() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const projectIdRef = useRef<string | null>(null);
  const durationRef = useRef("30");
  const durationPromiseRef = useRef<Promise<void> | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const [project, setProject] = useState<UploadResult | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [fileSize, setFileSize] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  const [duration, setDuration] = useState("30");
  const [preset, setPreset] = useState("1920x1080");
  const [fps, setFps] = useState("30");
  const [audio, setAudio] = useState("");
  const [entry, setEntry] = useState("");
  const [wait, setWait] = useState("1000");
  const [audioDelay, setAudioDelay] = useState("0");
  const [click, setClick] = useState("");
  const [durationInfo, setDurationInfo] = useState("Not sure?");

  const [status, setStatus] = useState<JobStatus>("idle");
  const [progress, setProgress] = useState(0);
  const [message, setMessage] = useState("Starting…");
  const [jobId, setJobId] = useState<string | null>(null);
  const [jobError, setJobError] = useState<string | null>(null);

  const stopPolling = useCallback(() => {
    if (pollRef.current !== null) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  useEffect(() => stopPolling, [stopPolling]);

  const detectDuration = useCallback(async (id: string) => {
    setDurationInfo("Detecting length…");
    try {
      const res = await fetch(`/api/duration/${id}`, { cache: "no-store" });
      const data = await readResponse(res);
      if (projectIdRef.current !== id) return;
      const durationValue = data.duration;
      if (
        res.ok &&
        typeof durationValue === "number" &&
        durationValue > 0.5
      ) {
        const value = String(durationValue);
        durationRef.current = value;
        setDuration(value);
        setDurationInfo(
          `Auto-detected length: ${durationValue.toFixed(2)}s.`,
        );
      } else {
        setDurationInfo("Could not auto-detect length.");
      }
    } catch {
      if (projectIdRef.current === id) {
        setDurationInfo("Could not auto-detect length.");
      }
    }
  }, []);

  const uploadFile = useCallback(
    async (file: File) => {
      if (!/\.zip$/i.test(file.name)) {
        setUploadError("Please choose a .zip file.");
        return;
      }

      stopPolling();
      projectIdRef.current = null;
      durationPromiseRef.current = null;
      setUploading(true);
      setUploadError(null);
      setFileName(file.name);
      setFileSize(file.size);
      setProject(null);
      setStatus("idle");
      setJobId(null);
      setJobError(null);
      setProgress(0);
      setDurationInfo("Not sure?");

      const form = new FormData();
      form.append("zip", file);

      try {
        const res = await fetch("/api/upload", { method: "POST", body: form });
        const data = await readResponse(res);
        if (!res.ok) {
          throw new Error(
            typeof data.error === "string"
              ? data.error
              : `Upload failed (${res.status})`,
          );
        }
        const result = data as unknown as UploadResult;
        projectIdRef.current = result.id;
        setProject(result);
        setEntry(result.entry);
        setAudio(result.audio[0] ?? "");

        const detection = detectDuration(result.id);
        durationPromiseRef.current = detection;
        void detection.then(() => {
          if (durationPromiseRef.current === detection) {
            durationPromiseRef.current = null;
          }
        });
      } catch (error) {
        setUploadError(
          error instanceof Error ? error.message : "Upload failed",
        );
      } finally {
        setUploading(false);
      }
    },
    [detectDuration, stopPolling],
  );

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) void uploadFile(file);
    event.target.value = "";
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(true);
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files[0];
    if (file) void uploadFile(file);
  };

  const updateDuration = (value: string) => {
    durationRef.current = value;
    setDuration(value);
  };

  const openPreview = () => {
    if (!project) return;
    window.open(
      `/preview/${project.id}/${encodeURI(entry)}`,
      "_blank",
      "noopener,noreferrer",
    );
  };

  const pollJob = useCallback(
    (id: string) => {
      stopPolling();
      pollRef.current = setInterval(async () => {
        try {
          const res = await fetch(`/api/job/${id}`, { cache: "no-store" });
          const data = await readResponse(res);
          if (!res.ok) {
            throw new Error(
              typeof data.error === "string"
                ? data.error
                : `Unknown job (${res.status})`,
            );
          }
          setProgress(typeof data.percent === "number" ? data.percent : 0);
          setMessage(typeof data.message === "string" ? data.message : "");
          if (data.status === "done") {
            stopPolling();
            setStatus("done");
          } else if (data.status === "error") {
            stopPolling();
            setStatus("error");
            setJobError(
              typeof data.error === "string" ? data.error : "Conversion failed",
            );
          }
        } catch (error) {
          stopPolling();
          setStatus("error");
          setJobError(
            error instanceof Error ? error.message : "Lost connection to the app.",
          );
        }
      }, 500);
    },
    [stopPolling],
  );

  const handleConvert = async () => {
    if (!project) return;

    stopPolling();
    setStatus("running");
    setProgress(0);
    setMessage("Starting…");
    setJobError(null);
    setJobId(null);

    if (durationPromiseRef.current) {
      await durationPromiseRef.current;
    }

    const [width, height] = preset.split("x").map(Number);
    const body = {
      id: project.id,
      duration: durationRef.current,
      width,
      height,
      fps,
      audio,
      entry,
      wait,
      audioDelay,
      click: click.trim(),
    };

    try {
      const res = await fetch("/api/convert", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await readResponse(res);
      if (!res.ok) {
        throw new Error(
          typeof data.error === "string"
            ? data.error
            : `Conversion failed (${res.status})`,
        );
      }
      const id = data.jobId;
      if (typeof id !== "string" || !id) {
        throw new Error("Conversion failed");
      }
      setJobId(id);
      pollJob(id);
    } catch (error) {
      setStatus("error");
      setJobError(
        error instanceof Error ? error.message : "Conversion failed",
      );
    }
  };

  const resetProgress = () => {
    stopPolling();
    setStatus("idle");
    setJobId(null);
    setJobError(null);
    setProgress(0);
    setMessage("Starting…");
  };

  return (
    <div>
      <h1 className="text-2xl font-bold">🎬 Reel to MP4</h1>
      <p className="mt-1 mb-6 text-mute">
        Drop your motion-graphics zip, set the options, get an MP4.
      </p>

      <section className={cardClass}>
        <div
          role="button"
          tabIndex={0}
          aria-label="Upload a zip file"
          onClick={() => fileInputRef.current?.click()}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          onDragOver={handleDragOver}
          onDragEnter={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`cursor-pointer rounded-xl border-2 border-dashed px-4 py-9 text-center text-mute transition-colors ${
            dragging
              ? "border-accent text-ink"
              : "border-line hover:border-accent hover:text-ink"
          }`}
        >
          <strong className="mb-1 block text-base font-semibold text-ink">
            Drop your .zip here
          </strong>
          or click to choose
          <input
            ref={fileInputRef}
            type="file"
            accept=".zip"
            className="hidden"
            onChange={handleFileChange}
          />
        </div>

        {(fileName || uploadError) && (
          <div className="mt-3 text-sm">
            {uploadError ? (
              <span className="text-err">❌ {uploadError}</span>
            ) : uploading ? (
              <span>
                Uploading <b className="font-semibold">{fileName}</b>…
              </span>
            ) : project ? (
              <span>
                ✅ <b className="font-semibold">{fileName}</b>{" "}
                <span className="text-mute">
                  ({(fileSize / 1048576).toFixed(1)} MB)
                </span>
              </span>
            ) : null}
          </div>
        )}
      </section>

      {project && (
        <section className={cardClass}>
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className={labelClass} htmlFor="duration">
                Duration (seconds) — must match your animation length
              </label>
              <input
                id="duration"
                type="number"
                min={1}
                max={1800}
                value={duration}
                onChange={(event) => updateDuration(event.target.value)}
                className={inputClass}
              />
              <div className="mt-1.5 text-xs text-mute">
                <span>{durationInfo}</span>{" "}
                <button
                  type="button"
                  onClick={openPreview}
                  className={ghostClass}
                >
                  Open preview &amp; time it
                </button>
              </div>
            </div>

            <div>
              <label className={labelClass} htmlFor="preset">
                Size
              </label>
              <select
                id="preset"
                value={preset}
                onChange={(event) => setPreset(event.target.value)}
                className={inputClass}
              >
                {PRESETS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelClass} htmlFor="fps">
                FPS
              </label>
              <select
                id="fps"
                value={fps}
                onChange={(event) => setFps(event.target.value)}
                className={inputClass}
              >
                <option value="24">24</option>
                <option value="30">30</option>
                <option value="60">60</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className={labelClass} htmlFor="audio">
                Audio
              </label>
              <select
                id="audio"
                value={audio}
                onChange={(event) => setAudio(event.target.value)}
                className={inputClass}
              >
                <option value="">No audio</option>
                {project.audio.map((file) => (
                  <option key={file} value={file}>
                    {file}
                  </option>
                ))}
              </select>
            </div>

            {project.html.length > 1 && (
              <div className="sm:col-span-2">
                <label className={labelClass} htmlFor="entry">
                  HTML file to record
                </label>
                <select
                  id="entry"
                  value={entry}
                  onChange={(event) => setEntry(event.target.value)}
                  className={inputClass}
                >
                  {project.html.map((file) => (
                    <option key={file} value={file}>
                      {file}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className={labelClass} htmlFor="wait">
                Wait before recording (ms)
              </label>
              <input
                id="wait"
                type="number"
                min={0}
                value={wait}
                onChange={(event) => setWait(event.target.value)}
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass} htmlFor="audioDelay">
                Audio delay (seconds)
              </label>
              <input
                id="audioDelay"
                type="number"
                min={0}
                step={0.1}
                value={audioDelay}
                onChange={(event) => setAudioDelay(event.target.value)}
                className={inputClass}
              />
            </div>

            <div className="sm:col-span-2">
              <label className={labelClass} htmlFor="click">
                Start button selector (optional)
              </label>
              <input
                id="click"
                type="text"
                placeholder="e.g. #start or .play-btn"
                value={click}
                onChange={(event) => setClick(event.target.value)}
                className={inputClass}
              />
              <div className="mt-1.5 text-xs text-mute">
                Only needed if the animation waits for a click.
              </div>
            </div>
          </div>

          <div className="mt-5">
            <button
              type="button"
              onClick={() => void handleConvert()}
              disabled={status === "running"}
              className={primaryClass}
            >
              Convert to MP4
            </button>
          </div>
        </section>
      )}

      {status !== "idle" && (
        <section className={cardClass}>
          <div className="my-3 h-2.5 overflow-hidden rounded-full bg-[#10131a]">
            <div
              className="h-full bg-accent transition-[width] duration-300"
              style={{ width: `${progress}%` }}
            />
          </div>
          <p
            className={`text-sm ${
              status === "error" ? "text-err" : "text-mute"
            }`}
          >
            {status === "error"
              ? `❌ ${jobError ?? "Failed"}`
              : message}
          </p>

          {status === "done" && jobId && (
            <a
              href={`/api/download/${jobId}`}
              className="mt-3.5 block rounded-[10px] bg-ok px-4 py-3 text-center font-bold text-[#06210f]"
            >
              ⬇ Download MP4
            </a>
          )}

          {(status === "done" || status === "error") && (
            <div className="mt-3">
              <button
                type="button"
                onClick={resetProgress}
                className={ghostClass}
              >
                Convert again
              </button>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
