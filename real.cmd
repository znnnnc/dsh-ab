@echo off
cd /d "%~dp0"
set "PATH=C:\Users\1\AppData\Local\Programs\DeepSeek Harness\resources\runtime\primary-runtime\dependencies\node\bin;%PATH%"
set /p DEEPSEEK_API_KEY=Paste your DeepSeek API key and press Enter: 
if "%DEEPSEEK_API_KEY%"=="" (echo No key entered. & pause & exit /b 1)
node src\cli.js run examples\real-ab\ab.yaml
echo.
start "" "%~dp0examples\real-ab\ab-report.html"
pause
