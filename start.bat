@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Download it from https://nodejs.org then run this again.
  pause
  exit /b
)
if not exist node_modules (
  echo Installing dependencies - first run only, this can take a few minutes...
  call npm install
)
echo Starting Reel to MP4 at http://localhost:3000 ...
start "" /min powershell -NoProfile -WindowStyle Hidden -Command "Start-Sleep -Seconds 8; Start-Process 'http://localhost:3000'"
call npm run dev
pause
