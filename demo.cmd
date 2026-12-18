@echo off
cd /d "%~dp0"
"C:\Users\1\AppData\Local\Programs\DeepSeek Harness\resources\runtime\primary-runtime\dependencies\node\bin\node.exe" src\cli.js run examples\command-demo\ab.yaml
echo.
echo ????????????:
start "" "%~dp0examples\command-demo\ab-report.html"
pause
