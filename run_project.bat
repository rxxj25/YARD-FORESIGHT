@echo off
setlocal
REM Yard Foresight - one-click launcher (Windows). Double-click this file.
REM Needs: Python 3.9+ and Node.js 18+ (both on PATH).
REM   1) installs Python deps  2) runs the unit tests
REM   3) runs the strategy on the test split (results -> results\latest_run.json)
REM   4) installs web deps if needed and opens the website (with the chatbot) in your browser
cd /d "%~dp0"

REM Prefer the "py" launcher: plain "python" may be the Microsoft Store placeholder.
set "PY="
py -3 --version >nul 2>nul && set "PY=py -3"
if not defined PY python --version >nul 2>nul && set "PY=python"
if not defined PY (
  echo Python 3 is not installed. Get it from https://www.python.org/downloads/ and tick "Add python.exe to PATH".
  pause & exit /b 1
)
where npm >nul 2>nul || (
  echo Node.js is not installed. Get the LTS version from https://nodejs.org/
  pause & exit /b 1
)

echo == 1/4 Installing Python packages ==
%PY% -m pip install -q -r requirements.txt || (echo Could not install Python packages. & pause & exit /b 1)

echo == 2/4 Running unit tests ==
%PY% -m pytest -q tests || echo !! Some tests failed - continuing.

echo == 3/4 Running the placement strategy on the test split (about 2 minutes) ==
%PY% -m src.run --strategy solution.my_strategy.ExpectedBlockingStrategy --data-dir data/test -o results\latest_run.json

echo == 4/4 Starting the website ==
cd web
if not exist node_modules (
  echo Installing website packages (first run only, about a minute)...
  call npm install || (echo npm install failed. & pause & exit /b 1)
)
if not exist .env.local echo (Chatbot disabled: put GROQ_API_KEY=... in web\.env.local to enable it.)
start "" cmd /c "timeout /t 6 >nul & start http://localhost:5173"
echo.
echo Website running at http://localhost:5173 - close this window to stop it.
call npm run dev -- --port 5173 --strictPort
pause
