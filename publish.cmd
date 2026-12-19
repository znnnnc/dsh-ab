@echo off
chcp 65001 >nul
cd /d "%~dp0"
set "PATH=C:\Users\1\AppData\Local\Programs\DeepSeek Harness\resources\runtime\primary-runtime\dependencies\node\bin;%PATH%"
echo Publishing dsh-ab to npm (tarball + metadata are built locally, then PUT to registry.npmjs.org).
echo Get an npm access token: https://www.npmjs.com/settings/~/tokens (Automation or Publish type).
echo The token is only passed to this process via NPM_TOKEN and is NOT saved anywhere.
echo.
powershell -NoProfile -ExecutionPolicy Bypass -Command "$s = Read-Host 'Paste npm access token (input hidden)' -AsSecureString; $b = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($s); $env:NPM_TOKEN = [Runtime.InteropServices.Marshal]::PtrToStringAuto($b); [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($b); & node scripts\publish.mjs; exit $LASTEXITCODE"
if errorlevel 1 (
  echo.
  echo Publish failed - read the message above. Nothing was saved.
) else (
  echo.
  echo Publish finished.
)
pause
