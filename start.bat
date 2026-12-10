@echo off
rem Windows: double-click to start the dashboard.
cd /d "%~dp0"
where py >nul 2>nul
if %errorlevel%==0 (
  py -3 tracker.py
) else (
  python tracker.py
)
if errorlevel 1 pause
