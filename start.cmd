@echo off
where node >nul 2>nul || (echo Node.js 24 or newer is required: https://nodejs.org & pause & exit /b 1)
node "%~dp0tools\start.mjs" %*
if errorlevel 1 pause
