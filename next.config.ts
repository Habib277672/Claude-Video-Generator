import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["puppeteer", "ffmpeg-static", "adm-zip"],
};

export default nextConfig;
