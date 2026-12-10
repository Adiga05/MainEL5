@echo off
title Urban Flood Risk and Emergency Accessibility System
echo ======================================================================
echo Bengaluru Urban Flood Risk and Emergency Routing System
echo Standalone Frontend (No Backend Required)
echo ======================================================================
echo.
cd /d "%~dp0CIVIX\frontend"

node --version >nul 2>&1
if %errorlevel% neq 0 (
    echo Error: Node.js is not found in PATH.
    pause
    exit /b 1
)

start "Bengaluru Flood Risk - Frontend UI" cmd /k "npm run dev"

echo Frontend Web UI: http://localhost:5173/
ping -n 4 127.0.0.1 >nul
start http://localhost:5173/
