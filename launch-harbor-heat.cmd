@echo off
setlocal
title Harbor Heat '86
cd /d "%~dp0"

echo ======================================================
echo   HARBOR HEAT '86 - local launcher
echo ======================================================

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo Node.js was not found. Install the LTS version from https://nodejs.org
  echo then double-click this launcher again.
  start "" "https://nodejs.org/en/download"
  pause
  exit /b 1
)

if not exist "node_modules\" (
  echo.
  echo First run: installing dependencies, this takes a minute...
  call npm install --no-audit --no-fund
  if errorlevel 1 goto :fail
)

echo.
echo Building the latest version of the game...
call npx vite build --logLevel warn
if errorlevel 1 goto :fail

echo.
node launch-server.mjs
if errorlevel 1 goto :fail
exit /b 0

:fail
echo.
echo Something went wrong. Copy the messages above and send them to the crew.
pause
exit /b 1
