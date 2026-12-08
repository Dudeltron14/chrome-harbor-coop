@echo off
title Goldmen Metro Bay
cd /d "%~dp0"
node launch-server.mjs
if errorlevel 1 pause
