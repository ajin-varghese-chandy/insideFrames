@echo off
setlocal EnableExtensions
title insideFrames
cd /d "%~dp0"

rem UTF-8 so the console table lines up
chcp 65001 >nul

where node >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Node.js was not found in PATH.
    echo         Install Node.js 18+ and try again.
    pause
    exit /b 1
)
where npm >nul 2>nul
if errorlevel 1 (
    echo [ERROR] npm was not found in PATH.
    pause
    exit /b 1
)

set "PY="
where python >nul 2>nul && set "PY=python"
if not defined PY (
    where py >nul 2>nul && set "PY=py -3"
)
if not defined PY (
    echo [ERROR] Python was not found in PATH.
    echo         Install Python 3.10+ and try again.
    pause
    exit /b 1
)

if not exist "backend\node_modules" (
    echo [SETUP] Installing backend dependencies...
    pushd "backend"
    call npm install
    if errorlevel 1 (
        popd
        echo [ERROR] Backend npm install failed.
        pause
        exit /b 1
    )
    popd
)

if not exist "frontend\node_modules" (
    echo [SETUP] Installing frontend dependencies...
    pushd "frontend"
    call npm install
    if errorlevel 1 (
        popd
        echo [ERROR] Frontend npm install failed.
        pause
        exit /b 1
    )
    popd
)

node "%~dp0scripts\dev-console.js"
set "EXITCODE=%errorlevel%"

if not "%EXITCODE%"=="0" (
    echo.
    echo Dev console exited with code %EXITCODE%.
    pause
)

endlocal
