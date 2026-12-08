@echo off
title Chrome Harbor Co-op
cd /d "%~dp0"
node launch-server.mjs
if errorlevel 1 pause
