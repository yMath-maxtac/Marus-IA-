@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
 echo Instale Node.js 24 LTS ou superior em https://nodejs.org/
 pause
 exit /b 1
)
node iniciar.mjs
pause
