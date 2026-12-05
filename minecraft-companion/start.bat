@echo off
cd /d "%~dp0"
if not exist node_modules (
  echo First launch: installing NEXUS Minecraft companion...
  npm install
  if errorlevel 1 (
    pause
    exit /b 1
  )
)
if not exist .env (
  copy .env.example .env
  echo.
  echo Open minecraft-companion\.env and set MC_OWNER to your Minecraft nickname.
  notepad .env
  pause
  exit /b 0
)
npm start
pause
