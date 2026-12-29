@echo off
setlocal enabledelayedexpansion
cd /d "%~dp0"

set "REPO=docker.io/audy018/his-connect"
set "TAG=mrit"
set "PUSH=0"

:parse
if "%~1"=="" goto :parsed
if /i "%~1"=="--push" (
  set "PUSH=1"
) else if /i "%~1"=="--help" (
  goto :usage
) else (
  set "TAG=%~1"
)
shift
goto :parse

:parsed
where podman >nul 2>nul
if not errorlevel 1 (
  set "ENGINE=podman"
) else (
  where docker >nul 2>nul
  if not errorlevel 1 (
    set "ENGINE=docker"
  ) else (
    echo [ERROR] not found podman or docker in PATH
    exit /b 1
  )
)

echo [build] %REPO%:%TAG% and %REPO%:latest using %ENGINE%
%ENGINE% build -t %REPO%:%TAG% -t %REPO%:latest .
if errorlevel 1 (
  echo [ERROR] build failed
  exit /b 1
)
echo [build] done

if "%PUSH%"=="1" (
  echo [push] %REPO%:%TAG%
  %ENGINE% push %REPO%:%TAG%
  if errorlevel 1 (
    echo [ERROR] push %REPO%:%TAG% failed
    exit /b 1
  )
  echo [push] %REPO%:latest
  %ENGINE% push %REPO%:latest
  if errorlevel 1 (
    echo [ERROR] push %REPO%:latest failed
    exit /b 1
  )
  echo [push] done
)

exit /b 0

:usage
echo Usage: %~nx0 [tag] [--push]
echo   tag      image tag to build (default: mrit)
echo   --push   push tag and latest after build
exit /b 0