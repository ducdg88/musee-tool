@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul || (echo Hay cai Node.js 20 tro len: https://nodejs.org & pause & exit /b 1)
set MUSEE_MO_TRANG=1
node server.js
pause
