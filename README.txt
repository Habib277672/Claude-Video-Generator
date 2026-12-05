REEL TO MP4
===========
1. Install Node.js 20.9+ (https://nodejs.org) if you don't have it.
2. Double-click start.bat  (first run installs everything, takes a few minutes).
3. Your browser opens at http://localhost:3000
4. Drop your zip, pick audio, set duration, click Convert.

Mac/Linux:  npm install && npm run dev
Production: npm run build && npm start

If Chrome fails to download/launch, set CHROME_PATH to your chrome.exe, e.g.
  set CHROME_PATH=C:\Program Files\Google\Chrome\Application\chrome.exe

DEPLOYING (Railway / Render / Fly.io / VPS)
===========================================
Vercel and Netlify cannot run this app: serverless functions cap uploads at
4.5 MB / 6 MB, cannot run Chrome + ffmpeg, and do not keep jobs in memory.
Deploy the included Dockerfile on a container host instead:

  Railway  - New Project > Deploy from GitHub; it detects the Dockerfile.
  Render   - New > Web Service > Docker; use at least 2 GB RAM, 1 instance.
  Fly.io   - fly launch (uses the Dockerfile); keep one machine running.
  VPS      - docker build -t reel-to-mp4 . && docker run -p 3000:3000 reel-to-mp4

Jobs and temp files are kept in memory and /tmp, so run a single instance
and avoid restarting the service while a conversion is running.
