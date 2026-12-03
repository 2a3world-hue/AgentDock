@echo off
setlocal
cd /d "%~dp0"
if not exist "node_modules\.bin\vite.cmd" (
  call pnpm.cmd install --frozen-lockfile
  if errorlevel 1 goto failed
)
if not exist "dist\web\index.html" goto build
if not exist "dist\node\server\index.js" goto build
goto launch
:build
call pnpm.cmd run build
if errorlevel 1 goto failed
:launch
node dist\node\server\index.js
if errorlevel 1 goto failed
exit /b 0
:failed
echo AgentDock could not start. Review the error above.
pause
exit /b 1
