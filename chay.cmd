@echo off
chcp 65001 >nul
title MUSEE TOOL
cd /d "%~dp0"
if not exist "server.js" (
  echo Hay giai nen ca tep ZIP ra mot thu muc roi mo lai tep nay.
  echo Please extract the whole ZIP file first, then open this file again.
  pause
  exit /b 1
)
set "NODE_EXE=runtime\node.exe"
if not exist "%NODE_EXE%" set "NODE_EXE=node"
if "%NODE_EXE%"=="node" where node >nul 2>nul || (
  echo Hay cai Node.js 20 tro len: https://nodejs.org
  pause
  exit /b 1
)
if not defined MUSEE_MO_TRANG set "MUSEE_MO_TRANG=1"
"%NODE_EXE%" server.js
if not "%errorlevel%"=="0" pause
