@echo off
title Harbor Heat '86
cd /d "%~dp0"
node launch-server.mjs
if errorlevel 1 pause
