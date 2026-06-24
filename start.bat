@echo off
REM ============================================================
REM   J.A.R.V.I.S. launcher  -  double-click to start the HUD
REM ============================================================
title J.A.R.V.I.S. interface
cd /d "%~dp0"

REM open the browser shortly after the server boots
start "" /b cmd /c "timeout /t 2 >nul & start http://localhost:4321"

python server.py

REM if python isn't found, keep the window open so you can read the error
if errorlevel 1 (
  echo.
  echo  Could not start. Make sure Python is installed and on your PATH.
  pause
)
