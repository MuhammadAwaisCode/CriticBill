@echo off
cd /d "%~dp0"
node --version || (echo Install Node.js 22.13+ first. & pause & exit /b 1)
if not exist .env call npm run setup
call npm start
pause
