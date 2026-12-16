@echo off
rem Windows: double-click to start the dashboard.
cd /d "%~dp0"
where py >nul 2>nul
if %errorlevel%==0 (
  py -3 tracker.py
) else (
  python tracker.py
)
if errorlevel 1 (
  echo.
  echo If it said Python was not found: install Python from https://www.python.org/downloads/ then double-click start.bat again.
  pause
)
