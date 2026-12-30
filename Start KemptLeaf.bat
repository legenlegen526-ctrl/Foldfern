@echo off
rem Double-click to start KemptLeaf on Windows. The first start sets it up.
setlocal
title KemptLeaf
cd /d "%~dp0"

if not exist "requirements.txt" (
  echo Please unzip the whole KemptLeaf folder first, then open this file again.
  goto :failed
)

if exist ".venv\Scripts\python.exe" goto :install

set "FOUND="
py -3 -c "import sys; sys.exit(sys.version_info < (3, 11))" >nul 2>&1 && set "FOUND=py -3"
if not defined FOUND (
  python -c "import sys; sys.exit(sys.version_info < (3, 11))" >nul 2>&1 && set "FOUND=python"
)
if not defined FOUND (
  echo KemptLeaf needs Python 3.11 or newer, which is free.
  echo.
  echo 1. Download it from https://www.python.org/downloads/
  echo 2. Install it, then open this file again.
  goto :failed
)

echo Setting up KemptLeaf. This happens once and needs the internet...
%FOUND% -m venv .venv || goto :failed

:install
rem Install packages on the first start, and again whenever the list changes.
fc /b requirements.txt .venv\installed.txt >nul 2>&1 && goto :start
echo Installing what KemptLeaf needs...
".venv\Scripts\python.exe" -m pip install --quiet --disable-pip-version-check -r requirements.txt || goto :failed
copy /y requirements.txt .venv\installed.txt >nul

:start
echo Keep this window open while you use KemptLeaf. Close it to stop.
echo.
".venv\Scripts\python.exe" run.py %*
if errorlevel 1 goto :failed
exit /b 0

:failed
echo.
echo KemptLeaf didn't start. The message above says why.
pause
exit /b 1
