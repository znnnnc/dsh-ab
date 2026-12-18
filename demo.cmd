@echo off
cd /d "%~dp0"
set "PATH=C:\Users\1\AppData\Local\Programs\DeepSeek Harness\resources\runtime\primary-runtime\dependencies\node\bin;%PATH%"
node src\cli.js run examples\command-demo\ab.yaml
echo.
start "" "%~dp0examples\command-demo\ab-report.html"
pause
