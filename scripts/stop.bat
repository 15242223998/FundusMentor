@echo off
setlocal enabledelayedexpansion
title FundusMentor 停止服务

echo ============================================================
echo   停止 FundusMentor 服务（8080 后端 / 5173 前端）
echo ============================================================
echo.

set "FOUND=0"
for %%P in (8080 5173) do (
    for /f "tokens=5" %%A in ('netstat -ano ^| findstr ":%%P" ^| findstr "LISTENING"') do (
        echo   正在结束端口 %%P 上的进程 PID=%%A
        taskkill /F /PID %%A >nul 2>nul
        if not errorlevel 1 (
            echo     已结束。
            set "FOUND=1"
        ) else (
            echo     结束失败，请以管理员身份重试。
        )
    )
)

if "!FOUND!"=="0" (
    echo   没有发现占用 8080 / 5173 的服务，可能已经停止。
)

echo.
echo 完成。
echo.
pause
