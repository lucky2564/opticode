@echo off
title AI Code Writer
echo ============================================
echo   Starting AI Code Writer on localhost:5050
echo ============================================
echo.
where python >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Python is not installed or not in PATH.
  echo Please install Python 3 from https://www.python.org/downloads/
  pause
  exit /b 1
)
start "" http://localhost:5050
python "%~dp0python_server.py"
pause
