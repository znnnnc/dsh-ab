@echo off
chcp 65001 >nul
cd /d "%~dp0"
set "PATH=C:\Users\1\AppData\Local\Programs\DeepSeek Harness\resources\runtime\primary-runtime\dependencies\node\bin;%PATH%"
set "DSH_NODE_EXECUTABLE=C:\Users\1\AppData\Local\Programs\DeepSeek Harness\DeepSeek Harness.exe"
set "DSH_INSTALL_DIR=C:\Users\1\AppData\Local\Programs\DeepSeek Harness\resources\app.asar\dsh\node_modules\@deepseek-ai\dsh"
set /p DEEPSEEK_API_KEY=Paste your DeepSeek API key and press Enter: 
if "%DEEPSEEK_API_KEY%"=="" (echo No key entered. & pause & exit /b 1)
node src\cli.js run examples\real-ab\ab.yaml
echo.
start "" "%~dp0examples\real-ab\ab-report.html"
pause
