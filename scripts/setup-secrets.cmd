@echo off
setlocal
set "SCRIPT=%~dp0setup-secrets.mjs"
if not exist "%SCRIPT%" (
  echo [setup-secrets] 找不到 %SCRIPT% 1>&2
  exit /b 1
)
node "%SCRIPT%" %*
exit /b %ERRORLEVEL%
