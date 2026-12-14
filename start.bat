@echo off
cd /d "%~dp0"
rem Installs or updates libraries (quick when nothing changed).
call npm install --no-audit --no-fund --loglevel=error
if errorlevel 1 (
  echo.
  echo npm install failed. Is Node.js installed? https://nodejs.org/
  pause
  exit /b 1
)

rem Open the control page in its own browser window (normal tabs) that keeps running at full speed
rem when it's covered, e.g. by a fullscreen game. Normally Windows tells the browser the
rem window is hidden and the browser throttles or pauses it. These flags only take effect
rem in a separate browser profile (data\browser), so it gets its own window and process.
set "URL=http://localhost:8417"
set "BROWSER="
if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" set "BROWSER=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not defined BROWSER if exist "%LocalAppData%\Google\Chrome\Application\chrome.exe" set "BROWSER=%LocalAppData%\Google\Chrome\Application\chrome.exe"
if not defined BROWSER if exist "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" set "BROWSER=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
if not defined BROWSER if exist "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" set "BROWSER=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"
if not defined BROWSER if exist "%LocalAppData%\Programs\Opera\opera.exe" set "BROWSER=%LocalAppData%\Programs\Opera\opera.exe"
if not defined BROWSER if exist "%LocalAppData%\Programs\Opera GX\opera.exe" set "BROWSER=%LocalAppData%\Programs\Opera GX\opera.exe"
if not defined BROWSER if exist "%ProgramFiles%\Opera\opera.exe" set "BROWSER=%ProgramFiles%\Opera\opera.exe"

rem server.js opens the browser once it is listening (avoids "can't reach"). "default" = none found, use the system default browser (cmd cannot keep an empty variable).
set "MCVT_BROWSER=%BROWSER%"
if not defined BROWSER set "MCVT_BROWSER=default"
node server.js
pause
