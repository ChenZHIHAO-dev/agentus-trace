@echo off
chcp 65001 >nul
cd /d "%USERPROFILE%"
node "%~dp0dist\manage.mjs"
pause
