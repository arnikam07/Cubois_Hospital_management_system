@echo off
setlocal
cd /d "%~dp0"
if not exist backend\.env.resources copy backend\.env.resources.example backend\.env.resources >nul
if not exist node_modules\.bin\vite.cmd call npm ci --include=dev --no-audit --no-fund
if errorlevel 1 goto failed
call npm run build:resources
if errorlevel 1 goto failed
call npm run start:resources
if errorlevel 1 goto failed
goto end
:failed
echo Check Node.js 24, MySQL 5.5.16, backend\.env.resources and README.md.
:end
pause
