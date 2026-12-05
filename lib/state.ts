export interface Project {
  root: string;
  entry: string;
}

export interface Job {
  status: "running" | "done" | "error";
  percent: number;
  message: string;
  file?: string;
  error?: string;
}

export interface ConvertOptions {
  duration: number;
  width: number;
  height: number;
  fps: number;
  wait: number;
  audioDelay: number;
  audio: string;
  click: string;
  entry: string;
}

interface Store {
  projects: Map<string, Project>;
  jobs: Map<string, Job>;
}

const globalForStore = globalThis as unknown as { __reelStore?: Store };

export const store: Store = (globalForStore.__reelStore ??= {
  projects: new Map(),
  jobs: new Map(),
});
