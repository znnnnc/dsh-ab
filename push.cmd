@echo off
cd /d "%~dp0"
set "GIT=C:\Users\1\AppData\Local\github-copilot-git-2.56.0-1\cmd\git.exe"
set "PATH=C:\Users\1\AppData\Local\github-copilot-git-2.56.0-1\ucrt64\bin;C:\Users\1\AppData\Local\github-copilot-git-2.56.0-1\cmd;%PATH%"
"%GIT%" config credential.helper manager
"%GIT%" push -u origin HEAD
echo.
echo ??????????????????????
pause
